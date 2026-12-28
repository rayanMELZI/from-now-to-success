package com.fnts.sleep;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;

import com.fnts.common.ApiException;
import com.fnts.sleep.SleepDtos.AddSleepRequest;
import com.fnts.sleep.SleepDtos.BatchNight;
import com.fnts.sleep.SleepDtos.EntryRequest;
import com.fnts.sleep.SleepDtos.EntryResponse;
import com.fnts.sleep.SleepDtos.Session;
import com.fnts.user.User;
import com.fnts.user.UserRepository;

/** More than one sleep in a night: naps and broken nights. */
class SleepSessionsTest {

    private static final int H = 60;
    private static final LocalDate TODAY = LocalDate.now(ZoneId.of("UTC"));

    @Test
    void overlapIsReadOnTheClock() {
        assertTrue(SleepMath.overlap(23 * H, 7 * H, 6 * H, 8 * H));
        assertTrue(SleepMath.overlap(23 * H, 7 * H, 22 * H, 23 * H + 30));
        assertTrue(SleepMath.overlap(1 * H, 2 * H, 23 * H, 7 * H)); // one inside the other
        assertFalse(SleepMath.overlap(23 * H, 2 * H, 3 * H, 7 * H));
        assertFalse(SleepMath.overlap(23 * H, 7 * H, 7 * H, 8 * H)); // back to back
        assertFalse(SleepMath.overlap(23 * H, 7 * H, 14 * H, 15 * H));
    }

    @Test
    void anotherSleepSitsOnTheNearestSideOfTheNight() {
        assertEquals(15 * H, SleepMath.offsetFrom(23 * H, 7 * H, 14 * H, 15 * H)); // afternoon nap
        assertEquals(-4 * H, SleepMath.offsetFrom(23 * H, 7 * H, 19 * H, 20 * H)); // evening doze
        assertEquals(5 * H, SleepMath.offsetFrom(23 * H, 2 * H, 4 * H, 7 * H)); // second half
    }

    @Test
    void aBrokenNightSpansItsPieces() {
        int[] span = SleepMath.span(23 * H, 2 * H, List.of(new int[] {3 * H, 7 * H}), 120);
        assertArrayEquals(new int[] {23 * H, 7 * H}, span);
        // three pieces, typed in any order
        span = SleepMath.span(1 * H, 3 * H,
                List.of(new int[] {5 * H, 8 * H}, new int[] {22 * H, 0}), 120);
        assertArrayEquals(new int[] {22 * H, 8 * H}, span);
    }

    @Test
    void aNapFarFromTheNightLeavesItsSpanAlone() {
        int[] span = SleepMath.span(23 * H, 7 * H, List.of(new int[] {14 * H, 15 * H}), 120);
        assertArrayEquals(new int[] {23 * H, 7 * H}, span);
    }

    @Test
    void theCoachCountsEverySleepButReadsTheClockFromTheNight() {
        SleepEntry e = new SleepEntry();
        e.setWakeDate(TODAY);
        e.setBedMinute(23 * H);
        e.setWakeMinute(2 * H);
        e.getExtra().add(new SleepSession(3 * H, 7 * H));
        e.getExtra().add(new SleepSession(14 * H, 14 * H + 30));
        assertEquals(7 * H + 30, e.durationMinutes());
        SleepCoach.Night night = SleepService.night(e);
        assertEquals(23 * H, night.bedMinute());
        assertEquals(7 * H, night.wakeMinute());
        assertEquals(7 * H + 30, night.asleep());
    }

    @Test
    void overlappingOrEmptySleepsAreRefused() {
        assertThrows(ApiException.class, () -> SleepService.checkSessions(23 * H, 7 * H,
                List.of(new Session(6 * H, 9 * H))));
        assertThrows(ApiException.class, () -> SleepService.checkSessions(23 * H, 2 * H,
                List.of(new Session(3 * H, 7 * H), new Session(6 * H, 8 * H))));
        assertThrows(ApiException.class, () -> SleepService.checkSessions(23 * H, 7 * H,
                List.of(new Session(14 * H, 14 * H))));
        SleepService.checkSessions(23 * H, 2 * H,
                List.of(new Session(3 * H, 7 * H), new Session(14 * H, 15 * H)));
    }

    private static SleepService service(SleepEntryRepository entries, SleepEntry existing) {
        UserRepository users = mock(UserRepository.class);
        User user = new User();
        user.setId(1L);
        when(users.findById(1L)).thenReturn(Optional.of(user));
        when(entries.findByUserIdAndWakeDate(any(), any())).thenReturn(Optional.ofNullable(existing));
        when(entries.save(any())).thenAnswer(call -> call.getArgument(0));
        return new SleepService(entries, users);
    }

