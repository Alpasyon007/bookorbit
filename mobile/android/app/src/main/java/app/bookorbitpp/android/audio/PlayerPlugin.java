package app.bookorbitpp.android.audio;

import android.Manifest;
import android.content.ComponentName;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import androidx.core.app.NotificationManagerCompat;
import androidx.media3.session.MediaController;
import androidx.media3.session.SessionToken;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.common.util.concurrent.ListenableFuture;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutionException;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The `BookOrbitPlayer` plugin (`player-plugin.ts`): the audiobook view's remote control for the
 * engine in {@link PlaybackService}. Playback does not depend on it; while a book is loaded from
 * here it keeps the service bound, so a paused book survives the app going to the background.
 */
@CapacitorPlugin(
    name = "BookOrbitPlayer",
    permissions = { @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = PlayerPlugin.NOTIFICATIONS) }
)
public class PlayerPlugin extends Plugin implements PlayerEvents.Listener {

    static final String NOTIFICATIONS = "notifications";

    private interface EngineAction {
        void run(AudioEngine engine) throws JSONException;
    }

    private record Waiting(PluginCall call, EngineAction action) {}

    private final Handler main = new Handler(Looper.getMainLooper());
    // Main thread only.
    private final List<Waiting> waiting = new ArrayList<>();
    private ListenableFuture<MediaController> controller;

    @Override
    public void load() {
        main.post(() -> PlayerEvents.add(this));
        ProgressSync.get(getContext()).flushSoon();
    }

    @Override
    protected void handleOnDestroy() {
        main.post(() -> {
            PlayerEvents.remove(this);
            disconnect();
        });
    }

    @PluginMethod
    public void load(PluginCall call) {
        PlayerSpec spec;
        try {
            spec = SpecParser.fromPlugin(call.getData());
        } catch (JSONException | IllegalArgumentException invalid) {
            call.reject("Invalid book: " + invalid.getMessage(), "INVALID");
            return;
        }
        withService(call, (engine) -> call.resolve(toJs(engine.load(spec))));
    }

    @PluginMethod
    public void play(PluginCall call) {
        withService(call, (engine) -> {
            engine.play();
            call.resolve();
        });
    }

    @PluginMethod
    public void pause(PluginCall call) {
        withEngine(call, AudioEngine::pause);
    }

    @PluginMethod
    public void seekTo(PluginCall call) {
        JSObject data = call.getData();
        Long positionMs = SpecParser.optLong(data, "positionMs");
        if (!data.has("index") || positionMs == null) {
            call.reject("index and positionMs are required", "INVALID");
            return;
        }
        int index = data.optInt("index", 0);
        withEngine(call, (engine) -> engine.seekTo(index, positionMs));
    }

    @PluginMethod
    public void setSpeed(PluginCall call) {
        Double speed = SpecParser.optDouble(call.getData(), "speed");
        if (speed == null) {
            call.reject("speed is required", "INVALID");
            return;
        }
        withEngine(call, (engine) -> engine.setSpeed(speed.floatValue()));
    }

    @PluginMethod
    public void setVolume(PluginCall call) {
        Double volume = SpecParser.optDouble(call.getData(), "volume");
        if (volume == null) {
            call.reject("volume is required", "INVALID");
            return;
        }
        withEngine(call, (engine) -> engine.setVolume(volume.floatValue()));
    }

    @PluginMethod
    public void setSkipIntervals(PluginCall call) {
        Long back = SpecParser.optLong(call.getData(), "skipBackMs");
        Long forward = SpecParser.optLong(call.getData(), "skipForwardMs");
        if (back == null || forward == null) {
            call.reject("skipBackMs and skipForwardMs are required", "INVALID");
            return;
        }
        withEngine(call, (engine) -> engine.setSkipIntervals(back, forward));
    }

    @PluginMethod
    public void setSleepTimer(PluginCall call) {
        JSONObject timer = call.getData().optJSONObject("timer");
        Long rewind = SpecParser.optLong(call.getData(), "rewindMs");
        long rewindMs = rewind == null ? 0 : Math.max(0, rewind);
        String mode = timer == null ? null : timer.optString("mode", null);
        Long durationMs = timer == null ? null : SpecParser.optLong(timer, "durationMs");
        Long chapterEndMs = timer == null ? null : SpecParser.optLong(timer, "chapterEndMs");
        EngineAction action;
        if ("off".equals(mode)) action = AudioEngine::sleepOff;
        else if ("duration".equals(mode) && durationMs != null) action = (engine) -> engine.sleepAfter(durationMs, rewindMs);
        else if ("endOfChapter".equals(mode) && chapterEndMs != null) action = (engine) -> engine.sleepAtChapterEnd(chapterEndMs, rewindMs);
        else {
            call.reject("timer must be off, duration with durationMs, or endOfChapter with chapterEndMs", "INVALID");
            return;
        }
        withEngine(call, action);
    }

    @PluginMethod
    public void extendSleepTimer(PluginCall call) {
        Long addMs = SpecParser.optLong(call.getData(), "addMs");
        if (addMs == null) {
            call.reject("addMs is required", "INVALID");
            return;
        }
        withEngine(call, (engine) -> engine.extendSleep(addMs));
    }

