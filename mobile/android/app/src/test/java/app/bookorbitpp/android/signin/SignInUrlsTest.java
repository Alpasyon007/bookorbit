package app.bookorbitpp.android.signin;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class SignInUrlsTest {

    private static final String SERVER = "https://books.example.com";

    @Test
    public void recognisesAnAuthorizationRequestForThisServer() {
        String url =
            "https://auth.example.org/application/o/authorize/?response_type=code&client_id=bo" +
            "&redirect_uri=https%3A%2F%2Fbooks.example.com%2Foauth2-callback&state=s1";
        assertTrue(SignInUrls.isSignInRequest(url, SERVER));
        assertTrue(SignInUrls.isSignInRequest(url, "https://books.example.com:443"));
    }

    @Test
    public void ignoresOtherNavigations() {
        assertFalse(SignInUrls.isSignInRequest("https://example.org/docs", SERVER));
        assertFalse(
            SignInUrls.isSignInRequest("https://auth.example.org/authorize?response_type=code&redirect_uri=https%3A%2F%2Fother.example.com%2Foauth2-callback", SERVER)
        );
        assertFalse(SignInUrls.isSignInRequest("https://auth.example.org/authorize?redirect_uri=https%3A%2F%2Fbooks.example.com%2Foauth2-callback", SERVER));
        assertFalse(SignInUrls.isSignInRequest("https://books.example.com/login?response_type=code&redirect_uri=https%3A%2F%2Fbooks.example.com%2F", SERVER));
        assertFalse(
            SignInUrls.isSignInRequest("https://auth.example.org/authorize?response_type=code&redirect_uri=http%3A%2F%2Fbooks.example.com%2Foauth2-callback", SERVER)
        );
    }

    @Test
    public void recognisesALogoutThatReturnsHere() {
        assertTrue(SignInUrls.isSignInRequest("https://auth.example.org/logout?post_logout_redirect_uri=https%3A%2F%2Fbooks.example.com%2Flogin", SERVER));
    }

    @Test
    public void sameOriginComparesSchemeHostAndPort() {
        assertTrue(SignInUrls.isSameOrigin("https://BOOKS.example.com/oauth2-callback?x=1", SERVER));
        assertFalse(SignInUrls.isSameOrigin("https://books.example.com:8443/", SERVER));
        assertFalse(SignInUrls.isSameOrigin("http://books.example.com/", SERVER));
        assertFalse(SignInUrls.isSameOrigin(null, SERVER));
    }

    @Test
    public void flagsProvidersThatBlockEmbeddedBrowsers() {
        assertTrue(SignInUrls.blocksEmbeddedBrowsers("Accounts.Google.com"));
        assertFalse(SignInUrls.blocksEmbeddedBrowsers("auth.example.org"));
        assertFalse(SignInUrls.blocksEmbeddedBrowsers(null));
    }

    @Test
    public void resumesOnTheServerCallbackOnlyWithState() {
        assertEquals("https://books.example.com/oauth2-callback?code=abc&state=s1", SignInUrls.resumeUrl(SERVER + "/", "code=abc&state=s1"));
        assertNull(SignInUrls.resumeUrl(SERVER, "code=abc"));
        assertNull(SignInUrls.resumeUrl(SERVER, null));
    }
}
