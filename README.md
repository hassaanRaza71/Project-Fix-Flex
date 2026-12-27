# Fix the Flex — Live GPA & Attendance Tracker for FAST FlexStudent Portal

**v2.4**

A browser extension (Chrome, Edge, Firefox and Firefox for Android) that
calculates your real-time GPA directly on the FAST FlexStudent marks page,
using the official grading formula, and tracks your attendance safety margin.
It fills in the "Grand Total" table, which the portal usually leaves blank,
syncs your real credit hours straight from your Transcript, and can fill in
course feedback forms in one click.

## What's new in v2.4

- **Custom grade cutoffs for relative grading** — click **⚙** on the widget to
  change the cutoffs for all courses or just one. The official absolute scale
  stays the default.

## What's new in v2.3

- **Firefox for Android** — install it on your phone; the widget docks at the
  bottom of the screen on narrow displays.
- **Course feedback autofill** — answer every feedback question in one click
  (you still review and submit yourself).
- **Class comparison** — each course shows the class average and how far
  above/below it you are, with a colour-coded progress bar.
- **Smarter Best-N handling** — partly graded best-of-N sections now count
  only your best items, and section class averages are scaled to the counted
  weight instead of overshooting.
- **Fixes** — no more `undefined%` badges for courses without marks, lab
  courses now include every section in the class average, SGPA updates as
  soon as credit hours sync (no refresh needed), and the widget keeps
  dragging after it updates.
- **Popup refresh** — cleaner summary with the semester name, last-updated
  time, and a **Re-sync credit hours** button.

## Features

- **Live GPA widget** — floating, draggable panel showing your projected
  percentage, letter grade, and GPA for each course as marks get uploaded.
  Remembers its position across page reloads.
- **Class comparison** — the class average for the same graded items, how far
  above/below it you are, and a progress bar with a class-average marker.
- **Absolute or relative grading** — uses FAST's official absolute scale by
  default, with editable cutoffs for relatively graded courses.
- **Minimize or close** — collapse the widget to just its header, or close
  it entirely. Closing tucks it into a small floating icon in the bottom
  right corner — one tap brings it right back, no reload needed.
- **Semester GPA (SGPA)** — weighted across all your courses using real
  credit hours, shown in a banner at the top of the marks page.
- **"No marks yet" courses** — non-credit or ungraded courses (e.g. Sirat-Un-Nabi)
  are shown clearly instead of silently disappearing from the widget.
- **Grand Total auto-fill** — populates the empty Grand Total table for each
  course with your live obtained/total marks and class average, and fetches
  the official min/max/std-dev in the background once the course is fully
  graded.
- **Section averages** — fills the blank "Average" cell in each section's
  Total row.
- **Attendance absence tracker** — on the Attendance page, each course
  shows how many classes (in hours) you can still miss before dropping below
  80% — color-coded green/orange/red based on your real credit hours.
- **Automatic credit hours sync** — silently fetches your Transcript page in
  the background (throttled to once a day, sooner when a new course appears)
  from the Marks or Attendance page, so GPA and attendance math uses your
  real credit hours — no manual visit required.
- **Course feedback autofill** — on a course's feedback page, pick one answer
  (e.g. "Agree") and an optional comment, then click **Fill all questions**.
- **Inline course badges** — each course tab heading shows a quick summary
  (percentage, letter grade, GPA), colour-coded by grade.
- **Popup summary** — click the extension icon for a compact overview of all
  courses and your SGPA.

## Installation

### Chrome / Edge

1. Download or clone this extension folder onto your computer.
2. Open Chrome (or Edge) and go to `chrome://extensions`.
3. Turn on **Developer mode** (toggle, usually top-right).
4. Click **Load unpacked**.
5. Select the folder containing `manifest.json`.
6. The extension should now appear in your extensions list and toolbar.

### Firefox (desktop and Android)

Install **Fix the Flex** from addons.mozilla.org. On Android, open the
add-on's page in Firefox for Android and tap **Add to Firefox**.

## How to Use

