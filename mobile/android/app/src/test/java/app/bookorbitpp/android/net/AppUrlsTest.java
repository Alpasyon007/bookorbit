package app.bookorbitpp.android.net;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class AppUrlsTest {

    private static final String APP = "http://localhost";
    private static final String SERVER = "https://books.example.com:8443";

    @Test
    public void recognisesOnlyTheAppOriginsApi() {
        assertTrue(AppUrls.isAppApiUrl("http://localhost/api/v1/books?page=2", APP));
        assertTrue(AppUrls.isAppApiUrl("http://LOCALHOST:80/api/v1/books", APP));
        assertTrue(AppUrls.isAppApiUrl("http://localhost/api", APP));
        assertFalse(AppUrls.isAppApiUrl("http://localhost/apis/v1", APP));
        assertFalse(AppUrls.isAppApiUrl("http://localhost/assets/index.js", APP));
        assertFalse(AppUrls.isAppApiUrl("https://localhost/api/v1/books", APP));
        assertFalse(AppUrls.isAppApiUrl("http://localhost:3000/api/v1/books", APP));
        assertFalse(AppUrls.isAppApiUrl(SERVER + "/api/v1/books", APP));
        assertFalse(AppUrls.isAppApiUrl(null, APP));
        assertFalse(AppUrls.isAppApiUrl("blob:http://localhost/123", APP));
    }

    @Test
    public void keepsTheRawPathAndQueryButNotTheFragment() {
        assertEquals("/api/v1/books?q=a%20b&tags=x|y", AppUrls.pathAndQuery("http://localhost/api/v1/books?q=a%20b&tags=x|y#top"));
        assertEquals("/", AppUrls.pathAndQuery("http://localhost"));
        assertEquals("/?x=1", AppUrls.pathAndQuery("http://localhost?x=1"));
        assertNull(AppUrls.pathAndQuery("not a url"));
    }

    @Test
    public void buildsServerUrls() {
        assertEquals(SERVER + "/api/v1/books", AppUrls.join(SERVER + "/", "/api/v1/books"));
        assertEquals(SERVER + "/api/v1/books", AppUrls.join(SERVER, "api/v1/books"));
        assertEquals(SERVER + "/api/v1/books/1/download?x=1", AppUrls.toServerUrl("http://localhost/api/v1/books/1/download?x=1", APP, SERVER));
        assertEquals("https://other.example/file", AppUrls.toServerUrl("https://other.example/file", APP, SERVER));
        assertEquals("http://localhost/assets/a.png", AppUrls.toServerUrl("http://localhost/assets/a.png", APP, SERVER));
        assertNull(AppUrls.toServerUrl("http://localhost/api/v1/books", APP, null));
    }

    @Test
    public void readsOrigins() {
        assertEquals("https://books.example.com", AppUrls.originOf("HTTPS://Books.Example.com:443/path?q#f"));
        assertEquals("http://192.168.1.5:3000", AppUrls.originOf("http://user:pw@192.168.1.5:3000/"));
        assertEquals("http://[::1]:8080", AppUrls.originOf("http://[::1]:8080/api"));
        assertNull(AppUrls.originOf("ftp://example.com"));
        assertNull(AppUrls.originOf("http://example.com:99999"));
        assertNull(AppUrls.originOf("http:///nohost"));
        assertTrue(AppUrls.sameOrigin("https://books.example.com/a", "https://BOOKS.example.com:443/b"));
        assertFalse(AppUrls.sameOrigin("https://books.example.com/a", "http://books.example.com/a"));
    }

    @Test
    public void detectsRefresh() {
        assertTrue(AppUrls.isRefresh("/api/v1/auth/refresh"));
        assertTrue(AppUrls.isRefresh("/api/v1/auth/refresh?x=1"));
        assertFalse(AppUrls.isRefresh("/api/v1/auth/refresh-tokens"));
        assertFalse(AppUrls.isRefresh(null));
    }

    @Test
    public void sendsAppApiNavigationsToTheServer() {
        AppUrls.Navigation navigation = AppUrls.navigation("http://localhost/api/v1/books/7/download?t=1#x", APP, SERVER);
        assertEquals(AppUrls.Kind.REWRITE, navigation.kind);
        assertEquals(SERVER + "/api/v1/books/7/download?t=1#x", navigation.target);
        assertEquals(AppUrls.Kind.CANCEL, AppUrls.navigation("http://localhost/api/v1/books", APP, null).kind);
    }

    @Test
    public void bringsServerPagesBackToTheApp() {
        AppUrls.Navigation callback = AppUrls.navigation(SERVER + "/oauth2-callback?code=abc&state=s1", APP, SERVER);
        assertEquals(AppUrls.Kind.REWRITE, callback.kind);
        assertEquals("http://localhost/oauth2-callback?code=abc&state=s1", callback.target);
        AppUrls.Navigation home = AppUrls.navigation(SERVER, APP, SERVER);
        assertEquals("http://localhost/", home.target);
        assertEquals(AppUrls.Kind.ALLOW, AppUrls.navigation(SERVER + "/api/v1/auth/oidc/x/start", APP, SERVER).kind);
    }

    @Test
    public void leavesOtherNavigationsAlone() {
        assertEquals(AppUrls.Kind.DEFAULT, AppUrls.navigation("http://localhost/library/3", APP, SERVER).kind);
        assertEquals(AppUrls.Kind.DEFAULT, AppUrls.navigation("https://accounts.google.com/o/oauth2/auth", APP, SERVER).kind);
        assertEquals(AppUrls.Kind.DEFAULT, AppUrls.navigation("https://books.example.com/oauth2-callback", APP, SERVER).kind);
        assertEquals(AppUrls.Kind.DEFAULT, AppUrls.navigation("mailto:someone@example.com", APP, SERVER).kind);
    }
}
