package app.bookorbitpp.android.offline;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class OfflineUrlsTest {

    @Test
    public void sortsQueryParametersByName() {
        assertEquals("/api/v1/books/12/cover?size=display&t=abc", OfflineUrls.canonical("/api/v1/books/12/cover?t=abc&size=display"));
        assertEquals("/api/v1/reading-progress?fileId=7", OfflineUrls.canonical("/api/v1/reading-progress?fileId=7"));
    }

    @Test
    public void keepsTheOrderOfRepeatedNames() {
        assertEquals("/api/x?a=2&a=1&b=0", OfflineUrls.canonical("/api/x?b=0&a=2&a=1"));
    }

    @Test
    public void dropsEmptyQueriesFragmentsAndOrigins() {
        assertEquals("/api/v1/books/1", OfflineUrls.canonical("/api/v1/books/1?"));
        assertEquals("/api/v1/books/1", OfflineUrls.canonical("/api/v1/books/1#top"));
        assertEquals("/api/v1/books/1?a=1", OfflineUrls.canonical("/api/v1/books/1?&a=1&"));
        assertEquals("/api/v1/books/1?a=1", OfflineUrls.canonical("http://localhost/api/v1/books/1?a=1"));
        assertEquals("/api/x?next=http://a/b", OfflineUrls.canonical("/api/x?next=http://a/b"));
        assertNull(OfflineUrls.canonical(null));
        assertNull(OfflineUrls.canonical(""));
    }

    @Test
    public void coverKeyIgnoresTheCacheBuster() {
        String stored = OfflineUrls.canonical("/api/v1/books/12/cover?size=display&t=v1");
        String requested = OfflineUrls.canonical("/api/v1/books/12/cover?t=v2&size=display");
        assertEquals("/api/v1/books/12/cover?size=display", OfflineUrls.coverKey(stored));
        assertEquals(OfflineUrls.coverKey(stored), OfflineUrls.coverKey(requested));
        assertEquals("/api/v1/books/12/cover", OfflineUrls.coverKey("/api/v1/books/12/cover?t=v1"));
        assertNotEquals(OfflineUrls.coverKey("/api/v1/books/12/cover?size=thumbnail"), OfflineUrls.coverKey(stored));
    }

    @Test
    public void onlyBookCoversHaveACoverKey() {
        assertNull(OfflineUrls.coverKey("/api/v1/books/12?t=1"));
        assertNull(OfflineUrls.coverKey("/api/v1/books/files/12/serve"));
        assertNull(OfflineUrls.coverKey("/api/v1/authors/3/cover?t=1"));
        assertNull(OfflineUrls.coverKey(null));
    }

    @Test
    public void namesFilesBySha1() {
        assertEquals("a9993e364706816aba3e25717850c26c9cd0d89d", OfflineUrls.sha1Hex("abc"));
        assertEquals(40, OfflinePaths.fileName("/api/v1/books/1").length());
    }

    @Test
    public void makesSafeFolderNames() {
        assertEquals("3f2a-uuid_1", OfflineUrls.safeName("3f2a-uuid_1"));
        String jobFolder = OfflineUrls.safeName("12:34");
        assertTrue(jobFolder.startsWith("12_34-"));
        assertNotEquals(jobFolder, OfflineUrls.safeName("12_34"));
        assertTrue(OfflineUrls.safeName("..").matches("[A-Za-z0-9._-]+"));
        assertTrue(OfflineUrls.safeName("../../etc").matches("[A-Za-z0-9._-]+"));
        assertTrue(OfflineUrls.safeName("").length() > 0);
    }
}
