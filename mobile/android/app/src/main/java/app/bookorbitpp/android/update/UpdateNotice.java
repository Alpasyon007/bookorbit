package app.bookorbitpp.android.update;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import app.bookorbitpp.android.MainActivity;
import app.bookorbitpp.android.R;

/** Android closes the app to replace it and does not open it again, so the new version says it is there. */
final class UpdateNotice {

    private static final String PREFS = "bookorbitpp.update";
    private static final String KEY_INSTALLING = "installing";
    private static final String CHANNEL = "app_updates";
    private static final int NOTIFICATION_ID = 4090;

    private UpdateNotice() {}

    static void expect(Context context, long versionCode) {
        prefs(context).edit().putLong(KEY_INSTALLING, versionCode).commit();
    }

    /** Only for an update started here: an install from a computer needs no telling. */
    static void updated(Context context) {
        PackageFacts installed = PackageFacts.installed(context);
        boolean expected = prefs(context).getLong(KEY_INSTALLING, -1) == installed.versionCode();
        prefs(context).edit().clear().apply();
        if (!expected || !allowed(context)) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(
            new NotificationChannel(CHANNEL, context.getString(R.string.update_channel), NotificationManager.IMPORTANCE_DEFAULT)
        );
        PendingIntent open = PendingIntent.getActivity(
            context,
            0,
            new Intent(context, MainActivity.class).setAction(Intent.ACTION_MAIN).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );
        manager.notify(
            NOTIFICATION_ID,
            new NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_download)
                .setContentTitle(context.getString(R.string.update_installed))
                .setContentText(context.getString(R.string.update_installed_detail, installed.versionName()))
                .setContentIntent(open)
                .setAutoCancel(true)
                .build()
        );
    }

    private static boolean allowed(Context context) {
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return false;
        return (
            android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        );
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
