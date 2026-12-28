package com.fnts.sleep;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;

/**
 * Reads a body clock from the nights logged and tells how hard a new wake-up
 * time will be, morning by morning.
 *
 * <p>The model, kept simple on purpose:
 * <ul>
 *   <li>The body clock is where you have <em>actually</em> been waking up,
 *       recent nights weighing most (half-life of two days): the clock follows
 *       the light it got lately, not the plan you had.</li>
 *   <li>Getting up earlier than that clock is like flying east: the body
 *       catches up about {@value #ADVANCE_PER_DAY} minutes a day when it gets
 *       daylight on waking. Getting up later is like flying west, which is
 *       easier — about {@value #DELAY_PER_DAY} minutes a day.</li>
 *   <li>Falling asleep much more than an hour before your usual bedtime rarely
 *       works (the evening "forbidden zone" for sleep), so the first nights of
 *       an earlier schedule are short ones, and that debt adds to the gap.</li>
 *   <li>A morning is rated by the gap left between the clock and the alarm,
 *       plus half the sleep missed the night before.</li>
 * </ul>
 */
public final class SleepCoach {

    /** Minutes a day the body clock moves earlier, with morning light. */
    public static final int ADVANCE_PER_DAY = 45;
    /** Minutes a day the body clock moves later. */
    public static final int DELAY_PER_DAY = 90;
    /** How much earlier than usual sleep can still come: the forbidden zone starts past it. */
    public static final int EARLIEST_BEFORE_USUAL = 60;
    /** Minutes it takes to fall asleep, give or take. */
    public static final int LATENCY = 15;
    /** One step of the gentle plan: this much earlier each morning. */
    public static final int RAMP_STEP = 30;
    /** Nights needed in the last {@link #WINDOW_DAYS} days before reading a clock. */
    public static final int MIN_NIGHTS = 3;
    public static final int WINDOW_DAYS = 14;
    /** A gap this small is lost in the noise: already there. */
    public static final int ALIGNED = 20;
    /** Mornings shown at most in the hard-start plan. */
    public static final int MAX_PLAN_DAYS = 10;

    public enum Level { GOOD, OKAY, ROUGH, HARD }

    /**
     * A night as the coach reads it: when it started and ended (a broken
     * night spans all its pieces) and how long was really slept.
     *
     * @param asleep minutes slept, every sleep of the night counted
     */
    public record Night(LocalDate wakeDate, int bedMinute, int wakeMinute, Integer quality,
                        boolean alarm, int asleep) {
        /** A night slept in one go. */
        public Night(LocalDate wakeDate, int bedMinute, int wakeMinute, Integer quality,
                     boolean alarm) {
            this(wakeDate, bedMinute, wakeMinute, quality, alarm,
                    SleepMath.duration(bedMinute, wakeMinute));
        }

        int duration() {
            return asleep;
        }

        int mid() {
            return SleepMath.midSleep(bedMinute, wakeMinute);
        }
    }

    /** One morning of the plan, with the bedtime of the night before it. */
    public record PlanDay(LocalDate date, int wakeMinute, int bedMinute, int expectedSleep,
                          int gap, Level level, int focusFrom) {}

    /** One morning of the gentle plan: a little earlier each day. */
    public record RampDay(LocalDate date, int wakeMinute, int bedMinute) {}

    /**
     * @param gap minutes the target sits before the body clock (negative: after it)
     * @param start the first morning the plan covers
     * @param days the hard start: the target from the first morning on
     * @param ramp the gentle way: a step a day from tomorrow, empty when not needed
     * @param readyOn the first morning of the hard start rated good, or null past the plan
     */
    public record Plan(int targetWake, LocalDate start, int gap, List<PlanDay> days,
                       List<RampDay> ramp, LocalDate readyOn) {}

    /**
     * @param nights nights in the last {@link #WINDOW_DAYS} days
     * @param enough whether that is enough to read a body clock
     * @param bodyWake when the body expects to wake, weighted to recent nights
     * @param bodyBed when it expects to fall asleep
     * @param midSleep the middle of its night
     * @param averageSleep average night over the last 7 days
     * @param debt sleep missed over the last 7 days against the need
     * @param wakeSpread how much wake-up times wander (standard deviation)
     * @param socialJetLag gap between weekend and weekday mid-sleep
     * @param alarmPercent share of mornings woken by an alarm
     * @param averageQuality average rating, 1 to 5
     */
    public record Analysis(int nights, boolean enough, Integer bodyWake, Integer bodyBed,
                           Integer midSleep, Integer averageSleep, int debt, Integer wakeSpread,
                           Integer socialJetLag, Integer alarmPercent, Double averageQuality,
                           Plan plan) {}

    private SleepCoach() {}

