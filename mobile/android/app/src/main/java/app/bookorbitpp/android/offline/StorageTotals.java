package app.bookorbitpp.android.offline;

import java.util.LinkedHashMap;
import java.util.Map;

/** Disk use of every job of one server, overall and by kind. */
final class StorageTotals {

    final long usedBytes;
    /** Every kind is present, zero when nothing of it is stored. */
    final Map<String, Long> byKind;

    private StorageTotals(long usedBytes, Map<String, Long> byKind) {
        this.usedBytes = usedBytes;
        this.byKind = byKind;
    }

    static StorageTotals of(Iterable<JobStatus> jobs) {
        Map<String, Long> byKind = new LinkedHashMap<>();
        for (String kind : JobSpec.KINDS) byKind.put(kind, 0L);
        long used = 0;
        for (JobStatus job : jobs) {
            used += job.storedBytes;
            byKind.merge(job.kind, job.storedBytes, Long::sum);
        }
        return new StorageTotals(used, byKind);
    }
}
