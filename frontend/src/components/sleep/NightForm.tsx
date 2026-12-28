"use client";

import { useState } from "react";
import { AlarmClock, ChevronLeft, ChevronRight, Plus, Trash2, X } from "lucide-react";
import type { SleepEntry, SleepSession } from "@/lib/types";
import {
  MAX_EXTRA_SLEEPS,
  QUALITY_LABELS,
  clock,
  duration,
  hours,
  longDayLabel,
  overlap,
  parseClock,
  shiftDate,
} from "@/lib/sleep";

export interface NightInput {
  bedMinute: number;
  wakeMinute: number;
  quality: number | null;
  alarm: boolean;
  note: string | null;
  /** The other sleeps of the night: naps, the second half of a broken night. */
  extra: SleepSession[];
}

/** Another sleep as typed in the form. */
interface ExtraRow {
  bed: string;
  wake: string;
}

const toRows = (extra: SleepSession[] | undefined): ExtraRow[] =>
  (extra ?? []).map((x) => ({ bed: clock(x.bedMinute), wake: clock(x.wakeMinute) }));

/**
 * Logging one night. It is filed under the morning it ended on, so "last
 * night" is simply today. A new night starts from the one before it — most
 * nights look like the last — or from a plain 23:00 → 07:00.
 *
 * Any past morning can be picked, however old: picking one that is already
 * logged brings its night up to edit; picking an empty one keeps the times
 * typed so far, so a run of similar nights goes quickly.
 *
 * A night can hold more than one sleep: a nap, or a night broken in two.
 * The first pair of times is the main sleep; "Add another sleep" adds more.
 */
