package app.bookorbitpp.android.offline;

import java.util.Map;

/** Range requests for interrupted binary transfers: when to ask for the rest and what the answer means. */
final class ResumePlan {

    enum Action {
        /** The server sent the whole file: write it from the start. */
        WRITE_FROM_START,
        /** The server sent the missing tail: append it. */
        APPEND,
        /** The partial file already holds every byte. */
        ALREADY_COMPLETE,
        /** The answer does not fit the partial file: drop it and ask for the whole file. */
        RESTART,
    }

    private ResumePlan() {}

    /**
     * The If-Range validator: a strong ETag, else Last-Modified. Weak ETags are not allowed in
     * If-Range, and without any validator a changed file could be spliced onto the old bytes.
     */
    static String validator(String etag, String lastModified) {
        if (etag != null && !etag.isEmpty() && !etag.startsWith("W/")) return etag;
        if (lastModified != null && !lastModified.isEmpty()) return lastModified;
        return null;
    }

    /** Where to continue: the partial length, or 0 when there is nothing to check it against. */
    static long resumeOffset(long partialLength, String validator) {
        return validator == null || partialLength <= 0 ? 0 : partialLength;
    }

    static void addRangeHeaders(Map<String, String> headers, long offset, String validator) {
        if (offset <= 0 || validator == null) return;
        headers.put("Range", "bytes=" + offset + "-");
        headers.put("If-Range", validator);
    }

    static Action onResponse(int status, long offset, String contentRange) {
        if (status == 206) {
            long[] range = parseContentRange(contentRange);
            return range != null && range[0] == offset ? Action.APPEND : Action.RESTART;
        }
        if (status == 416) {
            long[] range = parseContentRange(contentRange);
            return offset > 0 && range != null && range[2] == offset ? Action.ALREADY_COMPLETE : Action.RESTART;
        }
        return Action.WRITE_FROM_START;
    }

    /** The full size of the file, or -1 when the response does not say. */
    static long totalSize(int status, String contentRange, long contentLength, long offset) {
        if (status == 206) {
            long[] range = parseContentRange(contentRange);
            if (range != null && range[2] >= 0) return range[2];
            return contentLength >= 0 ? offset + contentLength : -1;
        }
        return contentLength;
    }

    /** `bytes 0-99/200` or `bytes *&#47;200` as {start, end, total}, -1 for unknown parts; null when malformed. */
    static long[] parseContentRange(String header) {
        if (header == null) return null;
        String value = header.trim();
        if (!value.regionMatches(true, 0, "bytes ", 0, 6)) return null;
        value = value.substring(6).trim();
        int slash = value.indexOf('/');
        if (slash < 0) return null;
        try {
            String totalPart = value.substring(slash + 1).trim();
            long total = totalPart.equals("*") ? -1 : Long.parseLong(totalPart);
            String rangePart = value.substring(0, slash).trim();
            if (rangePart.equals("*")) return new long[] { -1, -1, total };
            int dash = rangePart.indexOf('-');
            if (dash < 0) return null;
            long start = Long.parseLong(rangePart.substring(0, dash).trim());
            long end = Long.parseLong(rangePart.substring(dash + 1).trim());
            if (start < 0 || end < start) return null;
            return new long[] { start, end, total };
        } catch (NumberFormatException malformed) {
            return null;
        }
    }
}
