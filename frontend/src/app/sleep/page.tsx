"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarRange, MoonStar, Plus } from "lucide-react";
import { api } from "@/lib/api";
import { RequireAuth, useAuth } from "@/lib/auth";
import type { SleepData, SleepEntry } from "@/lib/types";
import { clock, hours, shiftDate } from "@/lib/sleep";

/** Mornings GET /api/sleep already brings back; older ones are fetched as needed. */
const HISTORY_DAYS = 62;
import { PageHeader, PageShell } from "@/components/ui/Page";
import { SkeletonPage } from "@/components/ui/Skeleton";
import { Modal } from "@/components/Modal";
import { SleepChart } from "@/components/sleep/SleepChart";
import { NightForm, type NightInput } from "@/components/sleep/NightForm";
import { SleepInsights } from "@/components/sleep/SleepInsights";
import { SleepScience } from "@/components/sleep/SleepScience";
import { WakePlan, type GoalInput } from "@/components/sleep/WakePlan";
import { WeekEditor, type BatchNight } from "@/components/sleep/WeekEditor";

function SleepPage() {
  const { user } = useAuth();
  const enabled = user?.sleepEnabled ?? false;
  const [data, setData] = useState<SleepData | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The morning whose night is open in the form, or null.
  const [picked, setPicked] = useState<string | null>(null);
  // "add" logs one more sleep for that morning; "edit" rewrites its night.
  const [pickMode, setPickMode] = useState<"add" | "edit">("add");
  const [weekOpen, setWeekOpen] = useState(false);
  // Nights fetched from further back than the page's own two months, by date.
  const [older, setOlder] = useState<Map<string, SleepEntry>>(() => new Map());
  // The stretch the chart shows, so it can be fetched again after a save.
  const [shown, setShown] = useState<{ from: string; to: string } | null>(null);

  /** The nights between two mornings, straight from the server; kept for the chart. */
  const fetchRange = useCallback(
    (from: string, to: string) =>
      api<SleepEntry[]>(`/api/sleep/entries?from=${from}&to=${to}`).then((found) => {
        setOlder((current) => {
          const next = new Map(current);
          for (let d = from; d <= to; d = shiftDate(d, 1)) next.delete(d);
          for (const e of found) next.set(e.wakeDate, e);
          return next;
        });
        return found;
      }),
    [],
  );

  /** The chart moved: fetch its stretch if it reaches past the recent nights. */
  const onRange = useCallback(
    (from: string, to: string) => {
      setShown({ from, to });
      if (data && from < shiftDate(data.today, 1 - HISTORY_DAYS)) {
        fetchRange(from, to).catch(() => {
          /* the chart just shows those days empty */
        });
      }
    },
    [data, fetchRange],
  );

  // setState only inside the promise callbacks (react-hooks/set-state-in-effect).
  const load = useCallback(
    () =>
      api<SleepData>("/api/sleep")
        .then((fresh) => {
          setData(fresh);
          setError(null);
        })
        .catch((err: unknown) =>
          setError(err instanceof Error ? err.message : "Could not load your sleep log"),
        ),
    [],
  );

  useEffect(() => {
    if (enabled) void load();
  }, [enabled, load]);

  if (!enabled) return <SleepOff />;
  if (!data) {
    return error ? (
      <PageShell width="form">
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </p>
      </PageShell>
    ) : (
      <SkeletonPage cards={3} />
    );
  }

  // Every night known: the recent ones as the server last sent them, and
  // before those, the older ones fetched on the way.
  const recentFrom = shiftDate(data.today, 1 - HISTORY_DAYS);
  const byDate = new Map([...older].filter(([date]) => date < recentFrom));
  for (const e of data.entries) byDate.set(e.wakeDate, e);
  const known = [...byDate.values()].sort((a, b) => a.wakeDate.localeCompare(b.wakeDate));
  const lastNight = byDate.get(data.today) ?? null;
  const pickedEntry = picked ? (byDate.get(picked) ?? null) : null;
  // A new night starts from the latest one before it.
  const previous: SleepEntry | null =
    picked === null
      ? null
      : ([...known].reverse().find((e) => e.wakeDate < picked) ?? null);

  /** The night of a morning: from what is known, or asked for. */
  function lookup(date: string): Promise<SleepEntry | null> {
    if (byDate.has(date)) return Promise.resolve(byDate.get(date)!);
    if (date >= recentFrom) return Promise.resolve(null);
    return fetchRange(date, date).then((found) => found[0] ?? null);
  }

  /** After a write: the recent nights and the coach, plus the older stretch on screen. */
  async function refresh() {
    await load();
    if (shown && shown.from < recentFrom) {
      await fetchRange(shown.from, shown.to).catch(() => undefined);
    }
  }

  async function saveBatch(nights: BatchNight[]) {
    setData(await api<SleepData>("/api/sleep/entries", { method: "PUT", body: { nights } }));
    setError(null);
    // Older nights may be among them: drop them from the cache, the chart refetches.
    setOlder((current) => {
      const next = new Map(current);
      for (const n of nights) next.delete(n.wakeDate);
      return next;
    });
    if (shown && shown.from < recentFrom) {
      await fetchRange(shown.from, shown.to).catch(() => undefined);
    }
  }

  async function saveNight(date: string, input: NightInput) {
    try {
      await api(`/api/sleep/entries/${date}`, { method: "PUT", body: input });
      setPicked(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save that night");
    }
  }

  /** Opens the form to log a sleep: beside what that morning holds, never over it. */
  function logSleep(date: string) {
    setPickMode("add");
    setPicked(date);
  }

  /** A row of the chart: a logged night opens to edit, an empty one to log. */
  function pickNight(date: string) {
    setPickMode(byDate.has(date) ? "edit" : "add");
    setPicked(date);
  }

  async function addSleep(date: string, input: Omit<NightInput, "extra">) {
    try {
      await api(`/api/sleep/entries/${date}/sleeps`, { method: "POST", body: input });
      setPicked(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add that sleep");
    }
  }

  async function deleteNight(date: string) {
    try {
      await api(`/api/sleep/entries/${date}`, { method: "DELETE" });
      setPicked(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete that night");
    }
  }

  async function saveGoal(goal: GoalInput) {
    try {
      setData(await api<SleepData>("/api/sleep/goal", { method: "PUT", body: goal }));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the goal");
      throw err;
    }
  }

  return (
    <PageShell>
      <PageHeader
        title="Sleep"
        subtitle="Log each night, see your body clock, and know what an earlier alarm will cost."
        actions={
          <>
            <button
              className="btn btn-ghost"
              onClick={() => setWeekOpen(true)}
              title="Fill in or fix past nights, a week at a time"
            >
              <CalendarRange size={16} /> Past nights
            </button>
            <button className="btn btn-primary" onClick={() => logSleep(data.today)}>
              <Plus size={16} /> {lastNight ? "Log a night" : "Log last night"}
            </button>
          </>
        }
      />

      {error && (
        <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </p>
      )}

      {lastNight ? (
        <p className="mb-4 text-sm text-ink-soft">
          Last night: {clock(lastNight.bedMinute)} → {clock(lastNight.wakeMinute)}
          {lastNight.extra.map((x) => ` + ${clock(x.bedMinute)} → ${clock(x.wakeMinute)}`).join("")},{" "}
          <b className="text-ink">{hours(lastNight.durationMinutes)}</b>.
        </p>
      ) : (
        <button
          onClick={() => logSleep(data.today)}
          className="card mb-4 flex w-full items-center gap-3 p-4 text-left transition-colors hover:bg-surface-sunken"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-ink">
            <MoonStar size={18} />
          </span>
          <span>
            <span className="block text-sm font-semibold">How did you sleep last night?</span>
            <span className="block text-xs text-ink-soft">
              Ten seconds each morning is all the plan needs. Catching up? Tap a row of the
              chart, or fill in a whole week with Past nights.
            </span>
          </span>
        </button>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div className="space-y-4">
          <SleepChart
            entries={known}
            today={data.today}
            need={data.needMinutes}
            targetWake={data.targetWake}
            bodyWake={data.analysis.bodyWake}
            onPick={pickNight}
            onRange={onRange}
          />
        </div>
        <div className="space-y-4">
          <WakePlan
            analysis={data.analysis}
            today={data.today}
            need={data.needMinutes}
            targetWake={data.targetWake}
            targetFrom={data.targetFrom}
            onSaveGoal={saveGoal}
          />
        </div>
      </div>

      <div className="mt-4 space-y-4">
        <SleepInsights analysis={data.analysis} need={data.needMinutes} />
        <SleepScience />
      </div>

      <Modal open={picked !== null} onClose={() => setPicked(null)}>
        {picked !== null && (
          <NightForm
            key={`${picked}-${pickMode}`}
            mode={pickMode}
            date={picked}
            today={data.today}
            entry={pickedEntry}
            previous={previous}
            lookup={lookup}
            onSave={saveNight}
            onAdd={addSleep}
            onDelete={deleteNight}
            onCancel={() => setPicked(null)}
          />
        )}
      </Modal>

      <Modal open={weekOpen} onClose={() => setWeekOpen(false)} size="lg">
        {weekOpen && (
          <WeekEditor
            today={data.today}
            fetchRange={fetchRange}
            onSave={saveBatch}
            onClose={() => setWeekOpen(false)}
          />
        )}
      </Modal>
    </PageShell>
  );
}

function SleepOff() {
  return (
    <div className="mx-auto w-full max-w-md flex-1 p-4">
      <div className="card mt-8 p-6 text-center">
        <MoonStar size={32} className="mx-auto text-amber-600" />
        <h1 className="mt-3 font-semibold">The sleep log is off</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Turn it on to log your nights, see where your body clock really is, and get a
          morning-by-morning plan before you move your alarm.
        </p>
        <Link href="/settings" className="btn btn-primary mt-4">
          Open settings
        </Link>
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <RequireAuth>
      <SleepPage />
    </RequireAuth>
  );
}
