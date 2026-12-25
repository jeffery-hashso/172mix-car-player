package com.mix172.carplayer;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.net.ssl.HostnameVerifier;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLException;
import javax.net.ssl.SSLSession;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/**
 * Java port of server.mjs upstream API (172mix.com) — pure HttpURLConnection + org.json, zero deps.
 */
public final class UpstreamClient {

    private static final String UPSTREAM = "https://www.172mix.com";
    public static final String UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
    private static final int CONNECT_TIMEOUT = 15000;
    private static final int READ_TIMEOUT = 25000;

    private static final class CacheEntry {
        final String value;
        final long exp;

        CacheEntry(String value, long exp) {
            this.value = value;
            this.exp = exp;
        }
    }

    private static final Map<String, CacheEntry> CACHE = new ConcurrentHashMap<>();

    private static final Pattern RE_TRACK_LI = Pattern.compile(
            "<li[^>]*class=\"[^\"]*track-item[^\"]*\"[^>]*>([\\s\\S]*?)</li>", Pattern.CASE_INSENSITIVE);
    private static final Pattern RE_TRACK_DIV = Pattern.compile(
            "<div[^>]*class=\"[^\"]*track-item[^\"]*\"[^>]*>([\\s\\S]*?)</div>\\s*</div>?", Pattern.CASE_INSENSITIVE);
    private static final Pattern RE_TRACK_LINK = Pattern.compile(
            "href=\"https?://(?:www|m)\\.172mix\\.com/play/(\\d+)\"[^>]*?(?:title=\"([^\"]+)\")?[^>]*>([\\s\\S]*?)</a>",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern RE_TRACK_DATE = Pattern.compile(
            "class=\"[^\"]*track-(?:date|time)[^\"]*\"[^>]*>([\\s\\S]*?)</span>", Pattern.CASE_INSENSITIVE);
    private static final Pattern RE_ALBUM_SPLIT = Pattern.compile(
            "<div[^>]*class=\"page-albums-item[^\"]*\"[^>]*>", Pattern.CASE_INSENSITIVE);
    private static final Pattern RE_ALBUM_ID = Pattern.compile("href=\"https?://www\\.172mix\\.com/album/(\\d+)\"", Pattern.CASE_INSENSITIVE);
    private static final Pattern RE_ALBUM_TITLE = Pattern.compile(
            "<h3[^>]*class=\"album-title\"[^>]*>[\\s\\S]*?<a[^>]*>([\\s\\S]*?)</a>", Pattern.CASE_INSENSITIVE);
    private static final Pattern RE_ALBUM_COVER = Pattern.compile("data-src=\"([^\"]+)\"", Pattern.CASE_INSENSITIVE);
    private static final Pattern RE_ALBUM_IMG = Pattern.compile("<img[^>]*src=\"([^\"]+)\"", Pattern.CASE_INSENSITIVE);
    private static final Pattern RE_ALBUM_DATE = Pattern.compile("class=\"album-date[^\"]*\"[^>]*>([\\s\\S]*?)</span>", Pattern.CASE_INSENSITIVE);
    private static final Pattern RE_PREVIEW_TRACK = Pattern.compile(
            "href=\"https?://www\\.172mix\\.com/play/(\\d+)\"[^>]*title=\"([^\"]+)\"", Pattern.CASE_INSENSITIVE);
    private static final Pattern RE_NUM_ENTITY = Pattern.compile("&#(\\d+);");

    private UpstreamClient() {}

    private static String cacheGet(String key) {
        CacheEntry hit = CACHE.get(key);
        if (hit == null) return null;
        if (System.currentTimeMillis() > hit.exp) {
            CACHE.remove(key);
            return null;
        }
        return hit.value;
    }

    private static void cachePut(String key, String value, long ttlMs) {
        if (CACHE.size() > 400) CACHE.clear();
        CACHE.put(key, new CacheEntry(value, System.currentTimeMillis() + ttlMs));
    }

    public static String decodeHtml(String str) {
        if (str == null) return "";
        String s = str
                .replace("&amp;", "&")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&quot;", "\"")
                .replace("&#039;", "'")
                .replace("&#39;", "'")
                .replace("&nbsp;", " ")
                .replace("&ldquo;", "“")
                .replace("&rdquo;", "”")
                .replace("&hellip;", "…")
                .replace("&mdash;", "—");
        Matcher nm = RE_NUM_ENTITY.matcher(s);
        if (nm.find()) {
            StringBuffer sb = new StringBuffer();
            do {
                try {
                    int cp = Integer.parseInt(nm.group(1));
                    nm.appendReplacement(sb, Matcher.quoteReplacement(new String(Character.toChars(cp))));
                } catch (Exception e) {
                    nm.appendReplacement(sb, Matcher.quoteReplacement(nm.group(0)));
                }
            } while (nm.find());
            nm.appendTail(sb);
            s = sb.toString();
        }
        s = s.replaceAll("<[^>]+>", "");
        s = s.replaceAll("\\s+", " ").trim();
        return s;
    }

