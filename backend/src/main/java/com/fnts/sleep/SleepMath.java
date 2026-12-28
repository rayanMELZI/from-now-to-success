package com.fnts.sleep;

import java.util.List;

/**
 * Clock arithmetic for sleep times. Times are minutes after midnight, and a
 * clock is a circle: 23:30 and 00:30 are an hour apart, not 23 hours, so
 * averages and spreads are taken on the circle rather than on the number line.
 */
public final class SleepMath {

    public static final int DAY = 1440;

    private SleepMath() {}

    /** Any minute count brought back onto the clock, 0..1439. */
    public static int wrap(int minute) {
        return Math.floorMod(minute, DAY);
    }

    /** Minutes from bedtime to wake-up, across midnight if need be. */
    public static int duration(int bedMinute, int wakeMinute) {
        return Math.floorMod(wakeMinute - bedMinute, DAY);
    }

    /** The middle of the night: the marker chronobiology reads a body clock by. */
    public static int midSleep(int bedMinute, int wakeMinute) {
        return wrap(bedMinute + duration(bedMinute, wakeMinute) / 2);
    }

    /** Whether two stretches of the clock share any minute, across midnight if need be. */
    public static boolean overlap(int bedA, int wakeA, int bedB, int wakeB) {
        return Math.floorMod(bedB - bedA, DAY) < duration(bedA, wakeA)
                || Math.floorMod(bedA - bedB, DAY) < duration(bedB, wakeB);
    }

    /**
     * Where another sleep starts, in minutes from the main sleep's bedtime:
     * on whichever side of it its middle is nearest. A 14:00 nap after a
     * 23:00 → 07:00 night comes after it (+900), a 19:00 doze before (-240).
     */
    public static int offsetFrom(int mainBed, int mainWake, int bed, int wake) {
        int start = Math.floorMod(bed - mainBed, DAY);
        double gap = start + duration(bed, wake) / 2.0 - duration(mainBed, mainWake) / 2.0;
        return gap > DAY / 2.0 ? start - DAY : start;
    }

    /**
     * The stretch a broken night really spans: the main sleep, grown by the
     * other sleeps that come within {@code maxGap} minutes of it — asleep at
     * 23:00, up at 2, back to sleep from 3 to 7 is a night from 23:00 to 7.
     * A nap far from the night is left out. Returns {bed, wake}.
     */
    public static int[] span(int mainBed, int mainWake, List<int[]> others, int maxGap) {
        int lo = 0;
        int hi = duration(mainBed, mainWake);
        boolean grown = true;
        while (grown) {
            grown = false;
            for (int[] other : others) {
                int start = offsetFrom(mainBed, mainWake, other[0], other[1]);
                int end = start + duration(other[0], other[1]);
                if (start <= hi + maxGap && end > hi) {
                    hi = end;
                    grown = true;
                }
                if (end >= lo - maxGap && start < lo) {
                    lo = start;
                    grown = true;
                }
            }
        }
        if (hi - lo >= DAY) return new int[] {mainBed, mainWake};
        return new int[] {wrap(mainBed + lo), wrap(mainBed + hi)};
    }

    /** How far {@code a} is after {@code b}, the short way round: -719..720. */
    public static int signedDiff(int a, int b) {
        int d = Math.floorMod(a - b, DAY);
        return d > DAY / 2 ? d - DAY : d;
    }

    /** The weighted average of clock times, taken on the circle. */
    public static int circularMean(List<Integer> minutes, List<Double> weights) {
        double x = 0;
        double y = 0;
        for (int i = 0; i < minutes.size(); i++) {
            double angle = 2 * Math.PI * minutes.get(i) / DAY;
            x += weights.get(i) * Math.cos(angle);
            y += weights.get(i) * Math.sin(angle);
        }
        if (Math.abs(x) < 1e-9 && Math.abs(y) < 1e-9) return minutes.getFirst();
        return wrap((int) Math.round(Math.atan2(y, x) * DAY / (2 * Math.PI)));
    }

    /** The plain average of clock times, taken on the circle. */
    public static int circularMean(List<Integer> minutes) {
        return circularMean(minutes, minutes.stream().map(m -> 1.0).toList());
    }

    /** How much clock times wander around their average: a standard deviation in minutes. */
    public static int spread(List<Integer> minutes) {
        if (minutes.size() < 2) return 0;
        int mean = circularMean(minutes);
        double sum = 0;
        for (int m : minutes) {
            int d = signedDiff(m, mean);
            sum += (double) d * d;
        }
        return (int) Math.round(Math.sqrt(sum / minutes.size()));
    }
}
