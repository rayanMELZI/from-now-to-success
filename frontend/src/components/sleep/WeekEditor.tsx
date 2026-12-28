"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, CopyCheck, Eraser } from "lucide-react";
import type { SleepEntry } from "@/lib/types";
import {
  QUALITY_LABELS,
  clock,
  dayLabel,
  duration,
  hours,
  parseClock,
  rangeLabel,
  shiftDate,
} from "@/lib/sleep";

/** One morning of the grid, as typed: empty times mean no night logged. */
interface Row {
  date: string;
  bed: string;
  wake: string;
  quality: number | null;
  alarm: boolean;
  note: string | null;
  /** Minutes of the night's other sleeps, kept as they are: the night form edits them. */
  extraMinutes: number;
  extraCount: number;
}

export interface BatchNight {
  wakeDate: string;
  bedMinute: number | null;
  wakeMinute: number | null;
  quality: number | null;
  alarm: boolean;
  note: string | null;
}

const WEEK = 7;

function toRow(date: string, entry: SleepEntry | undefined): Row {
  return {
    date,
    bed: entry ? clock(entry.bedMinute) : "",
    wake: entry ? clock(entry.wakeMinute) : "",
    quality: entry?.quality ?? null,
    alarm: entry?.alarm ?? false,
    note: entry?.note ?? null,
    extraMinutes: (entry?.extra ?? []).reduce((sum, x) => sum + duration(x.bedMinute, x.wakeMinute), 0),
    extraCount: entry?.extra.length ?? 0,
  };
}

const same = (a: Row, b: Row) =>
  a.bed === b.bed && a.wake === b.wake && a.quality === b.quality && a.alarm === b.alarm;

/**
 * Catching up on past nights a week at a time: seven mornings in a grid,
 * what is already logged filled in, the rest blank. Type over anything, copy
 * the night above, or empty both times to clear one; only what changed is
 * sent, all in one go. The arrows walk back week by week, as far as you like.
 * The grid holds the main sleep of each night; naps and second halves logged
 * in the night form are kept as they are and counted in the length.
 */
