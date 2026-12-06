"use client";

import { useState, type ReactNode } from "react";
import { AlarmClock, BedDouble, Brain, ChevronDown, Footprints, Rocket, Sunrise, X } from "lucide-react";
import type { SleepAnalysis, SleepPlan, SleepPlanDay } from "@/lib/types";
import {
  LEVELS,
  clock,
  dayLabel,
  hours,
  longDayLabel,
  parseClock,
  relativeDay,
  shiftDate,
} from "@/lib/sleep";
import { Segmented } from "@/components/ui/Segmented";

export interface GoalInput {
  needMinutes: number;
  targetWake: number | null;
  targetFrom: string | null;
}

const NEEDS = [390, 420, 450, 480, 510, 540, 570];

/**
 * The wake-up goal and what it will take: the hard start (the new alarm from
 * day one, morning by morning) and the gentle one (half an hour a day).
 */
export function WakePlan({
  analysis,
  today,
  need,
  targetWake,
  targetFrom,
  onSaveGoal,
}: {
  analysis: SleepAnalysis;
  today: string;
  need: number;
  targetWake: number | null;
  targetFrom: string | null;
  onSaveGoal: (goal: GoalInput) => Promise<void>;
}) {
  const [editing, setEditing] = useState(targetWake === null);

  return (
    <section className="card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-medium">
            <Sunrise size={17} className="text-amber-600" /> Wake-up plan
          </h2>
          {targetWake !== null && !editing && (
            <p className="mt-0.5 text-sm text-ink-soft">
              Up at <b className="text-ink">{clock(targetWake)}</b>
              {targetFrom && targetFrom > today
                ? ` from ${relativeDay(targetFrom, today)}`
                : " from now on"}{" "}
              · {hours(need)} of sleep a night
            </p>
          )}
        </div>
        {!editing && (
          <button className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>
            Change goal
          </button>
        )}
      </div>

      {editing && (
        <GoalForm
          today={today}
          need={need}
          targetWake={targetWake}
          targetFrom={targetFrom}
          onCancel={targetWake === null ? undefined : () => setEditing(false)}
          onSave={async (goal) => {
            await onSaveGoal(goal);
            setEditing(false);
          }}
        />
      )}

      {!editing && targetWake !== null && !analysis.enough && (
        <p className="mt-3 rounded-lg bg-surface-sunken p-3 text-sm text-ink-soft">
          Log at least 3 nights from the last two weeks — {3 - analysis.nights > 0
            ? `${3 - analysis.nights} more to go`
            : "almost there"}{" "}
          — and the plan appears here: how each morning will feel, when to go to bed, and
          what to put after the alarm.
        </p>
      )}

      {!editing && analysis.plan && (
        <PlanView plan={analysis.plan} today={today} debt={analysis.debt} />
      )}
    </section>
  );
}

