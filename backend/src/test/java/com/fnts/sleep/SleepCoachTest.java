package com.fnts.sleep;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.fnts.sleep.SleepCoach.Analysis;
import com.fnts.sleep.SleepCoach.Level;
import com.fnts.sleep.SleepCoach.Night;
import com.fnts.sleep.SleepCoach.Plan;

class SleepCoachTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 9); // a Wednesday

    /** {@code days} nights in a row up to this morning, same times each. */
    private static List<Night> nights(int days, int bed, int wake) {
        List<Night> out = new ArrayList<>();
        for (int i = days - 1; i >= 0; i--) {
            out.add(new Night(TODAY.minusDays(i), bed, wake, 3, false));
        }
        return out;
    }

    @Test
    void tooFewNightsGiveNoPlan() {
        Analysis a = SleepCoach.analyse(nights(2, 60, 540), TODAY, 480, 420, null);
        assertFalse(a.enough());
        assertNull(a.plan());
        assertEquals(480, a.averageSleep());
    }

    @Test
    void nothingLoggedStillAnswers() {
        Analysis a = SleepCoach.analyse(List.of(), TODAY, 480, 420, null);
        assertEquals(0, a.nights());
        assertNull(a.bodyWake());
    }

    @Test
    void theBodyClockIsWhereYouHaveBeenWaking() {
        Analysis a = SleepCoach.analyse(nights(7, 60, 9 * 60), TODAY, 480, null, null);
        assertTrue(a.enough());
        assertEquals(9 * 60, a.bodyWake());
        assertEquals(60, a.bodyBed());
        assertEquals(5 * 60, a.midSleep());
        assertEquals(0, a.debt());
        assertEquals(0, a.wakeSpread());
    }

    @Test
    void recentLateMorningsPullTheClockLater() {
        List<Night> list = new ArrayList<>(nights(7, 60, 9 * 60));
        list.removeIf(n -> !n.wakeDate().isBefore(TODAY.minusDays(1)));
        list.add(new Night(TODAY.minusDays(1), 4 * 60, 12 * 60, 2, false));
        list.add(new Night(TODAY, 4 * 60, 12 * 60, 2, false));
        Analysis a = SleepCoach.analyse(list, TODAY, 480, null, null);
        assertTrue(a.bodyWake() > 10 * 60, "got " + a.bodyWake());
        assertTrue(a.bodyWake() < 12 * 60, "got " + a.bodyWake());
    }

    @Test
    void shortNightsAddUpToADebt() {
        Analysis a = SleepCoach.analyse(nights(7, 60, 7 * 60), TODAY, 480, null, null);
        assertEquals(7 * 120, a.debt());
        assertEquals(360, a.averageSleep());
    }

    @Test
    void aBigJumpEarlierStartsHardAndEasesDayByDay() {
        // Waking at 09:00, aiming for 07:00 from tomorrow.
        Analysis a = SleepCoach.analyse(nights(7, 60, 9 * 60), TODAY, 480, 7 * 60,
                TODAY.plusDays(1));
        Plan plan = a.plan();
        assertNotNull(plan);
        assertEquals(120, plan.gap());
        assertEquals(TODAY.plusDays(1), plan.start());
        List<Level> levels = plan.days().stream().map(d -> d.level()).toList();
        assertEquals(Level.HARD, levels.getFirst());
        assertEquals(Level.GOOD, levels.getLast());
        for (int i = 1; i < levels.size(); i++) {
            assertTrue(levels.get(i).ordinal() <= levels.get(i - 1).ordinal(), levels.toString());
        }
        assertEquals(plan.days().getLast().date(), plan.readyOn());
        // The first night can't start much before the usual 01:00.
        assertEquals(0, plan.days().getFirst().bedMinute());
        assertEquals(405, plan.days().getFirst().expectedSleep());
        // Hard thinking waits for the body's own morning.
        assertEquals(7 * 60 + 120 + 120, plan.days().getFirst().focusFrom());
    }

    @Test
    void theGentleWayStepsHalfAnHourAMorning() {
        Analysis a = SleepCoach.analyse(nights(7, 60, 9 * 60), TODAY, 480, 7 * 60, null);
        var ramp = a.plan().ramp();
        assertEquals(4, ramp.size());
        assertEquals(8 * 60 + 30, ramp.getFirst().wakeMinute());
        assertEquals(TODAY.plusDays(1), ramp.getFirst().date());
        assertEquals(7 * 60, ramp.getLast().wakeMinute());
        assertEquals(7 * 60 - 480 - 15 + 1440, ramp.getLast().bedMinute());
    }

    @Test
    void aTargetYouAlreadyKeepIsGoodAtOnce() {
        Analysis a = SleepCoach.analyse(nights(7, 23 * 60, 7 * 60), TODAY, 480, 7 * 60, null);
        Plan plan = a.plan();
        assertEquals(0, plan.gap());
        assertEquals(1, plan.days().size());
        assertEquals(Level.GOOD, plan.days().getFirst().level());
        assertTrue(plan.ramp().isEmpty());
    }

    @Test
    void wakingLaterIsTheEasyDirection() {
        Analysis a = SleepCoach.analyse(nights(7, 23 * 60, 7 * 60), TODAY, 480, 9 * 60, null);
        Plan plan = a.plan();
        assertEquals(-120, plan.gap());
        assertTrue(plan.ramp().isEmpty());
        assertTrue(plan.days().size() <= 3);
    }

    @Test
    void aMorningAlreadyLoggedMovesThePlanToTomorrow() {
        Analysis a = SleepCoach.analyse(nights(5, 60, 9 * 60), TODAY, 480, 7 * 60, TODAY);
        assertEquals(TODAY.plusDays(1), a.plan().start());
    }

    @Test
    void weekendsLaterThanWeekdaysShowAsSocialJetLag() {
        List<Night> list = new ArrayList<>();
        for (int i = 0; i < 14; i++) {
            LocalDate d = TODAY.minusDays(i);
            boolean free = SleepCoach.isFreeDay(d);
            list.add(free ? new Night(d, 2 * 60, 10 * 60, 4, false)
                    : new Night(d, 23 * 60, 7 * 60, 3, true));
        }
        Analysis a = SleepCoach.analyse(list, TODAY, 480, null, null);
        assertEquals(180, a.socialJetLag());
        assertEquals(71, a.alarmPercent());
    }
}
