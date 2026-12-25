package com.mix172.carplayer;

import android.content.Context;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Real PCM Waveform & DJ Breakdown->BassDrop analyzer (pure Android SDK 23+ MediaExtractor + MediaCodec).
 * Zero extra permissions. Supports both offline cached files (128-point full scan, <0.6s) and
 * remote streaming 40-90 min DJ mixes (56-point sparse seek scan, interpolated to 128 bars).
 * Results are cached on disk at 172mix_cache/drops/{trackId}.json.
 */
public final class DropAnalyzer {

    private static final String TAG = "172MixDrops";
    private static final int OUT_BARS = 128;
    private static final int REMOTE_SAMPLES = 52;
    private static final long MAX_ANALYZE_MS = 14000L;

    private static final ConcurrentHashMap<String, Object> TRACK_LOCKS = new ConcurrentHashMap<>();

    private DropAnalyzer() {}

    private static File getDropsDir(Context ctx) {
        File base = OfflineCacheManager.getInstance(ctx).getCacheDir();
        File dir = new File(base, "drops");
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        return dir;
    }

    public static File getCacheFile(Context ctx, String rawId) {
        String id = OfflineCacheManager.sanitizeId(rawId);
        if (id.isEmpty()) return null;
        return new File(getDropsDir(ctx), id + ".json");
    }

    public static JSONObject readCached(Context ctx, String rawId) {
        try {
            File f = getCacheFile(ctx, rawId);
            if (f == null || !f.exists() || f.length() < 32) return null;
            FileInputStream in = new FileInputStream(f);
            String raw;
            try {
                raw = UpstreamClient.readStream(in);
            } finally {
                try { in.close(); } catch (Exception ignored) {}
            }
            JSONObject obj = new JSONObject(raw);
            JSONArray wf = obj.optJSONArray("waveform");
            if (wf != null && wf.length() >= 16) {
                obj.put("ready", true);
                return obj;
            }
        } catch (Throwable t) {
            Log.w(TAG, "readCached failed: " + t.getMessage());
        }
        return null;
    }

    public static boolean saveCached(Context ctx, String rawId, JSONObject obj) {
        try {
            File f = getCacheFile(ctx, rawId);
            if (f == null || obj == null) return false;
            File tmp = new File(f.getParentFile(), f.getName() + ".tmp");
            FileOutputStream fos = new FileOutputStream(tmp);
            try {
                fos.write(obj.toString().getBytes(StandardCharsets.UTF_8));
                fos.flush();
            } finally {
                try { fos.close(); } catch (Exception ignored) {}
            }
            if (f.exists()) {
                //noinspection ResultOfMethodCallIgnored
                f.delete();
            }
            return tmp.renameTo(f);
        } catch (Throwable t) {
            Log.w(TAG, "saveCached failed: " + t.getMessage());
            return false;
        }
    }

    /**
     * Returns cached waveform+drops JSON immediately if present, otherwise decodes sparse PCM
     * frames via MediaExtractor + MediaCodec, detects Breakdown->BassDrop timestamps, persists
     * to disk, and returns the JSON. Deduplicated per trackId.
     */
    public static JSONObject getOrAnalyze(Context ctx, String rawId) {
        String id = OfflineCacheManager.sanitizeId(rawId);
        JSONObject notReady = new JSONObject();
        try { notReady.put("ready", false); } catch (Exception ignored) {}
        if (id.isEmpty()) return notReady;

        JSONObject hit = readCached(ctx, id);
        if (hit != null) return hit;

        Object lock = TRACK_LOCKS.get(id);
        if (lock == null) {
            Object created = new Object();
            Object prev = TRACK_LOCKS.putIfAbsent(id, created);
            lock = prev != null ? prev : created;
        }

        synchronized (lock) {
            try {
                JSONObject hit2 = readCached(ctx, id);
                if (hit2 != null) return hit2;

                JSONObject analyzed = analyzeInternal(ctx, id);
                if (analyzed != null && analyzed.optBoolean("ready", false)) {
                    saveCached(ctx, id, analyzed);
                    return analyzed;
                }
            } catch (Throwable t) {
                Log.w(TAG, "analyze " + id + " failed: " + t.getMessage());
            } finally {
                TRACK_LOCKS.remove(id, lock);
            }
        }
        return notReady;
    }

