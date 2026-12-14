package app.bookorbitpp.android;

import app.bookorbitpp.android.net.ServerAddress;
import app.bookorbitpp.android.net.ServerConnection;
import app.bookorbitpp.android.net.ServerIdentity;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * {@code ServerConfig}: the server the bundled app talks to. Choosing one checks natively that a
 * BookOrbit server answers there; the page reloads afterwards to pick up the new address.
 */
@CapacitorPlugin(name = "ServerConfig")
public class ServerConfigPlugin extends Plugin {

    public static final String CODE_INVALID_URL = "invalid_url";

    private static final int SELECT_TIMEOUT_MS = 8_000;

    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final ServerConnection.ReachabilityListener reachability = this::emitReachability;
    private ServerConnection connection;

    @Override
    public void load() {
        connection = ServerConnection.get(getContext());
        connection.addReachabilityListener(reachability);
    }

    @Override
    protected void handleOnDestroy() {
        connection.removeReachabilityListener(reachability);
        io.shutdownNow();
    }

    @PluginMethod
    public void get(PluginCall call) {
        JSArray recent = new JSArray();
        for (String server : ServerStore.recent(getContext())) recent.put(server);
        JSObject result = new JSObject();
        result.put("url", connection.origin());
        result.put("instanceId", connection.instanceId());
        result.put("reachable", connection.isReachable());
        result.put("recent", recent);
        call.resolve(result);
    }

    /** Resolves {@code {url, instanceId, sameServer}}; rejects with a readable message and a code from {@link ServerIdentity}. */
    @PluginMethod
    public void select(PluginCall call) {
        List<String> candidates = ServerAddress.candidates(call.getString("url"));
        if (candidates.isEmpty()) {
            call.reject("Enter a server address such as https://books.example.com", CODE_INVALID_URL);
            return;
        }
        io.execute(() -> {
            ServerIdentity.Failure worst = null;
            for (String candidate : candidates) {
                try {
                    ServerIdentity.Result identity = ServerIdentity.fetch(candidate, connection.userAgent(), SELECT_TIMEOUT_MS, SELECT_TIMEOUT_MS);
                    boolean sameServer = identity.instanceId.equals(connection.instanceId());
                    connection.select(identity.origin, identity.instanceId);
                    JSObject result = new JSObject();
                    result.put("url", identity.origin);
                    result.put("instanceId", identity.instanceId);
                    result.put("sameServer", sameServer);
                    // After MainActivity's update of window.__BOOKORBITPP__, which is queued on the main thread too: the page reloads on this answer.
                    getBridge().executeOnMainThread(() -> call.resolve(result));
                    return;
                } catch (ServerIdentity.Failure failure) {
                    if (worst == null || failure.outranks(worst)) worst = failure;
                }
            }
            call.reject(worst.getMessage(), worst.code);
        });
    }

    @PluginMethod
    public void forget(PluginCall call) {
        String url = ServerAddress.normalize(call.getString("url"));
        if (url != null) connection.forget(url);
        getBridge().executeOnMainThread(call::resolve);
    }

    @PluginMethod
    public void probe(PluginCall call) {
        io.execute(() -> {
            JSObject result = new JSObject();
            result.put("reachable", connection.probeNow());
            call.resolve(result);
        });
    }

    private void emitReachability(boolean reachable) {
        JSObject event = new JSObject();
        event.put("reachable", reachable);
        notifyListeners("reachability", event);
    }
}
