package app.bookorbitpp.android.update;

import android.os.Build;
import android.os.SystemClock;
import android.util.Log;
import app.bookorbitpp.android.offline.FileFetch;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/**
 * The `BookOrbitAppUpdate` plugin: downloads the package the server offers, checks it and opens
 * Android's installer. Nothing here starts on its own; every step is a call from the update page.
 */
@CapacitorPlugin(name = "BookOrbitAppUpdate")
public class AppUpdatePlugin extends Plugin {

    private static final String TAG = "BookOrbitUpdate";
    private static final String PACKAGE_PATH = "/api/v1/bookorbitpp/app-update/package?sha256=";
    private static final long PROGRESS_INTERVAL_MS = 250;

    private static final class Download {

        final UpdateSpec spec;
        final FileFetch fetch;
        /** A page that was reloaded asks again for the download it finds running. */
        final List<PluginCall> calls = new ArrayList<>();
        volatile long bytesDone;

        Download(UpdateSpec spec, FileFetch fetch) {
            this.spec = spec;
            this.fetch = fetch;
        }
    }

    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final UpdateInstaller.Listener installListener = failure -> notifyListeners("installStopped", new JSObject().put("code", failure.name()));
    private UpdateFiles files;
    /** Guarded by this. */
    private Download current;

    @Override
    public void load() {
        files = new UpdateFiles(getContext().getCacheDir());
        UpdateInstaller.setListener(installListener);
    }

    @Override
    protected void handleOnDestroy() {
        UpdateInstaller.removeListener(installListener);
        synchronized (this) {
            if (current != null) current.fetch.stop();
        }
        io.shutdown();
    }

    @PluginMethod
    public void state(PluginCall call) {
        PackageFacts installed = PackageFacts.installed(getContext());
        JSObject result = new JSObject();
        result.put("packageName", installed.packageName());
        result.put("versionCode", installed.versionCode());
        result.put("versionName", installed.versionName());
        result.put("signers", new JSArray(installed.signers()));
        result.put("sdk", Build.VERSION.SDK_INT);
        result.put("canInstall", getContext().getPackageManager().canRequestPackageInstalls());
        String ready = files.readyDigest();
        result.put("readySha256", ready == null ? JSONObject.NULL : ready);
        synchronized (this) {
            result.put("downloading", current == null ? JSONObject.NULL : progress(current));
        }
        call.resolve(result);
    }

    /** Resolves once the package is on the phone and checked. */
    @PluginMethod
    public void download(PluginCall call) {
        UpdateSpec spec = spec(call);
        if (spec == null) return;
        Download started;
        synchronized (this) {
            if (current != null) {
                if (current.spec.equals(spec)) current.calls.add(call);
                else reject(call, UpdateFailure.BUSY);
                return;
            }
            started = new Download(spec, new FileFetch(getContext()));
            started.calls.add(call);
            current = started;
        }
        io.execute(() -> run(started));
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        synchronized (this) {
            if (current != null) current.fetch.stop();
        }
        call.resolve();
    }

    /** Resolves when Android has the package and shows its confirmation; `installStopped` says if it ended without installing. */
    @PluginMethod
    public void install(PluginCall call) {
        UpdateSpec spec = spec(call);
        if (spec == null) return;
        io.execute(() -> {
            try {
                File apk = files.ready(spec.sha256());
                if (!apk.isFile()) throw new UpdateException(UpdateFailure.CORRUPT);
                requireUpdate(apk, spec);
                UpdateNotice.expect(getContext(), spec.versionCode());
                UpdateInstaller.start(getContext(), apk, spec);
                call.resolve();
            } catch (UpdateException refused) {
                if (refused.failure == UpdateFailure.CORRUPT) files.discard(spec.sha256());
                reject(call, refused.failure);
            } catch (RuntimeException failed) {
                Log.w(TAG, "[app_update.install] [fail] errorClass=" + failed.getClass().getSimpleName() + " - install could not start");
                reject(call, UpdateFailure.FAILED);
            }
        });
    }

