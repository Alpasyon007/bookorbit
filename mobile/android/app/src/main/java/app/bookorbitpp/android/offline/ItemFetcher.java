package app.bookorbitpp.android.offline;

import app.bookorbitpp.android.offline.FailurePolicy.Verdict;
import java.io.Closeable;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/**
 * Fetches one item into its partial file (`<name>.part`). Binary items resume with Range and
 * If-Range; the caller renames the partial file once the result says it is complete.
 */
final class ItemFetcher {

    interface Listener {
        /** The server answered; called before any byte is written so a resume after a crash can check the validator. */
        void onResponse(long totalSize, String validator, String contentType);

        void onBytes(long bytesOnDisk);
    }

    interface FreeSpace {
        long usableBytes(File dir);
    }

    /** Left free so a download never fills the phone to the last byte. */
    static final long RESERVE_BYTES = 32L * 1024 * 1024;

    static final String JSON = "application/json";
    static final String OCTET_STREAM = "application/octet-stream";

    private static final int BUFFER = 64 * 1024;

    static final class Result {

        final Verdict verdict;
        final int status;
        /** Bytes in the partial file when stored. */
        final long size;
        final String contentType;
        final String validator;

        private Result(Verdict verdict, int status, long size, String contentType, String validator) {
            this.verdict = verdict;
            this.status = status;
            this.size = size;
            this.contentType = contentType;
            this.validator = validator;
        }

        static Result of(Verdict verdict) {
            return new Result(verdict, 0, 0, null, null);
        }

        static Result status(int status) {
            return new Result(FailurePolicy.forStatus(status), status, 0, null, null);
        }

        static Result stored(long size, String contentType, String validator) {
            return new Result(Verdict.STORED, 200, size, contentType, validator);
        }
    }

    private final Gateway gateway;
    private final FreeSpace space;

    ItemFetcher(Gateway gateway, FreeSpace space) {
        this.gateway = gateway;
        this.space = space;
    }

    /**
     * @param validator the ETag or Last-Modified saved with the partial file, if any
     * @param contentType the type saved with the partial file, if any
     */
    Result fetchBinary(String url, File part, String validator, String contentType, Transfer transfer, Listener listener) {
        long partial = part.exists() ? part.length() : 0;
        long offset = ResumePlan.resumeOffset(partial, validator);
        String sentValidator = offset > 0 ? validator : null;
        if (offset == 0 && partial > 0 && !part.delete()) return Result.of(Verdict.STORAGE);

        for (int attempt = 0; attempt < 2; attempt++) {
            if (transfer.stopped()) return Result.of(Verdict.STOPPED);
            Map<String, String> headers = new HashMap<>();
            // Transparent gzip would make byte ranges refer to the compressed stream.
            headers.put("Accept-Encoding", "identity");
            ResumePlan.addRangeHeaders(headers, offset, sentValidator);
            Gateway.Reply reply;
            try {
                reply = gateway.get(url, headers);
            } catch (IOException unreachable) {
                return Result.of(transfer.stopped() ? Verdict.STOPPED : Verdict.AWAY);
            }
            transfer.attach(reply);
            try {
                int status = reply.status();
                if (status != 206 && status != 416 && (status < 200 || status >= 300)) return Result.status(status);
                ResumePlan.Action action = ResumePlan.onResponse(status, offset, reply.header("Content-Range"));
                if (action == ResumePlan.Action.RESTART) {
                    if (part.exists() && !part.delete()) return Result.of(Verdict.STORAGE);
                    offset = 0;
                    sentValidator = null;
                    continue;
                }
                if (action == ResumePlan.Action.ALREADY_COMPLETE) {
                    return Result.stored(offset, contentType == null ? OCTET_STREAM : contentType, sentValidator);
                }
                boolean append = action == ResumePlan.Action.APPEND;
                if (!append) offset = 0;
                String fresh = ResumePlan.validator(reply.header("ETag"), reply.header("Last-Modified"));
                String keptValidator = append && sentValidator != null ? sentValidator : fresh;
                long total = ResumePlan.totalSize(status, reply.header("Content-Range"), reply.contentLength(), offset);
                String type = mediaType(reply.header("Content-Type"), contentType, OCTET_STREAM);
                listener.onResponse(total, keptValidator, type);
                File dir = part.getParentFile();
                if (total > 0 && dir != null && total - offset > space.usableBytes(dir) - RESERVE_BYTES) {
                    return Result.of(Verdict.STORAGE);
                }
                return stream(reply, part, append, offset, total, transfer, listener, type, keptValidator);
            } finally {
                transfer.detach();
                reply.close();
            }
        }
        return Result.of(Verdict.SERVER_ERROR);
    }

