package app.bookorbitpp.android.offline;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.List;
import java.util.stream.Collectors;
import org.junit.Test;

public class ItemDiffTest {

    private static JobSpec.ItemSpec binary(String url) {
        return new JobSpec.ItemSpec(url, true, false, null, null);
    }

    private static JobSpec.ItemSpec json(String url, String prefetched) {
        return new JobSpec.ItemSpec(url, false, false, null, prefetched);
    }

    private static List<String> urls(List<ItemDiff.Existing> items) {
        return items.stream().map(item -> item.url).collect(Collectors.toList());
    }

    @Test
    public void keepsStoredItemsWhoseUrlIsUnchanged() {
        ItemDiff diff = ItemDiff.of(
            List.of(
                new ItemDiff.Existing("/api/v1/books/files/3/serve", true, ItemState.COMPLETE),
                new ItemDiff.Existing("/api/v1/books/1", false, ItemState.COMPLETE)
            ),
            List.of(binary("/api/v1/books/files/3/serve"), json("/api/v1/books/1", "{}"))
        );
        assertEquals(2, diff.kept.size());
        assertTrue(diff.added.isEmpty());
        assertTrue(diff.dropped.isEmpty());
        assertFalse(diff.kept.get(0).resetToPending);
    }

    @Test
    public void dropsItemsNoLongerPlannedAndAddsNewOnes() {
        ItemDiff diff = ItemDiff.of(
            List.of(
                new ItemDiff.Existing("/api/v1/books/12/cover?size=display&t=old", true, ItemState.COMPLETE),
                new ItemDiff.Existing("/api/v1/audiobooks/1/assets/a/content", true, ItemState.PENDING)
            ),
            List.of(binary("/api/v1/books/12/cover?t=new&size=display"), binary("/api/v1/audiobooks/1/assets/a/content"))
        );
        assertEquals(List.of("/api/v1/books/12/cover?size=display&t=old"), urls(diff.dropped));
        assertEquals(1, diff.added.size());
        assertEquals("/api/v1/books/12/cover?size=display&t=new", diff.added.get(0).url);
        assertEquals("/api/v1/audiobooks/1/assets/a/content", diff.kept.get(0).existing.url);
    }

    @Test
    public void matchesOnTheCanonicalUrl() {
        ItemDiff diff = ItemDiff.of(
            List.of(new ItemDiff.Existing(OfflineUrls.canonical("/api/x?b=2&a=1"), true, ItemState.COMPLETE)),
            List.of(binary("/api/x?a=1&b=2"))
        );
        assertEquals(1, diff.kept.size());
        assertTrue(diff.dropped.isEmpty());
    }

    @Test
    public void replacesAnItemWhoseTypeChanged() {
        ItemDiff diff = ItemDiff.of(List.of(new ItemDiff.Existing("/api/x", false, ItemState.COMPLETE)), List.of(binary("/api/x")));
        assertEquals(List.of("/api/x"), urls(diff.dropped));
        assertEquals(1, diff.added.size());
        assertTrue(diff.kept.isEmpty());
    }

    @Test
    public void retriesSkippedItems() {
        ItemDiff diff = ItemDiff.of(List.of(new ItemDiff.Existing("/api/x", true, ItemState.SKIPPED)), List.of(binary("/api/x")));
        assertTrue(diff.kept.get(0).resetToPending);
    }

    @Test
    public void jobSpecDeduplicatesItemsByCanonicalUrl() {
        JobSpec spec = new JobSpec("1:2", 1, "ebook", "Dune", List.of(binary("/api/x?b=1&a=2"), binary("/api/x?a=2&b=1"), json("/api/y", null)));
        assertEquals(2, spec.items.size());
        assertEquals("/api/x?b=1&a=2", spec.items.get(0).requestUrl);
    }

    @Test(expected = IllegalArgumentException.class)
    public void rejectsNonApiUrls() {
        binary("https://evil.example/file");
    }

    @Test(expected = IllegalArgumentException.class)
    public void rejectsUnknownKinds() {
        new JobSpec("1:2", 1, "video", "x", List.of(binary("/api/x")));
    }
}
