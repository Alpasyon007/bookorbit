package app.bookorbitpp.android;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class FileNamesTest {

    @Test
    public void dropsDirectoriesAndReservedCharacters() {
        assertEquals("evil.epub", FileNames.sanitize("../../data/evil.epub", "x"));
        assertEquals("a_b_c.pdf", FileNames.sanitize("a:b?c.pdf", "x"));
        assertEquals("x", FileNames.sanitize(" .. ", "x"));
        assertEquals("x", FileNames.sanitize(null, "x"));
    }

    @Test
    public void shortensLongNamesButKeepsTheExtension() {
        String name = FileNames.sanitize("a".repeat(300) + ".Epub", "x");
        assertTrue(name.length() <= 120);
        assertTrue(name.endsWith(".Epub"));
    }

    @Test
    public void readsContentDispositionPreferringUtf8() {
        assertEquals("Dune – Part 1.epub", FileNames.fromContentDisposition("attachment; filename=\"Dune.epub\"; filename*=UTF-8''Dune%20%E2%80%93%20Part%201.epub"));
        assertEquals("plain name.pdf", FileNames.fromContentDisposition("attachment; filename=\"plain name.pdf\""));
        assertEquals("bare.cbz", FileNames.fromContentDisposition("attachment; filename=bare.cbz"));
        assertEquals("a+b.zip", FileNames.fromContentDisposition("attachment; filename*=UTF-8''a+b.zip"));
        assertNull(FileNames.fromContentDisposition("inline"));
        assertNull(FileNames.fromContentDisposition(null));
    }

    @Test
    public void extensionIsLowerCaseWithoutTheDot() {
        assertEquals("m4b", FileNames.extension("Book.M4B"));
        assertEquals("", FileNames.extension(".hidden"));
        assertEquals("", FileNames.extension("noext"));
    }
}
