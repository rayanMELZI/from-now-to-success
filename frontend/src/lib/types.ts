export type HabitStatus = "LOCKED" | "ACTIVE" | "VALID";
export type HabitSchedule = "DAILY" | "WEEKLY" | "MONTHLY";
export type HabitType = "BUILD" | "QUIT";
/** How a habit is tracked: answered at check-in, or a clock you reset. */
export type TrackingMode = "SCHEDULED" | "TIMER";

export interface UserInfo {
  id: number;
  username: string;
  email: string;
  totalPoints: number;
  level: number;
  timezone: string;
  reminderHour: number;
  dayEndHour: number;
  weekStartDay: number;
  /** Opt-in: reveals the daily plan page and its nav tab. */
  plannerEnabled: boolean;
  /** Opt-in: reveals the tasks page, its nav tab and the plan's tasks panel. */
  tasksEnabled: boolean;
  /** Opt-in: reveals the sleep log page and its nav tab. */
  sleepEnabled: boolean;
}

export interface Habit {
  id: number;
  name: string;
  description: string | null;
  basePoints: number;
  requiredStreak: number;
  schedule: HabitSchedule;
  habitType: HabitType;
  trackingMode: TrackingMode;
  /** TIMER only: the clean duration that validates the habit. */
  goalSeconds: number | null;
  /** TIMER only: when the running clock started. */
  clockStartedAt: string | null;
  /** TIMER only: the longest run ever. */
  bestCleanSeconds: number;
  timesPerPeriod: number;
  status: HabitStatus;
  gauge: number;
  currentStreak: number;
  bestStreak: number;
  consecutiveMisses: number;
  startDate: string;
  sortOrder: number;
  /** Set aside in the plan picker: still pickable, but greyed and listed last. */
  plannerMuted: boolean;
  /** Put away with its branch: off the map and the check-in, progress kept. */
  archivedAt: string | null;
  prerequisiteIds: number[];
}

/**
 * The archived habits that head their own archive: none of their
 * prerequisites went away with them or before them. Each comes with the
 * habits that were put away along with it, which restoring brings back.
 */
export function archivedBranches(habits: Habit[]): { root: Habit; members: Habit[] }[] {
  const byId = new Map(habits.map((h) => [h.id, h]));
  const archivedAt = (h: Habit) => (h.archivedAt ? Date.parse(h.archivedAt) : null);
  const isRoot = (h: Habit) =>
    h.prerequisiteIds.every((id) => {
      const p = byId.get(id);
      const at = p ? archivedAt(p) : null;
      return at === null || at > archivedAt(h)!;
    });
  return habits
    .filter((h) => h.archivedAt && isRoot(h))
    .map((root) => {
      // Walk downstream through habits archived in the same move.
      const members: Habit[] = [];
      const seen = new Set([root.id]);
      const queue = [root];
      while (queue.length > 0) {
        const current = queue.shift()!;
        for (const h of habits) {
          if (seen.has(h.id) || !h.prerequisiteIds.includes(current.id)) continue;
          if (h.archivedAt !== root.archivedAt) continue;
          seen.add(h.id);
          members.push(h);
          queue.push(h);
        }
      }
      return { root, members };
    });
}

/** How many habits sit downstream of this one — what archiving it takes along. */
export function dependentCount(habit: Habit, habits: Habit[]): number {
  const seen = new Set([habit.id]);
  const queue = [habit.id];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const h of habits) {
      if (!seen.has(h.id) && h.prerequisiteIds.includes(current)) {
        seen.add(h.id);
        queue.push(h.id);
      }
    }
  }
  return seen.size - 1;
}

export interface HabitRequest {
  name: string;
  description?: string;
  basePoints?: number;
  requiredStreak?: number;
  schedule?: HabitSchedule;
  habitType?: HabitType;
  trackingMode?: TrackingMode;
  goalSeconds?: number;
  timesPerPeriod?: number;
  prerequisiteIds?: number[];
}

