package app.bookorbitpp.android.audio;

import androidx.annotation.Nullable;

/**
 * The sleep timer's arithmetic, as the web player has it: a duration timer counts down to a
 * wall-clock deadline whether or not audio plays; an end-of-chapter timer fires when the playhead
 * reaches the chapter's end and follows the listener to the chapter a seek lands in.
 * Times are on the {@code SystemClock.elapsedRealtime()} clock; positions on the whole-book timeline.
 */
final class SleepTimer {

    /** How far before a chapter's end the playhead may be and still count as there. */
    static final long CHAPTER_END_TOLERANCE_MS = 250;
    /** The soonest a check is scheduled again, so a playhead parked right at the end does not spin. */
    static final long MIN_CHECK_DELAY_MS = 100;

    enum Mode {
        OFF,
        DURATION,
        END_OF_CHAPTER,
    }

    private Mode mode = Mode.OFF;
    private long deadline;
    private long chapterEndMs;
    private long rewindMs;

    Mode mode() {
        return mode;
    }

    long rewindMs() {
        return rewindMs;
    }

    long chapterEndMs() {
        return chapterEndMs;
    }

    void off() {
        mode = Mode.OFF;
        rewindMs = 0;
    }

    void startDuration(long now, long durationMs, long rewind) {
        mode = Mode.DURATION;
        deadline = now + Math.max(0, durationMs);
        rewindMs = Math.max(0, rewind);
    }

    void startEndOfChapter(long endMs, long rewind) {
        mode = Mode.END_OF_CHAPTER;
        chapterEndMs = Math.max(0, endMs);
        rewindMs = Math.max(0, rewind);
    }

    /** Only a duration timer can be extended; returns whether it was. */
    boolean extend(long addMs) {
        if (mode != Mode.DURATION) return false;
        deadline += addMs;
        return true;
    }

    /** After a seek, an end-of-chapter timer waits for the end of the chapter the listener is now in. */
    void retarget(@Nullable Long endMs) {
        if (mode == Mode.END_OF_CHAPTER && endMs != null) chapterEndMs = endMs;
    }

    /** Null when off, -1 while waiting for a chapter's end, otherwise what is left of the duration. */
    @Nullable
    Long remainingMs(long now) {
        return switch (mode) {
            case OFF -> null;
            case END_OF_CHAPTER -> -1L;
            case DURATION -> Math.max(0, deadline - now);
        };
    }

    boolean due(long now, long absoluteMs) {
        return switch (mode) {
            case OFF -> false;
            case DURATION -> now >= deadline;
            case END_OF_CHAPTER -> absoluteMs >= chapterEndMs - CHAPTER_END_TOLERANCE_MS;
        };
    }

    /** How long until the timer should be checked again; -1 when nothing needs checking (off, or a chapter timer while paused). */
    long nextCheckDelay(long now, long absoluteMs, float speed, boolean playing) {
        return switch (mode) {
            case OFF -> -1;
            case DURATION -> Math.max(0, deadline - now);
            case END_OF_CHAPTER -> {
                if (!playing) yield -1;
                long left = chapterEndMs - CHAPTER_END_TOLERANCE_MS - absoluteMs;
                yield Math.max(MIN_CHECK_DELAY_MS, (long) (left / Math.max(PlayerSpec.MIN_SPEED, speed)));
            }
        };
    }

    /** Where the playhead rests once the timer stopped playback, the rewind included. */
    long restingPosition(long absoluteMs) {
        long base = mode == Mode.END_OF_CHAPTER ? chapterEndMs : absoluteMs;
        return Math.max(0, base - rewindMs);
    }
}
