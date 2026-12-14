package app.bookorbitpp.android.widget;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.SystemClock;
import android.util.Log;
import androidx.annotation.Nullable;
import app.bookorbitpp.android.net.ServerConnection;
import app.bookorbitpp.android.offline.OfflineLookup;
import app.bookorbitpp.android.offline.StoredResource;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** Widget covers, downscaled and kept on disk: from the downloaded copy when there is one, else from the server. */
final class CoverCache {

    private static final String TAG = "BookOrbitPP";
    private static final String PREFIX = "cover-";
    /** Server covers carry no version here, so a cached one is fetched again now and then. */
    private static final long MAX_AGE_MS = 7L * 24 * 60 * 60_000L;
    private static final long MAX_DOWNLOAD_BYTES = 12L * 1024 * 1024;
    /** The server's thumbnails are 400 by 600; the largest widget cover needs no more than this. */
    private static final int MAX_WIDTH_PX = 320;
    private static final int MAX_HEIGHT_PX = 480;
    private static final int KEEP_FILES = 4;
    private static final char[] HEX = "0123456789abcdef".toCharArray();

    private final File dir;

    CoverCache(Context context) {
        dir = new File(context.getApplicationContext().getCacheDir(), "widget-covers");
    }

    /** The cached cover, even if old: an old cover beats none while a fresh one loads. */
    @Nullable
    Bitmap cached(long bookId, String coverPath) {
        File file = file(bookId, coverPath);
        if (!file.isFile()) return null;
        // Half the bytes of ARGB: every update sends the bitmap to the launcher through a binder call.
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inPreferredConfig = Bitmap.Config.RGB_565;
        return BitmapFactory.decodeFile(file.getPath(), options);
    }

    boolean isFresh(long bookId, String coverPath, long now) {
        File file = file(bookId, coverPath);
        return file.isFile() && now - file.lastModified() < MAX_AGE_MS;
    }

    /** Loads the cover into the cache. True when the cache now has it. */
    boolean load(ServerConnection connection, long bookId, String coverPath) {
        long started = SystemClock.elapsedRealtime();
        Log.i(TAG, "[widget.cover] [start] bookId=" + bookId + " - loading widget cover");
        try {
            String source = "offline";
            Bitmap bitmap = fromOffline(bookId, coverPath);
            if (bitmap == null) {
                source = "server";
                bitmap = fromServer(connection, coverPath);
            }
            if (bitmap == null) {
                Log.i(TAG, "[widget.cover] [end] bookId=" + bookId + " durationMs=" + elapsed(started) + " found=false - no cover available");
                return false;
            }
            File target = file(bookId, coverPath);
            write(bitmap, target);
            bitmap.recycle();
            prune(target);
            Log.i(TAG, "[widget.cover] [end] bookId=" + bookId + " durationMs=" + elapsed(started) + " found=true source=" + source + " - widget cover cached");
            return true;
        } catch (IOException | RuntimeException failed) {
            Log.w(
                TAG,
                "[widget.cover] [fail] bookId=" + bookId + " durationMs=" + elapsed(started) + " errorClass=" + failed.getClass().getSimpleName() + " - widget cover not loaded"
            );
            return false;
        }
    }

    @Nullable
    private Bitmap fromOffline(long bookId, String coverPath) {
        Set<String> candidates = new LinkedHashSet<>(Arrays.asList(coverPath, WidgetRoutes.storedCoverPath(bookId)));
        for (String path : candidates) {
            StoredResource stored = OfflineLookup.Holder.get().find(path);
            if (stored == null || !stored.file.isFile()) continue;
            Bitmap bitmap = decodeScaled(stored.file);
            if (bitmap != null) return bitmap;
        }
        return null;
    }

    @Nullable
    private Bitmap fromServer(ServerConnection connection, String coverPath) throws IOException {
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("cover cache unavailable");
        File temp = File.createTempFile("download", ".part", dir);
        try {
            try (ServerConnection.Response response = connection.execute("GET", coverPath, Collections.singletonMap("Accept", "image/*"))) {
                if (response.status() != 200) return null;
                try (InputStream input = response.body(); OutputStream output = new FileOutputStream(temp)) {
                    byte[] buffer = new byte[16 * 1024];
                    long total = 0;
                    int read;
                    while ((read = input.read(buffer)) != -1) {
                        total += read;
                        if (total > MAX_DOWNLOAD_BYTES) throw new IOException("cover too large");
                        output.write(buffer, 0, read);
                    }
                }
            }
            return decodeScaled(temp);
        } finally {
            if (!temp.delete()) temp.deleteOnExit();
        }
    }

    @Nullable
    private static Bitmap decodeScaled(File file) {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(file.getPath(), bounds);
        int width = bounds.outWidth;
        int height = bounds.outHeight;
        if (width <= 0 || height <= 0) return null;
        float scale = Math.min(1f, Math.min(MAX_WIDTH_PX / (float) width, MAX_HEIGHT_PX / (float) height));
        int targetWidth = Math.max(1, Math.round(width * scale));
        int targetHeight = Math.max(1, Math.round(height * scale));
        int sample = 1;
        while (width / (sample * 2) >= targetWidth && height / (sample * 2) >= targetHeight) sample *= 2;

        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = sample;
        Bitmap decoded = BitmapFactory.decodeFile(file.getPath(), options);
        if (decoded == null) return null;
        if (decoded.getWidth() <= targetWidth && decoded.getHeight() <= targetHeight) return decoded;
        Bitmap scaled = Bitmap.createScaledBitmap(decoded, targetWidth, targetHeight, true);
        if (scaled != decoded) decoded.recycle();
        return scaled;
    }

    private void write(Bitmap bitmap, File target) throws IOException {
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("cover cache unavailable");
        File temp = new File(dir, target.getName() + ".part");
        try (OutputStream output = new FileOutputStream(temp)) {
            if (!bitmap.compress(Bitmap.CompressFormat.JPEG, 90, output)) throw new IOException("cover not encoded");
        }
        if (!temp.renameTo(target)) {
            if (!temp.delete()) temp.deleteOnExit();
            throw new IOException("cover not stored");
        }
    }

    /** Keeps the few most recent covers, so switching books back and forth needs no download. */
    private void prune(File keep) {
        File[] files = dir.listFiles((folder, name) -> name.startsWith(PREFIX));
        if (files == null || files.length <= KEEP_FILES) return;
        List<File> sorted = new ArrayList<>(Arrays.asList(files));
        Collections.sort(sorted, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
        for (int i = KEEP_FILES; i < sorted.size(); i++) {
            File old = sorted.get(i);
            if (!old.equals(keep) && !old.delete()) Log.w(TAG, "[widget.cover_prune] [fail] errorClass=IOException - old widget cover not deleted");
        }
    }

    private File file(long bookId, String coverPath) {
        return new File(dir, PREFIX + bookId + "-" + sha1(coverPath).substring(0, 12) + ".jpg");
    }

    private static long elapsed(long started) {
        return SystemClock.elapsedRealtime() - started;
    }

    private static String sha1(String value) {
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
}
