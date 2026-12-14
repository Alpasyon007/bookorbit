package app.bookorbitpp.android.offline;

import android.content.Context;

/** Opens the offline store, installs its lookup for the API proxy and resumes unfinished downloads. */
public final class OfflineModule {

    private static volatile DownloadEngine engine;

    private OfflineModule() {}

    public static void install(Context context) {
        engine(context);
    }

    static DownloadEngine engine(Context context) {
        DownloadEngine current = engine;
        if (current != null) return current;
        synchronized (OfflineModule.class) {
            if (engine == null) {
                engine = DownloadEngine.create(context);
                OfflineLookup.Holder.install(engine.lookup());
            }
            return engine;
        }
    }
}