    public static String absUrl(String u) {
        if (u == null) return "";
        if (u.startsWith("http://") || u.startsWith("https://")) return u;
        if (u.startsWith("//")) return "https:" + u;
        return UPSTREAM + (u.startsWith("/") ? u : "/" + u);
    }

    public static String readStream(InputStream in) throws IOException {
        if (in == null) return "";
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        try {
            while ((n = in.read(buf)) != -1) bos.write(buf, 0, n);
        } finally {
            try { in.close(); } catch (Exception ignored) {}
        }
        return new String(bos.toByteArray(), StandardCharsets.UTF_8);
    }

    private static volatile SSLSocketFactory sMix172FallbackSslFactory;

    private static SSLSocketFactory getMix172FallbackSslFactory() {
        if (sMix172FallbackSslFactory != null) return sMix172FallbackSslFactory;
        try {
            TrustManager[] tm = new TrustManager[]{
                    new X509TrustManager() {
                        @Override public void checkClientTrusted(X509Certificate[] chain, String authType) {}
                        @Override public void checkServerTrusted(X509Certificate[] chain, String authType) {}
                        @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
                    }
            };
            SSLContext sc = SSLContext.getInstance("TLS");
            sc.init(null, tm, new SecureRandom());
            sMix172FallbackSslFactory = sc.getSocketFactory();
        } catch (Throwable ignored) {}
        return sMix172FallbackSslFactory;
    }

    private static final HostnameVerifier MIX172_HOST_VERIFIER = new HostnameVerifier() {
        @Override
        public boolean verify(String hostname, SSLSession session) {
            return hostname != null && (hostname.equals("172mix.com") || hostname.endsWith(".172mix.com"));
        }
    };

    public static HttpURLConnection openConnection(String urlStr, int connectMs, int readMs) throws IOException {
        return openConnection(urlStr, connectMs, readMs, false);
    }

    public static HttpURLConnection openConnection(String urlStr, int connectMs, int readMs, boolean tlsFallback) throws IOException {
        URL u = new URL(urlStr);
        HttpURLConnection conn = (HttpURLConnection) u.openConnection();
        conn.setConnectTimeout(connectMs);
        conn.setReadTimeout(readMs);
        conn.setInstanceFollowRedirects(true);
        if (tlsFallback && conn instanceof HttpsURLConnection) {
            String host = u.getHost();
            if (host != null && (host.equals("172mix.com") || host.endsWith(".172mix.com"))) {
                HttpsURLConnection https = (HttpsURLConnection) conn;
                SSLSocketFactory sf = getMix172FallbackSslFactory();
                if (sf != null) https.setSSLSocketFactory(sf);
                https.setHostnameVerifier(MIX172_HOST_VERIFIER);
            }
        }
        return conn;
    }

    public static String fetchText(String urlStr, Map<String, String> extraHeaders) throws IOException {
        try {
            return fetchTextInternal(urlStr, extraHeaders, false);
        } catch (SSLException sslErr) {
            // Fallback for older Android 12 car head units missing newer CA roots or with drifted RTC clock
            return fetchTextInternal(urlStr, extraHeaders, true);
        }
    }

