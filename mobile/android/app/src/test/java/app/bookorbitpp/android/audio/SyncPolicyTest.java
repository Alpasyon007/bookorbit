package app.bookorbitpp.android.audio;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class SyncPolicyTest {

    @Test
    public void answersAreSorted() {
        assertEquals(SyncPolicy.Outcome.SAVED, SyncPolicy.classify(200));
        assertEquals(SyncPolicy.Outcome.CONFLICT, SyncPolicy.classify(409));
        assertEquals(SyncPolicy.Outcome.STALE_MANIFEST, SyncPolicy.classify(412));
        assertEquals(SyncPolicy.Outcome.RETRY_LATER, SyncPolicy.classify(503));
        assertEquals(SyncPolicy.Outcome.RETRY_LATER, SyncPolicy.classify(500));
        assertEquals(SyncPolicy.Outcome.RETRY_LATER, SyncPolicy.classify(401));
        assertEquals(SyncPolicy.Outcome.RETRY_LATER, SyncPolicy.classify(429));
        assertEquals(SyncPolicy.Outcome.DROP, SyncPolicy.classify(400));
        assertEquals(SyncPolicy.Outcome.DROP, SyncPolicy.classify(404));
    }

    @Test
    public void playingSendsOncePerMinute() {
        assertFalse(SyncPolicy.periodicDue(59_999, 0, true));
        assertTrue(SyncPolicy.periodicDue(60_000, 0, true));
        assertFalse(SyncPolicy.periodicDue(600_000, 0, false));
    }

    @Test
    public void aNewerOrEqualServerPlaceWinsAConflict() {
        SyncPolicy.Conflict newer = SyncPolicy.onConflict("2026-12-14T10:00:05Z", 7L, "2026-12-14T10:00:00Z");
        assertTrue(newer.drop());
        SyncPolicy.Conflict same = SyncPolicy.onConflict("2026-12-14T10:00:00.000Z", 7L, "2026-12-14T10:00:00Z");
        assertTrue(same.drop());
    }

    @Test
    public void anOlderServerPlaceIsOverwrittenOnItsRevision() {
        SyncPolicy.Conflict older = SyncPolicy.onConflict("2026-12-14T09:59:00.123Z", 7L, "2026-12-14T10:00:00Z");
        assertFalse(older.drop());
        assertEquals(7, older.retryBaseRevision());
    }

    @Test
    public void noServerPlaceMeansCreatingOne() {
        SyncPolicy.Conflict none = SyncPolicy.onConflict(null, null, "2026-12-14T10:00:00Z");
        assertFalse(none.drop());
        assertEquals(0, none.retryBaseRevision());
        assertFalse(SyncPolicy.onConflict("not a date", 3L, "2026-12-14T10:00:00Z").drop());
    }

    @Test
    public void theNewestKnownRevisionIsSent() {
        assertEquals(4, SyncPolicy.baseRevision(4, null));
        assertEquals(9, SyncPolicy.baseRevision(4, 9L));
        assertEquals(4, SyncPolicy.baseRevision(4, 2L));
    }

    @Test
    public void timesRoundTrip() {
        long at = 1_797_000_000_123L;
        assertEquals(at, SyncPolicy.epochMillis(SyncPolicy.isoNow(at)));
        assertEquals(Long.MIN_VALUE, SyncPolicy.epochMillis(""));
    }
}
