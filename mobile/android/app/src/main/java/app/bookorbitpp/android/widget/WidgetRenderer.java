package app.bookorbitpp.android.widget;

import android.app.PendingIntent;
import android.content.Context;
import android.graphics.Bitmap;
import android.os.Build;
import android.util.SizeF;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import androidx.annotation.Nullable;
import androidx.annotation.RequiresApi;
import app.bookorbitpp.android.R;
import java.util.LinkedHashMap;
import java.util.Map;

/** Builds the widget's views for one size, or every size at once on Android 12+. */
final class WidgetRenderer {

    private static final int PROGRESS_MAX = 1000;

    private final Context context;
    private final WidgetPalette palette;

    WidgetRenderer(Context context) {
        this.context = context;
        this.palette = WidgetPalette.of(context);
    }

    /** One set of views per breakpoint; the launcher shows the largest that fits and switches on resize without asking. */
    @RequiresApi(Build.VERSION_CODES.S)
    RemoteViews responsive(@Nullable WidgetBook book, boolean playing, @Nullable Bitmap cover) {
        Map<SizeF, RemoteViews> bySize = new LinkedHashMap<>();
        for (float[] breakpoint : WidgetSize.BREAKPOINTS) {
            bySize.put(new SizeF(breakpoint[0], breakpoint[1]), render(book, playing, cover, WidgetSize.choose(breakpoint[0], breakpoint[1])));
        }
        return new RemoteViews(bySize);
    }

    RemoteViews render(@Nullable WidgetBook book, boolean playing, @Nullable Bitmap cover, WidgetSize size) {
        if (book == null) return empty(size);
        RemoteViews views = new RemoteViews(context.getPackageName(), layoutFor(size));
        String title = book.title != null ? book.title : context.getString(R.string.widget_untitled);

        views.setOnClickPendingIntent(android.R.id.background, WidgetIntents.open(context, book.readRoute));
        views.setContentDescription(android.R.id.background, context.getString(R.string.widget_open_book, title));
        if (cover != null) views.setImageViewBitmap(R.id.widget_cover, cover);
        else views.setImageViewResource(R.id.widget_cover, R.drawable.widget_cover_placeholder);
        views.setProgressBar(R.id.widget_progress, PROGRESS_MAX, (int) Math.round(book.progress * PROGRESS_MAX), false);
        if (size.layout == WidgetSize.Layout.SMALL) return views;

        views.setTextViewText(R.id.widget_title, title);
        palette.text(views, R.id.widget_title, WidgetPalette.Role.TITLE);
        showText(views, R.id.widget_author, size.compact ? null : book.authors);
        showText(views, R.id.widget_percent, size.compact || !book.progressKnown ? null : context.getString(R.string.widget_percent, book.percent()));

        if (size.layout == WidgetSize.Layout.LARGE) {
            views.setTextViewText(R.id.widget_heading, context.getString(headingFor(book, playing)));
            palette.text(views, R.id.widget_heading, WidgetPalette.Role.BODY);
        }
        if (size.compact) {
            views.setInt(R.id.widget_title, "setMaxLines", 1);
            views.setViewVisibility(R.id.widget_actions, View.GONE);
            bindSideAction(views, book, playing);
        } else {
            bindActions(views, book, playing);
        }
        return views;
    }

    private void bindActions(RemoteViews views, WidgetBook book, boolean playing) {
        views.setViewVisibility(R.id.widget_actions, View.VISIBLE);
        views.setOnClickPendingIntent(R.id.widget_resume, WidgetIntents.resume(context, book.readRoute));
        palette.tint(views, R.id.widget_resume_icon, WidgetPalette.Role.ON_BUTTON);
        palette.text(views, R.id.widget_resume_label, WidgetPalette.Role.ON_BUTTON);
        if (book.listenBookId <= 0) {
            views.setViewVisibility(R.id.widget_listen, View.GONE);
            return;
        }
        views.setViewVisibility(R.id.widget_listen, View.VISIBLE);
        views.setOnClickPendingIntent(R.id.widget_listen, audioIntent(book, playing));
        views.setImageViewResource(R.id.widget_listen_icon, audioIcon(book, playing));
        views.setTextViewText(R.id.widget_listen_label, context.getString(audioLabel(book, playing)));
        palette.tint(views, R.id.widget_listen_icon, WidgetPalette.Role.ON_BUTTON);
        palette.text(views, R.id.widget_listen_label, WidgetPalette.Role.ON_BUTTON);
    }

    private void bindSideAction(RemoteViews views, WidgetBook book, boolean playing) {
        if (book.listenBookId <= 0) {
            views.setViewVisibility(R.id.widget_side_action, View.GONE);
            return;
        }
        views.setViewVisibility(R.id.widget_side_action, View.VISIBLE);
        views.setOnClickPendingIntent(R.id.widget_side_action, audioIntent(book, playing));
        views.setImageViewResource(R.id.widget_side_action, playing ? R.drawable.widget_ic_pause : R.drawable.widget_ic_play);
        views.setContentDescription(R.id.widget_side_action, context.getString(audioLabel(book, playing)));
        palette.tint(views, R.id.widget_side_action, WidgetPalette.Role.ON_BUTTON);
    }

    private RemoteViews empty(WidgetSize size) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_empty);
        views.setOnClickPendingIntent(android.R.id.background, WidgetIntents.open(context, WidgetRoutes.HOME));
        views.setContentDescription(android.R.id.background, context.getString(R.string.widget_open_app));
        palette.tint(views, R.id.widget_empty_icon, WidgetPalette.Role.BODY);
        palette.text(views, R.id.widget_empty_title, WidgetPalette.Role.TITLE);
        palette.text(views, R.id.widget_empty_detail, WidgetPalette.Role.BODY);
        if (size.layout == WidgetSize.Layout.SMALL) {
            views.setViewVisibility(R.id.widget_empty_detail, View.GONE);
            views.setTextViewTextSize(R.id.widget_empty_title, TypedValue.COMPLEX_UNIT_SP, 12);
        }
        return views;
    }

    private void showText(RemoteViews views, int viewId, @Nullable String text) {
        if (text == null) {
            views.setViewVisibility(viewId, View.GONE);
            return;
        }
        views.setViewVisibility(viewId, View.VISIBLE);
        views.setTextViewText(viewId, text);
        palette.text(views, viewId, WidgetPalette.Role.BODY);
    }

    private PendingIntent audioIntent(WidgetBook book, boolean playing) {
        return playing ? WidgetIntents.pause(context) : WidgetIntents.play(context, book.listenBookId);
    }

    private static int layoutFor(WidgetSize size) {
        switch (size.layout) {
            case SMALL:
                return R.layout.widget_small;
            case LARGE:
                return R.layout.widget_large;
            default:
                return R.layout.widget_medium;
        }
    }

    private static int headingFor(WidgetBook book, boolean playing) {
        if (playing) return R.string.widget_now_playing;
        return WidgetBook.KIND_AUDIOBOOK.equals(book.kind) ? R.string.widget_continue_listening : R.string.widget_continue_reading;
    }

    private static int audioIcon(WidgetBook book, boolean playing) {
        if (playing) return R.drawable.widget_ic_pause;
        return WidgetBook.KIND_AUDIOBOOK.equals(book.kind) ? R.drawable.widget_ic_play : R.drawable.widget_ic_headphones;
    }

    private static int audioLabel(WidgetBook book, boolean playing) {
        if (playing) return R.string.widget_pause;
        return WidgetBook.KIND_AUDIOBOOK.equals(book.kind) ? R.string.widget_play : R.string.widget_listen;
    }
}
