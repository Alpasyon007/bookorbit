package app.bookorbitpp.android.audio;

import android.content.Context;
import android.content.SharedPreferences;
import androidx.annotation.Nullable;
import java.util.HashSet;
import java.util.Set;

/**
 * Listening settings remembered from the audiobook view, for books started without it (the car,
 * the widget, playback resumption), and the last book played.
 */
final class AudioPrefs {

    record LastBook(long bookId, String title, String author, @Nullable String coverPath) {}

    private static final String NAME = "bookorbitpp_audio";
    private static final String SPEED = "speed";
    private static final String SKIP_BACK = "skipBackMs";
    private static final String SKIP_FORWARD = "skipForwardMs";
    private static final String UNTRACKED = "untrackedBooks";
    private static final String LAST_ID = "lastBookId";
    private static final String LAST_TITLE = "lastTitle";
    private static final String LAST_AUTHOR = "lastAuthor";
    private static final String LAST_COVER = "lastCover";

    static final long DEFAULT_SKIP_BACK_MS = 10_000;
    static final long DEFAULT_SKIP_FORWARD_MS = 30_000;

    private final SharedPreferences prefs;

    AudioPrefs(Context context) {
        prefs = context.getApplicationContext().getSharedPreferences(NAME, Context.MODE_PRIVATE);
    }

    float speed() {
        return PlayerSpec.clampSpeed(prefs.getFloat(SPEED, 1f));
    }

    long skipBackMs() {
        return prefs.getLong(SKIP_BACK, DEFAULT_SKIP_BACK_MS);
    }

    long skipForwardMs() {
        return prefs.getLong(SKIP_FORWARD, DEFAULT_SKIP_FORWARD_MS);
    }

    void setSpeed(float speed) {
        prefs.edit().putFloat(SPEED, speed).apply();
    }

    void setSkips(long backMs, long forwardMs) {
        prefs.edit().putLong(SKIP_BACK, backMs).putLong(SKIP_FORWARD, forwardMs).apply();
    }

    /** Whether the view turned progress tracking off for this book. */
    boolean tracked(long bookId) {
        return !prefs.getStringSet(UNTRACKED, Set.of()).contains(Long.toString(bookId));
    }

    void setTracked(long bookId, boolean tracked) {
        Set<String> untracked = new HashSet<>(prefs.getStringSet(UNTRACKED, Set.of()));
        boolean changed = tracked ? untracked.remove(Long.toString(bookId)) : untracked.add(Long.toString(bookId));
        if (changed) prefs.edit().putStringSet(UNTRACKED, untracked).apply();
    }

    @Nullable
    LastBook lastBook() {
        long id = prefs.getLong(LAST_ID, -1);
        if (id <= 0) return null;
        return new LastBook(id, prefs.getString(LAST_TITLE, ""), prefs.getString(LAST_AUTHOR, ""), prefs.getString(LAST_COVER, null));
    }

    void setLastBook(PlayerSpec spec) {
        prefs
            .edit()
            .putLong(LAST_ID, spec.bookId())
            .putString(LAST_TITLE, spec.title())
            .putString(LAST_AUTHOR, spec.authorLine())
            .putString(LAST_COVER, spec.coverPath())
            .apply();
    }
}
