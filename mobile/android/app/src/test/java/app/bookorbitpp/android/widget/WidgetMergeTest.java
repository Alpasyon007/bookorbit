package app.bookorbitpp.android.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertTrue;

import java.util.Collections;
import org.junit.Test;

public class WidgetMergeTest {

    private static final long T0 = 1_700_000_000_000L;
    private static final long MINUTE = 60_000L;

    private static WidgetBook ebook(long id, Double progress) {
        return new WidgetBook(
            id,
            "Book " + id,
            "Author " + id,
            progress == null ? 0 : progress,
            progress != null,
            "/api/v1/books/" + id + "/thumbnail?t=v1",
            WidgetBook.KIND_EBOOK,
            "/read/" + id + "/" + (id * 10) + "?format=epub",
            0
        );
    }

    private static WidgetBook fromServer(long id, double percentage, boolean hasAudio) {
        return CurrentlyReading.toWidgetBook(id, "Server " + id, Collections.singletonList("A"), percentage, true, id * 10, "pdf", 0, null, hasAudio);
    }

    @Test
    public void aReaderReportReplacesTheShownBook() {
        WidgetState state = WidgetMerge.fromReader(WidgetState.EMPTY, ebook(1, 0.2), "i1", T0);
        state = WidgetMerge.fromReader(state, ebook(2, 0.5), "i1", T0 + MINUTE);

        assertEquals(2, state.book.bookId);
        assertEquals(0.5, state.book.progress, 0.0001);
        assertEquals(T0 + MINUTE, state.localAt);
        assertEquals("i1", state.instanceId);
    }

    @Test
    public void aReportWithoutProgressKeepsTheLastProgressOfTheSameBook() {
        WidgetState state = WidgetMerge.fromReader(WidgetState.EMPTY, ebook(1, 0.4), "i1", T0);
        WidgetBook noProgressNoCover = new WidgetBook(1, "Book 1", null, 0, false, null, WidgetBook.KIND_PDF, "/read/1/3?format=pdf", 0);
        state = WidgetMerge.fromReader(state, noProgressNoCover, "i1", T0 + MINUTE);

        assertTrue(state.book.progressKnown);
        assertEquals(0.4, state.book.progress, 0.0001);
        assertEquals("/api/v1/books/1/thumbnail?t=v1", state.book.coverPath);
        assertEquals("/read/1/3?format=pdf", state.book.readRoute);

        WidgetBook other = new WidgetBook(2, null, null, 0, false, null, WidgetBook.KIND_PDF, "/book/2", 0);
        state = WidgetMerge.fromReader(state, other, "i1", T0 + 2 * MINUTE);
        assertFalse(state.book.progressKnown);
    }

    @Test
    public void theServerOnlyFillsGapsWhileThisDeviceSpokeRecently() {
        WidgetBook noProgress = new WidgetBook(1, "Book 1", null, 0, false, null, WidgetBook.KIND_EBOOK, "/read/1/10?format=epub", 0);
        WidgetState state = WidgetMerge.fromReader(WidgetState.EMPTY, noProgress, "i1", T0);

        WidgetState sameBook = WidgetMerge.fromServer(state, fromServer(1, 37, true), "i1", T0 + MINUTE, T0 + 2 * MINUTE);
        assertEquals(1, sameBook.book.bookId);
        assertEquals(0.37, sameBook.book.progress, 0.0001);
        assertEquals("/read/1/10?format=epub", sameBook.book.readRoute);
        assertEquals("A", sameBook.book.authors);
        assertEquals(1, sameBook.book.listenBookId);
        assertEquals("/api/v1/books/1/thumbnail", sameBook.book.coverPath);
        assertEquals(T0 + 2 * MINUTE, sameBook.serverAt);

        WidgetState otherBook = WidgetMerge.fromServer(state, fromServer(9, 80, false), "i1", T0 + MINUTE, T0 + 2 * MINUTE);
        assertEquals(1, otherBook.book.bookId);

        WidgetState nothing = WidgetMerge.fromServer(state, null, "i1", T0 + MINUTE, T0 + 2 * MINUTE);
        assertNotNull(nothing.book);
    }

    @Test
    public void aServerRequestStartedBeforeALocalReportDoesNotUndoIt() {
        WidgetState state = WidgetMerge.fromReader(WidgetState.EMPTY, ebook(1, 0.1), "i1", T0 + 30 * MINUTE);
        WidgetState next = WidgetMerge.fromServer(state, fromServer(9, 80, false), "i1", T0, T0 + 31 * MINUTE);
        assertEquals(1, next.book.bookId);
    }

    @Test
    public void theServerDecidesOnceTheLocalReportIsOld() {
        WidgetState state = WidgetMerge.fromReader(WidgetState.EMPTY, ebook(1, 0.1), "i1", T0);
        long later = T0 + WidgetMerge.LOCAL_PRIORITY_MS + MINUTE;

        WidgetState other = WidgetMerge.fromServer(state, fromServer(9, 80, false), "i1", later, later);
        assertEquals(9, other.book.bookId);
        assertEquals("/read/9/90?format=pdf", other.book.readRoute);

        WidgetState none = WidgetMerge.fromServer(state, null, "i1", later, later);
        assertNull(none.book);
    }

