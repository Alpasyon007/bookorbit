package app.bookorbitpp.android.audio;

import android.app.PendingIntent;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.core.content.IntentCompat;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.session.CommandButton;
import androidx.media3.session.DefaultMediaNotificationProvider;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;
import app.bookorbitpp.android.MainActivity;
import app.bookorbitpp.android.R;
import com.google.common.collect.ImmutableList;

/**
 * Foreground media service for audiobooks played by the WebView. Media3 shows the notification,
 * lock-screen and Bluetooth controls from {@link RemotePlayer}'s mirrored state and keeps the
 * service in the foreground while playing, so the process (and the WebView in it) is not frozen
 * or killed with the screen off.
 */
@OptIn(markerClass = UnstableApi.class)
public class PlaybackService extends MediaSessionService {

    /**
     * Focus requests fail while the app is in the background without a running foreground service
     * (Android 17), which is the case for a moment when a headset or the notification resumes a
     * long-paused book: the service only returns to the foreground once the web player confirms.
     */
    private static final long FOCUS_RETRY_MS = 750;
    private static final int FOCUS_ATTEMPTS = 4;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable focusRetry = this::retryFocus;
    private int focusAttempts;
    private RemotePlayer player;
    private MediaSession session;
    private AudioFocusController focus;
    private PlaybackLocks locks;
    private boolean playing;
    private long buttonsSkipBackMs = -1;
    private long buttonsSkipForwardMs = -1;

    @Override
    public void onCreate() {
        super.onCreate();
        player = new RemotePlayer(getMainLooper());
        focus = new AudioFocusController(this, new FocusListener());
        locks = new PlaybackLocks(this);
        session = new MediaSession.Builder(this, player).setSessionActivity(openAppIntent()).setCallback(new SessionCallback()).build();

        DefaultMediaNotificationProvider notifications = new DefaultMediaNotificationProvider.Builder(this)
            .setChannelId("audiobook_playback")
            .setChannelName(R.string.audio_playback_channel)
            .build();
        notifications.setSmallIcon(R.drawable.ic_stat_audiobook);
        setMediaNotificationProvider(notifications);
        setShowNotificationForIdlePlayer(SHOW_NOTIFICATION_FOR_IDLE_PLAYER_NEVER);

        PlaybackBridge.setStateListener(this::onStateChanged);
        onStateChanged();
    }

    @Nullable
    @Override
    public MediaSession onGetSession(MediaSession.ControllerInfo controllerInfo) {
        return session;
    }

    @Override
    public void onTaskRemoved(@Nullable Intent rootIntent) {
        // The WebView goes with the task, so nothing is left to play; clearing stops the service.
        PlaybackBridge.clear();
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(focusRetry);
        PlaybackBridge.setStateListener(null);
        focus.release();
        locks.release();
        session.release();
        player.release();
        super.onDestroy();
    }

    private void onStateChanged() {
        PlaybackSnapshot snapshot = PlaybackBridge.snapshot();
        boolean nowPlaying = snapshot != null && snapshot.playing;
        // Only on changes: re-requesting focus on every position report could take it back from an app that just won it.
        if (nowPlaying != playing) {
            playing = nowPlaying;
            handler.removeCallbacks(focusRetry);
            focusAttempts = 1;
            if (!focus.onPlayingChanged(playing)) handler.postDelayed(focusRetry, FOCUS_RETRY_MS);
        }
        locks.update(playing);
        if (snapshot != null) updateButtons(snapshot.skipBackMs, snapshot.skipForwardMs);
        player.refresh();
        if (snapshot == null) {
            focus.release();
            pauseAllPlayersAndStopSelf();
        }
    }

    /** Pauses only when focus stays refused, for example during a phone call. */
    private void retryFocus() {
        if (!playing || focus.onPlayingChanged(true)) return;
        if (++focusAttempts < FOCUS_ATTEMPTS) handler.postDelayed(focusRetry, FOCUS_RETRY_MS);
        else PlaybackBridge.send(PlaybackBridge.Command.of("pause"));
    }

