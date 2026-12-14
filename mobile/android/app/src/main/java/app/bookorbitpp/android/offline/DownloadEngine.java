package app.bookorbitpp.android.offline;

import android.content.Context;
import android.os.SystemClock;
import android.util.Log;
import app.bookorbitpp.android.offline.FailurePolicy.Verdict;
import app.bookorbitpp.android.offline.OfflineStore.ItemRow;
import app.bookorbitpp.android.offline.OfflineStore.JobRow;
import java.io.File;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.function.Predicate;

/**
 * Runs download jobs: two items at a time across all jobs of the current server, oldest job first.
 * Every state change is written to the store first, so a killed process resumes where it stopped.
 * When the server is away, jobs wait for it (reachability callback or backoff timer) instead of failing.
 */
final class DownloadEngine {

    interface StatusListener {
        void onStatus(JobStatus status);
    }

    interface ActivityListener {
        void onActivityChanged();
    }

    /** Every active job of the current server, summed for the notification. */
    static final class Overview {

        int transferring;
        int waiting;
        long bytesDone;
        Long bytesTotal = 0L;
        int itemsDone;
        int itemsTotal;
        String title;

        int jobs() {
            return transferring + waiting;
        }

        boolean idle() {
            return jobs() == 0;
        }
    }

    static final class Storage {

        final StorageTotals totals;
        final long freeBytes;

        Storage(StorageTotals totals, long freeBytes) {
            this.totals = totals;
            this.freeBytes = freeBytes;
        }
    }

    private record Claim(String instance, String jobId, ItemRow item, Transfer transfer) {}

    private static final String TAG = "BookOrbitOffline";
    private static final int PARALLEL = 2;
    private static final long FIRST_BACKOFF_MS = 5_000;
    private static final long MAX_BACKOFF_MS = 5 * 60_000;
    private static final char SEPARATOR = '\u0000';

    private final Context context;
    private final OfflineStore store;
    private final OfflinePaths paths;
    private final InstanceTracker instances;
    private final OfflineIndex index;
    private final Gateway gateway;
    private final ItemFetcher fetcher;
    private final ExecutorService workers = Executors.newFixedThreadPool(PARALLEL);
    /** Status events, the progress ticker, backoff retries and reachability callbacks, in order. */
    private final ScheduledExecutorService events = Executors.newSingleThreadScheduledExecutor();
    private final ExecutorService cleanup = Executors.newSingleThreadExecutor();
    private final List<StatusListener> statusListeners = new CopyOnWriteArrayList<>();
    private final List<ActivityListener> activityListeners = new CopyOnWriteArrayList<>();
    private final ProgressThrottle throttle = new ProgressThrottle();
    private final Map<String, Long> liveBytes = new ConcurrentHashMap<>();
    private final Set<String> dirty = ConcurrentHashMap.newKeySet();

    // Guarded by this.
    private final Map<String, Transfer> inflight = new HashMap<>();
    private int activeWorkers;
    private boolean serverAway;
    private long backoffMs;
    private ScheduledFuture<?> retry;
    private ScheduledFuture<?> ticker;

    private DownloadEngine(Context context, OfflineStore store, OfflinePaths paths, InstanceTracker instances, OfflineIndex index, Gateway gateway) {
        this.context = context;
        this.store = store;
        this.paths = paths;
        this.instances = instances;
        this.index = index;
        this.gateway = gateway;
        this.fetcher = new ItemFetcher(gateway, File::getUsableSpace);
    }

    static DownloadEngine create(Context context) {
        Context app = context.getApplicationContext();
        Gateway gateway = new ConnectionGateway(app);
        OfflineStore store = new OfflineStore(app);
        OfflinePaths paths = new OfflinePaths(app.getFilesDir());
        InstanceTracker instances = new InstanceTracker(app, gateway);
        OfflineIndex index = new OfflineIndex(store, paths, instances);
        DownloadEngine engine = new DownloadEngine(app, store, paths, instances, index, gateway);
        gateway.watchReachability(() -> engine.events.execute(engine::serverBack));
        engine.events.execute(engine::restore);
        return engine;
    }

