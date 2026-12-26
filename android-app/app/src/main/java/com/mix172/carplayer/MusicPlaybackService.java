package com.mix172.carplayer;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.MediaPlayer;
import android.media.PlaybackParams;
import android.media.audiofx.BassBoost;
import android.media.audiofx.Equalizer;
import android.media.audiofx.Virtualizer;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

/**
 * Foreground media playback service for the 172Mix car deck.
 * - Offline-first: plays OfflineCacheManager cached file when present, otherwise streams through local server.
 * - MediaPlayer + MediaSession + MediaStyle notification (prev / play-pause / next).
 * - Hardware media keys, AudioFocus ducking for navigation prompts (25% volume), call pause/resume,
 *   AUDIO_BECOMING_NOISY auto-pause.
 * - Hardware 5-band Equalizer mirroring the web EQ presets.
 * - PARTIAL_WAKE_LOCK + WIFI_MODE_FULL_HIGH_PERF while playing.
 */
public class MusicPlaybackService extends Service implements AudioManager.OnAudioFocusChangeListener {

    private static final String TAG = "172MixService";

    public static final String ACTION_PLAY_QUEUE = "com.mix172.carplayer.action.PLAY_QUEUE";
    public static final String ACTION_TOGGLE = "com.mix172.carplayer.action.TOGGLE";
    public static final String ACTION_RESUME = "com.mix172.carplayer.action.RESUME";
    public static final String ACTION_PAUSE = "com.mix172.carplayer.action.PAUSE";
    public static final String ACTION_NEXT = "com.mix172.carplayer.action.NEXT";
    public static final String ACTION_PREV = "com.mix172.carplayer.action.PREV";
    public static final String ACTION_SEEK = "com.mix172.carplayer.action.SEEK";
    public static final String ACTION_SEEK_DELTA = "com.mix172.carplayer.action.SEEK_DELTA";
    public static final String ACTION_FAST_FORWARD = "com.mix172.carplayer.action.FAST_FORWARD";
    public static final String ACTION_REWIND = "com.mix172.carplayer.action.REWIND";
    public static final String ACTION_MEDIA_KEY = "com.mix172.carplayer.action.MEDIA_KEY";
    public static final String ACTION_STOP = "com.mix172.carplayer.action.STOP";
    public static final String ACTION_STATE_CHANGED = "com.mix172.carplayer.STATE_CHANGED";
    public static final String ACTION_SEEK_FEEDBACK = "com.mix172.carplayer.SEEK_FEEDBACK";

    private static final long LONG_PRESS_THRESHOLD_MS = 450L;
    private static final long REPEAT_SEEK_INTERVAL_MS = 350L;
    private static final int SEEK_STEP_MS = 10000;
    private static final int SEEK_STEP_FAST_MS = 15000;
    private static final int MAX_CONTINUOUS_SEEK_TICKS = 60;

    private static final String CHANNEL_ID = "172mix_playback";
    private static final int NOTIF_ID = 1721;
    private static final float DUCK_FACTOR = 0.25f;
    private static final float[] EQ_ANCHORS = {60f, 230f, 910f, 3600f, 14000f};

    // Persistent user settings shared across service restarts / called from the WebView bridge thread
    private static volatile float sUserVolume = 0.85f;
    private static volatile boolean sMuted = false;
    private static volatile String sPlayMode = "list";
    private static volatile float[] sEqGains = new float[]{8f, 5f, -1f, 1f, 3f};
    private static volatile int sBassStrength = 65;
    private static volatile int sVirtStrength = 25;
    private static volatile float sSpeed = 1.0f;

    private static volatile MusicPlaybackService sInstance;

    private static final class Track {
        String id = "";
        String name = "";
        String category = "";
        String cover = "";

