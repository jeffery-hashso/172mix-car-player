package com.mix172.carplayer;

import android.content.Context;
import android.content.res.AssetManager;
import android.net.Uri;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Embedded HTTP/1.1 server on 127.0.0.1:17280.
 * Serves assets/www (synced from ../public by Gradle preBuild) + 172mix API proxy +
 * offline cache API + Range-206 audio streaming (offline-first with X-Cache HIT/MISS).
 */
public final class Local172MixServer {

    private static final String TAG = "172MixServer";
    public static final int PORT = 17280;
    private static volatile Local172MixServer sInstance;
    private volatile int boundPort = PORT;

    public static int getPort() {
        Local172MixServer s = sInstance;
        return (s != null && s.boundPort > 0) ? s.boundPort : PORT;
    }

    public static Local172MixServer start(Context context) throws IOException {
        synchronized (Local172MixServer.class) {
            if (sInstance != null && sInstance.running) return sInstance;
            Local172MixServer server = new Local172MixServer(context.getApplicationContext());
            server.bind();
            sInstance = server;
            return server;
        }
    }

    public static Local172MixServer getInstance() {
        return sInstance;
    }

    public static boolean isRunning() {
        return sInstance != null && sInstance.running;
    }

    private final Context appContext;
    private final AssetManager assets;
    private ServerSocket serverSocket;
    private volatile boolean running = false;
    private ExecutorService pool;
    private volatile String genresJsonCache = null;

    private static final Pattern RE_RANGE = Pattern.compile("^bytes=(\\d*)-(\\d*)$");
    private static final int MAX_BODY_BYTES = 12 * 1024 * 1024;

    private Local172MixServer(Context appContext) {
        this.appContext = appContext;
        this.assets = appContext.getAssets();
    }

    private void bind() throws IOException {
        // Explicit IPv4 127.0.0.1 — never InetAddress.getLoopbackAddress() which can bind IPv6 ::1 on Android!
        InetAddress loopback = InetAddress.getByAddress(new byte[]{127, 0, 0, 1});
        serverSocket = new ServerSocket();
        serverSocket.setReuseAddress(true);
        try {
            serverSocket.bind(new InetSocketAddress(loopback, PORT), 64);
        } catch (IOException busy) {
            Log.w(TAG, "Default port " + PORT + " unavailable (" + busy.getMessage() + "), falling back to ephemeral port");
            try { serverSocket.close(); } catch (Exception ignored) {}
            serverSocket = new ServerSocket();
            serverSocket.setReuseAddress(true);
            serverSocket.bind(new InetSocketAddress(loopback, 0), 64);
        }
        boundPort = serverSocket.getLocalPort();
        running = true;
        pool = Executors.newCachedThreadPool();
        Thread acceptThread = new Thread(new Runnable() {
            @Override
            public void run() {
                acceptLoop();
            }
        }, "172mix-http-accept");
        acceptThread.setDaemon(true);
        acceptThread.start();
        Log.i(TAG, "Local server listening on http://127.0.0.1:" + boundPort);
    }

    public void stop() {
        running = false;
        try { if (serverSocket != null) serverSocket.close(); } catch (Exception ignored) {}
        if (pool != null) pool.shutdownNow();
    }

    private void acceptLoop() {
        while (running) {
            try {
                final Socket socket = serverSocket.accept();
                socket.setSoTimeout(30000);
                try {
                    pool.execute(new Runnable() {
                        @Override
                        public void run() {
                            handleClient(socket);
                        }
                    });
                } catch (Exception rejected) {
                    try { socket.close(); } catch (Exception ignored) {}
                }
            } catch (Exception e) {
                if (running) Log.w(TAG, "accept error: " + e.getMessage());
            }
        }
    }

    // ------------------------------------------------------------------ HTTP plumbing
    private static final class Request {
        String method;
        String target;
        String path;
        Uri uri;
        final Map<String, String> headers = new HashMap<>();
        byte[] body = new byte[0];

        String header(String name) {
            return headers.get(name.toLowerCase(Locale.ROOT));
        }

        String param(String key) {
            try { return uri.getQueryParameter(key); } catch (Exception e) { return null; }
        }
    }

