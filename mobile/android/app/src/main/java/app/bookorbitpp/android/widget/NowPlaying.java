package app.bookorbitpp.android.widget;

import androidx.annotation.Nullable;

/** One {@code NOW_PLAYING_CHANGED} announcement from the audio engine. Immutable. */
final class NowPlaying {

    final long bookId;

    @Nullable
    final String title;

    @Nullable
    final String author;

    final boolean playing;
    final long positionMs;

    /** Whole book; 0 or less when unknown. */
    final long durationMs;

    @Nullable
    final String coverPath;

    NowPlaying(long bookId, @Nullable String title, @Nullable String author, boolean playing, long positionMs, long durationMs, @Nullable String coverPath) {
        this.bookId = bookId;
        this.title = title;
        this.author = author;
        this.playing = playing;
        this.positionMs = positionMs;
        this.durationMs = durationMs;
        this.coverPath = coverPath;
    }

    boolean progressKnown() {
        return durationMs > 0 && positionMs >= 0;
    }

    double progress() {
        return progressKnown() ? WidgetBook.clamp(positionMs / (double) durationMs) : 0;
    }
}
