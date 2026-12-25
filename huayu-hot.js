// 华语热播榜 · Rex 模块
var WidgetMetadata = {
  id: "huayu.hot",
  title: "华语热播榜",
  version: "0.1.4",
  requiredVersion: "0.0.1",
  description: "华语剧和综艺热播榜",
  author: "Elena",
  globalParams: [
    {
      name: "baseUrl",
      title: "数据地址",
      type: "input",
      placeholders: [
        { title: "List 仓库数据接口", value: "https://cdn.jsdelivr.net/gh/MakkaPakka518/List@main/data" }
      ]
    }
  ],
  modules: [
    {
      id: "huayuHot",
      title: "华语剧热播榜",
      functionName: "loadHuayuHot",
      cacheDuration: 3600,
      params: [
        {
          name: "platform", title: "榜单分区", type: "enumeration", value: "all",
          enumOptions: [
            { title: "全平台合并", value: "all" },
            { title: "腾讯视频", value: "qq" },
            { title: "爱奇艺", value: "iq" },
            { title: "优酷", value: "yk" },
            { title: "芒果TV", value: "mgtv" },
            { title: "B站电视剧", value: "bili" }
          ]
        },
        {
          name: "range", title: "类型", type: "enumeration", value: "newHot",
          enumOptions: [
            { title: "热播新剧", value: "newHot" },
            { title: "全部热播", value: "all" }
          ]
        },
        {
          name: "sort", title: "排序", type: "enumeration", value: "hot",
          enumOptions: [
            { title: "热度", value: "hot" },
            { title: "最近开播", value: "newest" },
            { title: "最近更新", value: "updated" },
            { title: "豆瓣高分", value: "rating" }
          ]
        },
        { name: "count", title: "数量", type: "count", value: "20" },
        { name: "page", title: "页码", type: "page", startPage: 1 }
      ]
    },
    {
      id: "huayuShow",
      title: "综艺热播榜",
      functionName: "loadHuayuShow",
      cacheDuration: 3600,
      params: [
        {
          name: "platform", title: "榜单分区", type: "enumeration", value: "all",
          enumOptions: [
            { title: "全平台合并", value: "all" },
            { title: "芒果TV王牌综艺", value: "mgtv" }
          ]
        },
        { name: "count", title: "数量", type: "count", value: "20" },
        { name: "page", title: "页码", type: "page", startPage: 1 }
      ]
    }
  ]
};

var DEFAULT_BASE = "https://cdn.jsdelivr.net/gh/MakkaPakka518/List@main/data";
var UA_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept-Language": "zh-CN,zh;q=0.9"
};
var PLATFORM_NAMES = { qq: "腾讯", iq: "爱奇艺", yk: "优酷", mgtv: "芒果TV", bili: "B站" };

function baseUrl(params) {
  var b = (params && params.baseUrl) || DEFAULT_BASE;
  return String(b).replace(/\/+$/, "");
}

async function fetchJson(url) {
  try {
    var r = await Widget.http.get(url, { headers: UA_HEADERS });
    var data = r && r.data !== undefined ? r.data : r;
    if (typeof data === "string") data = JSON.parse(data);
    return data || null;
  } catch (e) {
    console.log("华语热播榜请求失败", url, String(e && e.message || e));
    return null;
  }
}

function tmdbIdOf(it) {
  var id = Number(it && (it.tmdbId || it.id));
  return id > 0 ? id : 0;
}

function isAnimation(it) {
  var g = String((it && (it.genreTitle || it.genre)) || "");
  return g.indexOf("动画") >= 0;
}

function normalize(it, platforms) {
  var id = tmdbIdOf(it);
  if (!id || !it.title && !it.displayTitle) return null;
  if (it.mediaType && it.mediaType !== "tv") return null;
  return {
    tmdbId: id,
    title: it.displayTitle || it.title,
    description: it.description || "",
    posterPath: it.posterPath || "",
    backdropPath: it.backdropPath || "",
    releaseDate: it.releaseDate || "",
    lastUpdateDate: it.lastUpdateDate || "",
    rating: Number(it.rating) || 0,
    doubanRating: typeof it.doubanRating === "number" ? it.doubanRating : 0,
    genreTitle: it.genreTitle || it.genre || "",
    episodeText: it.episodeText || "",
    teaser: it.teaser || "",
    platforms: platforms || [],
    score: 0
  };
}

function platformsOfTeaser(it) {
  var set = {};
  if (it.source) set[it.source] = true;
  (it.alsoOn || []).forEach(function (p) { set[p] = true; });
  return Object.keys(set);
}

