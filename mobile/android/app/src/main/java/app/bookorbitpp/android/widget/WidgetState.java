package app.bookorbitpp.android.widget;

import androidx.annotation.Nullable;

/** What the widget knows: the book, when this device and the server last spoke of it, and what plays. Immutable. */
final class WidgetState {

    /** The audio engine announces every 60 s while playing; longer silence means it stopped without saying so. */
    static final long PLAYING_STALE_MS = 3 * 60_000L;

    static final WidgetState EMPTY = new WidgetState(null, 0, 0, 0, 0, null);

    @Nullable
    final WidgetBook book;

    /** When this device last reported the book: a reader or the audio engine. */
    final long localAt;

    /** When the server's list last reached the widget, directly or through Home. */
    final long serverAt;

    final long playingBookId;
    final long playingAt;

    /** The server the book belongs to. */
    @Nullable
    final String instanceId;

    WidgetState(@Nullable WidgetBook book, long localAt, long serverAt, long playingBookId, long playingAt, @Nullable String instanceId) {
        this.book = book;
        this.localAt = localAt;
        this.serverAt = serverAt;
        this.playingBookId = playingBookId;
        this.playingAt = playingAt;
        this.instanceId = instanceId;
    }

    /** The book to show while {@code currentInstanceId} is the chosen server; another server's book is not shown. */
    @Nullable
    WidgetBook bookFor(@Nullable String currentInstanceId) {
        return sameServer(currentInstanceId) ? book : null;
    }

    boolean sameServer(@Nullable String currentInstanceId) {
        return instanceId == null || currentInstanceId == null || instanceId.equals(currentInstanceId);
    }

    boolean isPlaying(long bookId, long now) {
        return bookId > 0 && playingBookId == bookId && Math.abs(now - playingAt) < PLAYING_STALE_MS;
    }
}