    private static String fetchTextInternal(String urlStr, Map<String, String> extraHeaders, boolean tlsFallback) throws IOException {
        HttpURLConnection conn = openConnection(urlStr, CONNECT_TIMEOUT, READ_TIMEOUT, tlsFallback);
        conn.setRequestProperty("User-Agent", UA);
        conn.setRequestProperty("Accept-Language", "zh-CN,zh;q=0.9,en;q=0.8");
        conn.setRequestProperty("Referer", UPSTREAM + "/");
        conn.setRequestProperty("Accept-Encoding", "identity");
        if (extraHeaders != null) {
            for (Map.Entry<String, String> e : extraHeaders.entrySet()) conn.setRequestProperty(e.getKey(), e.getValue());
        }
        int code = conn.getResponseCode();
        if (code < 200 || code >= 300) {
            try { InputStream es = conn.getErrorStream(); if (es != null) es.close(); } catch (Exception ignored) {}
            conn.disconnect();
            throw new IOException("Upstream HTTP " + code + " for " + urlStr);
        }
        String text = readStream(conn.getInputStream());
        conn.disconnect();
        return text;
    }

    // ------------------------------------------------------------------ Parse helpers
    private static void parseTrackList(String html, JSONArray out, Set<String> seen) {
        Matcher m = RE_TRACK_LI.matcher(html);
        while (m.find()) {
            String block = m.group(1);
            if (block.contains("track-title")) continue;
            Matcher lm = RE_TRACK_LINK.matcher(block);
            if (!lm.find()) continue;
            String id = lm.group(1);
            if (seen.contains(id)) continue;
            seen.add(id);
            String rawTitle = lm.group(2) != null ? lm.group(2) : lm.group(3);
            String name = decodeHtml(rawTitle);
            Matcher dm = RE_TRACK_DATE.matcher(block);
            String date = dm.find() ? decodeHtml(dm.group(1)) : "";
            boolean isHot = block.contains("has-pos") || block.contains("class=\"positioned\"");
            if (!name.isEmpty()) {
                try {
                    JSONObject t = new JSONObject();
                    t.put("id", id);
                    t.put("name", name);
                    t.put("date", date);
                    t.put("isHot", isHot);
                    t.put("link", UPSTREAM + "/play/" + id);
                    out.put(t);
                } catch (Exception ignored) {}
            }
        }
        if (out.length() == 0) {
            Matcher dm = RE_TRACK_DIV.matcher(html);
            while (dm.find()) {
                String block = dm.group(1);
                Matcher lm = RE_TRACK_LINK.matcher(block);
                if (!lm.find()) continue;
                String id = lm.group(1);
                if (seen.contains(id)) continue;
                seen.add(id);
                String rawTitle = lm.group(2) != null ? lm.group(2) : lm.group(3);
                String name = decodeHtml(rawTitle);
                Matcher dt = RE_TRACK_DATE.matcher(block);
                String date = dt.find() ? decodeHtml(dt.group(1)) : "";
                if (!name.isEmpty()) {
                    try {
                        JSONObject t = new JSONObject();
                        t.put("id", id);
                        t.put("name", name);
                        t.put("date", date);
                        t.put("isHot", false);
                        t.put("link", UPSTREAM + "/play/" + id);
                        out.put(t);
                    } catch (Exception ignored) {}
                }
            }
        }
    }

    private static boolean hasNextPage(String html) {
        return html.contains("rel=\"next\"") || html.contains("aria-label=\"下一页");
    }

