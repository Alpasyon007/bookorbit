package app.bookorbitpp.android.audio;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public class PendingWriteTest {

    private static final PendingWrite WRITE = new PendingWrite(
        42,
        "inst-1",
        "aud_0f8fad5b-d9cb-469f-a165-70867728950e",
        125_000,
        "2026-12-14T10:00:00.123Z",
        "7c9e6679-7425-40de-944b-e07fc1f90ae7",
        3,
        "a".repeat(64)
    );

    @Test
    public void survivesTheRoundTrip() {
        assertEquals(WRITE, PendingWrite.decode(WRITE.encode()));
    }

    @Test
    public void separatorsAndEscapesInsideFieldsAreKept() {
        PendingWrite odd = new PendingWrite(1, "a|b%c", "aud|x", 0, "t%7C", "op", 0, "m|");
        assertEquals(odd, PendingWrite.decode(odd.encode()));
    }

    @Test
    public void theStoredFormIsVersionedAndFlat() {
        assertEquals(
            "1|42|inst-1|aud_0f8fad5b-d9cb-469f-a165-70867728950e|125000|2026-12-14T10:00:00.123Z|7c9e6679-7425-40de-944b-e07fc1f90ae7|3|" + "a".repeat(64),
            WRITE.encode()
        );
    }

    @Test
    public void anythingElseIsIgnored() {
        assertNull(PendingWrite.decode(null));
        assertNull(PendingWrite.decode(""));
        assertNull(PendingWrite.decode("2|42|i|a|0|t|o|0|m"));
        assertNull(PendingWrite.decode("1|42|i|a|0|t|o|0"));
        assertNull(PendingWrite.decode("1|x|i|a|0|t|o|0|m"));
        assertNull(PendingWrite.decode("1|42|i|a|-5|t|o|0|m"));
        assertNull(PendingWrite.decode("1|42|i||0|t|o|0|m"));
        assertNull(PendingWrite.decode("1|42|i|a|0|t|o|0|m%7"));
    }

    @Test
    public void theBodyIsThePlaybackStateWrite() {
        assertEquals(
            "{\"assetId\":\"aud_0f8fad5b-d9cb-469f-a165-70867728950e\",\"positionMs\":125000,\"capturedAt\":\"2026-12-14T10:00:00.123Z\"," +
            "\"operationId\":\"7c9e6679-7425-40de-944b-e07fc1f90ae7\",\"baseRevision\":3,\"manifestRevision\":\"" + "a".repeat(64) + "\"}",
            WRITE.toJson()
        );
        assertEquals(9, WRITE.withBaseRevision(9).baseRevision());
    }

    @Test
    public void jsonStringsAreEscaped() {
        assertEquals("\"a\\\"b\\\\c\\nd\\u0001\"", PendingWrite.quote("a\"b\\c\nd\u0001"));
    }
}
