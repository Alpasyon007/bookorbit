package app.bookorbitpp.android.update;

import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.util.Log;
import androidx.core.content.IntentCompat;

/** Android's answers about an update: first the confirmation to show, then how it ended. */
public class InstallResultReceiver extends BroadcastReceiver {

    private static final String TAG = "BookOrbitUpdate";

    @Override
    public void onReceive(Context context, Intent intent) {
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirmation = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent.class);
            try {
                if (confirmation != null) {
                    context.startActivity(confirmation.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                    return;
                }
            } catch (ActivityNotFoundException | SecurityException refused) {
                Log.w(TAG, "[app_update.install] [fail] errorClass=" + refused.getClass().getSimpleName() + " - the installer could not be opened");
            }
            UpdateInstaller.finished(PackageInstaller.STATUS_FAILURE);
            return;
        }
        if (status == PackageInstaller.STATUS_SUCCESS) return;
        Log.w(TAG, "[app_update.install] [fail] status=" + status + " - Android did not install the update");
        UpdateInstaller.finished(status);
    }
}
