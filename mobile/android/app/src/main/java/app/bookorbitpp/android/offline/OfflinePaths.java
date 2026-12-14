package app.bookorbitpp.android.offline;

import java.io.File;
import java.util.UUID;

/** Where stored files live: `offline/<instance>/<job>/<sha1 of canonical url>`. */
final class OfflinePaths {

    private static final String TRASH = ".trash";

    final File root;

    OfflinePaths(File filesDir) {
        this.root = new File(filesDir, "offline");
    }

    static String fileName(String canonicalUrl) {
        return OfflineUrls.sha1Hex(canonicalUrl);
    }

    File jobDir(String instance, String jobId) {
        return new File(new File(root, OfflineUrls.safeName(instance)), OfflineUrls.safeName(jobId));
    }

    File file(String instance, String jobId, String fileName) {
        return new File(jobDir(instance, jobId), fileName);
    }

    /** A transfer in progress. */
    File part(String instance, String jobId, String fileName) {
        return new File(jobDir(instance, jobId), fileName + ".part");
    }

    /** A JSON snapshot being written; separate from `.part` so it never shares a file with a transfer that is winding down. */
    File temp(String instance, String jobId, String fileName) {
        return new File(jobDir(instance, jobId), fileName + ".tmp");
    }

    /** Moves a folder out of the way at once, so it can be deleted later without blocking anyone. */
    File moveToTrash(File dir) {
        if (!dir.exists()) return null;
        File trash = new File(root, TRASH);
        if (!trash.isDirectory() && !trash.mkdirs()) return dir;
        File target = new File(trash, UUID.randomUUID().toString());
        return dir.renameTo(target) ? target : dir;
    }

    File trash() {
        return new File(root, TRASH);
    }

    static void deleteRecursively(File file) {
        if (file == null) return;
        File[] children = file.listFiles();
        if (children != null) {
            for (File child : children) deleteRecursively(child);
        }
        file.delete();
    }

    /** Deletes partial transfers and unfinished snapshots in a job's folder, keeping complete files. */
    static void deleteUnfinished(File jobDir) {
        File[] children = jobDir.listFiles();
        if (children == null) return;
        for (File child : children) {
            String name = child.getName();
            if (name.endsWith(".part") || name.endsWith(".tmp")) child.delete();
        }
    }
}
