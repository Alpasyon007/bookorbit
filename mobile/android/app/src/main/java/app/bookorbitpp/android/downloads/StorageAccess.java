package app.bookorbitpp.android.downloads;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.activity.ComponentActivity;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;
import java.util.ArrayDeque;

/**
 * Write access to the public Downloads folder. Android 10+ needs no permission for it (MediaStore and
 * DownloadManager); before that the legacy storage permission is asked for once, when first needed.
 * Must be created before its activity starts, and used on the main thread.
 */
public final class StorageAccess {

    /** The activity that owns the single permission launcher. */
    public interface Host {
        StorageAccess storageAccess();
    }

    private record Waiting(Runnable granted, Runnable denied) {}

    private final ComponentActivity activity;
    private final ActivityResultLauncher<String> launcher;
    private final ArrayDeque<Waiting> waiting = new ArrayDeque<>();

    public StorageAccess(ComponentActivity activity) {
        this.activity = activity;
        launcher = activity.registerForActivityResult(new ActivityResultContracts.RequestPermission(), this::onResult);
    }

    public static StorageAccess of(Activity activity) {
        return activity instanceof Host host ? host.storageAccess() : null;
    }

    public void whenWritable(Runnable granted, Runnable denied) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q || hasLegacyPermission()) {
            granted.run();
            return;
        }
        waiting.add(new Waiting(granted, denied));
        if (waiting.size() == 1) launcher.launch(Manifest.permission.WRITE_EXTERNAL_STORAGE);
    }

    private boolean hasLegacyPermission() {
        return ContextCompat.checkSelfPermission(activity, Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
    }

    private void onResult(boolean granted) {
        while (!waiting.isEmpty()) {
            Waiting next = waiting.poll();
            (granted ? next.granted() : next.denied()).run();
        }
    }
}