export interface TodayEntry {
  habitId: number;
  name: string;
  description: string | null;
  status: HabitStatus;
  schedule: HabitSchedule;
  habitType: HabitType;
  gauge: number;
  currentStreak: number;
  requiredStreak: number;
  basePoints: number;
  multiplier: number;
  daysLeftInPeriod: number;
  timesPerPeriod: number;
  doneThisPeriod: number;
  todayStatus: "DONE" | "MISSED" | "PENDING" | "DONE_TODAY" | "FROZEN";
}

export interface TimerEntry {
  habitId: number;
  name: string;
  description: string | null;
  status: HabitStatus;
  habitType: HabitType;
  clockStartedAt: string;
  goalSeconds: number;
  bestCleanSeconds: number;
  /** The rung being climbed now; 0 once the goal is behind you. */
  nextMilestoneSeconds: number;
  gauge: number;
  requiredStreak: number;
  basePoints: number;
}

export interface TodayResponse {
  date: string;
  /** Lets the client correct a device clock that disagrees with the server. */
  serverNow: string;
  allChecked: boolean;
  pointsToday: number;
  freezesLeft: number;
  deepFreezesLeft: number;
  entries: TodayEntry[];
  timers: TimerEntry[];
}

export interface FallResult {
  earnedPoints: number;
  totalPoints: number;
  level: number;
  lastRunSeconds: number;
  bestCleanSeconds: number;
  newRecord: boolean;
  relocked: string[];
  /**
   * What the fresh clock already reads: 0 for a slip reported as it happens,
   * the head start earned since for a backdated one.
   */
  newRunSeconds: number;
}

export interface TimerRun {
  startedAt: string;
  endedAt: string;
  durationSeconds: number;
  milestonesHit: number;
  reason: string | null;
}

export interface CheckinResult {
  earnedPoints: number;
  totalPoints: number;
  level: number;
  freezesLeft: number;
  deepFreezesLeft: number;
  becameValid: string[];
  unlocked: string[];
}

export interface HistoryDay {
  date: string;
  done: number;
  missed: number;
  points: number;
}

/** One line of the daily plan: a start time and what happens then. */
export interface PlanBlock {
  id: number;
  date: string;
  /** Minutes since midnight, 0..1439. */
  endMinute: number;
  title: string;
  /** The habit this block stands for, if it was picked from the roadmap. */
  habitId: number | null;
  /** The linked habit's current name — it may have been renamed since. */
  habitName: string | null;
  /** The task this block stands for, if it was pulled from the tasks list. */
  taskId: number | null;
  done: boolean;
}

export interface PlanDay {
  date: string;
  /** The user's logical today, so the client can label the day it shows. */
  today: string;
  /** Days that already have a plan, most recent first — what a copy can draw from. */
  plannedDates: string[];
  blocks: PlanBlock[];
}

/** One line of a preset: a plan line without a date, a tick or a task. */
export interface PlanPresetLine {
  /** Minutes since midnight, 0..1439. */
  endMinute: number;
  title: string;
  habitId: number | null;
  /** The linked habit's current name — it may have been renamed since. */
  habitName: string | null;
}

/** A named day template ("Workday", "Gym day") an empty day can start from. */
export interface PlanPreset {
  id: number;
  name: string;
  /** In the order the user lives them, like a day's plan. */
  lines: PlanPresetLine[];
}

/** The answer to a shift: the day as it now stands, and what actually landed. */
export interface PlanShiftResult {
  /**
   * How far the selection really moved. The day has edges, so this can be
   * smaller than the amount asked for — 0 when it was already flush against
   * one of them.
   */
  appliedMinutes: number;
  day: PlanDay;
}

export interface PlanBlockRequest {
  title: string;
  endMinute: number;
  habitId?: number | null;
  taskId?: number | null;
}

/** A one-off thing to get done — no rhythm, no points. */
/** The palette a task tag picks from (the server checks the same names). */
export const TAG_COLORS = [
  "gray",
  "red",
  "orange",
  "amber",
  "green",
  "teal",
  "sky",
  "indigo",
  "violet",
  "pink",
] as const;
export type TagColor = (typeof TAG_COLORS)[number];

/** Tags a user can define, and how many one task can carry. */
export const MAX_TAGS = 30;
export const MAX_TAGS_PER_TASK = 5;

