package app.bookorbitpp.android.selection;

import android.app.Activity;
import android.view.ActionMode;

/**
 * Whether text selected in the WebView starts without the system's floating toolbar (Copy, Share,
 * Select all). Readers turn it on so their own highlight menu is the one that shows; a text field
 * in focus turns it off again, so long-press Paste still works there.
 */
public final class QuietSelection {

    /** The activity that owns the state, for the plugin to reach. */
    public interface Host {
        QuietSelection quietSelection();
    }

    private volatile boolean quiet;

    public void setQuiet(boolean quiet) {
        this.quiet = quiet;
    }

    /** A new page starts with the system toolbar; a reader on it asks again once it opens. */
    public void reset() {
        quiet = false;
    }

    /**
     * For {@code Activity.onWindowStartingActionMode}: a silent action mode while quiet, or null for
     * the system's own. The page needs an action mode to keep its selection, so none is not an option.
     */
    public ActionMode startActionMode(Activity activity, ActionMode.Callback callback, int type) {
        if (!quiet || type != ActionMode.TYPE_FLOATING) return null;
        QuietActionMode mode = new QuietActionMode(activity, callback);
        return mode.begin() ? mode : null;
    }
}
