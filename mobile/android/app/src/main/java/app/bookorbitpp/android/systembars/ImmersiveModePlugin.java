package app.bookorbitpp.android.systembars;

import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Immersive reading. Capacitor's SystemBars plugin can hide the bars, but a swipe from the edge then
 * brings them back for good and the page reflows under them; here the swipe only shows them for a
 * moment over the page.
 */
@CapacitorPlugin(name = "BookOrbitImmersive")
public class ImmersiveModePlugin extends Plugin {

    private boolean immersive;

    @PluginMethod
    public void setImmersive(PluginCall call) {
        boolean requested = Boolean.TRUE.equals(call.getBoolean("immersive", false));
        getBridge().executeOnMainThread(() -> {
            immersive = requested;
            apply();
            call.resolve();
        });
    }

    /** Older Android versions drop the hidden state when another window takes focus. */
    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        if (immersive) apply();
    }

    private void apply() {
        Window window = getActivity().getWindow();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
        if (immersive) {
            controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            controller.hide(WindowInsetsCompat.Type.systemBars());
        } else {
            controller.show(WindowInsetsCompat.Type.systemBars());
        }
    }
}
