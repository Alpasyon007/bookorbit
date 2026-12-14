package app.bookorbitpp.android.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class WidgetSizeTest {

    @Test
    public void narrowOrVeryShortWidgetsShowOnlyTheCover() {
        assertEquals(WidgetSize.Layout.SMALL, WidgetSize.choose(57, 57).layout);
        assertEquals(WidgetSize.Layout.SMALL, WidgetSize.choose(150, 300).layout);
        assertEquals(WidgetSize.Layout.SMALL, WidgetSize.choose(179, 200).layout);
        assertEquals(WidgetSize.Layout.SMALL, WidgetSize.choose(300, 50).layout);
    }

    @Test
    public void wideWidgetsGetTitleProgressAndActions() {
        WidgetSize roomy = WidgetSize.choose(250, 120);
        assertEquals(WidgetSize.Layout.MEDIUM, roomy.layout);
        assertFalse(roomy.compact);

        WidgetSize strip = WidgetSize.choose(300, 80);
        assertEquals(WidgetSize.Layout.MEDIUM, strip.layout);
        assertTrue(strip.compact);
    }

    @Test
    public void tallWideWidgetsGetTheLargeLayout() {
        assertEquals(WidgetSize.Layout.LARGE, WidgetSize.choose(180, 180).layout);
        assertEquals(WidgetSize.Layout.LARGE, WidgetSize.choose(320, 400).layout);
        assertEquals(WidgetSize.Layout.MEDIUM, WidgetSize.choose(320, 179).layout);
    }

    @Test
    public void readsTheShapeForTheCurrentOrientation() {
        assertEquals(WidgetSize.Layout.LARGE, WidgetSize.fromOptions(250, 100, 320, 200, true).layout);
        assertEquals(WidgetSize.Layout.MEDIUM, WidgetSize.fromOptions(250, 100, 320, 200, false).layout);
        assertEquals(WidgetSize.Layout.SMALL, WidgetSize.fromOptions(110, 110, 170, 140, true).layout);
    }

    @Test
    public void missingOptionsMeanARoomyMediumWidget() {
        WidgetSize size = WidgetSize.fromOptions(0, 0, 0, 0, true);
        assertEquals(WidgetSize.Layout.MEDIUM, size.layout);
        assertFalse(size.compact);
    }

    @Test
    public void breakpointsCoverEachLookOnceSmallestFirst() {
        WidgetSize[] chosen = new WidgetSize[WidgetSize.BREAKPOINTS.length];
        for (int i = 0; i < chosen.length; i++) chosen[i] = WidgetSize.choose(WidgetSize.BREAKPOINTS[i][0], WidgetSize.BREAKPOINTS[i][1]);
        assertEquals(WidgetSize.Layout.SMALL, chosen[0].layout);
        assertEquals(WidgetSize.Layout.MEDIUM, chosen[1].layout);
        assertTrue(chosen[1].compact);
        assertEquals(WidgetSize.Layout.MEDIUM, chosen[2].layout);
        assertFalse(chosen[2].compact);
        assertEquals(WidgetSize.Layout.LARGE, chosen[3].layout);
        for (int i = 1; i < WidgetSize.BREAKPOINTS.length; i++) {
            float previous = WidgetSize.BREAKPOINTS[i - 1][0] * WidgetSize.BREAKPOINTS[i - 1][1];
            assertTrue(WidgetSize.BREAKPOINTS[i][0] * WidgetSize.BREAKPOINTS[i][1] > previous);
        }
    }
}
