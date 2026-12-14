package app.bookorbitpp.android.offline;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import java.util.List;
import org.junit.Test;

public class TotalsTest {

    @Test
    public void sumsBinaryProgressAndCountsItems() {
        JobTotals totals = new JobTotals();
        totals.add(false, ItemState.COMPLETE, false, 300, 300L);
        totals.add(true, ItemState.COMPLETE, false, 1000, 1000L);
        totals.add(true, ItemState.PENDING, false, 250, 2000L);
        totals.add(true, ItemState.SKIPPED, true, 0, null);
        assertEquals(4, totals.itemsTotal);
        assertEquals(3, totals.itemsDone);
        assertEquals(1250, totals.bytesDone);
        assertEquals(Long.valueOf(3000), totals.bytesTotal());
        assertEquals(300 + 1000 + 250, totals.storedBytes);
    }

    @Test
    public void totalIsUnknownWhileARequiredSizeIsUnknown() {
        JobTotals totals = new JobTotals();
        totals.add(true, ItemState.COMPLETE, false, 500, 500L);
        totals.add(true, ItemState.PENDING, false, 100, null);
        assertNull(totals.bytesTotal());
        assertEquals(600, totals.bytesDone);
    }

    @Test
    public void optionalItemsOfUnknownSizeDoNotBlockTheTotal() {
        JobTotals totals = new JobTotals();
        totals.add(true, ItemState.PENDING, false, 0, 1000L);
        totals.add(true, ItemState.PENDING, true, 40, null);
        assertEquals(Long.valueOf(1000), totals.bytesTotal());
        assertEquals(0, totals.bytesDone);
        assertEquals(40, totals.storedBytes);
    }

    @Test
    public void completeItemsCountTheirSizeEvenWithoutAKnownTotal() {
        JobTotals totals = new JobTotals();
        totals.add(true, ItemState.COMPLETE, true, 70, null);
        assertEquals(Long.valueOf(70), totals.bytesTotal());
        assertEquals(70, totals.bytesDone);
    }

    @Test
    public void partialJsonIsNotCountedAsStored() {
        JobTotals totals = new JobTotals();
        totals.add(false, ItemState.PENDING, false, 12, null);
        assertEquals(0, totals.storedBytes);
        assertEquals(Long.valueOf(0), totals.bytesTotal());
    }

    @Test
    public void storageTotalsSplitByKind() {
        StorageTotals storage = StorageTotals.of(
            List.of(job("1:1", "ebook", 100), job("2:2", "audiobook", 5000), job("3:3", "audiobook", 1000), job("4:4", "comic", 0))
        );
        assertEquals(6100, storage.usedBytes);
        assertEquals(Long.valueOf(100), storage.byKind.get("ebook"));
        assertEquals(Long.valueOf(6000), storage.byKind.get("audiobook"));
        assertEquals(Long.valueOf(0), storage.byKind.get("comic"));
        assertEquals(Long.valueOf(0), storage.byKind.get("pdf"));
        assertEquals(4, storage.byKind.size());
    }

    @Test
    public void statusHidesTheFailureUnlessFailed() {
        JobTotals totals = new JobTotals();
        assertNull(new JobStatus("1:1", 1, "pdf", "x", JobState.CANCELLED, JobFailure.NETWORK, totals, "i").failure);
        assertEquals(JobFailure.AUTH, new JobStatus("1:1", 1, "pdf", "x", JobState.FAILED, JobFailure.AUTH, totals, "i").failure);
    }

    private static JobStatus job(String id, String kind, long stored) {
        JobTotals totals = new JobTotals();
        totals.add(true, ItemState.COMPLETE, false, stored, stored);
        return new JobStatus(id, 1, kind, "t", JobState.COMPLETE, null, totals, "instance");
    }
}
