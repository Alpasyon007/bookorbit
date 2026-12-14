package app.bookorbitpp.android.net;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.util.Arrays;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class ByteRangeTest {

    @Rule
    public TemporaryFolder folder = new TemporaryFolder();

    @Test
    public void servesTheWholeFileWithoutAUsableHeader() {
        for (String header : new String[] { null, "", "items=0-1", "bytes=", "bytes=5", "bytes=0-1,4-5", "bytes=a-b", "bytes=9-3", "bytes=-" }) {
            ByteRange range = ByteRange.parse(header, 100);
            assertEquals(header, 200, range.status);
            assertEquals(0, range.start);
            assertEquals(100, range.count);
            assertNull(range.contentRange());
        }
    }

    @Test
    public void answersClosedOpenAndSuffixRanges() {
        assertRange(ByteRange.parse("bytes=10-19", 100), 10, 10, "bytes 10-19/100");
        assertRange(ByteRange.parse("Bytes = 90-", 100), 90, 10, "bytes 90-99/100");
        assertRange(ByteRange.parse("bytes=95-500", 100), 95, 5, "bytes 95-99/100");
        assertRange(ByteRange.parse("bytes=-30", 100), 70, 30, "bytes 70-99/100");
        assertRange(ByteRange.parse("bytes=-300", 100), 0, 100, "bytes 0-99/100");
        assertRange(ByteRange.parse("bytes=0-0", 1), 0, 1, "bytes 0-0/1");
    }

    @Test
    public void refusesRangesPastTheEnd() {
        for (String header : new String[] { "bytes=100-", "bytes=100-200", "bytes=-0" }) {
            ByteRange range = ByteRange.parse(header, 100);
            assertEquals(header, 416, range.status);
            assertEquals(0, range.count);
            assertEquals("bytes */100", range.contentRange());
        }
        assertEquals(416, ByteRange.parse("bytes=0-", 0).status);
        assertEquals(416, ByteRange.parse("bytes=-5", 0).status);
    }

    @Test
    public void readsExactlyTheSlice() throws IOException {
        byte[] content = new byte[300_000];
        for (int i = 0; i < content.length; i++) content[i] = (byte) (i * 31);
        File file = folder.newFile("book.epub");
        Files.write(file.toPath(), content);

        ByteRange range = ByteRange.parse("bytes=123456-200000", content.length);
        assertArrayEquals(Arrays.copyOfRange(content, 123456, 200001), read(range.open(file)));

        ByteRange whole = ByteRange.parse(null, content.length);
        assertArrayEquals(content, read(whole.open(file)));
    }

    private static void assertRange(ByteRange range, long start, long count, String contentRange) {
        assertEquals(206, range.status);
        assertEquals(start, range.start);
        assertEquals(count, range.count);
        assertEquals(contentRange, range.contentRange());
    }

    private static byte[] read(InputStream input) throws IOException {
        try (InputStream in = input) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[7000];
            int read;
            while ((read = in.read(buffer)) != -1) out.write(buffer, 0, read);
            assertEquals(-1, in.read());
            return out.toByteArray();
        }
    }
}
