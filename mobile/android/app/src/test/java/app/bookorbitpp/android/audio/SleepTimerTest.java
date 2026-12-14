package app.bookorbitpp.android.audio;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class SleepTimerTest {

    @Test
    public void aDurationTimerCountsDownTheWallClock() {
        SleepTimer timer = new SleepTimer();
        assertNull(timer.remainingMs(0));
        timer.startDuration(1_000, 60_000, 5_000);
        assertEquals(Long.valueOf(60_000), timer.remainingMs(1_000));
        assertEquals(Long.valueOf(30_000), timer.remainingMs(31_000));
        assertFalse(timer.due(60_999, 0));
        assertTrue(timer.due(61_000, 0));
        assertEquals(Long.valueOf(0), timer.remainingMs(90_000));
        assertEquals(30_000, timer.nextCheckDelay(31_000, 0, 1f, false));
    }

    @Test
    public void extendingAddsToARunningDurationOnly() {
        SleepTimer timer = new SleepTimer();
        assertFalse(timer.extend(10_000));
        timer.startDuration(0, 60_000, 0);
        assertTrue(timer.extend(10_000));
        assertEquals(Long.valueOf(70_000), timer.remainingMs(0));
        timer.startEndOfChapter(100_000, 0);
        assertFalse(timer.extend(10_000));
    }

    @Test
    public void anEndOfChapterTimerFiresAtTheChapterEnd() {
        SleepTimer timer = new SleepTimer();
        timer.startEndOfChapter(100_000, 0);
        assertEquals(Long.valueOf(-1), timer.remainingMs(0));
        assertFalse(timer.due(Long.MAX_VALUE, 99_000));
        assertTrue(timer.due(0, 100_000 - SleepTimer.CHAPTER_END_TOLERANCE_MS));
    }

    @Test
    public void aSeekRetargetsTheChapterTimer() {
        SleepTimer timer = new SleepTimer();
        timer.startEndOfChapter(100_000, 0);
        timer.retarget(250_000L);
        assertEquals(250_000, timer.chapterEndMs());
        timer.retarget(null);
        assertEquals(250_000, timer.chapterEndMs());

        SleepTimer duration = new SleepTimer();
        duration.startDuration(0, 1_000, 0);
        duration.retarget(5_000L);
        assertEquals(SleepTimer.Mode.DURATION, duration.mode());
    }

    @Test
    public void chapterChecksAreTimedByTheSpeedAndSkippedWhilePaused() {
        SleepTimer timer = new SleepTimer();
        timer.startEndOfChapter(100_250, 0);
        assertEquals(50_000, timer.nextCheckDelay(0, 0, 2f, true));
        assertEquals(-1, timer.nextCheckDelay(0, 0, 2f, false));
        assertEquals(SleepTimer.MIN_CHECK_DELAY_MS, timer.nextCheckDelay(0, 100_200, 1f, true));
        timer.off();
        assertEquals(-1, timer.nextCheckDelay(0, 0, 1f, true));
    }

    @Test
    public void theRewindIsTakenFromWherePlaybackStops() {
        SleepTimer chapter = new SleepTimer();
        chapter.startEndOfChapter(100_000, 10_000);
        assertEquals(90_000, chapter.restingPosition(99_900));

        SleepTimer duration = new SleepTimer();
        duration.startDuration(0, 1_000, 30_000);
        assertEquals(20_000, duration.restingPosition(50_000));
        assertEquals(0, duration.restingPosition(10_000));
        duration.off();
        assertEquals(0, duration.rewindMs());
    }
}
