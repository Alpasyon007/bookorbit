package app.bookorbitpp.android.offline;

import android.content.Context;
import android.content.SharedPreferences;

/**
 * The server instance downloads belong to. The last id the server reported is remembered, so stored
 * files keep being found while the server cannot be asked.
 */
final class InstanceTracker {

    private static final String PREFS = "bookorbitpp_offline";
    private static final String KEY = "instanceId";

    private final Gateway gateway;
    private final SharedPreferences prefs;
    private volatile String last;

    InstanceTracker(Context context, Gateway gateway) {
        this.gateway = gateway;
        this.prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        this.last = prefs.getString(KEY, null);
    }

    String current() {
        String live = gateway.instanceId();
        if (live == null || live.isEmpty()) return last;
        if (!live.equals(last)) {
            last = live;
            prefs.edit().putString(KEY, live).apply();
        }
        return live;
    }
}
