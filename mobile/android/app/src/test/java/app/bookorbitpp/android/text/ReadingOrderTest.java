package app.bookorbitpp.android.text;

import static org.junit.Assert.assertEquals;

import java.util.List;
import org.junit.Test;

public class ReadingOrderTest {

    @Test
    public void readsRowsTopToBottomAndEachRowLeftToRight() {
        List<String> lines = ReadingOrder.sort(
            List.of(
                ReadingOrder.Line.at("Author", 10, 200, 120, 230),
                ReadingOrder.Line.at("right", 200, 102, 300, 128),
                ReadingOrder.Line.at("Title", 10, 100, 150, 130),
                ReadingOrder.Line.unplaced("loose")
            )
        );
        assertEquals(List.of("Title", "right", "Author", "loose"), lines);
    }

    @Test
    public void keepsLinesOnSeparateRowsWhenTheyDoNotOverlap() {
        List<String> lines = ReadingOrder.sort(List.of(ReadingOrder.Line.at("second", 0, 40, 50, 60), ReadingOrder.Line.at("first", 100, 0, 150, 20)));
        assertEquals(List.of("first", "second"), lines);
    }
}
