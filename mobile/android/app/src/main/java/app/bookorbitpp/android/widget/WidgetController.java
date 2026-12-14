package app.bookorbitpp.android.widget;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import androidx.annotation.Nullable;
import app.bookorbitpp.android.net.ServerConnection;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Owns the widget's state: merges what the client, the audio engine and the server report, keeps it,
 * and redraws every placed widget. State work runs on one thread, network work on another, so a slow
 * server never holds up a report.
 */
final class WidgetController {

    interface Done {
        void run();
    }

    private static final String TAG = "BookOrbitPP";
    /** A cover that could not be loaded is not asked for again for this long. */
    private static final long COVER_RETRY_MS = 10 * 60_000L;
    private static final Done NOTHING = () -> {};

    private static volatile WidgetController instance;

    private final Context context;
    private final WidgetStore store;
    private final CoverCache covers;
    private final ExecutorService stateThread = Executors.newSingleThreadExecutor((task) -> new Thread(task, "bookorbitpp-widget"));
    private final ExecutorService networkThread = Executors.newSingleThreadExecutor((task) -> new Thread(task, "bookorbitpp-widget-net"));

    // Only touched on the state thread.
    @Nullable
    private String failedCoverKey;

    private long failedCoverAt;

    private WidgetController(Context context) {
        this.context = context.getApplicationContext();
        this.store = new WidgetStore(this.context);
        this.covers = new CoverCache(this.context);
    }

    static WidgetController get(Context context) {
        WidgetController current = instance;
        if (current != null) return current;
        synchronized (WidgetController.class) {
            if (instance == null) instance = new WidgetController(context);
            return instance;
        }
    }

    void reportFromReader(WidgetBook book, @Nullable Done done) {
        onState(done, (finish) -> show(save(WidgetMerge.fromReader(store.load(), book, instanceId(), now())), finish));
    }

    /** Home listed {@code top} as the book in progress, or nothing (null). */
    void reportFromHome(@Nullable WidgetBook top, @Nullable Done done) {
        onState(done, (finish) -> {
            long now = now();
            show(save(WidgetMerge.fromServer(store.load(), top, instanceId(), now, now)), finish);
        });
    }

    void onNowPlaying(NowPlaying playing, @Nullable Done done) {
        onState(done, (finish) -> show(save(WidgetMerge.fromNowPlaying(store.load(), playing, instanceId(), now())), finish));
    }

    void redraw(@Nullable Done done) {
        onState(done, (finish) -> show(store.load(), finish));
    }

    /**
     * Shows what is kept at once, then asks the server unless it was asked less than
     * {@code minIntervalMs} ago. Nothing is fetched while no widget is placed.
     */
    void refresh(long minIntervalMs, @Nullable Done done) {
        onState(done, (finish) -> {
            WidgetState kept = store.load();
            long now = now();
            if (widgetIds().length == 0 || now - store.refreshAttemptAt() < minIntervalMs) {
                show(kept, finish);
                return;
            }
            store.setRefreshAttemptAt(now);
            push(kept, kept.bookFor(instanceId()));
            onNetwork(finish, () -> {
                long requestedAt = now();
                ServerRefresh.Result result = ServerRefresh.fetch(connection());
                onState(finish, (after) -> show(save(apply(store.load(), result, requestedAt)), after));
            });
        });
    }

    private WidgetState apply(WidgetState state, ServerRefresh.Result result, long requestedAt) {
        switch (result.status) {
            case ANSWERED:
                return WidgetMerge.fromServer(state, result.top, instanceId(), requestedAt, now());
            case SIGNED_OUT:
                return WidgetMerge.signedOut(now());
            default:
                return state;
        }
    }

    private WidgetState save(WidgetState state) {
        store.save(state);
        return state;
    }

    /** Draws the state with the cached cover; a missing or old cover is loaded and drawn after. */
    private void show(WidgetState state, Done done) {
        WidgetBook book = state.bookFor(instanceId());
        if (!push(state, book) || book == null || book.coverPath == null) {
            done.run();
            return;
        }
        String coverPath = book.coverPath;
        String key = book.bookId + " " + coverPath;
        long now = now();
        boolean recentlyFailed = key.equals(failedCoverKey) && now - failedCoverAt < COVER_RETRY_MS;
        if (covers.isFresh(book.bookId, coverPath, now) || recentlyFailed) {
            done.run();
            return;
        }
        onNetwork(done, () -> {
            boolean loaded = covers.load(connection(), book.bookId, coverPath);
            onState(done, (finish) -> {
                if (loaded) {
                    failedCoverKey = null;
                    WidgetState latest = store.load();
                    WidgetBook current = latest.bookFor(instanceId());
                    if (current != null && current.bookId == book.bookId && coverPath.equals(current.coverPath)) push(latest, current);
                } else {
                    failedCoverKey = key;
                    failedCoverAt = now();
                }
                finish.run();
            });
        });
    }

    /** Redraws every placed widget. False when none is placed. */
    private boolean push(WidgetState state, @Nullable WidgetBook book) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = widgetIds();
        if (manager == null || ids.length == 0) return false;
        Bitmap cover = book != null && book.coverPath != null ? covers.cached(book.bookId, book.coverPath) : null;
        boolean playing = book != null && state.isPlaying(book.listenBookId, now());
        WidgetRenderer renderer = new WidgetRenderer(context);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            manager.updateAppWidget(ids, renderer.responsive(book, playing, cover));
            return true;
        }
        boolean portrait = context.getResources().getConfiguration().orientation != Configuration.ORIENTATION_LANDSCAPE;
        for (int id : ids) {
            Bundle options = manager.getAppWidgetOptions(id);
            WidgetSize size = WidgetSize.fromOptions(
                options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH),
                options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT),
                options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH),
                options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT),
                portrait
            );
            manager.updateAppWidget(id, renderer.render(book, playing, cover, size));
        }
        return true;
    }

    private int[] widgetIds() {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return new int[0];
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, BookOrbitWidgetProvider.class));
        return ids == null ? new int[0] : ids;
    }

    private interface StateTask {
        void run(Done finish);
    }

    /** Runs on the state thread; {@code done} runs once, also when the task fails. */
    private void onState(@Nullable Done done, StateTask task) {
        Done finish = once(done);
        stateThread.execute(() -> {
            try {
                task.run(finish);
            } catch (RuntimeException failed) {
                Log.w(TAG, "[widget.update] [fail] errorClass=" + failed.getClass().getSimpleName() + " - widget not updated");
                finish.run();
            }
        });
    }

    private void onNetwork(Done done, Runnable task) {
        networkThread.execute(() -> {
            try {
                task.run();
            } catch (RuntimeException failed) {
                Log.w(TAG, "[widget.fetch] [fail] errorClass=" + failed.getClass().getSimpleName() + " - widget fetch failed");
                done.run();
            }
        });
    }

    private static Done once(@Nullable Done done) {
        if (done == null) return NOTHING;
        AtomicBoolean ran = new AtomicBoolean();
        return () -> {
            if (ran.compareAndSet(false, true)) done.run();
        };
    }

    private ServerConnection connection() {
        return ServerConnection.get(context);
    }

    @Nullable
    private String instanceId() {
        return connection().instanceId();
    }

    private static long now() {
        return System.currentTimeMillis();
    }
}
