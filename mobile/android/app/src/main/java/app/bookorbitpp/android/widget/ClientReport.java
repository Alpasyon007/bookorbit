package app.bookorbitpp.android.widget;

import androidx.annotation.Nullable;
import java.util.List;

/** Checks a book the web client reports through {@code BookOrbitWidget.update} and turns it into a {@link WidgetBook}. */
final class ClientReport {

    private ClientReport() {}

    /** Why the report is refused, or null when it is usable. */
    @Nullable
    static String problem(long bookId, @Nullable String kind, @Nullable String readRoute, @Nullable Double progress, long listenBookId) {
        if (bookId <= 0) return "bookId must be a positive integer";
        if (!WidgetRoutes.isKind(kind)) return "kind must be ebook, pdf, comic or audiobook";
        if (!WidgetRoutes.isClientRoute(readRoute)) return "readRoute must be a client route starting with /";
        if (progress != null && (progress.isNaN() || progress < 0 || progress > 1)) return "progress must be between 0 and 1";
        if (listenBookId < 0) return "listenBookId must be a positive integer or null";
        return null;
    }

    /** Call after {@link #problem} returned null. A cover path that is not a same-origin API path is dropped. */
    static WidgetBook toBook(
        long bookId,
        @Nullable String title,
        @Nullable List<String> authors,
        @Nullable Double progress,
        @Nullable String coverPath,
        String kind,
        String readRoute,
        long listenBookId
    ) {
        return new WidgetBook(
            bookId,
            title,
            CurrentlyReading.joinAuthors(authors),
            progress == null ? 0 : progress,
            progress != null,
            coverPath,
            kind,
            readRoute,
            listenBookId
        );
    }
}
