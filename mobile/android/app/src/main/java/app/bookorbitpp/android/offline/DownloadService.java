package app.bookorbitpp.android.offline;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.text.format.Formatter;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import app.bookorbitpp.android.R;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Keeps the process alive while downloads run, with an ongoing notification showing overall
 * progress and a "Cancel all" action. The engine does the work; this service only reflects it and
 * stops when nothing is left, or after a while of only waiting for the server.
 */
public class DownloadService extends Service {

    static final String ACTION_CANCEL_ALL = "app.bookorbitpp.android.offline.CANCEL_ALL";

    private static final String TAG = "BookOrbitOffline";
    private static final String CHANNEL = "offline_downloads";
    private static final int NOTIFICATION_ID = 4090;
    private static final long REFRESH_MS = 1000;
    /** Waiting jobs stay waiting after this, but without a foreground service holding the process. */
    private static final long WAIT_KEEPALIVE_MS = 10 * 60_000;
    private static final int PROGRESS_MAX = 1000;

    private static volatile boolean running;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Runnable refresh = this::refresh;
    private final Runnable waitCheck = this::scheduleRefresh;
    private final DownloadEngine.ActivityListener listener = () -> main.post(this::scheduleRefresh);
    private DownloadEngine engine;
    private DownloadEngine.Overview shown;
    private boolean refreshPending;
    private long lastRefresh;
    private long waitingSince;
    private boolean stopping;

    static boolean isRunning() {
        return running;
    }

    static void start(Context context) {
        try {
            ContextCompat.startForegroundService(context, new Intent(context, DownloadService.class));
        } catch (IllegalStateException | SecurityException notAllowed) {
            // Background start refused (Android 12+): downloads continue while the process lives and resume at the next app start.
            Log.w(TAG, "[offline.service] [fail] errorClass=" + notAllowed.getClass().getSimpleName() + " - foreground service not started");
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
        engine = OfflineModule.engine(this);
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager.getNotificationChannel(CHANNEL) == null) {
            manager.createNotificationChannel(new NotificationChannel(CHANNEL, getString(R.string.offline_channel), NotificationManager.IMPORTANCE_LOW));
        }
        engine.addActivityListener(listener);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            ServiceCompat.startForeground(this, NOTIFICATION_ID, build(shown), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } catch (RuntimeException notAllowed) {
            Log.w(TAG, "[offline.service] [fail] errorClass=" + notAllowed.getClass().getSimpleName() + " - could not enter the foreground");
            stopSelf();
            return START_NOT_STICKY;
        }
        stopping = false;
        if (intent != null && ACTION_CANCEL_ALL.equals(intent.getAction())) worker.execute(engine::cancelAll);
        scheduleRefresh();
        // Not sticky: unfinished jobs are resumed by OfflineModule when the app starts again.
        return START_NOT_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onTimeout(int startId, int foregroundServiceType) {
        // The daily dataSync allowance is used up (Android 15+): the jobs stay resumable.
        stop();
    }

    @Override
    public void onDestroy() {
        running = false;
        engine.removeActivityListener(listener);
        main.removeCallbacksAndMessages(null);
        worker.shutdown();
        super.onDestroy();
    }

    private void scheduleRefresh() {
        if (refreshPending || stopping) return;
        refreshPending = true;
        long delay = Math.max(0, lastRefresh + REFRESH_MS - SystemClock.elapsedRealtime());
        main.postDelayed(refresh, delay);
    }

    private void refresh() {
        refreshPending = false;
        lastRefresh = SystemClock.elapsedRealtime();
        if (worker.isShutdown()) return;
        worker.execute(() -> {
            DownloadEngine.Overview overview;
            try {
                overview = engine.overview();
            } catch (RuntimeException failed) {
                return;
            }
            main.post(() -> show(overview));
        });
    }

    private void show(DownloadEngine.Overview overview) {
        if (stopping) return;
        if (overview.idle()) {
            stop();
            return;
        }
        if (overview.transferring == 0) {
            long now = SystemClock.elapsedRealtime();
            if (waitingSince == 0) waitingSince = now;
            long waited = now - waitingSince;
            if (waited >= WAIT_KEEPALIVE_MS) {
                stop();
                return;
            }
            main.removeCallbacks(waitCheck);
            main.postDelayed(waitCheck, WAIT_KEEPALIVE_MS - waited);
        } else {
            waitingSince = 0;
            main.removeCallbacks(waitCheck);
        }
        shown = overview;
        NotificationManager manager = getSystemService(NotificationManager.class);
        try {
            manager.notify(NOTIFICATION_ID, build(overview));
        } catch (SecurityException revoked) {
            // Notifications turned off: the service keeps running regardless.
        }
    }

    private void stop() {
        stopping = true;
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    private Notification build(DownloadEngine.Overview overview) {
        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_download)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .addAction(0, getString(R.string.offline_cancel_all), cancelAllIntent());
        PendingIntent open = openAppIntent();
        if (open != null) builder.setContentIntent(open);
        if (overview == null) {
            return builder.setContentTitle(getString(R.string.offline_preparing)).setProgress(0, 0, true).build();
        }
        int jobs = overview.jobs();
        builder.setContentTitle(jobs == 1 && overview.title != null && !overview.title.isEmpty() ? overview.title : getResources().getQuantityString(R.plurals.offline_downloading_books, jobs, jobs));
        if (overview.transferring == 0) {
            return builder.setContentText(getString(R.string.offline_waiting)).setProgress(0, 0, true).build();
        }
        Long total = overview.bytesTotal;
        if (total != null && total > 0) {
            int progress = (int) Math.min(PROGRESS_MAX, overview.bytesDone * PROGRESS_MAX / total);
            builder.setContentText(getString(R.string.offline_bytes_progress, Formatter.formatShortFileSize(this, overview.bytesDone), Formatter.formatShortFileSize(this, total)));
            builder.setProgress(PROGRESS_MAX, progress, false);
        } else if (overview.itemsTotal > 0) {
            builder.setContentText(getResources().getQuantityString(R.plurals.offline_files_progress, overview.itemsTotal, overview.itemsDone, overview.itemsTotal));
            builder.setProgress(overview.itemsTotal, overview.itemsDone, false);
        } else {
            builder.setProgress(0, 0, true);
        }
        return builder.build();
    }

    private PendingIntent cancelAllIntent() {
        Intent cancel = new Intent(this, DownloadService.class).setAction(ACTION_CANCEL_ALL);
        return PendingIntent.getService(this, 1, cancel, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private PendingIntent openAppIntent() {
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (launch == null) return null;
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
}
