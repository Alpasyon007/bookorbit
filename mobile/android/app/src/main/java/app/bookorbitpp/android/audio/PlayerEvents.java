package app.bookorbitpp.android.audio;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * What the engine and progress sync tell remote controls (the plugin). Listeners outlive any one
 * engine, so a plugin registered before the service started still hears it. Dispatched on the main thread.
 */
final class PlayerEvents {

    interface Listener {
        void onState(PlayerState state);

        void onTrackChanged(long bookId, int index);

        void onEnded(long bookId);

        void onSleepTimerFired(long bookId);

        void onManifestStale(long bookId);

        void onProgressSaved(long bookId, long revision, String capturedAt);
    }

    private static final List<Listener> LISTENERS = new CopyOnWriteArrayList<>();

    private PlayerEvents() {}

    static void add(Listener listener) {
        LISTENERS.add(listener);
    }

    static void remove(Listener listener) {
        LISTENERS.remove(listener);
    }

    static void state(PlayerState state) {
        for (Listener listener : LISTENERS) listener.onState(state);
    }

    static void trackChanged(long bookId, int index) {
        for (Listener listener : LISTENERS) listener.onTrackChanged(bookId, index);
    }

    static void ended(long bookId) {
        for (Listener listener : LISTENERS) listener.onEnded(bookId);
    }

    static void sleepTimerFired(long bookId) {
        for (Listener listener : LISTENERS) listener.onSleepTimerFired(bookId);
    }

    static void manifestStale(long bookId) {
        for (Listener listener : LISTENERS) listener.onManifestStale(bookId);
    }

    static void progressSaved(long bookId, long revision, String capturedAt) {
        for (Listener listener : LISTENERS) listener.onProgressSaved(bookId, revision, capturedAt);
    }
}
