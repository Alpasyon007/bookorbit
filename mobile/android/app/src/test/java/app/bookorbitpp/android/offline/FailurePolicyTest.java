package app.bookorbitpp.android.offline;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import app.bookorbitpp.android.offline.FailurePolicy.Effect;
import app.bookorbitpp.android.offline.FailurePolicy.Verdict;
import org.junit.Test;

public class FailurePolicyTest {

    @Test
    public void mapsStatusCodes() {
        assertEquals(Verdict.STORED, FailurePolicy.forStatus(200));
        assertEquals(Verdict.AUTH, FailurePolicy.forStatus(401));
        assertEquals(Verdict.GONE, FailurePolicy.forStatus(404));
        assertEquals(Verdict.GONE, FailurePolicy.forStatus(410));
        assertEquals(Verdict.REJECTED, FailurePolicy.forStatus(403));
        assertEquals(Verdict.AWAY, FailurePolicy.forStatus(502));
        assertEquals(Verdict.AWAY, FailurePolicy.forStatus(503));
        assertEquals(Verdict.AWAY, FailurePolicy.forStatus(504));
        assertEquals(Verdict.AWAY, FailurePolicy.forStatus(429));
        assertEquals(Verdict.SERVER_ERROR, FailurePolicy.forStatus(500));
    }

    @Test
    public void networkTroubleWaitsInsteadOfFailing() {
        FailurePolicy.Step step = FailurePolicy.resolve(Verdict.AWAY, false, 0);
        assertEquals(Effect.WAIT, step.effect);
        assertNull(step.failure);
    }

    @Test
    public void missingRequiredItemsFailTheJobAndOptionalOnesAreSkipped() {
        assertEquals(Effect.FAIL, FailurePolicy.resolve(Verdict.GONE, false, 0).effect);
        assertEquals(JobFailure.SERVER, FailurePolicy.resolve(Verdict.GONE, false, 0).failure);
        assertEquals(Effect.SKIP, FailurePolicy.resolve(Verdict.GONE, true, 0).effect);
        assertEquals(Effect.SKIP, FailurePolicy.resolve(Verdict.REJECTED, true, 0).effect);
    }

    @Test
    public void authAndStorageAlwaysFail() {
        assertEquals(JobFailure.AUTH, FailurePolicy.resolve(Verdict.AUTH, true, 0).failure);
        assertEquals(JobFailure.STORAGE, FailurePolicy.resolve(Verdict.STORAGE, true, 0).failure);
    }

    @Test
    public void repeatedServerErrorsEventuallyGiveUp() {
        assertEquals(Effect.WAIT, FailurePolicy.resolve(Verdict.SERVER_ERROR, false, FailurePolicy.MAX_SERVER_ERRORS - 1).effect);
        assertEquals(Effect.FAIL, FailurePolicy.resolve(Verdict.SERVER_ERROR, false, FailurePolicy.MAX_SERVER_ERRORS).effect);
        assertEquals(Effect.SKIP, FailurePolicy.resolve(Verdict.SERVER_ERROR, true, FailurePolicy.MAX_SERVER_ERRORS).effect);
    }

    @Test
    public void storedAndStoppedOutcomes() {
        assertEquals(Effect.COMPLETE, FailurePolicy.resolve(Verdict.STORED, false, 3).effect);
        assertEquals(Effect.NONE, FailurePolicy.resolve(Verdict.STOPPED, false, 0).effect);
    }
}
