package app.bookorbitpp.android.audio;

import android.Manifest;
import android.content.ComponentName;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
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

/**
 * Bridge between the web audiobook player and {@link PlaybackService}. The web player reports its
 * state with {@code update}; transport requests from the system come back as {@code command} events.
 */
@CapacitorPlugin(
    name = "AudioPlayback",
    permissions = { @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = AudioPlaybackPlugin.NOTIFICATIONS) }
)
public class AudioPlaybackPlugin extends Plugin {

    static final String NOTIFICATIONS = "notifications";

    private final Handler main = new Handler(Looper.getMainLooper());
    private final PlaybackBridge.CommandSink sink = this::emit;

    /** Holds the service bound while a book is open, so the session survives pauses in the background. */
    private ListenableFuture<MediaController> controller;

    @Override
    public void load() {
        main.post(() -> PlaybackBridge.setCommandSink(sink));
    }

    @PluginMethod
    public void update(PluginCall call) {
        PlaybackSnapshot snapshot = PlaybackSnapshot.from(call.getData());
        if (snapshot == null) {
            call.reject("mediaId and title are required");
            return;
        }
        main.post(() -> {
            PlaybackBridge.publish(snapshot);
            connect();
        });
        call.resolve();
    }

    @PluginMethod
    public void setArtwork(PluginCall call) {
        String mediaId = call.getString("mediaId");
        String data = call.getString("data");
        if (mediaId == null) {
            call.reject("mediaId is required");
            return;
        }
        byte[] bytes = null;
        if (data != null) {
            try {
                bytes = Base64.decode(data, Base64.DEFAULT);
            } catch (IllegalArgumentException invalid) {
                call.reject("Artwork must be base64");
                return;
            }
        }
        byte[] artwork = bytes;
        main.post(() -> PlaybackBridge.setArtwork(mediaId, artwork));
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        main.post(this::disconnect);
        call.resolve();
    }

    /** Asks for the notification permission once on Android 13+; media notifications show without it but the shade hides them. */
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

    @Override
    protected void handleOnDestroy() {
        main.post(() -> {
            // A recreated activity may already have registered its own plugin instance.
            if (PlaybackBridge.clearCommandSink(sink)) disconnect();
        });
    }

    private void resolveNotifications(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", NotificationManagerCompat.from(getContext()).areNotificationsEnabled());
        call.resolve(result);
    }

    private void emit(PlaybackBridge.Command command) {
        JSObject data = new JSObject();
        data.put("action", command.action);
        if (command.positionMs >= 0) data.put("positionMs", command.positionMs);
        if (command.speed > 0) data.put("speed", command.speed);
        notifyListeners("command", data);
    }

    private void connect() {
        if (controller != null) return;
        SessionToken token = new SessionToken(getContext(), new ComponentName(getContext(), PlaybackService.class));
        DisconnectListener listener = new DisconnectListener();
        controller = new MediaController.Builder(getContext(), token).setListener(listener).buildAsync();
        listener.future = controller;
    }

    private void disconnect() {
        PlaybackBridge.clear();
        if (controller == null) return;
        MediaController.releaseFuture(controller);
        controller = null;
    }

    /** The service stopped on its own (task removed, or killed): bind again on the next update. */
    private final class DisconnectListener implements MediaController.Listener {

        private ListenableFuture<MediaController> future;

        @Override
        public void onDisconnected(MediaController disconnected) {
            if (controller == future) controller = null;
        }
    }
}
