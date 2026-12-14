package app.bookorbitpp.android.audio;

import androidx.annotation.Nullable;
import java.time.Instant;
import java.time.format.DateTimeParseException;

/** When the engine sends a place, and what it does with the server's answer. */
final class SyncPolicy {

    /** While playing, the place goes out once a minute; pausing, seeking and stopping send it at once. */
    static final long PERIODIC_MS = 60_000;
    /** Skips and seeks in quick succession are sent as one write once the listener settles. */
    static final long SEEK_SETTLE_MS = 1_000;

    enum Outcome {
        /** 2xx: keep the returned revision, the write is done. */
        SAVED,
        /** 409: someone else wrote first; compare with the server's place. */
        CONFLICT,
        /** 412: the manifest changed; stop writing this book until it is loaded again. */
        STALE_MANIFEST,
        /** Unreachable, 5xx, or signed out: keep the write and send it later. */
        RETRY_LATER,
        /** The server refused it for good. */
        DROP,
    }

    /** What to do after a 409, once the server's place is known. */
    record Conflict(boolean drop, long retryBaseRevision) {}

    private SyncPolicy() {}

    static Outcome classify(int status) {
        if (status >= 200 && status < 300) return Outcome.SAVED;
        if (status == 409) return Outcome.CONFLICT;
        if (status == 412) return Outcome.STALE_MANIFEST;
        if (status == 401 || status == 408 || status == 429 || status >= 500) return Outcome.RETRY_LATER;
        return Outcome.DROP;
    }

    static boolean periodicDue(long now, long lastWriteAt, boolean playing) {
        return playing && now - lastWriteAt >= PERIODIC_MS;
    }

    /**
     * Our place loses to a server place captured at the same time or later, so a newer place from
     * another device is never replaced; otherwise it is sent once more on the server's revision.
     */
    static Conflict onConflict(@Nullable String serverCapturedAt, @Nullable Long serverRevision, String ourCapturedAt) {
        long server = epochMillis(serverCapturedAt);
        long ours = epochMillis(ourCapturedAt);
        if (server != Long.MIN_VALUE && (ours == Long.MIN_VALUE || server >= ours)) return new Conflict(true, 0);
        return new Conflict(false, serverRevision == null ? 0 : Math.max(0, serverRevision));
    }

    /** The newer of the revision the write was recorded on and one learned since. */
    static long baseRevision(long recorded, @Nullable Long known) {
        return known == null ? recorded : Math.max(recorded, known);
    }

    /** Long.MIN_VALUE when absent or not an ISO-8601 instant. */
    static long epochMillis(@Nullable String iso) {
        if (iso == null || iso.isEmpty()) return Long.MIN_VALUE;
        try {
            return Instant.parse(iso).toEpochMilli();
        } catch (DateTimeParseException invalid) {
            return Long.MIN_VALUE;
        }
    }

    static String isoNow(long epochMillis) {
        return Instant.ofEpochMilli(epochMillis).toString();
    }
}
