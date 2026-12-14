package app.bookorbitpp.android.widget;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;

/** The {@code BookOrbitWidget} plugin: the web client tells the home-screen widget what is being read (see {@code widget-plugin.ts}). */
@CapacitorPlugin(name = "BookOrbitWidget")
public class WidgetPlugin extends Plugin {

    /** While the app runs, the widget asks the server for the book in progress at most this often. */
    private static final long APP_REFRESH_INTERVAL_MS = 5 * 60_000L;

    private WidgetController widgets;

    @Override
    public void load() {
        widgets = WidgetController.get(getContext());
        widgets.refresh(APP_REFRESH_INTERVAL_MS, null);
    }

    @Override
    protected void handleOnResume() {
        if (widgets != null) widgets.refresh(APP_REFRESH_INTERVAL_MS, null);
    }

    @PluginMethod
    public void update(PluginCall call) {
        JSObject data = call.getData();
        long bookId = data.optLong("bookId", 0);
        String kind = optString(data, "kind");
        String readRoute = optString(data, "readRoute");
        Double progress = data.isNull("progress") ? null : data.optDouble("progress", Double.NaN);
        long listenBookId = data.isNull("listenBookId") ? 0 : data.optLong("listenBookId", -1);
        String source = call.getString("source", "reader");
        String problem = ClientReport.problem(bookId, kind, readRoute, progress, listenBookId);
        if (problem == null && !"reader".equals(source) && !"home".equals(source)) problem = "source must be reader or home";
        if (problem != null) {
            call.reject(problem, "INVALID");
            return;
        }
        WidgetBook book = ClientReport.toBook(
            bookId,
            optString(data, "title"),
            authors(data.optJSONArray("authors")),
            progress,
            optString(data, "coverPath"),
            kind,
            readRoute,
            listenBookId
        );
        if ("home".equals(source)) widgets.reportFromHome(book, null);
        else widgets.reportFromReader(book, null);
        call.resolve();
    }

    /** Home found nothing in progress on the server. */
    @PluginMethod
    public void clear(PluginCall call) {
        widgets.reportFromHome(null, null);
        call.resolve();
    }

    private static String optString(JSObject data, String name) {
        return data.isNull(name) ? null : data.optString(name, null);
    }

    private static List<String> authors(JSONArray raw) {
        List<String> names = new ArrayList<>();
        if (raw == null) return names;
        for (int i = 0; i < raw.length(); i++) {
            String name = raw.optString(i, null);
            if (name != null) names.add(name);
        }
        return names;
    }
}
