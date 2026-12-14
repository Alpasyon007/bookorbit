package app.bookorbitpp.android.audio;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.List;
import org.junit.Test;

public class PlayerSpecTest {

    private static final List<PlayerSpec.Track> TRACKS = List.of(
        new PlayerSpec.Track("a", "/a", 1_000L, null),
        new PlayerSpec.Track("b", "/b", null, "Part 2")
    );

    private static PlayerSpec spec(long bookId, List<PlayerSpec.Track> tracks, int startIndex, float speed, long skipBackMs) {
        return new PlayerSpec(
            bookId,
            9,
            "Title",
            List.of("Ann"),
            List.of(),
            null,
            null,
            tracks,
            List.of(),
            startIndex,
            -5,
            speed,
            3f,
            skipBackMs,
            30_000,
            false,
            "rev",
            null,
            true
        );
    }

    @Test
    public void outOfRangeOptionsAreClamped() {
        PlayerSpec spec = spec(1, TRACKS, 7, 9f, 10);
        assertEquals(1, spec.startIndex());
        assertEquals(0, spec.startPositionMs());
        assertEquals(PlayerSpec.MAX_SPEED, spec.speed(), 0f);
        assertEquals(1f, spec.volume(), 0f);
        assertEquals(PlayerSpec.MIN_SKIP_MS, spec.skipBackMs());
        assertEquals(1f, PlayerSpec.clampSpeed(Float.NaN), 0f);
        assertEquals(PlayerSpec.MIN_SPEED, PlayerSpec.clampSpeed(0.1f), 0f);
    }

    @Test(expected = IllegalArgumentException.class)
    public void aBookNeedsTracks() {
        spec(1, List.of(), 0, 1f, 10_000);
    }

    @Test
    public void theSameBookWithTheSameTracksIsReused() {
        assertTrue(spec(1, TRACKS, 0, 1f, 10_000).sameTracks(spec(1, TRACKS, 1, 2f, 5_000)));
        assertFalse(spec(1, TRACKS, 0, 1f, 10_000).sameTracks(spec(2, TRACKS, 0, 1f, 10_000)));
        assertFalse(spec(1, TRACKS, 0, 1f, 10_000).sameTracks(spec(1, TRACKS.subList(0, 1), 0, 1f, 10_000)));
    }

    @Test
    public void aPlaceResumesOnItsTrack() {
        assertEquals(1, PlayerSpec.resumeIndex(TRACKS, "b"));
        assertEquals(0, PlayerSpec.resumeIndex(TRACKS, "gone"));
        assertEquals(0, PlayerSpec.resumeIndex(TRACKS, null));
    }

    @Test
    public void carSpeedsStepAndWrap() {
        assertEquals(1.25f, SpeedSteps.next(1f), 0f);
        assertEquals(1.5f, SpeedSteps.next(1.3f), 0f);
        assertEquals(0.75f, SpeedSteps.next(3f), 0f);
        assertEquals(0.75f, SpeedSteps.next(4f), 0f);
        assertEquals("1x", SpeedSteps.label(1f));
        assertEquals("1.25x", SpeedSteps.label(1.25f));
        assertEquals("2x", SpeedSteps.label(2f));
    }
}
