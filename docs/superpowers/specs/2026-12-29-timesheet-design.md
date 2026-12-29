# Timesheet

**Status:** approved 2026-12-29. Replaces the Log to Jira, Monthly report and Dashboard pages, and
the daily timesheet of `2026-12-21-jira-worklogs-design.md`.

## Why

Log to Jira (one day, from local sessions), Monthly report (one month, from Jira) and Dashboard (local
sessions only) showed the same hours in three disconnected ways. One table answers all three: what
is in Jira, what was tracked but not sent, and where the gaps are.

## Approaches considered

- **Suggestion in the cell (chosen):** tracked time shows faded in its cell; Enter or a click sends
  it. Keeps the automatic mapping of sessions to tickets without a separate screen.
- A "send the day" button only: the table shows Jira alone; less control per cell.
- Jira only: simplest, but loses the automatic filling the old Log to Jira gave.

## The table

- Rows are tickets, columns are days. Day, Week (Monday first) and Month views; never longer than a
  month. The anchor date is the sidebar calendar's selected date.
- Values come from Jira (`getReport`), so time logged by any other means is included.
- Leaving a cell saves it to Jira at once. A bare number means hours; `1.5`, `1:30`, `1h30` and
  `90m` also work. Arrow keys and Enter move like a spreadsheet.
- With several worklogs on one ticket and day, a new total changes the latest worklog; when that
  is not possible, the Day view edits worklogs one by one, with start and comment.
- Emptying a cell deletes its worklogs from Jira; an Undo logs them again for 8 seconds.
- Tickets can be added by key; they are checked in Jira first.

## Tracked time

Sessions become suggestions with the existing rules (ticket keys in descriptions, task rules,
15-minute rounding, running session left out).

- An empty cell shows the suggestion faded; a cell with a value shows a copper dot.
- Time on a ticket that already has worklogs from outside TimeTray that day is never offered (no
  duplicates); the tooltip says how much was tracked.
- Time without a ticket gets its own row, where the ticket is typed before sending.
- Sent time is linked in the `worklogs` table by its `source`. When the tracked time changes after
  sending, the dot offers the new value.
- "Send all" and a per-day button send waiting cells one at a time.

## No duplicates, no overwrites

Before any write the app reads the ticket's worklogs for that day. If they differ from what the
table showed, nothing is written: the cell shows Jira's value and asks to try again.

## Summary

Above the table: hours in Jira (days and daily average), tracked time not in Jira yet, time tracked
in TimeTray, and weekdays without hours (or tickets, in Day view). Sessions over 8 hours are
flagged with a link to Home. The Dashboard's per-task and per-hour charts were dropped: they do not
exist in Jira.

## Export

The CSV export of the old Monthly report exports the period on screen, from Jira.
