package app.bookorbitpp.android.update;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Runs once in the new version: the downloaded package has done its job. */
public class AppReplacedReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) return;
        new UpdateFiles(context.getCacheDir()).clear();
        UpdateNotice.updated(context);
    }
}
