package app.bookorbitpp.android.downloads;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.widget.Toast;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import app.bookorbitpp.android.R;
import java.util.concurrent.atomic.AtomicInteger;

/** What the user sees about a download: a toast at once, and a notification that opens a saved file. */
public final class DownloadNotices {

    private static final String CHANNEL = "downloads";
    private static final AtomicInteger NEXT_ID = new AtomicInteger(4100);
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    private DownloadNotices() {}

    public static void started(Context context, String name) {
        toast(context, context.getString(R.string.download_started, name));
    }

    public static void failed(Context context) {
        toast(context, context.getString(R.string.download_failed));
    }

    /** DownloadManager posts its own notification; a file the app wrote itself gets this one. */
    public static void saved(Context context, String name, Uri uri, String mimeType) {
        toast(context, context.getString(R.string.download_saved, name));
        if (!canNotify(context)) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager.getNotificationChannel(CHANNEL) == null) {
            manager.createNotificationChannel(
                new NotificationChannel(CHANNEL, context.getString(R.string.download_channel), NotificationManager.IMPORTANCE_LOW)
            );
        }
        Intent open = new Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, mimeType)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        int id = NEXT_ID.incrementAndGet();
        PendingIntent tap = PendingIntent.getActivity(
            context,
            id,
            Intent.createChooser(open, name).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );
        NotificationCompat.Builder notification = new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_download)
            .setContentTitle(name)
            .setContentText(context.getString(R.string.download_saved_detail))
            .setContentIntent(tap)
            .setAutoCancel(true);
        try {
            NotificationManagerCompat.from(context).notify(id, notification.build());
        } catch (SecurityException revoked) {
            // The toast already said it.
        }
    }

    private static boolean canNotify(Context context) {
        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            return false;
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    private static void toast(Context context, String text) {
        Context app = context.getApplicationContext();
        MAIN.post(() -> Toast.makeText(app, text, Toast.LENGTH_SHORT).show());
    }
}