    @Test
    public void theServerKeepsTheFileAndCoverThisDeviceLastUsed() {
        WidgetState state = WidgetMerge.fromReader(WidgetState.EMPTY, ebook(1, 0.1), "i1", T0);
        long later = T0 + WidgetMerge.LOCAL_PRIORITY_MS + MINUTE;
        WidgetState next = WidgetMerge.fromServer(state, fromServer(1, 64, true), "i1", later, later);

        assertEquals(0.64, next.book.progress, 0.0001);
        assertEquals("Server 1", next.book.title);
        assertEquals("/read/1/10?format=epub", next.book.readRoute);
        assertEquals(WidgetBook.KIND_EBOOK, next.book.kind);
        assertEquals("/api/v1/books/1/thumbnail?t=v1", next.book.coverPath);
        assertEquals(1, next.book.listenBookId);
    }

    @Test
    public void playingTheShownBookUpdatesItsProgressAndPlayingState() {
        WidgetState state = WidgetMerge.fromReader(WidgetState.EMPTY, ebook(1, 0.1), "i1", T0);
        NowPlaying playing = new NowPlaying(1, "Ignored", "Ignored", true, 30 * MINUTE, 120 * MINUTE, "/api/v1/books/1/cover?medium=audio");
        WidgetState next = WidgetMerge.fromNowPlaying(state, playing, "i1", T0 + MINUTE);

        assertEquals(0.25, next.book.progress, 0.0001);
        assertEquals("Book 1", next.book.title);
        assertEquals("/api/v1/books/1/thumbnail?t=v1", next.book.coverPath);
        assertEquals(1, next.book.listenBookId);
        assertTrue(next.isPlaying(1, T0 + 2 * MINUTE));
        assertEquals(T0 + MINUTE, next.localAt);

        NowPlaying pause = new NowPlaying(1, null, null, false, 31 * MINUTE, 120 * MINUTE, null);
        WidgetState paused = WidgetMerge.fromNowPlaying(next, pause, "i1", T0 + 2 * MINUTE);
        assertFalse(paused.isPlaying(1, T0 + 2 * MINUTE));
        assertEquals(31.0 / 120, paused.book.progress, 0.0001);
    }

    @Test
    public void startingAnotherBookSwitchesTheWidgetToIt() {
        WidgetState state = WidgetMerge.fromReader(WidgetState.EMPTY, ebook(1, 0.1), "i1", T0);
        NowPlaying playing = new NowPlaying(5, "Audio", "Narrated", true, 0, 0, "/api/v1/books/5/cover");
        WidgetState next = WidgetMerge.fromNowPlaying(state, playing, "i1", T0 + MINUTE);

        assertEquals(5, next.book.bookId);
        assertEquals(WidgetBook.KIND_AUDIOBOOK, next.book.kind);
        assertEquals("/book/5", next.book.readRoute);
        assertEquals(5, next.book.listenBookId);
        assertFalse(next.book.progressKnown);
        assertTrue(next.isPlaying(5, T0 + MINUTE));
    }

    @Test
    public void pausingAnotherBookOnlyStopsItsPlayingState() {
        WidgetState state = WidgetMerge.fromNowPlaying(WidgetState.EMPTY, new NowPlaying(5, "Audio", null, true, 0, 100, null), "i1", T0);
        state = WidgetMerge.fromReader(state, ebook(1, 0.1), "i1", T0 + MINUTE);
        WidgetState next = WidgetMerge.fromNowPlaying(state, new NowPlaying(5, "Audio", null, false, 10, 100, null), "i1", T0 + 2 * MINUTE);

        assertEquals(1, next.book.bookId);
        assertEquals(T0 + MINUTE, next.localAt);
        assertFalse(next.isPlaying(5, T0 + 2 * MINUTE));
    }

    @Test
    public void aLoadedBookShowsWhenNothingElseIs() {
        WidgetState next = WidgetMerge.fromNowPlaying(WidgetState.EMPTY, new NowPlaying(5, "Audio", null, false, 0, 100, null), "i1", T0);
        assertEquals(5, next.book.bookId);
        assertFalse(next.isPlaying(5, T0));
    }

    @Test
    public void anAnnouncementWithoutABookChangesNothing() {
        WidgetState state = WidgetMerge.fromReader(WidgetState.EMPTY, ebook(1, 0.1), "i1", T0);
        assertSame(state, WidgetMerge.fromNowPlaying(state, new NowPlaying(0, null, null, true, 0, 0, null), "i1", T0));
    }

    @Test
    public void playingGoesStaleWithoutAnnouncements() {
        WidgetState state = WidgetMerge.fromNowPlaying(WidgetState.EMPTY, new NowPlaying(5, "Audio", null, true, 0, 100, null), "i1", T0);
        assertTrue(state.isPlaying(5, T0 + WidgetState.PLAYING_STALE_MS - 1));
        assertFalse(state.isPlaying(5, T0 + WidgetState.PLAYING_STALE_MS));
        assertFalse(state.isPlaying(6, T0));
        assertFalse(state.isPlaying(0, T0));
    }

    @Test
    public void anotherServersBookIsNotShownAndGivesWayToTheNewServer() {
        WidgetState state = WidgetMerge.fromReader(WidgetState.EMPTY, ebook(1, 0.1), "i1", T0);
        assertNull(state.bookFor("i2"));
        assertNotNull(state.bookFor(null));

        WidgetState answered = WidgetMerge.fromServer(state, fromServer(7, 10, false), "i2", T0 + MINUTE, T0 + MINUTE);
        assertEquals(7, answered.book.bookId);
        assertEquals("i2", answered.instanceId);

        WidgetState empty = WidgetMerge.fromServer(state, null, "i2", T0 + MINUTE, T0 + MINUTE);
        assertNull(empty.book);
    }

    @Test
    public void signingOutForgetsTheBook() {
        WidgetState state = WidgetMerge.signedOut(T0);
        assertNull(state.book);
        assertNull(state.instanceId);
        assertEquals(T0, state.serverAt);
    }
}
