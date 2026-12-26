package com.mix172.carplayer;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;
import android.view.KeyEvent;

/**
 * Steering-wheel / hardware media button receiver for Android car head units.
 * Forwards both ACTION_DOWN and ACTION_UP (including repeats) to MusicPlaybackService
 * so short-press Next/Prev skips tracks while long-press continuously seeks forward/backward.
 */
public class MediaButtonReceiver extends BroadcastReceiver {

    private static final String TAG = "172MixMediaBtn";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        if (!Intent.ACTION_MEDIA_BUTTON.equals(intent.getAction())) return;

        KeyEvent event = null;
        try {
            event = intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT);
        } catch (Throwable ignored) {}
        if (event == null) return;

        int keyCode = event.getKeyCode();
        switch (keyCode) {
            case KeyEvent.KEYCODE_MEDIA_NEXT:
            case KeyEvent.KEYCODE_MEDIA_PREVIOUS:
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:
            case KeyEvent.KEYCODE_MEDIA_REWIND:
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
            case KeyEvent.KEYCODE_HEADSETHOOK:
            case KeyEvent.KEYCODE_MEDIA_PLAY:
            case KeyEvent.KEYCODE_MEDIA_PAUSE:
            case KeyEvent.KEYCODE_MEDIA_STOP:
                Log.i(TAG, "media key code=" + keyCode + " action=" + event.getAction() + " repeat=" + event.getRepeatCount());
                MusicPlaybackService.handleHardwareKey(context.getApplicationContext(), event);
                break;
            default:
                break;
        }
    }
}
