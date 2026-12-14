package app.bookorbitpp.android.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class WidgetRoutesTest {

    @Test
    public void acceptsRelativeClientRoutes() {
        assertTrue(WidgetRoutes.isClientRoute("/"));
        assertTrue(WidgetRoutes.isClientRoute("/book/2"));
        assertTrue(WidgetRoutes.isClientRoute("/read/2/2?format=mp3"));
        assertTrue(WidgetRoutes.isClientRoute("/read/2/7?format=epub#top"));
        assertTrue(WidgetRoutes.isClientRoute("/apis"));
    }

    @Test
    public void refusesAnythingThatCouldLeaveTheApp() {
        assertFalse(WidgetRoutes.isClientRoute(null));
        assertFalse(WidgetRoutes.isClientRoute(""));
        assertFalse(WidgetRoutes.isClientRoute("book/2"));
        assertFalse(WidgetRoutes.isClientRoute("//evil.example/book"));
        assertFalse(WidgetRoutes.isClientRoute("/\\evil.example"));
        assertFalse(WidgetRoutes.isClientRoute("https://evil.example/"));
        assertFalse(WidgetRoutes.isClientRoute("javascript:alert(1)"));
        assertFalse(WidgetRoutes.isClientRoute("/book/2 x"));
        assertFalse(WidgetRoutes.isClientRoute("/book/2\n"));
        assertFalse(WidgetRoutes.isClientRoute("/book/\t2"));
    }

    @Test
    public void refusesApiPathsAsPages() {
        assertFalse(WidgetRoutes.isClientRoute("/api"));
        assertFalse(WidgetRoutes.isClientRoute("/api/v1/auth/oidc/start"));
        assertFalse(WidgetRoutes.isClientRoute("/API/v1/books?x=1"));
        assertFalse(WidgetRoutes.isClientRoute("/api?x=1"));
    }

    @Test
    public void refusesOverlongRoutes() {
        StringBuilder route = new StringBuilder("/book/");
        while (route.length() <= 2048) route.append('1');
        assertFalse(WidgetRoutes.isClientRoute(route.toString()));
    }

    @Test
    public void acceptsOnlyPlainApiPathsForCovers() {
        assertTrue(WidgetRoutes.isApiPath("/api/v1/books/2/thumbnail?t=abc"));
        assertTrue(WidgetRoutes.isApiPath("/api/v1/books/2/cover?size=display&medium=audio"));
        assertFalse(WidgetRoutes.isApiPath(null));
        assertFalse(WidgetRoutes.isApiPath("/book/2"));
        assertFalse(WidgetRoutes.isApiPath("/api/v1/../admin"));
        assertFalse(WidgetRoutes.isApiPath("/api/v1/books/2/.."));
        assertFalse(WidgetRoutes.isApiPath("/api/v1//books"));
        assertFalse(WidgetRoutes.isApiPath("https://evil.example/api/v1/books/2/cover"));
        assertFalse(WidgetRoutes.isApiPath("/api/v1/books/2/cover\\x"));
    }

    @Test
    public void buildsReaderRoutesOnlyFromKnownParts() {
        assertEquals("/read/2/9?format=epub", WidgetRoutes.readerRoute(2, 9, "EPUB"));
        assertEquals("/read/4/5?format=m4b", WidgetRoutes.readerRoute(4, 5, "m4b"));
        assertEquals("/book/2", WidgetRoutes.readerRoute(2, 0, "epub"));
        assertEquals("/book/2", WidgetRoutes.readerRoute(2, 9, null));
        assertEquals("/book/2", WidgetRoutes.readerRoute(2, 9, "ep ub&x=1"));
        assertEquals("/", WidgetRoutes.bookRoute(0));
    }

    @Test
    public void namesTheKindOfEachFormat() {
        assertEquals(WidgetBook.KIND_AUDIOBOOK, WidgetRoutes.kindForFormat("M4B"));
        assertEquals(WidgetBook.KIND_AUDIOBOOK, WidgetRoutes.kindForFormat("flac"));
        assertEquals(WidgetBook.KIND_PDF, WidgetRoutes.kindForFormat("pdf"));
        assertEquals(WidgetBook.KIND_COMIC, WidgetRoutes.kindForFormat("cbz"));
        assertEquals(WidgetBook.KIND_COMIC, WidgetRoutes.kindForFormat("djvu"));
        assertEquals(WidgetBook.KIND_EBOOK, WidgetRoutes.kindForFormat("epub"));
        assertEquals(WidgetBook.KIND_EBOOK, WidgetRoutes.kindForFormat(null));
    }
}
