package app.bookorbitpp.android.offline;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** What re-enqueuing a job changes: items kept as they are, items to fetch, files to delete. */
final class ItemDiff {

    /** An item already stored for the job. */
    static final class Existing {

        final String url;
        final boolean binary;
        final int state;

        Existing(String url, boolean binary, int state) {
            this.url = url;
            this.binary = binary;
            this.state = state;
        }
    }

    static final class Kept {

        final Existing existing;
        final JobSpec.ItemSpec wanted;
        /** A skipped optional item gets another try; a complete or partial item is kept. */
        final boolean resetToPending;

        Kept(Existing existing, JobSpec.ItemSpec wanted, boolean resetToPending) {
            this.existing = existing;
            this.wanted = wanted;
            this.resetToPending = resetToPending;
        }
    }

    final List<Kept> kept = new ArrayList<>();
    final List<JobSpec.ItemSpec> added = new ArrayList<>();
    /** Gone from the plan, or changed type: their files are deleted. */
    final List<Existing> dropped = new ArrayList<>();

    private ItemDiff() {}

    static ItemDiff of(List<Existing> existing, List<JobSpec.ItemSpec> wanted) {
        ItemDiff diff = new ItemDiff();
        Map<String, Existing> byUrl = new HashMap<>();
        for (Existing item : existing) byUrl.put(item.url, item);
        for (JobSpec.ItemSpec item : wanted) {
            Existing previous = byUrl.remove(item.url);
            if (previous == null) {
                diff.added.add(item);
            } else if (previous.binary != item.binary) {
                diff.dropped.add(previous);
                diff.added.add(item);
            } else {
                diff.kept.add(new Kept(previous, item, previous.state == ItemState.SKIPPED));
            }
        }
        for (Existing item : existing) {
            if (byUrl.containsKey(item.url)) diff.dropped.add(item);
        }
        return diff;
    }
}
