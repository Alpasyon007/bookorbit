package app.bookorbitpp.android.share;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.SystemClock;

/** Told by the system share sheet which app the user picked; the sheet itself only ever reports "closed". */
public class ShareTargetReceiver extends BroadcastReceiver {

    static volatile long chosenAt = 0;

    @Override
    public void onReceive(Context context, Intent intent) {
        chosenAt = SystemClock.elapsedRealtime();
    }
}
