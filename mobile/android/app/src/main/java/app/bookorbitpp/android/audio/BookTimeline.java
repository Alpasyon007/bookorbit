package app.bookorbitpp.android.audio;

import androidx.annotation.Nullable;
import java.util.List;

/**
 * A book's tracks laid end to end: converts between a place in a track and the whole-book
 * timeline chapters are given on. A track of unknown length counts as zero before it, as the
 * server does when it lays out chapters, and nothing after it can be reached until it is known.
 */
final class BookTimeline {

    /** Going back further than this into a chapter restarts it instead of going to the previous one. */
    static final long CHAPTER_RESTART_MS = 3_000;

    record Place(int index, long positionMs) {}

    /** A chapter's stretch of the book; {@code index} is -1 for the part before the first chapter, or a book without chapters. */
    record Span(int index, long startMs, @Nullable Long endMs, @Nullable String title) {}

    private final long[] durations;
    private final long[] chapterStarts;
    private final String[] chapterTitles;

    BookTimeline(List<PlayerSpec.Track> tracks, List<PlayerSpec.Chapter> chapters) {
        durations = new long[tracks.size()];
        for (int i = 0; i < durations.length; i++) {
            Long duration = tracks.get(i).durationMs();
            durations[i] = duration == null || duration < 0 ? -1 : duration;
        }
        chapterStarts = new long[chapters.size()];
        chapterTitles = new String[chapters.size()];
        for (int i = 0; i < chapterStarts.length; i++) {
            chapterStarts[i] = Math.max(0, chapters.get(i).startMs());
            chapterTitles[i] = chapters.get(i).title();
        }
    }

    int trackCount() {
        return durations.length;
    }

    @Nullable
    Long trackDuration(int index) {
        if (index < 0 || index >= durations.length || durations[index] < 0) return null;
        return durations[index];
    }

    /** Fills in a length the player found out; returns whether it was unknown before. */
    boolean learnTrackDuration(int index, long durationMs) {
        if (index < 0 || index >= durations.length || durations[index] >= 0 || durationMs <= 0) return false;
        durations[index] = durationMs;
        return true;
    }

    long trackStart(int index) {
        long start = 0;
        for (int i = 0; i < index && i < durations.length; i++) start += Math.max(0, durations[i]);
        return start;
    }

    long absolute(int index, long positionMs) {
        return trackStart(index) + Math.max(0, positionMs);
    }

    @Nullable
    Long totalMs() {
        long total = 0;
        for (long duration : durations) {
            if (duration < 0) return null;
            total += duration;
        }
        return total;
    }

    Place locate(long absoluteMs) {
        long remaining = Math.max(0, absoluteMs);
        for (int i = 0; i < durations.length; i++) {
            long duration = durations[i];
            if (duration < 0) return new Place(i, remaining);
            boolean last = i == durations.length - 1;
            if (remaining < duration || last) return new Place(i, last ? Math.min(remaining, duration) : remaining);
            remaining -= duration;
        }
        return new Place(0, 0);
    }

    long clamp(long absoluteMs) {
        Long total = totalMs();
        long clamped = Math.max(0, absoluteMs);
        return total == null ? clamped : Math.min(clamped, total);
    }

    int chapterCount() {
        return chapterStarts.length;
    }

    /** The chapter playing at {@code absoluteMs}, or -1 before the first one. */
    int chapterIndexAt(long absoluteMs) {
        int found = -1;
        for (int i = 0; i < chapterStarts.length; i++) {
            if (chapterStarts[i] <= absoluteMs) found = i;
            else break;
        }
        return found;
    }

    Span spanAt(long absoluteMs) {
        int index = chapterIndexAt(absoluteMs);
        if (index < 0) {
            Long end = chapterStarts.length > 0 ? Long.valueOf(chapterStarts[0]) : totalMs();
            return new Span(-1, 0, end, null);
        }
        Long end = index + 1 < chapterStarts.length ? Long.valueOf(chapterStarts[index + 1]) : totalMs();
        return new Span(index, chapterStarts[index], end, chapterTitles[index]);
    }

    /** Where the end-of-chapter sleep timer stops for a listener at {@code absoluteMs}; null when the book's end is unknown. */
    @Nullable
    Long chapterEndAt(long absoluteMs) {
        return spanAt(absoluteMs).endMs();
    }

    /** The start of the playing chapter, or of the one before it right after a chapter began. */
    long previousChapterTarget(long absoluteMs) {
        Span span = spanAt(absoluteMs);
        if (absoluteMs - span.startMs() > CHAPTER_RESTART_MS || span.index() <= 0) return span.startMs();
        return chapterStarts[span.index() - 1];
    }

    @Nullable
    Long nextChapterTarget(long absoluteMs) {
        int index = chapterIndexAt(absoluteMs);
        return index + 1 < chapterStarts.length ? Long.valueOf(chapterStarts[index + 1]) : null;
    }
}
