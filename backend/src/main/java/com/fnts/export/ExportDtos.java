package com.fnts.export;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * Everything a user has put into the app, as one JSON document. Times are UTC
 * instants; texts keep their formatting marks (the CSV files hold plain text).
 */
public final class ExportDtos {

    private ExportDtos() {}

    public static final String FORMAT = "fnts-export/1";

    public record Export(String format,
                         Instant exportedAt,
                         Profile profile,
                         List<HabitEntry> habits,
                         List<CheckinEntry> checkins,
                         List<TimerRunEntry> timerRuns,
                         List<PlanEntry> plan,
                         List<PresetEntry> presets,
                         List<TaskEntry> tasks,
                         List<TagEntry> taskTags,
                         List<GroupEntry> taskGroups,
                         List<SleepNight> sleep) {}

    public record Profile(String username, String email, Instant memberSince,
                          String timezone, int reminderHour, int dayEndHour,
                          int weekStartDay, int totalPoints, int level,
                          boolean plannerEnabled, boolean tasksEnabled,
                          boolean sleepEnabled, int sleepNeedMinutes) {}

    /** A habit's settings and state, plus a tally of every answer it got. */
    public record HabitEntry(Long id, String name, String description,
                             String type, String schedule, String trackingMode,
                             int timesPerPeriod, int requiredStreak, int basePoints,
                             String status, int gauge, int currentStreak, int bestStreak,
                             LocalDate startDate, Instant createdAt, Instant archivedAt,
                             List<Long> prerequisiteIds,
                             Long goalSeconds, long bestCleanSeconds,
                             HabitTally tally) {}

    public record HabitTally(int done, int missed, int frozen, int missesWithReason,
                             int points, Double doneRate,
                             LocalDate firstAnswer, LocalDate lastAnswer) {}

    public record CheckinEntry(LocalDate date, String weekday, Long habitId, String habitName,
                               String status, boolean frozen, int points, String reason,
                               Instant answeredAt) {}

    public record TimerRunEntry(Long habitId, String habitName, Instant startedAt,
                                Instant endedAt, long durationSeconds, int milestonesHit,
                                String reason) {}

    public record PlanEntry(LocalDate date, String endTime, String title, boolean done,
                            Long habitId, Long taskId) {}

    public record PresetEntry(String name, List<PresetLineEntry> lines) {}

    public record PresetLineEntry(String endTime, String title, Long habitId) {}

    public record TaskEntry(Long id, String title, LocalDate dueDate, boolean done,
                            Instant doneAt, Instant createdAt, List<String> tags,
                            /** The name of the group it sits in; null for none. */
                            String group) {}

    public record TagEntry(String name, String color) {}

    public record GroupEntry(String name, String note, String color) {}

    /**
     * One night of the sleep log, under the morning it ended on; times are local.
     * bedTime and wakeTime are the main sleep, durationMinutes counts them all.
     *
     * @param otherSleeps the night's naps and second halves, "14:00-14:30"
     */
    public record SleepNight(LocalDate wakeDate, String bedTime, String wakeTime,
                             int durationMinutes, Integer quality, boolean alarm, String note,
                             List<String> otherSleeps) {}
}
