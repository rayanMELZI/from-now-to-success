"use client";

import { startTransition, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { RequireAuth, bootSession, useAuth } from "@/lib/auth";
import {
  formatGap,
  formatMinute,
  minuteOfUserDay,
  parseMinute,
  type CheckinResult,
  type Habit,
  type PlanBlock,
  type PlanDay,
  type PlanPreset,
  type PlanShiftResult,
  type SleepData,
  type Task,
  type TodayEntry,
  type TodayResponse,
} from "@/lib/types";
import {
  ArrowDown,
  ArrowUp,
  Ban,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheckBig,
  ClipboardList,
  Copy,
  LayoutTemplate,
  ListChecks,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { MAX_TASK_TITLE, MAX_TASK_TITLE_STORED, TaskQuickAdd, TaskRow, titleIsValid, useTasks } from "@/components/Tasks";
import { PresetsDialog, presetSummary } from "@/components/PlanPresets";
import { plainText } from "@/lib/richText";
import { RichField, RichText } from "@/components/ui/RichText";
import { PageHeader, PageShell } from "@/components/ui/Page";
import { MorningHint } from "@/components/sleep/MorningHint";
import { HabitPicker } from "@/components/ui/HabitPicker";
import { Skeleton } from "@/components/ui/Skeleton";

const DAY_MINUTES = 24 * 60;

/** The amounts a day usually slips by, one tap each. */
const SHIFT_PRESETS = [5, 10, 15, 30, 60];
const MIN_SHIFT = 1;
const MAX_SHIFT = 12 * 60;

/**
 * Dates are written in the APP's language, never the browser's. Left to the
 * browser, a French device rendered "Today · dimanche 16 août" — half of it
 * translated and half of it not. One constant, so a language switcher has a
 * single place to take over.
 */
const DATE_LOCALE = "en-GB";

/* ---------- dates: ISO strings in, ISO strings out (never UTC-shifted) ---------- */

/** "2026-08-13" → a Date at LOCAL midnight (new Date(iso) would be UTC). */
function parseIso(iso: string): Date {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function toIso(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

function shiftIso(iso: string, days: number): string {
  const date = parseIso(iso);
  date.setDate(date.getDate() + days);
  return toIso(date);
}

function daysBetween(from: string, to: string): number {
  return Math.round((parseIso(to).getTime() - parseIso(from).getTime()) / 86_400_000);
}

/** "Today", "Yesterday", "Tomorrow", else "Thu 14 Aug". */
function dayLabel(iso: string, today: string): string {
  const delta = daysBetween(today, iso);
  if (delta === 0) return "Today";
  if (delta === -1) return "Yesterday";
  if (delta === 1) return "Tomorrow";
  return parseIso(iso).toLocaleDateString(DATE_LOCALE, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

/** "30 Aug" — pins a relative label to an actual date. */
function shortDate(iso: string): string {
  return parseIso(iso).toLocaleDateString(DATE_LOCALE, {
    day: "numeric",
    month: "short",
  });
}

/** How a planned day reads in a picker: "Yesterday · 30 Aug", "Thu 14 Aug". */
function dayOptionLabel(iso: string, today: string): string {
  const delta = daysBetween(today, iso);
  return delta >= -1 && delta <= 1
    ? `${dayLabel(iso, today)} · ${shortDate(iso)}`
    : dayLabel(iso, today);
}

/** A task on its way from the side panel into the composer. */
interface TaskDraft {
  taskId: number;
  title: string;
  /** Picking the same task twice must still refill a composer that was cleared. */
  nonce: number;
}

/** Whether the tasks panel sits beside the plan — remembered per browser. */
const TASKS_PANEL_KEY = "plan-tasks-panel";

/** Everything finishing at the same minute, drawn as one attached stack. */
interface Slot {
  endMinute: number;
  items: PlanBlock[];
}

function toSlots(blocks: PlanBlock[]): Slot[] {
  const slots: Slot[] = [];
  for (const block of blocks) {
    const last = slots[slots.length - 1];
    if (last && last.endMinute === block.endMinute) last.items.push(block);
    else slots.push({ endMinute: block.endMinute, items: [block] });
  }
  return slots;
}

/**
 * What to say after a shift. The day has edges, so the amount that landed can
 * be smaller than the one asked for — and saying "moved 1h later" when it
 * moved 20 minutes would be a lie the timeline immediately contradicts.
 */
function shiftNotice(count: number, asked: number, applied: number): string {
  const lines = `${count} line${count === 1 ? "" : "s"}`;
  if (applied === 0) {
    return `Nothing to move — ${lines} already sit at the edge of your day`;
  }
  const direction = applied < 0 ? "earlier" : "later";
  const trimmed = Math.abs(applied) < Math.abs(asked) ? " — the day ends there" : "";
  return `${lines} moved ${formatGap(Math.abs(applied))} ${direction}${trimmed}`;
}

/* ---------- opening the page ---------- */

type Settled<T> = { ok: true; value: T } | { ok: false; reason: unknown };

function settle<T>(request: Promise<T>): Promise<Settled<T>> {
  return request.then(
    (value) => ({ ok: true as const, value }),
    (reason: unknown) => ({ ok: false as const, reason }),
  );
}

/**
 * Everything the day shows, sent at once and handed over together: each
 * answer applied on its own re-rendered the whole day — a long main-thread
 * block apiece on a phone — and popped chips, presets and the morning hint
 * in around a timeline already on screen, shoving it about.
 */
function loadOpening(sleepEnabled: boolean) {
  return Promise.all([
    settle(api<PlanPreset[]>("/api/plan/presets")),
    settle(api<PlanDay>("/api/plan")),
    settle(api<Habit[]>("/api/habits")),
    settle(api<TodayResponse>("/api/checkins/today")),
    // The hint is a nicety: when it can't load, it simply stays away.
    sleepEnabled ? settle(api<SleepData>("/api/sleep")) : null,
  ]);
}

type Opening = Awaited<ReturnType<typeof loadOpening>>;

/**
 * Opening /plan straight from the address bar or the home screen: the
 * requests go out the moment the session is restored, alongside React
 * drawing the page, instead of only once it has — that render is the better
 * part of a second on a phone. Taken by the first mount; every later visit
 * loads the usual way.
 */
let bootLoad: Promise<Opening | null> | null =
  typeof window !== "undefined" &&
  // Still loading the document: this is a cold open, not a tap on the tab.
  document.readyState !== "complete" &&
  window.location.pathname === "/plan"
    ? bootSession.then((signedIn) =>
        signedIn?.plannerEnabled ? loadOpening(signedIn.sleepEnabled) : null,
      )
    : null;

/** The opening load: the one started at boot if there is one, else a new one. */
function openingLoad(sleepEnabled: boolean): Promise<Opening> {
  const booted = bootLoad;
  bootLoad = null;
  if (!booted) return loadOpening(sleepEnabled);
  return booted.then((loaded) => loaded ?? loadOpening(sleepEnabled));
}

/* ---------- the page ---------- */

function PlanPage() {
  const { user, refreshUser } = useAuth();

  const [day, setDay] = useState<PlanDay | null>(null);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [today, setToday] = useState<TodayResponse | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  // Shifting is a mode: the rows stop being editable and start being pickable.
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [shiftAmount, setShiftAmount] = useState(60);
  const [busy, setBusy] = useState(false);
  /**
   * Lines with a write already in flight. Ticking a box is the one action on
   * this page that has to feel instant, so it deliberately does NOT raise the
   * page-wide `busy` flag — only its own dot stops taking clicks while the
   * server catches up, and the rest of the plan stays live.
   */
  const [pendingIds, setPendingIds] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [presets, setPresets] = useState<PlanPreset[]>([]);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [sleep, setSleep] = useState<SleepData | null>(null);
  // Whether the progress row, home of the Select button, is on screen.
  const [progressVisible, setProgressVisible] = useState(true);
  const [progressEl, progressRef] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!progressEl) return;
    // The sticky nav covers the top of the viewport: a row tucked under it
    // is as good as gone.
    const observer = new IntersectionObserver(
      ([entry]) => setProgressVisible(entry.isIntersecting),
      { rootMargin: "-64px 0px 0px 0px" },
    );
    observer.observe(progressEl);
    return () => observer.disconnect();
  }, [progressEl]);

  // The tasks panel: only there when tasks are on, and even then the user's
  // to show or hide. Lazy init reads the choice without a flash.
  const tasksEnabled = user?.tasksEnabled ?? false;
  const tasks = useTasks(tasksEnabled);
  const [panelOpen, setPanelOpen] = useState(() => {
    if (typeof window === "undefined") return true;
    return localStorage.getItem(TASKS_PANEL_KEY) !== "0";
  });
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  const showPanel = tasksEnabled && panelOpen;

  function togglePanel() {
    const next = !panelOpen;
    setPanelOpen(next);
    localStorage.setItem(TASKS_PANEL_KEY, next ? "1" : "0");
  }

  // The "now" line only moves once a minute — no need to tick any faster.
  const [nowMinute, setNowMinute] = useState(() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  });

  useEffect(() => {
    const id = setInterval(() => {
      const now = new Date();
      setNowMinute(now.getHours() * 60 + now.getMinutes());
    }, 30_000);
    return () => clearInterval(id);
  }, []);

  // setState only inside the promise callbacks (react-hooks/set-state-in-effect).
  const load = useCallback(
    (date: string | null) =>
      api<PlanDay>(`/api/plan${date ? `?date=${date}` : ""}`).then(setDay),
    [],
  );

  const loadPresets = useCallback(
    () => api<PlanPreset[]>("/api/plan/presets").then(setPresets),
    [],
  );

  useEffect(() => {
    if (!user?.plannerEnabled) return;
    let live = true;
    openingLoad(user.sleepEnabled).then(([presetsRes, dayRes, habitsRes, todayRes, sleepRes]) => {
      if (!live) return;
      // A transition lets React build the day in slices, answering taps in
      // between, instead of freezing the phone for one long render.
      startTransition(() => {
        setPresets(presetsRes.ok ? presetsRes.value : []);
        if (dayRes.ok) setDay(dayRes.value);
        else {
          const err = dayRes.reason;
          setError(err instanceof Error ? err.message : "Could not load your plan");
        }
        setHabits(habitsRes.ok ? habitsRes.value : []);
        setToday(todayRes.ok ? todayRes.value : null);
        setSleep(sleepRes?.ok ? sleepRes.value : null);
      });
    });
    return () => {
      live = false;
    };
  }, [user?.plannerEnabled, user?.sleepEnabled]);

  const blocks = useMemo(() => day?.blocks ?? [], [day]);
  const slots = useMemo(() => toSlots(blocks), [blocks]);
  const isToday = day != null && day.date === day.today;
  const doneCount = blocks.filter((b) => b.done).length;
  // 0% and 100% have to MEAN none and all — rounding must never claim a day
  // is finished while a line is still open, or empty once one is ticked.
  const donePercent =
    doneCount === 0 || blocks.length === 0
      ? 0
      : doneCount === blocks.length
        ? 100
        : Math.min(99, Math.max(1, Math.round((doneCount / blocks.length) * 100)));

  // The timeline runs in the user's own day, not the clock's: with a day that
  // ends at 04:00, a 01:00 block belongs at the bottom, not the top.
  const position = (minute: number) => minuteOfUserDay(minute, user?.dayEndHour ?? 0);
  const nowPosition = position(nowMinute);

  // Blocks are back to back, so "now" is always INSIDE one of them rather than
  // between two: the first block not yet finished is the one being lived.
  const currentIndex = isToday
    ? slots.findIndex((slot) => position(slot.endMinute) > nowPosition)
    : -1;

  /** Today's check-in row for a linked habit — only meaningful on today's plan. */
  function entryFor(habitId: number | null): TodayEntry | null {
    if (habitId === null || !isToday) return null;
    return today?.entries.find((e) => e.habitId === habitId) ?? null;
  }

  async function run<T>(action: () => Promise<T>): Promise<T | null> {
    setBusy(true);
    setError(null);
    try {
      return await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      return null;
    } finally {
      setBusy(false);
    }
  }

  const setPending = (id: number, pending: boolean) =>
    setPendingIds((current) => {
      const next = new Set(current);
      if (pending) next.add(id);
      else next.delete(id);
      return next;
    });

  /** Rewrites one line of the day in place, leaving every other one alone. */
  const patchBlock = (id: number, patch: Partial<PlanBlock>) =>
    setDay((current) =>
      current === null
        ? current
        : {
            ...current,
            blocks: current.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)),
          },
    );

  /** A selection belongs to the day it was made on — leaving the day drops it. */
  function startSelecting() {
    setEditingId(null);
    setSelecting(true);
  }

  function stopSelecting() {
    setSelecting(false);
    setSelectedIds(new Set());
  }

  const goTo = (date: string) => {
    stopSelecting();
    return run(() => load(date));
  };

  async function addBlock(
    title: string,
    endMinute: number,
    habitId: number | null,
    taskId: number | null,
  ) {
    if (!day) return;
    await run(async () => {
      await api<PlanBlock>(`/api/plan?date=${day.date}`, {
        method: "POST",
        body: { title, endMinute, habitId, taskId },
      });
      await load(day.date);
    });
  }

  async function saveBlock(
    id: number,
    title: string,
    endMinute: number,
    habitId: number | null,
    taskId: number | null,
  ) {
    if (!day) return;
    await run(async () => {
      await api<PlanBlock>(`/api/plan/${id}`, {
        method: "PUT",
        body: { title, endMinute, habitId, taskId },
      });
      await load(day.date);
      setEditingId(null);
    });
  }

  /**
   * Setting a habit aside is a preference, not a plan change: it lands on
   * screen at once and only bounces back if the server refuses it.
   */
  async function toggleMuted(habit: Habit) {
    const muted = !habit.plannerMuted;
    const patch = (value: boolean) =>
      setHabits((current) =>
        current.map((h) => (h.id === habit.id ? { ...h, plannerMuted: value } : h)),
      );
    patch(muted);
    try {
      await api<Habit>(`/api/habits/${habit.id}/planner-muted`, {
        method: "PUT",
        body: { muted },
      });
    } catch (err) {
      patch(!muted);
      setError(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  /**
   * Ticking a block off is the answer to its habit's daily question, so it
   * counts right there — a planned habit should never have to be ticked twice.
   * Only ever on today's plan, and only for a habit still unanswered: the
   * check-in cannot be taken back, so un-ticking the block leaves it standing.
   */
  async function toggleDone(block: PlanBlock) {
    if (!day || pendingIds.has(block.id)) return;
    const done = !block.done;
    const entry = entryFor(block.habitId);

    // The tick lands first; the round trips happen behind it. This used to go
    // through run(), which froze the whole page behind up to four requests
    // before the dot so much as changed colour.
    patchBlock(block.id, { done });
    setPending(block.id, true);
    setError(null);

    try {
      // The endpoint answers with the block it just wrote, so there is nothing
      // left to re-read — the entire day used to be fetched again afterwards.
      const saved = await api<PlanBlock>(`/api/plan/${block.id}/done`, {
        method: "PUT",
        body: { done },
      });
      patchBlock(block.id, saved);
      // The task ticked along with its line; the panel catches up.
      if (block.taskId !== null && tasksEnabled) void tasks.reload();
    } catch (err) {
      // The server never took it, so neither do we.
      patchBlock(block.id, { done: block.done });
      setError(err instanceof Error ? err.message : "Something went wrong");
      setPending(block.id, false);
      return;
    }

    // The tick is stored: a check-in that fails after it must not undo it.
    try {
      if (done && entry?.todayStatus === "PENDING") {
        await checkIn(entry.habitId, entry.name);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not check that habit in");
    } finally {
      setPending(block.id, false);
    }
  }

  async function removeBlock(id: number) {
    if (!day) return;
    await run(async () => {
      await api(`/api/plan/${id}`, { method: "DELETE" });
      await load(day.date);
    });
  }

  function toggleSelected(id: number) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  /**
   * What select mode was made for: you woke up late, the same
   * lines still have to happen, they just happen later. Every picked line
   * moves by the same amount, so the day keeps its shape — and the server
   * says how much of the asked-for shift actually fit inside the day.
   */
  async function shiftSelected(delta: number) {
    if (!day) return;
    // Blocks the day no longer has (deleted elsewhere) must not be sent.
    const ids = blocks.filter((b) => selectedIds.has(b.id)).map((b) => b.id);
    if (ids.length === 0) return;
    await run(async () => {
      const result = await api<PlanShiftResult>("/api/plan/shift", {
        method: "POST",
        body: { blockIds: ids, deltaMinutes: delta },
      });
      setDay(result.day);
      setNotice(shiftNotice(ids.length, delta, result.appliedMinutes));
    });
  }

  /** Removes every picked line at once — after one confirmation. */
  async function deleteSelected() {
    if (!day) return;
    const ids = blocks.filter((b) => selectedIds.has(b.id)).map((b) => b.id);
    if (ids.length === 0) return;
    if (!confirm(ids.length === 1 ? "Delete the picked line?" : `Delete the ${ids.length} picked lines?`)) {
      return;
    }
    const fresh = await run(() =>
      api<PlanDay>("/api/plan/delete", { method: "POST", body: { blockIds: ids } }),
    );
    if (fresh) {
      setDay(fresh);
      setSelectedIds(new Set());
      setNotice(ids.length === 1 ? "Deleted 1 line" : `Deleted ${ids.length} lines`);
      if (tasksEnabled && blocks.some((b) => ids.includes(b.id) && b.taskId !== null)) {
        void tasks.reload();
      }
    }
  }

  /**
   * Ticks (or unticks) every picked line. Lines already in that state are
   * left alone, and habits that a tick finishes are checked in together, in
   * one request — the same as ticking them one by one would do.
   */
  async function setSelectedDone(done: boolean) {
    if (!day) return;
    const targets = blocks.filter((b) => selectedIds.has(b.id) && b.done !== done);
    if (targets.length === 0) return;
    const ok = await run(async () => {
      const saved = await Promise.all(
        targets.map((b) =>
          api<PlanBlock>(`/api/plan/${b.id}/done`, { method: "PUT", body: { done } }),
        ),
      );
      saved.forEach((block) => patchBlock(block.id, block));
      return true;
    });
    if (!ok) {
      // Some may have landed before the failure: the server has the truth.
      await load(day.date).catch(() => {});
      return;
    }
    if (tasksEnabled && targets.some((b) => b.taskId !== null)) void tasks.reload();

    const habitIds = done
      ? [
          ...new Set(
            targets
              .map((b) => entryFor(b.habitId))
              .filter((e): e is TodayEntry => e?.todayStatus === "PENDING")
              .map((e) => e.habitId),
          ),
        ]
      : [];
    const verb = done ? "Marked" : "Unmarked";
    if (habitIds.length === 0) {
      setNotice(`${verb} ${targets.length} line${targets.length === 1 ? "" : "s"}`);
      return;
    }
    try {
      const result = await api<CheckinResult>("/api/checkins", {
        method: "POST",
        body: { entries: habitIds.map((habitId) => ({ habitId, done: true })) },
      });
      setNotice(
        `${verb} ${targets.length} line${targets.length === 1 ? "" : "s"} · ${habitIds.length} habit${
          habitIds.length === 1 ? "" : "s"
        } checked in · ${result.earnedPoints > 0 ? "+" : ""}${result.earnedPoints} points`,
      );
      void Promise.all([api<TodayResponse>("/api/checkins/today"), refreshUser()])
        .then(([fresh]) => setToday(fresh))
        .catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not check those habits in");
    }
  }

  async function copyFrom(from: string) {
    if (!day) return;
    await run(async () => {
      const copied = await api<PlanDay>(`/api/plan/copy?date=${day.date}`, {
        method: "POST",
        body: { from },
      });
      setDay(copied);
    });
  }

  /** Lays a preset out on the (empty) day being looked at. */
  async function applyPreset(preset: PlanPreset) {
    if (!day) return;
    // Closed first, so a refusal lands in the page's banner, in plain sight.
    setPresetsOpen(false);
    const applied = await run(() =>
      api<PlanDay>(`/api/plan/apply-preset?date=${day.date}`, {
        method: "POST",
        body: { presetId: preset.id },
      }),
    );
    if (applied) {
      setDay(applied);
      setNotice(`Started from "${preset.name}" — change anything you like`);
    }
  }

  /**
   * Keeps a day's plan — the one being looked at or any earlier one — as a
   * new preset; true once it is saved.
   */
  async function saveDayAsPreset(name: string, date: string): Promise<boolean> {
    if (!day) return false;
    // Thrown errors are shown by the dialog, which called this.
    const saved = await api<PlanPreset>("/api/plan/presets/from-day", {
      method: "POST",
      body: { name, date },
    });
    await loadPresets();
    setNotice(
      date === day.date
        ? `Saved as the preset "${saved.name}"`
        : `${dayLabel(date, day.today)} saved as the preset "${saved.name}"`,
    );
    return true;
  }

  /**
   * The one bridge to the game. Called from toggleDone, which turns whatever
   * it throws into the page's error banner.
   */
  async function checkIn(habitId: number, name: string) {
    const result = await api<CheckinResult>("/api/checkins", {
      method: "POST",
      body: { entries: [{ habitId, done: true }] },
    });
    setNotice(
      // A habit answered elsewhere since this page loaded earns nothing here;
      // saying "+0 points" would read like the check-in failed.
      result.earnedPoints === 0
        ? `${plainText(name)} was already counted for today`
        : `${plainText(name)} checked in · ${result.earnedPoints > 0 ? "+" : ""}${result.earnedPoints} points`,
    );
    // The "checked in" chip and the header's point total are bookkeeping: the
    // answer is already in and already reported, so they catch up on their own
    // instead of adding two more round trips to the tap. Losing them only
    // means those two read stale until the next load.
    void Promise.all([
      api<TodayResponse>("/api/checkins/today"),
      refreshUser(),
    ])
      .then(([fresh]) => setToday(fresh))
      .catch(() => {});
  }

  if (!user?.plannerEnabled) {
    return <PlannerOff />;
  }

  if (!day) return <PlanSkeleton />;

  return (
    <PageShell width="wide">
      <PageHeader
        title="Daily plan"
        subtitle={`${dayLabel(day.date, day.today)} · ${parseIso(day.date).toLocaleDateString(
          DATE_LOCALE,
          { weekday: "long", day: "numeric", month: "long" },
        )}`}
        actions={
          <>
            {tasksEnabled && (
              <button
                onClick={togglePanel}
                aria-pressed={panelOpen}
                title={panelOpen ? "Hide your tasks" : "Show your tasks beside the plan"}
                className="btn btn-ghost h-9 min-h-0 px-2.5 text-xs"
              >
                {panelOpen ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
                <span className="hidden sm:inline">Tasks</span>
              </button>
            )}
            <button
              onClick={() => setPresetsOpen(true)}
              title="Day presets: start a day from a template, or keep this day or a past one as one"
              className="btn btn-ghost h-9 min-h-0 px-2.5 text-xs"
            >
              <LayoutTemplate size={15} />
              <span className="hidden sm:inline">Presets</span>
            </button>
            {/* Stepping one day at a time is fine for tomorrow and hopeless
                for next month — the date field jumps straight there. */}
            <input
              type="date"
              value={day.date}
              onChange={(e) => e.target.value && goTo(e.target.value)}
              aria-label="Jump to a day"
              className="field hidden w-auto py-2 text-xs tabular-nums sm:block"
            />
            <div className="flex items-center gap-1">
              <button
                onClick={() => goTo(shiftIso(day.date, -1))}
                aria-label="Previous day"
                className="btn-icon border border-line-strong"
              >
                <ChevronLeft size={16} />
              </button>
              {!isToday && (
                <button onClick={() => goTo(day.today)} className="btn btn-ghost h-9 min-h-0 px-3">
                  Today
                </button>
              )}
              <button
                onClick={() => goTo(shiftIso(day.date, 1))}
                aria-label="Next day"
                className="btn-icon border border-line-strong"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </>
        }
      />

      <MorningHint data={user?.sleepEnabled ? sleep : null} date={day.date} />

      {blocks.length > 0 && (
        <div ref={progressRef} className="mb-4 flex items-center gap-3">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-track">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${(doneCount / blocks.length) * 100}%` }}
            />
          </div>
          <span className="text-xs tabular-nums text-ink-soft">
            <span
              className={
                donePercent === 100
                  ? "font-semibold text-emerald-600 dark:text-emerald-400"
                  : "font-semibold text-ink-soft"
              }
            >
              {donePercent}%
            </span>{" "}
            {doneCount}/{blocks.length} done
          </span>
          {!selecting && (
            <button
              onClick={startSelecting}
              className="btn btn-ghost h-8 min-h-0 shrink-0 px-2.5 text-xs"
              title="Pick lines to move them in time, tick them off or delete them together"
            >
              <ListChecks size={14} />
              <span className="hidden sm:inline">Select</span>
            </button>
          )}
        </div>
      )}

      {error && (
        <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </p>
      )}
      {notice && (
        <p className="mb-4 flex items-center justify-between gap-2 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
          <span className="flex items-center gap-1.5">
            <Sparkles size={14} /> {notice}
          </span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss">
            <X size={14} />
          </button>
        </p>
      )}

      {/* On a wide screen the composer stops chasing the bottom of the
          timeline and parks in a column of its own instead. */}
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start lg:gap-6">
        <div className="min-w-0">
        {blocks.length === 0 ? (
          <EmptyDay
            plannedDates={day.plannedDates}
            date={day.date}
            today={day.today}
            busy={busy}
            onCopy={copyFrom}
            presets={presets}
            onApplyPreset={applyPreset}
            onOpenPresets={() => setPresetsOpen(true)}
          />
        ) : (
          <ol className="mb-6">
            {slots.map((slot, index) => {
              const previous = slots[index - 1];
              // The time beside a line is the one that was typed for it: when it
              // is FINISHED. Its length comes from the line above — and the first
              // line of the day has none, its start being unknown.
              const length =
                previous === undefined
                  ? null
                  : position(slot.endMinute) - position(previous.endMinute);
              const current = index === currentIndex;
              const leftOfIt = position(slot.endMinute) - nowPosition;

              return (
                <li key={slot.endMinute}>
                  <div className="flex gap-3">
                    {/* the time this is done by — exactly what was typed */}
                    <div className="w-12 shrink-0 pt-1.5 text-right">
                      <div
                        className={`text-sm font-semibold tabular-nums ${
                          current ? "text-amber-600 dark:text-amber-400" : ""
                        }`}
                      >
                        {formatMinute(slot.endMinute)}
                      </div>
                      {length !== null && length > 0 && (
                        <div className="text-[11px] text-ink-faint">{formatGap(length)}</div>
                      )}
                      {current && leftOfIt > 0 && (
                        <div className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                          {formatGap(leftOfIt)} left
                        </div>
                      )}
                      {slot.items.length > 1 && (
                        <div className="text-[11px] text-ink-faint">
                          ×{slot.items.length}
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      {slot.items.map((block, itemIndex) => (
                        <BlockRow
                          key={block.id}
                          block={block}
                          current={current}
                          last={
                            index === slots.length - 1 &&
                            itemIndex === slot.items.length - 1
                          }
                          // Blocks finishing at the same time are drawn as one
                          // stack: square the touching corners and let their
                          // borders overlap into a single divider.
                          attachedAbove={itemIndex > 0}
                          attachedBelow={itemIndex < slot.items.length - 1}
                          habits={habits}
                          entry={entryFor(block.habitId)}
                          editing={editingId === block.id}
                          selecting={selecting}
                          selected={selectedIds.has(block.id)}
                          onToggleSelect={() => toggleSelected(block.id)}
                          busy={busy}
                          pending={pendingIds.has(block.id)}
                          onToggleDone={() => toggleDone(block)}
                          onEdit={() => setEditingId(block.id)}
                          onCancelEdit={() => setEditingId(null)}
                          onSave={(title, endMinute, habitId, taskId) =>
                            saveBlock(block.id, title, endMinute, habitId, taskId)
                          }
                          onDelete={() => removeBlock(block.id)}
                          onToggleMuted={toggleMuted}
                        />
                      ))}
                    </div>
                  </div>
                </li>
              );
            })}
            {/* Nothing left to be inside of: now sits past the whole plan. */}
            {isToday && currentIndex === -1 && (
              <li className="mt-1">
                <NowLine minute={nowMinute} />
              </li>
            )}
          </ol>
        )}

        {/* Once the progress row (and its Select button) has scrolled away,
            the way into select mode follows along at the foot of the plan. */}
        {!selecting && blocks.length > 0 && !progressVisible && (
          <div className="pointer-events-none sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 mb-2 flex justify-end lg:bottom-3">
            <button
              onClick={startSelecting}
              className="btn btn-ghost pointer-events-auto h-9 min-h-0 border border-line-strong bg-surface px-3 text-xs shadow-lg"
              title="Pick lines to move them in time, tick them off or delete them together"
            >
              <ListChecks size={15} />
              Select
            </button>
          </div>
        )}

        {selecting && (
          <SelectBar
            selectedCount={selectedIds.size}
            totalCount={blocks.length}
            amount={shiftAmount}
            busy={busy}
            onAmount={setShiftAmount}
            onSelectAll={() => setSelectedIds(new Set(blocks.map((b) => b.id)))}
            onClear={() => setSelectedIds(new Set())}
            onShift={shiftSelected}
            onMarkDone={setSelectedDone}
            onDelete={deleteSelected}
            onDone={stopSelecting}
          />
        )}
        </div>

        {/* Select mode acts on what is already there, and its panel
            floats over the foot of the page — the composer would only sit
            under it with its buttons out of reach. */}
        <div className="lg:sticky lg:top-20 lg:space-y-4">
        {!selecting && (
        <Composer
          // A new day gets a fresh composer: its suggested time is a first
          // value. A task pulled from the panel gets one too, filled with it.
          key={`${day.date}-${draft?.nonce ?? 0}`}
          draft={draft}
          habits={habits}
          today={today}
          isToday={isToday}
          busy={busy}
          suggestedMinute={
            blocks.length === 0
              ? Math.min(DAY_MINUTES - 1, Math.ceil(nowMinute / 5) * 5)
              : Math.min(DAY_MINUTES - 1, blocks[blocks.length - 1].endMinute + 10)
          }
          plannedHabitIds={blocks
            .map((b) => b.habitId)
            .filter((id): id is number => id !== null)}
          onAdd={async (title, endMinute, habitId, taskId) => {
            await addBlock(title, endMinute, habitId, taskId);
            setDraft(null);
          }}
          onToggleMuted={toggleMuted}
        />
        )}
        {showPanel && (
          <TasksPanel
            tasks={tasks}
            plannedTaskIds={blocks
              .map((b) => b.taskId)
              .filter((id): id is number => id !== null)}
            canPlan={!selecting}
            onPlan={(task) => {
              // Plan lines take formatting too, so the task comes over as it looks.
              setDraft({ taskId: task.id, title: task.title, nonce: Date.now() });
              // On a phone the composer sits above the panel, out of sight.
              document
                .getElementById("plan-composer")
                ?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            onHide={togglePanel}
          />
        )}
        </div>
      </div>
      <PresetsDialog
        open={presetsOpen}
        onClose={() => setPresetsOpen(false)}
        presets={presets}
        habits={habits}
        dayHasPlan={blocks.length > 0}
        date={day?.date ?? ""}
        plannedDates={day?.plannedDates ?? []}
        labelDay={(iso) => (day ? dayOptionLabel(iso, day.today) : iso)}
        busy={busy}
        onChanged={loadPresets}
        onApply={applyPreset}
        onSaveDay={saveDayAsPreset}
      />
    </PageShell>
  );
}

/** The plan page while its first fetch is in flight. */
function PlanSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-4 sm:px-6" role="status" aria-label="Loading">
      <Skeleton className="h-7 w-40" />
      <Skeleton className="mt-2 h-4 w-56" />
      <div className="mt-5 space-y-2">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex gap-3">
            <Skeleton className="h-10 w-12 shrink-0" />
            <Skeleton className="h-10 flex-1" />
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- pieces ---------- */

/** Reached with the setting off — explain, then point at the switch. */
function PlannerOff() {
  return (
    <div className="mx-auto w-full max-w-md flex-1 p-4">
      <div className="card mt-8 p-6 text-center">
        <ClipboardList size={32} className="mx-auto text-amber-600" />
        <h1 className="mt-3 font-semibold">The daily plan is off</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Turn it on to lay your day out hour by hour and pull habits straight into
          the timeline.
        </p>
        <Link href="/settings" className="btn btn-primary mt-4">
          Open settings
        </Link>
      </div>
    </div>
  );
}

/** A day with nothing on it yet — and the fastest way out of that. */
function EmptyDay({
  plannedDates,
  date,
  today,
  busy,
  onCopy,
  presets,
  onApplyPreset,
  onOpenPresets,
}: {
  /** Every day that has a plan, most recent first. */
  plannedDates: string[];
  /** The empty day being looked at — never a source for itself. */
  date: string;
  today: string;
  busy: boolean;
  onCopy: (from: string) => void;
  presets: PlanPreset[];
  onApplyPreset: (preset: PlanPreset) => void;
  onOpenPresets: () => void;
}) {
  // Yesterday is the usual answer, so it is the one already chosen: the most
  // recent day BEFORE this one, falling back to the nearest later day for
  // someone filling in a gap behind a week they have already written.
  const nearest =
    plannedDates.find((d) => d < date) ?? plannedDates[plannedDates.length - 1];
  const [source, setSource] = useState(nearest ?? "");

  // The list reloads when the day does; a source that is no longer on it
  // (the day it named just got emptied) must not leave the picker stuck.
  const chosen = plannedDates.includes(source) ? source : (nearest ?? "");

  // Presets keep the order they were made in; the first is the one to hand.
  const [presetId, setPresetId] = useState<number | null>(null);
  const preset = presets.find((p) => p.id === presetId) ?? presets[0] ?? null;

  return (
    <div className="mb-6 rounded-2xl border border-dashed border-line-strong p-6 text-center">
      <CalendarDays size={28} className="mx-auto text-ink-faint" />
      <p className="mt-2 font-medium">Nothing planned yet</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-ink-soft">
        Add the first line below — what you are doing and the time it is done. Each
        line runs from the end of the one above it.
      </p>
      <p className="mt-3 font-mono text-xs leading-relaxed text-ink-faint">
        (12:00) Planning
        <br />
        (12:10) prayer
        <br />
        (12:20) Write dailies
      </p>
      {/* A preset is what the day was meant to look like, so it comes first;
          copying a day that merely happened is the fallback. */}
      {preset ? (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            onClick={() => onApplyPreset(preset)}
            disabled={busy}
            className="btn btn-primary"
            title={presetSummary(preset)}
          >
            <LayoutTemplate size={14} />
            Start from a preset
          </button>
          <select
            value={preset.id}
            onChange={(e) => setPresetId(Number(e.target.value))}
            disabled={busy}
            aria-label="Which preset to start from"
            className="field w-auto py-2 text-xs"
          >
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {presetSummary(p)}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <button onClick={onOpenPresets} className="btn btn-ghost mt-4 text-xs">
          <LayoutTemplate size={14} />
          Make a preset for the kinds of day you live
        </button>
      )}
      {chosen && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            onClick={() => onCopy(chosen)}
            disabled={busy}
            className="btn btn-ghost"
          >
            <Copy size={14} />
            Copy this day
          </button>
          {/* Any day that has a plan can be the source, not just the last one:
              a Monday routine is worth more next Monday than yesterday is. */}
          <select
            value={chosen}
            onChange={(e) => setSource(e.target.value)}
            disabled={busy}
            aria-label="Which day to copy from"
            className="field w-auto py-2 text-xs"
          >
            {plannedDates.map((d) => (
              <option key={d} value={d}>
                {dayOptionLabel(d, today)}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}

/** The amber hairline that says "you are here". */
function NowLine({ minute }: { minute: number }) {
  return (
    <div className="flex items-center gap-3 py-1">
      <span className="w-12 shrink-0 text-right text-[11px] font-semibold tabular-nums text-amber-600 dark:text-amber-400">
        {formatMinute(minute)}
      </span>
      <span className="relative flex w-4 shrink-0 justify-center">
        <span className="h-2 w-2 rounded-full bg-amber-500 ring-4 ring-amber-500/20" />
      </span>
      <span className="h-px flex-1 bg-gradient-to-r from-amber-400 to-transparent" />
    </div>
  );
}

/** "5 prayers" — the habit a block was picked from. */
function HabitChip({ name, quit }: { name: string; quit: boolean }) {
  return (
    <span
      className="flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800 dark:bg-amber-400/15 dark:text-amber-300"
      title={`From your habit "${plainText(name)}"`}
    >
      {quit ? <Ban size={10} /> : <Sparkles size={10} />}
      <RichText source={name} />
    </span>
  );
}

function BlockRow({
  block,
  current,
  last,
  attachedAbove,
  attachedBelow,
  habits,
  entry,
  editing,
  selecting,
  selected,
  busy,
  pending,
  onToggleDone,
  onToggleSelect,
  onEdit,
  onCancelEdit,
  onSave,
  onDelete,
  onToggleMuted,
}: {
  block: PlanBlock;
  current: boolean;
  last: boolean;
  attachedAbove: boolean;
  attachedBelow: boolean;
  habits: Habit[];
  entry: TodayEntry | null;
  editing: boolean;
  /** Select mode: the whole row becomes one big pick-me button. */
  selecting: boolean;
  selected: boolean;
  busy: boolean;
  /** This line alone has a write in flight — the rest of the page does not. */
  pending: boolean;
  onToggleDone: () => void;
  onToggleSelect: () => void;
  onEdit: () => void;
  onCancelEdit: () => void;
  onSave: (
    title: string,
    endMinute: number,
    habitId: number | null,
    taskId: number | null,
  ) => void;
  onDelete: () => void;
  onToggleMuted: (habit: Habit) => void;
}) {
  const habit = habits.find((h) => h.id === block.habitId) ?? null;
  const checkedIn =
    entry?.todayStatus === "DONE" || entry?.todayStatus === "DONE_TODAY";

  if (editing) {
    return (
      <div className="flex gap-3 pb-3">
        <span className="w-4 shrink-0" />
        <BlockFields
          habits={habits}
          initial={block}
          busy={busy}
          submitLabel="Save"
          onSubmit={onSave}
          onCancel={onCancelEdit}
          onToggleMuted={onToggleMuted}
        />
      </div>
    );
  }

  return (
    <div className="flex gap-3">
      {/* rail: the dot doubles as the done switch — or, in select mode, as the
          tick box the whole card toggles */}
      <div className="flex w-4 shrink-0 flex-col items-center pt-1.5">
        {selecting ? (
          <span
            aria-hidden
            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border-2 transition-colors ${
              selected
                ? "border-amber-500 bg-amber-500 text-white"
                : "border-line-strong"
            }`}
          >
            {selected && <Check size={10} strokeWidth={3.5} />}
          </span>
        ) : (
          <button
            onClick={onToggleDone}
            disabled={busy || pending}
            aria-label={
              block.done ? `Undo ${plainText(block.title)}` : `Mark ${plainText(block.title)} done`
            }
            className={`relative flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 transition-all active:scale-90 ${
              block.done
                ? "border-emerald-500 bg-emerald-500 text-white"
                : current
                  ? "border-amber-500 ring-4 ring-amber-500/15"
                  : "border-line-strong hover:border-ink-faint"
            }`}
          >
            {/* A 16px dot is the right SIZE and the wrong TARGET — a thumb
                misses it. This invisible pad grows the tap area to 40px
                without moving the dot. The inset is measured from the padding
                box, inside the 2px border, so 3.5 (14px) is what reaches 40 —
                exactly the rail's 12px gap, so the card keeps every click of
                its own, and the 58px row pitch keeps 18px between targets. */}
            <span aria-hidden className="absolute -inset-3.5" />
            {block.done && <Check size={10} strokeWidth={3.5} />}
          </button>
        )}
        {!last && <span className="mt-1 w-px flex-1 bg-line" />}
      </div>

      {/* the block itself */}
      <div
        className={`group relative min-w-0 flex-1 border px-3 py-2 text-left transition-colors ${
          attachedBelow ? "rounded-b-none" : "mb-2 rounded-b-xl"
        } ${
          // -mt-px folds the two borders into one hairline divider
          attachedAbove ? "-mt-px rounded-t-none" : "rounded-t-xl"
        } ${
          selecting && selected
            ? "border-amber-400 bg-amber-50 dark:border-amber-500/60 dark:bg-amber-400/15"
            : current
              ? "border-amber-300 bg-amber-50/60 dark:border-amber-500/40 dark:bg-amber-400/10"
              : "border-line bg-surface"
        } ${selecting ? "cursor-pointer hover:border-amber-300" : ""} ${
          block.done ? "opacity-60" : ""
        }`}
      >
        {/* In select mode the whole card picks the line: a button laid over
            it, with the edit and delete buttons stacked above so they stay
            usable — retiming a line and rewording it are often one job. */}
        {selecting && (
          <button
            type="button"
            onClick={onToggleSelect}
            aria-pressed={selected}
            aria-label={`${selected ? "Unpick" : "Pick"} ${plainText(block.title)}`}
            disabled={busy}
            className="absolute inset-0 rounded-[inherit]"
          />
        )}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p
              className={`text-sm font-medium ${
                block.done ? "text-ink-faint line-through" : ""
              }`}
            >
              <RichText source={block.title} />
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {block.habitName && (
                <HabitChip
                  name={block.habitName}
                  quit={habit?.habitType === "QUIT"}
                />
              )}
              {checkedIn && (
                <span className="flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300">
                  <Check size={10} /> checked in
                </span>
              )}
            </div>
          </div>
          <div className="relative z-10 flex shrink-0 gap-0.5">
            <button
              onClick={onEdit}
              aria-label={`Edit ${plainText(block.title)}`}
              className="btn-icon h-8 w-8"
            >
              <Pencil size={14} />
            </button>
            <button
              onClick={onDelete}
              disabled={busy}
              aria-label={`Delete ${plainText(block.title)}`}
              className="btn-icon h-8 w-8 hover:bg-red-50 hover:text-red-500 disabled:opacity-50 dark:hover:bg-red-950/40"
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}

/**
 * Select mode's control panel: everything that acts on the picked lines at
 * once. It rides the bottom of the screen so picking a line at the foot of a
 * long plan never means scrolling back up to act on it.
 */
function SelectBar({
  selectedCount,
  totalCount,
  amount,
  busy,
  onAmount,
  onSelectAll,
  onClear,
  onShift,
  onMarkDone,
  onDelete,
  onDone,
}: {
  selectedCount: number;
  totalCount: number;
  amount: number;
  busy: boolean;
  onAmount: (minutes: number) => void;
  onSelectAll: () => void;
  onClear: () => void;
  onShift: (delta: number) => void;
  onMarkDone: (done: boolean) => void;
  onDelete: () => void;
  onDone: () => void;
}) {
  const valid = amount >= MIN_SHIFT && amount <= MAX_SHIFT;
  const picked = selectedCount > 0 && !busy;
  const ready = valid && picked;

  return (
    // On phones the tab bar owns the bottom of the screen, so the panel
    // parks just above it.
    <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 mb-2 lg:bottom-3">
      <div className="card border-amber-300 p-3 shadow-lg dark:border-amber-500/40">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">
            {selectedCount === 0
              ? "Pick the lines to change"
              : `${selectedCount} of ${totalCount} picked`}
          </span>
          <button
            onClick={selectedCount === totalCount ? onClear : onSelectAll}
            className="btn btn-ghost h-7 min-h-0 px-2 text-xs"
          >
            {selectedCount === totalCount ? "Clear" : "Select all"}
          </button>
          <span className="flex-1" />
          <button onClick={onDone} className="btn-icon h-7 w-7" aria-label="Leave select mode">
            <X size={15} />
          </button>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="field-label mr-0.5">Move by</span>
          {SHIFT_PRESETS.map((preset) => (
            <button
              key={preset}
              onClick={() => onAmount(preset)}
              className={`rounded-full px-2.5 py-1 text-xs font-medium tabular-nums transition-colors ${
                amount === preset
                  ? "bg-amber-500 text-white"
                  : "bg-surface-sunken text-ink-soft hover:text-ink"
              }`}
            >
              {formatGap(preset)}
            </button>
          ))}
          {/* Anything the presets don't cover — "we're running 47 late". */}
          <input
            type="number"
            min={MIN_SHIFT}
            max={MAX_SHIFT}
            step={5}
            value={amount}
            onChange={(e) => onAmount(Number(e.target.value))}
            aria-label="Minutes to move by"
            className="field w-20 py-1 text-xs tabular-nums"
          />
          <span className="text-xs text-ink-faint">min</span>
        </div>

        <div className="mt-2.5 flex gap-2">
          <button
            onClick={() => onShift(-amount)}
            disabled={!ready}
            className="btn btn-ghost flex-1 border border-line-strong"
          >
            <ArrowUp size={15} />
            Earlier
          </button>
          <button
            onClick={() => onShift(amount)}
            disabled={!ready}
            className="btn btn-primary flex-1"
          >
            <ArrowDown size={15} />
            Later
          </button>
        </div>

        <div className="mt-2 flex flex-wrap gap-2 border-t border-line pt-2">
          <button
            onClick={() => onMarkDone(true)}
            disabled={!picked}
            className="btn btn-ghost h-8 min-h-0 flex-1 px-2.5 text-xs"
          >
            <Check size={14} />
            Mark done
          </button>
          <button
            onClick={() => onMarkDone(false)}
            disabled={!picked}
            className="btn btn-ghost h-8 min-h-0 flex-1 px-2.5 text-xs"
          >
            <Undo2 size={14} />
            Not done
          </button>
          <button
            onClick={onDelete}
            disabled={!picked}
            className="btn btn-ghost h-8 min-h-0 flex-1 px-2.5 text-xs text-red-600 hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            <Trash2 size={14} />
            Delete picked
          </button>
        </div>
      </div>
    </div>
  );
}

/** The time + title + habit trio, shared by the composer and inline editing. */
function BlockFields({
  habits,
  initial,
  busy,
  submitLabel,
  suggestedMinute,
  plannedHabitIds,
  today,
  isToday,
  draft,
  onSubmit,
  onCancel,
  onToggleMuted,
}: {
  habits: Habit[];
  initial?: PlanBlock;
  /** A task pulled in from the side panel: the line starts out as that task. */
  draft?: TaskDraft | null;
  busy: boolean;
  submitLabel: string;
  suggestedMinute?: number;
  plannedHabitIds?: number[];
  today?: TodayResponse | null;
  isToday?: boolean;
  onSubmit: (
    title: string,
    endMinute: number,
    habitId: number | null,
    taskId: number | null,
  ) => void;
  onCancel?: () => void;
  onToggleMuted: (habit: Habit) => void;
}) {
  const [time, setTime] = useState(
    formatMinute(initial?.endMinute ?? suggestedMinute ?? 8 * 60),
  );
  const [title, setTitle] = useState(initial?.title ?? draft?.title ?? "");
  const [habitId, setHabitId] = useState<number | null>(initial?.habitId ?? null);
  // Editing keeps whatever task the line already stood for.
  const [taskId, setTaskId] = useState<number | null>(
    initial?.taskId ?? draft?.taskId ?? null,
  );

  // Locked habits are not doable yet and archived ones are put away, so
  // neither belongs in a day's plan.
  const pickable = habits.filter((h) => h.status !== "LOCKED" && !h.archivedAt);
  const minute = parseMinute(time);
  // The same title rules as a task's: one is often taken from the list.
  const valid = titleIsValid(title) && minute !== null;

  /** Picking a habit fills the line for you; picking it again unlinks it. */
  function pickHabit(habit: Habit) {
    if (habitId === habit.id) {
      setHabitId(null);
      return;
    }
    setHabitId(habit.id);
    if (!title.trim() || habits.some((h) => h.name === title.trim())) {
      setTitle(habit.name);
    }
  }

  function submit() {
    if (!valid || minute === null) return;
    onSubmit(title.trim(), minute, habitId, taskId);
    if (!initial) {
      setTitle("");
      setHabitId(null);
      setTaskId(null);
      setTime(formatMinute(Math.min(DAY_MINUTES - 1, minute + 10)));
    }
  }

  const pendingIds = new Set(
    isToday
      ? (today?.entries ?? [])
          .filter((e) => e.todayStatus === "PENDING")
          .map((e) => e.habitId)
      : [],
  );

  return (
    <div className="card min-w-0 flex-1 p-3">
      <div className="flex gap-2">
        <div className="shrink-0">
          <span className="field-label mb-0.5">Done at</span>
          <input
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            aria-label="The time this is finished"
            className="field w-28 tabular-nums"
          />
        </div>
        <div className="min-w-0 flex-1">
          <span className="field-label mb-0.5">What</span>
          <RichField
            value={title}
            maxLength={MAX_TASK_TITLE}
            storedMax={MAX_TASK_TITLE_STORED}
            onChange={setTitle}
            onEnter={submit}
            onEscape={onCancel}
            placeholder="Finished doing what?"
            ariaLabel="What is finished by then"
          />
        </div>
      </div>

      {!initial && taskId !== null && (
        <div className="mt-2 flex items-center gap-1.5 text-xs text-ink-soft">
          <CircleCheckBig size={13} className="shrink-0 text-emerald-600" />
          <span className="min-w-0 flex-1 truncate">
            From your tasks — ticking the line ticks the task
          </span>
          <button
            onClick={() => setTaskId(null)}
            aria-label="Unlink the task"
            className="btn-icon h-6 w-6 min-h-0"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {pickable.length > 0 && (
        <div className="mt-2.5 space-y-1">
          <span className="field-label">Or pick a habit</span>
          <HabitPicker
            habits={pickable}
            selectedIds={habitId === null ? [] : [habitId]}
            onToggle={pickHabit}
            ariaLabel="Habits you can plan"
            placeholder="Search a habit to plan…"
            // Always the list, however few habits there are: the set-aside
            // eye lives on its rows, and a set-aside habit needs a bottom to
            // sink to.
            searchThreshold={0}
            dimmed={(habit) => plannedHabitIds?.includes(habit.id) ?? false}
            muted={(habit) => habit.plannerMuted}
            onToggleMuted={onToggleMuted}
            meta={(habit) =>
              pendingIds.has(habit.id) && habitId !== habit.id ? (
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500"
                  title="Still unanswered today"
                />
              ) : null
            }
          />
        </div>
      )}

      <div className="mt-3 flex gap-2">
        <button
          onClick={submit}
          disabled={busy || !valid}
          className="btn btn-primary flex-1"
        >
          {initial ? null : <Plus size={15} />}
          {submitLabel}
        </button>
        {onCancel && (
          <button
            onClick={onCancel}
            className="btn btn-ghost"
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * The tasks list, beside the plan: jot a task down without leaving the page,
 * tick one off, or pull one into the composer to give it a time.
 */
function TasksPanel({
  tasks,
  plannedTaskIds,
  canPlan,
  onPlan,
  onHide,
}: {
  tasks: ReturnType<typeof useTasks>;
  /** Tasks already on this day's plan — drawn back, still pickable. */
  plannedTaskIds: number[];
  /** Select mode hides the composer, so there is nowhere to send a task. */
  canPlan: boolean;
  onPlan: (task: Task) => void;
  onHide: () => void;
}) {
  const { list, error, add, toggleDone } = tasks;

  return (
    <section className="card mt-4 p-3 lg:mt-0" aria-label="Your tasks">
      <div className="mb-2 flex items-center gap-2">
        <CircleCheckBig size={15} className="text-emerald-600" />
        <Link href="/tasks" className="text-sm font-semibold hover:underline">
          Tasks
        </Link>
        {list && list.open.length > 0 && (
          <span className="rounded-full bg-surface-sunken px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-ink-soft">
            {list.open.length}
          </span>
        )}
        <button
          onClick={onHide}
          aria-label="Hide the tasks panel"
          className="btn-icon ml-auto h-7 w-7 min-h-0"
        >
          <X size={14} />
        </button>
      </div>

      <TaskQuickAdd onAdd={add} compact />

      {error && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p>}

      {list === null ? (
        <Skeleton className="mt-3 h-16 w-full" />
      ) : list.open.length === 0 ? (
        <p className="mt-3 text-center text-xs text-ink-faint">Nothing waiting on you.</p>
      ) : (
        <ul className="mt-1 max-h-80 divide-y divide-line overflow-y-auto">
          {list.open.map((task) => {
            const planned = plannedTaskIds.includes(task.id);
            return (
              <li key={task.id}>
                <TaskRow
                  task={task}
                  today={list.today}
                  dimmed={planned}
                  group={list.groups.find((g) => g.id === task.groupId) ?? null}
                  onToggle={() => toggleDone(task)}
                >
                  {canPlan && (
                    <button
                      onClick={() => onPlan(task)}
                      title={planned ? "Already on this day — plan it again" : "Give it a time on the plan"}
                      aria-label={`Plan ${plainText(task.title)}`}
                      className="btn btn-ghost h-7 min-h-0 shrink-0 px-2 text-xs"
                    >
                      <Plus size={13} />
                      Plan
                    </button>
                  )}
                </TaskRow>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** The always-present "add a line" card at the foot of the timeline. */
function Composer({
  habits,
  today,
  isToday,
  busy,
  suggestedMinute,
  plannedHabitIds,
  draft,
  onAdd,
  onToggleMuted,
}: {
  habits: Habit[];
  today: TodayResponse | null;
  isToday: boolean;
  busy: boolean;
  suggestedMinute: number;
  plannedHabitIds: number[];
  draft: TaskDraft | null;
  onAdd: (
    title: string,
    endMinute: number,
    habitId: number | null,
    taskId: number | null,
  ) => void;
  onToggleMuted: (habit: Habit) => void;
}) {
  return (
    <div id="plan-composer" className="mt-2 flex scroll-mt-24 gap-3 lg:mt-0 lg:block">
      {/* the timeline rail, which only exists in the single-column layout */}
      <span className="w-12 shrink-0 lg:hidden" />
      <div className="flex w-4 shrink-0 justify-center pt-4 lg:hidden">
        <Plus size={14} className="text-ink-faint" />
      </div>
      <BlockFields
        habits={habits}
        busy={busy}
        submitLabel="Add block"
        suggestedMinute={suggestedMinute}
        plannedHabitIds={plannedHabitIds}
        today={today}
        isToday={isToday}
        draft={draft}
        onSubmit={onAdd}
        onToggleMuted={onToggleMuted}
      />
    </div>
  );
}

export default function Page() {
  return (
    <RequireAuth>
      <PlanPage />
    </RequireAuth>
  );
}
