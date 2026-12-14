package app.bookorbitpp.android.text;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * Puts recognised lines in reading order: rows top to bottom, each row left to right. The recogniser
 * reports blocks in its own order, which on a cover or a shelf photo is often column by column.
 */
public final class ReadingOrder {

    /** A recognised line and its box; a line without one has {@code positioned} false. */
    public record Line(String text, int left, int top, int right, int bottom, boolean positioned) {
        public static Line at(String text, int left, int top, int right, int bottom) {
            return new Line(text, left, top, right, bottom, true);
        }

        public static Line unplaced(String text) {
            return new Line(text, 0, 0, 0, 0, false);
        }

        int middle() {
            return (top + bottom) / 2;
        }
    }

    private ReadingOrder() {}

    public static List<String> sort(List<Line> lines) {
        List<Line> placed = new ArrayList<>();
        List<String> unplaced = new ArrayList<>();
        for (Line line : lines) {
            if (line.positioned()) placed.add(line);
            else unplaced.add(line.text());
        }
        placed.sort(Comparator.comparingInt(Line::top).thenComparingInt(Line::left));

        List<String> ordered = new ArrayList<>(lines.size());
        List<Line> row = new ArrayList<>();
        int rowBottom = Integer.MIN_VALUE;
        for (Line line : placed) {
            // A line whose middle sits within the row's first line belongs to that row.
            if (!row.isEmpty() && line.middle() > rowBottom) {
                flush(row, ordered);
            }
            if (row.isEmpty()) rowBottom = line.bottom();
            row.add(line);
        }
        flush(row, ordered);
        ordered.addAll(unplaced);
        return ordered;
    }

    private static void flush(List<Line> row, List<String> into) {
        row.sort(Comparator.comparingInt(Line::left));
        for (Line line : row) into.add(line.text());
        row.clear();
    }
}
