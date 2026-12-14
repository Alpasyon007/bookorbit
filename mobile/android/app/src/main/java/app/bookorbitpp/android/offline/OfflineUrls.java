package app.bookorbitpp.android.offline;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.regex.Pattern;

/** Keys for stored responses: the same request always maps to the same key and file name. */
final class OfflineUrls {

    private static final Pattern COVER_PATH = Pattern.compile("^/api/v1/books/\\d+/cover$");
    private static final Pattern UNSAFE = Pattern.compile("[^A-Za-z0-9._-]");
    private static final char[] HEX = "0123456789abcdef".toCharArray();

    private OfflineUrls() {}

    /** Path plus query parameters sorted by name (stable for repeated names); null for an empty input. */
    static String canonical(String pathAndQuery) {
        if (pathAndQuery == null) return null;
        String value = stripOrigin(pathAndQuery.trim());
        int hash = value.indexOf('#');
        if (hash >= 0) value = value.substring(0, hash);
        if (value.isEmpty()) return null;
        int question = value.indexOf('?');
        if (question < 0) return value;
        String path = value.substring(0, question);
        List<String> params = parameters(value.substring(question + 1));
        if (params.isEmpty()) return path;
        params.sort(Comparator.comparing(OfflineUrls::parameterName));
        return path + '?' + String.join("&", params);
    }

    /** A cover URL without its `t` cache-buster, or null when the URL is not a book cover. */
    static String coverKey(String canonical) {
        if (canonical == null) return null;
        int question = canonical.indexOf('?');
        String path = question < 0 ? canonical : canonical.substring(0, question);
        if (!COVER_PATH.matcher(path).matches()) return null;
        if (question < 0) return path;
        List<String> kept = new ArrayList<>();
        for (String param : parameters(canonical.substring(question + 1))) {
            if (!parameterName(param).equals("t")) kept.add(param);
        }
        return kept.isEmpty() ? path : path + '?' + String.join("&", kept);
    }

    /** A file or folder name made of safe characters; a changed name gets a hash so two ids never share it. */
    static String safeName(String raw) {
        String value = raw == null ? "" : raw;
        String safe = UNSAFE.matcher(value).replaceAll("_");
        if (safe.equals(value) && !safe.isEmpty() && !safe.equals(".") && !safe.equals("..")) return safe;
        return safe + '-' + sha1Hex(value).substring(0, 8);
    }

    static String sha1Hex(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-1").digest(value.getBytes(StandardCharsets.UTF_8));
            char[] out = new char[digest.length * 2];
            for (int i = 0; i < digest.length; i++) {
                out[i * 2] = HEX[(digest[i] >> 4) & 0xf];
                out[i * 2 + 1] = HEX[digest[i] & 0xf];
            }
            return new String(out);
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private static String stripOrigin(String value) {
        int scheme = value.indexOf("://");
        if (scheme <= 0 || value.indexOf('/') < scheme) return value;
        int path = value.indexOf('/', scheme + 3);
        return path < 0 ? "/" : value.substring(path);
    }

    private static List<String> parameters(String query) {
        List<String> params = new ArrayList<>();
        for (String param : query.split("&")) {
            if (!param.isEmpty()) params.add(param);
        }
        return params;
    }

    private static String parameterName(String param) {
        int equals = param.indexOf('=');
        return equals < 0 ? param : param.substring(0, equals);
    }
}
