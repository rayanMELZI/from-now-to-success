package com.fnts.export;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import org.junit.jupiter.api.Test;

import com.fnts.checkin.HabitLog;
import com.fnts.export.ExportDtos.CheckinEntry;
import com.fnts.export.ExportDtos.Export;
import com.fnts.export.ExportDtos.HabitEntry;
import com.fnts.export.ExportDtos.HabitTally;
import com.fnts.export.ExportDtos.SleepNight;

class ExportServiceTest {

    private static final LocalDate MONDAY = LocalDate.of(2026, 11, 2);

    private static HabitLog log(LocalDate date, HabitLog.Status status, boolean frozen,
                                String reason, int points) {
        HabitLog log = new HabitLog();
        log.setLogDate(date);
        log.setStatus(status);
        log.setFrozen(frozen);
        log.setReason(reason);
        log.setPointsAwarded(points);
        return log;
    }

    @Test
    void tallyCountsEveryKindOfAnswer() {
        HabitTally t = ExportService.tally(List.of(
                log(MONDAY.plusDays(2), HabitLog.Status.DONE, false, null, 15),
                log(MONDAY, HabitLog.Status.DONE, false, null, 10),
                log(MONDAY.plusDays(1), HabitLog.Status.MISSED, false, "sick", -5),
                log(MONDAY.plusDays(3), HabitLog.Status.MISSED, true, " ", 0)));
        assertEquals(2, t.done());
        assertEquals(2, t.missed());
        assertEquals(1, t.frozen());
        assertEquals(1, t.missesWithReason());
        assertEquals(20, t.points());
        assertEquals(0.5, t.doneRate());
        assertEquals(MONDAY, t.firstAnswer());
        assertEquals(MONDAY.plusDays(3), t.lastAnswer());
    }

    @Test
    void noAnswersMeansNoRate() {
        HabitTally t = ExportService.tally(List.of());
        assertNull(t.doneRate());
        assertNull(t.firstAnswer());
    }

    @Test
    void weekdayTableSplitsTheDoneRateByDayOfWeek() {
        HabitEntry run = new HabitEntry(1L, "**Run**", null, "BUILD", "DAILY", "SCHEDULED",
                1, 7, 10, "ACTIVE", 0, 0, 0, MONDAY, null, null, List.of(), null, 0,
                ExportService.tally(List.of()));
        List<CheckinEntry> checkins = List.of(
                checkin(MONDAY, "DONE"),
                checkin(MONDAY.plusWeeks(1), "MISSED"),
                checkin(MONDAY.plusDays(1), "DONE"));
        Export data = new Export(ExportDtos.FORMAT, Instant.now(), null, List.of(run), checkins,
                List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), List.of());

        String[] lines = ExportService.weekdaysCsv(data).split("\r\n");
        assertEquals("habit_id,habit,mon_done_rate,tue_done_rate,wed_done_rate,thu_done_rate,"
                + "fri_done_rate,sat_done_rate,sun_done_rate,answers", lines[0]);
        assertEquals("1,Run,0.5,1.0,,,,,,3", lines[1]);
        assertEquals(",All habits,0.5,1.0,,,,,,3", lines[2]);
    }

    @Test
    void sleepTableGivesHoursSleptInDecimals() {
        SleepNight night = new SleepNight(MONDAY, "23:30", "07:15", 465, 4, true, null, List.of());
        Export data = new Export(ExportDtos.FORMAT, Instant.now(), null, List.of(), List.of(),
                List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), List.of(night));

        String[] lines = ExportService.sleepCsv(data).split("\r\n");
        assertEquals("wake_date,weekday,bedtime,wake_time,hours_slept,quality,alarm,note,other_sleeps",
                lines[0]);
        assertEquals(MONDAY + ",Mon,23:30,07:15,7.8,4,true,,", lines[1]);
    }

    @Test
    void sleepTableListsTheOtherSleepsOfANight() {
        SleepNight night = new SleepNight(MONDAY, "23:00", "02:00", 450, null, false, null,
                List.of("03:00-07:00", "14:00-14:30"));
        Export data = new Export(ExportDtos.FORMAT, Instant.now(), null, List.of(), List.of(),
                List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), List.of(night));

        String[] lines = ExportService.sleepCsv(data).split("\r\n");
        assertEquals(MONDAY + ",Mon,23:00,02:00,7.5,,false,,03:00-07:00; 14:00-14:30", lines[1]);
    }

    private static CheckinEntry checkin(LocalDate date, String status) {
        return new CheckinEntry(date, "", 1L, "Run", status, false, 0, null, null);
    }
}
