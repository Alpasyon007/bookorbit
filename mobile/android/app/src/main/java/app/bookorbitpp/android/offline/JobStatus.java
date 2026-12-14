package app.bookorbitpp.android.offline;

/** What the web client sees of a job (`NativeJobStatus`). */
final class JobStatus {

    final String id;
    final long bookId;
    final String kind;
    final String title;
    final JobState state;
    final JobFailure failure;
    final long bytesDone;
    final Long bytesTotal;
    final int itemsDone;
    final int itemsTotal;
    final long storedBytes;
    final String instanceId;

    JobStatus(String id, long bookId, String kind, String title, JobState state, JobFailure failure, JobTotals totals, String instanceId) {
        this.id = id;
        this.bookId = bookId;
        this.kind = kind;
        this.title = title;
        this.state = state;
        this.failure = state == JobState.FAILED ? failure : null;
        this.bytesDone = totals.bytesDone;
        this.bytesTotal = totals.bytesTotal();
        this.itemsDone = totals.itemsDone;
        this.itemsTotal = totals.itemsTotal;
        this.storedBytes = totals.storedBytes;
        this.instanceId = instanceId;
    }
}
