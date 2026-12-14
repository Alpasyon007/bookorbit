package app.bookorbitpp.android.audio;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import androidx.annotation.Nullable;
import app.bookorbitpp.android.net.ServerConnection;
import app.bookorbitpp.android.offline.OfflineLookup;
import app.bookorbitpp.android.offline.OfflineModule;
import app.bookorbitpp.android.offline.StoredResource;
import java.io.ByteArrayOutputStream;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Sends the engine's places to the server (see "Progress sync (native)" in the architecture notes).
 * One process-wide instance; all its state lives on its own thread. The newest unsent place per
 * book is persisted, so it survives the process and goes out when the server is reachable again.
 * Writes use {@code commit()}: they run on this class's own thread, and a place must be on disk
 * before the request that might outlive the process goes out.
 */
@SuppressLint("ApplySharedPref")
final class ProgressSync implements ServerConnection.ReachabilityListener {

    private static final String TAG = "BookOrbitAudio";
    private static final String PREFS = "bookorbitpp_audio_sync";
    private static final String PENDING = "pending.";
    private static final int MAX_BODY_BYTES = 64 * 1024;

    private static ProgressSync instance;

    private final Context context;
    private final ServerConnection connection;
    private final ApiReader reader;
    private final SharedPreferences prefs;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService executor = Executors.newSingleThreadExecutor((task) -> {
        Thread thread = new Thread(task, "bookorbitpp-audio-sync");
        thread.setDaemon(true);
        return thread;
    });
    // Executor thread only.
    private final Map<Long, Long> knownRevisions = new HashMap<>();
    private final Map<Long, String> staleManifests = new HashMap<>();

    private record Answer(int status, String body) {}

    private ProgressSync(Context context) {
        this.context = context.getApplicationContext();
        this.connection = ServerConnection.get(this.context);
        this.reader = new ApiReader(connection);
        this.prefs = this.context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        connection.addReachabilityListener(this);
    }

    static synchronized ProgressSync get(Context context) {
        if (instance == null) instance = new ProgressSync(context);
        return instance;
    }

    /** A book was loaded: its manifest revision and the revision the view knows. */
    void begin(long bookId, String manifestRevision, @Nullable Long baseRevision) {
        executor.execute(() -> {
            String stale = staleManifests.get(bookId);
            if (stale != null && !stale.equals(manifestRevision)) staleManifests.remove(bookId);
            if (baseRevision != null) knownRevisions.put(bookId, SyncPolicy.baseRevision(baseRevision, knownRevisions.get(bookId)));
        });
    }

    /** Records the place as the book's newest and sends it. {@code percentage} feeds the offline snapshot, null when unknown. */
    void record(long bookId, String manifestRevision, String assetId, long positionMs, @Nullable Double percentage) {
        String capturedAt = SyncPolicy.isoNow(System.currentTimeMillis());
        executor.execute(() -> {
            if (manifestRevision.equals(staleManifests.get(bookId))) return;
            String instanceId = connection.instanceId();
            long base = knownRevisions.getOrDefault(bookId, 0L);
            PendingWrite write = new PendingWrite(
                bookId,
                instanceId == null ? "" : instanceId,
                assetId,
                Math.max(0, positionMs),
                capturedAt,
                UUID.randomUUID().toString(),
                base,
                manifestRevision
            );
            prefs.edit().putString(PENDING + bookId, write.encode()).commit();
            storeSnapshot(write, percentage);
            send(write);
        });
    }

    /** Sends whatever is waiting, for example when the app starts. */
    void flushSoon() {
        executor.execute(this::flushAll);
    }

    @Override
    public void onReachabilityChanged(boolean reachable) {
        if (reachable) flushSoon();
    }

    private void flushAll() {
        for (Map.Entry<String, ?> entry : prefs.getAll().entrySet()) {
            if (!entry.getKey().startsWith(PENDING)) continue;
            PendingWrite write = PendingWrite.decode(entry.getValue() instanceof String value ? value : null);
            if (write == null) prefs.edit().remove(entry.getKey()).commit();
            else send(write);
        }
    }

    private void send(PendingWrite recorded) {
        String instanceId = connection.instanceId();
        // A place belongs to the server it was heard against; another server's book ids mean other books.
        // One recorded before the server ever answered has no instance and is taken as the current server's.
        if (instanceId == null || (!recorded.instanceId().isEmpty() && !instanceId.equals(recorded.instanceId()))) return;
        if (!connection.isReachable()) {
            connection.probeSoon();
            return;
        }
        PendingWrite write = recorded.withBaseRevision(SyncPolicy.baseRevision(recorded.baseRevision(), knownRevisions.get(recorded.bookId())));
        long started = SystemClock.elapsedRealtime();
        Answer answer;
        try {
            answer = put(write);
        } catch (IOException unreachable) {
            Log.i(TAG, "[audio.sync] [fail] bookId=" + write.bookId() + " durationMs=" + (SystemClock.elapsedRealtime() - started) +
                " errorClass=" + unreachable.getClass().getSimpleName() + " - place kept for later");
            return;
        }
        switch (SyncPolicy.classify(answer.status())) {
            case SAVED -> saved(write, answer.body());
            case CONFLICT -> conflict(write);
            case STALE_MANIFEST -> stale(write);
            case DROP -> {
                Log.w(TAG, "[audio.sync] [fail] bookId=" + write.bookId() + " status=" + answer.status() + " - place refused");
                clear(write);
            }
            default -> Log.i(TAG, "[audio.sync] [fail] bookId=" + write.bookId() + " status=" + answer.status() + " - place kept for later");
        }
    }

