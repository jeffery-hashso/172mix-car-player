package com.mix172.carplayer;

import android.content.Context;
import android.os.Environment;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Offline audio cache for Android head units.
 * Files live in getExternalFilesDir(DIRECTORY_MUSIC)/172mix_cache/{id}.m4a — app-specific external
 * storage, wiped automatically on uninstall, no sensitive storage permission required (Android 6–14).
 * Favorites metadata is mirrored into 172mix_cache/favorites.json.
 */
public final class OfflineCacheManager {

    private static final String TAG = "172MixCache";
    public static final int MAX_CONCURRENT = 2;
    private static final String DIR_NAME = "172mix_cache";

    private static volatile OfflineCacheManager sInstance;

    public static OfflineCacheManager getInstance(Context context) {
        if (sInstance == null) {
            synchronized (OfflineCacheManager.class) {
                if (sInstance == null) sInstance = new OfflineCacheManager(context.getApplicationContext());
            }
        }
        return sInstance;
    }

    /** Returns the cached audio file for a track id, or null when not cached. */
    public static File getCachedFile(Context context, String trackId) {
        try {
            OfflineCacheManager mgr = getInstance(context);
            return mgr.getCachedFileInternal(trackId);
        } catch (Throwable t) {
            return null;
        }
    }

    public static boolean isCached(Context context, String trackId) {
        File f = getCachedFile(context, trackId);
        return f != null && f.exists() && f.length() > 0;
    }

    // ------------------------------------------------------------------ Model
    private static final class Progress {
        volatile int percent = 0;
        volatile long loaded = 0;
        volatile long total = 0;
        volatile boolean queued = true;
        volatile long startedAt = System.currentTimeMillis();
        final String name;
        final String category;

        Progress(String name, String category) {
            this.name = name == null ? "" : name;
            this.category = category == null ? "" : category;
        }
    }

    private static final class Job {
        final String id;
        final String name;
        final String category;
        final String cover;
        volatile boolean cancelled = false;

        Job(String id, String name, String category, String cover) {
            this.id = id;
            this.name = name == null ? "" : name;
            this.category = category == null ? "" : category;
            this.cover = cover == null ? "" : cover;
        }
    }

    private final Context appContext;
    private final File cacheDir;
    private final File indexFile;
    private final File favoritesFile;
    private final File customWallpaperFile;

    private final Map<String, JSONObject> cached = new ConcurrentHashMap<>();
    private final Map<String, Progress> downloading = new ConcurrentHashMap<>();
    private final Map<String, Job> activeJobs = new ConcurrentHashMap<>();
    private final Map<String, String> failed = new ConcurrentHashMap<>();
    private final Object schedulerLock = new Object();
    private final ArrayDeque<Job> queue = new ArrayDeque<>();
    private final ExecutorService executor = Executors.newFixedThreadPool(MAX_CONCURRENT);
    private volatile int activeCount = 0;
    private volatile String cachedFavoritesJson = "[]";

