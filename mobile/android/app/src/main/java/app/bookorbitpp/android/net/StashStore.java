package app.bookorbitpp.android.net;

import androidx.annotation.Nullable;
import java.io.ByteArrayInputStream;
import java.io.Closeable;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.LongSupplier;

/**
 * Request bodies the page handed over before sending a request without one: the WebView hides
 * request bodies from {@code shouldInterceptRequest}. Small ones stay in memory, large ones are
 * appended to a file in the cache directory. A body is removed when the proxy takes it, when it is
 * dropped, or when nobody takes it in time.
 */
public final class StashStore {

    /** A finished body nobody took is gone after this. */
    public static final long UNUSED_TTL_MS = 5 * 60_000L;
    /** A body still being appended to is gone after this long without an append. */
    public static final long OPEN_TTL_MS = 30 * 60_000L;

    private static final long SWEEP_INTERVAL_MS = 60_000L;
    private static final String SUFFIX = ".body";

    private static StashStore shared;

    /** A taken body. Closing it deletes its file. */
    public static final class Stash implements RequestBody, Closeable {

        @Nullable
        private final byte[] bytes;

        @Nullable
        private final File file;

        private final long length;

        private Stash(@Nullable byte[] bytes, @Nullable File file, long length) {
            this.bytes = bytes;
            this.file = file;
            this.length = length;
        }

        @Override
        public long length() {
            return length;
        }

        @Override
        public InputStream open() throws IOException {
            if (bytes != null) return new ByteArrayInputStream(bytes);
            if (file == null) return new ByteArrayInputStream(new byte[0]);
            return new FileInputStream(file);
        }

        @Override
        public void close() {
            //noinspection ResultOfMethodCallIgnored
            if (file != null) file.delete();
        }
    }

    private static final class Entry {

        @Nullable
        byte[] bytes;

        @Nullable
        File file;

        long length;
        boolean ended;
        long expiresAt;
    }

    private final File directory;
    private final LongSupplier clock;
    private final Map<String, Entry> entries = new HashMap<>();

    public StashStore(File directory, LongSupplier clock) {
        this.directory = directory;
        this.clock = clock;
    }

    /** The process-wide store under {@code cacheDir}; files left by an earlier process are removed. */
    public static synchronized StashStore shared(File cacheDir) {
        if (shared == null) {
            shared = new StashStore(new File(cacheDir, "http-stash"), System::currentTimeMillis);
            shared.clear();
            ScheduledExecutorService sweeper = Executors.newSingleThreadScheduledExecutor((task) -> {
                Thread thread = new Thread(task, "bookorbitpp-stash-sweep");
                thread.setDaemon(true);
                return thread;
            });
            StashStore store = shared;
            sweeper.scheduleWithFixedDelay(store::sweep, SWEEP_INTERVAL_MS, SWEEP_INTERVAL_MS, TimeUnit.MILLISECONDS);
        }
        return shared;
    }

    /** A finished body kept in memory. */
    public synchronized String put(byte[] data) {
        sweep();
        Entry entry = new Entry();
        entry.bytes = data;
        entry.length = data.length;
        entry.ended = true;
        entry.expiresAt = clock.getAsLong() + UNUSED_TTL_MS;
        String id = newId();
        entries.put(id, entry);
        return id;
    }

    /** An empty body to append to; it cannot be taken before {@link #end}. */
    public synchronized String begin() throws IOException {
        sweep();
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("No stash directory");
        String id = newId();
        File file = new File(directory, id + SUFFIX);
        if (!file.createNewFile()) throw new IOException("Stash file exists");
        Entry entry = new Entry();
        entry.file = file;
        entry.expiresAt = clock.getAsLong() + OPEN_TTL_MS;
        entries.put(id, entry);
        return id;
    }

    public synchronized void append(String id, byte[] data) throws IOException {
        Entry entry = entries.get(id);
        if (entry == null || entry.ended || entry.file == null) throw new IOException("Unknown or finished stash");
        try (FileOutputStream output = new FileOutputStream(entry.file, true)) {
            output.write(data);
        }
        entry.length += data.length;
        entry.expiresAt = clock.getAsLong() + OPEN_TTL_MS;
    }

    /** Finishes a body; returns its size. */
    public synchronized long end(String id) throws IOException {
        Entry entry = entries.get(id);
        if (entry == null) throw new IOException("Unknown stash");
        entry.ended = true;
        entry.expiresAt = clock.getAsLong() + UNUSED_TTL_MS;
        return entry.length;
    }

    public synchronized void drop(String id) {
        Entry entry = entries.remove(id);
        if (entry != null) delete(entry);
    }

    /** Removes a finished body and hands it over; null when it does not exist, has expired or is not finished. */
    @Nullable
    public synchronized Stash take(String id) {
        sweep();
        Entry entry = entries.get(id);
        if (entry == null || !entry.ended) return null;
        entries.remove(id);
        return new Stash(entry.bytes, entry.file, entry.length);
    }

    public synchronized void sweep() {
        long now = clock.getAsLong();
        Iterator<Entry> iterator = entries.values().iterator();
        while (iterator.hasNext()) {
            Entry entry = iterator.next();
            if (entry.expiresAt > now) continue;
            iterator.remove();
            delete(entry);
        }
    }

    public synchronized void clear() {
        for (Entry entry : entries.values()) delete(entry);
        entries.clear();
        File[] leftovers = directory.listFiles();
        if (leftovers == null) return;
        for (File leftover : leftovers) {
            //noinspection ResultOfMethodCallIgnored
            if (leftover.getName().endsWith(SUFFIX)) leftover.delete();
        }
    }

    public synchronized int size() {
        return entries.size();
    }

    private static void delete(Entry entry) {
        //noinspection ResultOfMethodCallIgnored
        if (entry.file != null) entry.file.delete();
    }

    private static String newId() {
        return UUID.randomUUID().toString();
    }
}
