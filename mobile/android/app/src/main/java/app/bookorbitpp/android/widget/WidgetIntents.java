package app.bookorbitpp.android.widget;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.view.KeyEvent;
import androidx.annotation.Nullable;
import app.bookorbitpp.android.MainActivity;
import app.bookorbitpp.android.audio.PlaybackService;

/** What the widget's taps send: a route for {@link MainActivity}, or a play or pause for the audio engine. */
public final class WidgetIntents {

    /** A client route such as {@code /read/2/2?format=epub}, loaded at the app origin. */
    public static final String EXTRA_ROUTE = "app.bookorbitpp.android.extra.ROUTE";

    static final String ACTION_OPEN_ROUTE = "app.bookorbitpp.android.action.OPEN_ROUTE";
    static final String ACTION_PLAY_BOOK = "app.bookorbitpp.android.action.PLAY_BOOK";
    static final String EXTRA_BOOK_ID = "bookId";

    private static final int REQUEST_OPEN = 1;
    private static final int REQUEST_RESUME = 2;
    private static final int REQUEST_PLAY = 3;
    private static final int REQUEST_PAUSE = 4;

    private WidgetIntents() {}

    /**
     * The client route an intent asks {@link MainActivity} to open, or null. Any app can start the
     * activity, so only a relative client route is accepted; Recents relaunches a task with its first
     * intent, which must not reopen the book again.
     */
    @Nullable
    public static String route(@Nullable Intent intent) {
        if (intent == null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return null;
        try {
            String route = intent.getStringExtra(EXTRA_ROUTE);
            return WidgetRoutes.isClientRoute(route) ? route : null;
        } catch (RuntimeException unreadable) {
            return null;
        }
    }

    static PendingIntent open(Context context, String route) {
        return activity(context, REQUEST_OPEN, route);
    }

    static PendingIntent resume(Context context, String route) {
        return activity(context, REQUEST_RESUME, route);
    }

    /** Starts the book's audio without opening the app. */
    static PendingIntent play(Context context, long bookId) {
        Intent intent = new Intent(context, PlaybackService.class).setAction(ACTION_PLAY_BOOK).putExtra(EXTRA_BOOK_ID, bookId);
        return PendingIntent.getForegroundService(context, REQUEST_PLAY, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** A media pause key for the session, the same as headphones send; the service is already in the foreground while it plays. */
    static PendingIntent pause(Context context) {
        Intent intent = new Intent(Intent.ACTION_MEDIA_BUTTON)
            .setClass(context, PlaybackService.class)
            .putExtra(Intent.EXTRA_KEY_EVENT, new KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_MEDIA_PAUSE));
        return PendingIntent.getService(context, REQUEST_PAUSE, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent activity(Context context, int requestCode, String route) {
        Intent intent = new Intent(context, MainActivity.class)
            .setAction(ACTION_OPEN_ROUTE)
            .putExtra(EXTRA_ROUTE, route)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(context, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
