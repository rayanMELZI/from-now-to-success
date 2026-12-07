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

    public record EntryRequest(
            @NotNull @Min(0) @Max(1439) Integer bedMinute,
            @NotNull @Min(0) @Max(1439) Integer wakeMinute,
            @Min(1) @Max(5) Integer quality,
            Boolean alarm,
            @Size(max = 500) String note) {}

    /**
     * One night of a batch. With both times null the night is cleared;
     * otherwise both are needed.
     */
    public record BatchNight(
            @NotNull LocalDate wakeDate,
            @Min(0) @Max(1439) Integer bedMinute,
            @Min(0) @Max(1439) Integer wakeMinute,
            @Min(1) @Max(5) Integer quality,
            Boolean alarm,
            @Size(max = 500) String note) {}

    public record BatchRequest(
            @NotNull @Size(min = 1, max = MAX_BATCH) List<@NotNull @Valid BatchNight> nights) {}

    public record EntryResponse(LocalDate wakeDate, int bedMinute, int wakeMinute,
                                int durationMinutes, Integer quality, boolean alarm,
                                String note) {}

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
                e.durationMinutes(), e.getQuality(), e.isAlarm(), e.getNote());
    }

    private SleepDtos() {}
}
