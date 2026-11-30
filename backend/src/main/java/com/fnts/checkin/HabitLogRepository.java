package com.fnts.checkin;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import com.fnts.habit.HabitSchedule;

public interface HabitLogRepository extends JpaRepository<HabitLog, Long> {

    Optional<HabitLog> findByHabitIdAndLogDate(Long habitId, LocalDate logDate);

    Optional<HabitLog> findTopByHabitIdOrderByLogDateDesc(Long habitId);

    boolean existsByHabitIdAndLogDate(Long habitId, LocalDate logDate);

    List<HabitLog> findByHabitIdInAndLogDate(List<Long> habitIds, LocalDate logDate);

    @Query("""
            SELECT log FROM HabitLog log
            WHERE log.habit.user.id = :userId AND log.logDate >= :from
            ORDER BY log.logDate ASC
            """)
    List<HabitLog> findRecentForUser(Long userId, LocalDate from);

    /** Every answer the user ever gave, oldest first — for the data export. */
    @Query("""
            SELECT log FROM HabitLog log
            WHERE log.habit.user.id = :userId
            ORDER BY log.logDate ASC, log.id ASC
            """)
    List<HabitLog> findAllForUser(Long userId);

    @Query("""
            SELECT COUNT(log) FROM HabitLog log
            WHERE log.habit.user.id = :userId AND log.frozen = true
              AND log.habit.schedule <> :excluded
              AND log.logDate >= :monthStart
            """)
    int countNormalFrozenSince(Long userId, LocalDate monthStart, HabitSchedule excluded);

    @Query("""
            SELECT COUNT(log) FROM HabitLog log
            WHERE log.habit.user.id = :userId AND log.frozen = true
              AND log.habit.schedule = :schedule
              AND log.logDate >= :quarterStart
            """)
    int countFrozenBySchedule(Long userId, LocalDate quarterStart, HabitSchedule schedule);

    @Query("""
            SELECT COUNT(log) FROM HabitLog log
            WHERE log.habit.id = :habitId AND log.status = 'DONE'
              AND log.logDate >= :from AND log.logDate < :toExclusive
            """)
    int countDoneInPeriod(Long habitId, LocalDate from, LocalDate toExclusive);

    /** The day each of these habits was last answered — the whole set at once. */
    @Query("""
            SELECT log.habit.id AS habitId, MAX(log.logDate) AS lastDate FROM HabitLog log
            WHERE log.habit.id IN :habitIds
            GROUP BY log.habit.id
            """)
    List<LastLogRow> findLastLogDates(List<Long> habitIds);

    interface LastLogRow {
        Long getHabitId();
        LocalDate getLastDate();
    }

    /**
     * The period's done tally for a whole set of habits in one pass. Habits on the
     * same schedule share the same period bounds, so one call covers all the
     * weeklies and another all the monthlies.
     */
    @Query("""
            SELECT log.habit.id AS habitId,
                   SUM(CASE WHEN log.status = 'DONE' THEN 1 ELSE 0 END) AS doneCount
            FROM HabitLog log
            WHERE log.habit.id IN :habitIds
              AND log.logDate >= :from AND log.logDate < :toExclusive
            GROUP BY log.habit.id
            """)
    List<PeriodCountRow> countsInPeriod(List<Long> habitIds, LocalDate from, LocalDate toExclusive);

    interface PeriodCountRow {
        Long getHabitId();
        long getDoneCount();
    }
}
