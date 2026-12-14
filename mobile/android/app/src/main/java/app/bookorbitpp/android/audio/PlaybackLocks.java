package app.bookorbitpp.android.audio;

import android.content.Context;
import android.net.wifi.WifiManager;
import android.os.PowerManager;

/**
 * Keeps the CPU and Wi-Fi awake while the web player intends to play. The audio output alone holds
 * the device awake only while samples flow, so a network stall with the screen off could otherwise
 * put the device to sleep before the stream recovers.
 */
final class PlaybackLocks {

    private static final String TAG = "BookOrbitPP:audiobook";
    private static final long WAKE_TIMEOUT_MS = 10 * 60 * 1000;

    private final PowerManager.WakeLock wakeLock;
    private final WifiManager.WifiLock wifiLock;

    @SuppressWarnings("deprecation")
    PlaybackLocks(Context context) {
        PowerManager power = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, TAG);
        wakeLock.setReferenceCounted(false);
        WifiManager wifi = (WifiManager) context.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        // FULL_LOW_LATENCY is ignored in the background, the case this lock exists for.
        wifiLock = wifi == null ? null : wifi.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, TAG);
        if (wifiLock != null) wifiLock.setReferenceCounted(false);
    }

    /** Called on every report while playing, which renews the timeout; it only runs out if the web player stops reporting. */
    void update(boolean playing) {
        if (playing) {
            wakeLock.acquire(WAKE_TIMEOUT_MS);
            if (wifiLock != null && !wifiLock.isHeld()) wifiLock.acquire();
        } else {
            release();
        }
    }

    void release() {
        if (wakeLock.isHeld()) wakeLock.release();
        if (wifiLock != null && wifiLock.isHeld()) wifiLock.release();
    }
}
