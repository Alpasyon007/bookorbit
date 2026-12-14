package app.bookorbitpp.android.downloads;

import android.app.DownloadManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.webkit.CookieManager;
import android.webkit.MimeTypeMap;
import androidx.annotation.RequiresApi;
import androidx.core.content.FileProvider;
import app.bookorbitpp.android.FileNames;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Locale;

/** Files in the public Downloads folder: written by the app, or fetched by the system DownloadManager. */
public final class PublicDownloads {

    /** A file being written; invisible to other apps until published. */
    public interface Target {
        OutputStream output();

        Uri publish() throws IOException;

        /** The name it was saved under, which the system may have made unique. */
        String name();

        void discard();
    }

    private static final String OCTET_STREAM = "application/octet-stream";

    private PublicDownloads() {}

    public static Target create(Context context, String name, String mimeType) throws IOException {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) return mediaStore(context, name, mimeType);
        return legacy(context, name, mimeType);
    }

    /**
     * Queues an http(s) download with the WebView's cookies, so routes that authenticate by the
     * session cookie work. The system shows progress and completion in its own notification.
     */
    public static void enqueue(Context context, String url, String name, String mimeType, String userAgent) {
        DownloadManager manager = (DownloadManager) context.getSystemService(Context.DOWNLOAD_SERVICE);
        DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
        String cookies = CookieManager.getInstance().getCookie(url);
        if (cookies != null && !cookies.isEmpty()) request.addRequestHeader("Cookie", cookies);
        if (userAgent != null) request.addRequestHeader("User-Agent", userAgent);
        request.setTitle(name);
        request.setMimeType(mimeType(name, mimeType));
        request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
        request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
        manager.enqueue(request);
    }

    /** The declared type when it says something, else the one the extension implies. */
    public static String mimeType(String name, String declared) {
        String clean = declared == null ? "" : declared.split(";")[0].trim().toLowerCase(Locale.ROOT);
        if (!clean.isEmpty() && !clean.equals(OCTET_STREAM)) return clean;
        String guessed = MimeTypeMap.getSingleton().getMimeTypeFromExtension(FileNames.extension(name));
        return guessed != null ? guessed : OCTET_STREAM;
    }

    /** Adds the extension the type implies when the name has none, so the file opens in the right app. */
    public static String withExtension(String name, String mimeType) {
        if (!FileNames.extension(name).isEmpty() || mimeType == null) return name;
        String extension = MimeTypeMap.getSingleton().getExtensionFromMimeType(mimeType);
        return extension == null ? name : name + "." + extension;
    }

    @RequiresApi(Build.VERSION_CODES.Q)
    private static Target mediaStore(Context context, String name, String mimeType) throws IOException {
        ContentResolver resolver = context.getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType(name, mimeType));
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        values.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (uri == null) throw new IOException("Downloads refused the file");
        OutputStream output;
        try {
            output = resolver.openOutputStream(uri, "w");
        } catch (IOException | RuntimeException failed) {
            resolver.delete(uri, null, null);
            throw failed;
        }
        if (output == null) {
            resolver.delete(uri, null, null);
            throw new IOException("Downloads gave no stream");
        }
        return new Target() {
            @Override
            public OutputStream output() {
                return output;
            }

            @Override
            public Uri publish() throws IOException {
                output.close();
                ContentValues done = new ContentValues();
                done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                resolver.update(uri, done, null, null);
                return uri;
            }

            @Override
            public String name() {
                try (Cursor cursor = resolver.query(uri, new String[] { MediaStore.MediaColumns.DISPLAY_NAME }, null, null, null)) {
                    if (cursor != null && cursor.moveToFirst() && !cursor.isNull(0)) return cursor.getString(0);
                } catch (RuntimeException ignored) {
                    // The requested name is still a fair description.
                }
                return name;
            }

            @Override
            public void discard() {
                closeQuietly(output);
                resolver.delete(uri, null, null);
            }
        };
    }

    @SuppressWarnings("deprecation")
    private static Target legacy(Context context, String name, String mimeType) throws IOException {
        File directory = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("No Downloads folder");
        File file = unique(directory, name);
        FileOutputStream output = new FileOutputStream(file);
        return new Target() {
            @Override
            public OutputStream output() {
                return output;
            }

            @Override
            public Uri publish() throws IOException {
                output.close();
                MediaScannerConnection.scanFile(context, new String[] { file.getPath() }, new String[] { mimeType(name, mimeType) }, null);
                return FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", file);
            }

            @Override
            public String name() {
                return file.getName();
            }

            @Override
            public void discard() {
                closeQuietly(output);
                //noinspection ResultOfMethodCallIgnored
                file.delete();
            }
        };
    }

    private static File unique(File directory, String name) {
        File candidate = new File(directory, name);
        String extension = FileNames.extension(name);
        String stem = extension.isEmpty() ? name : name.substring(0, name.length() - extension.length() - 1);
        String suffix = extension.isEmpty() ? "" : name.substring(stem.length());
        for (int copy = 1; candidate.exists() && copy < 1000; copy++) {
            candidate = new File(directory, stem + " (" + copy + ")" + suffix);
        }
        return candidate;
    }

    private static void closeQuietly(OutputStream output) {
        try {
            output.close();
        } catch (IOException ignored) {
            // Discarding anyway.
        }
    }
}