    private void run(Download download) {
        UpdateFailure failure;
        long startedAt = SystemClock.elapsedRealtime();
        try {
            fetchAndCheck(download);
            failure = null;
        } catch (UpdateException refused) {
            failure = refused.failure;
        } catch (RuntimeException failed) {
            Log.w(TAG, "[app_update.download] errorClass=" + failed.getClass().getSimpleName() + " - unexpected failure");
            failure = UpdateFailure.FAILED;
        }
        long durationMs = SystemClock.elapsedRealtime() - startedAt;
        String about = " versionCode=" + download.spec.versionCode() + " durationMs=" + durationMs;
        if (failure == null) Log.i(TAG, "[app_update.download] [end]" + about + " - update ready to install");
        else Log.w(TAG, "[app_update.download] [fail]" + about + " errorClass=" + failure + " - update not downloaded");
        List<PluginCall> calls;
        synchronized (this) {
            current = null;
            calls = new ArrayList<>(download.calls);
        }
        for (PluginCall call : calls) {
            if (failure == null) call.resolve();
            else reject(call, failure);
        }
    }

    private void fetchAndCheck(Download download) throws UpdateException {
        UpdateSpec spec = download.spec;
        files.keepOnly(spec.sha256());
        File apk = files.ready(spec.sha256());
        if (!apk.isFile()) {
            File part = files.partial(spec.sha256());
            if (part == null) throw new UpdateException(UpdateFailure.STORAGE);
            fetch(download, part);
            if (!matches(part, spec)) {
                files.discard(spec.sha256());
                throw new UpdateException(UpdateFailure.CORRUPT);
            }
            if (!part.renameTo(apk)) throw new UpdateException(UpdateFailure.STORAGE);
        }
        try {
            requireUpdate(apk, spec);
        } catch (UpdateException refused) {
            files.discard(spec.sha256());
            throw refused;
        }
    }

    private void fetch(Download download, File part) throws UpdateException {
        long[] lastNotice = { 0 };
        FileFetch.Outcome outcome = download.fetch.fetch(PACKAGE_PATH + download.spec.sha256(), part, bytes -> {
            download.bytesDone = bytes;
            long now = SystemClock.elapsedRealtime();
            if (now - lastNotice[0] < PROGRESS_INTERVAL_MS) return;
            lastNotice[0] = now;
            notifyListeners("progress", progress(download));
        });
        switch (outcome) {
            case STORED:
                return;
            case STOPPED:
                throw new UpdateException(UpdateFailure.CANCELLED);
            case UNREACHABLE:
                throw new UpdateException(UpdateFailure.UNREACHABLE);
            case SIGNED_OUT:
                throw new UpdateException(UpdateFailure.SIGNED_OUT);
            case GONE:
                throw new UpdateException(UpdateFailure.GONE);
            case STORAGE:
                throw new UpdateException(UpdateFailure.STORAGE);
            default:
                throw new UpdateException(UpdateFailure.SERVER_ERROR);
        }
    }

    private void requireUpdate(File apk, UpdateSpec spec) throws UpdateException {
        UpdateFailure problem = UpdateRules.check(
            PackageFacts.installed(getContext()),
            PackageFacts.of(getContext(), apk),
            spec.versionCode(),
            Build.VERSION.SDK_INT
        );
        if (problem != null) throw new UpdateException(problem);
    }

    private static boolean matches(File file, UpdateSpec spec) throws UpdateException {
        try {
            return file.length() == spec.size() && Sha256.of(file).equals(spec.sha256());
        } catch (IOException unreadable) {
            throw new UpdateException(UpdateFailure.STORAGE);
        }
    }

    private static JSObject progress(Download download) {
        return new JSObject()
            .put("sha256", download.spec.sha256())
            .put("bytesDone", download.bytesDone)
            .put("bytesTotal", download.spec.size());
    }

    /** Null after rejecting a call that does not describe a package. */
    private static UpdateSpec spec(PluginCall call) {
        try {
            JSONObject release = call.getData();
            return new UpdateSpec(
                release.optLong("versionCode"),
                release.optString("versionName"),
                release.optLong("size"),
                release.optString("sha256")
            );
        } catch (IllegalArgumentException invalid) {
            reject(call, UpdateFailure.INVALID);
            return null;
        }
    }

    private static void reject(PluginCall call, UpdateFailure failure) {
        call.reject("App update failed: " + failure, failure.name());
    }
}
