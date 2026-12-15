package app.bookorbitpp.android.selection;

import android.app.Activity;
import android.view.ActionMode;
import android.view.Menu;
import android.view.MenuInflater;
import android.view.View;
import android.widget.PopupMenu;

/**
 * A floating action mode that draws nothing. The WebView fills its menu and keeps the selection and
 * its handles as with the system's mode, but no toolbar covers the page.
 */
final class QuietActionMode extends ActionMode {

    private final Activity activity;
    private final Callback callback;
    private final Menu menu;
    private final MenuInflater inflater;
    private CharSequence title;
    private CharSequence subtitle;
    private View customView;
    private boolean finished;

    QuietActionMode(Activity activity, Callback callback) {
        this.activity = activity;
        this.callback = callback;
        // PopupMenu is the public way to get a working Menu without showing anything.
        this.menu = new PopupMenu(activity, activity.getWindow().getDecorView()).getMenu();
        this.inflater = activity.getMenuInflater();
        setType(TYPE_FLOATING);
    }

    /** Creates and prepares the menu as the system does before it shows a floating mode. */
    boolean begin() {
        if (!callback.onCreateActionMode(this, menu)) return false;
        invalidate();
        return true;
    }

    @Override
    public void invalidate() {
        if (!finished) callback.onPrepareActionMode(this, menu);
    }

    @Override
    public void finish() {
        if (finished) return;
        finished = true;
        callback.onDestroyActionMode(this);
    }

    @Override
    public void setTitle(CharSequence title) {
        this.title = title;
    }

    @Override
    public void setTitle(int resId) {
        title = activity.getString(resId);
    }

    @Override
    public void setSubtitle(CharSequence subtitle) {
        this.subtitle = subtitle;
    }

    @Override
    public void setSubtitle(int resId) {
        subtitle = activity.getString(resId);
    }

    @Override
    public void setCustomView(View view) {
        customView = view;
    }

    @Override
    public Menu getMenu() {
        return menu;
    }

    @Override
    public CharSequence getTitle() {
        return title;
    }

    @Override
    public CharSequence getSubtitle() {
        return subtitle;
    }

    @Override
    public View getCustomView() {
        return customView;
    }

    @Override
    public MenuInflater getMenuInflater() {
        return inflater;
    }
}
