package app.bookorbitpp.android.files;

import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import androidx.core.content.IntentCompat;
import app.bookorbitpp.android.FileNames;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;

/**
 * Books, comics and audiobooks shared into the app or opened with it. Each file is described to the
 * web client (event plus {@code getPending}); the client reads its bytes through Capacitor's content
 * route ({@code Capacitor.convertFileSrc(uri)}) and uploads them with its own upload flow.
 */
@CapacitorPlugin(name = "BookOrbitSharedFiles")
public class SharedFilesPlugin extends Plugin {

    static final String EVENT = "filesReceived";
    private static final int MAX_PENDING = 50;
    /** Set on an intent once read, so recreating the activity does not offer the same files again. */
    private static final String HANDLED = "app.bookorbitpp.android.sharedFilesHandled";

    private final Map<String, JSObject> pending = new LinkedHashMap<>();

    @Override
    protected void handleOnNewIntent(Intent intent) {
        List<Uri> uris = sharedUris(intent);
        if (uris.isEmpty()) return;
        intent.putExtra(HANDLED, true);
        JSArray added = new JSArray();
        synchronized (pending) {
            for (Uri uri : uris) {
                if (pending.size() >= MAX_PENDING) break;
                JSObject file = describe(uri);
                if (file == null) continue;
                pending.put(file.getString("id"), file);
                added.put(file);
            }
        }
        if (added.length() == 0) return;
        JSObject event = new JSObject();
        event.put("files", added);
        notifyListeners(EVENT, event, true);
    }

    @PluginMethod
    public void getPending(PluginCall call) {
        JSArray files = new JSArray();
        synchronized (pending) {
            for (JSObject file : pending.values()) files.put(file);
        }
        JSObject result = new JSObject();
        result.put("files", files);
        call.resolve(result);
    }

    /** Forgets the files with the given ids, or all of them. */
    @PluginMethod
    public void release(PluginCall call) {
        JSONArray ids = call.getData().optJSONArray("ids");
        synchronized (pending) {
            if (ids == null) {
                pending.clear();
            } else {
                for (int i = 0; i < ids.length(); i++) {
                    try {
                        pending.remove(ids.getString(i));
                    } catch (JSONException ignored) {
                        // Not an id.
                    }
                }
            }
        }
        call.resolve();
    }

    private List<Uri> sharedUris(Intent intent) {
        List<Uri> uris = new ArrayList<>();
        if (intent == null || intent.getBooleanExtra(HANDLED, false)) return uris;
        // Recents replays the intent the task was started with; those files were handled back then.
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return uris;
        String action = intent.getAction();
        if (Intent.ACTION_SEND.equals(action)) {
            Uri stream = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class);
            if (stream != null) uris.add(stream);
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            ArrayList<Uri> streams = IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri.class);
            if (streams != null) uris.addAll(streams);
        } else if (Intent.ACTION_VIEW.equals(action) && intent.getData() != null) {
            uris.add(intent.getData());
        } else {
            return uris;
        }
        ClipData clip = intent.getClipData();
        if (uris.isEmpty() && clip != null && !Intent.ACTION_VIEW.equals(action)) {
            for (int i = 0; i < clip.getItemCount(); i++) {
                if (clip.getItemAt(i).getUri() != null) uris.add(clip.getItemAt(i).getUri());
            }
        }
        uris.removeIf((uri) -> !isForeignContent(uri));
        return uris;
    }

    /**
     * Only another app's content: a file:// path, or a URI of this app's own provider, could point
     * the app at its private files on someone else's say-so.
     */
    private boolean isForeignContent(Uri uri) {
        if (uri == null || !ContentResolver.SCHEME_CONTENT.equals(uri.getScheme()) || uri.getAuthority() == null) return false;
        return !uri.getAuthority().startsWith(getContext().getPackageName());
    }

    private JSObject describe(Uri uri) {
        ContentResolver resolver = getContext().getContentResolver();
        String name = null;
        long size = -1;
        try (Cursor cursor = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int nameColumn = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                int sizeColumn = cursor.getColumnIndex(OpenableColumns.SIZE);
                if (nameColumn >= 0 && !cursor.isNull(nameColumn)) name = cursor.getString(nameColumn);
                if (sizeColumn >= 0 && !cursor.isNull(sizeColumn)) size = cursor.getLong(sizeColumn);
            }
        } catch (RuntimeException unreadable) {
            // No grant for this URI, or a provider that cannot describe it.
            return null;
        }
        String type;
        try {
            type = resolver.getType(uri);
        } catch (RuntimeException unknown) {
            type = null;
        }
        JSObject file = new JSObject();
        file.put("id", UUID.randomUUID().toString());
        file.put("uri", uri.toString());
        file.put("name", FileNames.sanitize(name != null ? name : uri.getLastPathSegment(), "file"));
        file.put("mimeType", type != null ? type : "application/octet-stream");
        if (size >= 0) file.put("size", size);
        return file;
    }
}
