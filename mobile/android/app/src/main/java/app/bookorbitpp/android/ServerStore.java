package app.bookorbitpp.android;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.CapConfig;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;

/** The server the shell opens, chosen on the connect screen, plus a short list of recent ones. */
final class ServerStore {

    private static final String PREFS = "bookorbitpp.server";
    private static final String KEY_CURRENT = "current";
    private static final String KEY_RECENT = "recent";
    private static final int MAX_RECENT = 5;

    private ServerStore() {}

    static String current(Context context) {
        return prefs(context).getString(KEY_CURRENT, null);
    }

    static List<String> recent(Context context) {
        List<String> servers = new ArrayList<>();
        try {
            JSONArray stored = new JSONArray(prefs(context).getString(KEY_RECENT, "[]"));
            for (int i = 0; i < stored.length(); i++) servers.add(stored.getString(i));
        } catch (JSONException ignored) {
            // A damaged list only loses the shortcuts; the connect screen still works.
        }
        return servers;
    }

    static void select(Context context, String url) {
        List<String> servers = recent(context);
        servers.remove(url);
        servers.add(0, url);
        while (servers.size() > MAX_RECENT) servers.remove(servers.size() - 1);
        prefs(context).edit().putString(KEY_CURRENT, url).putString(KEY_RECENT, new JSONArray(servers).toString()).commit();
    }

    static void clearCurrent(Context context) {
        prefs(context).edit().remove(KEY_CURRENT).commit();
    }

    static void forget(Context context, String url) {
        List<String> servers = recent(context);
        servers.remove(url);
        SharedPreferences.Editor editor = prefs(context).edit().putString(KEY_RECENT, new JSONArray(servers).toString());
        if (url.equals(current(context))) editor.remove(KEY_CURRENT);
        editor.commit();
    }

    /** Opens the server's own web client, so sign-in and cookies stay same-origin and plugins stay available. */
    static CapConfig configFor(Context context, String url) {
        return configFor(context, url, null);
    }

    /** {@code startPath} opens a page other than the root, such as the offline Downloads page. */
    static CapConfig configFor(Context context, String url, String startPath) {
        return new CapConfig.Builder(context)
            .setServerUrl(url)
            .setStartPath(startPath)
            .setErrorPath("offline.html")
            .setAppendedUserAgentString("BookOrbitPP-Android")
            .create();
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
