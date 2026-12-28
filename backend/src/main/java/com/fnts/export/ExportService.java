package com.fnts.export;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.fnts.checkin.HabitLog;
import com.fnts.checkin.HabitLogRepository;
import com.fnts.checkin.HabitTimerRun;
import com.fnts.checkin.HabitTimerRunRepository;
import com.fnts.common.ApiException;
import com.fnts.export.ExportDtos.CheckinEntry;
import com.fnts.export.ExportDtos.Export;
import com.fnts.export.ExportDtos.HabitEntry;
import com.fnts.export.ExportDtos.HabitTally;
import com.fnts.export.ExportDtos.PlanEntry;
import com.fnts.export.ExportDtos.PresetEntry;
import com.fnts.export.ExportDtos.PresetLineEntry;
import com.fnts.export.ExportDtos.Profile;
import com.fnts.export.ExportDtos.TagEntry;
import com.fnts.export.ExportDtos.GroupEntry;
import com.fnts.export.ExportDtos.SleepNight;
import com.fnts.export.ExportDtos.TaskEntry;
import com.fnts.export.ExportDtos.TimerRunEntry;
import com.fnts.habit.Habit;
import com.fnts.habit.HabitRepository;
import com.fnts.plan.PlanBlock;
import com.fnts.plan.PlanBlockRepository;
import com.fnts.plan.PlanPresetRepository;
import com.fnts.sleep.SleepEntryRepository;
import com.fnts.task.Task;
import com.fnts.task.TaskGroupRepository;
import com.fnts.task.TaskRepository;
import com.fnts.task.TaskTag;
import com.fnts.task.TaskTagRepository;
import com.fnts.user.Levels;
import com.fnts.user.User;
import com.fnts.user.UserRepository;

import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.SerializationFeature;

/**
 * Gathers everything a user has put into the app — habits, every check-in,
 * timer runs, the daily plan, presets, tasks and sleep — so they can study it
 * elsewhere. Texts are decrypted on the way out, like on any other read.
 */
@Service
public class ExportService {

    private final UserRepository users;
    private final HabitRepository habits;
    private final HabitLogRepository logs;
    private final HabitTimerRunRepository timerRuns;
    private final PlanBlockRepository planBlocks;
    private final PlanPresetRepository presets;
    private final TaskRepository tasks;
    private final TaskTagRepository tags;
    private final TaskGroupRepository groups;
    private final SleepEntryRepository sleep;
    private final ObjectMapper objectMapper;

