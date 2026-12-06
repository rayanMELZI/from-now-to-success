package com.fnts.sleep;

import java.time.Instant;
import java.time.LocalDate;

import com.fnts.common.EncryptedStringConverter;
import com.fnts.user.User;

import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

/**
 * One night, filed under the morning it ended on. Times are local clock
 * minutes; a bedtime later than the wake-up time was on the evening before.
 */
@Getter
@Setter
@Entity
@Table(name = "sleep_entries")
public class SleepEntry {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id")
    private User user;

    @Column(name = "wake_date", nullable = false)
    private LocalDate wakeDate;

    @Column(name = "bed_minute", nullable = false)
    private int bedMinute;

    @Column(name = "wake_minute", nullable = false)
    private int wakeMinute;

    /** 1 (wrecked) to 5 (great); null when not said. */
    private Integer quality;

    @Column(nullable = false)
    private boolean alarm = false;

    @Convert(converter = EncryptedStringConverter.class)
    @Column(columnDefinition = "text")
    private String note;

    @Column(name = "created_at", nullable = false, updatable = false, insertable = false)
    private Instant createdAt;

    /** Minutes asleep (in bed, lights out), from bedtime to wake-up. */
    public int durationMinutes() {
        return SleepMath.duration(bedMinute, wakeMinute);
    }
}