    private static String readLine(InputStream in, int maxLen) throws IOException {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        int b;
        boolean any = false;
        while ((b = in.read()) != -1) {
            any = true;
            if (b == '\n') break;
            if (b != '\r') bos.write(b);
            if (bos.size() > maxLen) break;
        }
        if (!any && bos.size() == 0) return null;
        return new String(bos.toByteArray(), StandardCharsets.ISO_8859_1);
    }

    private Request readRequest(BufferedInputStream in) throws IOException {
        String reqLine = readLine(in, 8192);
        if (reqLine == null || reqLine.trim().isEmpty()) return null;
        String[] parts = reqLine.trim().split("\\s+");
        if (parts.length < 2) return null;
        Request req = new Request();
        req.method = parts[0].toUpperCase(Locale.ROOT);
        req.target = parts[1];
        if (req.target.startsWith("http://") || req.target.startsWith("https://")) {
            try {
                Uri u = Uri.parse(req.target);
                req.path = u.getPath();
                req.target = (req.path == null ? "/" : req.path) + (u.getEncodedQuery() != null ? "?" + u.getEncodedQuery() : "");
            } catch (Exception e) {
                req.path = "/";
            }
        }
        int qIdx = req.target.indexOf('?');
        req.path = qIdx >= 0 ? req.target.substring(0, qIdx) : req.target;
        if (req.path.isEmpty()) req.path = "/";
        try {
            req.uri = Uri.parse("http://127.0.0.1" + req.target);
        } catch (Exception e) {
            req.uri = Uri.parse("http://127.0.0.1/");
        }
        String line;
        while ((line = readLine(in, 8192)) != null && !line.isEmpty()) {
            int idx = line.indexOf(':');
            if (idx > 0) {
                req.headers.put(line.substring(0, idx).trim().toLowerCase(Locale.ROOT), line.substring(idx + 1).trim());
            }
        }
        String cl = req.header("content-length");
        if (cl != null) {
            int len;
            try { len = Integer.parseInt(cl.trim()); } catch (Exception e) { len = 0; }
            if (len > 0 && len <= MAX_BODY_BYTES) {
                byte[] body = new byte[len];
                int read = 0;
                while (read < len) {
                    int n = in.read(body, read, len - read);
                    if (n < 0) break;
                    read += n;
                }
                req.body = read == len ? body : java.util.Arrays.copyOf(body, read);
            }
        }
        return req;
    }

    private static String reason(int code) {
        switch (code) {
            case 200: return "OK";
            case 204: return "No Content";
            case 206: return "Partial Content";
            case 400: return "Bad Request";
            case 403: return "Forbidden";
            case 404: return "Not Found";
            case 405: return "Method Not Allowed";
            case 416: return "Range Not Satisfiable";
            case 500: return "Internal Server Error";
            case 502: return "Bad Gateway";
            default: return "OK";
        }
    }

    private static void writeHead(OutputStream out, int code, Map<String, String> headers, long contentLength) throws IOException {
        StringBuilder sb = new StringBuilder();
        sb.append("HTTP/1.1 ").append(code).append(' ').append(reason(code)).append("\r\n");
        sb.append("Connection: close\r\n");
        sb.append("Access-Control-Allow-Origin: *\r\n");
        for (Map.Entry<String, String> e : headers.entrySet()) {
            sb.append(e.getKey()).append(": ").append(e.getValue()).append("\r\n");
        }
        if (contentLength >= 0) sb.append("Content-Length: ").append(contentLength).append("\r\n");
        sb.append("\r\n");
        out.write(sb.toString().getBytes(StandardCharsets.ISO_8859_1));
        out.flush();
    }

    private void sendBytes(OutputStream out, Request req, int code, String contentType, byte[] data, Map<String, String> extra) throws IOException {
        Map<String, String> h = new HashMap<>();
        h.put("Content-Type", contentType);
        h.put("Cache-Control", "no-cache");
        if (extra != null) h.putAll(extra);
        writeHead(out, code, h, data.length);
        if (!"HEAD".equals(req.method)) {
            out.write(data);
            out.flush();
        }
    }

    private void sendJson(OutputStream out, Request req, int code, JSONObject json) throws IOException {
        sendBytes(out, req, code, "application/json; charset=utf-8", json.toString().getBytes(StandardCharsets.UTF_8), null);
    }