function GoalForm({
  today,
  need,
  targetWake,
  targetFrom,
  onCancel,
  onSave,
}: {
  today: string;
  need: number;
  targetWake: number | null;
  targetFrom: string | null;
  onCancel?: () => void;
  onSave: (goal: GoalInput) => Promise<void>;
}) {
  const tomorrow = shiftDate(today, 1);
  const [wake, setWake] = useState(clock(targetWake ?? 7 * 60));
  const [from, setFrom] = useState(targetFrom && targetFrom > today ? targetFrom : tomorrow);
  const [needMinutes, setNeedMinutes] = useState(need);
  const [busy, setBusy] = useState(false);
  const wakeMinute = parseClock(wake);

  async function save(goal: GoalInput) {
    setBusy(true);
    try {
      await onSave(goal);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="mt-3 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (wakeMinute !== null) void save({ needMinutes, targetWake: wakeMinute, targetFrom: from });
      }}
    >
      <p className="text-sm text-ink-soft">
        When do you want to be up, and from which morning? The plan compares it with
        where your body clock really is.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="block text-sm">
          <span className="field-label">Up at</span>
          <input
            type="time"
            className="field mt-1"
            value={wake}
            onChange={(e) => setWake(e.target.value)}
            required
          />
        </label>
        <label className="block text-sm">
          <span className="field-label">Starting</span>
          <input
            type="date"
            className="field mt-1"
            value={from}
            min={today}
            onChange={(e) => e.target.value && setFrom(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          <span className="field-label">Sleep you need</span>
          <select
            className="field mt-1"
            value={needMinutes}
            onChange={(e) => setNeedMinutes(Number(e.target.value))}
          >
            {(NEEDS.includes(needMinutes) ? NEEDS : [...NEEDS, needMinutes].sort((a, b) => a - b)).map(
              (n) => (
                <option key={n} value={n}>
                  {hours(n)}
                </option>
              ),
            )}
          </select>
        </label>
      </div>
      <p className="text-xs text-ink-faint">
        Not sure how much you need? Most adults need 7 to 9 hours: it is what you would
        sleep on a holiday week, once the first lie-ins are over.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn btn-primary" disabled={busy || wakeMinute === null}>
          {busy ? "Saving…" : "Show my plan"}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
        {targetWake !== null && (
          <button
            type="button"
            className="btn btn-ghost ml-auto"
            disabled={busy}
            onClick={() => void save({ needMinutes, targetWake: null, targetFrom: null })}
          >
            <X size={15} /> Drop the goal
          </button>
        )}
      </div>
    </form>
  );
}

/** One sentence that answers "how hard will this be?". */
function verdict(plan: SleepPlan, today: string): string {
  const when = relativeDay(plan.start, today);
  const up = clock(plan.targetWake);
  if (Math.abs(plan.gap) <= 20) {
    return `Up at ${up} is where your body already wakes. Keep it steady and mornings stay easy.`;
  }
  if (plan.gap < 0) {
    return `Up at ${up} is ${hours(-plan.gap)} later than your body wakes — the easy direction. It should feel normal within a day or two.`;
  }
  const zones = Math.round(plan.gap / 60);
  const flight =
    zones >= 1 ? ` — like flying ${zones} time zone${zones > 1 ? "s" : ""} east overnight` : "";
  const ready = plan.readyOn
    ? ` Expect it to feel normal ${plan.readyOn === plan.start ? "at once" : `from ${relativeDay(plan.readyOn, today)}`}.`
    : " It will take more than ten mornings to feel normal.";
  return `Up at ${up} ${when} is ${hours(plan.gap)} before your body expects to wake${flight}.${ready}`;
}

function PlanView({ plan, today, debt }: { plan: SleepPlan; today: string; debt: number }) {
  const hasRamp = plan.ramp.length > 0;
  const [mode, setMode] = useState<"jump" | "ramp">("jump");
  // The morning whose advice is unfolded: the first one to start with.
  const [openDay, setOpenDay] = useState<number | null>(0);
  const rampEnd = hasRamp ? plan.ramp[plan.ramp.length - 1].date : null;

  return (
    <div className="mt-4 space-y-4">
      <p className="text-[15px] leading-relaxed">{verdict(plan, today)}</p>
      {debt > 300 && plan.gap > 20 && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-300">
          You are also {hours(debt)} short on sleep this week, which makes the first morning
          heavier. Protect the next nights: no late screens, no coffee after 2 pm.
        </p>
      )}

      {hasRamp && (
        <Segmented
          value={mode}
          onChange={setMode}
          ariaLabel="How to get there"
          options={[
            {
              value: "jump",
              label: (
                <span className="flex items-center justify-center gap-1.5">
                  <Rocket size={14} /> Jump {relativeDay(plan.start, today)}
                </span>
              ),
            },
            {
              value: "ramp",
              label: (
                <span className="flex items-center justify-center gap-1.5">
                  <Footprints size={14} /> Ease in
                </span>
              ),
            },
          ]}
        />
      )}

      {mode === "jump" || !hasRamp ? (
        <>
          {plan.days.length > 1 && <LevelStrip days={plan.days} />}
          <ol className="divide-y divide-line rounded-xl border border-line">
            {plan.days.map((day, i) => (
              <DayRow
                key={day.date}
                day={day}
                index={i}
                today={today}
                open={openDay === i}
                onToggle={() => setOpenDay(openDay === i ? null : i)}
              />
            ))}
          </ol>
        </>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-ink-soft">
            Move the alarm {hours(30)} earlier each morning, and go to bed at the time shown
            for the night before. Each step is small enough to stay inside what the body absorbs in a
            day, so no morning should feel worse than okay. You arrive{" "}
            <b className="text-ink">{relativeDay(rampEnd!, today)}</b>
            {rampEnd! > plan.start
              ? ` — ${daysBetween(plan.start, rampEnd!)} day${daysBetween(plan.start, rampEnd!) > 1 ? "s" : ""} after ${longDayLabel(plan.start)}. If that date is fixed, take the jump and lean on the advice for each morning.`
              : ", in time."}
          </p>
          <ol className="divide-y divide-line rounded-lg border border-line">
            {plan.ramp.map((step, i) => (
              <li key={step.date} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="w-16 shrink-0 text-ink-faint">{dayLabel(step.date)}</span>
                <span className="flex items-center gap-1 tabular-nums">
                  <BedDouble size={14} className="text-ink-faint" /> {clock(step.bedMinute)}
                  <span className="text-ink-faint">the night before</span>
                </span>
                <span className="ml-auto flex items-center gap-1 font-semibold tabular-nums">
                  <AlarmClock size={14} className="text-amber-600" /> {clock(step.wakeMinute)}
                </span>
                {i === plan.ramp.length - 1 && (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                    goal
                  </span>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}

      <p className="text-xs text-ink-faint">
        Whichever you pick: keep the new time on weekends too (an hour of slack at most),
        and get daylight in the first half hour. Your log updates the plan every morning.
      </p>
    </div>
  );
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}

/** "Day 1 hard, day 2 rough, day 3 okay, day 4 good" at a glance. */
function LevelStrip({ days }: { days: SleepPlanDay[] }) {
  return (
    <div className="flex gap-1" aria-hidden>
      {days.map((day, i) => (
        <div key={day.date} className="min-w-0 flex-1">
          <div className={`h-2 rounded-full ${LEVELS[day.level].bar}`} />
          <p className="mt-1 truncate text-center text-[11px] text-ink-faint">
            Day {i + 1} · {LEVELS[day.level].label.toLowerCase()}
          </p>
        </div>
      ))}
    </div>
  );
}

/** One morning: the essentials on a line, the advice unfolded beneath. */
function DayRow({
  day,
  index,
  today,
  open,
  onToggle,
}: {
  day: SleepPlanDay;
  index: number;
  today: string;
  open: boolean;
  onToggle: () => void;
}) {
  const level = LEVELS[day.level];
  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm transition-colors hover:bg-surface-sunken"
      >
        <ChevronDown
          size={15}
          className={`shrink-0 text-ink-faint transition-transform ${open ? "" : "-rotate-90"}`}
        />
        <span className="font-semibold">Day {index + 1}</span>
        <span className="truncate text-ink-soft">{relativeDay(day.date, today)}</span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${level.badge}`}>
          {level.label}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1 font-semibold tabular-nums">
          <AlarmClock size={14} className="text-amber-600" /> {clock(day.wakeMinute)}
        </span>
      </button>

      {open && (
        <div className="px-3 pb-3">
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <Fact icon={<BedDouble size={14} />} label="Bed" value={clock(day.bedMinute)} />
            <Fact icon={<AlarmClock size={14} />} label="Alarm" value={clock(day.wakeMinute)} />
            <Fact icon={<Brain size={14} />} label="Focus from" value={clock(day.focusFrom)} />
          </div>
          <p className="mt-2 text-xs text-ink-faint">
            Bed the night before · about {hours(day.expectedSleep)} of sleep
            {day.gap > 20 ? ` · body still ${hours(day.gap)} behind` : ""}
            {day.gap < -20 ? ` · body still ${hours(-day.gap)} ahead` : ""}
          </p>
          <p className="mt-2 text-sm">
            <span className="font-medium">First hour: </span>
            <span className="text-ink-soft">{level.firstHour}</span>
          </p>
          <p className="mt-1 text-sm">
            <span className="font-medium">The day: </span>
            <span className="text-ink-soft">{level.load}</span>
          </p>
        </div>
      )}
    </li>
  );
}

function Fact({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-lg bg-surface-sunken px-1 py-1.5">
      <p className="flex items-center justify-center gap-1 text-ink-faint">
        {icon}
        <span className="truncate">{label}</span>
      </p>
      <p className="mt-0.5 text-sm font-semibold tabular-nums">{value}</p>
    </div>
  );
}