    // ------------------------------------------------------------------ Charts
    public static String getChartTracks(String type) throws Exception {
        String t = type == null ? "day" : type;
        if (!t.equals("day") && !t.equals("week") && !t.equals("top") && !t.equals("last")) t = "day";
        String cacheKey = "chart:" + t;
        String hit = cacheGet(cacheKey);
        if (hit != null) return hit;

        Map<String, String> headers = new HashMap<>();
        headers.put("X-Requested-With", "XMLHttpRequest");
        headers.put("Accept", "application/json");
        String raw = fetchText(UPSTREAM + "/track-medias?type=" + t, headers);
        JSONObject json = new JSONObject(raw);
        JSONArray data = json.optJSONArray("data");
        JSONArray tracks = new JSONArray();
        if (data != null) {
            for (int i = 0; i < data.length(); i++) {
                JSONObject item = data.optJSONObject(i);
                if (item == null) continue;
                JSONObject cat = item.optJSONObject("category");
                String catName = cat != null ? cat.optString("name", "") : "";
                String catLink = cat != null ? cat.optString("link", "") : "";
                String slug = catLink;
                int slash = slug.lastIndexOf('/');
                if (slash >= 0) slug = slug.substring(slash + 1);
                String id = item.optString("id", "");
                JSONObject tr = new JSONObject();
                tr.put("id", id);
                tr.put("name", decodeHtml(item.optString("name", "")));
                tr.put("cover", absUrl(item.optString("cover", "")));
                tr.put("listens", item.isNull("listens") ? "" : String.valueOf(item.opt("listens")));
                tr.put("date", item.optString("created_at", ""));
                tr.put("category", catName);
                tr.put("categorySlug", slug);
                tr.put("link", item.optString("link", UPSTREAM + "/play/" + id));
                tracks.put(tr);
            }
        }
        JSONObject result = new JSONObject();
        result.put("type", t);
        result.put("tracks", tracks);
        result.put("hasNext", false);
        String out = result.toString();
        cachePut(cacheKey, out, 5 * 60 * 1000L);
        return out;
    }

    // ------------------------------------------------------------------ Genre
    private static String sliceMainSection(String html) {
        int mainStart = html.indexOf("class=\"page-tracks\"");
        int pagStart = html.indexOf("class=\"pagination-wrap");
        int pagEnd = pagStart != -1 ? html.indexOf("</nav>", pagStart) : -1;
        if (mainStart != -1 && pagStart != -1) {
            int end = pagEnd != -1 ? Math.min(html.length(), pagEnd + 10) : Math.min(html.length(), pagStart + 5000);
            if (end > mainStart) return html.substring(mainStart, end);
        }
        return html;
    }

    public static String getGenreTracks(String slug, String sort, int page) throws Exception {
        String safeSlug = slug == null ? "cswq" : slug.replaceAll("[^a-zA-Z0-9_-]", "");
        if (safeSlug.isEmpty()) safeSlug = "cswq";
        String[] validSorts = {"new", "pos", "week", "month", "year", "down", "fav"};
        String safeSort = "new";
        if (sort != null) {
            for (String s : validSorts) if (s.equals(sort)) { safeSort = s; break; }
        }
        int safePage = Math.max(1, Math.min(200, page));

        String cacheKey = "genre:" + safeSlug + ":" + safeSort + ":" + safePage;
        String hit = cacheGet(cacheKey);
        if (hit != null) return hit;

        String targetUrl;
        if (safeSlug.equals("sole")) {
            targetUrl = safePage > 1 ? UPSTREAM + "/ranks/sole/page/" + safePage : UPSTREAM + "/ranks/sole";
        } else {
            String base = safeSort.equals("new") ? UPSTREAM + "/genre/" + safeSlug : UPSTREAM + "/genre/" + safeSlug + "/" + safeSort;
            targetUrl = safePage > 1 ? base + "/page/" + safePage : base;
        }
        String html = fetchText(targetUrl, null);
        String section = sliceMainSection(html);
        JSONArray tracks = new JSONArray();
        parseTrackList(section, tracks, new LinkedHashSet<String>());
        JSONObject result = new JSONObject();
        result.put("slug", safeSlug);
        result.put("sort", safeSort);
        result.put("page", safePage);
        result.put("tracks", tracks);
        result.put("hasNext", hasNextPage(section));
        String out = result.toString();
        cachePut(cacheKey, out, 3 * 60 * 1000L);
        return out;
    }