    private void sendJson(OutputStream out, Request req, int code, String rawJson) throws IOException {
        sendBytes(out, req, code, "application/json; charset=utf-8", rawJson.getBytes(StandardCharsets.UTF_8), null);
    }

    private void sendError(OutputStream out, Request req, int code, String message) throws IOException {
        JSONObject o = new JSONObject();
        try { o.put("error", message == null ? "error" : message); } catch (Exception ignored) {}
        sendJson(out, req, code, o);
    }

    // ------------------------------------------------------------------ Client handler
    private void handleClient(Socket socket) {
        BufferedInputStream in = null;
        OutputStream out = null;
        try {
            in = new BufferedInputStream(socket.getInputStream(), 16384);
            out = new BufferedOutputStream(socket.getOutputStream(), 16384);
            Request req = readRequest(in);
            if (req == null) return;

            if ("OPTIONS".equals(req.method)) {
                Map<String, String> h = new HashMap<>();
                h.put("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS");
                h.put("Access-Control-Allow-Headers", "Range, Content-Type");
                writeHead(out, 204, h, 0);
                return;
            }

            route(req, out, in);
            out.flush();
        } catch (Throwable t) {
            Log.w(TAG, "client error: " + t.getMessage());
        } finally {
            try { if (out != null) out.flush(); } catch (Exception ignored) {}
            try { socket.close(); } catch (Exception ignored) {}
        }
    }

    private void route(Request req, OutputStream out, InputStream in) throws Exception {
        String path = req.path;
        boolean isGet = "GET".equals(req.method) || "HEAD".equals(req.method);
        boolean isPost = "POST".equals(req.method);

        try {
            if ("/api/genres".equals(path)) {
                sendJson(out, req, 200, buildGenresJson());
                return;
            }
            if ("/api/charts".equals(path)) {
                sendJson(out, req, 200, UpstreamClient.getChartTracks(req.param("type")));
                return;
            }
            if ("/api/genre".equals(path)) {
                int page = intParam(req, "page", 1);
                sendJson(out, req, 200, UpstreamClient.getGenreTracks(req.param("slug"), req.param("sort"), page));
                return;
            }
            if ("/api/search".equals(path)) {
                int page = intParam(req, "page", 1);
                sendJson(out, req, 200, UpstreamClient.getSearchTracks(req.param("q"), req.param("order"), page));
                return;
            }
            if ("/api/albums".equals(path)) {
                int page = intParam(req, "page", 1);
                sendJson(out, req, 200, UpstreamClient.getAlbums(req.param("order"), page));
                return;
            }
            if ("/api/album".equals(path)) {
                int page = intParam(req, "page", 1);
                sendJson(out, req, 200, UpstreamClient.getAlbumDetail(req.param("id"), page));
                return;
            }
            if ("/api/track".equals(path)) {
                sendJson(out, req, 200, UpstreamClient.getTrackDetail(req.param("id")));
                return;
            }
            if ("/api/drops".equals(path)) {
                String id = OfflineCacheManager.sanitizeId(req.param("id"));
                if (id.isEmpty()) { sendError(out, req, 400, "Invalid track id"); return; }
                if (isPost) {
                    JSONObject body = parseBody(req);
                    JSONArray wf = body.optJSONArray("waveform");
                    if (wf == null || wf.length() < 16) { sendError(out, req, 400, "Invalid waveform"); return; }
                    body.put("ready", true);
                    body.put("id", id);
                    boolean ok = DropAnalyzer.saveCached(appContext, id, body);
                    JSONObject res = new JSONObject();
                    res.put("ok", ok);
                    sendJson(out, req, ok ? 200 : 500, res);
                } else {
                    sendJson(out, req, 200, DropAnalyzer.getOrAnalyze(appContext, id));
                }
                return;
            }
            if ("/api/cache/status".equals(path)) {
                sendJson(out, req, 200, OfflineCacheManager.getInstance(appContext).statusJson());
                return;
            }
            if ("/api/cache/download".equals(path)) {
                if (!isPost) { sendError(out, req, 405, "POST only"); return; }
                JSONObject body = parseBody(req);
                JSONObject result = OfflineCacheManager.getInstance(appContext).requestDownload(body);
                sendJson(out, req, result.optBoolean("ok", false) ? 200 : 400, result);
                return;
            }
            if ("/api/cache/remove".equals(path)) {
                if (!isPost) { sendError(out, req, 405, "POST only"); return; }
                JSONObject body = parseBody(req);
                OfflineCacheManager mgr = OfflineCacheManager.getInstance(appContext);
                JSONObject result = body.optBoolean("all", false) ? mgr.removeAll() : mgr.remove(body.optString("id", ""));
                sendJson(out, req, result.optBoolean("ok", false) ? 200 : 400, result);
                return;
            }
            if ("/api/favorites".equals(path)) {
                OfflineCacheManager mgr = OfflineCacheManager.getInstance(appContext);
                if (isPost) {
                    JSONObject body = parseBody(req);
                    JSONArray arr = body.optJSONArray("favorites");
                    if (arr == null) arr = new JSONArray();
                    mgr.saveFavorites(arr.toString());
                    JSONObject res = new JSONObject();
                    res.put("ok", true);
                    res.put("count", arr.length());
                    sendJson(out, req, 200, res);
                } else {
                    sendJson(out, req, 200, "{\"favorites\":" + mgr.getFavoritesJson() + "}");
                }
                return;
            }
            if ("/api/wallpaper/custom".equals(path)) {
                handleCustomWallpaper(req, out);
                return;
            }
            if ("/api/audio".equals(path)) {
                if (!isGet) { sendError(out, req, 405, "GET only"); return; }
                handleAudio(req, out);
                return;
            }
            if ("/api/image".equals(path)) {
                handleImage(req, out);
                return;
            }
            if (path.startsWith("/api/")) {
                sendError(out, req, 404, "Unknown API");
                return;
            }
            if (!isGet) {
                sendError(out, req, 405, "Method Not Allowed");
                return;
            }
            serveStatic(req, out);
        } catch (Exception e) {
            Log.w(TAG, "API error " + path + ": " + e.getMessage());
            try { sendError(out, req, 500, e.getMessage()); } catch (Exception ignored) {}
        }
    }