    private OfflineCacheManager(Context appContext) {
        this.appContext = appContext;
        File dir = null;
        try {
            File base = appContext.getExternalFilesDir(Environment.DIRECTORY_MUSIC);
            if (base != null) dir = new File(base, DIR_NAME);
        } catch (Throwable ignored) {}
        if (dir == null) dir = new File(appContext.getFilesDir(), DIR_NAME);
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        if (!dir.canWrite()) {
            dir = new File(appContext.getFilesDir(), DIR_NAME);
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        this.cacheDir = dir;
        this.indexFile = new File(dir, "index.json");
        this.favoritesFile = new File(dir, "favorites.json");
        this.customWallpaperFile = new File(dir, "custom_bg.jpg");
        loadIndex();
        loadFavorites();
        Log.i(TAG, "cache dir = " + dir.getAbsolutePath());
    }

    public File getCacheDir() {
        return cacheDir;
    }

    public static String sanitizeId(String id) {
        if (id == null) return "";
        String s = id.replaceAll("[^0-9]", "");
        return s.length() > 20 ? s.substring(0, 20) : s;
    }

    // ------------------------------------------------------------------ Index persistence
    private void loadIndex() {
        try {
            if (!indexFile.exists()) return;
            String raw = readFile(indexFile);
            JSONObject idx = new JSONObject(raw);
            JSONObject c = idx.optJSONObject("cached");
            if (c == null) return;
            Iterator<String> keys = c.keys();
            while (keys.hasNext()) {
                String id = sanitizeId(keys.next());
                if (id.isEmpty()) continue;
                File f = new File(cacheDir, id + ".m4a");
                if (!f.exists() || f.length() <= 0) continue;
                JSONObject meta = c.optJSONObject(id);
                if (meta == null) meta = new JSONObject();
                meta.put("size", f.length());
                cached.put(id, meta);
            }
        } catch (Throwable t) {
            Log.w(TAG, "loadIndex failed: " + t.getMessage());
        }
    }

    private void saveIndex() {
        synchronized (schedulerLock) {
            try {
                JSONObject root = new JSONObject();
                root.put("version", 1);
                root.put("updatedAt", System.currentTimeMillis());
                JSONObject c = new JSONObject();
                for (Map.Entry<String, JSONObject> e : cached.entrySet()) {
                    File f = new File(cacheDir, e.getKey() + ".m4a");
                    if (!f.exists()) continue;
                    c.put(e.getKey(), e.getValue());
                }
                root.put("cached", c);
                writeFileAtomic(indexFile, root.toString().getBytes(StandardCharsets.UTF_8));
            } catch (Throwable t) {
                Log.w(TAG, "saveIndex failed: " + t.getMessage());
            }
        }
    }

    private void writeFileAtomic(File dst, byte[] data) throws IOException {
        File tmp = new File(dst.getParentFile(), dst.getName() + ".tmp");
        FileOutputStream fos = new FileOutputStream(tmp);
        try {
            fos.write(data);
            fos.flush();
            try { fos.getFD().sync(); } catch (Exception ignored) {}
        } finally {
            try { fos.close(); } catch (Exception ignored) {}
        }
        if (dst.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dst.delete();
        }
        if (!tmp.renameTo(dst)) {
            // Fallback copy
            FileOutputStream out = new FileOutputStream(dst);
            FileInputStream in = new FileInputStream(tmp);
            try {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
                out.flush();
            } finally {
                try { in.close(); } catch (Exception ignored) {}
                try { out.close(); } catch (Exception ignored) {}
            }
            //noinspection ResultOfMethodCallIgnored
            tmp.delete();
        }
    }

    private static String readFile(File f) throws IOException {
        FileInputStream in = new FileInputStream(f);
        try {
            return UpstreamClient.readStream(in);
        } finally {
            try { in.close(); } catch (Exception ignored) {}
        }
    }

    // ------------------------------------------------------------------ Favorites metadata
    private void loadFavorites() {
        try {
            if (favoritesFile.exists()) {
                String raw = readFile(favoritesFile).trim();
                if (raw.startsWith("[")) {
                    cachedFavoritesJson = raw;
                } else if (raw.startsWith("{")) {
                    JSONArray arr = new JSONObject(raw).optJSONArray("favorites");
                    if (arr != null) cachedFavoritesJson = arr.toString();
                }
            }
        } catch (Throwable t) {
            Log.w(TAG, "loadFavorites failed: " + t.getMessage());
        }
    }

    /** Persist favorites metadata (JSON array string or {favorites:[...]}). */
    public synchronized void saveFavorites(String json) {
        try {
            if (json == null) return;
            String trimmed = json.trim();
            JSONArray arr;
            if (trimmed.startsWith("[")) {
                arr = new JSONArray(trimmed);
            } else {
                JSONObject o = new JSONObject(trimmed);
                arr = o.optJSONArray("favorites");
                if (arr == null) arr = new JSONArray();
            }
            cachedFavoritesJson = arr.toString();
            writeFileAtomic(favoritesFile, cachedFavoritesJson.getBytes(StandardCharsets.UTF_8));
        } catch (Throwable t) {
            Log.w(TAG, "saveFavorites failed: " + t.getMessage());
        }
    }

    public String getFavoritesJson() {
        return cachedFavoritesJson;
    }

    // ------------------------------------------------------------------ Download API
    public JSONObject requestDownload(JSONObject body) {
        try {
            String id = sanitizeId(body != null ? body.optString("id", "") : "");
            if (id.isEmpty()) {
                JSONObject err = new JSONObject();
                err.put("ok", false);
                err.put("status", "invalid");
                err.put("error", "Invalid track id");
                return err;
            }
            JSONObject res = new JSONObject();
            File existing = new File(cacheDir, id + ".m4a");
            if (existing.exists() && existing.length() > 0) {
                if (!cached.containsKey(id)) rebuildMeta(id, existing);
                res.put("ok", true);
                res.put("id", id);
                res.put("status", "cached");
                return res;
            }
            synchronized (schedulerLock) {
                if (downloading.containsKey(id)) {
                    Progress p = downloading.get(id);
                    res.put("ok", true);
                    res.put("id", id);
                    res.put("status", p != null && p.queued ? "queued" : "downloading");
                    return res;
                }
                failed.remove(id);
                Job job = new Job(id,
                        body.optString("name", ""),
                        body.optString("category", ""),
                        body.optString("cover", ""));
                downloading.put(id, new Progress(job.name, job.category));
                queue.addLast(job);
                pumpLocked();
                res.put("ok", true);
                res.put("id", id);
                res.put("status", "started");
                return res;
            }
        } catch (Throwable t) {
            try {
                JSONObject err = new JSONObject();
                err.put("ok", false);
                err.put("error", t.getMessage() == null ? "error" : t.getMessage());
                return err;
            } catch (Exception e) {
                return new JSONObject();
            }
        }
    }

    private void rebuildMeta(String id, File f) {
        try {
            JSONObject meta = new JSONObject();
            meta.put("size", f.length());
            meta.put("cachedAt", f.lastModified());
            meta.put("name", "");
            meta.put("category", "");
            meta.put("cover", "");
            cached.put(id, meta);
            saveIndex();
        } catch (Exception ignored) {}
    }

    private void pumpLocked() {
        while (activeCount < MAX_CONCURRENT && !queue.isEmpty()) {
            final Job job = queue.pollFirst();
            if (job == null || job.cancelled) continue;
            Progress p = downloading.get(job.id);
            if (p == null) continue;
            p.queued = false;
            p.startedAt = System.currentTimeMillis();
            activeJobs.put(job.id, job);
            activeCount++;
            try {
                executor.execute(new Runnable() {
                    @Override
                    public void run() {
                        runJob(job);
                    }
                });
            } catch (Throwable t) {
                activeJobs.remove(job.id);
                downloading.remove(job.id);
                activeCount--;
                failed.put(job.id, "executor rejected");
            }
        }
    }

    private void runJob(Job job) {
        final String id = job.id;
        Progress p = downloading.get(id);
        File tmp = new File(cacheDir, id + ".tmp");
        File dst = new File(cacheDir, id + ".m4a");
        HttpURLConnection conn = null;
        try {
            if (p == null) return;
            if (job.cancelled) throw new IOException("cancelled");

            JSONObject detail = UpstreamClient.getTrackDetailJson(id);
            String audioUrl = detail.optString("audioUrl", "");
            if (audioUrl.isEmpty()) throw new IOException("无法解析音频地址");
            if (job.cancelled) throw new IOException("cancelled");

            conn = UpstreamClient.openConnection(audioUrl, 15000, 30000);
            conn.setRequestProperty("User-Agent", UpstreamClient.UA);
            conn.setRequestProperty("Referer", "https://www.172mix.com/");
            conn.setRequestProperty("Accept-Encoding", "identity");
            int code;
            try {
                code = conn.getResponseCode();
            } catch (javax.net.ssl.SSLException sslErr) {
                conn.disconnect();
                conn = UpstreamClient.openConnection(audioUrl, 15000, 30000, true);
                conn.setRequestProperty("User-Agent", UpstreamClient.UA);
                conn.setRequestProperty("Referer", "https://www.172mix.com/");
                conn.setRequestProperty("Accept-Encoding", "identity");
                code = conn.getResponseCode();
            }
            if (code != 200 && code != 206) throw new IOException("Upstream HTTP " + code);

            long total = 0;
            try { total = conn.getContentLengthLong(); } catch (Throwable ignored) {}
            if (total <= 0) {
                String cl = conn.getHeaderField("Content-Length");
                if (cl != null) {
                    try { total = Long.parseLong(cl.trim()); } catch (Exception ignored) {}
                }
            }
            p.total = total;

            long loaded = 0;
            long lastTick = 0;
            InputStream in = conn.getInputStream();
            FileOutputStream out = new FileOutputStream(tmp);
            try {
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) != -1) {
                    if (job.cancelled) throw new IOException("cancelled");
                    out.write(buf, 0, n);
                    loaded += n;
                    p.loaded = loaded;
                    long now = System.currentTimeMillis();
                    if (total > 0) {
                        p.percent = (int) Math.min(99, loaded * 100 / total);
                    } else if (now - lastTick > 250) {
                        p.percent = (int) Math.min(95, loaded * 100 / (loaded + 2 * 1024 * 1024));
                    }
                    lastTick = now;
                }
                out.flush();
                try { out.getFD().sync(); } catch (Exception ignored) {}
            } finally {
                try { in.close(); } catch (Exception ignored) {}
                try { out.close(); } catch (Exception ignored) {}
            }
            try { conn.disconnect(); } catch (Exception ignored) {}
            conn = null;

            if (loaded == 0) throw new IOException("Empty audio stream");
            if (job.cancelled) throw new IOException("cancelled");

            if (dst.exists()) {
                //noinspection ResultOfMethodCallIgnored
                dst.delete();
            }
            if (!tmp.renameTo(dst)) throw new IOException("Failed to move cache file into place");
            if (job.cancelled) {
                //noinspection ResultOfMethodCallIgnored
                dst.delete();
                return;
            }
            JSONObject meta = new JSONObject();
            meta.put("size", dst.length());
            meta.put("cachedAt", System.currentTimeMillis());
            meta.put("name", detail.optString("name", job.name));
            meta.put("category", detail.optString("category", job.category));
            meta.put("cover", job.cover.isEmpty() ? detail.optString("cover", "") : job.cover);
            cached.put(id, meta);
            saveIndex();
            Log.i(TAG, "cached " + id + " (" + dst.length() + " bytes) " + meta.optString("name"));
        } catch (Throwable t) {
            //noinspection ResultOfMethodCallIgnored
            tmp.delete();
            if (!job.cancelled) {
                failed.put(id, t.getMessage() == null ? "download failed" : t.getMessage());
                Log.w(TAG, "download failed " + id + ": " + t.getMessage());
            }
        } finally {
            if (conn != null) {
                try { conn.disconnect(); } catch (Exception ignored) {}
            }
            activeJobs.remove(id);
            downloading.remove(id);
            synchronized (schedulerLock) {
                activeCount = Math.max(0, activeCount - 1);
                pumpLocked();
            }
        }
    }

    public JSONObject remove(String rawId) {
        JSONObject res = new JSONObject();
        try {
            String id = sanitizeId(rawId);
            if (id.isEmpty()) {
                res.put("ok", false);
                res.put("error", "Invalid track id");
                return res;
            }
            cancelJobLocked(id);
            //noinspection ResultOfMethodCallIgnored
            new File(cacheDir, id + ".m4a").delete();
            //noinspection ResultOfMethodCallIgnored
            new File(cacheDir, id + ".tmp").delete();
            cached.remove(id);
            failed.remove(id);
            saveIndex();
            res.put("ok", true);
            res.put("removed", id);
            res.put("totalBytes", totalBytes());
            return res;
        } catch (Throwable t) {
            try { res.put("ok", false); res.put("error", String.valueOf(t.getMessage())); } catch (Exception ignored) {}
            return res;
        }
    }

    private void cancelJobLocked(String id) {
        synchronized (schedulerLock) {
            List<Job> toRemove = new ArrayList<>();
            for (Job j : queue) if (j.id.equals(id)) toRemove.add(j);
            for (Job j : toRemove) {
                j.cancelled = true;
                queue.remove(j);
            }
            Job active = activeJobs.get(id);
            if (active != null) active.cancelled = true;
            downloading.remove(id);
        }
    }

    public JSONObject removeAll() {
        JSONObject res = new JSONObject();
        try {
            synchronized (schedulerLock) {
                for (Job j : queue) j.cancelled = true;
                queue.clear();
                for (Job j : activeJobs.values()) j.cancelled = true;
                downloading.clear();
            }
            for (String id : new ArrayList<>(cached.keySet())) {
                //noinspection ResultOfMethodCallIgnored
                new File(cacheDir, id + ".m4a").delete();
            }
            File[] files = cacheDir.listFiles();
            if (files != null) {
                for (File f : files) {
                    String n = f.getName();
                    if (n.endsWith(".m4a") || n.endsWith(".tmp")) {
                        //noinspection ResultOfMethodCallIgnored
                        f.delete();
                    }
                }
            }
            cached.clear();
            failed.clear();
            saveIndex();
            res.put("ok", true);
            res.put("removed", "all");
            res.put("totalBytes", 0);
            return res;
        } catch (Throwable t) {
            try { res.put("ok", false); res.put("error", String.valueOf(t.getMessage())); } catch (Exception ignored) {}
            return res;
        }
    }

    // ------------------------------------------------------------------ Query
    public File getCachedFileInternal(String rawId) {
        String id = sanitizeId(rawId);
        if (id.isEmpty()) return null;
        File f = new File(cacheDir, id + ".m4a");
        return (f.exists() && f.isFile() && f.length() > 0) ? f : null;
    }

    public long totalBytes() {
        long total = 0;
        for (String id : cached.keySet()) {
            File f = new File(cacheDir, id + ".m4a");
            if (f.exists()) total += f.length();
        }
        return total;
    }

    /** Same JSON contract as Node server.mjs GET /api/cache/status. */
    public JSONObject statusJson() {
        JSONObject root = new JSONObject();
        try {
            JSONObject c = new JSONObject();
            long total = 0;
            for (Map.Entry<String, JSONObject> e : cached.entrySet()) {
                File f = new File(cacheDir, e.getKey() + ".m4a");
                if (!f.exists() || f.length() <= 0) continue;
                JSONObject meta = e.getValue();
                JSONObject copy = new JSONObject();
                copy.put("size", f.length());
                copy.put("cachedAt", meta.optLong("cachedAt", f.lastModified()));
                copy.put("name", meta.optString("name", ""));
                copy.put("category", meta.optString("category", ""));
                copy.put("cover", meta.optString("cover", ""));
                c.put(e.getKey(), copy);
                total += f.length();
            }
            JSONObject d = new JSONObject();
            for (Map.Entry<String, Progress> e : downloading.entrySet()) {
                Progress p = e.getValue();
                JSONObject o = new JSONObject();
                o.put("percent", p.percent);
                o.put("loaded", p.loaded);
                o.put("total", p.total);
                o.put("name", p.name);
                o.put("category", p.category);
                o.put("queued", p.queued);
                o.put("startedAt", p.startedAt);
                d.put(e.getKey(), o);
            }
            JSONObject fl = new JSONObject();
            for (Map.Entry<String, String> e : failed.entrySet()) {
                JSONObject o = new JSONObject();
                o.put("error", e.getValue());
                o.put("at", System.currentTimeMillis());
                fl.put(e.getKey(), o);
            }
            int queuedCount;
            synchronized (schedulerLock) {
                queuedCount = queue.size();
            }
            root.put("cached", c);
            root.put("downloading", d);
            root.put("failed", fl);
            root.put("totalBytes", total);
            root.put("active", Math.max(0, activeCount));
            root.put("queued", queuedCount);
        } catch (Throwable t) {
            Log.w(TAG, "statusJson failed: " + t.getMessage());
        }
        return root;
    }

    // ------------------------------------------------------------------ Custom wallpaper (disk-persisted)
    /** File holding the user's custom background image: 172mix_cache/custom_bg.jpg */
    public File getCustomWallpaperFile() {
        return customWallpaperFile;
    }

    /** Atomically persist JPEG/PNG/WebP wallpaper bytes to 172mix_cache/custom_bg.jpg */
    public boolean saveCustomWallpaper(byte[] data) {
        if (data == null || data.length < 16) return false;
        try {
            writeFileAtomic(customWallpaperFile, data);
            Log.i(TAG, "custom wallpaper saved (" + data.length + " bytes)");
            return true;
        } catch (Throwable t) {
            Log.w(TAG, "saveCustomWallpaper failed: " + t.getMessage());
            return false;
        }
    }

    public boolean deleteCustomWallpaper() {
        try {
            if (customWallpaperFile.exists()) {
                //noinspection ResultOfMethodCallIgnored
                customWallpaperFile.delete();
            }
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    /** Expose cache dir path for debug/README. */
    public String describeLocation() {
        return cacheDir.getAbsolutePath();
    }
}