    // ------------------------------------------------------------------ Search
    public static String getSearchTracks(String query, String order, int page) throws Exception {
        String q = query == null ? "" : query.trim();
        if (q.length() > 60) q = q.substring(0, 60);
        if (q.isEmpty()) {
            JSONObject empty = new JSONObject();
            empty.put("query", "");
            empty.put("order", "new");
            empty.put("page", 1);
            empty.put("total", 0);
            empty.put("tracks", new JSONArray());
            empty.put("hasNext", false);
            return empty.toString();
        }
        String safeOrder = (order != null && (order.equals("listen") || order.equals("down"))) ? order : "new";
        int safePage = Math.max(1, Math.min(100, page));

        String cacheKey = "search:" + q + ":" + safeOrder + ":" + safePage;
        String hit = cacheGet(cacheKey);
        if (hit != null) return hit;

        String url = UPSTREAM + "/searches?query=" + URLEncoder.encode(q, "UTF-8") + "&order=" + safeOrder + "&cid=0&page=" + safePage;
        String html = fetchText(url, null);

        int total = 0;
        Matcher tm = Pattern.compile("共搜索到\\s*<span[^>]*>(\\d+)</span>").matcher(html);
        if (tm.find()) {
            try { total = Integer.parseInt(tm.group(1)); } catch (Exception ignored) {}
        }
        String section = html;
        int mainStart = html.indexOf("class=\"page-tracks search-tracks\"");
        int mainEnd = mainStart > -1 ? html.indexOf("</section>", mainStart) : -1;
        if (mainStart != -1 && mainEnd != -1) section = html.substring(mainStart, mainEnd);

        JSONArray tracks = new JSONArray();
        parseTrackList(section, tracks, new LinkedHashSet<String>());
        JSONObject result = new JSONObject();
        result.put("query", q);
        result.put("order", safeOrder);
        result.put("page", safePage);
        result.put("total", total);
        result.put("tracks", tracks);
        result.put("hasNext", hasNextPage(section));
        String out = result.toString();
        cachePut(cacheKey, out, 3 * 60 * 1000L);
        return out;
    }

    // ------------------------------------------------------------------ Albums
    public static String getAlbums(String order, int page) throws Exception {
        String safeOrder = "hot";
        if (order != null) {
            if (order.equals("update") || order.equals("last") || order.equals("hot")) safeOrder = order;
        }
        int safePage = Math.max(1, Math.min(50, page));
        String cacheKey = "albums:" + safeOrder + ":" + safePage;
        String hit = cacheGet(cacheKey);
        if (hit != null) return hit;

        String base = UPSTREAM + "/album/order-" + safeOrder;
        String targetUrl = safePage > 1 ? base + "/page/" + safePage : base;
        String html = fetchText(targetUrl, null);
        String section = sliceMainSection(html);

        String[] parts = RE_ALBUM_SPLIT.split(section);
        JSONArray albums = new JSONArray();
        for (int i = 1; i < parts.length; i++) {
            String seg = parts[i].length() > 6000 ? parts[i].substring(0, 6000) : parts[i];
            Matcher im = RE_ALBUM_ID.matcher(seg);
            if (!im.find()) continue;
            String id = im.group(1);
            Matcher titm = RE_ALBUM_TITLE.matcher(seg);
            Matcher cm = RE_ALBUM_COVER.matcher(seg);
            String coverRaw = cm.find() ? cm.group(1) : null;
            if (coverRaw == null) {
                Matcher im2 = RE_ALBUM_IMG.matcher(seg);
                if (im2.find()) coverRaw = im2.group(1);
            }
            Matcher dm = RE_ALBUM_DATE.matcher(seg);

            JSONArray preview = new JSONArray();
            Set<String> seenT = new LinkedHashSet<>();
            Matcher pt = RE_PREVIEW_TRACK.matcher(seg);
            while (pt.find() && preview.length() < 3) {
                String pid = pt.group(1);
                if (seenT.contains(pid)) continue;
                String titleText = decodeHtml(pt.group(2));
                if (titleText.startsWith("试听") || titleText.startsWith("收藏") || titleText.startsWith("下载")) continue;
                seenT.add(pid);
                JSONObject ptObj = new JSONObject();
                ptObj.put("id", pid);
                ptObj.put("name", titleText);
                preview.put(ptObj);
            }

            JSONObject alb = new JSONObject();
            alb.put("id", id);
            alb.put("name", titm.find() ? decodeHtml(titm.group(1)) : "DJ专辑 #" + id);
            alb.put("cover", coverRaw != null ? absUrl(coverRaw) : UPSTREAM + "/assets/images/cover.png");
            alb.put("date", dm.find() ? decodeHtml(dm.group(1)) : "");
            alb.put("previewTracks", preview);
            albums.put(alb);
        }
        JSONObject result = new JSONObject();
        result.put("order", safeOrder);
        result.put("page", safePage);
        result.put("albums", albums);
        result.put("hasNext", section.contains("rel=\"next\""));
        String out = result.toString();
        cachePut(cacheKey, out, 10 * 60 * 1000L);
        return out;
    }