    /** Rewind and fast-forward replace previous/next in the notification, labelled with the player's skip amounts. */
    private void updateButtons(long skipBackMs, long skipForwardMs) {
        if (skipBackMs == buttonsSkipBackMs && skipForwardMs == buttonsSkipForwardMs) return;
        buttonsSkipBackMs = skipBackMs;
        buttonsSkipForwardMs = skipForwardMs;
        CommandButton back = new CommandButton.Builder(skipBackIcon(skipBackMs))
            .setPlayerCommand(Player.COMMAND_SEEK_BACK)
            .setDisplayName(getString(R.string.audio_playback_skip_back))
            .setSlots(CommandButton.SLOT_BACK)
            .build();
        CommandButton forward = new CommandButton.Builder(skipForwardIcon(skipForwardMs))
            .setPlayerCommand(Player.COMMAND_SEEK_FORWARD)
            .setDisplayName(getString(R.string.audio_playback_skip_forward))
            .setSlots(CommandButton.SLOT_FORWARD)
            .build();
        session.setMediaButtonPreferences(ImmutableList.of(back, forward));
    }

    private static int skipBackIcon(long ms) {
        switch ((int) (ms / 1000)) {
            case 5:
                return CommandButton.ICON_SKIP_BACK_5;
            case 10:
                return CommandButton.ICON_SKIP_BACK_10;
            case 15:
                return CommandButton.ICON_SKIP_BACK_15;
            case 30:
                return CommandButton.ICON_SKIP_BACK_30;
            default:
                return CommandButton.ICON_SKIP_BACK;
        }
    }

    private static int skipForwardIcon(long ms) {
        switch ((int) (ms / 1000)) {
            case 5:
                return CommandButton.ICON_SKIP_FORWARD_5;
            case 10:
                return CommandButton.ICON_SKIP_FORWARD_10;
            case 15:
                return CommandButton.ICON_SKIP_FORWARD_15;
            case 30:
                return CommandButton.ICON_SKIP_FORWARD_30;
            default:
                return CommandButton.ICON_SKIP_FORWARD;
        }
    }

    private PendingIntent openAppIntent() {
        Intent intent = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private final class FocusListener implements AudioFocusController.Listener {

        @Override
        public void pauseForFocus() {
            PlaybackSnapshot snapshot = PlaybackBridge.snapshot();
            if (snapshot == null || !snapshot.playing) return;
            PlaybackBridge.assume(snapshot.withPlaying(false));
            player.refresh();
            PlaybackBridge.send(PlaybackBridge.Command.of("pause"));
        }

        @Override
        public void resumeForFocus() {
            PlaybackSnapshot snapshot = PlaybackBridge.snapshot();
            if (snapshot == null || snapshot.playing) return;
            PlaybackBridge.send(PlaybackBridge.Command.of("play"));
        }
    }

    private final class SessionCallback implements MediaSession.Callback {

        /**
         * Headset next/previous keys skip by the player's intervals. The default would look for a
         * next item, and the session only ever has the one book.
         */
        @Override
        public boolean onMediaButtonEvent(MediaSession mediaSession, MediaSession.ControllerInfo controllerInfo, Intent intent) {
            KeyEvent event = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_KEY_EVENT, KeyEvent.class);
            if (event == null) return false;
            int code = event.getKeyCode();
            boolean next = code == KeyEvent.KEYCODE_MEDIA_NEXT || code == KeyEvent.KEYCODE_MEDIA_SKIP_FORWARD;
            boolean previous = code == KeyEvent.KEYCODE_MEDIA_PREVIOUS || code == KeyEvent.KEYCODE_MEDIA_SKIP_BACKWARD;
            if (!next && !previous) return false;
            if (event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0) {
                if (next) player.seekForward();
                else player.seekBack();
            }
            return true;
        }
    }
}
