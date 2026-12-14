package app.bookorbitpp.android.widget;

import android.content.Context;
import android.content.res.Configuration;
import android.os.Build;
import android.widget.RemoteViews;
import androidx.annotation.RequiresApi;

/**
 * Text and icon colours matching the widget's background drawables. Android 12+ gets the wallpaper
 * palette and both day and night colours, so a theme switch needs no redraw; older versions get the
 * app's own colours for the current mode.
 */
final class WidgetPalette {

    enum Role {
        TITLE,
        BODY,
        ON_BUTTON,
    }

    private final int[] day;
    private final int[] night;
    private final boolean dayNight;
    private final boolean nightNow;

    private WidgetPalette(int[] day, int[] night, boolean dayNight, boolean nightNow) {
        this.day = day;
        this.night = night;
        this.dayNight = dayNight;
        this.nightNow = nightNow;
    }

    static WidgetPalette of(Context context) {
        boolean nightNow = (context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) return dynamic(context, nightNow);
        return new WidgetPalette(
            new int[] { 0xFF1D1B20, 0xFF49454F, 0xFF1D192B },
            new int[] { 0xFFE6E0E9, 0xFFCAC4D0, 0xFFE8DEF8 },
            false,
            nightNow
        );
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private static WidgetPalette dynamic(Context context, boolean nightNow) {
        return new WidgetPalette(
            new int[] {
                context.getColor(android.R.color.system_neutral1_900),
                context.getColor(android.R.color.system_neutral2_700),
                context.getColor(android.R.color.system_accent2_900),
            },
            new int[] {
                context.getColor(android.R.color.system_neutral1_50),
                context.getColor(android.R.color.system_neutral2_200),
                context.getColor(android.R.color.system_accent2_100),
            },
            true,
            nightNow
        );
    }

    void text(RemoteViews views, int viewId, Role role) {
        apply(views, viewId, "setTextColor", role);
    }

    void tint(RemoteViews views, int viewId, Role role) {
        apply(views, viewId, "setColorFilter", role);
    }

    private void apply(RemoteViews views, int viewId, String method, Role role) {
        int dayColor = day[role.ordinal()];
        int nightColor = night[role.ordinal()];
        if (dayNight && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            views.setColorInt(viewId, method, dayColor, nightColor);
        } else {
            views.setInt(viewId, method, nightNow ? nightColor : dayColor);
        }
    }
}
