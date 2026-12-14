package app.bookorbitpp.android.net;

import androidx.annotation.Nullable;
import java.io.File;
import java.io.FileInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Locale;

/** A single-range {@code Range} request against a file of known length, and the slice that answers it. */
public final class ByteRange {

    public final int status;
    public final long start;
    /** Bytes to send; zero for a 416. */
    public final long count;
    public final long total;

    private ByteRange(int status, long start, long count, long total) {
        this.status = status;
        this.start = start;
        this.count = count;
        this.total = total;
    }

    /**
     * 206 for a satisfiable range, 416 for one past the end, 200 for the whole file when there is no
     * usable header. Several ranges at once are answered with the whole file, which RFC 9110 allows.
     */
    public static ByteRange parse(@Nullable String header, long total) {
        ByteRange whole = new ByteRange(200, 0, total, total);
        if (header == null) return whole;
        String value = header.replace(" ", "").toLowerCase(Locale.ROOT);
        if (!value.startsWith("bytes=")) return whole;
        String spec = value.substring("bytes=".length()).trim();
        if (spec.isEmpty() || spec.contains(",")) return whole;
        int dash = spec.indexOf('-');
        if (dash < 0) return whole;
        String first = spec.substring(0, dash).trim();
        String last = spec.substring(dash + 1).trim();
        try {
            if (first.isEmpty()) {
                if (last.isEmpty()) return whole;
                long suffix = Long.parseLong(last);
                if (suffix < 0) return whole;
                if (suffix == 0 || total == 0) return unsatisfiable(total);
                long start = Math.max(0, total - suffix);
                return new ByteRange(206, start, total - start, total);
            }
            long start = Long.parseLong(first);
            if (start < 0) return whole;
            if (!last.isEmpty() && Long.parseLong(last) < start) return whole;
            if (start >= total) return unsatisfiable(total);
            long end = last.isEmpty() ? total - 1 : Math.min(Long.parseLong(last), total - 1);
            return new ByteRange(206, start, end - start + 1, total);
        } catch (NumberFormatException malformed) {
            return whole;
        }
    }

    private static ByteRange unsatisfiable(long total) {
        return new ByteRange(416, 0, 0, total);
    }

    /** The {@code Content-Range} value, or null for a 200. */
    @Nullable
    public String contentRange() {
        if (status == 206) return "bytes " + start + "-" + (start + count - 1) + "/" + total;
        if (status == 416) return "bytes */" + total;
        return null;
    }

    /** The bytes of this range from the file, read lazily. */
    public InputStream open(File file) throws IOException {
        FileInputStream input = new FileInputStream(file);
        try {
            if (start > 0) input.getChannel().position(start);
        } catch (IOException failed) {
            input.close();
            throw failed;
        }
        return new Bounded(input, count);
    }

    private static final class Bounded extends FilterInputStream {

        private long remaining;

        Bounded(InputStream input, long limit) {
            super(input);
            this.remaining = limit;
        }

        @Override
        public int read() throws IOException {
            if (remaining <= 0) return -1;
            int value = super.read();
            if (value >= 0) remaining--;
            return value;
        }

        @Override
        public int read(byte[] buffer, int offset, int length) throws IOException {
            if (remaining <= 0) return -1;
            int read = super.read(buffer, offset, (int) Math.min(length, remaining));
            if (read > 0) remaining -= read;
            return read;
        }

        @Override
        public long skip(long n) throws IOException {
            long skipped = super.skip(Math.min(n, remaining));
            remaining -= skipped;
            return skipped;
        }

        @Override
        public int available() throws IOException {
            return (int) Math.min(super.available(), remaining);
        }

        @Override
        public boolean markSupported() {
            return false;
        }
    }
}
