package com.fnts.sleep;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.fnts.common.ApiException;
import com.fnts.sleep.SleepDtos.BatchNight;
import com.fnts.user.User;
import com.fnts.user.UserRepository;

class SleepBatchTest {

    private static final Long USER = 1L;
    private static final LocalDate TODAY = LocalDate.now(ZoneId.of("UTC"));

    private SleepEntryRepository entries;
    private SleepService service;

    @BeforeEach
    void setUp() {
        entries = mock(SleepEntryRepository.class);
        UserRepository users = mock(UserRepository.class);
        User user = new User();
        user.setId(USER);
        when(users.findById(USER)).thenReturn(Optional.of(user));
        when(entries.findByUserIdAndWakeDate(any(), any())).thenReturn(Optional.empty());
        when(entries.save(any())).thenAnswer(call -> call.getArgument(0));
        service = new SleepService(entries, users);
    }

    private static BatchNight night(LocalDate date, Integer bed, Integer wake) {
        return new BatchNight(date, bed, wake, null, false, null, null);
    }

    @Test
    void aWeekOfPastNightsIsWrittenInOneGo() {
        List<BatchNight> week = java.util.stream.IntStream.rangeClosed(1, 7)
                .mapToObj(i -> night(TODAY.minusDays(i), 23 * 60, 7 * 60))
                .toList();
        service.saveBatch(USER, week);
        verify(entries, times(7)).save(any());
    }

    @Test
    void aNightLongAgoIsFine() {
        service.saveBatch(USER, List.of(night(TODAY.minusYears(1), 60, 9 * 60)));
        verify(entries).save(any());
    }

    @Test
    void bothTimesEmptyClearsTheNight() {
        SleepEntry old = new SleepEntry();
        when(entries.findByUserIdAndWakeDate(USER, TODAY.minusDays(2))).thenReturn(Optional.of(old));
        service.saveBatch(USER, List.of(night(TODAY.minusDays(2), null, null)));
        verify(entries).delete(old);
        verify(entries, never()).save(any());
    }

    @Test
    void halfANightIsRefused() {
        assertThrows(ApiException.class,
                () -> service.saveBatch(USER, List.of(night(TODAY.minusDays(1), 60, null))));
    }

    @Test
    void theSameMorningTwiceIsRefusedBeforeAnythingIsWritten() {
        ApiException e = assertThrows(ApiException.class, () -> service.saveBatch(USER, List.of(
                night(TODAY.minusDays(1), 60, 480), night(TODAY.minusDays(1), 0, 420))));
        assertEquals(400, e.getStatus().value());
        verify(entries, never()).save(any());
    }

    @Test
    void aMorningStillToComeIsRefused() {
        assertThrows(ApiException.class,
                () -> service.saveBatch(USER, List.of(night(TODAY.plusDays(2), 60, 480))));
    }

    @Test
    void aRangeMustRunForwardAndStayUnderAYear() {
        assertThrows(ApiException.class, () -> service.range(USER, TODAY, TODAY.minusDays(1)));
        assertThrows(ApiException.class, () -> service.range(USER, TODAY.minusDays(400), TODAY));
        service.range(USER, TODAY.minusDays(300), TODAY);
        verify(entries).findByUserIdAndWakeDateBetweenOrderByWakeDateAsc(USER, TODAY.minusDays(300), TODAY);
    }
}
