package app.bookorbitpp.android.audio;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import androidx.core.content.ContextCompat;

/**
 * Audio focus and the headphones-unplugged broadcast for the web player, which handles neither.
 * A call or another app taking focus for a while pauses playback and resumes it afterwards;
 * navigation prompts duck it (the system lowers the volume because we do not pause for ducking);
 * a permanent loss or unplugged headphones pause it for good.
 */
final class AudioFocusController implements AudioManager.OnAudioFocusChangeListener {

    interface Listener {
        void pauseForFocus();

        void resumeForFocus();
    }

    private final Context context;
    private final AudioManager audioManager;
    private final AudioFocusRequest request;
    private final Listener listener;
    private final BroadcastReceiver noisyReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (!AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) return;
            resumeOnGain = false;
            listener.pauseForFocus();
        }
    };

    private boolean focusHeld;
    private boolean resumeOnGain;
    private boolean noisyRegistered;

    AudioFocusController(Context context, Listener listener) {
        this.context = context;
        this.listener = listener;
        this.audioManager = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
        AudioAttributes attributes = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build();
        this.request = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(attributes)
            .setWillPauseWhenDucked(false)
            .setAcceptsDelayedFocusGain(false)
            .setOnAudioFocusChangeListener(this, new Handler(Looper.getMainLooper()))
            .build();
    }

    /** Follows the web player's intent to play. Returns false when focus was refused, for example during a call. */
    boolean onPlayingChanged(boolean playing) {
        if (playing) {
            resumeOnGain = false;
            registerNoisy();
            if (focusHeld) return true;
            focusHeld = audioManager.requestAudioFocus(request) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
            return focusHeld;
        }
        unregisterNoisy();
        // A pause we caused keeps focus so the system can hand it back when the interruption ends.
        if (!resumeOnGain) abandon();
        return true;
    }

    @Override
    public void onAudioFocusChange(int focusChange) {
        switch (focusChange) {
            case AudioManager.AUDIOFOCUS_GAIN:
                if (resumeOnGain) {
                    resumeOnGain = false;
                    listener.resumeForFocus();
                }
                break;
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT:
                PlaybackSnapshot snapshot = PlaybackBridge.snapshot();
                if (snapshot != null && snapshot.playing) {
                    resumeOnGain = true;
                    listener.pauseForFocus();
                }
                break;
            case AudioManager.AUDIOFOCUS_LOSS:
                resumeOnGain = false;
                abandon();
                listener.pauseForFocus();
                break;
            default:
                // AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK: the system ducks our output itself.
                break;
        }
    }

    void release() {
        resumeOnGain = false;
        unregisterNoisy();
        abandon();
    }

    private void abandon() {
        if (!focusHeld) return;
        audioManager.abandonAudioFocusRequest(request);
        focusHeld = false;
    }

    private void registerNoisy() {
        if (noisyRegistered) return;
        ContextCompat.registerReceiver(
            context,
            noisyReceiver,
            new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY),
            ContextCompat.RECEIVER_NOT_EXPORTED
        );
        noisyRegistered = true;
    }

    private void unregisterNoisy() {
        if (!noisyRegistered) return;
        context.unregisterReceiver(noisyReceiver);
        noisyRegistered = false;
    }
}