    @PluginMethod
    public void stop(PluginCall call) {
        main.post(() -> {
            AudioEngine engine = AudioEngine.current();
            if (engine != null) engine.stop();
            disconnect();
            call.resolve();
        });
    }

    @PluginMethod
    public void getState(PluginCall call) {
        main.post(() -> {
            AudioEngine engine = AudioEngine.current();
            call.resolve(toJs(engine != null ? engine.state() : PlayerState.idle(1f, 1f, System.currentTimeMillis())));
        });
    }

    /** Media notifications show without the permission on Android 13+, but the shade hides them. */
    @PluginMethod
    public void ensureNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || getPermissionState(NOTIFICATIONS) == PermissionState.GRANTED) {
            resolveNotifications(call);
            return;
        }
        requestPermissionForAlias(NOTIFICATIONS, call, "notificationsResult");
    }

    @PermissionCallback
    private void notificationsResult(PluginCall call) {
        resolveNotifications(call);
    }

    private void resolveNotifications(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", NotificationManagerCompat.from(getContext()).areNotificationsEnabled());
        call.resolve(result);
    }

    // Events

    @Override
    public void onState(PlayerState state) {
        notifyListeners("state", toJs(state));
    }

    @Override
    public void onTrackChanged(long bookId, int index) {
        JSObject data = book(bookId);
        data.put("index", index);
        notifyListeners("trackChanged", data);
    }

    @Override
    public void onEnded(long bookId) {
        notifyListeners("ended", book(bookId));
    }

    @Override
    public void onSleepTimerFired(long bookId) {
        notifyListeners("sleepTimerFired", book(bookId));
    }

    @Override
    public void onManifestStale(long bookId) {
        notifyListeners("manifestStale", book(bookId));
    }

    @Override
    public void onProgressSaved(long bookId, long revision, String capturedAt) {
        JSObject data = book(bookId);
        data.put("revision", revision);
        data.put("capturedAt", capturedAt);
        notifyListeners("progressSaved", data);
    }

    // Service binding

    /** Runs on the engine, starting the service first when it is not running. */
    private void withService(PluginCall call, EngineAction action) {
        main.post(() -> {
            connect();
            AudioEngine engine = AudioEngine.current();
            if (engine != null) run(call, engine, action);
            else waiting.add(new Waiting(call, action));
        });
    }

    /** Runs on the engine if there is one; without one there is nothing to control and the call just resolves. */
    private void withEngine(PluginCall call, EngineAction action) {
        main.post(() -> {
            AudioEngine engine = AudioEngine.current();
            if (engine == null || run(call, engine, action)) call.resolve();
        });
    }

    /** False when the action failed and the call was rejected. */
    private static boolean run(PluginCall call, AudioEngine engine, EngineAction action) {
        try {
            action.run(engine);
            return true;
        } catch (JSONException | RuntimeException failed) {
            call.reject("The player failed: " + failed.getClass().getSimpleName(), "FAILED");
            return false;
        }
    }

    /** Binding a controller creates the service and keeps it while a book is open here. */
    private void connect() {
        if (controller != null) return;
        SessionToken token = new SessionToken(getContext(), new ComponentName(getContext(), PlaybackService.class));
        DisconnectListener listener = new DisconnectListener();
        ListenableFuture<MediaController> future = new MediaController.Builder(getContext(), token).setListener(listener).buildAsync();
        listener.future = future;
        controller = future;
        future.addListener(() -> connected(future), main::post);
    }

    private void connected(ListenableFuture<MediaController> future) {
        boolean ok;
        try {
            future.get();
            ok = true;
        } catch (ExecutionException | InterruptedException | RuntimeException failed) {
            ok = false;
            if (controller == future) controller = null;
        }
        AudioEngine engine = AudioEngine.current();
        List<Waiting> ready = new ArrayList<>(waiting);
        waiting.clear();
        for (Waiting item : ready) {
            if (ok && engine != null) run(item.call(), engine, item.action());
            else item.call().reject("The player service did not start", "UNAVAILABLE");
        }
    }

    private void disconnect() {
        if (controller == null) return;
        MediaController.releaseFuture(controller);
        controller = null;
    }

    private static JSObject book(long bookId) {
        JSObject data = new JSObject();
        data.put("bookId", bookId);
        return data;
    }

    static JSObject toJs(PlayerState state) {
        JSObject js = new JSObject();
        js.put("bookId", state.bookId() == null ? JSONObject.NULL : state.bookId());
        js.put("index", state.index());
        js.put("positionMs", state.positionMs());
        js.put("durationMs", state.durationMs() == null ? JSONObject.NULL : state.durationMs());
        js.put("playing", state.playing());
        js.put("buffering", state.buffering());
        js.put("speed", (double) state.speed());
        js.put("volume", (double) state.volume());
        js.put("sleepRemainingMs", state.sleepRemainingMs() == null ? JSONObject.NULL : state.sleepRemainingMs());
        js.put("error", state.error() == null ? JSONObject.NULL : state.error());
        js.put("sampledAt", state.sampledAt());
        return js;
    }

    /** The service stopped on its own (killed, or released after a stop elsewhere): bind again next time. */
    private final class DisconnectListener implements MediaController.Listener {

        private ListenableFuture<MediaController> future;

        @Override
        public void onDisconnected(MediaController disconnected) {
            if (controller == future) controller = null;
        }
    }
}