    OfflineLookup lookup() {
        return index;
    }

    void addStatusListener(StatusListener listener) {
        statusListeners.add(listener);
    }

    void removeStatusListener(StatusListener listener) {
        statusListeners.remove(listener);
    }

    void addActivityListener(ActivityListener listener) {
        activityListeners.add(listener);
    }

    void removeActivityListener(ActivityListener listener) {
        activityListeners.remove(listener);
    }

    // Client API

    synchronized JobStatus enqueue(JobSpec spec) throws OfflineException {
        String instance = requireInstance();
        long started = SystemClock.elapsedRealtime();
        JobRow existing = store.job(instance, spec.id);
        List<ItemRow> previous = existing == null ? List.of() : store.items(instance, spec.id);
        Map<String, ItemRow> previousByUrl = new HashMap<>();
        List<ItemDiff.Existing> existingItems = new ArrayList<>();
        for (ItemRow row : previous) {
            previousByUrl.put(row.url(), row);
            existingItems.add(new ItemDiff.Existing(row.url(), row.binary(), row.state()));
        }
        ItemDiff diff = ItemDiff.of(existingItems, spec.items);
        Set<String> dropped = new HashSet<>();
        List<String> droppedStored = new ArrayList<>();
        for (ItemDiff.Existing gone : diff.dropped) {
            dropped.add(gone.url);
            if (gone.state == ItemState.COMPLETE) droppedStored.add(gone.url);
        }
        Map<String, ItemDiff.Kept> kept = new HashMap<>();
        for (ItemDiff.Kept keep : diff.kept) kept.put(keep.wanted.url, keep);

        stopTransfers(instance, spec.id, dropped::contains);
        long createdAt = existing == null ? System.currentTimeMillis() : existing.createdAt();
        store.inTransaction(() -> {
            store.saveJob(new JobRow(instance, spec.id, spec.bookId, spec.kind, spec.title, JobState.QUEUED, null, createdAt));
            for (String url : dropped) store.deleteItem(instance, spec.id, url);
            int position = 0;
            for (JobSpec.ItemSpec item : spec.items) {
                ItemDiff.Kept keep = kept.get(item.url);
                store.saveItem(keep == null ? newItem(instance, spec.id, item, position) : keptItem(previousByUrl.get(item.url), keep, item, position));
                position++;
            }
        });
        index.release(instance, spec.id, droppedStored);
        for (ItemDiff.Existing gone : diff.dropped) {
            String name = OfflinePaths.fileName(gone.url);
            paths.file(instance, spec.id, name).delete();
            paths.part(instance, spec.id, name).delete();
        }

        boolean written = true;
        for (JobSpec.ItemSpec item : spec.items) {
            if (item.prefetched != null && !writeJson(instance, spec.id, item.url, OfflinePaths.fileName(item.url), item.prefetched)) {
                written = false;
                break;
            }
        }
        JobState state = written ? JobState.afterEnqueue(store.pendingCount(instance, spec.id) == 0) : JobState.FAILED;
        setState(instance, spec.id, state, written ? null : JobFailure.STORAGE);
        Log.i(
            TAG,
            "[offline.enqueue] [end] jobId=" + spec.id + " items=" + spec.items.size() + " kept=" + diff.kept.size() + " dropped=" +
            diff.dropped.size() + " state=" + state.wire + " durationMs=" + (SystemClock.elapsedRealtime() - started) + " - download queued"
        );
        if (state == JobState.QUEUED) {
            if (serverAway) serverBack();
            else pump();
        }
        return status(store.job(instance, spec.id));
    }

    synchronized void cancel(String id) throws OfflineException {
        JobRow job = store.job(requireInstance(), id);
        if (job == null) throw OfflineException.unknownJob();
        cancelJob(job);
        notifyActivity();
    }

    synchronized void cancelAll() {
        String instance = instances.current();
        if (instance == null) return;
        for (JobRow job : store.jobs(instance)) {
            if (job.state().isActive() || job.state() == JobState.PAUSED) cancelJob(job);
        }
        notifyActivity();
    }

