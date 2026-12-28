"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { SleepEntry } from "@/lib/types";
import {
  clock,
  dayLabel,
  duration,
  hours,
  nightTone,
  offsetFrom,
  rangeLabel,
  shiftDate,
} from "@/lib/sleep";
import { Segmented } from "@/components/ui/Segmented";

// Minutes after noon of the evening before.
const fromNoon = (minute: number) => (((minute - 720) % 1440) + 1440) % 1440;

/** Every sleep of a night on the axis: [start, end], the main one first. */
const piecesOf = (e: SleepEntry) => {
  const main = fromNoon(e.bedMinute);
  return [
    [main, main + duration(e.bedMinute, e.wakeMinute)],
    ...e.extra.map((x) => {
      const start = main + offsetFrom(e.bedMinute, e.wakeMinute, x.bedMinute, x.wakeMinute);
      return [start, start + duration(x.bedMinute, x.wakeMinute)];
    }),
  ];
};

/**
 * The sleep log as a notebook page: one row per morning, the hours across,
 * a bar from bedtime to wake-up — one per sleep when a night had more than
 * one (a nap, a night broken in two), the others lighter. Straight columns
 * mean a steady clock; a bar that wanders right is a clock drifting later.
 *
 * Times sit on an axis that starts at noon, so a night never breaks at
 * midnight. Each row is a button: an empty one logs that night, a full one
 * edits it. The arrows page back through older stretches, as far as you go;
 * `onRange` asks the page for the nights of each stretch shown.
 */
