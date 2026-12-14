package app.bookorbitpp.android.offline;

/** Progress and disk use of one job, summed item by item. */
final class JobTotals {

    int itemsTotal;
    int itemsDone;
    long bytesDone;
    long storedBytes;
    private long bytesKnown;
    private int requiredUnknown;

    /**
     * @param bytesDone bytes on disk: the file size of a complete item, the partial file of a pending one
     * @param bytesTotal the item's full size when known
     */
    void add(boolean binary, int state, boolean optional, long bytesDone, Long bytesTotal) {
        itemsTotal++;
        if (state != ItemState.PENDING) itemsDone++;
        if (state == ItemState.COMPLETE || (state == ItemState.PENDING && binary)) storedBytes += bytesDone;
        if (!binary || state == ItemState.SKIPPED) return;
        if (bytesTotal != null) {
            bytesKnown += bytesTotal;
            this.bytesDone += Math.min(bytesDone, bytesTotal);
        } else if (state == ItemState.COMPLETE) {
            bytesKnown += bytesDone;
            this.bytesDone += bytesDone;
        } else if (!optional) {
            requiredUnknown++;
            this.bytesDone += bytesDone;
        }
    }

    /** Null while any required binary item's size is unknown. */
    Long bytesTotal() {
        return requiredUnknown > 0 ? null : bytesKnown;
    }
}
