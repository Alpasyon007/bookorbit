package app.bookorbitpp.android.offline;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The `BookOrbitOffline` plugin: the web client's handle on the download engine (see `offline-plugin.ts`). */
@CapacitorPlugin(name = "BookOrbitOffline")
public class OfflinePlugin extends Plugin {

    private interface Task {
        void run() throws OfflineException;
    }

    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final DownloadEngine.StatusListener listener = status -> notifyListeners("progress", toJs(status));
    private DownloadEngine engine;

    @Override
    public void load() {
        engine = OfflineModule.engine(getContext());
        engine.addStatusListener(listener);
        engine.kick();
    }

    @Override
    protected void handleOnDestroy() {
        if (engine != null) engine.removeStatusListener(listener);
        io.shutdown();
    }

    @PluginMethod
    public void enqueue(PluginCall call) {
        JobSpec spec;
        try {
            spec = parseJob(call.getObject("job"));
        } catch (JSONException | IllegalArgumentException | NullPointerException invalid) {
            call.reject("Invalid download job: " + invalid.getMessage(), "INVALID");
            return;
        }
        run(call, () -> call.resolve(toJs(engine.enqueue(spec))));
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        String id = call.getString("id");
        if (id == null) {
            call.reject("id is required", "INVALID");
            return;
        }
        run(call, () -> {
            engine.cancel(id);
            call.resolve();
        });
    }

    @PluginMethod
    public void cancelAll(PluginCall call) {
        run(call, () -> {
            engine.cancelAll();
            call.resolve();
        });
    }

    @PluginMethod
    public void resume(PluginCall call) {
        String id = call.getString("id");
        if (id == null) {
            call.reject("id is required", "INVALID");
            return;
        }
        run(call, () -> call.resolve(toJs(engine.resume(id))));
    }

    @PluginMethod
    public void remove(PluginCall call) {
        String id = call.getString("id");
        if (id == null) {
            call.reject("id is required", "INVALID");
            return;
        }
        run(call, () -> {
            engine.remove(id);
            call.resolve();
        });
    }

    @PluginMethod
    public void list(PluginCall call) {
        run(call, () -> {
            JSArray jobs = new JSArray();
            for (JobStatus status : engine.list()) jobs.put(toJs(status));
            JSObject result = new JSObject();
            result.put("jobs", jobs);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void storage(PluginCall call) {
        run(call, () -> {
            DownloadEngine.Storage storage = engine.storage();
            JSObject byKind = new JSObject();
            for (Map.Entry<String, Long> kind : storage.totals.byKind.entrySet()) byKind.put(kind.getKey(), (long) kind.getValue());
            JSObject result = new JSObject();
            result.put("usedBytes", storage.totals.usedBytes);
            result.put("freeBytes", storage.freeBytes);
            result.put("byKind", byKind);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void has(PluginCall call) {
        String url = call.getString("url");
        if (url == null) {
            call.reject("url is required", "INVALID");
            return;
        }
        run(call, () -> {
            JSObject result = new JSObject();
            result.put("stored", engine.has(url));
            call.resolve(result);
        });
    }

    @PluginMethod
    public void putJson(PluginCall call) {
        String id = call.getString("id");
        String url = call.getString("url");
        String body = call.getString("body");
        if (id == null || url == null || body == null) {
            call.reject("id, url and body are required", "INVALID");
            return;
        }
        run(call, () -> {
            engine.putJson(id, url, body);
            call.resolve();
        });
    }

    private void run(PluginCall call, Task task) {
        io.execute(() -> {
            try {
                task.run();
            } catch (OfflineException refused) {
                call.reject(refused.getMessage(), refused.code);
            } catch (RuntimeException failed) {
                call.reject("The offline store failed: " + failed.getClass().getSimpleName(), "FAILED", failed);
            }
        });
    }

    static JobSpec parseJob(JSONObject job) throws JSONException {
        JSONArray rawItems = job.getJSONArray("items");
        List<JobSpec.ItemSpec> items = new ArrayList<>(rawItems.length());
        for (int i = 0; i < rawItems.length(); i++) {
            JSONObject item = rawItems.getJSONObject(i);
            String type = item.getString("type");
            if (!type.equals("json") && !type.equals("binary")) throw new IllegalArgumentException("item type must be json or binary");
            Long expected = item.isNull("expectedBytes") ? null : item.getLong("expectedBytes");
            String prefetched = item.isNull("prefetched") ? null : item.getString("prefetched");
            items.add(new JobSpec.ItemSpec(item.getString("url"), type.equals("binary"), item.optBoolean("optional", false), expected, prefetched));
        }
        if (items.isEmpty()) throw new IllegalArgumentException("a job needs at least one item");
        return new JobSpec(job.getString("id"), job.getLong("bookId"), job.getString("kind"), job.optString("title", ""), items);
    }

    static JSObject toJs(JobStatus status) {
        JSObject js = new JSObject();
        js.put("id", status.id);
        js.put("bookId", status.bookId);
        js.put("kind", status.kind);
        js.put("state", status.state.wire);
        js.put("failure", status.failure == null ? JSONObject.NULL : status.failure.wire);
        js.put("bytesDone", status.bytesDone);
        js.put("bytesTotal", status.bytesTotal == null ? JSONObject.NULL : status.bytesTotal);
        js.put("itemsDone", status.itemsDone);
        js.put("itemsTotal", status.itemsTotal);
        js.put("storedBytes", status.storedBytes);
        js.put("instanceId", status.instanceId == null ? JSONObject.NULL : status.instanceId);
        return js;
    }
}
