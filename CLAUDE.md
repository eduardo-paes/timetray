# TimeTray

Minimal system tray time tracker. One-click task switching, SQLite-backed session history, fully offline. Built with Tauri v2 + React 19 + TypeScript.

## Commands

```bash
npm run dev           # Vite dev server (frontend only, no tray)
npm run tauri dev     # Full dev: Vite + Rust hot-reload (requires Rust toolchain)
npm run build         # TypeScript compile + Vite bundle
npm run tauri build   # Production build → NSIS/MSI (Windows) or RPM/DEB (Linux, `-- --bundles rpm,deb`)
npm run lint          # ESLint
npm run lint:fix      # ESLint with auto-fix
npm run format        # Prettier
npm run format:check  # Prettier check (no write)
```

## Architecture

Strict four-layer separation:

```
domain/          Pure data models (Task, WorkSession, DaySummary, CalendarDay). No I/O.
application/     Business logic services (TaskService, SessionService, HistoryService).
infrastructure/  SQLite repositories + TrayAdapter. All I/O lives here.
ui/              React components and hooks. Consumes services via context.
app/             Bootstrap, service wiring (AppProvider), Zustand store.
```

Services are instantiated once in `app/bootstrap/init.ts`, injected via `<AppProvider>`, and consumed with `useServices()`. Components read state from the Zustand store (`useAppStore()`); they call service methods to mutate it.

## Key Patterns

**Atomic session switching** — `SessionRepository.switchToTask()` ends the current session and starts the new one in a single implicit SQLite transaction. Never do this in two separate calls.

**Tray rebuild strategy** — `TrayAdapter` has two modes: full rebuild (recreates the native menu, only when the task list changes) and light update (calls `setText`/`setEnabled` on cached `IconMenuItem` references every second, does NOT call `setMenu()` so an open menu isn't dismissed mid-use).

**Tray icons** — Canvas-drawn at runtime → base64 PNG → `Uint8Array`. Tauri's `IconMenuItem` requires `Uint8Array`. Lucide icon shapes are approximated with canvas primitives (`roundRect`, `arc`, `Path2D`). Results are cached in module-level variables. Do not use React/SVG for tray icons.

**Window close** — The Rust side intercepts `CloseRequested` and hides the window instead of closing. The JS runtime stays alive for tray updates.

**Crash recovery** — On startup, any session without `ended_at` is closed with `source = 'crash_recovery'` and `ended_at = appStartTime`. Runs before store hydration.

**Row mapping** — DB rows use `snake_case`; domain models use `camelCase`. Always go through `rowToTask()` / `rowToSession()` mappers, never cast raw DB rows directly to domain types.

## Database

SQLite via `tauri-plugin-sql`. Schema versioned in `schema_version` table (4 migrations). WAL mode, 5s busy timeout.

```sql
tasks    (id, name, color, enabled, task_order, hotkey, created_at, updated_at)
sessions (id, task_id, started_at, ended_at, source, description, created_at)
settings (key, value)
worklogs (worklog_id, date, source, issue_key, suggested_seconds)
```

## Code Style

- **Prettier**: no semis, single quotes, 2-space indent, 100-char print width, trailing commas
- **TypeScript**: strict mode, `noUnusedLocals`, `noUnusedParameters` — unused imports are errors
- **Comments**: only for non-obvious WHY, not what. No docstrings.
- **Icons**: all UI icons use `lucide-react`. Tray icons use canvas drawing functions in `TrayAdapter.ts`.
- **Colors**: Tailwind custom palette — `obs-*` (Obsidian grays), `steel-*` (text hierarchy), `copper`/`copper-bright` (accent).

## Balance

`domain/balance/` turns the worklogs read from Jira (`JiraClient.getReport`) into earnings; local sessions are never used, so hours not sent yet do not count. `BalanceService` keeps the hourly rate, currencies and conversion rate as JSON under `balanceSettings` in the `settings` table. With `isAutoRate`, `ExchangeRateClient` fetches the daily rate from open.er-api.com, whose license requires the `RateSource` link wherever the rate is shown; offline, the last saved rate stays. Rates are not versioned: changing one recalculates past periods too.

## Updates

`UpdateService` checks `latest.json` in the newest GitHub release on start and once a day; the user decides when to install. The plugin installs every bundle except the RPM: `rpm_update.rs` does that, because rpm 6 refuses packages without a GPG signature. `AppUpdater` picks the path with `getBundleType()`. CI builds with `src-tauri/tauri.release.conf.json`, which signs the bundles with the `TAURI_SIGNING_PRIVATE_KEY` secret, and `scripts/latest-json.mjs` writes the manifest. The public key in `tauri.conf.json` must never change: installed apps only accept updates signed with its pair. An update restart is not a crash, so `takeUpdateRestart()` skips crash recovery and the running session goes on.

## Jira

The Timesheet page (`ui/components/Timesheet/`) is one table of tickets by days (Day, Week or Month), read from Jira with `JiraClient.getReport`; a cell is saved to Jira as soon as it is left. `domain/timesheet/Grid.ts` builds the table and turns sessions into suggestions, shown faded until sent; `TimesheetService` writes them, `JiraClient` talks to the REST API through the `jira_request` command. The API token stays in Rust (`jira.rs`, system credential store) and is never returned to the webview. Jira is the source of truth: every write first reads the ticket's worklogs for that day and refuses if they changed since the table loaded (`ChangedInJiraError`). Sent tracked time is matched through the `worklogs` table, whose `source` (`ticket:KEY`, `task:label`) must stay stable. Emptying a cell deletes its worklogs, with an undo. Design: `docs/superpowers/specs/2026-12-29-timesheet-design.md`.

## Rust Side

`src-tauri/src/main.rs` is intentionally minimal: single-instance plugin, SQL plugin init, tray icon builder, and the `CloseRequested` intercept. `jira.rs` holds the Jira credentials and HTTP proxy, and `rpm_update.rs` installs RPM updates. All business logic lives in TypeScript.

## Platforms

`tauri` in `Cargo.lock` and `@tauri-apps/api` must share the same major/minor version (plugins too), or the release build stops. After updating npm packages, run `cargo update` as well.

Windows (NSIS/MSI), Fedora (RPM) and Debian/Ubuntu (DEB) are all release targets, built in `.github/workflows/release.yml`. On Linux, `keyring` uses the Secret Service, the tray uses libayatana-appindicator (no tooltips, and any click opens the menu), and `main.rs` sets `WEBKIT_DISABLE_DMABUF_RENDERER=1` to avoid a blank window under Wayland. Keep platform code behind `cfg(target_os = ...)`.
