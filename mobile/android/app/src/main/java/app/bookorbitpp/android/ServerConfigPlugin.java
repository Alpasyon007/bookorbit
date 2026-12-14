package app.bookorbitpp.android;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.URI;
import java.util.Locale;

@CapacitorPlugin(name = "ServerConfig")
public class ServerConfigPlugin extends Plugin {

    @PluginMethod
    public void get(PluginCall call) {
        JSArray recent = new JSArray();
        for (String server : ServerStore.recent(getContext())) recent.put(server);
        JSObject result = new JSObject();
        result.put("url", ServerStore.current(getContext()));
        result.put("recent", recent);
        call.resolve(result);
    }

    @PluginMethod
    public void select(PluginCall call) {
        String url = normalize(call.getString("url"));
        if (url == null) {
            call.reject("Enter an http or https server address");
            return;
        }
        ServerStore.select(getContext(), url);
        call.resolve();
        reopen();
    }

    /** Back to the connect screen; the saved shortcut list is kept. */
    @PluginMethod
    public void change(PluginCall call) {
        ServerStore.clearCurrent(getContext());
        call.resolve();
        reopen();
    }

    @PluginMethod
    public void forget(PluginCall call) {
        String url = normalize(call.getString("url"));
        if (url != null) ServerStore.forget(getContext(), url);
        call.resolve();
    }

    private void reopen() {
        getActivity().runOnUiThread(() -> getActivity().recreate());
    }

    static String normalize(String raw) {
        if (raw == null) return null;
        try {
            URI uri = new URI(raw.trim());
            String scheme = uri.getScheme() == null ? null : uri.getScheme().toLowerCase(Locale.ROOT);
            if (!"https".equals(scheme) && !"http".equals(scheme)) return null;
            if (uri.getHost() == null || uri.getHost().isEmpty()) return null;
            return new URI(scheme, null, uri.getHost().toLowerCase(Locale.ROOT), uri.getPort(), null, null, null).toString();
        } catch (Exception invalid) {
            return null;
        }
    }
}