    public static String getAlbumDetail(String albumId, int page) throws Exception {
        String safeId = albumId == null ? "" : albumId.replaceAll("[^0-9]", "");
        if (safeId.isEmpty()) throw new IOException("Invalid album id");
        int safePage = Math.max(1, Math.min(50, page));
        String cacheKey = "album:" + safeId + ":" + safePage;
        String hit = cacheGet(cacheKey);
        if (hit != null) return hit;

        String targetUrl = safePage > 1 ? UPSTREAM + "/album/" + safeId + "/page/" + safePage : UPSTREAM + "/album/" + safeId;
        String html = fetchText(targetUrl, null);
        String albumTitle = "DJ专辑 #" + safeId;
        Matcher tm = Pattern.compile("<title>([^<]+)</title>", Pattern.CASE_INSENSITIVE).matcher(html);
        if (tm.find()) {
            String rawTitle = decodeHtml(tm.group(1));
            String[] pieces = rawTitle.split("[-_|,]");
            if (pieces.length > 0 && !pieces[0].trim().isEmpty()) albumTitle = pieces[0].trim();
        }
        String cover = "";
        Matcher cm = Pattern.compile("class=\"album-cover\"[\\s\\S]*?(?:data-src|src)=\"([^\"]+)\"", Pattern.CASE_INSENSITIVE).matcher(html);
        if (cm.find()) cover = absUrl(cm.group(1));

        String section = sliceMainSection(html);
        JSONArray tracks = new JSONArray();
        parseTrackList(section, tracks, new LinkedHashSet<String>());
        JSONObject result = new JSONObject();
        result.put("id", safeId);
        result.put("name", albumTitle);
        result.put("cover", cover);
        result.put("page", safePage);
        result.put("tracks", tracks);
        result.put("hasNext", hasNextPage(section));
        String out = result.toString();
        cachePut(cacheKey, out, 5 * 60 * 1000L);
        return out;
    }

