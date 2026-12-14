package app.bookorbitpp.android.offline;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class ProgressThrottleTest {

    @Test
    public void allowsAtMostFourProgressEventsPerSecondPerJob() {
        ProgressThrottle throttle = new ProgressThrottle();
        int allowed = 0;
        for (long now = 1000; now < 2000; now += 10) {
            if (throttle.tryProgress("a", now)) allowed++;
        }
        assertTrue(allowed <= 4);
        assertTrue(allowed >= 3);
    }

    @Test
    public void jobsAreThrottledSeparately() {
        ProgressThrottle throttle = new ProgressThrottle();
        assertTrue(throttle.tryProgress("a", 1000));
        assertTrue(throttle.tryProgress("b", 1000));
        assertFalse(throttle.tryProgress("a", 1100));
    }

    @Test
    public void aStateChangeRestartsTheInterval() {
        ProgressThrottle throttle = new ProgressThrottle();
        throttle.stateChanged("a", 1000);
        assertFalse(throttle.tryProgress("a", 1200));
        assertTrue(throttle.tryProgress("a", 1250));
        throttle.forget("a");
        assertTrue(throttle.tryProgress("a", 1260));
    }
}
