package app.bookorbitpp.android.downloads;

import android.net.Uri;
import android.util.Base64;
import android.webkit.URLUtil;
import app.bookorbitpp.android.FileNames;
import app.bookorbitpp.android.net.ServerConnection;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Saves files the web client hands over into the public Downloads folder. A blob arrives in base64
 * chunks (begin, append..., finish) so a large export never sits in one bridge message; a URL the
 * client names is queued with the system DownloadManager instead.
 */
@CapacitorPlugin(name = "BookOrbitDownloads")
public class DownloadsPlugin extends Plugin {

    private static final int MAX_OPEN = 8;
    private static final String DEFAULT_NAME = "download";

    private record Session(PublicDownloads.Target target, String mimeType) {}

    private final Map<String, Session> sessions = new ConcurrentHashMap<>();
    private final ExecutorService io = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void begin(PluginCall call) {
        if (sessions.size() >= MAX_OPEN) {
            call.reject("Too many downloads at once");
            return;
        }
        String mimeType = blankToNull(call.getString("mimeType"));
        String name = PublicDownloads.withExtension(FileNames.sanitize(call.getString("filename"), DEFAULT_NAME), mimeType);
        whenWritable(call, () ->
            io.execute(() -> {
                try {
                    PublicDownloads.Target target = PublicDownloads.create(getContext(), name, mimeType);
                    String id = UUID.randomUUID().toString();
                    sessions.put(id, new Session(target, PublicDownloads.mimeType(name, mimeType)));
                    JSObject result = new JSObject();
                    result.put("id", id);
                    call.resolve(result);
                } catch (IOException | RuntimeException failed) {
                    call.reject("Could not create the file", failed);
                }
            })
        );
    }

    @PluginMethod
    public void append(PluginCall call) {
        String id = call.getString("id");
        Session session = id == null ? null : sessions.get(id);
        if (session == null) {
            call.reject("Unknown download");
            return;
        }
        byte[] bytes;
        try {
            bytes = Base64.decode(call.getString("data", ""), Base64.DEFAULT);
        } catch (IllegalArgumentException invalid) {
            drop(id);
            call.reject("Data must be base64");
            return;
        }
        io.execute(() -> {
            try {
                session.target().output().write(bytes);
                call.resolve();
            } catch (IOException failed) {
                drop(id);
                call.reject("Could not write the file", failed);
            }
        });
    }

    @PluginMethod
    public void finish(PluginCall call) {
        String id = call.getString("id");
        Session session = id == null ? null : sessions.remove(id);
        if (session == null) {
            call.reject("Unknown download");
            return;
        }
        io.execute(() -> {
            try {
                Uri saved = session.target().publish();
                String name = session.target().name();
                DownloadNotices.saved(getContext(), name, saved, session.mimeType());
                JSObject result = new JSObject();
                result.put("filename", name);
                call.resolve(result);
            } catch (IOException | RuntimeException failed) {
                session.target().discard();
                DownloadNotices.failed(getContext());
                call.reject("Could not save the file", failed);
            }
        });
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        String id = call.getString("id");
        if (id != null) drop(id);
        call.resolve();
    }

    @PluginMethod
    public void enqueue(PluginCall call) {
        // The page's own `/api` links point at the bundled app's origin; the system downloader needs the server.
        String url = ServerConnection.get(getContext()).resolveAppUrl(call.getString("url"));
        String scheme = url == null ? null : Uri.parse(url).getScheme();
        if (scheme == null || !(scheme.toLowerCase(Locale.ROOT).equals("http") || scheme.toLowerCase(Locale.ROOT).equals("https"))) {
            call.reject("Only http and https URLs can be downloaded");
            return;
        }
        String mimeType = blankToNull(call.getString("mimeType"));
        String name = PublicDownloads.withExtension(FileNames.sanitize(call.getString("filename"), URLUtil.guessFileName(url, null, mimeType)), mimeType);
        whenWritable(call, () -> {
            try {
                PublicDownloads.enqueue(getContext(), url, name, mimeType, getBridge().getWebView().getSettings().getUserAgentString());
                DownloadNotices.started(getContext(), name);
                call.resolve();
            } catch (RuntimeException refused) {
                call.reject("The download could not start", refused);
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        for (String id : sessions.keySet()) drop(id);
        io.shutdown();
    }

    /** Runs next on the main thread, once writing to Downloads is allowed. */
    private void whenWritable(PluginCall call, Runnable next) {
        StorageAccess storage = StorageAccess.of(getActivity());
        if (storage == null) {
            call.reject("Downloads are not available");
            return;
        }
        getBridge().executeOnMainThread(() -> storage.whenWritable(next, () -> call.reject("Storage permission denied", "PERMISSION_DENIED")));
    }

    private void drop(String id) {
        Session session = sessions.remove(id);
        if (session != null) io.execute(session.target()::discard);
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value;
    }
}