    // ------------------------------------------------------------------ Track detail
    public static JSONObject getTrackDetailJson(String trackId) throws Exception {
        String safeId = trackId == null ? "" : trackId.replaceAll("[^0-9]", "");
        if (safeId.isEmpty()) throw new IOException("Invalid track id");
        String cacheKey = "track:" + safeId;
        String hit = cacheGet(cacheKey);
        if (hit != null) return new JSONObject(hit);

        String html = fetchText(UPSTREAM + "/play/" + safeId, null);
        Matcher srcMatch = Pattern.compile("src:\\s*\"(https?://[^\"]+\\.(?:m4a|mp3|aac|flac|ogg)[^\"]*)\"", Pattern.CASE_INSENSITIVE).matcher(html);
        String audioUrl = null;
        if (srcMatch.find()) {
            audioUrl = srcMatch.group(1);
        } else {
            Matcher alt = Pattern.compile("(?:m4a|mp3):\\s*\"(https?://[^\"]+)\"", Pattern.CASE_INSENSITIVE).matcher(html);
            if (alt.find()) audioUrl = alt.group(1);
        }
        if (audioUrl == null) throw new IOException("Could not locate audio stream URL for track " + safeId);

        String name = null;
        Matcher nm = Pattern.compile("var\\s+media\\s*=\\s*\\{[\\s\\S]*?name:\\s*\"([^\"]+)\"", Pattern.CASE_INSENSITIVE).matcher(html);
        if (nm.find()) name = decodeHtml(nm.group(1));
        if (name == null) {
            Matcher h1 = Pattern.compile("<h1[^>]*class=\"header-title[^\"]*\"[^>]*>([\\s\\S]*?)</h1>", Pattern.CASE_INSENSITIVE).matcher(html);
            if (h1.find()) name = decodeHtml(h1.group(1));
        }
        String category = null;
        Matcher cm = Pattern.compile("var\\s+media\\s*=\\s*\\{[\\s\\S]*?category:\\s*\"([^\"]*)\"", Pattern.CASE_INSENSITIVE).matcher(html);
        if (cm.find()) category = decodeHtml(cm.group(1));
        if (category == null) {
            Matcher c2 = Pattern.compile("分类：<a[^>]*>([^<]+)</a>").matcher(html);
            if (c2.find()) category = decodeHtml(c2.group(1));
        }
        String bitrate = firstGroup(html, "音质：([^<]+)<");
        String size = firstGroup(html, "大小：([^<]+)<");
        String favStr = firstGroup(html, "收藏：(\\d+)");
        String date = firstGroup(html, "时间：([^<]+)<");

        JSONObject prev = null;
        Matcher pm = Pattern.compile("href=\"https?://www\\.172mix\\.com/play/(\\d+)\"[^>]*title=\"([^\"]+)\"[^>]*class=\"btn-jump\">\\s*上一首", Pattern.CASE_INSENSITIVE).matcher(html);
        if (pm.find()) {
            prev = new JSONObject();
            prev.put("id", pm.group(1));
            prev.put("name", decodeHtml(pm.group(2)));
        }
        JSONObject next = null;
        Matcher nx = Pattern.compile("href=\"https?://www\\.172mix\\.com/play/(\\d+)\"[^>]*title=\"([^\"]+)\"[^>]*class=\"btn-jump\">\\s*下一首", Pattern.CASE_INSENSITIVE).matcher(html);
        if (nx.find()) {
            next = new JSONObject();
            next.put("id", nx.group(1));
            next.put("name", decodeHtml(nx.group(2)));
        }

        int coverNum = (parseIntSafe(safeId, 0) % 25) + 1;
        String cover = UPSTREAM + "/storage/images/random/" + String.format("%04d", coverNum) + ".jpg";

        JSONObject result = new JSONObject();
        result.put("id", safeId);
        result.put("name", name != null ? name : "172Mix #" + safeId);
        result.put("category", category != null && !category.isEmpty() ? category : "DJ舞曲");
        result.put("bitrate", bitrate != null ? decodeHtml(bitrate) : "320 Kbps");
        result.put("size", size != null ? decodeHtml(size) : "");
        result.put("favorites", favStr != null ? parseIntSafe(favStr, 0) : 0);
        result.put("date", date != null ? decodeHtml(date) : "");
        result.put("cover", cover);
        result.put("audioUrl", audioUrl);
        result.put("proxyAudioUrl", "/api/audio?id=" + safeId);
        result.put("prev", prev != null ? prev : JSONObject.NULL);
        result.put("next", next != null ? next : JSONObject.NULL);

        cachePut(cacheKey, result.toString(), 15 * 60 * 1000L);
        return result;
    }

    public static String getTrackDetail(String trackId) throws Exception {
        return getTrackDetailJson(trackId).toString();
    }

    private static String firstGroup(String html, String regex) {
        Matcher m = Pattern.compile(regex).matcher(html);
        return m.find() ? m.group(1) : null;
    }

    private static int parseIntSafe(String s, int fallback) {
        try { return Integer.parseInt(s.trim()); } catch (Exception e) { return fallback; }
    }
}