    synchronized JobStatus resume(String id) throws OfflineException {
        String instance = requireInstance();
        JobRow job = store.job(instance, id);
        if (job == null) throw OfflineException.unknownJob();
        if (job.state().canResume()) {
            store.clearServerErrors(instance, id);
            setState(instance, id, JobState.afterEnqueue(store.pendingCount(instance, id) == 0), null);
        }
        if (serverAway) serverBack();
        else pump();
        return status(store.job(instance, id));
    }

    void remove(String id) throws OfflineException {
        File trashed;
        synchronized (this) {
            String instance = requireInstance();
            JobRow job = store.job(instance, id);
            if (job == null) return;
            stopTransfers(instance, id, url -> true);
            List<String> stored = new ArrayList<>();
            for (ItemRow item : store.items(instance, id)) {
                if (item.state() == ItemState.COMPLETE) stored.add(item.url());
            }
            store.deleteJob(instance, id);
            index.release(instance, id, stored);
            String jobKey = jobKey(instance, id);
            dirty.remove(jobKey);
            throttle.forget(jobKey);
            trashed = paths.moveToTrash(paths.jobDir(instance, id));
            Log.i(TAG, "[offline.remove] [end] jobId=" + id + " files=" + stored.size() + " - download removed");
        }
        if (trashed != null) cleanup.execute(() -> OfflinePaths.deleteRecursively(trashed));
        notifyActivity();
    }

    /** Every job of the current server, newest first. */
    List<JobStatus> list() {
        String instance = instances.current();
        if (instance == null) return List.of();
        Map<String, JobTotals> totals = totalsByJob(instance, null);
        List<JobStatus> statuses = new ArrayList<>();
        for (JobRow job : store.jobs(instance)) statuses.add(status(job, totals.get(job.id())));
        return statuses;
    }

    Storage storage() {
        File volume = paths.root.exists() ? paths.root : context.getFilesDir();
        return new Storage(StorageTotals.of(list()), volume.getUsableSpace());
    }

    boolean has(String url) {
        return index.has(url);
    }

    synchronized void putJson(String id, String url, String body) throws OfflineException {
        String instance = requireInstance();
        if (store.job(instance, id) == null) throw OfflineException.unknownJob();
        String canonical = OfflineUrls.canonical(url);
        if (canonical == null || !canonical.startsWith("/api/")) throw new OfflineException("INVALID", "The URL must be an /api/ path");
        ItemRow item = store.item(instance, id, canonical);
        if (item != null && item.binary()) throw new OfflineException("INVALID", "The URL is stored as a file, not JSON");
        Transfer running = inflight.get(itemKey(instance, id, canonical));
        if (running != null) running.stop(true);
        String fileName = item != null ? item.file() : OfflinePaths.fileName(canonical);
        if (item == null) {
            int position = store.nextPosition(instance, id);
            store.saveItem(
                new ItemRow(instance, id, canonical, url.trim(), position, false, true, ItemState.PENDING, 0, null, 0, null, null, fileName, 0)
            );
        }
        if (!writeJson(instance, id, canonical, fileName, body)) {
            if (item == null) store.deleteItem(instance, id, canonical);
            throw OfflineException.storage();
        }
        finishIfDone(instance, id);
        markDirty(instance, id);
    }

    /** Replaces the stored JSON at {@code url} in every job of the current server that holds it; false when none does. */
    synchronized boolean replaceJson(String url, String body) {
        String instance = instances.current();
        String canonical = OfflineUrls.canonical(url);
        if (instance == null || canonical == null) return false;
        boolean written = false;
        for (String jobId : store.jobsWithJson(instance, canonical)) {
            try {
                putJson(jobId, url, body);
                written = true;
            } catch (OfflineException failed) {
                Log.w(TAG, "[offline.replace_json] [fail] jobId=" + jobId + " errorClass=" + failed.getClass().getSimpleName() + " - stored JSON not replaced");
            }
        }
        return written;
    }

    /** Finished jobs of the current server of one kind, newest first. */
    List<JobRow> completeJobs(String kind) {
        String instance = instances.current();
        if (instance == null) return List.of();
        List<JobRow> complete = new ArrayList<>();
        for (JobRow job : store.jobs(instance)) {
            if (job.state() == JobState.COMPLETE && job.kind().equals(kind)) complete.add(job);
        }
        return complete;
    }

