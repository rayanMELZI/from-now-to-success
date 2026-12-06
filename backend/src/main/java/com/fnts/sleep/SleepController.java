package com.fnts.sleep;

import java.time.LocalDate;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.fnts.auth.CurrentUser;
import com.fnts.sleep.SleepDtos.EntryRequest;
import com.fnts.sleep.SleepDtos.EntryResponse;
import com.fnts.sleep.SleepDtos.GoalRequest;
import com.fnts.sleep.SleepDtos.SleepResponse;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/sleep")
public class SleepController {

    private final SleepService sleepService;

    public SleepController(SleepService sleepService) {
        this.sleepService = sleepService;
    }

    @GetMapping
    public SleepResponse get(@AuthenticationPrincipal CurrentUser user) {
        return sleepService.get(user.id());
    }

    /** Logs (or rewrites) the night that ended on that morning. */
    @PutMapping("/entries/{date}")
    public EntryResponse save(@AuthenticationPrincipal CurrentUser user,
                              @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
                              @Valid @RequestBody EntryRequest request) {
        return sleepService.save(user.id(), date, request);
    }

    @DeleteMapping("/entries/{date}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal CurrentUser user,
                       @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        sleepService.delete(user.id(), date);
    }

    /** Returns the whole page again: a new goal changes the plan. */
    @PutMapping("/goal")
    public SleepResponse setGoal(@AuthenticationPrincipal CurrentUser user,
                                 @Valid @RequestBody GoalRequest request) {
        return sleepService.setGoal(user.id(), request);
    }
}
