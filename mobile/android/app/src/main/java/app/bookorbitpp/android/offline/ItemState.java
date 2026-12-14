package app.bookorbitpp.android.offline;

/** Stored item states (database values). */
final class ItemState {

    static final int PENDING = 0;
    static final int COMPLETE = 1;
    /** An optional item the server did not have: counts as done, nothing on disk. */
    static final int SKIPPED = 2;

    private ItemState() {}
}