    /** Notification summary; reads the store, so call it off the main thread. */
    Overview overview() {
        Overview overview = new Overview();
        String instance = instances.current();
        if (instance == null) return overview;
        for (JobRow job : store.activeJobs(instance)) {
            if (job.state() == JobState.WAITING) overview.waiting++;
            else overview.transferring++;
            JobTotals totals = totalsByJob(instance, job.id()).get(job.id());
            if (totals == null) continue;
            overview.bytesDone += totals.bytesDone;
            Long total = totals.bytesTotal();
            overview.bytesTotal = total == null || overview.bytesTotal == null ? null : overview.bytesTotal + total;
            overview.itemsDone += totals.itemsDone;
            overview.itemsTotal += totals.itemsTotal;
            if (overview.title == null) overview.title = job.title();
        }
        return overview;
    }

    /** Picks up queued work, e.g. after the web client reloaded for another server. */
    void kick() {
        events.execute(() -> {
            synchronized (this) {
                if (!serverAway) pump();
            }
        });
    }

    // Scheduling

    private void restore() {
        cleanup.execute(() -> OfflinePaths.deleteRecursively(paths.trash()));
        try {
            synchronized (this) {
                store.requeueInterrupted();
                pump();
            }
            index.warm();
        } catch (RuntimeException failed) {
            Log.w(TAG, "[offline.restore] [fail] errorClass=" + failed.getClass().getSimpleName() + " - could not resume downloads");
        }
    }

    private synchronized void pump() {
        while (activeWorkers < PARALLEL) {
            Claim claim = claimNext();
            if (claim == null) break;
            activeWorkers++;
            workers.execute(() -> runWorker(claim));
        }
        if (activeWorkers > 0) {
            startTicker();
            ensureService();
        }
        notifyActivity();
    }

    private Claim claimNext() {
        if (serverAway) return null;
        String instance = instances.current();
        if (instance == null) return null;
        for (JobRow job : store.runnableJobs(instance)) {
            // In-flight items are at most PARALLEL, so one more row always reveals a free item if there is one.
            List<ItemRow> pending = store.pendingItems(instance, job.id(), PARALLEL + 1);
            for (ItemRow item : pending) {
                String key = itemKey(instance, job.id(), item.url());
                if (inflight.containsKey(key)) continue;
                Transfer transfer = new Transfer(job.id(), item.url());
                inflight.put(key, transfer);
                if (job.state() != JobState.RUNNING) setState(instance, job.id(), JobState.RUNNING, null);
                return new Claim(instance, job.id(), item, transfer);
            }
            if (pending.isEmpty() && !hasInflight(instance, job.id())) setState(instance, job.id(), JobState.COMPLETE, null);
        }
        return null;
    }

    private void runWorker(Claim first) {
        Claim claim = first;
        while (claim != null) {
            ItemFetcher.Result result;
            try {
                result = fetch(claim);
            } catch (RuntimeException unexpected) {
                Log.w(TAG, failLog("offline.download", claim, unexpected) + " - transfer stopped unexpectedly");
                result = ItemFetcher.Result.of(Verdict.AWAY);
            }
            try {
                claim = finish(claim, result);
            } catch (RuntimeException unexpected) {
                Log.w(TAG, failLog("offline.download", claim, unexpected) + " - could not record the transfer");
                release(claim);
                claim = null;
            }
        }
    }

