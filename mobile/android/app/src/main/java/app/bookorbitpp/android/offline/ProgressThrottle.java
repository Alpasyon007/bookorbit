package app.bookorbitpp.android.offline;

import java.util.HashMap;
import java.util.Map;

/** At most one byte-progress event per job per interval; state changes always go out and restart the interval. */
final class ProgressThrottle {

    static final long INTERVAL_MS = 250;

    private final Map<String, Long> lastEmit = new HashMap<>();

    synchronized boolean tryProgress(String jobId, long nowMs) {
        Long last = lastEmit.get(jobId);
        if (last != null && nowMs - last < INTERVAL_MS) return false;
        lastEmit.put(jobId, nowMs);
        return true;
    }

    synchronized void stateChanged(String jobId, long nowMs) {
        lastEmit.put(jobId, nowMs);
    }

    synchronized void forget(String jobId) {
        lastEmit.remove(jobId);
    }
}
