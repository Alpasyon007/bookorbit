package app.bookorbitpp.android.widget;

import androidx.annotation.Nullable;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/** Client routes and API paths the widget hands on, and what kind of book a file format makes. */
final class WidgetRoutes {

    static final String HOME = "/";

    private static final int MAX_LENGTH = 2048;
    private static final Pattern FORMAT = Pattern.compile("^[a-z0-9]{1,16}$");
    private static final Set<String> AUDIO = new HashSet<>(Arrays.asList("m4b", "mp3", "m4a", "opus", "ogg", "flac"));
    private static final Set<String> COMIC = new HashSet<>(Arrays.asList("cbz", "cbr", "cb7", "cbx", "djvu"));

    private WidgetRoutes() {}

    /**
     * A path inside the bundled client, safe to append to the app origin. Two leading slashes or a
     * backslash would let a browser read the rest as another host, and {@code /api} paths are not
     * pages: the app sends a page load there to the server.
     */
    static boolean isClientRoute(@Nullable String route) {
        if (route == null || route.isEmpty() || route.length() > MAX_LENGTH || route.charAt(0) != '/') return false;
        if (route.length() > 1 && route.charAt(1) == '/') return false;
        if (!plain(route)) return false;
        String path = pathOf(route).toLowerCase(Locale.ROOT);
        return !path.equals("/api") && !path.startsWith("/api/");
    }

    /** A same-origin API path the widget may fetch, such as a cover. */
    static boolean isApiPath(@Nullable String path) {
        if (path == null || path.length() > MAX_LENGTH || !path.startsWith("/api/v1/")) return false;
        if (!plain(path)) return false;
        String bare = pathOf(path);
        return !bare.contains("//") && !bare.contains("/../") && !bare.endsWith("/..") && !bare.contains("/./");
    }

    static boolean isKind(@Nullable String kind) {
        return (
            WidgetBook.KIND_EBOOK.equals(kind) ||
            WidgetBook.KIND_PDF.equals(kind) ||
            WidgetBook.KIND_COMIC.equals(kind) ||
            WidgetBook.KIND_AUDIOBOOK.equals(kind)
        );
    }

    static String kindForFormat(@Nullable String format) {
        String normalized = format == null ? "" : format.toLowerCase(Locale.ROOT);
        if (AUDIO.contains(normalized)) return WidgetBook.KIND_AUDIOBOOK;
        if (normalized.equals("pdf")) return WidgetBook.KIND_PDF;
        if (COMIC.contains(normalized)) return WidgetBook.KIND_COMIC;
        return WidgetBook.KIND_EBOOK;
    }

    static String bookRoute(long bookId) {
        return bookId > 0 ? "/book/" + bookId : HOME;
    }

    /** The reader for one file, or the book's page when the file or its format is unknown. */
    static String readerRoute(long bookId, long fileId, @Nullable String format) {
        String normalized = format == null ? "" : format.toLowerCase(Locale.ROOT);
        if (bookId <= 0 || fileId <= 0 || !FORMAT.matcher(normalized).matches()) return bookRoute(bookId);
        return "/read/" + bookId + "/" + fileId + "?format=" + normalized;
    }

    /** Covers the offline store keeps: the display size, without the cache-busting version. */
    static String storedCoverPath(long bookId) {
        return "/api/v1/books/" + bookId + "/cover?size=display";
    }

    static String thumbnailPath(long bookId) {
        return "/api/v1/books/" + bookId + "/thumbnail";
    }

    private static boolean plain(String value) {
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c <= ' ' || c == 0x7f || c == '\\') return false;
        }
        return true;
    }

    private static String pathOf(String route) {
        int end = route.length();
        int query = route.indexOf('?');
        if (query >= 0) end = query;
        int hash = route.indexOf('#');
        if (hash >= 0 && hash < end) end = hash;
        return route.substring(0, end);
    }
}
