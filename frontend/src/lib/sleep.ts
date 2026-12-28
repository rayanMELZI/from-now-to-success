import type { SleepLevel } from "./types";

/** Minutes after midnight → "07:30". */
export function clock(minute: number): string {
  const m = ((Math.round(minute) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** "07:30" (an <input type="time"> value) → minutes after midnight. */
export function parseClock(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  return h < 24 && m < 60 ? h * 60 + m : null;
}

/** A length of time: "7h 30", "45 min", "8h". */
export function hours(minutes: number): string {
  const total = Math.round(Math.abs(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, "0")}`;
}

/** Minutes from bedtime to wake-up, across midnight if need be. */
export function duration(bed: number, wake: number): number {
  return (((wake - bed) % 1440) + 1440) % 1440;
}

/** Sleeps a night may hold beside the main one (as the server allows). */
export const MAX_EXTRA_SLEEPS = 4;

/** Whether two stretches of the clock share any minute, across midnight if need be. */
export function overlap(bedA: number, wakeA: number, bedB: number, wakeB: number): boolean {
  const mod = (n: number) => ((n % 1440) + 1440) % 1440;
  return mod(bedB - bedA) < duration(bedA, wakeA) || mod(bedA - bedB) < duration(bedB, wakeB);
}

/**
 * Where another sleep starts, in minutes from the main sleep's bedtime: on
 * whichever side of the night its middle is nearest — a 14:00 nap after a
 * 23:00 → 07:00 night lands after it, a 19:00 doze before.
 */
export function offsetFrom(mainBed: number, mainWake: number, bed: number, wake: number): number {
  const start = (((bed - mainBed) % 1440) + 1440) % 1440;
  const gap = start + duration(bed, wake) / 2 - duration(mainBed, mainWake) / 2;
  return gap > 720 ? start - 1440 : start;
}

/** yyyy-mm-dd shifted by whole days; noon UTC sidesteps DST. */
export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "Tue 8" — a morning in a list. */
export function dayLabel(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** "Tuesday 8 December" — a morning on its own. */
export function longDayLabel(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
}

/** "8 Nov – 7 Dec 2026": a stretch of mornings, the year once it isn't this one. */
export function rangeLabel(from: string, to: string): string {
  const fmt = (date: string, withYear: boolean) =>
    new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      ...(withYear ? { year: "numeric" } : {}),
      timeZone: "UTC",
    });
  const thisYear = String(new Date().getFullYear());
  return `${fmt(from, false)} – ${fmt(to, !to.startsWith(thisYear))}`;
}

/** "today", "tomorrow", or the day itself. */
export function relativeDay(date: string, today: string): string {
  if (date === today) return "today";
  if (date === shiftDate(today, 1)) return "tomorrow";
  if (date === shiftDate(today, -1)) return "yesterday";
  return dayLabel(date);
}

/** The words, colours and advice that go with each kind of morning. */
export const LEVELS: Record<
  SleepLevel,
  {
    label: string;
    badge: string;
    bar: string;
    /** What the first hour after the alarm can hold. */
    firstHour: string;
    /** What the day can hold. */
    load: string;
  }
> = {
  HARD: {
    label: "Hard",
    badge: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300",
    bar: "bg-red-500",
    firstHour:
      "Your body still thinks it is night. Plan nothing but getting up: lights on, curtains open, water, ten minutes outside. No decisions, nothing you dread.",
    load: "Keep the morning to routine and easy wins. Anything that needs a clear head waits for the “focus from” time.",
  },
  ROUGH: {
    label: "Rough",
    badge: "bg-orange-100 text-orange-800 dark:bg-orange-500/15 dark:text-orange-300",
    bar: "bg-orange-500",
    firstHour:
      "Still groggy. Give yourself one easy, concrete thing to get up for — a walk for coffee, a shower, a short tidy — and daylight as early as you can.",
    load: "Light tasks first; one moderate task late morning; the hard stuff in the afternoon.",
  },
  OKAY: {
    label: "Okay",
    badge: "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300",
    bar: "bg-amber-400",
    firstHour:
      "Waking is close to normal. A short routine for the first 30 minutes, then a real task is fine.",
    load: "A normal day — just keep the toughest work out of the first hour or two.",
  },
  GOOD: {
    label: "Good",
    badge: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
    bar: "bg-emerald-500",
    firstHour:
      "Your clock has caught up. Shake off the usual 15–30 minutes of grogginess and go.",
    load: "Plan freely. Your sharpest hours start about two hours after waking.",
  },
};

/** How a night's length compares to what you need: colours for a bar. */
export function nightTone(minutes: number, need: number): string {
  if (minutes >= need - 30) return "bg-emerald-500/80 dark:bg-emerald-500/70";
  if (minutes >= need - 90) return "bg-amber-400/90 dark:bg-amber-400/70";
  return "bg-red-400/90 dark:bg-red-500/70";
}

/** The five ratings of how rested a morning felt. */
export const QUALITY_LABELS = ["Wrecked", "Tired", "Meh", "Rested", "Great"] as const;
