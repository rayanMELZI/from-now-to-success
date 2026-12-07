package com.fnts.sleep;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface SleepEntryRepository extends JpaRepository<SleepEntry, Long> {

    /** The nights that ended on or after a day, oldest first. */
    List<SleepEntry> findByUserIdAndWakeDateGreaterThanEqualOrderByWakeDateAsc(Long userId, LocalDate from);

    /** Every night logged, oldest first (export). */
    List<SleepEntry> findByUserIdOrderByWakeDateAsc(Long userId);

    /** The nights that ended between two mornings, both included, oldest first. */
    List<SleepEntry> findByUserIdAndWakeDateBetweenOrderByWakeDateAsc(Long userId, LocalDate from,
                                                                     LocalDate to);

    Optional<SleepEntry> findByUserIdAndWakeDate(Long userId, LocalDate wakeDate);
}
