package app.bookorbitpp.android.widget;

/** Which layout a widget of a given size gets. Sizes are in dp. Immutable. */
final class WidgetSize {

    enum Layout {
        /** Cover and progress. */
        SMALL,
        /** Cover beside title, author, progress and actions. */
        MEDIUM,
        /** A heading, a larger cover with title and author, then progress and full-width actions. */
        LARGE,
    }

    static final float WIDE_MIN_WIDTH_DP = 180f;
    static final float MEDIUM_MIN_HEIGHT_DP = 64f;
    static final float ROOMY_MIN_HEIGHT_DP = 110f;
    static final float LARGE_MIN_HEIGHT_DP = 180f;

    /**
     * The smallest size of each distinct look, for Android 12+, which shows the largest one that fits.
     * Pairs of width and height, smallest first.
     */
    static final float[][] BREAKPOINTS = {
        { 1f, 1f },
        { WIDE_MIN_WIDTH_DP, MEDIUM_MIN_HEIGHT_DP },
        { WIDE_MIN_WIDTH_DP, ROOMY_MIN_HEIGHT_DP },
        { WIDE_MIN_WIDTH_DP, LARGE_MIN_HEIGHT_DP },
    };

    final Layout layout;

    /** A medium widget too short for author and buttons: one line of title, progress, and a single round action. */
    final boolean compact;

    private WidgetSize(Layout layout, boolean compact) {
        this.layout = layout;
        this.compact = compact;
    }

    static WidgetSize choose(float widthDp, float heightDp) {
        if (widthDp < WIDE_MIN_WIDTH_DP || heightDp < MEDIUM_MIN_HEIGHT_DP) return new WidgetSize(Layout.SMALL, false);
        if (heightDp >= LARGE_MIN_HEIGHT_DP) return new WidgetSize(Layout.LARGE, false);
        return new WidgetSize(Layout.MEDIUM, heightDp < ROOMY_MIN_HEIGHT_DP);
    }

    /**
     * Before Android 12 the launcher reports a range: the portrait shape is the minimum width by the
     * maximum height, the landscape shape the other way round. Missing values (0) mean a medium widget.
     */
    static WidgetSize fromOptions(int minWidth, int minHeight, int maxWidth, int maxHeight, boolean portrait) {
        int width = portrait ? minWidth : maxWidth;
        int height = portrait ? maxHeight : minHeight;
        if (width <= 0 || height <= 0) return choose(WIDE_MIN_WIDTH_DP, ROOMY_MIN_HEIGHT_DP);
        return choose(width, height);
    }
}