export function SleepChart({
  entries,
  today,
  need,
  targetWake,
  bodyWake,
  onPick,
  onRange,
}: {
  entries: SleepEntry[];
  today: string;
  need: number;
  targetWake: number | null;
  bodyWake: number | null;
  onPick: (date: string) => void;
  onRange: (from: string, to: string) => void;
}) {
  const [span, setSpan] = useState<"14" | "30" | "60">("30");
  // The last morning on screen: today, or older once paged back.
  const [end, setEnd] = useState(today);
  const length = Number(span);
  const start = shiftDate(end, 1 - length);

  useEffect(() => {
    onRange(start, end);
  }, [start, end, onRange]);

  const byDate = useMemo(() => new Map(entries.map((e) => [e.wakeDate, e])), [entries]);
  const days = useMemo(
    () => Array.from({ length }, (_, i) => shiftDate(end, i - length + 1)),
    [length, end],
  );

  const { lo, hi } = useMemo(() => {
    let lo = fromNoon(21 * 60);
    let hi = fromNoon(9 * 60);
    for (const date of days) {
      const e = byDate.get(date);
      if (!e) continue;
      for (const [start, end] of piecesOf(e)) {
        lo = Math.min(lo, start);
        hi = Math.max(hi, end);
      }
    }
    for (const line of [targetWake, bodyWake]) {
      if (line !== null) hi = Math.max(hi, fromNoon(line));
    }
    lo = Math.floor(lo / 60) * 60;
    hi = Math.min(lo + 1440, Math.ceil(hi / 60) * 60);
    return { lo, hi };
  }, [days, byDate, targetWake, bodyWake]);

  const width = hi - lo;
  const pct = (offset: number) => `${((offset - lo) / width) * 100}%`;
  const step = width > 16 * 60 ? 120 : 60;
  const ticks: number[] = [];
  for (let t = lo; t <= hi; t += step) ticks.push(t);

  // A guide line sits where its time falls inside the axis, if it does.
  const lineAt = (minute: number | null) => {
    if (minute === null) return null;
    let off = fromNoon(minute);
    if (off < lo) off += 1440;
    return off <= hi ? off : null;
  };
  const target = lineAt(targetWake);
  const body = lineAt(bodyWake);

  return (
    <div className="card p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">Your nights</h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setEnd(shiftDate(end, -length))}
            aria-label="Older nights"
            title="Older nights"
            className="btn-icon h-8 w-8 border border-line-strong"
          >
            <ChevronLeft size={15} />
          </button>
          <span className="min-w-[7.5rem] text-center text-xs tabular-nums text-ink-soft">
            {rangeLabel(start, end)}
          </span>
          <button
            type="button"
            onClick={() => setEnd(shiftDate(end, length) > today ? today : shiftDate(end, length))}
            disabled={end >= today}
            aria-label="Newer nights"
            title="Newer nights"
            className="btn-icon h-8 w-8 border border-line-strong disabled:opacity-30"
          >
            <ChevronRight size={15} />
          </button>
        </div>
        <Segmented
          size="sm"
          value={span}
          onChange={setSpan}
          ariaLabel="How far back"
          options={[
            { value: "14", label: <span className="whitespace-nowrap">14 days</span> },
            { value: "30", label: <span className="whitespace-nowrap">30 days</span> },
            { value: "60", label: <span className="whitespace-nowrap">60 days</span> },
          ]}
        />
      </div>

      <div className="grid grid-cols-[3.25rem_1fr] gap-x-2">
        {/* hour scale */}
        <div />
        <div className="relative mb-1 h-4 text-[10px] text-ink-faint tabular-nums">
          {ticks.map((t, i) => (
            <span
              key={t}
              // Every other hour on a phone, where they would run together.
              className={`absolute -translate-x-1/2 ${step === 60 && i % 2 === 1 ? "max-sm:hidden" : ""}`}
              style={{ left: pct(t) }}
            >
              {Number(clock(t + 720).slice(0, 2))}
            </span>
          ))}
        </div>

        {/* the rows, under the guide lines */}
        <div className="flex flex-col">
          {days.map((date) => (
            <span
              key={date}
              className={`flex h-[18px] items-center text-[11px] tabular-nums ${
                date === today ? "font-semibold text-ink" : "text-ink-faint"
              }`}
            >
              {dayLabel(date)}
            </span>
          ))}
        </div>
        <div className="relative rounded-md border border-line bg-surface-sunken/40">
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute inset-y-0 w-px bg-line"
              style={{ left: pct(t) }}
            />
          ))}
          {body !== null && (
            <span
              className="absolute inset-y-0 z-10 border-l-2 border-dashed border-sky-500/70"
              style={{ left: pct(body) }}
              title={`Your body clock wakes around ${clock(bodyWake!)}`}
            />
          )}
          {target !== null && (
            <span
              className="absolute inset-y-0 z-10 border-l-2 border-dashed border-ink-soft"
              style={{ left: pct(target) }}
              title={`Your goal: up at ${clock(targetWake!)}`}
            />
          )}
          {days.map((date) => {
            const e = byDate.get(date);
            const others = e?.extra.length
              ? ` + ${e.extra.map((x) => `${clock(x.bedMinute)} → ${clock(x.wakeMinute)}`).join(", ")}`
              : "";
            return (
              <button
                key={date}
                type="button"
                onClick={() => onPick(date)}
                className="group relative block h-[18px] w-full hover:bg-accent-soft/60"
                aria-label={
                  e
                    ? `${dayLabel(date)}: ${clock(e.bedMinute)} to ${clock(e.wakeMinute)}${others}, edit`
                    : `${dayLabel(date)}: log this night`
                }
                title={
                  e
                    ? `${dayLabel(date)} · ${clock(e.bedMinute)} → ${clock(e.wakeMinute)}${others} · ${hours(e.durationMinutes)}${e.alarm ? " · alarm" : ""}`
                    : "Log this night"
                }
              >
                {e &&
                  piecesOf(e).map(([start, end], i) => {
                    // A piece past the axis is cut at its edge.
                    const from = Math.max(lo, start);
                    const to = Math.min(hi, end);
                    if (to <= from) return null;
                    return (
                      <span
                        key={i}
                        className={`absolute inset-y-[2px] rounded-sm ${nightTone(e.durationMinutes, need)} ${
                          i > 0 ? "opacity-60" : ""
                        }`}
                        style={{ left: pct(from), width: pct(lo + to - from) }}
                      />
                    );
                  })}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-soft">
        <Legend className="bg-emerald-500/80" label={`${hours(need)} or close`} />
        <Legend className="bg-amber-400/90" label="up to 1h 30 short" />
        <Legend className="bg-red-400/90" label="shorter" />
        {bodyWake !== null && (
          <span className="flex items-center gap-1.5">
            <span className="h-3 border-l-2 border-dashed border-sky-500/70" />
            body clock wakes {clock(bodyWake)}
          </span>
        )}
        {targetWake !== null && (
          <span className="flex items-center gap-1.5">
            <span className="h-3 border-l-2 border-dashed border-ink-soft" />
            goal {clock(targetWake)}
          </span>
        )}
      </div>
    </div>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`h-2.5 w-4 rounded-sm ${className}`} />
      {label}
    </span>
  );
}