    /**
     * @param all nights logged, any order
     * @param today the user's local date
     * @param need sleep needed a night, minutes
     * @param targetWake the wake-up aimed for, or null
     * @param targetFrom its first morning, or null for the next one
     */
    public static Analysis analyse(List<Night> all, LocalDate today, int need,
                                   Integer targetWake, LocalDate targetFrom) {
        List<Night> window = all.stream()
                .filter(n -> !n.wakeDate().isAfter(today)
                        && n.wakeDate().isAfter(today.minusDays(WINDOW_DAYS)))
                .toList();
        List<Night> week = window.stream()
                .filter(n -> n.wakeDate().isAfter(today.minusDays(7)))
                .toList();

        Integer averageSleep = week.isEmpty() ? null
                : (int) Math.round(week.stream().mapToInt(Night::duration).average().orElse(0));
        int debt = week.stream().mapToInt(n -> Math.max(0, need - n.duration())).sum();
        Integer alarmPercent = window.isEmpty() ? null
                : (int) Math.round(100.0 * window.stream().filter(Night::alarm).count() / window.size());
        List<Integer> ratings = window.stream().map(Night::quality)
                .filter(q -> q != null).toList();
        Double averageQuality = ratings.isEmpty() ? null
                : Math.round(ratings.stream().mapToInt(Integer::intValue).average().orElse(0) * 10) / 10.0;

        boolean enough = window.size() >= MIN_NIGHTS;
        if (window.isEmpty()) {
            return new Analysis(0, false, null, null, null, averageSleep, debt, null, null,
                    alarmPercent, averageQuality, null);
        }

        List<Double> weights = window.stream()
                .map(n -> Math.pow(0.5, ChronoUnit.DAYS.between(n.wakeDate(), today) / 2.0))
                .toList();
        int bodyWake = SleepMath.circularMean(window.stream().map(Night::wakeMinute).toList(), weights);
        int bodyBed = SleepMath.circularMean(window.stream().map(Night::bedMinute).toList(), weights);
        int midSleep = SleepMath.circularMean(window.stream().map(Night::mid).toList(), weights);
        Integer wakeSpread = window.size() < 2 ? null
                : SleepMath.spread(window.stream().map(Night::wakeMinute).toList());

        List<Integer> freeMids = window.stream().filter(n -> isFreeDay(n.wakeDate()))
                .map(Night::mid).toList();
        List<Integer> workMids = window.stream().filter(n -> !isFreeDay(n.wakeDate()))
                .map(Night::mid).toList();
        Integer socialJetLag = freeMids.isEmpty() || workMids.isEmpty() ? null
                : Math.abs(SleepMath.signedDiff(SleepMath.circularMean(freeMids),
                        SleepMath.circularMean(workMids)));

        Plan plan = null;
        if (enough && targetWake != null) {
            boolean todayLogged = window.stream().anyMatch(n -> n.wakeDate().equals(today));
            LocalDate first = todayLogged ? today.plusDays(1) : today;
            LocalDate start = targetFrom != null && targetFrom.isAfter(first) ? targetFrom : first;
            plan = plan(bodyWake, bodyBed, targetWake, start, today, need, debt);
        }
        return new Analysis(window.size(), enough, bodyWake, bodyBed, midSleep, averageSleep,
                debt, wakeSpread, socialJetLag, alarmPercent, averageQuality, plan);
    }

    /** Saturday and Sunday mornings: the ones most people wake without a reason to. */
    static boolean isFreeDay(LocalDate date) {
        return date.getDayOfWeek() == DayOfWeek.SATURDAY || date.getDayOfWeek() == DayOfWeek.SUNDAY;
    }

    static Plan plan(int bodyWake, int bodyBed, int target, LocalDate start, LocalDate today,
                     int need, int debt) {
        int gap = SleepMath.signedDiff(bodyWake, target);
        boolean earlier = gap > 0;
        int size = Math.abs(gap);
        int rate = earlier ? ADVANCE_PER_DAY : DELAY_PER_DAY;

        List<PlanDay> days = new ArrayList<>();
        LocalDate readyOn = null;
        for (int k = 0; k < MAX_PLAN_DAYS; k++) {
            int left = Math.max(0, size - k * rate);
            int adapted = size - left;
            int clockBed = SleepMath.wrap(bodyBed + (earlier ? -adapted : adapted));

            // Bedtimes as minutes before the alarm: as close to the full need as
            // the body lets you fall asleep.
            int ideal = need + LATENCY;
            int earliest = Math.floorMod(target - clockBed, SleepMath.DAY) + EARLIEST_BEFORE_USUAL;
            int before = Math.min(ideal, earliest);
            int expectedSleep = Math.max(0, before - LATENCY);
            int shortBy = Math.max(0, need - expectedSleep);
            int carried = k == 0 ? Math.min(45, debt / 6) : 0;

            int effective = left + shortBy / 2 + carried;
            Level level = levelFor(effective);
            int focusFrom = SleepMath.wrap(target + 120 + (earlier ? left : 0));
            days.add(new PlanDay(start.plusDays(k), target, SleepMath.wrap(target - before),
                    expectedSleep, earlier ? left : -left, level, focusFrom));
            if (level == Level.GOOD) {
                readyOn = start.plusDays(k);
                break;
            }
        }

        List<RampDay> ramp = new ArrayList<>();
        if (earlier && gap > RAMP_STEP) {
            for (int i = 1; ; i++) {
                int wake = SleepMath.wrap(bodyWake - Math.min(gap, i * RAMP_STEP));
                ramp.add(new RampDay(today.plusDays(i), wake, SleepMath.wrap(wake - need - LATENCY)));
                if (i * RAMP_STEP >= gap) break;
            }
        }
        return new Plan(target, start, gap, days, ramp, readyOn);
    }

    static Level levelFor(int effectiveGap) {
        if (effectiveGap <= ALIGNED) return Level.GOOD;
        if (effectiveGap <= 60) return Level.OKAY;
        if (effectiveGap <= 120) return Level.ROUGH;
        return Level.HARD;
    }
}
