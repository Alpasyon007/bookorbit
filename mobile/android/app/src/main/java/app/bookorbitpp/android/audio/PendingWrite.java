package app.bookorbitpp.android.audio;

import androidx.annotation.Nullable;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * The newest place for a book that the server has not taken yet. Persisted one per book, so a
 * killed process still sends it; {@link #encode()} is the stored form.
 */
record PendingWrite(
    long bookId,
    String instanceId,
    String assetId,
    long positionMs,
    String capturedAt,
    String operationId,
    long baseRevision,
    String manifestRevision
) {
    private static final String VERSION = "1";
    private static final char SEPARATOR = '|';
    private static final int FIELDS = 9;

    PendingWrite withBaseRevision(long revision) {
        return new PendingWrite(bookId, instanceId, assetId, positionMs, capturedAt, operationId, revision, manifestRevision);
    }

    /** The `PUT .../playback-state` body. */
    String toJson() {
        return "{\"assetId\":" + quote(assetId) + ",\"positionMs\":" + positionMs + ",\"capturedAt\":" + quote(capturedAt) +
            ",\"operationId\":" + quote(operationId) + ",\"baseRevision\":" + baseRevision + ",\"manifestRevision\":" +
            quote(manifestRevision) + "}";
    }

    String encode() {
        String[] fields = {
            VERSION,
            Long.toString(bookId),
            instanceId,
            assetId,
            Long.toString(positionMs),
            capturedAt,
            operationId,
            Long.toString(baseRevision),
            manifestRevision,
        };
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < fields.length; i++) {
            if (i > 0) out.append(SEPARATOR);
            escape(fields[i], out);
        }
        return out.toString();
    }

    /** Null for anything that is not a write this version stored. */
    @Nullable
    static PendingWrite decode(@Nullable String stored) {
        if (stored == null) return null;
        List<String> fields = split(stored);
        if (fields == null || fields.size() != FIELDS || !VERSION.equals(fields.get(0))) return null;
        try {
            long bookId = Long.parseLong(fields.get(1));
            long positionMs = Long.parseLong(fields.get(4));
            long baseRevision = Long.parseLong(fields.get(7));
            if (positionMs < 0 || baseRevision < 0 || fields.get(3).isEmpty() || fields.get(6).isEmpty()) return null;
            return new PendingWrite(bookId, fields.get(2), fields.get(3), positionMs, fields.get(5), fields.get(6), baseRevision, fields.get(8));
        } catch (NumberFormatException invalid) {
            return null;
        }
    }

    private static void escape(String value, StringBuilder out) {
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c == '%' || c == SEPARATOR) out.append(String.format(Locale.ROOT, "%%%02X", (int) c));
            else out.append(c);
        }
    }

    @Nullable
    private static List<String> split(String stored) {
        List<String> fields = new ArrayList<>();
        StringBuilder field = new StringBuilder();
        for (int i = 0; i < stored.length(); i++) {
            char c = stored.charAt(i);
            if (c == SEPARATOR) {
                fields.add(field.toString());
                field.setLength(0);
            } else if (c == '%') {
                if (i + 2 >= stored.length()) return null;
                try {
                    field.append((char) Integer.parseInt(stored.substring(i + 1, i + 3), 16));
                } catch (NumberFormatException invalid) {
                    return null;
                }
                i += 2;
            } else {
                field.append(c);
            }
        }
        fields.add(field.toString());
        return fields;
    }

    static String quote(String value) {
        StringBuilder out = new StringBuilder(value.length() + 2).append('"');
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            switch (c) {
                case '"' -> out.append("\\\"");
                case '\\' -> out.append("\\\\");
                case '\n' -> out.append("\\n");
                case '\r' -> out.append("\\r");
                case '\t' -> out.append("\\t");
                default -> {
                    if (c < 0x20) out.append(String.format(Locale.ROOT, "\\u%04x", (int) c));
                    else out.append(c);
                }
            }
        }
        return out.append('"').toString();
    }
}
