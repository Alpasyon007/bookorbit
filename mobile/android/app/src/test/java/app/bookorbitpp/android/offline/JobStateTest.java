package app.bookorbitpp.android.offline;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class JobStateTest {

    @Test
    public void readsAndWritesTheClientNames() {
        for (JobState state : JobState.values()) assertEquals(state, JobState.fromWire(state.wire));
        assertEquals("waiting", JobState.WAITING.wire);
        assertEquals(JobFailure.AUTH, JobFailure.fromWire("auth"));
        assertNull(JobFailure.fromWire(null));
        assertNull(JobFailure.fromWire("bogus"));
    }

    @Test
    public void restartRequeuesInterruptedJobs() {
        assertEquals(JobState.QUEUED, JobState.RUNNING.afterRestart());
        assertEquals(JobState.QUEUED, JobState.WAITING.afterRestart());
        assertEquals(JobState.COMPLETE, JobState.COMPLETE.afterRestart());
        assertEquals(JobState.FAILED, JobState.FAILED.afterRestart());
        assertEquals(JobState.CANCELLED, JobState.CANCELLED.afterRestart());
    }

    @Test
    public void enqueueCompletesWhenEverythingIsStored() {
        assertEquals(JobState.COMPLETE, JobState.afterEnqueue(true));
        assertEquals(JobState.QUEUED, JobState.afterEnqueue(false));
    }

    @Test
    public void serverAwayParksRunnableJobsOnly() {
        assertEquals(JobState.WAITING, JobState.QUEUED.whenServerAway());
        assertEquals(JobState.WAITING, JobState.RUNNING.whenServerAway());
        assertEquals(JobState.FAILED, JobState.FAILED.whenServerAway());
        assertEquals(JobState.CANCELLED, JobState.CANCELLED.whenServerAway());
        assertEquals(JobState.QUEUED, JobState.WAITING.whenServerBack());
        assertEquals(JobState.COMPLETE, JobState.COMPLETE.whenServerBack());
    }

    @Test
    public void onlyStoppedJobsResume() {
        assertTrue(JobState.FAILED.canResume());
        assertTrue(JobState.CANCELLED.canResume());
        assertTrue(JobState.WAITING.canResume());
        assertTrue(JobState.PAUSED.canResume());
        assertFalse(JobState.COMPLETE.canResume());
        assertFalse(JobState.RUNNING.canResume());
        assertFalse(JobState.QUEUED.canResume());
    }

    @Test
    public void completeAndCancelledJobsCannotBeCancelled() {
        assertFalse(JobState.COMPLETE.canCancel());
        assertFalse(JobState.CANCELLED.canCancel());
        assertTrue(JobState.RUNNING.canCancel());
        assertTrue(JobState.WAITING.canCancel());
        assertTrue(JobState.FAILED.canCancel());
    }

    @Test
    public void activeMeansTheEngineStillOwesWork() {
        assertTrue(JobState.QUEUED.isActive());
        assertTrue(JobState.RUNNING.isActive());
        assertTrue(JobState.WAITING.isActive());
        assertFalse(JobState.WAITING.isRunnable());
        assertFalse(JobState.PAUSED.isActive());
        assertFalse(JobState.COMPLETE.isActive());
    }
}