    private ItemFetcher.Result fetch(Claim claim) {
        String instance = claim.instance();
        String jobId = claim.jobId();
        ItemRow item = claim.item();
        Transfer transfer = claim.transfer();
        // Requests go to whichever server is current; never store another server's answer under this one.
        if (!instance.equals(instances.current())) return ItemFetcher.Result.of(Verdict.STOPPED);
        File dir = paths.jobDir(instance, jobId);
        if (!dir.isDirectory() && !dir.mkdirs()) return ItemFetcher.Result.of(Verdict.STORAGE);
        File part = paths.part(instance, jobId, item.file());
        if (!item.binary()) return fetcher.fetchJson(item.requestUrl(), part, transfer);
        String key = itemKey(instance, jobId, item.url());
        String jobKey = jobKey(instance, jobId);
        return fetcher.fetchBinary(
            item.requestUrl(),
            part,
            item.validator(),
            item.contentType(),
            transfer,
            new ItemFetcher.Listener() {
                @Override
                public void onResponse(long totalSize, String validator, String contentType) {
                    if (transfer.stopped()) return;
                    store.saveResponse(instance, jobId, item.url(), totalSize >= 0 ? totalSize : null, validator, contentType);
                }

                @Override
                public void onBytes(long bytesOnDisk) {
                    liveBytes.put(key, bytesOnDisk);
                    dirty.add(jobKey);
                }
            }
        );
    }

    private synchronized Claim finish(Claim claim, ItemFetcher.Result result) {
        String instance = claim.instance();
        String jobId = claim.jobId();
        ItemRow item = claim.item();
        Transfer transfer = claim.transfer();
        String key = itemKey(instance, jobId, item.url());
        inflight.remove(key);
        liveBytes.remove(key);
        File part = paths.part(instance, jobId, item.file());
        if (transfer.stopped()) {
            if (transfer.deletePartial()) part.delete();
            else store.savePartial(instance, jobId, item.url(), part.length(), item.serverErrors());
        } else if (!instance.equals(instances.current())) {
            store.savePartial(instance, jobId, item.url(), part.length(), item.serverErrors());
        } else {
            apply(claim, result, part);
        }
        markDirty(instance, jobId);
        Claim next = claimNext();
        if (next == null) {
            activeWorkers--;
            notifyActivity();
        } else {
            ensureService();
        }
        return next;
    }

    private synchronized void release(Claim claim) {
        inflight.remove(itemKey(claim.instance(), claim.jobId(), claim.item().url()));
        activeWorkers--;
        notifyActivity();
    }

    private void apply(Claim claim, ItemFetcher.Result result, File part) {
        String instance = claim.instance();
        String jobId = claim.jobId();
        ItemRow item = claim.item();
        int serverErrors = result.verdict == Verdict.SERVER_ERROR ? item.serverErrors() + 1 : item.serverErrors();
        FailurePolicy.Step step = FailurePolicy.resolve(result.verdict, item.optional(), serverErrors);
        switch (step.effect) {
            case COMPLETE -> {
                File target = paths.file(instance, jobId, item.file());
                if (!replace(part, target)) {
                    failJob(instance, jobId, JobFailure.STORAGE);
                    return;
                }
                long now = System.currentTimeMillis();
                store.completeItem(instance, jobId, item.url(), result.size, result.contentType, result.validator, now);
                index.put(instance, jobId, item.url(), new StoredResource(target, result.contentType, result.size, item.binary(), now));
                backoffMs = 0;
                if (serverAway) serverBack();
                finishIfDone(instance, jobId);
            }
            case SKIP -> {
                part.delete();
                store.skipItem(instance, jobId, item.url());
                finishIfDone(instance, jobId);
            }
            case WAIT -> {
                store.savePartial(instance, jobId, item.url(), part.length(), serverErrors);
                serverAway(instance, result);
            }
            case FAIL -> {
                store.savePartial(instance, jobId, item.url(), part.length(), serverErrors);
                Log.w(
                    TAG,
                    "[offline.download] [fail] jobId=" + jobId + " status=" + result.status + " failure=" + step.failure.wire +
                    " optional=" + item.optional() + " - download failed"
                );
                failJob(instance, jobId, step.failure);
            }
            default -> store.savePartial(instance, jobId, item.url(), part.length(), item.serverErrors());
        }
    }