    private void conflict(PendingWrite write) {
        String current = reader.json(SpecParser.statePath(write.bookId()), ApiReader.Order.NETWORK_ONLY);
        if (current == null) return;
        JSONObject server = SpecParser.object(current);
        Long serverRevision = server == null ? null : SpecParser.optLong(server, "revision");
        if (serverRevision != null) knownRevisions.put(write.bookId(), serverRevision);
        SyncPolicy.Conflict decision = SyncPolicy.onConflict(server == null ? null : SpecParser.optString(server, "capturedAt"), serverRevision, write.capturedAt());
        if (decision.drop()) {
            clear(write);
            if (server != null) OfflineModule.updateStoredJson(context, SpecParser.statePath(write.bookId()), current);
            return;
        }
        PendingWrite retry = write.withBaseRevision(decision.retryBaseRevision());
        Answer answer;
        try {
            answer = put(retry);
        } catch (IOException unreachable) {
            return;
        }
        switch (SyncPolicy.classify(answer.status())) {
            case SAVED -> saved(retry, answer.body());
            case STALE_MANIFEST -> stale(retry);
            case DROP -> clear(retry);
            default -> Log.i(TAG, "[audio.sync] [fail] bookId=" + write.bookId() + " status=" + answer.status() + " - conflicting place kept for later");
        }
    }

    private void saved(PendingWrite write, String body) {
        clear(write);
        JSONObject state = SpecParser.object(body);
        if (state == null) return;
        Long revision = SpecParser.optLong(state, "revision");
        String capturedAt = SpecParser.optString(state, "capturedAt");
        if (revision != null) knownRevisions.put(write.bookId(), revision);
        OfflineModule.updateStoredJson(context, SpecParser.statePath(write.bookId()), body);
        if (revision != null && capturedAt != null) main.post(() -> PlayerEvents.progressSaved(write.bookId(), revision, capturedAt));
    }

    private void stale(PendingWrite write) {
        Log.i(TAG, "[audio.sync] [fail] bookId=" + write.bookId() + " status=412 - manifest changed, writes stopped for the book");
        staleManifests.put(write.bookId(), write.manifestRevision());
        clear(write);
        main.post(() -> PlayerEvents.manifestStale(write.bookId()));
    }

    /** Forgets the write unless a newer one replaced it meanwhile. */
    private void clear(PendingWrite write) {
        String key = PENDING + write.bookId();
        PendingWrite stored = PendingWrite.decode(prefs.getString(key, null));
        if (stored == null || stored.operationId().equals(write.operationId())) prefs.edit().remove(key).commit();
    }

    /** A downloaded book shows the newest place offline: the stored playback state takes it, keeping the fields it had. */
    private void storeSnapshot(PendingWrite write, @Nullable Double percentage) {
        String path = SpecParser.statePath(write.bookId());
        try {
            JSONObject snapshot = storedJson(path);
            if (snapshot == null) {
                snapshot = new JSONObject();
                snapshot.put("revision", write.baseRevision());
                snapshot.put("percentage", percentage == null ? 0 : percentage);
                snapshot.put("completed", false);
            }
            snapshot.put("assetId", write.assetId());
            snapshot.put("positionMs", write.positionMs());
            snapshot.put("capturedAt", write.capturedAt());
            snapshot.put("manifestRevision", write.manifestRevision());
            if (percentage != null) {
                snapshot.put("percentage", percentage);
                snapshot.put("completed", percentage >= 100);
            }
            OfflineModule.updateStoredJson(context, path, snapshot.toString());
        } catch (JSONException | RuntimeException failed) {
            Log.w(TAG, "[audio.snapshot] [fail] bookId=" + write.bookId() + " errorClass=" + failed.getClass().getSimpleName() + " - offline place not stored");
        }
    }

    @Nullable
    private static JSONObject storedJson(String path) {
        StoredResource resource = OfflineLookup.Holder.get().find(path);
        if (resource == null || !resource.file.isFile()) return null;
        try (InputStream input = new FileInputStream(resource.file)) {
            return SpecParser.object(new String(readAll(input), StandardCharsets.UTF_8));
        } catch (IOException unreadable) {
            return null;
        }
    }

    /** One PUT, with a session refresh and a second try on 401. */
    private Answer put(PendingWrite write) throws IOException {
        byte[] body = write.toJson().getBytes(StandardCharsets.UTF_8);
        Map<String, String> headers = Map.of("Content-Type", "application/json", "Accept", "application/json");
        for (int attempt = 0; ; attempt++) {
            HttpURLConnection request = connection.open("PUT", SpecParser.statePath(write.bookId()), headers);
            int status;
            try {
                request.setDoOutput(true);
                request.setFixedLengthStreamingMode(body.length);
                try (OutputStream output = request.getOutputStream()) {
                    output.write(body);
                }
                status = request.getResponseCode();
            } catch (IOException failed) {
                request.disconnect();
                connection.markUnreachable();
                throw failed;
            }
            connection.markReachable();
            try {
                if (status == 401 && attempt == 0 && connection.refreshSession()) continue;
                InputStream stream = status >= 400 ? request.getErrorStream() : request.getInputStream();
                String text = stream == null ? "" : new String(readAll(stream), StandardCharsets.UTF_8);
                return new Answer(status, text);
            } finally {
                request.disconnect();
            }
        }
    }

    private static byte[] readAll(InputStream input) throws IOException {
        try (InputStream in = input) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8 * 1024];
            int read;
            while ((read = in.read(buffer)) != -1) {
                if (out.size() + read > MAX_BODY_BYTES) throw new IOException("Response too large");
                out.write(buffer, 0, read);
            }
            return out.toByteArray();
        }
    }
}
