"use client";

import { useState } from "react";
import { AlarmClock, Trash2 } from "lucide-react";
import type { SleepEntry } from "@/lib/types";
import { QUALITY_LABELS, clock, duration, hours, longDayLabel, parseClock, shiftDate } from "@/lib/sleep";

export interface NightInput {
  bedMinute: number;
  wakeMinute: number;
  quality: number | null;
  alarm: boolean;
  note: string | null;
}

/**
 * Logging one night. It is filed under the morning it ended on, so "last
 * night" is simply today. A new night starts from the one before it — most
 * nights look like the last — or from a plain 23:00 → 07:00.
 */
export function NightForm({
  date,
  today,
  entry,
  previous,
  onSave,
  onDelete,
  onCancel,
}: {
  date: string;
  today: string;
  entry: SleepEntry | null;
  previous: SleepEntry | null;
  onSave: (date: string, input: NightInput) => Promise<void>;
  onDelete: (date: string) => Promise<void>;
  onCancel: () => void;
}) {
  const start = entry ?? previous;
  const [day, setDay] = useState(date);
  const [bed, setBed] = useState(clock(start?.bedMinute ?? 23 * 60));
  const [wake, setWake] = useState(clock(start?.wakeMinute ?? 7 * 60));
  const [quality, setQuality] = useState<number | null>(entry?.quality ?? null);
  const [alarm, setAlarm] = useState(entry?.alarm ?? false);
  const [note, setNote] = useState(entry?.note ?? "");
  const [busy, setBusy] = useState(false);

  const bedMinute = parseClock(bed);
  const wakeMinute = parseClock(wake);
  const length =
    bedMinute !== null && wakeMinute !== null ? duration(bedMinute, wakeMinute) : null;
  const valid = length !== null && length > 0 && day <= today;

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

      {!entry && (
        <label className="block text-sm">
          <span className="field-label">Morning</span>
          <input
            type="date"
            className="field mt-1"
            value={day}
            max={today}
            min={shiftDate(today, -61)}
            onChange={(e) => e.target.value && setDay(e.target.value)}
          />
        </label>
      )}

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
      <p className="-mt-2 text-xs text-ink-soft">
        {length === null || length === 0
          ? "Bedtime and wake-up can't be the same."
          : `${hours(length)} of sleep${length > 14 * 60 ? " — that's a long one, check the times" : ""}.`}{" "}
        Count from when you tried to sleep, not when you got into bed.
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