    private void serverAway(String instance, ItemFetcher.Result result) {
        if (!serverAway) {
            serverAway = true;
            backoffMs = backoffMs == 0 ? FIRST_BACKOFF_MS : Math.min(backoffMs * 2, MAX_BACKOFF_MS);
            Log.i(TAG, "[offline.wait] [start] status=" + result.status + " retryMs=" + backoffMs + " - waiting for the server");
        }
        for (JobRow job : store.runnableJobs(instance)) setState(instance, job.id(), job.state().whenServerAway(), null);
        if (retry == null) retry = events.schedule(this::serverBack, backoffMs, TimeUnit.MILLISECONDS);
        gateway.probeSoon();
        notifyActivity();
    }

    private synchronized void serverBack() {
        if (retry != null) {
            retry.cancel(false);
            retry = null;
        }
        if (serverAway) {
            serverAway = false;
            String instance = instances.current();
            if (instance != null) {
                for (JobRow job : store.activeJobs(instance)) {
                    if (job.state() == JobState.WAITING) setState(instance, job.id(), job.state().whenServerBack(), null);
                }
            }
        }
        pump();
    }

    private void cancelJob(JobRow job) {
        if (!job.state().canCancel()) return;
        stopTransfers(job.instance(), job.id(), url -> true);
        OfflinePaths.deleteUnfinished(paths.jobDir(job.instance(), job.id()));
        store.forgetPartials(job.instance(), job.id());
        setState(job.instance(), job.id(), JobState.CANCELLED, null);
    }

    private void failJob(String instance, String jobId, JobFailure failure) {
        stopTransfers(instance, jobId, url -> false);
        setState(instance, jobId, JobState.FAILED, failure);
    }

    private void finishIfDone(String instance, String jobId) {
        JobRow job = store.job(instance, jobId);
        if (job == null || !job.state().isActive()) return;
        if (store.pendingCount(instance, jobId) == 0 && !hasInflight(instance, jobId)) setState(instance, jobId, JobState.COMPLETE, null);
    }

    /** Stopped transfers stay in flight until their worker winds down, so nobody else opens the same partial file meanwhile. */
    private void stopTransfers(String instance, String jobId, Predicate<String> deletePartial) {
        String prefix = jobKey(instance, jobId) + SEPARATOR;
        for (Map.Entry<String, Transfer> entry : inflight.entrySet()) {
            if (entry.getKey().startsWith(prefix)) entry.getValue().stop(deletePartial.test(entry.getValue().url));
        }
    }

    private boolean hasInflight(String instance, String jobId) {
        String prefix = jobKey(instance, jobId) + SEPARATOR;
        for (String key : inflight.keySet()) {
            if (key.startsWith(prefix)) return true;
        }
        return false;
    }

    private boolean writeJson(String instance, String jobId, String url, String fileName, String body) {
        File dir = paths.jobDir(instance, jobId);
        if (!dir.isDirectory() && !dir.mkdirs()) return false;
        File temp = paths.temp(instance, jobId, fileName);
        ItemFetcher.Result result = ItemFetcher.writeJson(body, temp);
        File target = paths.file(instance, jobId, fileName);
        if (result.verdict != Verdict.STORED || !replace(temp, target)) {
            temp.delete();
            return false;
        }
        long now = System.currentTimeMillis();
        store.completeItem(instance, jobId, url, result.size, ItemFetcher.JSON, null, now);
        index.put(instance, jobId, url, new StoredResource(target, ItemFetcher.JSON, result.size, false, now));
        return true;
    }

    private void ensureService() {
        if (!DownloadService.isRunning()) DownloadService.start(context);
    }

    private String requireInstance() throws OfflineException {
        String instance = instances.current();
        if (instance == null) throw OfflineException.noServer();
        return instance;
    }

    // Status events

    private void setState(String instance, String jobId, JobState state, JobFailure failure) {
        store.setJobState(instance, jobId, state, failure);
        String jobKey = jobKey(instance, jobId);
        events.execute(() -> {
            dirty.remove(jobKey);
            throttle.stateChanged(jobKey, SystemClock.elapsedRealtime());
            emit(instance, jobId);
        });
    }

    private void markDirty(String instance, String jobId) {
        dirty.add(jobKey(instance, jobId));
        startTicker();
    }

    private synchronized void startTicker() {
        if (ticker == null) {
            ticker = events.scheduleWithFixedDelay(this::tick, ProgressThrottle.INTERVAL_MS, ProgressThrottle.INTERVAL_MS, TimeUnit.MILLISECONDS);
        }
    }

