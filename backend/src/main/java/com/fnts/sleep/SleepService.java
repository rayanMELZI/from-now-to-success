package com.fnts.sleep;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.fnts.common.ApiException;
import com.fnts.sleep.SleepCoach.Night;
import com.fnts.sleep.SleepDtos.EntryRequest;
import com.fnts.sleep.SleepDtos.EntryResponse;
import com.fnts.sleep.SleepDtos.GoalRequest;
import com.fnts.sleep.SleepDtos.SleepResponse;
import com.fnts.user.User;
import com.fnts.user.UserRepository;

@Service
public class SleepService {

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
        List<Night> nights = entries.stream()
                .map(e -> new Night(e.getWakeDate(), e.getBedMinute(), e.getWakeMinute(),
                        e.getQuality(), e.isAlarm()))
                .toList();
        return new SleepResponse(today, user.getSleepNeedMinutes(), user.getSleepTargetWake(),
                user.getSleepTargetFrom(),
                entries.stream().map(SleepDtos::toResponse).toList(),
                SleepCoach.analyse(nights, today, user.getSleepNeedMinutes(),
                        user.getSleepTargetWake(), user.getSleepTargetFrom()));
    }

    /** Writes the night that ended on a morning, replacing what was there. */
    @Transactional
    public EntryResponse save(Long userId, LocalDate wakeDate, EntryRequest request) {
        User user = load(userId);
        if (wakeDate.isAfter(today(user))) {
            throw ApiException.badRequest("That morning hasn't come yet");
        }
        if (SleepMath.duration(request.bedMinute(), request.wakeMinute()) == 0) {
            throw ApiException.badRequest("Bedtime and wake-up can't be the same time");
        }
        SleepEntry entry = entryRepository.findByUserIdAndWakeDate(userId, wakeDate)
                .orElseGet(() -> {
                    SleepEntry fresh = new SleepEntry();
                    fresh.setUser(user);
                    fresh.setWakeDate(wakeDate);
                    return fresh;
                });
        entry.setBedMinute(request.bedMinute());
        entry.setWakeMinute(request.wakeMinute());
        entry.setQuality(request.quality());
        entry.setAlarm(Boolean.TRUE.equals(request.alarm()));
        String note = request.note() == null ? null : request.note().strip();
        entry.setNote(note == null || note.isEmpty() ? null : note);
        return SleepDtos.toResponse(entryRepository.save(entry));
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
