package app.bookorbitpp.android.net;

import androidx.annotation.Nullable;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/** Which headers cross the proxy in each direction. */
public final class HeaderRules {

    public static final String STASH_HEADER = "X-BookOrbitPP-Body";
    public static final String OFFLINE_HEADER = "X-BookOrbitPP-Offline";

    private static final Set<String> HOP_BY_HOP = Set.of(
        "connection",
        "keep-alive",
        "proxy-authenticate",
        "proxy-authorization",
        "proxy-connection",
        "te",
        "trailer",
        "trailers",
        "transfer-encoding",
        "upgrade"
    );

    /**
     * Besides hop-by-hop headers: the page's origin and cookies mean nothing to the server, the
     * connection sets its own length, encoding and user agent, and a conditional request could get a
     * 304, which a WebResourceResponse cannot carry.
     */
    private static final Set<String> NOT_FORWARDED = Set.of(
        "host",
        "origin",
        "referer",
        "cookie",
        "cookie2",
        "content-length",
        "accept-encoding",
        "user-agent",
        "if-none-match",
        "if-modified-since",
        STASH_HEADER.toLowerCase(Locale.ROOT)
    );

    /** Cookies stay in the cookie store; the type travels separately; the page is same-origin, so CORS grants only widen access. */
    private static final Set<String> NOT_RETURNED = Set.of(
        "set-cookie",
        "set-cookie2",
        "content-type",
        "access-control-allow-origin",
        "access-control-allow-credentials"
    );

    private HeaderRules() {}

    public static Map<String, String> requestHeaders(@Nullable Map<String, String> pageHeaders) {
        Map<String, String> headers = new LinkedHashMap<>();
        if (pageHeaders == null) return headers;
        for (Map.Entry<String, String> header : pageHeaders.entrySet()) {
            String name = header.getKey();
            if (name == null || header.getValue() == null) continue;
            String lower = name.toLowerCase(Locale.ROOT);
            if (HOP_BY_HOP.contains(lower) || NOT_FORWARDED.contains(lower)) continue;
            headers.put(name, header.getValue());
        }
        return headers;
    }

    public static Map<String, String> responseHeaders(@Nullable Map<String, List<String>> fields) {
        Map<String, String> headers = new LinkedHashMap<>();
        if (fields == null) return headers;
        for (Map.Entry<String, List<String>> field : fields.entrySet()) {
            String name = field.getKey();
            List<String> values = field.getValue();
            // The status line comes back under a null key.
            if (name == null || values == null || values.isEmpty()) continue;
            String lower = name.toLowerCase(Locale.ROOT);
            if (HOP_BY_HOP.contains(lower) || NOT_RETURNED.contains(lower) || lower.startsWith("x-android-")) continue;
            headers.put(name, String.join(", ", values));
        }
        return headers;
    }

    @Nullable
    public static String get(@Nullable Map<String, String> headers, String name) {
        if (headers == null) return null;
        for (Map.Entry<String, String> header : headers.entrySet()) {
            if (name.equalsIgnoreCase(header.getKey())) return header.getValue();
        }
        return null;
    }

    public static boolean acceptsEventStream(@Nullable Map<String, String> headers) {
        String accept = get(headers, "Accept");
        return accept != null && accept.toLowerCase(Locale.ROOT).contains("text/event-stream");
    }

    /** {@code [mimeType, charset]} for a Content-Type header; the charset may be null. */
    public static String[] contentType(@Nullable String header) {
        if (header == null || header.trim().isEmpty()) return new String[] { "application/octet-stream", null };
        String[] parts = header.split(";");
        String mime = parts[0].trim().toLowerCase(Locale.ROOT);
        if (mime.isEmpty()) mime = "application/octet-stream";
        String charset = null;
        for (int i = 1; i < parts.length; i++) {
            String parameter = parts[i].trim();
            int equals = parameter.indexOf('=');
            if (equals > 0 && parameter.substring(0, equals).trim().equalsIgnoreCase("charset")) {
                charset = parameter.substring(equals + 1).trim().replace("\"", "");
                if (charset.isEmpty()) charset = null;
            }
        }
        return new String[] { mime, charset };
    }

    /** WebResourceResponse refuses an empty reason phrase. */
    public static String reasonPhrase(int status, @Nullable String serverPhrase) {
        String known = switch (status) {
            case 200 -> "OK";
            case 201 -> "Created";
            case 202 -> "Accepted";
            case 203 -> "Non-Authoritative Information";
            case 204 -> "No Content";
            case 205 -> "Reset Content";
            case 206 -> "Partial Content";
            case 207 -> "Multi-Status";
            case 400 -> "Bad Request";
            case 401 -> "Unauthorized";
            case 402 -> "Payment Required";
            case 403 -> "Forbidden";
            case 404 -> "Not Found";
            case 405 -> "Method Not Allowed";
            case 406 -> "Not Acceptable";
            case 408 -> "Request Timeout";
            case 409 -> "Conflict";
            case 410 -> "Gone";
            case 411 -> "Length Required";
            case 412 -> "Precondition Failed";
            case 413 -> "Content Too Large";
            case 414 -> "URI Too Long";
            case 415 -> "Unsupported Media Type";
            case 416 -> "Range Not Satisfiable";
            case 422 -> "Unprocessable Content";
            case 423 -> "Locked";
            case 425 -> "Too Early";
            case 428 -> "Precondition Required";
            case 429 -> "Too Many Requests";
            case 431 -> "Request Header Fields Too Large";
            case 500 -> "Internal Server Error";
            case 501 -> "Not Implemented";
            case 502 -> "Bad Gateway";
            case 503 -> "Service Unavailable";
            case 504 -> "Gateway Timeout";
            case 507 -> "Insufficient Storage";
            default -> null;
        };
        if (known != null) return known;
        if (serverPhrase != null && !serverPhrase.trim().isEmpty()) return serverPhrase.trim();
        return "Status " + status;
    }
}
