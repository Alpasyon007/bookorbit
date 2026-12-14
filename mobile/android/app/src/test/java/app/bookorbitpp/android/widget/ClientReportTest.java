package app.bookorbitpp.android.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;

import java.util.Arrays;
import org.junit.Test;

public class ClientReportTest {

    @Test
    public void acceptsAWellFormedReport() {
        assertNull(ClientReport.problem(2, "ebook", "/read/2/2?format=epub", 0.5, 0));
        assertNull(ClientReport.problem(2, "audiobook", "/read/2/3?format=mp3", null, 2));
    }

    @Test
    public void refusesBadIdsKindsRoutesAndProgress() {
        assertNotNull(ClientReport.problem(0, "ebook", "/book/2", 0.5, 0));
        assertNotNull(ClientReport.problem(2, "magazine", "/book/2", 0.5, 0));
        assertNotNull(ClientReport.problem(2, null, "/book/2", 0.5, 0));
        assertNotNull(ClientReport.problem(2, "ebook", "https://evil.example", 0.5, 0));
        assertNotNull(ClientReport.problem(2, "ebook", "/api/v1/books/2", 0.5, 0));
        assertNotNull(ClientReport.problem(2, "ebook", "/book/2", 1.5, 0));
        assertNotNull(ClientReport.problem(2, "ebook", "/book/2", Double.NaN, 0));
        assertNotNull(ClientReport.problem(2, "ebook", "/book/2", 0.5, -1));
    }

    @Test
    public void buildsTheBookAndDropsAForeignCover() {
        WidgetBook book = ClientReport.toBook(2, "  Title ", Arrays.asList("A", "B"), null, "https://evil.example/c.jpg", "pdf", "/read/2/4?format=pdf", 0);

        assertEquals("Title", book.title);
        assertEquals("A, B", book.authors);
        assertFalse(book.progressKnown);
        assertNull(book.coverPath);
        assertEquals(WidgetBook.KIND_PDF, book.kind);
        assertEquals("/read/2/4?format=pdf", book.readRoute);
    }
}
