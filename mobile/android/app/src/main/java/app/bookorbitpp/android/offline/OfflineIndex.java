package app.bookorbitpp.android.offline;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * In-memory index of complete items of the current server, answering the API proxy from WebView
 * network threads without touching the database. Rebuilt from the store when the server changes.
 */
final class OfflineIndex implements OfflineLookup {

    private record Entry(String jobId, StoredResource resource) {}

    private static final class Snapshot {

        final String instance;
        final Map<String, Entry> exact = new ConcurrentHashMap<>();
        /** Cover URLs without their `t` parameter, so a newer cover-busting URL still finds the stored cover. */
        final Map<String, Entry> covers = new ConcurrentHashMap<>();

        Snapshot(String instance) {
            this.instance = instance;
        }

        void add(String url, Entry entry) {
            exact.put(url, entry);
            String cover = OfflineUrls.coverKey(url);
            if (cover != null) covers.put(cover, entry);
        }
    }

    private final OfflineStore store;
    private final OfflinePaths paths;
    private final InstanceTracker instances;
    private final Object lock = new Object();
    private volatile Snapshot snapshot;

    OfflineIndex(OfflineStore store, OfflinePaths paths, InstanceTracker instances) {
        this.store = store;
        this.paths = paths;
        this.instances = instances;
    }

    @Override
    public StoredResource find(String pathAndQuery) {
        String canonical = OfflineUrls.canonical(pathAndQuery);
        if (canonical == null) return null;
        Snapshot current = current();
        if (current == null) return null;
        Entry entry = current.exact.get(canonical);
        if (entry == null) {
            String cover = OfflineUrls.coverKey(canonical);
            if (cover != null) entry = current.covers.get(cover);
        }
        return entry == null ? null : entry.resource();
    }

    /** True only for this exact URL (no cover fallback). */
    boolean has(String url) {
        String canonical = OfflineUrls.canonical(url);
        Snapshot current = current();
        return canonical != null && current != null && current.exact.containsKey(canonical);
    }

    void warm() {
        current();
    }

    void put(String instance, String jobId, String url, StoredResource resource) {
        synchronized (lock) {
            Snapshot current = snapshot;
            if (current != null && current.instance.equals(instance)) current.add(url, new Entry(jobId, resource));
        }
    }

    /** The job no longer serves these URLs: another job's copy takes over, or they are gone. */
    void release(String instance, String jobId, Collection<String> urls) {
        synchronized (lock) {
            Snapshot current = snapshot;
            if (current == null || !current.instance.equals(instance)) return;
            for (String url : urls) {
                Entry entry = current.exact.get(url);
                if (entry == null || !entry.jobId().equals(jobId)) continue;
                OfflineStore.ItemRow copy = store.completeCopy(instance, url, jobId);
                if (copy == null) current.exact.remove(url);
                else current.exact.put(url, new Entry(copy.jobId(), resource(instance, copy.jobId(), copy.file(), copy.contentType(), copy.bytesDone(), copy.binary(), copy.storedAt())));
            }
            List<String> staleCovers = new ArrayList<>();
            for (Map.Entry<String, Entry> cover : current.covers.entrySet()) {
                if (cover.getValue().jobId().equals(jobId)) staleCovers.add(cover.getKey());
            }
            for (String key : staleCovers) {
                current.covers.remove(key);
                for (Map.Entry<String, Entry> candidate : current.exact.entrySet()) {
                    if (key.equals(OfflineUrls.coverKey(candidate.getKey()))) current.covers.put(key, candidate.getValue());
                }
            }
        }
    }

    private Snapshot current() {
        String instance = instances.current();
        if (instance == null) return null;
        Snapshot current = snapshot;
        if (current != null && current.instance.equals(instance)) return current;
        synchronized (lock) {
            current = snapshot;
            if (current == null || !current.instance.equals(instance)) {
                current = load(instance);
                snapshot = current;
            }
            return current;
        }
    }

    private Snapshot load(String instance) {
        Snapshot loaded = new Snapshot(instance);
        store.scanComplete(instance, (jobId, url, file, contentType, size, binary, storedAt) ->
            loaded.add(url, new Entry(jobId, resource(instance, jobId, file, contentType, size, binary, storedAt)))
        );
        return loaded;
    }

    private StoredResource resource(String instance, String jobId, String file, String contentType, long size, boolean binary, long storedAt) {
        String type = contentType != null ? contentType : binary ? ItemFetcher.OCTET_STREAM : ItemFetcher.JSON;
        return new StoredResource(paths.file(instance, jobId, file), type, size, binary, storedAt);
    }
}