    public ExportService(UserRepository users, HabitRepository habits, HabitLogRepository logs,
                         HabitTimerRunRepository timerRuns, PlanBlockRepository planBlocks,
                         PlanPresetRepository presets, TaskRepository tasks,
                         TaskTagRepository tags, TaskGroupRepository groups,
                         SleepEntryRepository sleep, ObjectMapper objectMapper) {
        this.users = users;
        this.habits = habits;
        this.logs = logs;
        this.timerRuns = timerRuns;
        this.planBlocks = planBlocks;
        this.presets = presets;
        this.tasks = tasks;
        this.groups = groups;
        this.tags = tags;
        this.sleep = sleep;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public Export export(Long userId) {
        User user = users.findById(userId)
                .orElseThrow(() -> ApiException.notFound("User not found"));

        List<HabitLog> allLogs = logs.findAllForUser(userId);
        Map<Long, List<HabitLog>> logsByHabit = new HashMap<>();
        for (HabitLog log : allLogs) {
            logsByHabit.computeIfAbsent(log.getHabit().getId(), id -> new ArrayList<>()).add(log);
        }

        List<HabitEntry> habitEntries = habits.findByUserIdOrderBySortOrderAscIdAsc(userId).stream()
                .map(h -> toEntry(h, logsByHabit.getOrDefault(h.getId(), List.of())))
                .toList();

        List<CheckinEntry> checkins = allLogs.stream()
                .map(log -> new CheckinEntry(log.getLogDate(), weekday(log.getLogDate().getDayOfWeek()),
                        log.getHabit().getId(), log.getHabit().getName(),
                        log.getStatus().name(), log.isFrozen(), log.getPointsAwarded(),
                        log.getReason(), log.getCreatedAt()))
                .toList();

        List<TimerRunEntry> runs = timerRuns.findByHabitUserIdOrderByStartedAtAscIdAsc(userId).stream()
                .map(ExportService::toEntry)
                .toList();

        List<PlanEntry> plan = planBlocks.findByUserIdOrderByPlanDateAscEndMinuteAscIdAsc(userId).stream()
                .map(ExportService::toEntry)
                .toList();

        List<PresetEntry> presetEntries = presets.findByUserIdOrderByIdAsc(userId).stream()
                .map(p -> new PresetEntry(p.getName(), p.getLines().stream()
                        .map(l -> new PresetLineEntry(clock(l.getEndMinute()), l.getTitle(),
                                l.getHabit() == null ? null : l.getHabit().getId()))
                        .toList()))
                .toList();

        List<TaskEntry> taskEntries = tasks.findByUserIdOrderByIdAsc(userId).stream()
                .map(t -> new TaskEntry(t.getId(), t.getTitle(), t.getDueDate(), t.isDone(),
                        t.getDoneAt(), t.getCreatedAt(),
                        t.getTags().stream().map(TaskTag::getName).sorted().toList(),
                        t.getGroup() == null ? null : t.getGroup().getName()))
                .toList();

        List<TagEntry> tagEntries = tags.findByUserIdOrderByIdAsc(userId).stream()
                .map(t -> new TagEntry(t.getName(), t.getColor()))
                .toList();

        List<GroupEntry> groupEntries = groups.findByUserIdOrderByIdAsc(userId).stream()
                .map(g -> new GroupEntry(g.getName(), g.getNote(), g.getColor()))
                .toList();

        List<SleepNight> nights = sleep.findByUserIdOrderByWakeDateAsc(userId).stream()
                .map(n -> new SleepNight(n.getWakeDate(), clock(n.getBedMinute()),
                        clock(n.getWakeMinute()), n.durationMinutes(), n.getQuality(),
                        n.isAlarm(), n.getNote(),
                        n.getExtra().stream()
                                .map(x -> clock(x.getBedMinute()) + "-" + clock(x.getWakeMinute()))
                                .toList()))
                .toList();

        Profile profile = new Profile(user.getUsername(), user.getEmail(), user.getCreatedAt(),
                user.getTimezone(), user.getReminderHour(), user.getDayEndHour(),
                user.getWeekStartDay(), user.getTotalPoints(), Levels.levelFor(user.getTotalPoints()),
                user.isPlannerEnabled(), user.isTasksEnabled(),
                user.isSleepEnabled(), user.getSleepNeedMinutes());

        return new Export(ExportDtos.FORMAT, Instant.now(), profile, habitEntries, checkins,
                runs, plan, presetEntries, taskEntries, tagEntries,
                groupEntries, nights);
    }

    /**
     * The same data as a ZIP: the full JSON document, one CSV per kind of
     * record (plain text, local times) and a short guide to the files.
     */
    @Transactional(readOnly = true)
    public byte[] exportZip(Long userId) {
        Export data = export(userId);
        ZoneId zone = zone(data.profile().timezone());

        Map<String, String> files = new LinkedHashMap<>();
        files.put("README.txt", readme(data));
        files.put("export.json", objectMapper.writer()
                .with(SerializationFeature.INDENT_OUTPUT)
                .writeValueAsString(data));
        files.put("habits.csv", habitsCsv(data));
        files.put("checkins.csv", checkinsCsv(data, zone));
        files.put("weekdays.csv", weekdaysCsv(data));
        files.put("timer_runs.csv", timerRunsCsv(data, zone));
        files.put("plan.csv", planCsv(data));
        files.put("tasks.csv", tasksCsv(data, zone));
        files.put("sleep.csv", sleepCsv(data));

        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes, StandardCharsets.UTF_8)) {
            for (Map.Entry<String, String> file : files.entrySet()) {
                zip.putNextEntry(new ZipEntry(file.getKey()));
                // A BOM tells spreadsheet apps the CSV is UTF-8, so accents survive.
                if (file.getKey().endsWith(".csv")) zip.write(new byte[] {(byte) 0xEF, (byte) 0xBB, (byte) 0xBF});
                zip.write(file.getValue().getBytes(StandardCharsets.UTF_8));
                zip.closeEntry();
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return bytes.toByteArray();
    }

    /* ------------------------------------------------------------ entries */

    private static HabitEntry toEntry(Habit h, List<HabitLog> habitLogs) {
        return new HabitEntry(h.getId(), h.getName(), h.getDescription(),
                h.getHabitType().name(), h.getSchedule().name(), h.getTrackingMode().name(),
                h.getTimesPerPeriod(), h.getRequiredStreak(), h.getBasePoints(),
                h.getStatus().name(), h.getGauge(), h.getCurrentStreak(), h.getBestStreak(),
                h.getStartDate(), h.getCreatedAt(), h.getArchivedAt(),
                h.getPrerequisites().stream().map(Habit::getId).sorted().toList(),
                h.getGoalSeconds(), h.getBestCleanSeconds(), tally(habitLogs));
    }

    static HabitTally tally(List<HabitLog> habitLogs) {
        int done = 0, missed = 0, frozen = 0, withReason = 0, points = 0;
        LocalDate first = null, last = null;
        for (HabitLog log : habitLogs) {
            if (log.getStatus() == HabitLog.Status.DONE) {
                done++;
            } else {
                missed++;
                if (log.isFrozen()) frozen++;
                if (log.getReason() != null && !log.getReason().isBlank()) withReason++;
            }
            points += log.getPointsAwarded();
            if (first == null || log.getLogDate().isBefore(first)) first = log.getLogDate();
            if (last == null || log.getLogDate().isAfter(last)) last = log.getLogDate();
        }
        return new HabitTally(done, missed, frozen, withReason, points,
                rate(done, done + missed), first, last);
    }

    private static TimerRunEntry toEntry(HabitTimerRun run) {
        return new TimerRunEntry(run.getHabit().getId(), run.getHabit().getName(),
                run.getStartedAt(), run.getEndedAt(), run.getDurationSeconds(),
                run.getMilestonesHit(), run.getReason());
    }

    private static PlanEntry toEntry(PlanBlock block) {
        return new PlanEntry(block.getPlanDate(), clock(block.getEndMinute()), block.getTitle(),
                block.isDone(),
                block.getHabit() == null ? null : block.getHabit().getId(),
                block.getTask() == null ? null : block.getTask().getId());
    }

    /* --------------------------------------------------------------- csv */

    private static String habitsCsv(Export data) {
        Map<Long, String> names = habitNames(data);
        Csv csv = new Csv("id", "name", "description", "type", "schedule", "tracking",
                "times_per_period", "required_streak", "base_points", "status", "gauge",
                "current_streak", "best_streak", "start_date", "archived", "prerequisites",
                "done", "missed", "frozen", "misses_with_reason", "points", "done_rate",
                "first_answer", "last_answer", "timer_goal_seconds", "timer_best_seconds");
        for (HabitEntry h : data.habits()) {
            HabitTally t = h.tally();
            csv.row(h.id(), PlainText.of(h.name()), PlainText.of(h.description()), h.type(),
                    h.schedule(), h.trackingMode(), h.timesPerPeriod(), h.requiredStreak(),
                    h.basePoints(), h.status(), h.gauge(), h.currentStreak(), h.bestStreak(),
                    h.startDate(), h.archivedAt() != null,
                    String.join("; ", h.prerequisiteIds().stream()
                            .map(id -> PlainText.of(names.getOrDefault(id, "#" + id))).toList()),
                    t.done(), t.missed(), t.frozen(), t.missesWithReason(), t.points(),
                    t.doneRate(), t.firstAnswer(), t.lastAnswer(),
                    h.goalSeconds(), h.trackingMode().equals("TIMER") ? h.bestCleanSeconds() : null);
        }
        return csv.toString();
    }

    private static String checkinsCsv(Export data, ZoneId zone) {
        Csv csv = new Csv("date", "weekday", "habit_id", "habit", "status", "frozen",
                "points", "reason", "answered_at_local");
        for (CheckinEntry c : data.checkins()) {
            csv.row(c.date(), c.weekday(), c.habitId(), PlainText.of(c.habitName()), c.status(),
                    c.frozen(), c.points(), PlainText.of(c.reason()), local(c.answeredAt(), zone));
        }
        return csv.toString();
    }

    /**
     * How often each habit gets done on each day of the week — the quickest
     * way to see which days work and which ones slip.
     */
    static String weekdaysCsv(Export data) {
        List<String> header = new ArrayList<>(List.of("habit_id", "habit"));
        for (DayOfWeek day : DayOfWeek.values()) {
            header.add(weekday(day).toLowerCase(Locale.ROOT) + "_done_rate");
        }
        header.add("answers");
        Csv csv = new Csv(header.toArray(String[]::new));

        Map<Long, int[][]> perHabit = new LinkedHashMap<>();
        int[][] all = new int[7][2];
        for (HabitEntry h : data.habits()) perHabit.put(h.id(), new int[7][2]);
        for (CheckinEntry c : data.checkins()) {
            int day = c.date().getDayOfWeek().getValue() - 1;
            int done = "DONE".equals(c.status()) ? 1 : 0;
            int[][] counts = perHabit.computeIfAbsent(c.habitId(), id -> new int[7][2]);
            counts[day][0] += done;
            counts[day][1]++;
            all[day][0] += done;
            all[day][1]++;
        }

        Map<Long, String> names = habitNames(data);
        perHabit.forEach((id, counts) ->
                csv.row(weekdayRow(id, PlainText.of(names.getOrDefault(id, "#" + id)), counts)));
        csv.row(weekdayRow(null, "All habits", all));
        return csv.toString();
    }

    private static Object[] weekdayRow(Long id, String name, int[][] counts) {
        Object[] row = new Object[10];
        row[0] = id;
        row[1] = name;
        int answers = 0;
        for (int d = 0; d < 7; d++) {
            row[2 + d] = rate(counts[d][0], counts[d][1]);
            answers += counts[d][1];
        }
        row[9] = answers;
        return row;
    }

    private static String timerRunsCsv(Export data, ZoneId zone) {
        Csv csv = new Csv("habit_id", "habit", "started_at_local", "ended_at_local",
                "duration_seconds", "duration_days", "milestones_hit", "reason");
        for (TimerRunEntry r : data.timerRuns()) {
            csv.row(r.habitId(), PlainText.of(r.habitName()), local(r.startedAt(), zone),
                    local(r.endedAt(), zone), r.durationSeconds(),
                    Math.round(r.durationSeconds() / 864.0) / 100.0, r.milestonesHit(),
                    PlainText.of(r.reason()));
        }
        return csv.toString();
    }

    private static String planCsv(Export data) {
        Csv csv = new Csv("date", "weekday", "done_by", "title", "done", "habit_id", "task_id");
        for (PlanEntry p : data.plan()) {
            csv.row(p.date(), weekday(p.date().getDayOfWeek()), p.endTime(), PlainText.of(p.title()),
                    p.done(), p.habitId(), p.taskId());
        }
        return csv.toString();
    }

    private static String tasksCsv(Export data, ZoneId zone) {
        Csv csv = new Csv("id", "title", "due_date", "done", "done_at_local",
                "created_at_local", "tags", "group");
        for (TaskEntry t : data.tasks()) {
            csv.row(t.id(), PlainText.of(t.title()), t.dueDate(), t.done(), local(t.doneAt(), zone),
                    local(t.createdAt(), zone),
                    String.join("; ", t.tags().stream().map(PlainText::of).toList()),
                    t.group() == null ? null : PlainText.of(t.group()));
        }
        return csv.toString();
    }

    static String sleepCsv(Export data) {
        Csv csv = new Csv("wake_date", "weekday", "bedtime", "wake_time", "hours_slept",
                "quality", "alarm", "note", "other_sleeps");
        for (SleepNight n : data.sleep()) {
            csv.row(n.wakeDate(), weekday(n.wakeDate().getDayOfWeek()), n.bedTime(), n.wakeTime(),
                    Math.round(n.durationMinutes() / 6.0) / 10.0, n.quality(), n.alarm(), n.note(),
                    String.join("; ", n.otherSleeps()));
        }
        return csv.toString();
    }

    private static String readme(Export data) {
        return """
                fromNowToSuccess — your data, exported %s (UTC)

                export.json     Everything in one file: profile, habits, every check-in,
                                timer runs, daily plan, presets, tasks, tags, groups and sleep.
                                Times are UTC; texts keep their formatting marks
                                (**bold**, _italic_, ~~struck~~, ++underlined++, {red:…}).
                habits.csv      One line per habit: settings, current state and a tally
                                of all its answers (done, missed, frozen, done rate…).
                checkins.csv    One line per answer: the day, the habit, done or missed,
                                points, the reason you gave for a miss, and when you
                                answered (local time).
                weekdays.csv    For each habit, the share of answers that were "done" on
                                each day of the week (0 to 1), plus all habits together.
                timer_runs.csv  Each finished run of a timer habit and how long it lasted.
                plan.csv        Every line of your daily plan, day by day.
                tasks.csv       Every task, done or not, with its tags and group.
                sleep.csv       Every night of the sleep log: bedtime, wake-up, hours
                                slept (naps and second halves counted), how rested
                                you felt, alarm or not, and the night's other sleeps.

                The CSV files hold plain text and times in your timezone (%s);
                they open in any spreadsheet app.
                """.formatted(data.exportedAt().truncatedTo(java.time.temporal.ChronoUnit.SECONDS),
                data.profile().timezone());
    }

    /* ------------------------------------------------------------ helpers */

    private static Map<Long, String> habitNames(Export data) {
        Map<Long, String> names = new HashMap<>();
        data.habits().forEach(h -> names.put(h.id(), h.name()));
        return names;
    }

    private static Double rate(int part, int whole) {
        return whole == 0 ? null : Math.round(part * 1000.0 / whole) / 1000.0;
    }

    private static String weekday(DayOfWeek day) {
        return day.getDisplayName(TextStyle.SHORT, Locale.ENGLISH);
    }

    private static String clock(int minute) {
        return "%02d:%02d".formatted(minute / 60, minute % 60);
    }

    private static LocalDateTime local(Instant instant, ZoneId zone) {
        return instant == null ? null : LocalDateTime.ofInstant(instant, zone).withNano(0);
    }

    private static ZoneId zone(String timezone) {
        try {
            return ZoneId.of(timezone);
        } catch (Exception e) {
            return ZoneId.of("UTC");
        }
    }
}