    @Test
    void savingANightWritesItsOtherSleeps() {
        SleepEntryRepository entries = mock(SleepEntryRepository.class);
        EntryResponse saved = service(entries, null).save(1L, TODAY,
                new EntryRequest(23 * H, 2 * H, null, false, null,
                        List.of(new Session(3 * H, 7 * H))));
        assertEquals(7 * H, saved.durationMinutes());
        assertEquals(List.of(new Session(3 * H, 7 * H)), saved.extra());
    }

    @Test
    void aBatchWithoutOtherSleepsKeepsTheOnesLogged() {
        SleepEntry old = new SleepEntry();
        old.setWakeDate(TODAY.minusDays(1));
        old.setBedMinute(23 * H);
        old.setWakeMinute(7 * H);
        old.getExtra().add(new SleepSession(14 * H, 15 * H));
        SleepEntryRepository entries = mock(SleepEntryRepository.class);
        service(entries, old).saveBatch(1L,
                List.of(new BatchNight(TODAY.minusDays(1), 22 * H, 6 * H, null, false, null, null)));
        assertEquals(1, old.getExtra().size());
        assertEquals(22 * H, old.getBedMinute());
    }

    @Test
    void aNewMainSleepOverAnOldNapIsRefused() {
        SleepEntry old = new SleepEntry();
        old.setWakeDate(TODAY.minusDays(1));
        old.setBedMinute(23 * H);
        old.setWakeMinute(7 * H);
        old.getExtra().add(new SleepSession(8 * H, 9 * H));
        SleepEntryRepository entries = mock(SleepEntryRepository.class);
        SleepService service = service(entries, old);
        assertThrows(ApiException.class, () -> service.saveBatch(1L,
                List.of(new BatchNight(TODAY.minusDays(1), 23 * H, 10 * H, null, false, null, null))));
        verify(entries, never()).save(any());
    }

    private static SleepEntry logged(int bed, int wake) {
        SleepEntry e = new SleepEntry();
        e.setWakeDate(TODAY);
        e.setBedMinute(bed);
        e.setWakeMinute(wake);
        e.setQuality(4);
        e.setNote("late coffee");
        return e;
    }

    @Test
    void addingASleepToAnEmptyMorningStartsTheNight() {
        SleepEntryRepository entries = mock(SleepEntryRepository.class);
        EntryResponse saved = service(entries, null).addSleep(1L, TODAY,
                new AddSleepRequest(23 * H, 7 * H, null, null, null));
        assertEquals(23 * H, saved.bedMinute());
        assertTrue(saved.extra().isEmpty());
    }

    @Test
    void aNapIsAddedBesideTheNightAndKeepsItsRating() {
        SleepEntry night = logged(23 * H, 7 * H);
        SleepEntryRepository entries = mock(SleepEntryRepository.class);
        EntryResponse saved = service(entries, night).addSleep(1L, TODAY,
                new AddSleepRequest(14 * H, 14 * H + 30, null, null, null));
        assertEquals(23 * H, saved.bedMinute());
        assertEquals(List.of(new Session(14 * H, 14 * H + 30)), saved.extra());
        assertEquals(8 * H + 30, saved.durationMinutes());
        assertEquals(4, saved.quality());
        assertEquals("late coffee", saved.note());
    }

    @Test
    void aLongerSleepAddedAfterANapBecomesTheMainOne() {
        SleepEntry nap = logged(14 * H, 14 * H + 30);
        SleepEntryRepository entries = mock(SleepEntryRepository.class);
        EntryResponse saved = service(entries, nap).addSleep(1L, TODAY,
                new AddSleepRequest(23 * H, 7 * H, null, null, null));
        assertEquals(23 * H, saved.bedMinute());
        assertEquals(7 * H, saved.wakeMinute());
        assertEquals(List.of(new Session(14 * H, 14 * H + 30)), saved.extra());
    }

    @Test
    void anOverlappingSleepIsRefusedAndNothingChanges() {
        SleepEntry night = logged(23 * H, 7 * H);
        SleepEntryRepository entries = mock(SleepEntryRepository.class);
        SleepService service = service(entries, night);
        ApiException e = assertThrows(ApiException.class, () -> service.addSleep(1L, TODAY,
                new AddSleepRequest(6 * H, 8 * H, null, null, null)));
        assertEquals(409, e.getStatus().value());
        assertTrue(e.getMessage().contains("23:00 to 07:00"));
        verify(entries, never()).save(any());
        assertTrue(night.getExtra().isEmpty());
    }

    @Test
    void aFullNightTakesNoMoreSleeps() {
        SleepEntry night = logged(23 * H, 2 * H);
        for (int i = 0; i < SleepDtos.MAX_EXTRA; i++) {
            night.getExtra().add(new SleepSession((3 + i) * H, (3 + i) * H + 30));
        }
        SleepEntryRepository entries = mock(SleepEntryRepository.class);
        SleepService service = service(entries, night);
        assertThrows(ApiException.class, () -> service.addSleep(1L, TODAY,
                new AddSleepRequest(14 * H, 15 * H, null, null, null)));
    }
}
