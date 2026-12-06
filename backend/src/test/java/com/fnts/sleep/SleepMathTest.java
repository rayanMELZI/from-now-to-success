package com.fnts.sleep;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;

import org.junit.jupiter.api.Test;

class SleepMathTest {

    @Test
    void aNightCrossesMidnight() {
        assertEquals(480, SleepMath.duration(23 * 60, 7 * 60));
        assertEquals(480, SleepMath.duration(60, 9 * 60)); // 01:00 → 09:00
        assertEquals(90, SleepMath.duration(14 * 60, 15 * 60 + 30)); // a nap
    }

    @Test
    void midSleepIsHalfwayAcrossMidnight() {
        assertEquals(3 * 60, SleepMath.midSleep(23 * 60, 7 * 60));
        assertEquals(5 * 60, SleepMath.midSleep(60, 9 * 60));
    }

    @Test
    void differencesGoTheShortWayRound() {
        assertEquals(60, SleepMath.signedDiff(30, 23 * 60 + 30));
        assertEquals(-60, SleepMath.signedDiff(23 * 60 + 30, 30));
        assertEquals(120, SleepMath.signedDiff(9 * 60, 7 * 60));
    }

    @Test
    void theAverageOfTimesAroundMidnightStaysNearMidnight() {
        // The plain average of 23:00 and 01:00 would be noon.
        assertEquals(0, SleepMath.circularMean(List.of(23 * 60, 60)));
        assertEquals(8 * 60, SleepMath.circularMean(List.of(7 * 60, 9 * 60)));
    }

    @Test
    void weightsPullTheAverage() {
        int mean = SleepMath.circularMean(List.of(7 * 60, 11 * 60), List.of(1.0, 3.0));
        assertTrue(mean > 9 * 60 && mean < 11 * 60, "got " + mean);
    }

    @Test
    void spreadIsZeroForARegularSleeper() {
        assertEquals(0, SleepMath.spread(List.of(420, 420, 420)));
        assertEquals(60, SleepMath.spread(List.of(23 * 60, 60)));
    }
}
