# Sessions sidebar as time blocks

## Intent

Home's right sidebar lists the day's sessions as cards. Showing them as blocks on an hour axis
shows the shape of the day, and each block stays a click target that opens the session dialog,
where the task, tickets, note and times are changed.

## Goals

- Blocks sized by duration, newest on top, under an hour ruler read from the bottom up.
- Every block easy to click, however short the session.
- A long day without tracking (lunch) does not turn into scrolling.

## Non-goals

- Dragging blocks or their edges. Times are still changed in the dialog.
- Changing the session dialog itself.

## Approaches

- **Feed with a time line.** Same height for every session, gaps written as text. Easy to read,
  but it does not show how long anything took.
- **Proportional blocks (picked).** Height is duration, so the day reads at a glance and each block
  is a natural target. Short sessions need a minimum height, and long gaps need compressing.

## Design

- Scale: 2.4 px per minute (144 px per hour). The ruler starts at the hour of the first session.
- A block is at least 28 px: one line with the task, the ticket key and the duration. From 38 px it
  adds a second line: the ticket's title, else the note, else the time range.
- A block taller than its time pushes the following ones down. The ruler follows the real
  positions, and an hour label too close to the previous one is left out.
- A gap over 30 minutes becomes a fixed band, "1h 48m not tracked", and the hours inside it are left
  out. Shorter gaps keep their scaled height.
- The running session has a copper ring and a "now" line at its end. On open, the list scrolls to
  it, or to the last session.
- Click or Enter opens the session dialog. Resume shows on hover, as before.
- The positions come from a pure function, `layoutBlocks`, tested on its own.

## Left to the builder

Colours, spacing and the hover look, within the app's palette.
