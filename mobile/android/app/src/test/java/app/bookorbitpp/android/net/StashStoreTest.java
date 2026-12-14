package app.bookorbitpp.android.net;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class StashStoreTest {

    @Rule
    public TemporaryFolder folder = new TemporaryFolder();

    private final AtomicLong now = new AtomicLong(1_000_000);
    private File directory;
    private StashStore store;

    @Before
    public void setUp() throws IOException {
        directory = folder.newFolder("http-stash");
        store = new StashStore(directory, now::get);
    }

    @Test
    public void handsOverASmallBodyOnce() throws IOException {
        String id = store.put("{\"a\":1}".getBytes(StandardCharsets.UTF_8));

        StashStore.Stash stash = store.take(id);

        assertNotNull(stash);
        assertEquals(7, stash.length());
        assertArrayEquals("{\"a\":1}".getBytes(StandardCharsets.UTF_8), read(stash));
        // A 307 or 308 redirect sends the body again.
        assertArrayEquals("{\"a\":1}".getBytes(StandardCharsets.UTF_8), read(stash));
        assertNull(store.take(id));
    }

    @Test
    public void buildsALargeBodyInAFileAndDeletesItAfterUse() throws IOException {
        String id = store.begin();
        store.append(id, new byte[] { 1, 2, 3 });
        store.append(id, new byte[] { 4, 5 });
        assertNull("not finished yet", store.take(id));
        assertEquals(5, store.end(id));

        StashStore.Stash stash = store.take(id);
        assertNotNull(stash);
        assertEquals(5, stash.length());
        assertArrayEquals(new byte[] { 1, 2, 3, 4, 5 }, read(stash));
        assertEquals(1, fileCount());
        stash.close();
        assertEquals(0, fileCount());
    }

    @Test
    public void forgetsUnusedBodiesAfterFiveMinutes() throws IOException {
        String small = store.put(new byte[] { 1 });
        String large = store.begin();
        store.append(large, new byte[] { 1 });
        store.end(large);

        now.addAndGet(StashStore.UNUSED_TTL_MS - 1);
        store.sweep();
        assertEquals(2, store.size());

        now.addAndGet(1);
        assertNull(store.take(small));
        assertNull(store.take(large));
        assertEquals(0, store.size());
        assertEquals(0, fileCount());
    }

    @Test
    public void keepsABodyBeingWrittenWhileAppendsArrive() throws IOException {
        String id = store.begin();
        now.addAndGet(StashStore.OPEN_TTL_MS - 1);
        store.append(id, new byte[] { 9 });
        now.addAndGet(StashStore.OPEN_TTL_MS - 1);
        store.sweep();
        assertEquals(1, store.size());

        now.addAndGet(1);
        store.sweep();
        assertEquals(0, store.size());
        assertThrows(IOException.class, () -> store.append(id, new byte[] { 1 }));
    }

    @Test
    public void dropsOnRequestAndRefusesUnknownIds() throws IOException {
        String id = store.begin();
        store.drop(id);
        assertEquals(0, fileCount());
        assertThrows(IOException.class, () -> store.append(id, new byte[] { 1 }));
        assertThrows(IOException.class, () -> store.end("missing"));
        store.drop("missing");
    }

    @Test
    public void finishedBodiesTakeNoMoreAppends() throws IOException {
        String id = store.begin();
        store.end(id);
        assertThrows(IOException.class, () -> store.append(id, new byte[] { 1 }));
    }

    @Test
    public void clearRemovesFilesLeftByAnEarlierProcess() throws IOException {
        File leftover = new File(directory, "old.body");
        assertTrue(leftover.createNewFile());
        File unrelated = new File(directory, "keep.txt");
        assertTrue(unrelated.createNewFile());

        store.clear();

        assertFalse(leftover.exists());
        assertTrue(unrelated.exists());
    }

    private int fileCount() {
        File[] files = directory.listFiles((dir, name) -> name.endsWith(".body"));
        return files == null ? 0 : files.length;
    }

    private static byte[] read(StashStore.Stash stash) throws IOException {
        try (InputStream input = stash.open()) {
            return input.readAllBytes();
        }
    }
}
