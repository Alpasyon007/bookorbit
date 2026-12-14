package app.bookorbitpp.android.share;

import android.app.PendingIntent;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import app.bookorbitpp.android.FileNames;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.Locale;

/** Hands an image the web client made (Year in Review cards) to the system share sheet. */
@CapacitorPlugin(name = "BookOrbitShare")
public class SharePlugin extends Plugin {

    /** base64 of a 24 MB image: far above any card, low enough to stay clear of memory trouble. */
    private static final int MAX_BASE64_LENGTH = 32 * 1024 * 1024;
    private static final long KEEP_SHARED_MS = 60 * 60_000L;
    private static final String DIRECTORY = "shared-images";

    private long launchedAt;

    @PluginMethod
    public void shareImage(PluginCall call) {
        String data = call.getString("base64");
        String mimeType = call.getString("mimeType", "image/png").toLowerCase(Locale.ROOT);
        if (data == null || data.isEmpty() || data.length() > MAX_BASE64_LENGTH) {
            call.reject("An image is required");
            return;
        }
        if (!mimeType.startsWith("image/")) {
            call.reject("Only images can be shared");
            return;
        }
        File file;
        try {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            file = write(bytes, FileNames.sanitize(call.getString("filename"), "image.png"));
        } catch (IllegalArgumentException invalid) {
            call.reject("The image must be base64");
            return;
        } catch (IOException failed) {
            call.reject("Could not prepare the image", failed);
            return;
        }

        Context context = getContext();
        Uri uri = FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", file);
        String title = call.getString("title", "");
        Intent send = new Intent(Intent.ACTION_SEND)
            .setType(mimeType)
            .putExtra(Intent.EXTRA_STREAM, uri)
            .putExtra(Intent.EXTRA_TITLE, title)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        String text = call.getString("text");
        if (text != null && !text.isEmpty()) send.putExtra(Intent.EXTRA_TEXT, text);
        // The share sheet shows a preview, and the target can read the file, only through the clip data.
        send.setClipData(ClipData.newUri(context.getContentResolver(), title, uri));

        int mutable = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0;
        PendingIntent chosen = PendingIntent.getBroadcast(
            context,
            0,
            new Intent(context, ShareTargetReceiver.class).setPackage(context.getPackageName()),
            PendingIntent.FLAG_UPDATE_CURRENT | mutable
        );
        launchedAt = SystemClock.elapsedRealtime();
        startActivityForResult(call, Intent.createChooser(send, title, chosen.getIntentSender()), "shareClosed");
    }

    @ActivityCallback
    private void shareClosed(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject outcome = new JSObject();
        outcome.put("shared", ShareTargetReceiver.chosenAt >= launchedAt);
        call.resolve(outcome);
    }

    private File write(byte[] bytes, String name) throws IOException {
        File directory = new File(getContext().getCacheDir(), DIRECTORY);
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("No cache directory");
        File[] old = directory.listFiles();
        long cutoff = System.currentTimeMillis() - KEEP_SHARED_MS;
        if (old != null) {
            for (File stale : old) {
                if (stale.lastModified() < cutoff) stale.delete();
            }
        }
        File file = new File(directory, name);
        try (FileOutputStream output = new FileOutputStream(file)) {
            output.write(bytes);
        }
        return file;
    }
}