        static List<Track> parseList(String json) {
            List<Track> list = new ArrayList<>();
            if (json == null || json.isEmpty()) return list;
            try {
                JSONArray arr = new JSONArray(json);
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject o = arr.optJSONObject(i);
                    if (o == null) continue;
                    String id = OfflineCacheManager.sanitizeId(o.optString("id", ""));
                    if (id.isEmpty()) continue;
                    Track t = new Track();
                    t.id = id;
                    t.name = o.optString("name", "");
                    t.category = o.optString("category", "");
                    t.cover = o.optString("cover", "");
                    list.add(t);
                }
            } catch (Exception e) {
                Log.w(TAG, "parse queue failed: " + e.getMessage());
            }
            return list;
        }
    }

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Random random = new Random();
    private final List<Track> queue = new ArrayList<>();

    private MediaPlayer player;
    private MediaSession mediaSession;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private Equalizer equalizer;
    private BassBoost bassBoostFx;
    private Virtualizer virtualizerFx;
    private float speed = 1.0f;
    private int bassStrength = 65;
    private int virtStrength = 25;
    private boolean tickerScheduled = false;
    private final Runnable progressTicker = new Runnable() {
        @Override
        public void run() {
            tickerScheduled = false;
            if (sInstance != MusicPlaybackService.this) return;
            if (vPlaying) {
                broadcastState();
                scheduleTicker();
            }
        }
    };

    // Steering-wheel media key long-press state (short press = Next/Prev, long press = continuous FF/RW)
    private int heldKeyCode = -1;
    private long heldDownTime = -1L;
    private boolean longPressTriggered = false;
    private int seekDirection = 0;
    private int seekTicks = 0;
    private int lastKeyCode = -1;
    private int lastKeyAction = -1;
    private long lastKeyDownTime = -1L;
    private int lastKeyRepeat = -1;
    private long lastKeyWallMs = 0L;

    private final Runnable longPressStarter = new Runnable() {
        @Override
        public void run() {
            if (heldKeyCode == android.view.KeyEvent.KEYCODE_MEDIA_NEXT) {
                startContinuousSeek(1);
            } else if (heldKeyCode == android.view.KeyEvent.KEYCODE_MEDIA_PREVIOUS) {
                startContinuousSeek(-1);
            }
        }
    };

    private final Runnable repeatSeekRunnable = new Runnable() {
        @Override
        public void run() {
            if (seekDirection == 0 || seekTicks >= MAX_CONTINUOUS_SEEK_TICKS) {
                stopContinuousSeek();
                return;
            }
            seekTicks++;
            int step = seekTicks >= 4 ? SEEK_STEP_FAST_MS : SEEK_STEP_MS;
            seekDeltaInternal(seekDirection * step);
            mainHandler.postDelayed(this, REPEAT_SEEK_INTERVAL_MS);
        }
    };
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;
    private BroadcastReceiver noisyReceiver;
    private boolean noisyRegistered = false;
    private boolean foregroundStarted = false;

    // Playback state (mutated on main thread, read from bridge thread via volatile fields)
    private int index = -1;
    private boolean playing = false;
    private boolean loading = false;
    private boolean prepared = false;
    private boolean hasAudioFocus = false;
    private boolean resumeOnFocusGain = false;
    private boolean ducked = false;
    private float duckFactor = 1f;
    private float userVolume = 0.85f;
    private boolean muted = false;
    private String playMode = "list";
    private float[] eqGains = new float[]{8f, 5f, -1f, 1f, 3f};
    private int pendingSeekMs = 0;
    private boolean pendingAutoplay = true;
    private int consecutiveErrors = 0;

    private volatile String currentTrackId = null;
    private volatile String vName = "";
    private volatile String vCategory = "";
    private volatile String vCover = "";
    private volatile boolean vPlaying = false;
    private volatile boolean vLoading = false;
    private volatile boolean vPrepared = false;
    private volatile int vDurationMs = 0;
    private volatile int vIndex = -1;
    private volatile int vQueueLength = 0;
    private volatile String vSource = "stream";
    private volatile boolean vCached = false;

    // ------------------------------------------------------------------ Static bridge API
    public static void sendAction(Context context, String action) {
        try {
            Intent i = new Intent(context, MusicPlaybackService.class).setAction(action);
            if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(i);
            else context.startService(i);
        } catch (Throwable t) {
            Log.w(TAG, "sendAction failed " + action + ": " + t.getMessage());
        }
    }

    /** Control transport while the service is already alive (ignored when stopped). */
    public static void control(String action) {
        final MusicPlaybackService s = sInstance;
        if (s == null) return;
        s.mainHandler.post(new Runnable() {
            @Override
            public void run() {
                s.handleAction(action, null);
            }
        });
    }

    /** Forward hardware / steering-wheel KeyEvent (handles both short-press skip & long-press continuous seek). */
    public static void handleHardwareKey(Context context, final android.view.KeyEvent event) {
        if (event == null) return;
        final MusicPlaybackService s = sInstance;
        if (s != null) {
            s.mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    s.processMediaKeyEvent(event);
                }
            });
            return;
        }
        if (context == null) return;
        try {
            Intent i = new Intent(context.getApplicationContext(), MusicPlaybackService.class)
                    .setAction(ACTION_MEDIA_KEY)
                    .putExtra(Intent.EXTRA_KEY_EVENT, event);
            if (Build.VERSION.SDK_INT >= 26) context.getApplicationContext().startForegroundService(i);
            else context.getApplicationContext().startService(i);
        } catch (Throwable t) {
            Log.w(TAG, "handleHardwareKey start failed: " + t.getMessage());
        }
    }

    public static void seekToStatic(int ms) {
        final MusicPlaybackService s = sInstance;
        if (s == null) return;
        s.mainHandler.post(new Runnable() {
            @Override
            public void run() {
                s.seekToInternal(ms);
            }
        });
    }

    public static void setVolumePercent(int percent) {
        sUserVolume = Math.max(0f, Math.min(1f, percent / 100f));
        final MusicPlaybackService s = sInstance;
        if (s != null) {
            s.mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    s.userVolume = sUserVolume;
                    s.applyVolume();
                }
            });
        }
    }

    public static void setMutedStatic(boolean m) {
        sMuted = m;
        final MusicPlaybackService s = sInstance;
        if (s != null) {
            s.mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    s.muted = sMuted;
                    s.applyVolume();
                }
            });
        }
    }

    public static void setModeStatic(String mode) {
        if ("list".equals(mode) || "repeat".equals(mode) || "shuffle".equals(mode)) {
            sPlayMode = mode;
            final MusicPlaybackService s = sInstance;
            if (s != null) {
                s.mainHandler.post(new Runnable() {
                    @Override
                    public void run() {
                        s.playMode = sPlayMode;
                        s.broadcastState();
                    }
                });
            }
        }
    }

    public static void setEqStatic(String payloadJson) {
        try {
            String trimmed = payloadJson == null ? "" : payloadJson.trim();
            if (trimmed.startsWith("[")) {
                // Legacy array format: [g0..g4]
                JSONArray arr = new JSONArray(trimmed);
                float[] gains = new float[]{0f, 0f, 0f, 0f, 0f};
                for (int i = 0; i < 5 && i < arr.length(); i++) gains[i] = (float) arr.optDouble(i, 0);
                sEqGains = gains;
            } else {
                // v2 object format: { gains:[..], bass:65, virt:25 }
                JSONObject obj = new JSONObject(trimmed);
                JSONArray arr = obj.optJSONArray("gains");
                if (arr != null) {
                    float[] gains = new float[]{0f, 0f, 0f, 0f, 0f};
                    for (int i = 0; i < 5 && i < arr.length(); i++) gains[i] = (float) arr.optDouble(i, 0);
                    sEqGains = gains;
                }
                if (obj.has("bass")) sBassStrength = Math.max(0, Math.min(100, obj.optInt("bass", 65)));
                if (obj.has("virt")) sVirtStrength = Math.max(0, Math.min(100, obj.optInt("virt", 25)));
            }
        } catch (Exception ignored) {}
        final MusicPlaybackService s = sInstance;
        if (s != null) {
            s.mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    s.eqGains = sEqGains;
                    s.bassStrength = sBassStrength;
                    s.virtStrength = sVirtStrength;
                    s.applyEq();
                    s.applyEffects();
                }
            });
        }
    }

    public static void setSpeedStatic(float rate) {
        float clamped = Math.max(0.5f, Math.min(2.0f, rate));
        sSpeed = clamped;
        final MusicPlaybackService s = sInstance;
        if (s != null) {
            s.mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    s.speed = sSpeed;
                    s.applySpeed();
                    s.broadcastState();
                }
            });
        }
    }

    public static String getStateJson() {
        MusicPlaybackService s = sInstance;
        if (s == null) return "{\"playing\":false,\"trackId\":null,\"queueLength\":0}";
        return s.snapshotJson();
    }

    // ------------------------------------------------------------------ Lifecycle
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        sInstance = this;
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        userVolume = sUserVolume;
        muted = sMuted;
        playMode = sPlayMode;
        eqGains = sEqGains;
        bassStrength = sBassStrength;
        virtStrength = sVirtStrength;
        speed = sSpeed;
        createNotificationChannel();
        initMediaSession();
        registerNoisyReceiver();
        Log.i(TAG, "service created");
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        // Always enter foreground promptly (required for startForegroundService on API 26+)
        ensureForeground();
        String action = intent != null ? intent.getAction() : null;
        if (action != null) handleAction(action, intent);
        return START_NOT_STICKY;
    }

    private void handleAction(String action, Intent intent) {
        switch (action) {
            case ACTION_PLAY_QUEUE: {
                String q = intent != null ? intent.getStringExtra("queue") : null;
                int idx = intent != null ? intent.getIntExtra("index", 0) : 0;
                boolean auto = intent == null || intent.getBooleanExtra("autoplay", true);
                int startMs = intent != null ? intent.getIntExtra("startMs", 0) : 0;
                loadQueue(q, idx, auto, startMs);
                break;
            }
            case ACTION_TOGGLE:
                toggleInternal();
                break;
            case ACTION_RESUME:
                resumeInternal();
                break;
            case ACTION_PAUSE:
                resumeOnFocusGain = false;
                pauseInternal();
                break;
            case ACTION_NEXT:
                nextInternal();
                break;
            case ACTION_PREV:
                prevInternal();
                break;
            case ACTION_SEEK:
                if (intent != null) seekToInternal(intent.getIntExtra("ms", 0));
                break;
            case ACTION_SEEK_DELTA:
                if (intent != null) seekDeltaInternal(intent.getIntExtra("deltaMs", SEEK_STEP_MS));
                break;
            case ACTION_FAST_FORWARD:
                seekDeltaInternal(SEEK_STEP_MS);
                break;
            case ACTION_REWIND:
                seekDeltaInternal(-SEEK_STEP_MS);
                break;
            case ACTION_MEDIA_KEY: {
                android.view.KeyEvent ev = null;
                try {
                    if (intent != null) ev = intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT);
                } catch (Throwable ignored) {}
                if (ev != null) processMediaKeyEvent(ev);
                break;
            }
            case ACTION_STOP:
                stopPlaybackInternal();
                break;
            default:
                break;
        }
    }

    @Override
    public void onDestroy() {
        tickerScheduled = false;
        stopContinuousSeek();
        try { mainHandler.removeCallbacks(longPressStarter); } catch (Exception ignored) {}
        try { mainHandler.removeCallbacks(progressTicker); } catch (Exception ignored) {}
        try { releasePlayer(); } catch (Exception ignored) {}
        releaseLocks();
        abandonAudioFocus();
        try { if (noisyReceiver != null && noisyRegistered) unregisterReceiver(noisyReceiver); } catch (Exception ignored) {}
        noisyRegistered = false;
        if (mediaSession != null) {
            try { mediaSession.setActive(false); mediaSession.release(); } catch (Exception ignored) {}
            mediaSession = null;
        }
        try { stopForeground(true); } catch (Exception ignored) {}
        foregroundStarted = false;
        if (sInstance == this) sInstance = null;
        super.onDestroy();
    }

    // ------------------------------------------------------------------ Queue / playback
    private void loadQueue(String queueJson, int idx, boolean autoplay, int startMs) {
        queue.clear();
        queue.addAll(Track.parseList(queueJson));
        vQueueLength = queue.size();
        if (queue.isEmpty()) {
            Log.w(TAG, "empty queue");
            broadcastState();
            return;
        }
        if (idx < 0 || idx >= queue.size()) idx = 0;
        consecutiveErrors = 0;
        playIndex(idx, autoplay, startMs);
    }

    private void playIndex(int idx, boolean autoplay, int startMs) {
        if (queue.isEmpty()) return;
        if (idx < 0 || idx >= queue.size()) idx = 0;
        index = idx;
        vIndex = idx;
        Track t = queue.get(idx);

        releasePlayer();
        prepared = false;
        vPrepared = false;
        playing = false;
        vPlaying = false;
        loading = true;
        vLoading = true;
        ducked = false;
        duckFactor = 1f;
        pendingSeekMs = Math.max(0, startMs);
        pendingAutoplay = autoplay;

        currentTrackId = t.id;
        vName = t.name;
        vCategory = t.category;
        vCover = t.cover;
        vDurationMs = 0;

        File cachedFile = OfflineCacheManager.getCachedFile(this, t.id);
        final boolean local = cachedFile != null;
        vSource = local ? "local" : "stream";
        vCached = local;
        Log.i(TAG, "playIndex " + idx + " id=" + t.id + " source=" + vSource + " autoplay=" + autoplay);

        updateMediaSessionMetadata();
        updateMediaSessionState();
        updateNotification();
        broadcastState();

        try {
            player = new MediaPlayer();
            player.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build());
            player.setWakeMode(getApplicationContext(), PowerManager.PARTIAL_WAKE_LOCK);
            if (local) {
                player.setDataSource(cachedFile.getAbsolutePath());
            } else {
                String streamUrl = "http://127.0.0.1:" + Local172MixServer.getPort() + "/api/audio?id=" + t.id;
                player.setDataSource(streamUrl);
            }
            player.setOnPreparedListener(new MediaPlayer.OnPreparedListener() {
                @Override
                public void onPrepared(MediaPlayer mp) {
                    prepared = true;
                    vPrepared = true;
                    loading = false;
                    vLoading = false;
                    consecutiveErrors = 0;
                    int dur = 0;
                    try { dur = mp.getDuration(); } catch (Exception ignored) {}
                    vDurationMs = Math.max(0, dur);

                    setupEffects(mp.getAudioSessionId());
                    applyEq();
                    applyEffects();

                    if (pendingSeekMs > 0 && vDurationMs > 0) {
                        try { mp.seekTo(Math.min(pendingSeekMs, Math.max(0, vDurationMs - 500))); } catch (Exception ignored) {}
                    }
                    pendingSeekMs = 0;

                    if (pendingAutoplay) {
                        if (!hasAudioFocus) requestAudioFocus();
                        if (hasAudioFocus) {
                            try { mp.start(); } catch (Exception e) { Log.w(TAG, "start failed: " + e.getMessage()); }
                            playing = true;
                            vPlaying = true;
                            acquireLocks();
                            applySpeed();
                            scheduleTicker();
                        } else {
                            resumeOnFocusGain = true;
                            playing = false;
                            vPlaying = false;
                        }
                    } else {
                        playing = false;
                        vPlaying = false;
                    }
                    applyVolume();
                    updateMediaSessionState();
                    updateNotification();
                    broadcastState();
                }
            });
            player.setOnCompletionListener(new MediaPlayer.OnCompletionListener() {
                @Override
                public void onCompletion(MediaPlayer mp) {
                    onTrackCompleted();
                }
            });
            player.setOnErrorListener(new MediaPlayer.OnErrorListener() {
                @Override
                public boolean onError(MediaPlayer mp, int what, int extra) {
                    Log.w(TAG, "MediaPlayer error what=" + what + " extra=" + extra);
                    handlePlayerError();
                    return true;
                }
            });
            player.prepareAsync();
        } catch (Throwable t2) {
            Log.w(TAG, "playIndex exception: " + t2.getMessage());
            handlePlayerError();
        }
    }

    private void handlePlayerError() {
        loading = false;
        vLoading = false;
        playing = false;
        vPlaying = false;
        releasePlayer();
        prepared = false;
        vPrepared = false;
        if (!queue.isEmpty() && consecutiveErrors < queue.size()) {
            consecutiveErrors++;
            int nextIdx = (index + 1) % queue.size();
            playIndex(nextIdx, true, 0);
        } else {
            releaseLocks();
            updateMediaSessionState();
            updateNotification();
            broadcastState();
        }
    }

    private void onTrackCompleted() {
        if ("repeat".equals(playMode)) {
            if (player != null) {
                try {
                    player.seekTo(0);
                    player.start();
                    playing = true;
                    vPlaying = true;
                    acquireLocks();
                    applySpeed();
                    scheduleTicker();
                    updateMediaSessionState();
                    updateNotification();
                    broadcastState();
                } catch (Exception e) {
                    nextInternal();
                }
            }
            return;
        }
        nextInternal();
    }

    private void toggleInternal() {
        if (vPlaying) {
            resumeOnFocusGain = false;
            pauseInternal();
        } else {
            resumeInternal();
        }
    }

    private void resumeInternal() {
        if (queue.isEmpty() && player == null) return;
        resumeOnFocusGain = false;
        if (player != null && prepared) {
            if (!requestAudioFocus()) {
                resumeOnFocusGain = true;
                broadcastState();
                return;
            }
            try {
                player.start();
                playing = true;
                vPlaying = true;
                acquireLocks();
                applySpeed();
                scheduleTicker();
            } catch (Exception e) {
                Log.w(TAG, "resume failed: " + e.getMessage());
            }
            updateMediaSessionState();
            updateNotification();
            broadcastState();
        } else if (loading || player != null) {
            // Still preparing: remember that playback should start once ready
            pendingAutoplay = true;
            requestAudioFocus();
            broadcastState();
        }
    }

    private void pauseInternal() {
        if (player != null && prepared) {
            try {
                if (playing) player.pause();
            } catch (Exception ignored) {}
        }
        if (loading) pendingAutoplay = false;
        playing = false;
        vPlaying = false;
        releaseLocks();
        updateMediaSessionState();
        updateNotification();
        broadcastState();
    }

    private void nextInternal() {
        if (queue.isEmpty()) return;
        int size = queue.size();
        int nextIdx;
        if ("shuffle".equals(playMode) && size > 1) {
            nextIdx = index;
            int guard = 0;
            while (nextIdx == index && guard++ < 20) nextIdx = random.nextInt(size);
        } else {
            nextIdx = (index + 1) % size;
        }
        consecutiveErrors = 0;
        playIndex(nextIdx, true, 0);
    }

    private void prevInternal() {
        if (queue.isEmpty()) return;
        if (player != null && prepared && !loading) {
            int pos = 0;
            try { pos = player.getCurrentPosition(); } catch (Exception ignored) {}
            if (pos > 6000) {
                seekToInternal(0);
                return;
            }
        }
        int size = queue.size();
        int prevIdx = (index - 1 + size) % size;
        consecutiveErrors = 0;
        playIndex(prevIdx, true, 0);
    }

    private void seekToInternal(int ms) {
        if (player == null || !prepared) return;
        int dur = vDurationMs;
        int target = Math.max(0, ms);
        if (dur > 0) target = Math.min(target, dur - 500);
        try {
            player.seekTo(target);
        } catch (Exception ignored) {}
        updateMediaSessionState();
        broadcastState();
    }

    private void seekDeltaInternal(int deltaMs) {
        if (player == null || !prepared) return;
        int pos = 0;
        try { pos = player.getCurrentPosition(); } catch (Exception ignored) {}
        int dur = vDurationMs;
        int target = Math.max(0, pos + deltaMs);
        if (dur > 0) target = Math.min(target, Math.max(0, dur - 500));
        try {
            player.seekTo(target);
        } catch (Exception ignored) {}
        updateMediaSessionState();
        broadcastState();
        broadcastSeekFeedback(deltaMs, target, dur);
    }

    private void startContinuousSeek(int direction) {
        if (direction == 0) return;
        mainHandler.removeCallbacks(longPressStarter);
        mainHandler.removeCallbacks(repeatSeekRunnable);
        longPressTriggered = true;
        seekDirection = direction;
        seekTicks = 1;
        seekDeltaInternal(direction * SEEK_STEP_MS);
        mainHandler.postDelayed(repeatSeekRunnable, REPEAT_SEEK_INTERVAL_MS);
    }

    private void stopContinuousSeek() {
        mainHandler.removeCallbacks(longPressStarter);
        mainHandler.removeCallbacks(repeatSeekRunnable);
        seekDirection = 0;
        seekTicks = 0;
    }

    private void processMediaKeyEvent(android.view.KeyEvent event) {
        if (event == null) return;
        int keyCode = event.getKeyCode();
        int keyAction = event.getAction();
        int repeat = event.getRepeatCount();
        long downTime = event.getDownTime();
        long nowWall = System.currentTimeMillis();

        // Deduplicate identical KeyEvent forwarded by both Activity + MediaButtonReceiver / MediaSession
        if (keyCode == lastKeyCode && keyAction == lastKeyAction && repeat == lastKeyRepeat
                && downTime == lastKeyDownTime && (nowWall - lastKeyWallMs) < 80L) {
            return;
        }
        lastKeyCode = keyCode;
        lastKeyAction = keyAction;
        lastKeyRepeat = repeat;
        lastKeyDownTime = downTime;
        lastKeyWallMs = nowWall;

        switch (keyCode) {
            case android.view.KeyEvent.KEYCODE_MEDIA_NEXT:
            case android.view.KeyEvent.KEYCODE_MEDIA_PREVIOUS: {
                int dir = keyCode == android.view.KeyEvent.KEYCODE_MEDIA_NEXT ? 1 : -1;
                if (keyAction == android.view.KeyEvent.ACTION_DOWN) {
                    if (repeat == 0) {
                        stopContinuousSeek();
                        heldKeyCode = keyCode;
                        heldDownTime = downTime;
                        longPressTriggered = false;
                        mainHandler.postDelayed(longPressStarter, LONG_PRESS_THRESHOLD_MS);
                    } else if (!longPressTriggered) {
                        heldKeyCode = keyCode;
                        startContinuousSeek(dir);
                    }
                } else if (keyAction == android.view.KeyEvent.ACTION_UP) {
                    boolean wasLong = longPressTriggered;
                    stopContinuousSeek();
                    heldKeyCode = -1;
                    heldDownTime = -1L;
                    longPressTriggered = false;
                    if (!wasLong) {
                        if (dir > 0) nextInternal();
                        else prevInternal();
                    }
                }
                break;
            }
            case android.view.KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:
            case android.view.KeyEvent.KEYCODE_MEDIA_REWIND: {
                int dir = keyCode == android.view.KeyEvent.KEYCODE_MEDIA_FAST_FORWARD ? 1 : -1;
                if (keyAction == android.view.KeyEvent.ACTION_DOWN) {
                    if (repeat == 0) {
                        heldKeyCode = keyCode;
                        startContinuousSeek(dir);
                    }
                } else if (keyAction == android.view.KeyEvent.ACTION_UP) {
                    stopContinuousSeek();
                    heldKeyCode = -1;
                    longPressTriggered = false;
                }
                break;
            }
            case android.view.KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
                if (keyAction == android.view.KeyEvent.ACTION_DOWN && repeat == 0) toggleInternal();
                break;
            case android.view.KeyEvent.KEYCODE_HEADSETHOOK:
                if (keyAction == android.view.KeyEvent.ACTION_UP) toggleInternal();
                break;
            case android.view.KeyEvent.KEYCODE_MEDIA_PLAY:
                if (keyAction == android.view.KeyEvent.ACTION_DOWN && repeat == 0) resumeInternal();
                break;
            case android.view.KeyEvent.KEYCODE_MEDIA_PAUSE:
            case android.view.KeyEvent.KEYCODE_MEDIA_STOP:
                if (keyAction == android.view.KeyEvent.ACTION_DOWN && repeat == 0) {
                    resumeOnFocusGain = false;
                    pauseInternal();
                }
                break;
            default:
                break;
        }
    }

    private void broadcastSeekFeedback(int deltaMs, int positionMs, int durationMs) {
        try {
            JSONObject o = new JSONObject();
            o.put("deltaMs", deltaMs);
            o.put("position", positionMs);
            o.put("duration", durationMs);
            Intent i = new Intent(ACTION_SEEK_FEEDBACK);
            i.setPackage(getPackageName());
            i.putExtra("feedback", o.toString());
            sendBroadcast(i);
        } catch (Exception ignored) {}
    }

    private void stopPlaybackInternal() {
        resumeOnFocusGain = false;
        releasePlayer();
        prepared = false;
        vPrepared = false;
        playing = false;
        vPlaying = false;
        loading = false;
        vLoading = false;
        releaseLocks();
        abandonAudioFocus();
        currentTrackId = null;
        vDurationMs = 0;
        broadcastState();
        try { stopForeground(true); } catch (Exception ignored) {}
        foregroundStarted = false;
        stopSelf();
    }

    private void releasePlayer() {
        releaseEqualizer();
        if (player != null) {
            try { player.reset(); } catch (Exception ignored) {}
            try { player.release(); } catch (Exception ignored) {}
            player = null;
        }
    }

    // ------------------------------------------------------------------ Audio focus / ducking
    private boolean requestAudioFocus() {
        if (audioManager == null) return false;
        int result;
        if (Build.VERSION.SDK_INT >= 26) {
            if (audioFocusRequest == null) {
                audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                        .setAudioAttributes(new AudioAttributes.Builder()
                                .setUsage(AudioAttributes.USAGE_MEDIA)
                                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                                .build())
                        .setWillPauseWhenDucked(false)
                        .setAcceptsDelayedFocusGain(false)
                        .setOnAudioFocusChangeListener(this, mainHandler)
                        .build();
            }
            result = audioManager.requestAudioFocus(audioFocusRequest);
        } else {
            result = audioManager.requestAudioFocus(this, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
        }
        hasAudioFocus = result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
        return hasAudioFocus;
    }

    private void abandonAudioFocus() {
        hasAudioFocus = false;
        if (audioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                if (audioFocusRequest != null) audioManager.abandonAudioFocusRequest(audioFocusRequest);
            } else {
                audioManager.abandonAudioFocus(this);
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onAudioFocusChange(final int focusChange) {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    onAudioFocusChange(focusChange);
                }
            });
            return;
        }
        switch (focusChange) {
            case AudioManager.AUDIOFOCUS_LOSS:
                // Permanent loss (another media app took over)
                resumeOnFocusGain = false;
                ducked = false;
                duckFactor = 1f;
                applyVolume();
                abandonAudioFocus();
                pauseInternal();
                break;
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT: {
                // Incoming call / phone call / navigation taking full focus: pause and remember to resume
                boolean wasPlaying = vPlaying || (loading && pendingAutoplay);
                ducked = false;
                duckFactor = 1f;
                applyVolume();
                pauseInternal();
                resumeOnFocusGain = wasPlaying;
                break;
            }
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK:
                // Navigation prompt (Gaode / Baidu Maps): duck to 25% volume, restore on GAIN
                ducked = true;
                duckFactor = DUCK_FACTOR;
                applyVolume();
                break;
            case AudioManager.AUDIOFOCUS_GAIN:
                if (ducked) {
                    ducked = false;
                    duckFactor = 1f;
                    applyVolume();
                }
                if (resumeOnFocusGain && !vPlaying) {
                    resumeOnFocusGain = false;
                    resumeInternal();
                }
                break;
            default:
                break;
        }
    }

    private void applyVolume() {
        float v = muted ? 0f : Math.max(0f, Math.min(1f, userVolume * duckFactor));
        if (player != null) {
            try { player.setVolume(v, v); } catch (Exception ignored) {}
        }
    }

    // ------------------------------------------------------------------ Noisy broadcast (headset unplug)
    private void registerNoisyReceiver() {
        noisyReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (intent != null && AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) {
                    resumeOnFocusGain = false;
                    pauseInternal();
                }
            }
        };
        IntentFilter f = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        try {
            // System broadcast (audio route change) -> RECEIVER_EXPORTED on Android 13+
            if (Build.VERSION.SDK_INT >= 33) registerReceiver(noisyReceiver, f, Context.RECEIVER_EXPORTED);
            else registerReceiver(noisyReceiver, f);
            noisyRegistered = true;
        } catch (Exception e) {
            Log.w(TAG, "register noisy receiver failed: " + e.getMessage());
        }
    }

    // ------------------------------------------------------------------ WakeLock + WifiLock
    private void acquireLocks() {
        try {
            if (wakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "172Mix:Playback");
                    wakeLock.setReferenceCounted(false);
                }
            }
            if (wakeLock != null && !wakeLock.isHeld()) wakeLock.acquire();
        } catch (Exception e) {
            Log.w(TAG, "wakeLock acquire failed: " + e.getMessage());
        }
        try {
            if (wifiLock == null) {
                WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wm != null) {
                    wifiLock = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "172Mix:Wifi");
                    wifiLock.setReferenceCounted(false);
                }
            }
            if (wifiLock != null && !wifiLock.isHeld()) wifiLock.acquire();
        } catch (Exception e) {
            Log.w(TAG, "wifiLock acquire failed: " + e.getMessage());
        }
    }

    private void releaseLocks() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        } catch (Exception ignored) {}
        try {
            if (wifiLock != null && wifiLock.isHeld()) wifiLock.release();
        } catch (Exception ignored) {}
    }

    // ------------------------------------------------------------------ Hardware audio effects: 5-band EQ + BassBoost + Virtualizer
    private void setupEffects(int audioSessionId) {
        releaseEqualizer();
        try {
            equalizer = new Equalizer(0, audioSessionId);
            equalizer.setEnabled(true);
        } catch (Throwable t) {
            equalizer = null;
            Log.w(TAG, "Equalizer unavailable: " + t.getMessage());
        }
        try {
            bassBoostFx = new BassBoost(0, audioSessionId);
            bassBoostFx.setEnabled(true);
        } catch (Throwable t) {
            bassBoostFx = null;
            Log.w(TAG, "BassBoost unavailable: " + t.getMessage());
        }
        try {
            virtualizerFx = new Virtualizer(0, audioSessionId);
            virtualizerFx.setEnabled(true);
        } catch (Throwable t) {
            virtualizerFx = null;
            Log.w(TAG, "Virtualizer unavailable: " + t.getMessage());
        }
    }

    private void releaseEqualizer() {
        if (equalizer != null) {
            try { equalizer.setEnabled(false); } catch (Exception ignored) {}
            try { equalizer.release(); } catch (Exception ignored) {}
            equalizer = null;
        }
        if (bassBoostFx != null) {
            try { bassBoostFx.setEnabled(false); } catch (Exception ignored) {}
            try { bassBoostFx.release(); } catch (Exception ignored) {}
            bassBoostFx = null;
        }
        if (virtualizerFx != null) {
            try { virtualizerFx.setEnabled(false); } catch (Exception ignored) {}
            try { virtualizerFx.release(); } catch (Exception ignored) {}
            virtualizerFx = null;
        }
    }

    /** 硬件重低音增强 (0–100%) + 3D 环绕声场 (0–100%) */
    private void applyEffects() {
        try {
            if (bassBoostFx != null) {
                short strength = (short) Math.round(Math.max(0, Math.min(100, bassStrength)) * 10f);
                if (bassBoostFx.getStrengthSupported()) bassBoostFx.setStrength(strength);
            }
        } catch (Throwable t) {
            Log.w(TAG, "BassBoost apply failed: " + t.getMessage());
        }
        try {
            if (virtualizerFx != null) {
                short strength = (short) Math.round(Math.max(0, Math.min(100, virtStrength)) * 10f);
                if (virtualizerFx.getStrengthSupported()) virtualizerFx.setStrength(strength);
            }
        } catch (Throwable t) {
            Log.w(TAG, "Virtualizer apply failed: " + t.getMessage());
        }
    }

    /** DJ 变速：MediaPlayer.setPlaybackParams (API 23+)，保持原音高 pitch=1.0 */
    private void applySpeed() {
        if (player == null || !prepared || !vPlaying) return; // 暂停时调用 setPlaybackParams 会在部分机型上意外起播
        try {
            PlaybackParams params = player.getPlaybackParams();
            params.setSpeed(speed);
            params.setPitch(1.0f);
            player.setPlaybackParams(params);
        } catch (Throwable t) {
            try {
                player.setPlaybackParams(new PlaybackParams().setSpeed(speed).setPitch(1.0f));
            } catch (Throwable t2) {
                Log.w(TAG, "PlaybackParams speed unsupported: " + t2.getMessage());
            }
        }
    }

    /** 进度广播节流：播放中每 500ms 推送一次（Activity 仅在可见时执行 evaluateJavascript） */
    private void scheduleTicker() {
        if (tickerScheduled) return;
        tickerScheduled = true;
        mainHandler.postDelayed(progressTicker, 500);
    }

    private float gainForFrequency(float hz) {
        float[] g = eqGains != null && eqGains.length >= 5 ? eqGains : sEqGains;
        if (hz <= EQ_ANCHORS[0]) return g[0];
        if (hz >= EQ_ANCHORS[4]) return g[4];
        for (int i = 0; i < 4; i++) {
            if (hz >= EQ_ANCHORS[i] && hz <= EQ_ANCHORS[i + 1]) {
                double t = (Math.log(hz) - Math.log(EQ_ANCHORS[i])) / (Math.log(EQ_ANCHORS[i + 1]) - Math.log(EQ_ANCHORS[i]));
                return (float) (g[i] + (g[i + 1] - g[i]) * t);
            }
        }
        return 0f;
    }

    private void applyEq() {
        if (equalizer == null) return;
        try {
            short bands = equalizer.getNumberOfBands();
            short[] range = equalizer.getBandLevelRange();
            int min = range[0];
            int max = range[1];
            for (short b = 0; b < bands; b++) {
                int centerHz = equalizer.getCenterFreq(b) / 1000; // milliHz -> Hz
                float gainDb = gainForFrequency(centerHz);
                int mb = (int) (gainDb * 100f);
                if (mb < min) mb = min;
                if (mb > max) mb = max;
                equalizer.setBandLevel(b, (short) mb);
            }
        } catch (Throwable t) {
            Log.w(TAG, "applyEq failed: " + t.getMessage());
        }
    }

    // ------------------------------------------------------------------ MediaSession
    private void initMediaSession() {
        mediaSession = new MediaSession(this, "172MixCarPlayer");
        mediaSession.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override
            public boolean onMediaButtonEvent(Intent mediaButtonIntent) {
                try {
                    if (mediaButtonIntent != null) {
                        android.view.KeyEvent ev = mediaButtonIntent.getParcelableExtra(Intent.EXTRA_KEY_EVENT);
                        if (ev != null) {
                            int kc = ev.getKeyCode();
                            if (kc == android.view.KeyEvent.KEYCODE_MEDIA_NEXT
                                    || kc == android.view.KeyEvent.KEYCODE_MEDIA_PREVIOUS
                                    || kc == android.view.KeyEvent.KEYCODE_MEDIA_FAST_FORWARD
                                    || kc == android.view.KeyEvent.KEYCODE_MEDIA_REWIND
                                    || kc == android.view.KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
                                    || kc == android.view.KeyEvent.KEYCODE_HEADSETHOOK
                                    || kc == android.view.KeyEvent.KEYCODE_MEDIA_PLAY
                                    || kc == android.view.KeyEvent.KEYCODE_MEDIA_PAUSE
                                    || kc == android.view.KeyEvent.KEYCODE_MEDIA_STOP) {
                                final android.view.KeyEvent keyEvent = ev;
                                mainHandler.post(new Runnable() {
                                    @Override
                                    public void run() {
                                        processMediaKeyEvent(keyEvent);
                                    }
                                });
                                return true;
                            }
                        }
                    }
                } catch (Throwable ignored) {}
                return super.onMediaButtonEvent(mediaButtonIntent);
            }

            @Override
            public void onPlay() {
                mainHandler.post(new Runnable() { @Override public void run() { resumeInternal(); } });
            }

            @Override
            public void onPause() {
                mainHandler.post(new Runnable() {
                    @Override
                    public void run() {
                        resumeOnFocusGain = false;
                        pauseInternal();
                    }
                });
            }

            @Override
            public void onSkipToNext() {
                mainHandler.post(new Runnable() { @Override public void run() { nextInternal(); } });
            }

            @Override
            public void onSkipToPrevious() {
                mainHandler.post(new Runnable() { @Override public void run() { prevInternal(); } });
            }

            @Override
            public void onFastForward() {
                mainHandler.post(new Runnable() { @Override public void run() { seekDeltaInternal(SEEK_STEP_MS); } });
            }

            @Override
            public void onRewind() {
                mainHandler.post(new Runnable() { @Override public void run() { seekDeltaInternal(-SEEK_STEP_MS); } });
            }

            @Override
            public void onSeekTo(final long pos) {
                mainHandler.post(new Runnable() { @Override public void run() { seekToInternal((int) pos); } });
            }

            @Override
            public void onStop() {
                mainHandler.post(new Runnable() { @Override public void run() { stopPlaybackInternal(); } });
            }
        });
        try { mediaSession.setActive(true); } catch (Exception ignored) {}
    }

    private void updateMediaSessionMetadata() {
        if (mediaSession == null) return;
        try {
            MediaMetadata.Builder b = new MediaMetadata.Builder()
                    .putString(MediaMetadata.METADATA_KEY_TITLE, vName.isEmpty() ? "172Mix 车机音乐台" : vName)
                    .putString(MediaMetadata.METADATA_KEY_ARTIST, vCategory.isEmpty() ? "172Mix DJ" : vCategory)
                    .putString(MediaMetadata.METADATA_KEY_ALBUM, "172Mix 车机音乐台");
            if (vDurationMs > 0) b.putLong(MediaMetadata.METADATA_KEY_DURATION, vDurationMs);
            mediaSession.setMetadata(b.build());
        } catch (Exception ignored) {}
    }

    private void updateMediaSessionState() {
        if (mediaSession == null) return;
        try {
            long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
                    | PlaybackState.ACTION_STOP | PlaybackState.ACTION_SEEK_TO
                    | PlaybackState.ACTION_FAST_FORWARD | PlaybackState.ACTION_REWIND
                    | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS;
            int state;
            if (vLoading) state = PlaybackState.STATE_BUFFERING;
            else if (vPlaying) state = PlaybackState.STATE_PLAYING;
            else state = PlaybackState.STATE_PAUSED;
            long pos = 0;
            try { if (player != null && vPrepared) pos = player.getCurrentPosition(); } catch (Exception ignored) {}
            mediaSession.setPlaybackState(new PlaybackState.Builder()
                    .setActions(actions)
                    .setState(state, pos, vPlaying ? 1.0f : 0.0f)
                    .build());
        } catch (Exception ignored) {}
    }

    // ------------------------------------------------------------------ Notification (MediaStyle)
    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            try {
                NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm == null) return;
                NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "172Mix 后台播放", NotificationManager.IMPORTANCE_LOW);
                ch.setDescription("方向盘切歌、后台连播与导航混音闪避控制");
                ch.setShowBadge(false);
                ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                ch.enableVibration(false);
                ch.setSound(null, null);
                nm.createNotificationChannel(ch);
            } catch (Exception ignored) {}
        }
    }

    private PendingIntent actionPendingIntent(int requestCode, String action) {
        Intent i = new Intent(this, MusicPlaybackService.class).setAction(action);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        if (Build.VERSION.SDK_INT >= 26) return PendingIntent.getForegroundService(this, requestCode, i, flags);
        return PendingIntent.getService(this, requestCode, i, flags);
    }

    private Notification buildNotification() {
        Intent launch = new Intent(this, MainActivity.class);
        launch.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) piFlags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent contentIntent = PendingIntent.getActivity(this, 0, launch, piFlags);

        PendingIntent prevPi = actionPendingIntent(1, ACTION_PREV);
        PendingIntent togglePi = actionPendingIntent(2, ACTION_TOGGLE);
        PendingIntent nextPi = actionPendingIntent(3, ACTION_NEXT);

        String title = vName == null || vName.isEmpty() ? "172Mix 车机音乐台" : vName;
        String subtitle;
        if (vName == null || vName.isEmpty()) subtitle = "雨夜霓虹 · 点击打开播放台";
        else if (vLoading) subtitle = "正在缓冲 · " + (vCategory.isEmpty() ? "172Mix" : vCategory);
        else subtitle = (vCategory.isEmpty() ? "DJ舞曲" : vCategory) + ("local".equals(vSource) ? " · 离线本地缓存" : " · 在线播放");

        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) b = new Notification.Builder(this, CHANNEL_ID);
        else b = new Notification.Builder(this);
        b.setSmallIcon(R.drawable.ic_stat_vinyl)
                .setContentTitle(title)
                .setContentText(subtitle)
                .setContentIntent(contentIntent)
                .setOngoing(vPlaying || vLoading)
                .setShowWhen(false)
                .setOnlyAlertOnce(true)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setCategory(Notification.CATEGORY_TRANSPORT)
                .setColor(Color.parseColor("#00E5FF"))
                .addAction(new Notification.Action.Builder(R.drawable.ic_notif_prev, "上一首", prevPi).build())
                .addAction(new Notification.Action.Builder(vPlaying ? R.drawable.ic_notif_pause : R.drawable.ic_notif_play, vPlaying ? "暂停" : "播放", togglePi).build())
                .addAction(new Notification.Action.Builder(R.drawable.ic_notif_next, "下一首", nextPi).build());
        try {
            b.setStyle(new Notification.MediaStyle()
                    .setMediaSession(mediaSession.getSessionToken())
                    .setShowActionsInCompactView(0, 1, 2));
        } catch (Exception ignored) {}
        return b.build();
    }

    private void ensureForeground() {
        try {
            Notification n = buildNotification();
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(NOTIF_ID, n);
            }
            foregroundStarted = true;
        } catch (Exception e) {
            Log.w(TAG, "ensureForeground failed: " + e.getMessage());
        }
    }

    private void updateNotification() {
        try {
            if (!foregroundStarted) return;
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(NOTIF_ID, buildNotification());
        } catch (Exception ignored) {}
    }

    // ------------------------------------------------------------------ State snapshot to WebView
    private String snapshotJson() {
        try {
            JSONObject o = new JSONObject();
            o.put("trackId", currentTrackId == null ? JSONObject.NULL : currentTrackId);
            o.put("name", vName == null ? "" : vName);
            o.put("category", vCategory == null ? "" : vCategory);
            o.put("cover", vCover == null ? "" : vCover);
            o.put("playing", vPlaying);
            o.put("loading", vLoading);
            long pos = 0;
            try { if (player != null && vPrepared) pos = player.getCurrentPosition(); } catch (Exception ignored) {}
            if (pos < 0) pos = 0;
            o.put("position", pos);
            o.put("duration", vDurationMs);
            o.put("index", vIndex);
            o.put("queueLength", vQueueLength);
            o.put("source", vSource);
            o.put("cached", vCached);
            o.put("mode", playMode);
            o.put("speed", speed);
            return o.toString();
        } catch (Exception e) {
            return "{\"playing\":false}";
        }
    }

    private void broadcastState() {
        vQueueLength = queue.size();
        updateMediaSessionState();
        try {
            Intent i = new Intent(ACTION_STATE_CHANGED);
            i.setPackage(getPackageName());
            i.putExtra("state", snapshotJson());
            sendBroadcast(i);
        } catch (Exception ignored) {}
    }
}
