package app.bookorbitpp.android.audio;

import java.util.Locale;

/** The speeds the car's speed button steps through, wrapping back to the slowest. */
final class SpeedSteps {

    static final float[] STEPS = { 0.75f, 1f, 1.25f, 1.5f, 1.75f, 2f, 2.5f, 3f };

    private SpeedSteps() {}

    static float next(float current) {
        for (float step : STEPS) {
            if (step > current + 0.01f) return step;
        }
        return STEPS[0];
    }

    /** "1.5x", "2x". */
    static String label(float speed) {
        float rounded = Math.round(speed * 100) / 100f;
        if (rounded == (long) rounded) return String.format(Locale.ROOT, "%dx", (long) rounded);
        return String.format(Locale.ROOT, "%sx", Float.toString(rounded).replaceAll("0+$", ""));
    }
}
