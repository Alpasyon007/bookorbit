package app.bookorbitpp.android.audio;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.List;
import org.junit.Test;

public class BookTimelineTest {

    private static PlayerSpec.Track track(String id, Long durationMs) {
        return new PlayerSpec.Track(id, "/api/v1/audiobooks/1/assets/" + id + "/content", durationMs, null);
    }

    private static BookTimeline book(Long... durations) {
        PlayerSpec.Track[] tracks = new PlayerSpec.Track[durations.length];
        for (int i = 0; i < durations.length; i++) tracks[i] = track("t" + i, durations[i]);
        return new BookTimeline(
            Arrays.asList(tracks),
            List.of(new PlayerSpec.Chapter("One", 0), new PlayerSpec.Chapter("Two", 15_000), new PlayerSpec.Chapter("Three", 40_000))
        );
    }

    @Test
    public void convertsBetweenTrackPlacesAndTheWholeBook() {
        BookTimeline timeline = book(10_000L, 20_000L, 30_000L);
        assertEquals(Long.valueOf(60_000), timeline.totalMs());
        assertEquals(25_000, timeline.absolute(1, 15_000));
        assertEquals(new BookTimeline.Place(1, 15_000), timeline.locate(25_000));
        assertEquals(new BookTimeline.Place(1, 0), timeline.locate(10_000));
        assertEquals(new BookTimeline.Place(0, 0), timeline.locate(-5));
        assertEquals(new BookTimeline.Place(2, 30_000), timeline.locate(99_000));
    }

    @Test
    public void anUnknownLengthStopsTheWalkUntilItIsLearned() {
        BookTimeline timeline = book(10_000L, null, 30_000L);
        assertNull(timeline.totalMs());
        assertEquals(new BookTimeline.Place(1, 50_000), timeline.locate(60_000));
        assertEquals(10_000, timeline.trackStart(2));
        assertEquals(70_000, timeline.clamp(70_000));

        assertTrue(timeline.learnTrackDuration(1, 20_000));
        assertFalse(timeline.learnTrackDuration(1, 25_000));
        assertEquals(Long.valueOf(60_000), timeline.totalMs());
        assertEquals(new BookTimeline.Place(2, 30_000), timeline.locate(60_000));
        assertEquals(60_000, timeline.clamp(70_000));
    }

    @Test
    public void spansFollowChaptersAcrossTracks() {
        BookTimeline timeline = book(10_000L, 20_000L, 30_000L);
        BookTimeline.Span second = timeline.spanAt(timeline.absolute(1, 7_000));
        assertEquals(1, second.index());
        assertEquals(15_000, second.startMs());
        assertEquals(Long.valueOf(40_000), second.endMs());
        assertEquals("Two", second.title());

        BookTimeline.Span last = timeline.spanAt(59_000);
        assertEquals(2, last.index());
        assertEquals(Long.valueOf(60_000), last.endMs());
        assertEquals(Long.valueOf(40_000), timeline.chapterEndAt(20_000));
    }

    @Test
    public void aBookWithoutChaptersIsOneSpan() {
        BookTimeline timeline = new BookTimeline(List.of(track("a", 5_000L), track("b", 5_000L)), List.of());
        BookTimeline.Span span = timeline.spanAt(7_000);
        assertEquals(-1, span.index());
        assertEquals(0, span.startMs());
        assertEquals(Long.valueOf(10_000), span.endMs());
        assertNull(span.title());
        assertNull(timeline.nextChapterTarget(7_000));
        assertEquals(0, timeline.previousChapterTarget(7_000));
    }

    @Test
    public void theTimeBeforeTheFirstChapterHasNoTitle() {
        BookTimeline timeline = new BookTimeline(List.of(track("a", 60_000L)), List.of(new PlayerSpec.Chapter("Late", 5_000)));
        BookTimeline.Span intro = timeline.spanAt(2_000);
        assertEquals(-1, intro.index());
        assertEquals(Long.valueOf(5_000), intro.endMs());
        assertEquals(Long.valueOf(5_000), timeline.nextChapterTarget(2_000));
    }

    @Test
    public void previousRestartsTheChapterUnlessItJustBegan() {
        BookTimeline timeline = book(10_000L, 20_000L, 30_000L);
        assertEquals(15_000, timeline.previousChapterTarget(25_000));
        assertEquals(0, timeline.previousChapterTarget(16_000));
        assertEquals(0, timeline.previousChapterTarget(1_000));
        assertEquals(Long.valueOf(40_000), timeline.nextChapterTarget(20_000));
        assertNull(timeline.nextChapterTarget(45_000));
    }
}
