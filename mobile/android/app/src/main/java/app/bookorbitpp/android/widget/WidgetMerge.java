package app.bookorbitpp.android.widget;

import androidx.annotation.Nullable;

/**
 * How each source changes what the widget shows. A reader opening a book or the audio engine playing
 * one is the freshest word; the server's currently-reading list (fetched natively or through Home)
 * learns of the same reading only when progress syncs, so for a while it gives way to this device.
 */
final class WidgetMerge {

    /** Progress reaches the server with a delay (the audio engine writes once a minute), so this device's word wins for this long. */
    static final long LOCAL_PRIORITY_MS = 5 * 60_000L;

    private WidgetMerge() {}

    /** A reader opened, left or backgrounded {@code reported}. A null progress keeps the last one known for the same book. */
    static WidgetState fromReader(WidgetState state, WidgetBook reported, @Nullable String instanceId, long now) {
        WidgetBook previous = state.bookFor(instanceId);
        WidgetBook merged = reported;
        if (previous != null && previous.bookId == reported.bookId) {
            if (!reported.progressKnown && previous.progressKnown) merged = merged.withProgress(previous.progress, true);
            if (merged.coverPath == null && previous.coverPath != null) {
                merged = merged.withDetails(merged.title, merged.authors, previous.coverPath, merged.listenBookId);
            }
        }
        boolean same = state.sameServer(instanceId);
        return new WidgetState(merged, now, same ? state.serverAt : 0, state.playingBookId, state.playingAt, instanceOf(state, instanceId));
    }

    /**
     * The audio engine loaded, played, paused or stopped a book. Its book replaces the shown one when
     * it starts playing, or when nothing is shown; otherwise only the playing state changes.
     */
    static WidgetState fromNowPlaying(WidgetState state, NowPlaying playing, @Nullable String instanceId, long now) {
        if (playing.bookId <= 0) return state;
        long playingBookId = playing.playing ? playing.bookId : state.playingBookId == playing.bookId ? 0 : state.playingBookId;
        long playingAt = playing.playing ? now : state.playingAt;
        WidgetBook current = state.bookFor(instanceId);
        boolean same = state.sameServer(instanceId);

        if (current != null && current.bookId == playing.bookId) {
            WidgetBook updated = playing.progressKnown() ? current.withProgress(playing.progress(), true) : current;
            updated = updated.withDetails(
                firstNonNull(updated.title, playing.title),
                firstNonNull(updated.authors, playing.author),
                firstNonNull(updated.coverPath, playing.coverPath),
                updated.listenBookId > 0 ? updated.listenBookId : playing.bookId
            );
            return new WidgetState(updated, now, state.serverAt, playingBookId, playingAt, instanceOf(state, instanceId));
        }
        if (!playing.playing && current != null) {
            return new WidgetState(state.book, state.localAt, state.serverAt, playingBookId, playingAt, state.instanceId);
        }
        WidgetBook started = new WidgetBook(
            playing.bookId,
            playing.title,
            playing.author,
            playing.progress(),
            playing.progressKnown(),
            playing.coverPath,
            WidgetBook.KIND_AUDIOBOOK,
            WidgetRoutes.bookRoute(playing.bookId),
            playing.bookId
        );
        return new WidgetState(started, now, same ? state.serverAt : 0, playingBookId, playingAt, instanceOf(state, instanceId));
    }

    /**
     * The server's most recent book in progress ({@code top}, null when it lists none), asked for at
     * {@code requestedAt}. While this device spoke more recently than {@link #LOCAL_PRIORITY_MS}
     * before the request, the server only fills in what the local report left out.
     */
    static WidgetState fromServer(WidgetState state, @Nullable WidgetBook top, @Nullable String instanceId, long requestedAt, long now) {
        boolean same = state.sameServer(instanceId);
        WidgetBook current = same ? state.book : null;
        long localAt = same ? state.localAt : 0;
        WidgetBook next;
        if (current != null && localAt > requestedAt - LOCAL_PRIORITY_MS) {
            next = top != null && top.bookId == current.bookId ? fillGaps(current, top) : current;
        } else if (top == null) {
            next = null;
        } else if (current != null && current.bookId == top.bookId) {
            next = keepLocalChoices(top, current);
        } else {
            next = top;
        }
        return new WidgetState(next, localAt, now, state.playingBookId, state.playingAt, instanceOf(state, instanceId));
    }

    /** The session is gone or no server is chosen: nothing of the old account stays on the home screen. */
    static WidgetState signedOut(long now) {
        return new WidgetState(null, 0, now, 0, 0, null);
    }

    private static WidgetBook fillGaps(WidgetBook current, WidgetBook top) {
        WidgetBook filled = current.progressKnown ? current : current.withProgress(top.progress, top.progressKnown);
        return filled.withDetails(
            firstNonNull(current.title, top.title),
            firstNonNull(current.authors, top.authors),
            firstNonNull(current.coverPath, top.coverPath),
            current.listenBookId > 0 ? current.listenBookId : top.listenBookId
        );
    }

    /** The server's progress and details, but the file this device last opened and its versioned cover. */
    private static WidgetBook keepLocalChoices(WidgetBook top, WidgetBook current) {
        WidgetBook merged = top;
        if (current.readRoute.startsWith("/read/")) merged = merged.withRoute(current.kind, current.readRoute);
        if (top.coverPath != null && current.coverPath != null) {
            merged = merged.withDetails(merged.title, merged.authors, current.coverPath, merged.listenBookId);
        }
        return merged;
    }

    @Nullable
    private static String instanceOf(WidgetState state, @Nullable String instanceId) {
        if (instanceId != null) return instanceId;
        return state.instanceId;
    }

    @Nullable
    private static String firstNonNull(@Nullable String first, @Nullable String second) {
        return first != null ? first : second;
    }
}
