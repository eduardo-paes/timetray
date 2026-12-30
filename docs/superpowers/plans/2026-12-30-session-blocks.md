# Session Blocks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show Home's right-sidebar sessions as blocks sized by duration under an hour ruler.

**Architecture:** A pure `layoutBlocks` turns sessions into pixel positions (blocks, gap bands, hour
marks). `SessionTimeline` renders them and keeps opening the existing `SessionModal`.

**Tech Stack:** React 19, TypeScript, Tailwind v4, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-30-session-blocks-design.md`

## Global Constraints

- 2.4 px per minute; block minimum 28 px; second line from 38 px.
- A gap over 30 minutes is a fixed band; hours inside it are not labelled.
- Time order, top to bottom. Click or Enter opens the session dialog; Resume on hover.

## Review Focus

- Running session (no `endedAt`): measured up to `now`, grows each render.
- Two sessions back to back, both shorter than the minimum: the second starts under the first.
- An hour label closer than 14 px to the previous one is dropped, so labels never overlap.
- Sessions that overlap in time (bad data): never drawn on top of each other.
- A day with one session: ruler starts at its hour, no gap band before it.

---

### Task 1: `layoutBlocks`

**Files:**

- Create: `src/ui/components/SessionTimeline/layoutBlocks.ts`
- Test: `src/ui/components/SessionTimeline/layoutBlocks.test.ts`

**Interfaces:**

- Produces: `layoutBlocks(sessions: WorkSession[], now: number): BlockLayout`, where
  `BlockLayout = { blocks: {id, top, height}[], gaps: {top, height, seconds}[],
hours: {label, top}[], height }`, and the constants `PX_PER_MINUTE = 2.4`,
  `MIN_BLOCK = 28`, `TWO_LINES = 38`.

- [ ] **Step 1:** Tests: 15m session is 36 px; 2m session is 28 px and the next starts at its
      bottom; a 1h48m gap is one band and 12:00 is not labelled; overlap is drawn after the previous;
      running session measured to `now`; first hour label is the first session's hour.
- [ ] **Step 2:** Run `npx vitest run src/ui/components/SessionTimeline`, expect FAIL.
- [ ] **Step 3:** Implement: walk sessions in start order with a cursor in px; record linear
      segments (time to px) for blocks and short gaps; hour marks interpolate inside a segment.
- [ ] **Step 4:** Run the tests, expect PASS.

### Task 2: Render blocks in `SessionTimeline`

**Files:**

- Modify: `src/ui/components/SessionTimeline/SessionTimeline.tsx`

**Interfaces:**

- Consumes: `layoutBlocks`, `TWO_LINES`, `useTicketTitles`, `splitNote`.

- [ ] **Step 1:** Replace the card list with an absolute layout: ruler gutter, dashed hour lines,
      gap bands, blocks with task colour, ticket key, duration, second line when tall enough.
- [ ] **Step 2:** Running block: copper ring and a now line; scroll it (or the last block) into
      view on open.
- [ ] **Step 3:** Verify in the harness: click opens the dialog, short sessions clickable, no
      horizontal scroll. Run tests, lint, build.
- [ ] **Step 4:** Commit when the user asks.
