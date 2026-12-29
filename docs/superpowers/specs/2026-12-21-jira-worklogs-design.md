# Jira worklogs and monthly report

**Status:** approved 2026-12-21. The daily timesheet and monthly report were replaced by `2026-12-29-timesheet-design.md`.

## Why

The Jira timesheet add-on used to log hours went away. TimeTray already records the sessions, so it
sends them to Jira as native worklogs and shows and exports what was logged in a month.

## Approaches considered

- **Inside TimeTray (chosen):** reuses the recorded sessions; needs an API token.
- Jira's own "Log work": one ticket at a time, no monthly view.
- Another Jira add-on: depends on the admin and can disappear again.

## Daily timesheet

Nothing is sent without review. The day opens as a table whose cells (ticket, start, time, comment)
can be edited; rows can be added or left unchecked. Only checked rows are sent.

- A ticket key in the session description wins, whatever the task.
- Several tickets in one description split the session equally.
- Without a ticket, each task follows its rule: general ticket, a specific ticket, ask, or never log.
  By default Break is never logged, Jira Ticket asks, and the rest go to the general ticket.
- Projects, tickets and rules are set in Settings and never ship in the code. Time with no
  destination set asks for a ticket.
- Time is added up per ticket and day, then rounded to the nearest 15 minutes, 15 minimum.
- The running session is left out until it ends.

### No duplicates

Jira is the source of truth. Before sending a ticket, the app reads the user's worklogs for that
ticket and day:

- one that TimeTray sent is updated in place. The `worklogs` table keeps its ID and the row it came
  from, so manual edits survive reopening the day; its ticket can no longer be changed;
- one logged elsewhere blocks the row until the user explicitly chooses to add more time.

TimeTray never deletes a worklog.

## Monthly report

Read from Jira, so it includes hours logged by any other means. Totals per day and per ticket, plus
a CSV with one line per day and ticket (`Date,Person,Project,Hours,Notes`), the layout the time
tracking system imports. Person and project are set in Settings.

## Security

The API token lives in Windows Credential Manager. Rust attaches it to requests and only reaches
`/rest/api/3/` on the saved `*.atlassian.net` site; the webview never receives it back.