export function WeekEditor({
  today,
  fetchRange,
  onSave,
  onClose,
}: {
  today: string;
  fetchRange: (from: string, to: string) => Promise<SleepEntry[]>;
  onSave: (nights: BatchNight[]) => Promise<void>;
  onClose: () => void;
}) {
  // The last morning of the week on screen; starts with the week up to today.
  const [end, setEnd] = useState(today);
  const start = shiftDate(end, 1 - WEEK);
  const [saved, setSaved] = useState<Row[] | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // setState only inside the promise callbacks (react-hooks/set-state-in-effect).
  useEffect(() => {
    let live = true;
    fetchRange(start, end)
      .then((entries) => {
        if (!live) return;
        const byDate = new Map(entries.map((e) => [e.wakeDate, e]));
        const fresh = Array.from({ length: WEEK }, (_, i) => {
          const date = shiftDate(start, i);
          return toRow(date, byDate.get(date));
        });
        setSaved(fresh);
        setRows(fresh);
      })
      .catch((err: unknown) => {
        if (live) setError(err instanceof Error ? err.message : "Could not load that week");
      });
    return () => {
      live = false;
    };
  }, [start, end, fetchRange]);

  const loading = rows === null || saved === null || saved[0]?.date !== start;
  const changed =
    !loading ? rows.filter((row, i) => !same(row, saved[i])) : [];

  /** What is wrong with a row as typed, or null when it can be saved. */
  function problem(row: Row): string | null {
    if (row.bed === "" && row.wake === "") return null;
    const bed = parseClock(row.bed);
    const wake = parseClock(row.wake);
    if (bed === null || wake === null) return "Both times, or neither";
    if (duration(bed, wake) === 0) return "Same time twice";
    return null;
  }
  const blocked = changed.some((row) => problem(row) !== null);

  function update(index: number, patch: Partial<Row>) {
    setNotice(null);
    setRows((current) => current && current.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  /** Copies the times of the nearest filled-in night above, the usual case. */
  function copyAbove(index: number) {
    if (!rows) return;
    for (let i = index - 1; i >= 0; i--) {
      if (rows[i].bed && rows[i].wake) {
        update(index, { bed: rows[i].bed, wake: rows[i].wake });
        return;
      }
    }
  }

  async function save(): Promise<boolean> {
    if (changed.length === 0) return true;
    setBusy(true);
    setError(null);
    try {
      await onSave(
        changed.map((row) => ({
          wakeDate: row.date,
          bedMinute: row.bed ? parseClock(row.bed) : null,
          wakeMinute: row.wake ? parseClock(row.wake) : null,
          quality: row.quality,
          alarm: row.alarm,
          note: row.note,
        })),
      );
      setSaved(rows);
      setNotice(`Saved ${changed.length} night${changed.length > 1 ? "s" : ""}.`);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save those nights");
      return false;
    } finally {
      setBusy(false);
    }
  }

  /** Moves to another week, saving this one first so nothing typed is lost. */
  async function go(days: number) {
    if (!(await save())) return;
    const next = shiftDate(end, days);
    setEnd(next > today ? today : next);
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Fill in past nights</h2>
        <p className="text-sm text-ink-soft">
          A week at a time, filed under the morning each night ended on. Leave a night
          blank if you don&apos;t remember it — a guess within half an hour is still worth
          logging.
        </p>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => void go(-WEEK)}
          disabled={busy || blocked}
        >
          <ChevronLeft size={15} /> Older
        </button>
        <span className="flex-1 text-center text-sm font-medium tabular-nums">
          {rangeLabel(start, end)}
        </span>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => void go(WEEK)}
          disabled={busy || blocked || end >= today}
        >
          Newer <ChevronRight size={15} />
        </button>
      </div>

      {error && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </p>
      )}

      {loading ? (
        <p className="py-8 text-center text-sm text-ink-faint">Loading the week…</p>
      ) : (
        <ol className="divide-y divide-line rounded-xl border border-line">
          {rows.map((row, i) => {
            const issue = problem(row);
            const bed = parseClock(row.bed);
            const wake = parseClock(row.wake);
            const length = bed !== null && wake !== null ? duration(bed, wake) : null;
            const dirty = !same(row, saved[i]);
            return (
              <li
                key={row.date}
                className={`px-3 py-2 ${dirty ? "bg-accent-soft/40" : ""}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`w-14 shrink-0 text-sm tabular-nums ${
                      row.date === today ? "font-semibold" : "text-ink-soft"
                    }`}
                  >
                    {dayLabel(row.date)}
                  </span>
                  <input
                    type="time"
                    aria-label={`${dayLabel(row.date)}: lights out`}
                    className="field w-[7.5rem] py-1.5"
                    value={row.bed}
                    onChange={(e) => update(i, { bed: e.target.value })}
                  />
                  <span className="text-ink-faint">→</span>
                  <input
                    type="time"
                    aria-label={`${dayLabel(row.date)}: got up`}
                    className="field w-[7.5rem] py-1.5"
                    value={row.wake}
                    onChange={(e) => update(i, { wake: e.target.value })}
                  />
                  <span className="ml-auto flex items-center gap-0.5">
                    {i > 0 && (
                      <button
                        type="button"
                        className="btn-icon h-8 w-8"
                        onClick={() => copyAbove(i)}
                        title="Same times as the night above"
                        aria-label={`${dayLabel(row.date)}: same times as the night above`}
                      >
                        <CopyCheck size={15} />
                      </button>
                    )}
                    {(row.bed || row.wake) && (
                      <button
                        type="button"
                        className="btn-icon h-8 w-8"
                        onClick={() =>
                          update(i, {
                            bed: "",
                            wake: "",
                            quality: null,
                            alarm: false,
                            note: null,
                            // Clearing a night drops its other sleeps too.
                            extraMinutes: 0,
                            extraCount: 0,
                          })
                        }
                        title="Clear this night"
                        aria-label={`${dayLabel(row.date)}: clear this night`}
                      >
                        <Eraser size={15} />
                      </button>
                    )}
                  </span>
                </div>
                {(row.bed || row.wake) && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 pl-16 text-xs">
                    <span className={issue ? "text-red-600 dark:text-red-400" : "text-ink-faint"}>
                      {issue ??
                        (length !== null
                          ? `${hours(length + row.extraMinutes)}${
                              row.extraCount > 0
                                ? ` with ${row.extraCount} other sleep${row.extraCount > 1 ? "s" : ""}`
                                : ""
                            }`
                          : "")}
                    </span>
                    <select
                      aria-label={`${dayLabel(row.date)}: how rested`}
                      className="rounded-md border border-line-strong bg-field px-1.5 py-1 text-xs"
                      value={row.quality ?? ""}
                      onChange={(e) =>
                        update(i, { quality: e.target.value ? Number(e.target.value) : null })
                      }
                    >
                      <option value="">Rested?</option>
                      {QUALITY_LABELS.map((label, q) => (
                        <option key={label} value={q + 1}>
                          {q + 1} · {label}
                        </option>
                      ))}
                    </select>
                    <label className="flex cursor-pointer items-center gap-1 text-ink-soft">
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 accent-amber-600"
                        checked={row.alarm}
                        onChange={(e) => update(i, { alarm: e.target.checked })}
                      />
                      alarm
                    </label>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {notice && <p className="text-sm text-emerald-700 dark:text-emerald-400">{notice}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => void save()}
          disabled={busy || loading || blocked || changed.length === 0}
        >
          {busy
            ? "Saving…"
            : changed.length > 0
              ? `Save ${changed.length} night${changed.length > 1 ? "s" : ""}`
              : "Nothing to save"}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
          {changed.length > 0 ? "Discard and close" : "Close"}
        </button>
        <span className="ml-auto text-xs text-ink-faint">
          Changing week saves what you typed.
        </span>
      </div>
    </div>
  );
}
