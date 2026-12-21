package app.bookorbitpp.android.widget;

import androidx.annotation.Nullable;
import java.util.List;

/** One book of the dashboard's currently-reading widget, as the home-screen widget shows it. */
final class CurrentlyReading {

    /** The request the web dashboard makes: since 3.13 the single-widget routes answer only the official apps. */
    static final String PATH = "/api/v1/dashboard/widgets/batch";
    static final String WIDGET = "currently-reading";
    static final String BODY = "{\"widgets\":[\"" + WIDGET + "\"]}";

    private CurrentlyReading() {}

    /**
     * File ids of 0 mean none. An audio primary file opens the audiobook view; otherwise the best
     * readable file opens its reader, so tapping the book resumes it without starting audio.
     */
    static WidgetBook toWidgetBook(
        long bookId,
        @Nullable String title,
        List<String> authors,
        double percentage,
        boolean hasCover,
        long fileId,
        @Nullable String fileFormat,
        long readFileId,
        @Nullable String readFileFormat,
        boolean hasAudio
    ) {
        String kind;
        String route;
        if (fileId > 0 && WidgetBook.KIND_AUDIOBOOK.equals(WidgetRoutes.kindForFormat(fileFormat))) {
            kind = WidgetBook.KIND_AUDIOBOOK;
            route = WidgetRoutes.readerRoute(bookId, fileId, fileFormat);
        } else if (readFileId > 0) {
            kind = WidgetRoutes.kindForFormat(readFileFormat);
            route = WidgetRoutes.readerRoute(bookId, readFileId, readFileFormat);
        } else if (fileId > 0) {
            kind = WidgetRoutes.kindForFormat(fileFormat);
            route = WidgetRoutes.readerRoute(bookId, fileId, fileFormat);
        } else {
            kind = WidgetBook.KIND_EBOOK;
            route = WidgetRoutes.bookRoute(bookId);
        }
        return new WidgetBook(
            bookId,
            title,
            joinAuthors(authors),
            percentage / 100.0,
            true,
            hasCover ? WidgetRoutes.thumbnailPath(bookId) : null,
            kind,
            route,
            hasAudio ? bookId : 0
        );
    }

    @Nullable
    static String joinAuthors(@Nullable List<String> authors) {
        if (authors == null) return null;
        StringBuilder line = new StringBuilder();
        for (String author : authors) {
            if (author == null || author.trim().isEmpty()) continue;
            if (line.length() > 0) line.append(", ");
            line.append(author.trim());
        }
        return line.length() == 0 ? null : line.toString();
    }
}
