package app.bookorbitpp.android.offline;

import android.content.Context;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

/**
 * One authenticated download for code outside the offline store. A dropped connection is retried
 * from the last byte, and the partial file keeps its validator beside it, so a later attempt
 * continues where this one stopped. Single use.
 */
public final class FileFetch {

    public enum Outcome {
        STORED,
        STOPPED,
        /** The server cannot be reached, or stopped answering. The partial file is kept. */
        UNREACHABLE,
        SIGNED_OUT,
        GONE,
        SERVER_ERROR,
        STORAGE,
    }

    public interface Listener {
        void onBytes(long bytesOnDisk);
    }

    private static final String VALIDATOR_SUFFIX = ".etag";
    /** Attempts in a row that bring no new bytes before giving up. */
    private static final int MAX_STALLED_ATTEMPTS = 3;
    /** Longer than the pause ServerConnection keeps after a failure, which would refuse the retry unseen. */
    private static final long RETRY_DELAY_MS = 4_000;

    private final ItemFetcher fetcher;
    private final long retryDelayMs;
    private final Transfer transfer = new Transfer("file", "file");

    public FileFetch(Context context) {
        this(new ConnectionGateway(context), File::getUsableSpace, RETRY_DELAY_MS);
    }

    FileFetch(Gateway gateway, ItemFetcher.FreeSpace space, long retryDelayMs) {
        this.fetcher = new ItemFetcher(gateway, space);
        this.retryDelayMs = retryDelayMs;
    }

    /** Blocks until the file is complete in {@code part}, or cannot be. */
    public Outcome fetch(String pathAndQuery, File part, Listener listener) {
        ItemFetcher.Listener progress = new ItemFetcher.Listener() {
            @Override
            public void onResponse(long totalSize, String validator, String contentType) {
                saveValidator(part, validator);
            }

            @Override
            public void onBytes(long bytesOnDisk) {
                listener.onBytes(bytesOnDisk);
            }
        };
        int stalled = 0;
        while (true) {
            long before = part.length();
            FailurePolicy.Verdict verdict = fetcher.fetchBinary(pathAndQuery, part, savedValidator(part), null, transfer, progress).verdict;
            if (verdict != FailurePolicy.Verdict.AWAY) return outcome(verdict);
            stalled = part.length() > before ? 0 : stalled + 1;
            if (stalled >= MAX_STALLED_ATTEMPTS) return Outcome.UNREACHABLE;
            if (!pause()) return Outcome.STOPPED;
        }
    }

    /** Ends the download now. The partial file stays for a later attempt. */
    public void stop() {
        transfer.stop(false);
        synchronized (this) {
            notifyAll();
        }
    }

    /** Deletes a partial file and what was remembered about it. */
    public static void discard(File part) {
        part.delete();
        validatorFile(part).delete();
    }

    /** False once stopped. */
    private synchronized boolean pause() {
        if (transfer.stopped()) return false;
        try {
            wait(retryDelayMs);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            return false;
        }
        return !transfer.stopped();
    }

    private static Outcome outcome(FailurePolicy.Verdict verdict) {
        switch (verdict) {
            case STORED:
                return Outcome.STORED;
            case STOPPED:
                return Outcome.STOPPED;
            case AUTH:
                return Outcome.SIGNED_OUT;
            case GONE:
                return Outcome.GONE;
            case STORAGE:
                return Outcome.STORAGE;
            default:
                return Outcome.SERVER_ERROR;
        }
    }

    private static File validatorFile(File part) {
        return new File(part.getPath() + VALIDATOR_SUFFIX);
    }

    private static String savedValidator(File part) {
        try {
            String saved = new String(Files.readAllBytes(validatorFile(part).toPath()), StandardCharsets.UTF_8);
            return saved.isEmpty() ? null : saved;
        } catch (IOException none) {
            return null;
        }
    }

    private static void saveValidator(File part, String validator) {
        try {
            Files.write(validatorFile(part).toPath(), (validator == null ? "" : validator).getBytes(StandardCharsets.UTF_8));
        } catch (IOException failed) {
            // An old validator must not vouch for new bytes; without one the next attempt starts over.
            validatorFile(part).delete();
        }
    }
}
