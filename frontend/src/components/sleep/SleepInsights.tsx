"use client";

import type { ReactNode } from "react";
import type { SleepAnalysis } from "@/lib/types";
import { clock, hours } from "@/lib/sleep";

type Tone = "good" | "fair" | "poor" | "none";

const TONES: Record<Tone, string> = {
  good: "bg-emerald-500",
  fair: "bg-amber-400",
  poor: "bg-red-500",
  none: "bg-line-strong",
};

function Tile({
  label,
  value,
  tone,
  children,
}: {
  label: string;
  value: ReactNode;
  tone: Tone;
  children: ReactNode;
}) {
  return (
    <div className="card p-4">
      <p className="field-label flex items-center gap-1.5">
        <span className={`h-2 w-2 rounded-full ${TONES[tone]}`} />
        {label}
      </p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
      <p className="mt-0.5 text-xs text-ink-soft">{children}</p>
    </div>
  );
}

/** Mid-sleep sorts body clocks into early, middle and late types. */
function chronotype(mid: number): string {
  // Read times past noon as the evening before.
  const m = mid >= 720 ? mid - 1440 : mid;
  if (m < 150) return "an early clock";
  if (m < 270) return "a middle-of-the-road clock";
  if (m < 360) return "a late clock";
  return "a very late clock";
}

/**
 * What the last two weeks say, one tile per measure, each with the reading
 * that matters: whether it is a problem, and why.
 */
export function SleepInsights({ analysis, need }: { analysis: SleepAnalysis; need: number }) {
  const a = analysis;
  if (a.nights === 0) return null;

  const short = a.averageSleep === null ? null : need - a.averageSleep;

  return (
    <section>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {a.bodyWake !== null && a.bodyBed !== null && a.midSleep !== null && (
          <Tile
            label="Body clock"
            value={
              <>
                {clock(a.bodyBed)} → {clock(a.bodyWake)}
              </>
            }
            tone="none"
          >
            Where you have really been sleeping, recent nights counting most. Mid-sleep{" "}
            {clock(a.midSleep)}: {chronotype(a.midSleep)}.
            {!a.enough && " A rough guess until 3 nights are logged."}
          </Tile>
        )}

        {a.averageSleep !== null && short !== null && (
          <Tile
            label="Average night · 7 days"
            value={hours(a.averageSleep)}
            tone={short <= 30 ? "good" : short <= 90 ? "fair" : "poor"}
          >
            {short <= 0
              ? `At or above the ${hours(need)} you need.`
              : `${hours(short)} under the ${hours(need)} you need.`}
          </Tile>
        )}

        <Tile
          label="Sleep debt · 7 days"
          value={a.debt === 0 ? "None" : hours(a.debt)}
          tone={a.debt <= 120 ? "good" : a.debt <= 300 ? "fair" : "poor"}
        >
          {a.debt <= 120
            ? "Nothing worth worrying about."
            : "Short nights add up, and you stop feeling it long before your focus recovers. One long lie-in doesn't clear it — a few nights at full length do."}
        </Tile>

        {a.wakeSpread !== null && (
          <Tile
            label="Regularity"
            value={<>± {hours(a.wakeSpread)}</>}
            tone={a.wakeSpread <= 30 ? "good" : a.wakeSpread <= 60 ? "fair" : "poor"}
          >
            {a.wakeSpread <= 30
              ? "Your wake-up time barely moves. That steadiness is what keeps mornings easy."
              : a.wakeSpread <= 60
                ? "Your wake-up wanders a little. Pinning it, even on weekends, makes every morning easier."
                : "Your wake-up time swings a lot: the body never knows when morning is, so every alarm feels early. Fix the wake-up time first; bedtime follows."}
          </Tile>
        )}

        {a.socialJetLag !== null && (
          <Tile
            label="Weekend shift"
            value={hours(a.socialJetLag)}
            tone={a.socialJetLag <= 60 ? "good" : a.socialJetLag <= 120 ? "fair" : "poor"}
          >
            {a.socialJetLag <= 60
              ? "Weekends and weekdays keep about the same clock."
              : `Your weekend nights sit ${hours(a.socialJetLag)} off your weekday ones — like flying across time zones twice a week. Monday pays for it.`}
          </Tile>
        )}

        {a.alarmPercent !== null && (
          <Tile
            label="Woken by an alarm"
            value={`${a.alarmPercent}%`}
            tone={a.alarmPercent <= 30 ? "good" : a.alarmPercent <= 70 ? "fair" : "poor"}
          >
            {a.alarmPercent <= 30
              ? "You mostly wake on your own: the night is long enough and well placed."
              : "Needing the alarm most mornings means the night is too short or too late for your clock."}
            {a.averageQuality !== null && ` Rested: ${a.averageQuality} / 5 on average.`}
          </Tile>
        )}
      </div>
    </section>
  );
}
