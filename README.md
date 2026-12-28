# fromNowToSuccess

A habit tracker where your habits form a **roadmap**: basic habits unlock advanced
ones. Do a habit enough days in a row and it becomes **valid**, opening the next
cells on the map — from *now* to *success*.

> Pilot check: this line was added by Claude Pilot to verify the setup.

## The rules

- Every habit has a **gauge**: +1 per done day (capped at `requiredStreak`),
  −1 per miss. A **full gauge makes the habit valid**; a valid habit is only
  demoted when its gauge sinks below 60% of the requirement.
- Habits can be **daily, weekly, or monthly** (weekly/monthly are marked done
  during the period and auto-miss when it ends), and can **build** a good
  habit or **quit** a bad one (success = avoiding it).
- A locked habit unlocks when **all** its prerequisites are valid; a non-valid
  habit with a non-valid prerequisite is always locked.
- Points: `basePoints × streak multiplier` (×1.5 at 7, ×2 at 14, ×3 at 30),
  +5 for the first done answer of the day, +50 on validation. A miss costs
  `basePoints`; writing a reason halves the loss. The total never goes below 0.
- **3 streak freezes per month**: a frozen miss leaves gauge and streak untouched.
- A habit you no longer need can be **archived** with its whole branch (every
  habit that depends on it): it leaves the map and the check-in but keeps its
  gauge, streaks and history; the Archived section shows those branches as
  their own graph (or a list). Restoring brings the branch back, and the
  time away never counts as missed.
- Your day can end past midnight (night-owl setting) and your week can start
  on any day. Answer each habit the moment you know — no need to wait.
- Optional extras, off until turned on in Settings: a **daily plan** (a
  timeline of your day) and **tasks** (one-off things to get done). Tasks can
  carry coloured **tags** (up to 5 each) to filter or sort the list by, sit in a
  hideable panel beside the plan and be pulled into it; ticking the plan line
  ticks the task. Neither touches points.
- **Sleep log** (off until turned on in Settings): one line a night — lights
  out, wake-up, how rested you felt, alarm or not — drawn as a notebook page,
  a bar per morning across the hours, paged back as far as you like. Any
  past night can be logged or edited — tap its row, pick its morning in the
  form, or catch up a week at a time with *Past nights* (copy the night above,
  clear one by emptying its times). A night can hold **more than one sleep**
  — a nap, or a night broken in two. *Log a night* on a morning already
  logged adds the new sleep beside the others instead of replacing them,
  once it is checked against them (an overlap is refused, naming the sleep
  it runs into); tapping a logged night in the chart edits all its sleeps
  at once. Up to five a night, the longest being the main one; every sleep counts
  towards the night's length, average and debt, and the chart draws each
  one. Sleeps less than two hours apart are one night for the body clock
  (asleep 23:00, awake at 2, back to sleep 3 → 7 is a night from 23:00 to
  7); a nap later in the day leaves the clock alone. From the last two
  weeks it reads your **body clock** (when you really wake, recent nights weighing most), your
  average night, sleep debt, regularity, weekend shift and alarm use. Set a
  wake-up goal and a first morning, and the **wake-up plan** rates each
  morning (hard, rough, okay, good) with a bedtime for the night before, what
  the first hour can hold and from when demanding work makes sense — or the
  gentle way, half an hour earlier each day. The model follows sleep research:
  the clock moves ~45 min a day earlier, ~90 later; falling asleep more than
  an hour before your usual bedtime rarely works. The daily plan shows the
  day's rating at the top, so the morning gets planned around the body.
  Nothing here touches points.
- **Task groups**: tasks about the same problem ("Move flat") gathered in one
  group, with an optional note on what it is about. Unlike tags a task sits in
  one group at most. The *By group* view shows each group as its own card —
  folded away or open, with its count and overdue tasks, and a field to add
  straight into it — then whatever is in no group. The arrows on a group's
  header move it up or down; that order is kept and used everywhere groups
  are listed. Deleting a group keeps its
  tasks, or takes its open ones with it if you ask.
- **Day presets** for the plan: named templates ("Workday", "Gym day") written
  line by line or saved from a day you planned — the one on screen or any
  past day, picked from a list. An empty day starts from a
  preset in one tap — or, as before, from a copy of another day — and stays
  yours to change. Ticks and task links are never part of a preset.
- **Select** on the plan: pick lines, then move them all earlier or later,
  tick them off, untick them or delete them together — each line's edit and
  delete buttons stay at hand meanwhile. Once the progress bar has scrolled
  away, a floating Select button follows you down the plan.
- **Formatted text** everywhere you write: habit names and notes, plan lines,
  task titles and the reason for a miss. While typing, a bar under the field
  (or Ctrl+B / I / U / Shift+X) makes the selected words bold, italic, struck,
  underlined or coloured — or, with nothing selected, what you type next.
  Notes and reasons take several lines (Ctrl+Enter sends). Text is stored with
  light marks (`**bold**`, `_italic_`, `~~struck~~`, `++underlined++`,
  `{red:coloured}`), the same as the mobile app, and the marks count towards
  each field's length limit.
- **Export all your data** from Settings → Your data, to study it elsewhere:
  a ZIP with the full JSON (`export.json`) and spreadsheet-ready CSV files —
  habits with a tally of every answer, each check-in with the reason given for
  a miss and when it was answered, the done rate of each habit per day of the
  week, timer runs, daily plans and tasks (plain text, local times). The JSON
  alone is also offered (`GET /api/users/me/export?format=zip|json`).
- A push notification asks about your day at your chosen hour — only on days
  you haven't finished checking in.
- The in-app feedback button sends ideas to the developer: each one is
  summarised and triaged by Gemini, then emailed with the raw text attached.
  Feedback is always stored first, so a failed briefing is retried, never lost.

## Stack

| Piece    | Tech |
|----------|------|
| Backend  | Spring Boot 4 (Java 24), PostgreSQL, Flyway, JWT + refresh cookies |
| Frontend | Next.js 16, TypeScript, Tailwind 4, custom SVG roadmap |
| Infra    | Docker Compose, GitHub Actions → GHCR, deployed on a VM |

## Run it

```bash
cp .env.example .env    # fill in JWT_SECRET and VAPID keys (commands are in the file)
docker compose up --build
# open http://localhost:3000
```

### Tests

```bash
cd backend && ./mvnw verify
cd frontend && npm run lint && npm run build
```

## Deploy

See [deploy/README.md](deploy/README.md) for the VM setup and the
GitHub Actions pipeline (`.github/workflows/`).
