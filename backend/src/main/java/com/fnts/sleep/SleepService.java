package com.fnts.sleep;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.fnts.common.ApiException;
import com.fnts.sleep.SleepCoach.Night;
import com.fnts.sleep.SleepDtos.BatchNight;
import com.fnts.sleep.SleepDtos.EntryRequest;
import com.fnts.sleep.SleepDtos.EntryResponse;
import com.fnts.sleep.SleepDtos.GoalRequest;
import com.fnts.sleep.SleepDtos.Session;
import com.fnts.sleep.SleepDtos.SleepResponse;
import com.fnts.user.User;
import com.fnts.user.UserRepository;

@Service
public class SleepService {

    /**
     * Awake this long at most between two sleeps and they are still one
     * night for the body clock: a night broken in two, or back to bed after
     * the alarm. A nap later in the day stays apart.
     */
    static final int BROKEN_NIGHT_GAP = 120;

    private final SleepEntryRepository entryRepository;
    private final UserRepository userRepository;

    public SleepService(SleepEntryRepository entryRepository, UserRepository userRepository) {
        this.entryRepository = entryRepository;
        this.userRepository = userRepository;
    }

    /** The recent nights, the goal, and what the coach reads from them. */
    @Transactional(readOnly = true)
    public SleepResponse get(Long userId) {
        User user = load(userId);
        LocalDate today = today(user);
        List<SleepEntry> entries = entryRepository
                .findByUserIdAndWakeDateGreaterThanEqualOrderByWakeDateAsc(
                        userId, today.minusDays(SleepDtos.HISTORY_DAYS - 1));
        List<Night> nights = entries.stream().map(SleepService::night).toList();
        return new SleepResponse(today, user.getSleepNeedMinutes(), user.getSleepTargetWake(),
                user.getSleepTargetFrom(),
                entries.stream().map(SleepDtos::toResponse).toList(),
                SleepCoach.analyse(nights, today, user.getSleepNeedMinutes(),
                        user.getSleepTargetWake(), user.getSleepTargetFrom()));
    }

    /** The nights that ended between two mornings, both included: any stretch of the past. */
    @Transactional(readOnly = true)
    public List<EntryResponse> range(Long userId, LocalDate from, LocalDate to) {
        if (from.isAfter(to)) {
            throw ApiException.badRequest("The range starts after it ends");
        }
        if (from.plusDays(SleepDtos.MAX_RANGE_DAYS).isBefore(to)) {
            throw ApiException.badRequest(
                    "Ask for at most " + SleepDtos.MAX_RANGE_DAYS + " days at a time");
        }
        return entryRepository.findByUserIdAndWakeDateBetweenOrderByWakeDateAsc(userId, from, to)
                .stream().map(SleepDtos::toResponse).toList();
    }

    /** Writes the night that ended on a morning, replacing what was there. */
    @Transactional
    public EntryResponse save(Long userId, LocalDate wakeDate, EntryRequest request) {
        User user = load(userId);
        return SleepDtos.toResponse(write(user, wakeDate, request.bedMinute(), request.wakeMinute(),
                request.quality(), request.alarm(), request.note(),
                request.extra() == null ? List.of() : request.extra()));
    }

    /**
     * Fills in or clears many nights at once — catching up on a week or a
     * month. All or nothing: one bad night and none is written. Returns the
     * page again, as the coach reads the new nights.
     */
    @Transactional
    public SleepResponse saveBatch(Long userId, List<BatchNight> nights) {
        User user = load(userId);
        Set<LocalDate> seen = new HashSet<>();
        for (BatchNight night : nights) {
            if (!seen.add(night.wakeDate())) {
                throw ApiException.badRequest("The same morning appears twice: " + night.wakeDate());
            }
        }
        for (BatchNight night : nights) {
            if (night.bedMinute() == null && night.wakeMinute() == null) {
                entryRepository.findByUserIdAndWakeDate(userId, night.wakeDate())
                        .ifPresent(entryRepository::delete);
                continue;
            }
            if (night.bedMinute() == null || night.wakeMinute() == null) {
                throw ApiException.badRequest(
                        "Give both times for " + night.wakeDate() + ", or neither to clear it");
            }
            write(user, night.wakeDate(), night.bedMinute(), night.wakeMinute(), night.quality(),
                    night.alarm(), night.note(), night.extra());
        }
        return get(userId);
    }

