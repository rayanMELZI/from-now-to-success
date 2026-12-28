package com.fnts.sleep;

import java.time.LocalDate;
import java.util.List;

import com.fnts.sleep.SleepCoach.Analysis;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public class SleepDtos {

    /** Days of nights the page gets back: enough for a month-long chart and some. */
    public static final int HISTORY_DAYS = 62;

    /** The widest range of nights one request may ask for. */
    public static final int MAX_RANGE_DAYS = 366;

    /** Nights one batch may write: two months of filling in. */
    public static final int MAX_BATCH = 62;

    /** Sleeps a night may hold beside the main one. */
    public static final int MAX_EXTRA = 4;

    /** One more sleep of a night: a nap, the second half of a broken night. */
    public record Session(
            @NotNull @Min(0) @Max(1439) Integer bedMinute,
            @NotNull @Min(0) @Max(1439) Integer wakeMinute) {}

    /**
     * {@code extra}: the other sleeps of the night, empty for none; null keeps
     * the ones logged, so a client that doesn't know about them loses nothing.
     */
    public record EntryRequest(
            @NotNull @Min(0) @Max(1439) Integer bedMinute,
            @NotNull @Min(0) @Max(1439) Integer wakeMinute,
            @Min(1) @Max(5) Integer quality,
            Boolean alarm,
            @Size(max = 500) String note,
            @Size(max = MAX_EXTRA) List<@NotNull @Valid Session> extra) {}

    /**
     * One more sleep for a morning, added beside what is already logged
     * there. Null rating, alarm or note keep the night's own.
     */
    public record AddSleepRequest(
            @NotNull @Min(0) @Max(1439) Integer bedMinute,
            @NotNull @Min(0) @Max(1439) Integer wakeMinute,
            @Min(1) @Max(5) Integer quality,
            Boolean alarm,
            @Size(max = 500) String note) {}

    /**
     * One night of a batch. With both times null the night is cleared;
     * otherwise both are needed. A null {@code extra} keeps the night's other
     * sleeps as they were.
     */
    public record BatchNight(
            @NotNull LocalDate wakeDate,
            @Min(0) @Max(1439) Integer bedMinute,
            @Min(0) @Max(1439) Integer wakeMinute,
            @Min(1) @Max(5) Integer quality,
            Boolean alarm,
            @Size(max = 500) String note,
            @Size(max = MAX_EXTRA) List<@NotNull @Valid Session> extra) {}

    public record BatchRequest(
            @NotNull @Size(min = 1, max = MAX_BATCH) List<@NotNull @Valid BatchNight> nights) {}

    /**
     * @param durationMinutes asleep that night, every sleep counted
     * @param extra the other sleeps, beside the main one from bedMinute to wakeMinute
     */
    public record EntryResponse(LocalDate wakeDate, int bedMinute, int wakeMinute,
                                int durationMinutes, Integer quality, boolean alarm,
                                String note, List<Session> extra) {}

    /**
     * @param needMinutes sleep needed a night, 5 to 12 hours
     * @param targetWake the wake-up aimed for, or null to drop the goal
     * @param targetFrom its first morning, or null for the next one
     */
    public record GoalRequest(
            @NotNull @Min(300) @Max(720) Integer needMinutes,
            @Min(0) @Max(1439) Integer targetWake,
            LocalDate targetFrom) {}

    public record SleepResponse(LocalDate today, int needMinutes, Integer targetWake,
                                LocalDate targetFrom, List<EntryResponse> entries,
                                Analysis analysis) {}

    static EntryResponse toResponse(SleepEntry e) {
        return new EntryResponse(e.getWakeDate(), e.getBedMinute(), e.getWakeMinute(),
                e.durationMinutes(), e.getQuality(), e.isAlarm(), e.getNote(),
                e.getExtra().stream()
                        .map(x -> new Session(x.getBedMinute(), x.getWakeMinute()))
                        .toList());
    }

    private SleepDtos() {}
}
