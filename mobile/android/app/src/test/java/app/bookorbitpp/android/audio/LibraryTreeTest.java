package app.bookorbitpp.android.audio;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.List;
import org.junit.Test;

public class LibraryTreeTest {

    private static LibraryTree.Book book(long id, String title) {
        return new LibraryTree.Book(id, title, List.of("Ann Author", "Bo Writer"), null, null);
    }

    @Test
    public void continueListeningNeedsTheServer() {
        assertEquals(List.of(LibraryTree.CONTINUE, LibraryTree.DOWNLOADED), LibraryTree.rootChildren(true));
        assertEquals(List.of(LibraryTree.DOWNLOADED), LibraryTree.rootChildren(false));
        assertTrue(LibraryTree.isCategory(LibraryTree.CONTINUE));
        assertFalse(LibraryTree.isCategory(LibraryTree.ROOT));
        assertFalse(LibraryTree.isCategory("book:1"));
    }

    @Test
    public void booksAreAddressedByMediaId() {
        assertEquals("book:12", LibraryTree.bookMediaId(12));
        assertEquals(12, LibraryTree.bookId("book:12"));
        assertEquals(-1, LibraryTree.bookId("book:"));
        assertEquals(-1, LibraryTree.bookId("book:-3"));
        assertEquals(-1, LibraryTree.bookId("book:x"));
        assertEquals(-1, LibraryTree.bookId("continue"));
        assertEquals(-1, LibraryTree.bookId(null));
    }

    @Test
    public void listsKeepOneEntryPerPlayableBookUpToTheLimit() {
        List<LibraryTree.Book> listed = LibraryTree.playable(
            List.of(book(1, "One"), book(1, "One again"), book(0, "No id"), book(2, " "), book(3, "Three"), book(4, "Four")),
            2
        );
        assertEquals(2, listed.size());
        assertEquals("One", listed.get(0).title());
        assertEquals(3, listed.get(1).bookId());
        assertEquals("book:3", listed.get(1).mediaId());
        assertEquals("Ann Author, Bo Writer", listed.get(1).authorLine());
    }

    @Test
    public void coversUseTheWebClientsPath() {
        assertNull(LibraryTree.coverPath(5, false, "v1"));
        assertEquals("/api/v1/books/5/cover?size=display", LibraryTree.coverPath(5, true, null));
        assertEquals("/api/v1/books/5/cover?size=display&t=2026-01-01+10%3A00", LibraryTree.coverPath(5, true, "2026-01-01 10:00"));
    }

    @Test
    public void voiceSearchPrefersAnExactTitleThenAPartOfOneThenAnAuthor() {
        List<LibraryTree.Book> books = List.of(
            book(1, "The Hobbit Companion"),
            book(2, "The Hobbit"),
            new LibraryTree.Book(3, "Dune", List.of("Frank Herbert"), null, null)
        );
        assertEquals(2, LibraryTree.match(books, " the hobbit ").bookId());
        assertEquals(1, LibraryTree.match(books, "companion").bookId());
        assertEquals(3, LibraryTree.match(books, "herbert").bookId());
        assertNull(LibraryTree.match(books, "nothing like it"));
        assertNull(LibraryTree.match(books, " "));
    }

    @Test
    public void progressBecomesACompletionFraction() {
        assertNull(LibraryTree.completion(null));
        assertNull(LibraryTree.completion(0.0));
        assertEquals(0.25, LibraryTree.completion(25.0), 1e-9);
        assertEquals(1.0, LibraryTree.completion(140.0), 1e-9);
    }
}
