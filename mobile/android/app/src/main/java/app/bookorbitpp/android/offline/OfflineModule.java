package app.bookorbitpp.android.offline;

import android.content.Context;
import java.util.ArrayList;
import java.util.List;

/** Opens the offline store, installs its lookup for the API proxy and resumes unfinished downloads. */
public final class OfflineModule {

    /** A finished download of the current server. */
    public record DownloadedBook(long bookId, String title) {}

    private static volatile DownloadEngine engine;

    private OfflineModule() {}

    public static void install(Context context) {
        engine(context);
    }

    /**
     * Replaces the stored JSON snapshot at an API URL in every download of the current server that
     * holds it, so the app reads the newer copy offline. False when no download holds the URL.
     * Touches the database: call it off the main thread.
     */
    public static boolean updateStoredJson(Context context, String url, String body) {
        return engine(context).replaceJson(url, body);
    }

    /** Finished downloads of one kind (for example {@code audiobook}) of the current server, newest first. Call it off the main thread. */
    public static List<DownloadedBook> downloadedBooks(Context context, String kind) {
        List<DownloadedBook> books = new ArrayList<>();
        for (OfflineStore.JobRow job : engine(context).completeJobs(kind)) books.add(new DownloadedBook(job.bookId(), job.title()));
        return books;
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
