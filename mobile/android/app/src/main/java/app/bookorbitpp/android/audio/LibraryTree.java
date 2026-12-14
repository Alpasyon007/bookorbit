package app.bookorbitpp.android.audio;

import androidx.annotation.Nullable;
import java.io.UnsupportedEncodingException;
import java.net.URLEncoder;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** The Android Auto library: a root with Continue listening and Downloaded, each a list of playable books. */
final class LibraryTree {

    static final String ROOT = "root";
    static final String CONTINUE = "continue";
    static final String DOWNLOADED = "downloaded";
    private static final String BOOK_PREFIX = "book:";

    /** A playable book; {@code progress} is 0 to 1, or null when unknown. */
    record Book(long bookId, String title, List<String> authors, @Nullable String coverPath, @Nullable Double progress) {
        Book {
            authors = List.copyOf(authors);
        }

        String mediaId() {
            return bookMediaId(bookId);
        }

        String authorLine() {
            return String.join(", ", authors);
        }
    }

    private LibraryTree() {}

    /** Continue listening needs the server, so it is left out while offline. */
    static List<String> rootChildren(boolean online) {
        return online ? List.of(CONTINUE, DOWNLOADED) : List.of(DOWNLOADED);
    }

    static boolean isCategory(String mediaId) {
        return CONTINUE.equals(mediaId) || DOWNLOADED.equals(mediaId);
    }

    static String bookMediaId(long bookId) {
        return BOOK_PREFIX + bookId;
    }

    /** The book id of a {@code book:<id>} media id, or -1. */
    static long bookId(@Nullable String mediaId) {
        if (mediaId == null || !mediaId.startsWith(BOOK_PREFIX)) return -1;
        try {
            long id = Long.parseLong(mediaId.substring(BOOK_PREFIX.length()));
            return id > 0 ? id : -1;
        } catch (NumberFormatException invalid) {
            return -1;
        }
    }

    /** One entry per book, first one wins, books without an id or title left out. */
    static List<Book> playable(List<Book> books, int limit) {
        List<Book> kept = new ArrayList<>();
        Set<Long> seen = new HashSet<>();
        for (Book book : books) {
            if (kept.size() >= limit) break;
            if (book.bookId() <= 0 || book.title() == null || book.title().isBlank() || !seen.add(book.bookId())) continue;
            kept.add(book);
        }
        return kept;
    }

    /** A voice search ("play ... on BookOrbit++"): an exact title, then a title containing the words, then an author; null for none. */
    @Nullable
    static Book match(List<Book> books, @Nullable String query) {
        if (query == null || query.isBlank()) return null;
        String wanted = query.trim().toLowerCase(Locale.ROOT);
        for (Book book : books) {
            if (book.title().trim().toLowerCase(Locale.ROOT).equals(wanted)) return book;
        }
        for (Book book : books) {
            if (book.title().toLowerCase(Locale.ROOT).contains(wanted)) return book;
        }
        for (Book book : books) {
            if (book.authorLine().toLowerCase(Locale.ROOT).contains(wanted)) return book;
        }
        return null;
    }

    /** The cover path the web client asks for, so a downloaded cover is found by it. */
    @Nullable
    static String coverPath(long bookId, boolean hasCover, @Nullable String coverVersion) {
        if (!hasCover) return null;
        String path = "/api/v1/books/" + bookId + "/cover?size=display";
        return coverVersion == null || coverVersion.isEmpty() ? path : path + "&t=" + encode(coverVersion);
    }

    /** A reading progress from the server (0 to 100) as Android Auto's completion fraction. */
    @Nullable
    static Double completion(@Nullable Double percentage) {
        if (percentage == null || percentage.isNaN() || percentage <= 0) return null;
        return Math.min(1.0, percentage / 100.0);
    }

    private static String encode(String value) {
        try {
            return URLEncoder.encode(value, "UTF-8");
        } catch (UnsupportedEncodingException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
