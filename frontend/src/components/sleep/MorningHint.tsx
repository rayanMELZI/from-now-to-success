"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MoonStar } from "lucide-react";
import { api } from "@/lib/api";
import type { SleepData } from "@/lib/types";
import { LEVELS, clock, hours } from "@/lib/sleep";

/**
 * On the daily plan: how the morning of the day on screen should feel under
 * the wake-up plan, and from when demanding work makes sense — so the day
 * gets planned around the body rather than against it. Says nothing on days
 * the plan does not cover, or when the sleep log is off.
 */
export function MorningHint({ enabled, date }: { enabled: boolean; date: string }) {
  const [data, setData] = useState<SleepData | null>(null);

  // setState only inside the promise callback (react-hooks/set-state-in-effect).
  useEffect(() => {
    if (!enabled) return;
    api<SleepData>("/api/sleep")
      .then(setData)
      .catch(() => {
        /* a hint, not a feature: stay quiet when it can't load */
      });
  }, [enabled]);

  const day = enabled ? data?.analysis.plan?.days.find((d) => d.date === date) : undefined;
  if (!day) return null;
  const level = LEVELS[day.level];

  return (
    <Link
      href="/sleep"
      className="mb-4 flex items-start gap-3 rounded-xl border border-line bg-surface p-3 text-sm transition-colors hover:bg-surface-sunken"
    >
      <MoonStar size={18} className="mt-0.5 shrink-0 text-amber-600" />
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${level.badge}`}>
            {level.label} morning
          </span>
          <span className="text-ink-soft">
            Alarm {clock(day.wakeMinute)}
            {day.gap > 20 ? ` · your body is still ${hours(day.gap)} behind` : ""}
          </span>
        </span>
        <span className="mt-1 block text-ink-soft">
          {day.level === "GOOD"
            ? "Plan as you like — your sharpest hours start about two hours after waking."
            : `Keep the first hour to getting up, daylight and easy wins; put demanding tasks from ${clock(day.focusFrom)} on.`}
        </span>
      </span>
    </Link>
  );
}
