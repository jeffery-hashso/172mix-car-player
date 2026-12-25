package com.mix172.carplayer;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;
import android.view.KeyEvent;

/**
 * Steering-wheel / hardware media button receiver for HOPOD 10th-gen Accord head units.
 * Translates KEYCODE_MEDIA_* events into explicit playback service actions.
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
        if (event.getRepeatCount() > 0) return;

        int keyCode = event.getKeyCode();
        int keyAction = event.getAction();

        // Standard convention: HEADSETHOOK fires on ACTION_UP, other media keys on ACTION_DOWN.
        if (keyCode == KeyEvent.KEYCODE_HEADSETHOOK) {
            if (keyAction != KeyEvent.ACTION_UP) return;
        } else {
            if (keyAction != KeyEvent.ACTION_DOWN) return;
        }

        String action;
        switch (keyCode) {
            case KeyEvent.KEYCODE_MEDIA_NEXT:
                action = MusicPlaybackService.ACTION_NEXT;
                break;
            case KeyEvent.KEYCODE_MEDIA_PREVIOUS:
                action = MusicPlaybackService.ACTION_PREV;
                break;
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
            case KeyEvent.KEYCODE_HEADSETHOOK:
                action = MusicPlaybackService.ACTION_TOGGLE;
                break;
            case KeyEvent.KEYCODE_MEDIA_PLAY:
                action = MusicPlaybackService.ACTION_RESUME;
                break;
            case KeyEvent.KEYCODE_MEDIA_PAUSE:
            case KeyEvent.KEYCODE_MEDIA_STOP:
                action = MusicPlaybackService.ACTION_PAUSE;
                break;
            default:
                return;
        }
        Log.i(TAG, "media button keyCode=" + keyCode + " -> " + action);
        MusicPlaybackService.sendAction(context.getApplicationContext(), action);
    }
}
