package app.bookorbitpp.android.net;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.List;
import org.junit.Test;

public class ServerAddressTest {

    @Test
    public void normalizesToAnOrigin() {
        assertEquals("https://books.example.com", ServerAddress.normalize("  HTTPS://Books.Example.com:443/library?x=1 "));
        assertEquals("http://192.168.1.20:3000", ServerAddress.normalize("http://192.168.1.20:3000/"));
        assertEquals("http://nas.local", ServerAddress.normalize("http://nas.local:80"));
        assertNull(ServerAddress.normalize("ftp://books.example.com"));
        assertNull(ServerAddress.normalize("   "));
        assertNull(ServerAddress.normalize(null));
    }

    @Test
    public void triesHttpsThenHttpWhenNoSchemeWasTyped() {
        assertEquals(
            Arrays.asList("https://192.168.1.20:3000", "http://192.168.1.20:3000"),
            ServerAddress.candidates("192.168.1.20:3000")
        );
        assertEquals(Arrays.asList("https://books.example.com", "http://books.example.com"), ServerAddress.candidates("//books.example.com/"));
    }

    @Test
    public void respectsATypedScheme() {
        assertEquals(List.of("http://books.example.com"), ServerAddress.candidates("http://books.example.com"));
        assertTrue(ServerAddress.candidates("gopher://books.example.com").isEmpty());
        assertTrue(ServerAddress.candidates("").isEmpty());
        assertTrue(ServerAddress.candidates("bad host name").isEmpty());
    }
}
