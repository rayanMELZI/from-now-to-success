import { FlaskConical } from "lucide-react";
import { Disclosure } from "@/components/ui/Disclosure";

const RULES: { title: string; body: string; source: string }[] = [
  {
    title: "Anchor the wake-up time, not the bedtime",
    body: "Your clock is set mostly by when light first hits you, so a fixed wake-up time — weekends within an hour — is the lever. Going to bed early rarely works: the hour or two before your usual bedtime is when your body fights sleep hardest. Get up on time and let tiredness pull bedtime earlier on its own.",
    source: "Lavie 1986, the evening “forbidden zone” for sleep",
  },
  {
    title: "Light in the morning, dim in the evening",
    body: "Daylight in the first hour after waking moves your clock earlier; bright light and screens late in the evening push it later. Ten to thirty minutes outside, even under clouds, beats any lamp indoors.",
    source: "Khalsa et al. 2003, phase-response curve of light",
  },
  {
    title: "The clock moves a little each day",
    body: "Getting up earlier is like flying east: the body catches up roughly 30 to 60 minutes a day, faster with morning light. Getting up later is like flying west and goes about twice as fast. A two-hour jump is two or three rough mornings, whatever you plan for them.",
    source: "Eastman & Burgess 2009, how to travel the world without jet lag",
  },
  {
    title: "Grogginess is normal, and it passes",
    body: "Everyone wakes with 15 to 30 minutes of “sleep inertia”, and up to an hour or more when the alarm rings during your biological night. That is why the first thing after the alarm must be easy and physical — stand up, light, water, move — and a hard or pointless task is exactly what sends you back to bed.",
    source: "Tassi & Muzet 2000, sleep inertia",
  },
  {
    title: "Short nights add up — and hide it",
    body: "Two weeks at six hours a night dulls attention as much as one or two nights without any sleep, while you only feel a little tired. Most adults need 7 to 9 hours; a few nights at full length pay the debt back better than one long lie-in.",
    source: "Van Dongen et al. 2003; Watson et al. 2015 (AASM / SRS)",
  },
  {
    title: "Regular beats long",
    body: "How steady your sleep times are predicts health and mood about as well as how long you sleep — in large studies, even better. Shifting your nights on weekends (“social jet lag”) is linked to worse mood, focus and grades.",
    source: "Windred et al. 2024; Phillips et al. 2017; Wittmann et al. 2006",
  },
  {
    title: "Caffeine lasts longer than it feels",
    body: "Half of a coffee is still in you five or six hours later. Caffeine six hours before bed still cuts sleep, so keep it to the morning and early afternoon — especially on the days you are pulling your clock earlier.",
    source: "Drake et al. 2013",
  },
];

/**
 * The rules the coach is built on, with where they come from — folded away
 * so the page leads with your own nights.
 */
export function SleepScience() {
  return (
    <Disclosure
      title="The science behind it"
      icon={<FlaskConical size={15} />}
      summary="7 rules, with sources"
      storageKey="sleep-science"
      tone="card"
    >
      <ol className="space-y-3">
        {RULES.map((rule, i) => (
          <li key={rule.title} className="flex gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent-ink">
              {i + 1}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium">{rule.title}</p>
              <p className="mt-0.5 text-sm text-ink-soft">{rule.body}</p>
              <p className="mt-0.5 text-xs italic text-ink-faint">{rule.source}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-4 rounded-lg bg-surface-sunken p-3 text-xs text-ink-soft">
        <p className="font-medium text-ink">How the plan is worked out</p>
        <p className="mt-1">
          Your body clock is the average of when you really woke up over the last two
          weeks, the last nights weighing most (each night counts half as much as the one
          two days after it). From the first morning of your goal, the clock is assumed to
          catch up 45 minutes a day when moving earlier and 90 when moving later. Each
          night&apos;s bedtime is the one that gives you your full sleep, but never more
          than an hour before your clock&apos;s usual bedtime — so the first nights of an
          earlier schedule come out short. A morning is rated by the gap still left plus
          half the sleep missed the night before: up to 20 minutes is good, an hour okay,
          two hours rough, beyond that hard. It is a rule of thumb, not a lab measure:
          log your nights and it corrects itself.
        </p>
      </div>
    </Disclosure>
  );
}