function mergeLists(weightedLists) {
  var byId = {};
  var order = [];
  weightedLists.forEach(function (wl) {
    (wl.list || []).forEach(function (raw, idx) {
      var item = wl.normalize(raw);
      if (!item) return;
      var exist = byId[item.tmdbId];
      if (!exist) {
        exist = item;
        byId[item.tmdbId] = exist;
        order.push(exist);
      } else {
        ["description", "posterPath", "backdropPath", "releaseDate", "lastUpdateDate", "genreTitle", "teaser"].forEach(function (k) {
          if (!exist[k] && item[k]) exist[k] = item[k];
        });
        if (!exist.rating && item.rating) exist.rating = item.rating;
        if (!exist.doubanRating && item.doubanRating) exist.doubanRating = item.doubanRating;
        if (item.episodeText && (!exist.episodeText || item.episodeText.indexOf("更新") >= 0)) {
          exist.episodeText = item.episodeText;
        }
        item.platforms.forEach(function (p) {
          if (exist.platforms.indexOf(p) < 0) exist.platforms.push(p);
        });
      }
      exist.score += wl.weight / (60 + idx + 1);
    });
  });
  return order;
}

function daysSince(dateStr) {
  if (!dateStr) return 9999;
  var t = Date.parse(dateStr);
  if (!t) return 9999;
  return (Date.now() - t) / 86400000;
}

function applyFreshBoost(list) {
  list.forEach(function (it) {
    var d = daysSince(it.releaseDate);
    if (d >= 0 && d <= 30) it.score *= 1.2;
    else if (d > 30 && d <= 60) it.score *= 1.08;
    if (it.episodeText && it.episodeText.indexOf("更新") >= 0) it.score *= 1.06;
  });
  return list;
}

function sortList(list, sort) {
  var arr = list.slice();
  if (sort === "newest") {
    arr.sort(function (a, b) { return String(b.releaseDate).localeCompare(String(a.releaseDate)); });
  } else if (sort === "updated") {
    arr.sort(function (a, b) {
      return String(b.lastUpdateDate || b.releaseDate).localeCompare(String(a.lastUpdateDate || a.releaseDate));
    });
  } else if (sort === "rating") {
    arr.sort(function (a, b) {
      return (b.doubanRating || b.rating || 0) - (a.doubanRating || a.rating || 0);
    });
  } else {
    arr.sort(function (a, b) { return b.score - a.score; });
  }
  return arr;
}

function toItem(it, rank) {
  var parts = [];
  var names = it.platforms.map(function (p) { return PLATFORM_NAMES[p] || p; });
  if (names.length) parts.push(names.join("/"));
  if (it.episodeText) parts.push(it.episodeText);
  if (it.doubanRating) parts.push("豆瓣 " + it.doubanRating.toFixed(1));
  else if (it.teaser) parts.push(it.teaser);
  if (!parts.length && it.releaseDate) parts.push(it.releaseDate.slice(0, 4));
  return {
    id: it.tmdbId,
    type: "tmdb",
    mediaType: "tv",
    title: it.title,
    subtitle: parts.join(" · "),
    posterPath: it.posterPath || undefined,
    backdropPath: it.backdropPath || undefined,
    description: it.description || undefined,
    releaseDate: it.releaseDate || undefined,
    rating: it.rating || undefined,
    genreTitle: it.genreTitle || undefined
  };
}

function paginate(list, params) {
  var count = Math.min(50, Math.max(1, Number(params.count) || 20));
  var page = Math.max(1, Number(params.page) || 1);
  var start = (page - 1) * count;
  return list.slice(start, start + count).map(toItem);
}

async function loadMergedDrama(params) {
  var base = baseUrl(params);
  var results = await Promise.all([
    fetchJson(base + "/guduo-hot.json"),
    fetchJson(base + "/douban-hot.json"),
    fetchJson(base + "/qq-teaser.json"),
    fetchJson(base + "/mgtv-hot.json")
  ]);
  var guduo = results[0], douban = results[1], teaser = results[2], mgtv = results[3];
  var merged = mergeLists([
    {
      weight: 1.0,
      list: (guduo && guduo.categories && guduo.categories["剧集"]) || [],
      normalize: function (raw) { return isAnimation(raw) ? null : normalize(raw, []); }
    },
    {
      weight: 0.9,
      list: (douban && douban.tv_domestic) || [],
      normalize: function (raw) { return isAnimation(raw) ? null : normalize(raw, []); }
    },
    {
      weight: 0.7,
      list: (teaser && teaser.channels && teaser.channels.tv) || [],
      normalize: function (raw) { return normalize(raw, platformsOfTeaser(raw)); }
    },
    {
      weight: 0,
      list: (mgtv && mgtv.tv) || [],
      normalize: function (raw) { return normalize(raw, ["mgtv"]); }
    }
  ]);
  merged = merged.filter(function (it) { return it.score > 0; });
  return applyFreshBoost(merged);
}