export function NightForm({
  date,
  today,
  entry: initialEntry,
  previous,
  lookup,
  onSave,
  onDelete,
  onCancel,
}: {
  date: string;
  today: string;
  entry: SleepEntry | null;
  previous: SleepEntry | null;
  /** The night already logged for a morning, if any — from anywhere in the past. */
  lookup?: (date: string) => Promise<SleepEntry | null>;
  onSave: (date: string, input: NightInput) => Promise<void>;
  onDelete: (date: string) => Promise<void>;
  onCancel: () => void;
}) {
  const start = initialEntry ?? previous;
  const [entry, setEntry] = useState(initialEntry);
  const [day, setDay] = useState(date);
  const [looking, setLooking] = useState(false);
  const [bed, setBed] = useState(clock(start?.bedMinute ?? 23 * 60));
  const [wake, setWake] = useState(clock(start?.wakeMinute ?? 7 * 60));
  // A new night copies the times of the one before, but not its naps.
  const [extras, setExtras] = useState<ExtraRow[]>(toRows(initialEntry?.extra));
  const [quality, setQuality] = useState<number | null>(entry?.quality ?? null);
  const [alarm, setAlarm] = useState(entry?.alarm ?? false);
  const [note, setNote] = useState(entry?.note ?? "");
  const [busy, setBusy] = useState(false);

  const bedMinute = parseClock(bed);
  const wakeMinute = parseClock(wake);
  const length =
    bedMinute !== null && wakeMinute !== null ? duration(bedMinute, wakeMinute) : null;
  const sessions = extras.map((x) => ({ bed: parseClock(x.bed), wake: parseClock(x.wake) }));
  const extraLengths = sessions.map((x) =>
    x.bed !== null && x.wake !== null ? duration(x.bed, x.wake) : 0,
  );
  const total = (length ?? 0) + extraLengths.reduce((a, b) => a + b, 0);
  // Every sleep needs its two times, and none may run into another.
  const extraProblem = (() => {
    if (extraLengths.some((l) => l === 0)) return "Each sleep needs a start and an end that differ.";
    const all = [{ bed: bedMinute, wake: wakeMinute }, ...sessions];
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i];
        const b = all[j];
        if (a.bed === null || a.wake === null || b.bed === null || b.wake === null) continue;
        if (overlap(a.bed, a.wake, b.bed, b.wake)) return "Two of these sleeps overlap.";
      }
    }
    return null;
  })();
  const valid =
    length !== null && length > 0 && extraProblem === null && day <= today && !looking;

  function updateExtra(index: number, patch: Partial<ExtraRow>) {
    setExtras((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  /** A new sleep starts where it most often goes: a nap after lunch. */
  function addExtra() {
    setExtras((rows) => [...rows, { bed: "14:00", wake: "14:30" }]);
  }

  /** Switches to another morning, bringing up its night if it was logged. */
  function pickDay(next: string) {
    setDay(next);
    if (!lookup) return;
    setLooking(true);
    lookup(next)
      .then((found) => {
        setEntry(found);
        if (found) {
          setBed(clock(found.bedMinute));
          setWake(clock(found.wakeMinute));
          setExtras(toRows(found.extra));
        }
        setQuality(found?.quality ?? null);
        setAlarm(found?.alarm ?? false);
        setNote(found?.note ?? "");
      })
      .finally(() => setLooking(false));
  }

  async function save() {
    if (!valid) return;
    setBusy(true);
    try {
      await onSave(day, {
        bedMinute: bedMinute!,
        wakeMinute: wakeMinute!,
        quality,
        alarm,
        note: note.trim() || null,
        extra: sessions.map((x) => ({ bedMinute: x.bed!, wakeMinute: x.wake! })),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="space-y-4"
    >
      <div>
        <h2 className="text-lg font-semibold">{entry ? "Edit this night" : "Log a night"}</h2>
        <p className="text-sm text-ink-soft">
          The night that ended on the morning of {longDayLabel(day)}
          {day === today ? " — last night" : ""}.
        </p>
      </div>

      <div className="flex items-end gap-2">
        <label className="block min-w-0 flex-1 text-sm">
          <span className="field-label">Morning</span>
          <input
            type="date"
            className="field mt-1"
            value={day}
            max={today}
            onChange={(e) => e.target.value && pickDay(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="btn-icon h-[42px] w-[42px] border border-line-strong"
          onClick={() => pickDay(shiftDate(day, -1))}
          aria-label="The morning before"
          title="The morning before"
        >
          <ChevronLeft size={16} />
        </button>
        <button
          type="button"
          className="btn-icon h-[42px] w-[42px] border border-line-strong disabled:opacity-30"
          onClick={() => pickDay(shiftDate(day, 1))}
          disabled={day >= today}
          aria-label="The morning after"
          title="The morning after"
        >
          <ChevronRight size={16} />
        </button>
      </div>
      {looking && <p className="-mt-2 text-xs text-ink-faint">Looking up that night…</p>}

      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">
          <span className="field-label">Lights out</span>
          <input
            type="time"
            className="field mt-1"
            value={bed}
            onChange={(e) => setBed(e.target.value)}
            required
          />
        </label>
        <label className="block text-sm">
          <span className="field-label">Got up</span>
          <input
            type="time"
            className="field mt-1"
            value={wake}
            onChange={(e) => setWake(e.target.value)}
            required
          />
        </label>
      </div>
      {extras.map((row, i) => (
        <div key={i} className="flex items-end gap-2">
          <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
            <label className="block text-sm">
              <span className="field-label">Fell asleep</span>
              <input
                type="time"
                className="field mt-1"
                value={row.bed}
                onChange={(e) => updateExtra(i, { bed: e.target.value })}
                required
              />
            </label>
            <label className="block text-sm">
              <span className="field-label">Woke up</span>
              <input
                type="time"
                className="field mt-1"
                value={row.wake}
                onChange={(e) => updateExtra(i, { wake: e.target.value })}
                required
              />
            </label>
          </div>
          <button
            type="button"
            className="btn-icon h-[42px] w-[42px] border border-line-strong"
            onClick={() => setExtras((rows) => rows.filter((_, j) => j !== i))}
            aria-label="Remove this sleep"
            title="Remove this sleep"
          >
            <X size={16} />
          </button>
        </div>
      ))}
      {extras.length < MAX_EXTRA_SLEEPS && (
        <button type="button" className="btn btn-ghost -mt-1 px-2 text-sm" onClick={addExtra}>
          <Plus size={15} /> Add another sleep
        </button>
      )}
      <p className="-mt-2 text-xs text-ink-soft">
        {length === null || length === 0
          ? "Bedtime and wake-up can't be the same."
          : extraProblem
            ? extraProblem
            : `${hours(total)} of sleep${extras.length > 0 ? ` in ${extras.length + 1} sleeps` : ""}${
                total > 14 * 60 ? " — that's a long one, check the times" : ""
              }.`}{" "}
        {extras.length > 0
          ? "A nap or a night broken in two: sleeps less than two hours apart count as one night for your body clock."
          : "Count from when you tried to sleep, not when you got into bed."}
      </p>

      <div>
        <span className="field-label">How rested did you feel?</span>
        <div className="mt-1 grid grid-cols-5 gap-1.5">
          {QUALITY_LABELS.map((label, i) => {
            const value = i + 1;
            const active = quality === value;
            return (
              <button
                key={label}
                type="button"
                onClick={() => setQuality(active ? null : value)}
                aria-pressed={active}
                className={`rounded-lg border px-1 py-2 text-xs font-medium transition-colors ${
                  active
                    ? "border-accent bg-accent-soft text-accent-ink"
                    : "border-line-strong text-ink-soft hover:bg-surface-sunken"
                }`}
              >
                <span className="block text-base tabular-nums">{value}</span>
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={alarm}
          onChange={(e) => setAlarm(e.target.checked)}
          className="h-4 w-4 accent-amber-600"
        />
        <AlarmClock size={15} className="text-ink-faint" />
        An alarm woke me up
      </label>

      <label className="block text-sm">
        <span className="field-label">Note</span>
        <textarea
          className="field mt-1"
          rows={2}
          maxLength={500}
          value={note}
          placeholder="Coffee late, screen in bed, woke up at 4…"
          onChange={(e) => setNote(e.target.value)}
        />
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className="btn btn-primary" disabled={!valid || busy}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        {entry && (
          <button
            type="button"
            className="btn btn-ghost ml-auto text-red-600 dark:text-red-400"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onDelete(entry.wakeDate);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Trash2 size={15} /> Delete
          </button>
        )}
      </div>
    </form>
  );
}