### 1. Credit hours sync automatically (no action needed)

The extension keeps your credit hours accurate on its own:

1. Every time you're on the **Marks** or **Attendance** page, it silently
   fetches your **Transcript** page in the background (throttled to once
   per day, so it won't spam requests) and reads your real credit hours per
   course. If a course on the page has no credit hours saved yet (e.g. a
   new semester), it re-syncs within the hour.
2. Nothing to click, nothing to wait for — the GPA updates by itself once
   the sync finishes.
3. To force a refresh, click **Re-sync credit hours** in the popup, or
   visit **Student → Transcript** directly.

> Until the first sync completes (e.g. the very first time you use the
> extension), it uses a default guess (1 credit for lab courses, 3 for
> others) so the GPA/attendance numbers are never blank.

### 2. View your live GPA

1. Go to **Student → Student Marks**.
2. A floating widget appears showing:
   - Each course's obtained/total marks, percentage, letter grade, and GPA
   - The class average and your difference from it
   - "No marks yet" for courses without graded assessments
   - Your overall SGPA at the bottom
3. A blue **SGPA banner** also appears at the top of the page with your
   live semester GPA.
4. Each course heading gets a small badge showing that course's stats.
5. The **Grand Total** table for each course fills in automatically.

### 3. Move, minimize, or close the widget

- **Drag** the widget by its header to reposition it anywhere on the page —
  it remembers where you left it, even after a refresh.
- Click **–** to minimize it down to just the header.
- Click **✕** to close it. A small floating icon appears in the bottom
  right — tap it anytime to bring the widget back instantly.

### 4. Set cutoffs for relatively graded courses

1. Click **⚙** in the widget's header.
2. Choose **All courses** or a single course. A course's own cutoffs take
   priority over the all-courses ones.
3. Change any grade. With **Move all grades together** ticked, the others
   move by the same amount: setting A to 82 makes A- 78, B+ 74, and so on.
   Untick it to set each grade separately.
4. Check the preview, then click **Save**. **Reset to official** brings back
   the default scale.

> Whole-number cutoffs include rounding, like the official scale: a cutoff of
> 82 is reached from 81.51%. Decimal cutoffs are applied exactly.

### 5. Check your attendance safety margin

1. Go to **Student → Attendance**.
2. Next to each course's attendance percentage, you'll see something like
   `2/9 absences` — how many classes (in hours) you've missed vs. how many
   you're allowed before dropping under 80%.
3. Color coding: green = safe, orange = one or fewer absences of buffer
   left, red = already over the limit.

### 6. Fill in course feedback

1. Go to **Course Feedback** and click **Give Feedback** for a course.
2. In the **⚡ Autofill Feedback** panel, choose an answer for all questions
   and, optionally, a comment for the empty comment box.
3. Click **Fill all questions**. The page scrolls to the portal's **Submit**
   button — review your answers and submit. The extension never submits for
   you, and it remembers your last choice for the next course.

### 7. Check the popup

Click the extension's icon in the toolbar at any time to see a quick
summary of all courses and your current SGPA.

## Privacy

- The extension only reads pages on `flexstudent.nu.edu.pk` that you are
  already logged into.
- All data (course names, credit hours, marks, attendance) is stored
  **locally** on your device using the browser's `storage` API.
- No data is sent to any third-party server, analytics service, or the
  developer. The only network requests are same-origin calls back to
  `flexstudent.nu.edu.pk` (your Transcript page and the portal's own
  class-statistics endpoint).
- No remote code is loaded; all logic ships in this extension package.

## Notes

- This tool gives **projections only** based on data currently visible on
  the portal — it is not official and does not replace your university's
  results or attendance records.
- The default grading formula matches FAST-NUCES's official percentage-to-GPA
  scale. Custom cutoffs are your own estimate: only your instructor knows the
  final relative-grading curve.
- Marks shown as `-` (ungraded) are excluded from calculations.
- Attendance allowance assumes a standard 16-week semester and the 80%
  minimum-attendance policy; confirm your own department's exact policy if
  unsure.