/** Groups a user can keep, and the longest name and note one can have. */
export const MAX_GROUPS = 50;
export const MAX_GROUP_NAME = 60;
export const MAX_GROUP_NOTE = 500;

export interface TaskTag {
  id: number;
  name: string;
  color: TagColor;
}

/**
 * A named bundle of tasks about one problem ("move flat"). Unlike tags, a
 * task sits in one group at most.
 */
export interface TaskGroup {
  id: number;
  name: string;
  /** What the problem is about; null when there is no note. */
  note: string | null;
  color: TagColor;
}

export interface Task {
  id: number;
  title: string;
  /** "2026-10-30": the day it should be done by, or null for no deadline. */
  dueDate: string | null;
  done: boolean;
  /** The group it sits in, or null. */
  groupId: number | null;
  /** In the order the tags were made. */
  tags: TaskTag[];
}

export interface TaskList {
  /** The user's logical today, so a deadline can read "overdue". */
  today: string;
  /** Still to do: deadlines first (soonest on top), then the rest oldest first. */
  open: Task[];
  /** Recently finished, most recent first. */
  done: Task[];
  /** Every tag the user has, oldest first. */
  tags: TaskTag[];
  /** Every group the user has, in the order they chose. */
  groups: TaskGroup[];
}

/** Wording flips for QUIT habits: success = avoiding it. */
export function habitVerbs(type: HabitType) {
  return type === "QUIT"
    ? { did: "Avoided it", missed: "Relapsed", question: "avoid" }
    : { did: "Did it", missed: "Missed", question: "do" };
}

/* ---------- losing a validation ---------- */

/**
 * Mirrors GameRules.DEMOTION_RATIO on the backend: a VALID habit is demoted
 * back to ACTIVE once its gauge sinks below this share of its max.
 */
export const DEMOTION_RATIO = 0.6;

/** The gauge value a validated habit must stay at or above to keep it. */
export function demotionFloor(requiredStreak: number): number {
  return Math.ceil(requiredStreak * DEMOTION_RATIO);
}

/** How close a validated habit is to falling back to ACTIVE. */
export type RiskLevel = "caution" | "critical";

/**
 * A validated habit whose gauge has drifted down towards that floor:
 * "critical" = the next miss takes the validation away, "caution" = the one
 * after that would. A full gauge is never at risk, and TIMER habits stay out
 * of it on purpose — a relapse always empties them, so the warning would be
 * permanent and would say nothing.
 */
export function gaugeRisk(gauge: number, max: number, valid: boolean): RiskLevel | null {
  if (!valid || gauge >= max) return null;
  const missesLeft = gauge - demotionFloor(max) + 1;
  if (missesLeft <= 1) return "critical";
  if (missesLeft === 2) return "caution";
  return null;
}

/** The same question asked of a whole habit or a check-in row. */
export function habitRisk(habit: {
  status: HabitStatus;
  gauge: number;
  requiredStreak: number;
  trackingMode?: TrackingMode;
}): RiskLevel | null {
  if (habit.trackingMode === "TIMER") return null;
  return gaugeRisk(habit.gauge, habit.requiredStreak, habit.status === "VALID");
}

/** The word on the badge — a colour on its own is not a warning. */
export const riskLabel: Record<RiskLevel, string> = {
  critical: "At risk",
  caution: "Slipping",
};

/** The short line that says what is actually about to happen. */
export const riskNote: Record<RiskLevel, string> = {
  critical: "One more miss drops it out of Validated",
  caution: "Two more misses drop it out of Validated",
};

export const scheduleLabel: Record<HabitSchedule, string> = {
  DAILY: "daily",
  WEEKLY: "weekly",
  MONTHLY: "monthly",
};

const HOUR = 3600;
const DAY = 24 * HOUR;

/** Goals offered in the form; anything in between is reachable with the stepper. */
export const GOAL_PRESETS: { label: string; seconds: number }[] = [
  { label: "1 day", seconds: DAY },
  { label: "1 week", seconds: 7 * DAY },
  { label: "1 month", seconds: 30 * DAY },
  { label: "3 months", seconds: 90 * DAY },
  { label: "1 year", seconds: 365 * DAY },
];