    /** What the coach reads from an entry: the night's span and all it slept. */
    static Night night(SleepEntry e) {
        List<int[]> others = e.getExtra().stream()
                .map(x -> new int[] {x.getBedMinute(), x.getWakeMinute()})
                .toList();
        int[] span = SleepMath.span(e.getBedMinute(), e.getWakeMinute(), others, BROKEN_NIGHT_GAP);
        return new Night(e.getWakeDate(), span[0], span[1], e.getQuality(), e.isAlarm(),
                e.durationMinutes());
    }

    /**
     * Checks the other sleeps of a night: none empty, none overlapping the
     * main sleep or each other.
     */
    static void checkSessions(int bedMinute, int wakeMinute, List<Session> extra) {
        List<int[]> all = new ArrayList<>();
        all.add(new int[] {bedMinute, wakeMinute});
        for (Session x : extra) {
            if (SleepMath.duration(x.bedMinute(), x.wakeMinute()) == 0) {
                throw ApiException.badRequest("A sleep can't start and end at the same time");
            }
            for (int[] other : all) {
                if (SleepMath.overlap(other[0], other[1], x.bedMinute(), x.wakeMinute())) {
                    throw ApiException.badRequest("Two sleeps of the same night overlap");
                }
            }
            all.add(new int[] {x.bedMinute(), x.wakeMinute()});
        }
    }

    /** {@code extra}: the night's other sleeps, or null to keep the ones it has. */
    private SleepEntry write(User user, LocalDate wakeDate, int bedMinute, int wakeMinute,
                             Integer quality, Boolean alarm, String rawNote, List<Session> extra) {
        if (wakeDate.isAfter(today(user))) {
            throw ApiException.badRequest("The morning of " + wakeDate + " hasn't come yet");
        }
        if (SleepMath.duration(bedMinute, wakeMinute) == 0) {
            throw ApiException.badRequest("Bedtime and wake-up can't be the same time");
        }
        SleepEntry entry = entryRepository.findByUserIdAndWakeDate(user.getId(), wakeDate)
                .orElseGet(() -> {
                    SleepEntry fresh = new SleepEntry();
                    fresh.setUser(user);
                    fresh.setWakeDate(wakeDate);
                    return fresh;
                });
        List<Session> sessions = extra != null ? extra
                : entry.getExtra().stream()
                        .map(x -> new Session(x.getBedMinute(), x.getWakeMinute()))
                        .toList();
        checkSessions(bedMinute, wakeMinute, sessions);
        entry.setBedMinute(bedMinute);
        entry.setWakeMinute(wakeMinute);
        entry.getExtra().clear();
        sessions.forEach(x -> entry.getExtra().add(new SleepSession(x.bedMinute(), x.wakeMinute())));
        entry.setQuality(quality);
        entry.setAlarm(Boolean.TRUE.equals(alarm));
        String note = rawNote == null ? null : rawNote.strip();
        entry.setNote(note == null || note.isEmpty() ? null : note);
        return entryRepository.save(entry);
    }

    @Transactional
    public void delete(Long userId, LocalDate wakeDate) {
        SleepEntry entry = entryRepository.findByUserIdAndWakeDate(userId, wakeDate)
                .orElseThrow(() -> ApiException.notFound("No night logged for that morning"));
        entryRepository.delete(entry);
    }

    /** Sets how much sleep you need and the wake-up time you are aiming for. */
    @Transactional
    public SleepResponse setGoal(Long userId, GoalRequest request) {
        User user = load(userId);
        user.setSleepNeedMinutes(request.needMinutes());
        user.setSleepTargetWake(request.targetWake());
        user.setSleepTargetFrom(request.targetWake() == null ? null : request.targetFrom());
        userRepository.save(user);
        return get(userId);
    }

    /** The calendar date where the user is: a night belongs to the morning it ended on. */
    static LocalDate today(User user) {
        return LocalDate.now(ZoneId.of(user.getTimezone()));
    }

    private User load(Long userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("User not found"));
    }
}