async function loadPlatformDrama(params, platform) {
  var base = baseUrl(params);
  if (platform === "mgtv") {
    var mgtv = await fetchJson(base + "/mgtv-hot.json");
    var list = ((mgtv && mgtv.tv) || [])
      .filter(function (raw) { return !isAnimation(raw) && daysSince(raw.releaseDate) <= 730; })
      .map(function (raw, idx) {
        var it = normalize(raw, ["mgtv"]);
        if (it) it.score = 1 / (60 + idx + 1);
        return it;
      })
      .filter(Boolean);
    return list;
  }
  var teaser = await fetchJson(base + "/qq-teaser.json");
  var tv = (teaser && teaser.channels && teaser.channels.tv) || [];
  return tv
    .filter(function (raw) { return platformsOfTeaser(raw).indexOf(platform) >= 0; })
    .map(function (raw, idx) {
      var it = normalize(raw, platformsOfTeaser(raw));
      if (it) it.score = 1 / (60 + idx + 1);
      return it;
    })
    .filter(Boolean);
}

async function loadBiliDrama(params) {
  var data = await fetchJson("https://api.bilibili.com/pgc/web/rank/list?day=3&season_type=5");
  var list = (data && data.result && data.result.list) || [];
  var out = [];
  for (var i = 0; i < list.length && out.length < 30; i++) {
    var raw = list[i];
    var title = String(raw.title || "").replace(/\s+/g, " ").trim();
    if (!title) continue;
    var query = title.replace(/第[一二三四五六七八九十\d]+季.*$/, "").trim() || title;
    var matched = null;
    try {
      var body = await Widget.tmdb.get("search/tv", {
        params: { query: query, language: "zh-CN", include_adult: false }
      });
      var results = (body && body.results) || [];
      matched = results.filter(function (r) {
        return r.name === query || r.original_name === query;
      })[0] || null;
      if (matched) {
        var countries = matched.origin_country || [];
        var chinese = countries.some(function (c) { return ["CN", "HK", "TW"].indexOf(c) >= 0; });
        if (!chinese) matched = null;
      }
    } catch (e) {
      console.log("B站条目 TMDB 匹配失败", title, String(e && e.message || e));
    }
    if (!matched) continue;
    var ep = (raw.new_ep && raw.new_ep.index_show) || "";
    out.push({
      tmdbId: matched.id,
      title: matched.name || title,
      description: matched.overview || "",
      posterPath: matched.poster_path || "",
      backdropPath: matched.backdrop_path || "",
      releaseDate: matched.first_air_date || "",
      lastUpdateDate: "",
      rating: Number(matched.vote_average) || 0,
      doubanRating: 0,
      genreTitle: "",
      episodeText: ep,
      teaser: raw.rating ? "B站 " + raw.rating : "",
      platforms: ["bili"],
      score: 1 / (60 + i + 1)
    });
  }
  out.sort(function (a, b) {
    var aNew = daysSince(a.releaseDate) <= 730 ? 1 : 0;
    var bNew = daysSince(b.releaseDate) <= 730 ? 1 : 0;
    if (aNew !== bNew) return bNew - aNew;
    return b.score - a.score;
  });
  return out;
}

async function loadHuayuHot(params) {
  params = params || {};
  var platform = params.platform || "all";
  var list;
  if (platform === "all") list = await loadMergedDrama(params);
  else if (platform === "bili") list = await loadBiliDrama(params);
  else list = await loadPlatformDrama(params, platform);
  if ((params.range || "newHot") === "newHot") {
    list = list.filter(function (it) {
      return daysSince(it.releaseDate) <= 60 || daysSince(it.lastUpdateDate) <= 30;
    });
  }
  return paginate(sortList(list, params.sort || "hot"), params);
}

async function loadHuayuShow(params) {
  params = params || {};
  var base = baseUrl(params);
  var list;
  if (params.platform === "mgtv") {
    var mgtv = await fetchJson(base + "/mgtv-hot.json");
    list = ((mgtv && mgtv.show) || [])
      .map(function (raw, idx) {
        var it = normalize(raw, ["mgtv"]);
        if (it) it.score = 1 / (60 + idx + 1);
        return it;
      })
      .filter(Boolean);
  } else {
    var results = await Promise.all([
      fetchJson(base + "/guduo-hot.json"),
      fetchJson(base + "/douban-hot.json")
    ]);
    var guduo = results[0], douban = results[1];
    list = mergeLists([
      {
        weight: 1.0,
        list: (guduo && guduo.categories && guduo.categories["综艺"]) || [],
        normalize: function (raw) { return normalize(raw, []); }
      },
      {
        weight: 0.9,
        list: (douban && douban.show_domestic) || [],
        normalize: function (raw) { return normalize(raw, []); }
      }
    ]);
    list = applyFreshBoost(list);
  }
  return paginate(sortList(list, "hot"), params);
}
