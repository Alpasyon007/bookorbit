package app.bookorbitpp.android.update;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;
import androidx.annotation.Nullable;
import java.io.File;
import java.io.IOException;
import java.io.OutputStream;

/** Hands a checked package to Android's installer, which asks the user before it replaces the app. */
final class UpdateInstaller {

    interface Listener {
        /** The installer stopped. On success the app is replaced and nobody is left to call. */
        void onInstallStopped(UpdateFailure failure);
    }

    private static final String ENTRY = "bookorbitpp.apk";

    @Nullable
    private static volatile Listener listener;

    private UpdateInstaller() {}

    static void setListener(Listener next) {
        listener = next;
    }

    /** A recreated activity may have set its own already. */
    static void removeListener(Listener old) {
        if (listener == old) listener = null;
    }

    /** Digests the bytes as they enter the installer, so what was checked is what gets installed. */
    static void start(Context context, File apk, UpdateSpec spec) throws UpdateException {
        PackageInstaller installer = context.getPackageManager().getPackageInstaller();
        abandonAll(installer);
        int id = -1;
        try {
            id = installer.createSession(params(context, spec));
            try (PackageInstaller.Session session = installer.openSession(id)) {
                String digest;
                try (OutputStream out = session.openWrite(ENTRY, 0, spec.size())) {
                    digest = Sha256.copy(apk, out);
                    session.fsync(out);
                }
                if (!digest.equals(spec.sha256())) throw new UpdateException(UpdateFailure.CORRUPT);
                session.commit(resultIntent(context, id).getIntentSender());
            }
        } catch (IOException full) {
            abandon(installer, id);
            throw new UpdateException(UpdateFailure.STORAGE);
        } catch (UpdateException refused) {
            abandon(installer, id);
            throw refused;
        } catch (RuntimeException refused) {
            abandon(installer, id);
            throw new UpdateException(UpdateFailure.FAILED);
        }
    }

    static void finished(int status) {
        Listener current = listener;
        if (current != null) current.onInstallStopped(failure(status));
    }

    private static UpdateFailure failure(int status) {
        switch (status) {
            case PackageInstaller.STATUS_FAILURE_ABORTED:
                return UpdateFailure.CANCELLED;
            case PackageInstaller.STATUS_FAILURE_BLOCKED:
                return UpdateFailure.BLOCKED;
            case PackageInstaller.STATUS_FAILURE_CONFLICT:
                return UpdateFailure.OTHER_KEY;
            case PackageInstaller.STATUS_FAILURE_INCOMPATIBLE:
                return UpdateFailure.ANDROID_TOO_OLD;
            case PackageInstaller.STATUS_FAILURE_INVALID:
                return UpdateFailure.CORRUPT;
            case PackageInstaller.STATUS_FAILURE_STORAGE:
                return UpdateFailure.STORAGE;
            default:
                return UpdateFailure.FAILED;
        }
    }

    private static PackageInstaller.SessionParams params(Context context, UpdateSpec spec) {
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(context.getPackageName());
        params.setSize(spec.size());
        // An app that installed itself once may otherwise be allowed to do so without asking.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED);
        }
        return params;
    }

    /** Mutable because the installer adds the outcome to it; explicit, so only this app's receiver gets it. */
    private static PendingIntent resultIntent(Context context, int sessionId) {
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) flags |= PendingIntent.FLAG_MUTABLE;
        return PendingIntent.getBroadcast(context, sessionId, new Intent(context, InstallResultReceiver.class), flags);
    }

    /** A session the user walked away from still holds a copy of the package. */
    private static void abandonAll(PackageInstaller installer) {
        for (PackageInstaller.SessionInfo session : installer.getMySessions()) abandon(installer, session.getSessionId());
    }

    private static void abandon(PackageInstaller installer, int id) {
        if (id < 0) return;
        try {
            installer.abandonSession(id);
        } catch (RuntimeException gone) {
            // Already finished or removed by the system.
        }
    }
}
