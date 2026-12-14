package app.bookorbitpp.android;

import android.content.Context;
import android.content.SharedPreferences;
import androidx.annotation.Nullable;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The chosen server, a short list of recent ones, and the instance id each address answered with. */
public final class ServerStore {

    private static final String PREFS = "bookorbitpp.server";
    private static final String KEY_CURRENT = "current";
    private static final String KEY_RECENT = "recent";
    private static final String KEY_INSTANCE_IDS = "instanceIds";
    private static final int MAX_RECENT = 5;

    private ServerStore() {}

    @Nullable
    public static String current(Context context) {
        return prefs(context).getString(KEY_CURRENT, null);
    }

    public static List<String> recent(Context context) {
        List<String> servers = new ArrayList<>();
        try {
            JSONArray stored = new JSONArray(prefs(context).getString(KEY_RECENT, "[]"));
            for (int i = 0; i < stored.length(); i++) servers.add(stored.getString(i));
        } catch (JSONException ignored) {
            // A damaged list only loses the shortcuts.
        }
        return servers;
    }

    public static synchronized void select(Context context, String url, @Nullable String instanceId) {
        List<String> servers = recent(context);
        servers.remove(url);
        servers.add(0, url);
        while (servers.size() > MAX_RECENT) servers.remove(servers.size() - 1);
        SharedPreferences.Editor editor = prefs(context).edit().putString(KEY_CURRENT, url).putString(KEY_RECENT, new JSONArray(servers).toString());
        if (instanceId != null) editor.putString(KEY_INSTANCE_IDS, withInstanceId(context, url, instanceId));
        editor.commit();
    }

    public static synchronized void forget(Context context, String url) {
        List<String> servers = recent(context);
        servers.remove(url);
        SharedPreferences.Editor editor = prefs(context).edit().putString(KEY_RECENT, new JSONArray(servers).toString());
        if (url.equals(current(context))) editor.remove(KEY_CURRENT);
        editor.commit();
    }

    @Nullable
    public static String instanceId(Context context, @Nullable String url) {
        if (url == null) return null;
        String id = instanceIds(context).optString(url, "");
        return id.isEmpty() ? null : id;
    }

    public static synchronized void setInstanceId(Context context, String url, String instanceId) {
        prefs(context).edit().putString(KEY_INSTANCE_IDS, withInstanceId(context, url, instanceId)).commit();
    }

    private static String withInstanceId(Context context, String url, String instanceId) {
        JSONObject ids = instanceIds(context);
        try {
            ids.put(url, instanceId);
        } catch (JSONException ignored) {
            // A null key is the only failure, and url is never null here.
        }
        return ids.toString();
    }

    private static JSONObject instanceIds(Context context) {
        try {
            return new JSONObject(prefs(context).getString(KEY_INSTANCE_IDS, "{}"));
        } catch (JSONException damaged) {
            return new JSONObject();
        }
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