    private void tick() {
        long now = SystemClock.elapsedRealtime();
        for (String jobKey : new ArrayList<>(dirty)) {
            if (!throttle.tryProgress(jobKey, now)) continue;
            dirty.remove(jobKey);
            int split = jobKey.indexOf(SEPARATOR);
            emit(jobKey.substring(0, split), jobKey.substring(split + 1));
        }
        synchronized (this) {
            if (activeWorkers == 0 && dirty.isEmpty() && ticker != null) {
                ticker.cancel(false);
                ticker = null;
            }
        }
    }

    /** Runs on the events thread; never throws, or the scheduled ticker would stop for good. */
    private void emit(String instance, String jobId) {
        try {
            JobRow job = store.job(instance, jobId);
            if (job != null) {
                JobStatus status = status(job);
                for (StatusListener listener : statusListeners) listener.onStatus(status);
            }
            for (ActivityListener listener : activityListeners) listener.onActivityChanged();
        } catch (RuntimeException failed) {
            Log.w(TAG, "[offline.progress] [fail] jobId=" + jobId + " errorClass=" + failed.getClass().getSimpleName() + " - progress event dropped");
        }
    }

    private void notifyActivity() {
        events.execute(() -> {
            for (ActivityListener listener : activityListeners) listener.onActivityChanged();
        });
    }

    private JobStatus status(JobRow job) {
        return status(job, totalsByJob(job.instance(), job.id()).get(job.id()));
    }

    private static JobStatus status(JobRow job, JobTotals totals) {
        return new JobStatus(
            job.id(),
            job.bookId(),
            job.kind(),
            job.title(),
            job.state(),
            job.failure(),
            totals == null ? new JobTotals() : totals,
            job.instance()
        );
    }

    private Map<String, JobTotals> totalsByJob(String instance, String jobId) {
        Map<String, JobTotals> totals = new HashMap<>();
        store.scanTotals(instance, jobId, (job, url, binary, state, optional, bytesDone, bytesTotal) -> {
            Long live = state == ItemState.PENDING ? liveBytes.get(itemKey(instance, job, url)) : null;
            totals.computeIfAbsent(job, ignored -> new JobTotals()).add(binary, state, optional, live != null ? live : bytesDone, bytesTotal);
        });
        return totals;
    }

    // Helpers

    private static ItemRow newItem(String instance, String jobId, JobSpec.ItemSpec item, int position) {
        return new ItemRow(
            instance,
            jobId,
            item.url,
            item.requestUrl,
            position,
            item.binary,
            item.optional,
            ItemState.PENDING,
            0,
            item.expectedBytes,
            0,
            null,
            null,
            OfflinePaths.fileName(item.url),
            0
        );
    }

    private static ItemRow keptItem(ItemRow previous, ItemDiff.Kept keep, JobSpec.ItemSpec item, int position) {
        int state = keep.resetToPending ? ItemState.PENDING : previous.state();
        Long total = previous.bytesTotal();
        if (state == ItemState.PENDING && total == null) total = item.expectedBytes;
        return new ItemRow(
            previous.instance(),
            previous.jobId(),
            item.url,
            item.requestUrl,
            position,
            item.binary,
            item.optional,
            state,
            0,
            total,
            keep.resetToPending ? 0 : previous.bytesDone(),
            previous.contentType(),
            previous.validator(),
            previous.file(),
            previous.storedAt()
        );
    }

    private static boolean replace(File from, File to) {
        if (from.renameTo(to)) return true;
        to.delete();
        return from.renameTo(to);
    }

    private static String jobKey(String instance, String jobId) {
        return instance + SEPARATOR + jobId;
    }

    private static String itemKey(String instance, String jobId, String url) {
        return jobKey(instance, jobId) + SEPARATOR + url;
    }

    private static String failLog(String event, Claim claim, RuntimeException failure) {
        return "[" + event + "] [fail] jobId=" + claim.jobId() + " errorClass=" + failure.getClass().getSimpleName();
    }
}