    Result fetchJson(String url, File part, Transfer transfer) {
        if (transfer.stopped()) return Result.of(Verdict.STOPPED);
        Gateway.Reply reply;
        try {
            reply = gateway.get(url, new HashMap<>());
        } catch (IOException unreachable) {
            return Result.of(transfer.stopped() ? Verdict.STOPPED : Verdict.AWAY);
        }
        transfer.attach(reply);
        try {
            int status = reply.status();
            if (status < 200 || status >= 300) return Result.status(status);
            String type = mediaType(reply.header("Content-Type"), null, JSON);
            // No length check: a transparently gunzipped body does not match the wire Content-Length.
            return stream(reply, part, false, 0, -1, transfer, null, type, null);
        } finally {
            transfer.detach();
            reply.close();
        }
    }

    static Result writeJson(String body, File part) {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        try (FileOutputStream out = new FileOutputStream(part, false)) {
            out.write(bytes);
            out.getFD().sync();
        } catch (IOException failed) {
            return Result.of(Verdict.STORAGE);
        }
        return Result.stored(bytes.length, JSON, null);
    }

    private static Result stream(
        Gateway.Reply reply,
        File part,
        boolean append,
        long offset,
        long total,
        Transfer transfer,
        Listener listener,
        String type,
        String validator
    ) {
        InputStream in;
        try {
            in = reply.body();
        } catch (IOException dropped) {
            return Result.of(transfer.stopped() ? Verdict.STOPPED : Verdict.AWAY);
        }
        FileOutputStream out;
        try {
            out = new FileOutputStream(part, append);
        } catch (IOException cannotWrite) {
            closeQuietly(in);
            return Result.of(Verdict.STORAGE);
        }
        long written = offset;
        byte[] buffer = new byte[BUFFER];
        try {
            while (true) {
                if (transfer.stopped()) return Result.of(Verdict.STOPPED);
                int read;
                try {
                    read = in.read(buffer);
                } catch (IOException dropped) {
                    return Result.of(transfer.stopped() ? Verdict.STOPPED : Verdict.AWAY);
                }
                if (read < 0) break;
                try {
                    out.write(buffer, 0, read);
                } catch (IOException full) {
                    return Result.of(Verdict.STORAGE);
                }
                written += read;
                if (listener != null) listener.onBytes(written);
            }
            out.getFD().sync();
        } catch (IOException syncFailed) {
            return Result.of(Verdict.STORAGE);
        } finally {
            closeQuietly(out);
            closeQuietly(in);
        }
        if (total >= 0 && written < total) return Result.of(Verdict.AWAY);
        if (total >= 0 && written > total) {
            part.delete();
            return Result.of(Verdict.SERVER_ERROR);
        }
        return Result.stored(written, type, validator);
    }

    private static String mediaType(String header, String saved, String fallback) {
        if (header != null && !header.trim().isEmpty()) return header.trim();
        return saved != null ? saved : fallback;
    }

    private static void closeQuietly(Closeable closeable) {
        try {
            closeable.close();
        } catch (IOException ignored) {
            // Nothing useful to do: the outcome is already decided.
        }
    }
}
