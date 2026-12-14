package app.bookorbitpp.android.audio;

import androidx.annotation.MainThread;
import androidx.annotation.Nullable;

/**
 * Hands state from the web player to the playback service and commands back the other way. The
 * plugin and the service live in the same process but neither owns the other, so they meet here.
 * Main thread only.
 */
@MainThread
final class PlaybackBridge {

    interface CommandSink {
        void send(Command command);
    }

    interface StateListener {
        void onStateChanged();
    }

    /** A transport request for the web player, from the notification, lock screen, headset or audio focus. */
    static final class Command {

        final String action;
        final long positionMs;
        final float speed;

        private Command(String action, long positionMs, float speed) {
            this.action = action;
            this.positionMs = positionMs;
            this.speed = speed;
        }

        static Command of(String action) {
            return new Command(action, -1, 0);
        }

        static Command seekTo(long positionMs) {
            return new Command("seekTo", positionMs, 0);
        }

        static Command speed(float speed) {
            return new Command("setSpeed", -1, speed);
        }
    }

    @Nullable
    private static PlaybackSnapshot snapshot;

    @Nullable
    private static byte[] artwork;

    @Nullable
    private static String artworkMediaId;

    @Nullable
    private static CommandSink commandSink;

    @Nullable
    private static StateListener stateListener;

    private PlaybackBridge() {}

    @Nullable
    static PlaybackSnapshot snapshot() {
        return snapshot;
    }

    /** The cover sent for the item now playing; a cover sent for another book is not shown. */
    @Nullable
    static byte[] artwork() {
        return snapshot != null && snapshot.mediaId.equals(artworkMediaId) ? artwork : null;
    }

    static void publish(PlaybackSnapshot next) {
        snapshot = next;
        notifyState();
    }

    static void setArtwork(String mediaId, @Nullable byte[] next) {
        artworkMediaId = mediaId;
        artwork = next;
        notifyState();
    }

    static void clear() {
        snapshot = null;
        artwork = null;
        artworkMediaId = null;
        notifyState();
    }

    /**
     * Records the expected result of a remote command so the session shows it at once; the web
     * player's next report overrides it. Listeners are not told: the player calling this re-reads
     * its state when the command returns, and audio focus waits for the web player to confirm.
     */
    static void assume(PlaybackSnapshot expected) {
        if (snapshot == null) return;
        snapshot = expected;
    }

    static void send(Command command) {
        if (commandSink != null) commandSink.send(command);
    }

    static void setCommandSink(CommandSink sink) {
        commandSink = sink;
    }

    /** Unregisters the sink if it is still the current one; returns whether it was. */
    static boolean clearCommandSink(CommandSink sink) {
        if (commandSink != sink) return false;
        commandSink = null;
        return true;
    }

    static void setStateListener(@Nullable StateListener listener) {
        stateListener = listener;
    }

    private static void notifyState() {
        if (stateListener != null) stateListener.onStateChanged();
    }
}
