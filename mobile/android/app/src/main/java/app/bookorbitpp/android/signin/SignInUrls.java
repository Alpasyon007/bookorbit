package app.bookorbitpp.android.signin;

import java.io.UnsupportedEncodingException;
import java.net.URI;
import java.net.URLDecoder;
import java.util.Locale;
import java.util.Set;

/** URL rules for an OIDC sign-in that leaves the server for an identity provider and comes back. */
public final class SignInUrls {

    /** The app's own scheme: the browser page of a handed-off sign-in sends the callback here. */
    public static final String RESUME_SCHEME = "app.bookorbitpp.android";
    public static final String RESUME_HOST = "oauth2-callback";
    public static final String CALLBACK_PATH = "/oauth2-callback";

    /** Providers that refuse sign-in inside an embedded WebView; their part of the flow needs a real browser. */
    private static final Set<String> EMBEDDED_BLOCKERS = Set.of("accounts.google.com");

    private SignInUrls() {}

    /**
     * Whether a navigation away from the server is the start of a sign-in that returns to it: an
     * authorization request whose redirect URI is the server, or a logout that comes back to it.
     */
    public static boolean isSignInRequest(String url, String server) {
        URI target = parse(url);
        URI origin = parse(server);
        if (target == null || origin == null || !isHttp(target) || sameOrigin(target, origin)) return false;
        String query = target.getRawQuery();
        if (query == null) return false;
        String redirect = queryParameter(query, "redirect_uri");
        if (redirect != null && queryParameter(query, "response_type") != null && sameOrigin(parse(redirect), origin)) return true;
        String logoutRedirect = queryParameter(query, "post_logout_redirect_uri");
        return logoutRedirect != null && sameOrigin(parse(logoutRedirect), origin);
    }

    public static boolean isSameOrigin(String url, String server) {
        return sameOrigin(parse(url), parse(server));
    }

    public static boolean blocksEmbeddedBrowsers(String host) {
        return host != null && EMBEDDED_BLOCKERS.contains(host.toLowerCase(Locale.ROOT));
    }

    /** The server's callback page with the query the provider sent, or null when it carries no state. */
    public static String resumeUrl(String server, String rawQuery) {
        if (server == null || rawQuery == null || queryParameter(rawQuery, "state") == null) return null;
        String base = server.endsWith("/") ? server.substring(0, server.length() - 1) : server;
        return base + CALLBACK_PATH + "?" + rawQuery;
    }

    static boolean sameOrigin(URI a, URI b) {
        if (a == null || b == null || a.getScheme() == null || b.getScheme() == null || a.getHost() == null || b.getHost() == null) {
            return false;
        }
        return (
            a.getScheme().equalsIgnoreCase(b.getScheme()) && a.getHost().equalsIgnoreCase(b.getHost()) && effectivePort(a) == effectivePort(b)
        );
    }

    static String queryParameter(String rawQuery, String name) {
        for (String pair : rawQuery.split("&")) {
            int equals = pair.indexOf('=');
            String key = decode(equals < 0 ? pair : pair.substring(0, equals));
            if (name.equals(key)) return equals < 0 ? "" : decode(pair.substring(equals + 1));
        }
        return null;
    }

    private static boolean isHttp(URI uri) {
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        return scheme.equals("http") || scheme.equals("https");
    }

    private static int effectivePort(URI uri) {
        if (uri.getPort() != -1) return uri.getPort();
        String scheme = uri.getScheme().toLowerCase(Locale.ROOT);
        return scheme.equals("https") ? 443 : scheme.equals("http") ? 80 : -1;
    }

    private static URI parse(String raw) {
        if (raw == null) return null;
        try {
            return new URI(raw);
        } catch (Exception invalid) {
            return null;
        }
    }

    private static String decode(String value) {
        try {
            return URLDecoder.decode(value, "UTF-8");
        } catch (IllegalArgumentException | UnsupportedEncodingException malformed) {
            return value;
        }
    }
}