    private static JSONObject analyzeInternal(Context ctx, String id) throws Exception {
        long tStart = System.currentTimeMillis();
        File localFile = OfflineCacheManager.getCachedFile(ctx, id);
        boolean isLocal = localFile != null && localFile.exists() && localFile.length() > 1024;

        MediaExtractor extractor = new MediaExtractor();
        MediaCodec codec = null;
        try {
            if (isLocal) {
                extractor.setDataSource(localFile.getAbsolutePath());
            } else {
                JSONObject detail = UpstreamClient.getTrackDetailJson(id);
                String audioUrl = detail.optString("audioUrl", "");
                if (audioUrl.isEmpty()) return null;
                Map<String, String> headers = new HashMap<>();
                headers.put("User-Agent", UpstreamClient.UA);
                headers.put("Referer", "https://www.172mix.com/");
                extractor.setDataSource(audioUrl, headers);
            }

            int audioTrack = -1;
            MediaFormat format = null;
            for (int i = 0; i < extractor.getTrackCount(); i++) {
                MediaFormat f = extractor.getTrackFormat(i);
                String mime = f.getString(MediaFormat.KEY_MIME);
                if (mime != null && mime.startsWith("audio/")) {
                    audioTrack = i;
                    format = f;
                    break;
                }
            }
            if (audioTrack < 0 || format == null) return null;

            extractor.selectTrack(audioTrack);
            long durationUs = format.containsKey(MediaFormat.KEY_DURATION)
                    ? format.getLong(MediaFormat.KEY_DURATION) : 0L;
            if (durationUs < 15_000_000L) return null; // < 15s

            String mime = format.getString(MediaFormat.KEY_MIME);
            int sampleRate = format.containsKey(MediaFormat.KEY_SAMPLE_RATE)
                    ? format.getInteger(MediaFormat.KEY_SAMPLE_RATE) : 44100;
            int channels = format.containsKey(MediaFormat.KEY_CHANNEL_COUNT)
                    ? format.getInteger(MediaFormat.KEY_CHANNEL_COUNT) : 2;

            codec = MediaCodec.createDecoderByType(mime);
            codec.configure(format, null, null, 0);
            codec.start();

            int sampleCount = isLocal ? OUT_BARS : REMOTE_SAMPLES;
            double[] rawRms = new double[sampleCount];
            double[] rawBass = new double[sampleCount];
            boolean[] valid = new boolean[sampleCount];

            // 1-pole ~150Hz low-pass coefficient for DJ kick drum & sub-bass isolation
            double rc = 1.0 / (2.0 * Math.PI * 150.0);
            double dt = 1.0 / Math.max(8000, sampleRate);
            double alpha = dt / (rc + dt);

            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            int framesPerPoint = isLocal ? 3 : 2;
            int validCount = 0;

            for (int p = 0; p < sampleCount; p++) {
                if (!isLocal && (System.currentTimeMillis() - tStart) > MAX_ANALYZE_MS) {
                    break;
                }
                long targetUs = (long) (((p + 0.5) / sampleCount) * durationUs);
                extractor.seekTo(targetUs, MediaExtractor.SEEK_TO_CLOSEST_SYNC);
                codec.flush();

                double sumSq = 0.0;
                double bassSq = 0.0;
                int monoSamples = 0;
                double lp = 0.0;
                boolean lpInit = false;

                int queued = 0;
                int attempts = 0;
                while (attempts < 12 && (queued < framesPerPoint || monoSamples < 1024)) {
                    attempts++;
                    if (queued < framesPerPoint) {
                        int inIdx = codec.dequeueInputBuffer(8000);
                        if (inIdx >= 0) {
                            ByteBuffer inBuf = codec.getInputBuffer(inIdx);
                            if (inBuf != null) {
                                inBuf.clear();
                                int sz = extractor.readSampleData(inBuf, 0);
                                if (sz > 0) {
                                    long pts = extractor.getSampleTime();
                                    codec.queueInputBuffer(inIdx, 0, sz, pts, 0);
                                    extractor.advance();
                                    queued++;
                                } else {
                                    codec.queueInputBuffer(inIdx, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                                    queued = framesPerPoint;
                                }
                            }
                        }
                    }

                    int outIdx = codec.dequeueOutputBuffer(info, 12000);
                    if (outIdx >= 0) {
                        ByteBuffer outBuf = codec.getOutputBuffer(outIdx);
                        if (outBuf != null && info.size > 0) {
                            outBuf.position(info.offset);
                            outBuf.limit(info.offset + info.size);
                            outBuf.order(ByteOrder.LITTLE_ENDIAN);
                            int shorts = info.size / 2;
                            int ch = Math.max(1, channels);
                            int i = 0;
                            while (i + ch <= shorts) {
                                float acc = 0f;
                                for (int c = 0; c < ch; c++) {
                                    acc += outBuf.getShort();
                                }
                                double s = (acc / ch) / 32768.0;
                                if (!lpInit) {
                                    lp = s;
                                    lpInit = true;
                                } else {
                                    lp += alpha * (s - lp);
                                }
                                sumSq += s * s;
                                bassSq += lp * lp;
                                monoSamples++;
                                i += ch;
                            }
                        }
                        codec.releaseOutputBuffer(outIdx, false);
                    } else if (outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                        MediaFormat outFmt = codec.getOutputFormat();
                        if (outFmt.containsKey(MediaFormat.KEY_SAMPLE_RATE)) {
                            sampleRate = outFmt.getInteger(MediaFormat.KEY_SAMPLE_RATE);
                            dt = 1.0 / Math.max(8000, sampleRate);
                            alpha = dt / (rc + dt);
                        }
                        if (outFmt.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) {
                            channels = outFmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                        }
                    }
                }

                if (monoSamples > 64) {
                    rawRms[p] = Math.sqrt(sumSq / monoSamples);
                    rawBass[p] = Math.sqrt(bassSq / monoSamples);
                    valid[p] = true;
                    validCount++;
                }
            }

            if (validCount < 16) return null;

            // Fill any missing slots via nearest neighbor
            double lastW = 0.05, lastB = 0.05;
            for (int p = 0; p < sampleCount; p++) {
                if (valid[p]) {
                    lastW = rawRms[p];
                    lastB = rawBass[p];
                } else {
                    rawRms[p] = lastW;
                    rawBass[p] = lastB;
                }
            }

            // Normalize using 96th percentile so isolated clicks don't crush visual dynamic range
            double normW = percentile(rawRms, 0.96);
            double normB = percentile(rawBass, 0.96);
            if (normW < 1e-6) normW = 1.0;
            if (normB < 1e-6) normB = 1.0;

            double[] wNorm = new double[sampleCount];
            double[] bNorm = new double[sampleCount];
            for (int p = 0; p < sampleCount; p++) {
                wNorm[p] = Math.max(0.05, Math.min(1.0, rawRms[p] / normW));
                bNorm[p] = Math.max(0.05, Math.min(1.0, rawBass[p] / normB));
            }

            double[] wave128 = resample(wNorm, OUT_BARS);
            double[] bass128 = resample(bNorm, OUT_BARS);

            double durationSec = durationUs / 1_000_000.0;
            List<Integer> drops = detectDrops(wave128, bass128, durationSec);

            JSONArray wfArr = new JSONArray();
            JSONArray bsArr = new JSONArray();
            for (int i = 0; i < OUT_BARS; i++) {
                wfArr.put(Math.round(wave128[i] * 1000.0) / 1000.0);
                bsArr.put(Math.round(bass128[i] * 1000.0) / 1000.0);
            }
            JSONArray drArr = new JSONArray();
            for (Integer d : drops) drArr.put(d);

            JSONObject res = new JSONObject();
            res.put("ready", true);
            res.put("id", id);
            res.put("duration", (int) Math.round(durationSec));
            res.put("waveform", wfArr);
            res.put("bass", bsArr);
            res.put("drops", drArr);
            res.put("method", isLocal ? "android-local-pcm-bass" : "android-stream-pcm-bass");
            res.put("analyzedMs", System.currentTimeMillis() - tStart);

            Log.i(TAG, "analyzed track " + id + " (" + (int) durationSec + "s, "
                    + (isLocal ? "local" : "stream") + ") -> " + drops.size()
                    + " drops in " + (System.currentTimeMillis() - tStart) + "ms");
            return res;
        } finally {
            if (codec != null) {
                try { codec.stop(); } catch (Throwable ignored) {}
                try { codec.release(); } catch (Throwable ignored) {}
            }
            try { extractor.release(); } catch (Throwable ignored) {}
        }
    }

    private static double percentile(double[] src, double pct) {
        double[] copy = Arrays.copyOf(src, src.length);
        Arrays.sort(copy);
        int idx = Math.max(0, Math.min(copy.length - 1, (int) Math.floor(copy.length * pct)));
        return copy[idx];
    }

    private static double[] resample(double[] src, int targetLen) {
        if (src.length == targetLen) return src;
        double[] out = new double[targetLen];
        for (int i = 0; i < targetLen; i++) {
            double pos = (i * (src.length - 1.0)) / (targetLen - 1.0);
            int lo = (int) Math.floor(pos);
            int hi = Math.min(src.length - 1, lo + 1);
            double frac = pos - lo;
            out[i] = src[lo] * (1.0 - frac) + src[hi] * frac;
        }
        return out;
    }

    /**
     * DJ Mix Breakdown -> BassDrop detector:
     * Scores each bar by 65% sub-bass (40-150Hz kick) + 35% broadband RMS.
     * Finds transitions where a breakdown/mix-out valley (<=0.48) surges into a sustained bass drop (>=0.62).
     */
    private static List<Integer> detectDrops(double[] wave, double[] bass, double dur) {
        int n = wave.length;
        List<Integer> drops = new ArrayList<>();
        if (n < 16 || dur < 20.0) return drops;

        double secPerBar = dur / n;
        double[] score = new double[n];
        for (int i = 0; i < n; i++) {
            score[i] = 0.65 * bass[i] + 0.35 * wave[i];
        }

        int minGapSec = dur >= 900.0 ? 95 : 32;
        for (int i = 3; i < n - 2; i++) {
            int t = (int) Math.round(i * secPerBar);
            if (t < 12 || t > dur - 20.0) continue;

            double minPrev = 1.0;
            for (int k = Math.max(0, i - 7); k < i; k++) {
                if (score[k] < minPrev) minPrev = score[k];
            }
            double postAvg = (score[i] + score[i + 1] + score[Math.min(n - 1, i + 2)]) / 3.0;
            double surge = score[i] - minPrev;
            if (minPrev <= 0.48 && postAvg >= 0.62 && surge >= 0.22) {
                if (drops.isEmpty() || (t - drops.get(drops.size() - 1)) >= minGapSec) {
                    drops.add(t);
                }
            }
        }

        // Fallback for heavily compressed tracks: select top spaced energetic peaks
        if (drops.isEmpty()) {
            List<double[]> candidates = new ArrayList<>();
            for (int i = 2; i < n - 2; i++) {
                int t = (int) Math.round(i * secPerBar);
                if (t >= 18 && t <= dur - 20.0) {
                    candidates.add(new double[]{t, score[i]});
                }
            }
            Collections.sort(candidates, new Comparator<double[]>() {
                @Override
                public int compare(double[] a, double[] b) {
                    return Double.compare(b[1], a[1]);
                }
            });
            int maxDrops = dur >= 900.0 ? 10 : 3;
            for (double[] c : candidates) {
                int t = (int) c[0];
                boolean farEnough = true;
                for (Integer d : drops) {
                    if (Math.abs(d - t) < minGapSec) {
                        farEnough = false;
                        break;
                    }
                }
                if (farEnough) {
                    drops.add(t);
                    if (drops.size() >= maxDrops) break;
                }
            }
            Collections.sort(drops);
        }
        return drops;
    }
}
