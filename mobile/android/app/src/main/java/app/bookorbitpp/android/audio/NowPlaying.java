package app.bookorbitpp.android.audio;

import android.content.Context;
import android.content.Intent;

/** The package-local broadcast the home-screen widget follows (architecture notes, "Widget <-> engine"). */
final class NowPlaying {

    static final String ACTION = "app.bookorbitpp.android.NOW_PLAYING_CHANGED";

    private NowPlaying() {}

    /** {@code durationMs} is the whole book's, 0 while a track's length is unknown. */
    static void send(Context context, PlayerSpec book, boolean playing, long positionMs, long durationMs) {
        Intent intent = new Intent(ACTION)
            .setPackage(context.getPackageName())
            .putExtra("bookId", book.bookId())
            .putExtra("title", book.title())
            .putExtra("author", book.authorLine())
            .putExtra("playing", playing)
            .putExtra("positionMs", positionMs)
            .putExtra("durationMs", durationMs)
            .putExtra("coverPath", book.coverPath());
        context.sendBroadcast(intent);
    }
}
