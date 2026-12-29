package app.bookorbitpp.android.update;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class UpdateFilesTest {

    private static final String OLD = "a".repeat(64);
    private static final String NEW = "b".repeat(64);

    @Rule
    public TemporaryFolder folder = new TemporaryFolder();

    @Test
    public void keepsOneVersionAndNoticesACheckedPackage() throws IOException {
        UpdateFiles files = new UpdateFiles(folder.getRoot());
        assertNull(files.readyDigest());
        assertTrue(files.partial(OLD).createNewFile());
        assertNull(files.readyDigest());
        assertTrue(files.ready(OLD).createNewFile());
        assertEquals(OLD, files.readyDigest());

        assertTrue(files.partial(NEW).createNewFile());
        files.keepOnly(NEW);
        assertNull(files.readyDigest());
        assertTrue(files.partial(NEW).exists());
        files.discard(NEW);
        assertFalse(files.partial(NEW).exists());
    }

    @Test
    public void digestsWhatItCopies() throws IOException {
        File file = folder.newFile();
        byte[] bytes = "abc".getBytes(StandardCharsets.UTF_8);
        Files.write(file.toPath(), bytes);
        String expected = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
        ByteArrayOutputStream copy = new ByteArrayOutputStream();
        assertEquals(expected, Sha256.of(file));
        assertEquals(expected, Sha256.copy(file, copy));
        assertArrayEquals(bytes, copy.toByteArray());
    }

    @Test
    public void refusesADescriptionThatCouldLeaveTheFolderOrTheRoute() {
        assertThrows(IllegalArgumentException.class, () -> new UpdateSpec(2, "1", 1, "../" + "a".repeat(61)));
        assertThrows(IllegalArgumentException.class, () -> new UpdateSpec(0, "1", 1, NEW));
        assertThrows(IllegalArgumentException.class, () -> new UpdateSpec(2, "1", 0, NEW));
        assertThrows(IllegalArgumentException.class, () -> new UpdateSpec(2, "", 1, NEW));
    }
}
