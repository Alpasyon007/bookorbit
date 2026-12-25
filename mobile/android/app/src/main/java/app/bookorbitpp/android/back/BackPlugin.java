package app.bookorbitpp.android.back;

import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Hands the system Back button or gesture to the web client, which knows what is open and which page
 * comes before this one. Capacitor leaves Back to the activity, whose default is to close the app.
 * While no page is listening (still loading, or not the app's own) Back steps through the WebView's
 * history instead. A sign-in in progress has its own callback, added later and so asked first.
 */
@CapacitorPlugin(name = "BookOrbitBack")
public class BackPlugin extends Plugin {

    private static final String BACK_EVENT = "back";

    private final OnBackPressedCallback callback = new OnBackPressedCallback(true) {
        @Override
        public void handleOnBackPressed() {
            stepBack();
        }
    };

    @Override
    public void load() {
        getActivity().getOnBackPressedDispatcher().addCallback(getActivity(), callback);
    }

    @PluginMethod
    public void leaveApp(PluginCall call) {
        getBridge().executeOnMainThread(() -> {
            leave();
            call.resolve();
        });
    }

    private void stepBack() {
        if (hasListeners(BACK_EVENT)) {
            notifyListeners(BACK_EVENT, new JSObject());
            return;
        }
        WebView web = getBridge().getWebView();
        if (web.canGoBack()) web.goBack();
        else leave();
    }

    /** What Android itself does with Back: recent versions keep the app in the background, older ones finish it. */
    private void leave() {
        callback.setEnabled(false);
        getActivity().getOnBackPressedDispatcher().onBackPressed();
        callback.setEnabled(true);
    }
}
