package app.bookorbitpp.android.widget;

import android.content.Context;
import android.content.SharedPreferences;

/** The last good widget state, kept so the widget still shows the book with the app closed and the server away. */
final class WidgetStore {

    private static final String PREFS = "bookorbitpp_widget";
    private static final String BOOK_ID = "bookId";
    private static final String TITLE = "title";
    private static final String AUTHORS = "authors";
    private static final String PROGRESS = "progress";
    private static final String PROGRESS_KNOWN = "progressKnown";
    private static final String COVER_PATH = "coverPath";
    private static final String KIND = "kind";
    private static final String READ_ROUTE = "readRoute";
    private static final String LISTEN_BOOK_ID = "listenBookId";
    private static final String LOCAL_AT = "localAt";
    private static final String SERVER_AT = "serverAt";
    private static final String PLAYING_BOOK_ID = "playingBookId";
    private static final String PLAYING_AT = "playingAt";
    private static final String INSTANCE_ID = "instanceId";
    private static final String REFRESHED_AT = "refreshAttemptAt";

    private final SharedPreferences prefs;

    WidgetStore(Context context) {
        prefs = context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    WidgetState load() {
        long bookId = prefs.getLong(BOOK_ID, 0);
        WidgetBook book = bookId <= 0
            ? null
            : new WidgetBook(
                bookId,
                prefs.getString(TITLE, null),
                prefs.getString(AUTHORS, null),
                prefs.getFloat(PROGRESS, 0f),
                prefs.getBoolean(PROGRESS_KNOWN, false),
                prefs.getString(COVER_PATH, null),
                prefs.getString(KIND, WidgetBook.KIND_EBOOK),
                prefs.getString(READ_ROUTE, null),
                prefs.getLong(LISTEN_BOOK_ID, 0)
            );
        return new WidgetState(
            book,
            prefs.getLong(LOCAL_AT, 0),
            prefs.getLong(SERVER_AT, 0),
            prefs.getLong(PLAYING_BOOK_ID, 0),
            prefs.getLong(PLAYING_AT, 0),
            prefs.getString(INSTANCE_ID, null)
        );
    }

    void save(WidgetState state) {
        SharedPreferences.Editor editor = prefs.edit();
        WidgetBook book = state.book;
        if (book == null) {
            editor.remove(BOOK_ID).remove(TITLE).remove(AUTHORS).remove(PROGRESS).remove(PROGRESS_KNOWN);
            editor.remove(COVER_PATH).remove(KIND).remove(READ_ROUTE).remove(LISTEN_BOOK_ID);
        } else {
            editor.putLong(BOOK_ID, book.bookId);
            editor.putString(TITLE, book.title);
            editor.putString(AUTHORS, book.authors);
            editor.putFloat(PROGRESS, (float) book.progress);
            editor.putBoolean(PROGRESS_KNOWN, book.progressKnown);
            editor.putString(COVER_PATH, book.coverPath);
            editor.putString(KIND, book.kind);
            editor.putString(READ_ROUTE, book.readRoute);
            editor.putLong(LISTEN_BOOK_ID, book.listenBookId);
        }
        editor.putLong(LOCAL_AT, state.localAt);
        editor.putLong(SERVER_AT, state.serverAt);
        editor.putLong(PLAYING_BOOK_ID, state.playingBookId);
        editor.putLong(PLAYING_AT, state.playingAt);
        editor.putString(INSTANCE_ID, state.instanceId);
        editor.apply();
    }

    long refreshAttemptAt() {
        return prefs.getLong(REFRESHED_AT, 0);
    }

    void setRefreshAttemptAt(long at) {
        prefs.edit().putLong(REFRESHED_AT, at).apply();
    }
}
