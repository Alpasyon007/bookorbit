package app.bookorbitpp.android.widget;

import androidx.annotation.Nullable;

/** The book the widget shows. Immutable. */
final class WidgetBook {

    static final String KIND_EBOOK = "ebook";
    static final String KIND_PDF = "pdf";
    static final String KIND_COMIC = "comic";
    static final String KIND_AUDIOBOOK = "audiobook";

    final long bookId;

    @Nullable
    final String title;

    /** Display line, names joined; null when the book has none. */
    @Nullable
    final String authors;

    /** 0..1, meaningful only when {@link #progressKnown}. */
    final double progress;
    final boolean progressKnown;

    /** Same-origin API path of the cover, or null when the book has none. */
    @Nullable
    final String coverPath;

    final String kind;

    /** Client route that opens the book where it was left, starting with {@code /}. */
    final String readRoute;

    /** The book Listen plays, 0 when the book has no audio. */
    final long listenBookId;

    WidgetBook(
        long bookId,
        @Nullable String title,
        @Nullable String authors,
        double progress,
        boolean progressKnown,
        @Nullable String coverPath,
        String kind,
        String readRoute,
        long listenBookId
    ) {
        this.bookId = bookId;
        this.title = blankToNull(title);
        this.authors = blankToNull(authors);
        this.progress = progressKnown ? clamp(progress) : 0;
        this.progressKnown = progressKnown;
        this.coverPath = WidgetRoutes.isApiPath(coverPath) ? coverPath : null;
        this.kind = WidgetRoutes.isKind(kind) ? kind : KIND_EBOOK;
        this.readRoute = WidgetRoutes.isClientRoute(readRoute) ? readRoute : WidgetRoutes.bookRoute(bookId);
        this.listenBookId = Math.max(0, listenBookId);
    }

    WidgetBook withProgress(double value, boolean known) {
        return new WidgetBook(bookId, title, authors, value, known, coverPath, kind, readRoute, listenBookId);
    }

    WidgetBook withDetails(@Nullable String newTitle, @Nullable String newAuthors, @Nullable String newCoverPath, long newListenBookId) {
        return new WidgetBook(bookId, newTitle, newAuthors, progress, progressKnown, newCoverPath, kind, readRoute, newListenBookId);
    }

    WidgetBook withRoute(String newKind, String newRoute) {
        return new WidgetBook(bookId, title, authors, progress, progressKnown, coverPath, newKind, newRoute, listenBookId);
    }

    /** Whole percent for display, never 100 before the end. */
    int percent() {
        if (!progressKnown) return 0;
        int rounded = (int) Math.round(progress * 100);
        return rounded == 100 && progress < 1 ? 99 : rounded;
    }

    static double clamp(double value) {
        if (Double.isNaN(value) || value < 0) return 0;
        return Math.min(value, 1);
    }

    @Nullable
    private static String blankToNull(@Nullable String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
