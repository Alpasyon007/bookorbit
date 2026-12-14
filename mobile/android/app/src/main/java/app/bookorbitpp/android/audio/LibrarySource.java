package app.bookorbitpp.android.audio;

import android.content.Context;
import app.bookorbitpp.android.offline.OfflineModule;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/** The books behind the car's lists: the server's Continue listening shelf and the finished audiobook downloads. Blocking. */
final class LibrarySource {

    static final int CONTINUE_LIMIT = 20;
    static final int DOWNLOADED_LIMIT = 50;
    private static final String CONTINUE_PATH = "/api/v1/dashboard/scrollers/continue-listening?limit=" + CONTINUE_LIMIT;
    private static final String AUDIOBOOK_KIND = "audiobook";

    private final Context context;
    private final ApiReader reader;

    LibrarySource(Context context, ApiReader reader) {
        this.context = context.getApplicationContext();
        this.reader = reader;
    }

    /** `DashboardScrollerResponse.books`; empty when the server does not answer. */
    List<LibraryTree.Book> continueListening() {
        JSONObject response = SpecParser.object(reader.json(CONTINUE_PATH, ApiReader.Order.NETWORK_ONLY));
        JSONArray cards = response == null ? null : response.optJSONArray("books");
        List<LibraryTree.Book> books = new ArrayList<>();
        if (cards == null) return books;
        for (int i = 0; i < cards.length(); i++) {
            JSONObject card = cards.optJSONObject(i);
            if (card == null) continue;
            long id = card.optLong("id", -1);
            books.add(
                new LibraryTree.Book(
                    id,
                    card.optString("title", ""),
                    SpecParser.strings(card.optJSONArray("authors")),
                    LibraryTree.coverPath(id, card.optBoolean("hasCover", false), SpecParser.optString(card, "coverVersion")),
                    LibraryTree.completion(SpecParser.optDouble(card, "readingProgress"))
                )
            );
        }
        return LibraryTree.playable(books, CONTINUE_LIMIT);
    }

    /** Finished audiobook downloads of the current server, described from their stored manifest and place. */
    List<LibraryTree.Book> downloaded() {
        List<LibraryTree.Book> books = new ArrayList<>();
        Set<Long> seen = new HashSet<>();
        for (OfflineModule.DownloadedBook download : OfflineModule.downloadedBooks(context, AUDIOBOOK_KIND)) {
            if (books.size() >= DOWNLOADED_LIMIT) break;
            long id = download.bookId();
            if (!seen.add(id)) continue;
            JSONObject manifest = SpecParser.object(reader.json(SpecParser.manifestPath(id), ApiReader.Order.STORED_ONLY));
            JSONObject book = manifest == null ? null : manifest.optJSONObject("book");
            JSONObject state = SpecParser.object(reader.json(SpecParser.statePath(id), ApiReader.Order.STORED_ONLY));
            String title = book == null ? download.title() : book.optString("title", download.title());
            books.add(
                new LibraryTree.Book(
                    id,
                    title,
                    book == null ? List.of() : SpecParser.strings(book.optJSONArray("authors")),
                    LibraryTree.coverPath(id, book == null || book.optBoolean("hasCover", true), null),
                    state == null ? null : LibraryTree.completion(SpecParser.optDouble(state, "percentage"))
                )
            );
        }
        return LibraryTree.playable(books, DOWNLOADED_LIMIT);
    }
}