    private static int intParam(Request req, String key, int fallback) {
        try {
            String v = req.param(key);
            return v == null ? fallback : Integer.parseInt(v);
        } catch (Exception e) {
            return fallback;
        }
    }

    private static JSONObject parseBody(Request req) {
        try {
            if (req.body == null || req.body.length == 0) return new JSONObject();
            return new JSONObject(new String(req.body, StandardCharsets.UTF_8));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private String buildGenresJson() throws Exception {
        if (genresJsonCache == null) {
            InputStream is = assets.open("api/genres.json");
            String raw = UpstreamClient.readStream(is);
            JSONArray arr = new JSONArray(raw);
            JSONObject root = new JSONObject();
            root.put("genres", arr);
            root.put("lanUrls", new JSONArray());
            root.put("port", boundPort);
            root.put("native", true);
            genresJsonCache = root.toString();
        }
        return genresJsonCache;
    }

    // ------------------------------------------------------------------ Custom wallpaper (disk persistence)
    private static String sniffImageMime(byte[] b) {
        if (b == null || b.length < 12) return null;
        if ((b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) return "image/jpeg";
        if ((b[0] & 0xFF) == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47) return "image/png";
        if (b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return "image/webp";
        return null;
    }

    private void handleCustomWallpaper(Request req, OutputStream out) throws IOException {
        OfflineCacheManager mgr = OfflineCacheManager.getInstance(appContext);
        File file = mgr.getCustomWallpaperFile();
        if ("GET".equals(req.method) || "HEAD".equals(req.method)) {
            if (file == null || !file.exists() || file.length() <= 0) {
                sendError(out, req, 404, "No custom wallpaper");
                return;
            }
            byte[] data;
            FileInputStream fis = new FileInputStream(file);
            try {
                data = readAll(fis);
            } finally {
                try { fis.close(); } catch (Exception ignored) {}
            }
            String mime = sniffImageMime(data);
            if (mime == null) mime = "image/jpeg";
            Map<String, String> h = new HashMap<>();
            h.put("Cache-Control", "no-cache, no-store, must-revalidate");
            h.put("X-Wallpaper", "custom");
            sendBytes(out, req, 200, mime, data, h);
            return;
        }
        if ("POST".equals(req.method)) {
            byte[] body = req.body;
            if (sniffImageMime(body) == null) {
                sendError(out, req, 415, "仅支持 JPG / PNG / WebP 图片");
                return;
            }
            boolean ok = mgr.saveCustomWallpaper(body);
            JSONObject res = new JSONObject();
            try {
                res.put("ok", ok);
                res.put("size", body.length);
                res.put("url", "/api/wallpaper/custom?t=" + System.currentTimeMillis());
                if (!ok) res.put("error", "写入壁纸失败");
            } catch (Exception ignored) {}
            sendJson(out, req, ok ? 200 : 500, res);
            return;
        }
        if ("DELETE".equals(req.method)) {
            boolean ok = mgr.deleteCustomWallpaper();
            JSONObject res = new JSONObject();
            try { res.put("ok", ok); } catch (Exception ignored) {}
            sendJson(out, req, ok ? 200 : 500, res);
            return;
        }
        sendError(out, req, 405, "Method Not Allowed");
    }

    // ------------------------------------------------------------------ Audio (offline-first, Range 206)
    private void handleAudio(Request req, OutputStream out) throws Exception {
        String id = OfflineCacheManager.sanitizeId(req.param("id"));
        String range = req.header("range");
        boolean headOnly = "HEAD".equals(req.method);

        if (!id.isEmpty()) {
            OfflineCacheManager mgr = OfflineCacheManager.getInstance(appContext);
            File cached = mgr.getCachedFileInternal(id);
            if (cached != null) {
                serveFileRange(out, cached, range, headOnly);
                return;
            }
        }

        String target = req.param("url");
        if ((target == null || target.isEmpty()) && !id.isEmpty()) {
            JSONObject detail = UpstreamClient.getTrackDetailJson(id);
            target = detail.optString("audioUrl", "");
        }
        if (target == null || target.isEmpty()) {
            sendError(out, req, 400, "Invalid audio URL");
            return;
        }
        String host;
        try {
            host = new URL(target).getHost();
        } catch (Exception e) {
            sendError(out, req, 400, "Invalid audio URL");
            return;
        }
        if (host == null || !host.endsWith("172mix.com")) {
            sendError(out, req, 403, "Forbidden audio host");
            return;
        }
        proxyRemote(target, range, headOnly, out, "audio/mp4");
    }

    private void serveFileRange(OutputStream out, File file, String rangeHeader, boolean headOnly) throws IOException {
        long fileLen = file.length();
        long start = 0;
        long end = fileLen - 1;
        boolean partial = false;

        if (rangeHeader != null && !rangeHeader.isEmpty()) {
            Matcher m = RE_RANGE.matcher(rangeHeader.trim());
            if (!m.find() || (m.group(1).isEmpty() && m.group(2).isEmpty())) {
                Map<String, String> h = new HashMap<>();
                h.put("Content-Range", "bytes */" + fileLen);
                h.put("X-Cache", "HIT");
                writeHead(out, 416, h, 0);
                return;
            }
            try {
                if (m.group(1).isEmpty()) {
                    long suffix = Long.parseLong(m.group(2));
                    start = Math.max(0, fileLen - suffix);
                    end = fileLen - 1;
                } else {
                    start = Long.parseLong(m.group(1));
                    end = m.group(2).isEmpty() ? fileLen - 1 : Math.min(Long.parseLong(m.group(2)), fileLen - 1);
                }
            } catch (Exception e) {
                start = 0;
                end = fileLen - 1;
            }
            if (start > end || start >= fileLen) {
                Map<String, String> h = new HashMap<>();
                h.put("Content-Range", "bytes */" + fileLen);
                h.put("X-Cache", "HIT");
                writeHead(out, 416, h, 0);
                return;
            }
            partial = true;
        }

        long length = end - start + 1;
        Map<String, String> h = new HashMap<>();
        h.put("Content-Type", "audio/mp4");
        h.put("Accept-Ranges", "bytes");
        h.put("X-Cache", "HIT");
        h.put("Cache-Control", "no-cache");
        h.put("Cross-Origin-Resource-Policy", "cross-origin");
        if (partial) h.put("Content-Range", "bytes " + start + "-" + end + "/" + fileLen);
        writeHead(out, partial ? 206 : 200, h, length);
        if (headOnly) return;

        RandomAccessFile raf = new RandomAccessFile(file, "r");
        try {
            raf.seek(start);
            byte[] buf = new byte[32768];
            long remaining = length;
            while (remaining > 0) {
                int want = (int) Math.min(buf.length, remaining);
                int n = raf.read(buf, 0, want);
                if (n <= 0) break;
                out.write(buf, 0, n);
                remaining -= n;
            }
            out.flush();
        } finally {
            try { raf.close(); } catch (Exception ignored) {}
        }
    }

    private void proxyRemote(String targetUrl, String rangeHeader, boolean headOnly, OutputStream out, String defaultContentType) throws IOException {
        HttpURLConnection conn = UpstreamClient.openConnection(targetUrl, 15000, 30000);
        conn.setRequestProperty("User-Agent", UpstreamClient.UA);
        conn.setRequestProperty("Referer", "https://www.172mix.com/");
        conn.setRequestProperty("Accept-Encoding", "identity");
        if (rangeHeader != null && !rangeHeader.isEmpty()) conn.setRequestProperty("Range", rangeHeader);

        int code;
        try {
            code = conn.getResponseCode();
        } catch (javax.net.ssl.SSLException sslErr) {
            conn.disconnect();
            conn = UpstreamClient.openConnection(targetUrl, 15000, 30000, true);
            conn.setRequestProperty("User-Agent", UpstreamClient.UA);
            conn.setRequestProperty("Referer", "https://www.172mix.com/");
            conn.setRequestProperty("Accept-Encoding", "identity");
            if (rangeHeader != null && !rangeHeader.isEmpty()) conn.setRequestProperty("Range", rangeHeader);
            try {
                code = conn.getResponseCode();
            } catch (IOException e2) {
                conn.disconnect();
                Map<String, String> h = new HashMap<>();
                h.put("Content-Type", "application/json; charset=utf-8");
                writeHead(out, 502, h, 0);
                return;
            }
        } catch (IOException e) {
            conn.disconnect();
            Map<String, String> h = new HashMap<>();
            h.put("Content-Type", "application/json; charset=utf-8");
            writeHead(out, 502, h, 0);
            return;
        }

        String contentType = conn.getContentType();
        if (contentType == null || contentType.isEmpty()) contentType = defaultContentType;
        String contentLength = conn.getHeaderField("Content-Length");
        String contentRange = conn.getHeaderField("Content-Range");
        String acceptRanges = conn.getHeaderField("Accept-Ranges");

        Map<String, String> h = new HashMap<>();
        h.put("Content-Type", contentType);
        h.put("Accept-Ranges", acceptRanges != null && !acceptRanges.isEmpty() ? acceptRanges : "bytes");
        h.put("X-Cache", "MISS");
        h.put("Cache-Control", "public, max-age=3600");
        h.put("Cross-Origin-Resource-Policy", "cross-origin");
        if (contentRange != null && !contentRange.isEmpty()) h.put("Content-Range", contentRange);
        long len = -1;
        if (contentLength != null) {
            try { len = Long.parseLong(contentLength.trim()); } catch (Exception ignored) {}
        }
        writeHead(out, code, h, len);
        if (headOnly) {
            conn.disconnect();
            return;
        }
        InputStream bodyStream = null;
        try {
            bodyStream = (code >= 200 && code < 300) ? conn.getInputStream() : conn.getErrorStream();
            if (bodyStream != null) {
                byte[] buf = new byte[32768];
                int n;
                while ((n = bodyStream.read(buf)) != -1) {
                    out.write(buf, 0, n);
                }
                out.flush();
            }
        } catch (IOException readErr) {
            // Client disconnected or upstream reset mid-stream: just stop quietly.
        } finally {
            if (bodyStream != null) {
                try { bodyStream.close(); } catch (Exception ignored) {}
            }
            conn.disconnect();
        }
    }

    private void handleImage(Request req, OutputStream out) throws IOException {
        String target = req.param("url");
        if (target == null || target.isEmpty()) {
            writeHead(out, 400, new HashMap<String, String>(), 0);
            return;
        }
        String host;
        try { host = new URL(target).getHost(); } catch (Exception e) {
            writeHead(out, 400, new HashMap<String, String>(), 0);
            return;
        }
        if (host == null || !host.endsWith("172mix.com")) {
            writeHead(out, 403, new HashMap<String, String>(), 0);
            return;
        }
        HttpURLConnection conn = null;
        try {
            conn = UpstreamClient.openConnection(target, 12000, 15000);
            conn.setRequestProperty("User-Agent", UpstreamClient.UA);
            conn.setRequestProperty("Referer", "https://www.172mix.com/");
            conn.setRequestProperty("Accept-Encoding", "identity");
            int code;
            try {
                code = conn.getResponseCode();
            } catch (javax.net.ssl.SSLException sslErr) {
                conn.disconnect();
                conn = UpstreamClient.openConnection(target, 12000, 15000, true);
                conn.setRequestProperty("User-Agent", UpstreamClient.UA);
                conn.setRequestProperty("Referer", "https://www.172mix.com/");
                conn.setRequestProperty("Accept-Encoding", "identity");
                code = conn.getResponseCode();
            }
            if (code < 200 || code >= 300) {
                Map<String, String> h = new HashMap<>();
                writeHead(out, code, h, 0);
                return;
            }
            String ct = conn.getContentType();
            if (ct == null || ct.isEmpty()) ct = "image/jpeg";
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            InputStream is = conn.getInputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = is.read(buf)) != -1) {
                bos.write(buf, 0, n);
                if (bos.size() > 8 * 1024 * 1024) break;
            }
            is.close();
            byte[] data = bos.toByteArray();
            Map<String, String> h = new HashMap<>();
            h.put("Content-Type", ct);
            h.put("Cache-Control", "public, max-age=86400");
            writeHead(out, 200, h, data.length);
            if (!"HEAD".equals(req.method)) {
                out.write(data);
                out.flush();
            }
        } catch (Exception e) {
            try { writeHead(out, 502, new HashMap<String, String>(), 0); } catch (Exception ignored) {}
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    // ------------------------------------------------------------------ Static web assets
    private static final Map<String, String> MIME = new HashMap<>();
    static {
        MIME.put(".html", "text/html; charset=utf-8");
        MIME.put(".css", "text/css; charset=utf-8");
        MIME.put(".js", "application/javascript; charset=utf-8");
        MIME.put(".mjs", "application/javascript; charset=utf-8");
        MIME.put(".json", "application/json; charset=utf-8");
        MIME.put(".svg", "image/svg+xml");
        MIME.put(".png", "image/png");
        MIME.put(".jpg", "image/jpeg");
        MIME.put(".jpeg", "image/jpeg");
        MIME.put(".ico", "image/x-icon");
        MIME.put(".webmanifest", "application/manifest+json; charset=utf-8");
    }

    private void serveStatic(Request req, OutputStream out) throws IOException {
        String rel = req.path.equals("/") ? "index.html" : req.path.substring(1);
        if (rel.contains("..") || rel.startsWith("/")) {
            writeHead(out, 403, new HashMap<String, String>(), 0);
            return;
        }
        String assetPath = "www/" + rel;
        InputStream is;
        try {
            is = assets.open(assetPath);
        } catch (IOException notFound) {
            byte[] msg = "Not Found".getBytes(StandardCharsets.UTF_8);
            Map<String, String> h = new HashMap<>();
            h.put("Content-Type", "text/plain; charset=utf-8");
            writeHead(out, 404, h, msg.length);
            if (!"HEAD".equals(req.method)) out.write(msg);
            return;
        }
        byte[] data;
        try {
            data = readAll(is);
        } finally {
            try { is.close(); } catch (Exception ignored) {}
        }
        String lower = rel.toLowerCase(Locale.ROOT);
        String ext = "";
        int dot = lower.lastIndexOf('.');
        if (dot >= 0) ext = lower.substring(dot);
        String mime = MIME.get(ext);
        if (mime == null) mime = "application/octet-stream";
        Map<String, String> h = new HashMap<>();
        h.put("Content-Type", mime);
        boolean noCache = ext.equals(".html") || ext.equals(".js") || ext.equals(".css") || ext.equals(".json");
        h.put("Cache-Control", noCache ? "no-cache" : "public, max-age=3600");
        writeHead(out, 200, h, data.length);
        if (!"HEAD".equals(req.method)) {
            out.write(data);
            out.flush();
        }
    }

    private static byte[] readAll(InputStream is) throws IOException {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = is.read(buf)) != -1) bos.write(buf, 0, n);
        return bos.toByteArray();
    }
}
