package app.bookorbitpp.android.offline;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.HashMap;
import java.util.Map;
import org.junit.Test;

public class ResumePlanTest {

    @Test
    public void prefersAStrongEtag() {
        assertEquals("\"v1\"", ResumePlan.validator("\"v1\"", "Tue, 01 Dec 2026 10:00:00 GMT"));
        assertEquals("Tue, 01 Dec 2026 10:00:00 GMT", ResumePlan.validator("W/\"v1\"", "Tue, 01 Dec 2026 10:00:00 GMT"));
        assertNull(ResumePlan.validator("W/\"v1\"", null));
        assertNull(ResumePlan.validator(null, ""));
    }

    @Test
    public void resumesOnlyWithAValidator() {
        assertEquals(500, ResumePlan.resumeOffset(500, "\"v1\""));
        assertEquals(0, ResumePlan.resumeOffset(500, null));
        assertEquals(0, ResumePlan.resumeOffset(0, "\"v1\""));
    }

    @Test
    public void asksForTheTailWithIfRange() {
        Map<String, String> headers = new HashMap<>();
        ResumePlan.addRangeHeaders(headers, 500, "\"v1\"");
        assertEquals("bytes=500-", headers.get("Range"));
        assertEquals("\"v1\"", headers.get("If-Range"));

        Map<String, String> fresh = new HashMap<>();
        ResumePlan.addRangeHeaders(fresh, 0, "\"v1\"");
        ResumePlan.addRangeHeaders(fresh, 500, null);
        assertTrue(fresh.isEmpty());
    }

    @Test
    public void appendsAMatchingPartialResponse() {
        assertEquals(ResumePlan.Action.APPEND, ResumePlan.onResponse(206, 500, "bytes 500-999/1000"));
        assertEquals(ResumePlan.Action.RESTART, ResumePlan.onResponse(206, 500, "bytes 0-999/1000"));
        assertEquals(ResumePlan.Action.RESTART, ResumePlan.onResponse(206, 500, null));
    }

    @Test
    public void startsOverWhenTheFileChanged() {
        // If-Range did not match, so the server sent the whole (new) file.
        assertEquals(ResumePlan.Action.WRITE_FROM_START, ResumePlan.onResponse(200, 500, null));
        assertEquals(ResumePlan.Action.WRITE_FROM_START, ResumePlan.onResponse(200, 0, null));
    }

    @Test
    public void treatsUnsatisfiableRangeOfACompletePartialAsDone() {
        assertEquals(ResumePlan.Action.ALREADY_COMPLETE, ResumePlan.onResponse(416, 1000, "bytes */1000"));
        assertEquals(ResumePlan.Action.RESTART, ResumePlan.onResponse(416, 1200, "bytes */1000"));
        assertEquals(ResumePlan.Action.RESTART, ResumePlan.onResponse(416, 1000, null));
    }

    @Test
    public void readsTheFullSize() {
        assertEquals(1000, ResumePlan.totalSize(206, "bytes 500-999/1000", 500, 500));
        assertEquals(1000, ResumePlan.totalSize(206, "bytes 500-999/*", 500, 500));
        assertEquals(-1, ResumePlan.totalSize(206, "bytes 500-999/*", -1, 500));
        assertEquals(1000, ResumePlan.totalSize(200, null, 1000, 0));
        assertEquals(-1, ResumePlan.totalSize(200, null, -1, 0));
    }

    @Test
    public void parsesContentRange() {
        assertArrayEquals(new long[] { 0, 99, 200 }, ResumePlan.parseContentRange("bytes 0-99/200"));
        assertArrayEquals(new long[] { -1, -1, 200 }, ResumePlan.parseContentRange("bytes */200"));
        assertArrayEquals(new long[] { 5, 9, -1 }, ResumePlan.parseContentRange("Bytes 5-9/*"));
        assertNull(ResumePlan.parseContentRange("bytes 9-5/200"));
        assertNull(ResumePlan.parseContentRange("items 0-1/2"));
        assertNull(ResumePlan.parseContentRange("bytes x-y/z"));
        assertNull(ResumePlan.parseContentRange(null));
    }
}
