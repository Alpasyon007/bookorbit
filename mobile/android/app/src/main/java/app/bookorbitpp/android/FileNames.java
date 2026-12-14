package app.bookorbitpp.android;

import java.io.UnsupportedEncodingException;
import java.net.URLDecoder;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Display names for files the app writes or hands on: no directories, no characters a file system rejects. */
public final class FileNames {

    private static final int MAX_LENGTH = 120;
    private static final Pattern EXTENDED_NAME = Pattern.compile("filename\\*\\s*=\\s*UTF-8''([^;\\s]+)", Pattern.CASE_INSENSITIVE);
    private static final Pattern PLAIN_NAME = Pattern.compile("(?<![*\\w])filename\\s*=\\s*(?:\"([^\"]*)\"|([^;]+))", Pattern.CASE_INSENSITIVE);

    private FileNames() {}

    public static String sanitize(String raw, String fallback) {
        if (raw == null) return fallback;
        String name = raw;
        int slash = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
        if (slash >= 0) name = name.substring(slash + 1);
        StringBuilder clean = new StringBuilder(name.length());
        for (int i = 0; i < name.length(); i++) {
            char c = name.charAt(i);
            if (c < 0x20 || c == 0x7f || "<>:\"|?*".indexOf(c) >= 0) clean.append('_');
            else clean.append(c);
        }
        name = stripEdges(clean.toString());
        if (name.isEmpty()) return fallback;
        if (name.length() <= MAX_LENGTH) return name;
        String suffix = extension(name).isEmpty() ? "" : name.substring(name.lastIndexOf('.'));
        if (suffix.length() >= MAX_LENGTH / 2) suffix = "";
        return stripEdges(name.substring(0, MAX_LENGTH - suffix.length())) + suffix;
    }

    /** The file name a Content-Disposition header gives, preferring the RFC 5987 UTF-8 form; null when none. */
    public static String fromContentDisposition(String header) {
        if (header == null) return null;
        Matcher extended = EXTENDED_NAME.matcher(header);
        if (extended.find()) {
            try {
                return URLDecoder.decode(extended.group(1).replace("+", "%2B"), "UTF-8");
            } catch (IllegalArgumentException | UnsupportedEncodingException malformed) {
                // Fall back to the plain parameter.
            }
        }
        Matcher plain = PLAIN_NAME.matcher(header);
        if (!plain.find()) return null;
        return plain.group(1) != null ? plain.group(1) : plain.group(2).trim();
    }

    /** Lower-case extension without the dot, or an empty string. */
    public static String extension(String name) {
        if (name == null) return "";
        int dot = name.lastIndexOf('.');
        if (dot <= 0 || dot == name.length() - 1) return "";
        return name.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    private static String stripEdges(String name) {
        int start = 0;
        int end = name.length();
        while (start < end && (name.charAt(start) == '.' || Character.isWhitespace(name.charAt(start)))) start++;
        while (end > start && (name.charAt(end - 1) == '.' || Character.isWhitespace(name.charAt(end - 1)))) end--;
        return name.substring(start, end);
    }
}
