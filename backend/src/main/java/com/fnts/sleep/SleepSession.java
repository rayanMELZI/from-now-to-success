package com.fnts.sleep;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * One more sleep in a night, beside the main one: a nap, or the second half
 * of a broken night. Local clock minutes, like the entry's own times.
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Embeddable
public class SleepSession {

    @Column(name = "bed_minute", nullable = false)
    private int bedMinute;

    @Column(name = "wake_minute", nullable = false)
    private int wakeMinute;

    public int durationMinutes() {
        return SleepMath.duration(bedMinute, wakeMinute);
    }
}
