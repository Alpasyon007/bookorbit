package app.bookorbitpp.android.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import org.junit.Test;

public class CurrentlyReadingTest {

    @Test
    public void anAudioPrimaryBookOpensTheAudiobookView() {
        WidgetBook book = CurrentlyReading.toWidgetBook(3, "Dune", Collections.singletonList("Frank Herbert"), 42.5, true, 30, "m4b", 31, "epub", true);

        assertEquals(WidgetBook.KIND_AUDIOBOOK, book.kind);
        assertEquals("/read/3/30?format=m4b", book.readRoute);
        assertEquals(3, book.listenBookId);
        assertEquals(0.425, book.progress, 0.0001);
        assertTrue(book.progressKnown);
        assertEquals("/api/v1/books/3/thumbnail", book.coverPath);
    }

    @Test
    public void aReadableBookOpensItsBestReadableFile() {
        WidgetBook book = CurrentlyReading.toWidgetBook(4, "Title", Arrays.asList("A", " ", "B"), 10, false, 40, "pdf", 41, "epub", false);

        assertEquals(WidgetBook.KIND_EBOOK, book.kind);
        assertEquals("/read/4/41?format=epub", book.readRoute);
        assertEquals("A, B", book.authors);
        assertEquals(0, book.listenBookId);
        assertNull(book.coverPath);
    }

    @Test
    public void fallsBackToThePrimaryFileThenTheBookPage() {
        WidgetBook comic = CurrentlyReading.toWidgetBook(5, null, Collections.emptyList(), 0, false, 50, "cbz", 0, null, false);
        assertEquals("/read/5/50?format=cbz", comic.readRoute);
        assertEquals(WidgetBook.KIND_COMIC, comic.kind);

        WidgetBook noFile = CurrentlyReading.toWidgetBook(6, null, Collections.emptyList(), 0, false, 0, null, 0, null, false);
        assertEquals("/book/6", noFile.readRoute);
        assertEquals(WidgetBook.KIND_EBOOK, noFile.kind);
        assertNull(noFile.title);
        assertNull(noFile.authors);
    }

    @Test
    public void clampsProgressAndNeverShowsDoneEarly() {
        assertEquals(1, book(140).progress, 0.0001);
        assertEquals(0, book(-3).progress, 0.0001);
        assertEquals(99, book(99.7).percent());
        assertEquals(100, book(100).percent());
        assertEquals(42, book(42.4).percent());
    }

    private static WidgetBook book(double percentage) {
        return CurrentlyReading.toWidgetBook(7, null, Collections.emptyList(), percentage, false, 0, null, 0, null, false);
    }
}
