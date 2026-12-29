package app.bookorbitpp.android.update;

import app.bookorbitpp.android.offline.FileFetch;
import java.io.File;

/** The update's place in the app's cache: a partial or a checked package, named after its digest. */
final class UpdateFiles {

    private static final String DIR = "app-update";
    private static final String READY = ".apk";
    private static final String PARTIAL = ".part";

    private final File dir;

    UpdateFiles(File cacheDir) {
        dir = new File(cacheDir, DIR);
    }

    /** Null when the folder cannot be made. */
    File partial(String sha256) {
        return dir.isDirectory() || dir.mkdirs() ? new File(dir, sha256 + PARTIAL) : null;
    }

    File ready(String sha256) {
        return new File(dir, sha256 + READY);
    }

    /** The digest of the checked package waiting to be installed, or null. */
    String readyDigest() {
        for (File file : files()) if (file.getName().endsWith(READY)) return file.getName().substring(0, file.getName().length() - READY.length());
        return null;
    }

    /** Only one version is worth the space; earlier ones and their remains go. */
    void keepOnly(String sha256) {
        for (File file : files()) if (!file.getName().startsWith(sha256)) file.delete();
    }

    void discard(String sha256) {
        ready(sha256).delete();
        FileFetch.discard(new File(dir, sha256 + PARTIAL));
    }

    void clear() {
        for (File file : files()) file.delete();
    }

    private File[] files() {
        File[] files = dir.listFiles();
        return files == null ? new File[0] : files;
    }
}
