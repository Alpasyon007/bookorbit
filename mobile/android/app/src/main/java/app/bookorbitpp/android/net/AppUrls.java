package app.bookorbitpp.android.net;

import androidx.annotation.Nullable;
import java.util.Locale;

/**
 * URL rules between the app's local origin and the chosen server. Plain string handling rather than
 * java.net.URI, which rejects characters the WebView leaves unescaped in some queries.
 */
public final class AppUrls {

    public static final String REFRESH_PATH = "/api/v1/auth/refresh";
    public static final String IDENTITY_PATH = "/api/v1/server-identity";

    public enum Kind {
        /** Not ours to decide. */
        DEFAULT,
        /** Load it in the WebView. */
        ALLOW,
        /** Drop the navigation. */
        CANCEL,
        /** Load {@link Navigation#target} instead. */
        REWRITE,
    }

    public static final class Navigation {

        public final Kind kind;
        @Nullable
        public final String target;

        private Navigation(Kind kind, @Nullable String target) {
            this.kind = kind;
            this.target = target;
        }

        static final Navigation DEFAULT = new Navigation(Kind.DEFAULT, null);
        static final Navigation ALLOW = new Navigation(Kind.ALLOW, null);
        static final Navigation CANCEL = new Navigation(Kind.CANCEL, null);

        static Navigation rewrite(String target) {
            return new Navigation(Kind.REWRITE, target);
        }
    }

    /** A URL split into the parts these rules need. Path is never empty; query and fragment keep their markers. */
    static final class Parts {

        final String scheme;
        final String host;
        final int port;
        final boolean explicitPort;
        final String path;
        final String query;
        final String fragment;

        Parts(String scheme, String host, int port, boolean explicitPort, String path, String query, String fragment) {
            this.scheme = scheme;
            this.host = host;
            this.port = port;
            this.explicitPort = explicitPort;
            this.path = path;
            this.query = query;
            this.fragment = fragment;
        }

        boolean sameOrigin(@Nullable Parts other) {
            return other != null && scheme.equals(other.scheme) && host.equals(other.host) && port == other.port;
        }

        String origin() {
            return scheme + "://" + host + (explicitPort ? ":" + port : "");
        }
    }

    private AppUrls() {}

    /** True for a request to the app origin's API, which the proxy answers. */
    public static boolean isAppApiUrl(@Nullable String url, String appOrigin) {
        Parts target = split(url);
        return target != null && target.sameOrigin(split(appOrigin)) && isApiPath(target.path);
    }

    public static boolean isApiPath(@Nullable String path) {
        return path != null && (path.startsWith("/api/") || path.equals("/api"));
    }

    /** The raw path and query of a URL, as the server should receive them; null for a URL this cannot read. */
    @Nullable
    public static String pathAndQuery(@Nullable String url) {
        Parts parts = split(url);
        return parts == null ? null : parts.path + parts.query;
    }

    public static boolean isRefresh(@Nullable String pathAndQuery) {
        if (pathAndQuery == null) return false;
        int query = pathAndQuery.indexOf('?');
        String path = query < 0 ? pathAndQuery : pathAndQuery.substring(0, query);
        return path.equals(REFRESH_PATH) || path.equals(REFRESH_PATH + "/");
    }

    public static String join(String origin, String pathAndQuery) {
        String base = origin.endsWith("/") ? origin.substring(0, origin.length() - 1) : origin;
        return base + (pathAndQuery.startsWith("/") ? pathAndQuery : "/" + pathAndQuery);
    }

    /** {@code scheme://host[:port]} of a URL, with the scheme's default port left out; null when it has none. */
    @Nullable
    public static String originOf(@Nullable String url) {
        Parts parts = split(url);
        return parts == null ? null : parts.origin();
    }

    public static boolean sameOrigin(@Nullable String a, @Nullable String b) {
        Parts first = split(a);
        return first != null && first.sameOrigin(split(b));
    }

    /**
     * The server URL for an app-origin API URL, the URL itself for anything else, or null for an
     * API URL while no server is chosen.
     */
    @Nullable
    public static String toServerUrl(@Nullable String url, String appOrigin, @Nullable String serverOrigin) {
        Parts target = split(url);
        if (target == null || !target.sameOrigin(split(appOrigin)) || !isApiPath(target.path)) return url;
        return serverOrigin == null ? null : join(serverOrigin, target.path + target.query + target.fragment);
    }

    /**
     * What a main-frame navigation should do. The app's own API pages (an OIDC start, a plain download
     * link) only exist on the server, so they open there; the server's own pages (the OIDC callback,
     * its home page) are the bundled app's, so they come back to the app origin with the same path.
     */
    public static Navigation navigation(@Nullable String url, String appOrigin, @Nullable String serverOrigin) {
        Parts target = split(url);
        if (target == null) return Navigation.DEFAULT;
        Parts app = split(appOrigin);
        if (target.sameOrigin(app)) {
            if (!isApiPath(target.path)) return Navigation.DEFAULT;
            if (serverOrigin == null) return Navigation.CANCEL;
            return Navigation.rewrite(join(serverOrigin, target.path + target.query + target.fragment));
        }
        Parts server = split(serverOrigin);
        if (app == null || !target.sameOrigin(server)) return Navigation.DEFAULT;
        if (isApiPath(target.path)) return Navigation.ALLOW;
        return Navigation.rewrite(app.origin() + target.path + target.query + target.fragment);
    }

    @Nullable
    static Parts split(@Nullable String url) {
        if (url == null) return null;
        int marker = url.indexOf("://");
        if (marker <= 0) return null;
        String scheme = url.substring(0, marker).toLowerCase(Locale.ROOT);
        if (!scheme.equals("http") && !scheme.equals("https")) return null;
        int authorityStart = marker + 3;
        int authorityEnd = url.length();
        for (int i = authorityStart; i < url.length(); i++) {
            char c = url.charAt(i);
            if (c == '/' || c == '?' || c == '#') {
                authorityEnd = i;
                break;
            }
        }
        String authority = url.substring(authorityStart, authorityEnd);
        int at = authority.lastIndexOf('@');
        if (at >= 0) authority = authority.substring(at + 1);
        String host;
        String portText = null;
        if (authority.startsWith("[")) {
            int close = authority.indexOf(']');
            if (close < 0) return null;
            host = authority.substring(0, close + 1);
            String rest = authority.substring(close + 1);
            if (rest.startsWith(":")) portText = rest.substring(1);
            else if (!rest.isEmpty()) return null;
        } else {
            int colon = authority.lastIndexOf(':');
            host = colon < 0 ? authority : authority.substring(0, colon);
            if (colon >= 0) portText = authority.substring(colon + 1);
        }
        host = host.toLowerCase(Locale.ROOT);
        if (host.isEmpty() || host.indexOf(' ') >= 0) return null;
        int defaultPort = scheme.equals("https") ? 443 : 80;
        int port = defaultPort;
        if (portText != null && !portText.isEmpty()) {
            try {
                port = Integer.parseInt(portText);
            } catch (NumberFormatException invalid) {
                return null;
            }
            if (port <= 0 || port > 65535) return null;
        }
        String rest = url.substring(authorityEnd);
        int hash = rest.indexOf('#');
        String fragment = hash < 0 ? "" : rest.substring(hash);
        if (hash >= 0) rest = rest.substring(0, hash);
        int question = rest.indexOf('?');
        String query = question < 0 ? "" : rest.substring(question);
        String path = question < 0 ? rest : rest.substring(0, question);
        if (path.isEmpty()) path = "/";
        return new Parts(scheme, host, port, port != defaultPort, path, query, fragment);
    }
}