/** Short and human: "12d 4h", "4h 21m", "45s". Never more than two units. */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const days = Math.floor(s / DAY);
  const hours = Math.floor((s % DAY) / HOUR);
  const minutes = Math.floor((s % HOUR) / 60);

  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  if (minutes > 0) return `${minutes}m`;
  return `${s}s`;
}

const MINUTES_IN_DAY = 24 * 60;

/** Minutes since midnight as a clock face: 730 → "12:10". */
export function formatMinute(minute: number): string {
  const m = ((Math.round(minute) % MINUTES_IN_DAY) + MINUTES_IN_DAY) % MINUTES_IN_DAY;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/**
 * Where a wall-clock minute falls inside the user's own day, counted from the
 * hour their day begins (= the hour the previous one ends). With dayEndHour 4,
 * 01:00 is the tail of the day, not its start — so it sorts after 23:00.
 */
export function minuteOfUserDay(minute: number, dayEndHour: number): number {
  return (
    (((minute - dayEndHour * 60) % MINUTES_IN_DAY) + MINUTES_IN_DAY) % MINUTES_IN_DAY
  );
}

/** "12:10" → 730. Returns null for anything that is not a clock face. */
export function parseMinute(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** How long a block lasts, worded for the timeline: "10 min", "1h 30". */
export function formatGap(minutes: number): string {
  if (minutes <= 0) return "";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours}h` : `${hours}h ${String(rest).padStart(2, "0")}`;
}

/** The ticking clock face: days alongside a padded hh:mm:ss. */
export function formatClock(seconds: number): { days: number; time: string } {
  const s = Math.max(0, Math.floor(seconds));
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    days: Math.floor(s / DAY),
    time: `${pad(Math.floor((s % DAY) / HOUR))}:${pad(Math.floor((s % HOUR) / 60))}:${pad(s % 60)}`,
  };
}

/** How a morning of a new wake-up time should feel, best to worst. */
export type SleepLevel = "GOOD" | "OKAY" | "ROUGH" | "HARD";

/** One more sleep of a night, beside the main one: a nap, a second half. */
export interface SleepSession {
  bedMinute: number;
  wakeMinute: number;
}

/** One night of the sleep log, filed under the morning it ended on. */
export interface SleepEntry {
  wakeDate: string;
  /** The main sleep, local clock times, minutes after midnight. */
  bedMinute: number;
  wakeMinute: number;
  /** Asleep that night, every sleep counted. */
  durationMinutes: number;
  /** The other sleeps of the night, in the order they were typed. */
  extra: SleepSession[];
  /** 1 (wrecked) to 5 (great). */
  quality: number | null;
  alarm: boolean;
  note: string | null;
}

/** A morning of the hard-start plan, with the bedtime of the night before. */
export interface SleepPlanDay {
  date: string;
  wakeMinute: number;
  bedMinute: number;
  expectedSleep: number;
  /** Minutes the body clock still lags the alarm (negative: runs ahead). */
  gap: number;
  level: SleepLevel;
  /** From when demanding work should go well. */
  focusFrom: number;
}

export interface SleepRampDay {
  date: string;
  wakeMinute: number;
  bedMinute: number;
}

export interface SleepPlan {
  targetWake: number;
  start: string;
  /** Minutes the target sits before the body clock (negative: after it). */
  gap: number;
  days: SleepPlanDay[];
  ramp: SleepRampDay[];
  readyOn: string | null;
}

export interface SleepAnalysis {
  nights: number;
  enough: boolean;
  bodyWake: number | null;
  bodyBed: number | null;
  midSleep: number | null;
  averageSleep: number | null;
  debt: number;
  wakeSpread: number | null;
  socialJetLag: number | null;
  alarmPercent: number | null;
  averageQuality: number | null;
  plan: SleepPlan | null;
}

export interface SleepData {
  today: string;
  needMinutes: number;
  targetWake: number | null;
  targetFrom: string | null;
  entries: SleepEntry[];
  analysis: SleepAnalysis;
}
