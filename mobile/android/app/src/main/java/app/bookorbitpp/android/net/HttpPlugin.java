package app.bookorbitpp.android.net;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Base64;

/**
 * {@code BookOrbitHttp}: takes request bodies from the page before it sends the request itself
 * without one, and reports the upload progress of large ones.
 */
@CapacitorPlugin(name = "BookOrbitHttp")
public class HttpPlugin extends Plugin implements ApiProxy.UploadProgressListener {

    private StashStore stashes;

    @Override
    public void load() {
        stashes = StashStore.shared(getContext().getCacheDir());
        ApiProxy.setUploadProgressListener(this);
    }

    @Override
    protected void handleOnDestroy() {
        ApiProxy.clearUploadProgressListener(this);
    }

    @PluginMethod
    public void stash(PluginCall call) {
        String data = call.getString("data");
        if (data == null) {
            call.reject("data is required", "invalid_body");
            return;
        }
        byte[] bytes;
        try {
            bytes = "base64".equals(call.getString("encoding", "utf8")) ? Base64.getDecoder().decode(data) : data.getBytes(StandardCharsets.UTF_8);
        } catch (IllegalArgumentException malformed) {
            call.reject("data is not valid base64", "invalid_body");
            return;
        }
        JSObject result = new JSObject();
        result.put("id", stashes.put(bytes));
        call.resolve(result);
    }

    @PluginMethod
    public void stashBegin(PluginCall call) {
        try {
            JSObject result = new JSObject();
            result.put("id", stashes.begin());
            call.resolve(result);
        } catch (IOException failed) {
            call.reject("The request body could not be stored", "stash_failed", failed);
        }
    }

    @PluginMethod
    public void stashAppend(PluginCall call) {
        String id = call.getString("id");
        String data = call.getString("data");
        if (id == null || data == null) {
            call.reject("id and data are required", "invalid_body");
            return;
        }
        try {
            stashes.append(id, Base64.getDecoder().decode(data));
            call.resolve();
        } catch (IllegalArgumentException malformed) {
            stashes.drop(id);
            call.reject("data is not valid base64", "invalid_body");
        } catch (IOException failed) {
            stashes.drop(id);
            call.reject("The request body could not be stored", "stash_failed", failed);
        }
    }

    @PluginMethod
    public void stashEnd(PluginCall call) {
        String id = call.getString("id");
        if (id == null) {
            call.reject("id is required", "invalid_body");
            return;
        }
        try {
            JSObject result = new JSObject();
            result.put("bytes", stashes.end(id));
            call.resolve(result);
        } catch (IOException unknown) {
            call.reject("Unknown request body", "stash_failed", unknown);
        }
    }

    @PluginMethod
    public void stashDrop(PluginCall call) {
        String id = call.getString("id");
        if (id != null) stashes.drop(id);
        call.resolve();
    }

    @Override
    public void onUploadProgress(String stashId, long sent, long total) {
        JSObject event = new JSObject();
        event.put("id", stashId);
        event.put("stashId", stashId);
        event.put("sent", sent);
        event.put("total", total);
        notifyListeners("uploadProgress", event);
    }
}
