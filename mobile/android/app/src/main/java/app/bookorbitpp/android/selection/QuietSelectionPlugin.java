package app.bookorbitpp.android.selection;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Lets the readers start text selection without the system's floating toolbar. See {@link QuietSelection}. */
@CapacitorPlugin(name = "BookOrbitSelection")
public class QuietSelectionPlugin extends Plugin {

    @PluginMethod
    public void setQuiet(PluginCall call) {
        boolean quiet = Boolean.TRUE.equals(call.getBoolean("quiet", false));
        if (getActivity() instanceof QuietSelection.Host host) host.quietSelection().setQuiet(quiet);
        call.resolve();
    }
}
