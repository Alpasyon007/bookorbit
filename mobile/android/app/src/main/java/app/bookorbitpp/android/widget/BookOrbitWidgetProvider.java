package app.bookorbitpp.android.widget;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * The home-screen widget. Besides the launcher's updates it hears the audio engine's
 * {@code NOW_PLAYING_CHANGED}, which is sent to this package only and so reaches this
 * non-exported receiver even when nothing else of the app runs.
 */
public class BookOrbitWidgetProvider extends AppWidgetProvider {

    public static final String ACTION_NOW_PLAYING_CHANGED = "app.bookorbitpp.android.NOW_PLAYING_CHANGED";

    /** Launcher updates come at most this often anyway; this only folds an update into a refresh the app just made. */
    private static final long UPDATE_MIN_INTERVAL_MS = 60_000L;
    /** A receiver that holds its broadcast too long is reported as not responding; network work goes on after this. */
    private static final long ASYNC_BUDGET_MS = 25_000L;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (ACTION_NOW_PLAYING_CHANGED.equals(intent.getAction())) {
            WidgetController.get(context).onNowPlaying(nowPlaying(intent), finishLater(goAsync()));
            return;
        }
        super.onReceive(context, intent);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        WidgetController.get(context).refresh(UPDATE_MIN_INTERVAL_MS, finishLater(goAsync()));
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int appWidgetId, Bundle newOptions) {
        WidgetController.get(context).redraw(finishLater(goAsync()));
    }

    static NowPlaying nowPlaying(Intent intent) {
        return new NowPlaying(
            longExtra(intent, "bookId"),
            intent.getStringExtra("title"),
            intent.getStringExtra("author"),
            intent.getBooleanExtra("playing", false),
            longExtra(intent, "positionMs"),
            longExtra(intent, "durationMs"),
            intent.getStringExtra("coverPath")
        );
    }

    /** The contract sends longs; an int is read too rather than dropped. */
    private static long longExtra(Intent intent, String name) {
        long value = intent.getLongExtra(name, Long.MIN_VALUE);
        return value != Long.MIN_VALUE ? value : intent.getIntExtra(name, 0);
    }

    private static WidgetController.Done finishLater(BroadcastReceiver.PendingResult result) {
        AtomicBoolean finished = new AtomicBoolean();
        WidgetController.Done finish = () -> {
            if (finished.compareAndSet(false, true)) result.finish();
        };
        new Handler(Looper.getMainLooper()).postDelayed(finish::run, ASYNC_BUDGET_MS);
        return finish;
    }
}
