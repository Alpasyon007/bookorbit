package app.bookorbitpp.android.offline;

import java.io.File;

/** A downloaded response on disk, as the API proxy serves it. */
public final class StoredResource {

    public final File file;
    public final String contentType;
    public final long length;
    /** Book files, audio, pages and covers: always served from disk. JSON snapshots: only when the server is unreachable. */
    public final boolean preferLocal;
    public final long storedAtMillis;

    public StoredResource(File file, String contentType, long length, boolean preferLocal, long storedAtMillis) {
        this.file = file;
        this.contentType = contentType;
        this.length = length;
        this.preferLocal = preferLocal;
        this.storedAtMillis = storedAtMillis;
    }
}
