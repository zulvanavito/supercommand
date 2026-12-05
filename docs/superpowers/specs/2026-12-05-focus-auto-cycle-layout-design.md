# Focus Auto-Cycle, Custom Presets, and Multi-Layout Design

Date: 2026-12-05
Status: Approved

## 1. Intent & Why

The user's real focus rhythm is a 4-session deep work cycle:

`Focus (50m) -> Short Break (10m) -> Focus (50m) -> Short Break (10m) -> Focus (50m) -> Short Break (10m) -> Focus (50m) -> Long Break (30m)`

After the Long Break finishes, the full cycle should stop cleanly instead of continuing unattended or requiring manual clicks between every phase.

Currently, Super Command's Focus Timer (`src-tauri/src/services/focus_timer.rs` and `src/views/FocusView.tsx`) has three gaps:
1. **Rigid cycle rules**: Break durations are hardcoded constants (`5m` short break, `15m` long break), Long Break is always triggered every 4 sessions, and there is no saved cycle preset model.
2. **Half-automatic transitions**: `auto_start_break` only auto-starts Break after Focus; when Break finishes, the timer always pauses before the next Focus session.
3. **Design system drift in `FocusView`**: `.focus-tabs` and `.focus-mode-switch` use bespoke `--bg-deep` containers instead of `.segmented-control`; break styles hardcode dark-only colors (`#162e26`, `#0b1f18`) that clash with Light Mode; border radii vary across cards (`14px`, `12px`, `10px`, `999px`); empty Stats history does not use `<EmptyState />`; and UI labels mix English and Indonesian.

## 2. Goals, Non-Goals, & Anti-Goals

### Goals
1. **Built-in & Multi-Preset Named Cycles**:
   - Provide three immutable built-in presets (`isBuiltin: true`):
     - `deep-work` — **Deep Work** (default active cycle): `50m` Focus / `10m` Short Break / `30m` Long Break / `4` sessions
     - `pomodoro` — **Pomodoro**: `25m` Focus / `5m` Short Break / `15m` Long Break / `4` sessions
     - `sprint` — **Sprint**: `15m` Focus / `3m` Short Break / `10m` Long Break / `4` sessions
   - Support creating, editing, and deleting named custom cycle presets persisted in SQLite (`focus_cycles`), with validation:
     - `name`: trimmed 1..=40 characters (non-empty)
     - `focusMins`: `1..=180`
     - `shortBreakMins`: `1..=60`
     - `longBreakMins`: `1..=120`
     - `sessionsBeforeLongBreak`: `1..=12`
   - Deleting the currently active custom preset automatically falls back to `deep-work` and resets an idle/stopped cycle cleanly to `deep-work`.

2. **Full 1-Cycle Auto Engine**:
   - When `autoCycle` is enabled (`true`, default for new setups):
     - Completing Focus `k < N` transitions to `short_break` (`shortBreakMins`) with `isRunning = true`.
     - Completing `short_break` advances `cycleSession` (`k + 1`) and transitions to `focus` (`focusMins`) with `isRunning = true`.
     - Completing Focus `N` transitions to `long_break` (`longBreakMins`) with `isRunning = true`.
     - Special case `sessionsBeforeLongBreak == 1`: Focus `1 -> long_break -> idle`.
     - Completing `long_break` ends the cycle cleanly: `phase = "idle"`, `isRunning = false`, `cycleSession = 1`, `remainingSecs = activeCycle.focusMins * 60`, `totalSecs = activeCycle.focusMins * 60`, and `cycleCompleted = true`.
   - When `autoCycle` is disabled (`false`):
     - Follows the exact same active preset durations and `cycleSession` progression, but pauses (`isRunning = false`) at each phase boundary (`short_break`, `long_break`, `focus`, and `idle` after `long_break`).
   - Phase transition notifications (`play_notification_beep()` + bringing launcher to `focus` view) continue to trigger whenever `finished == true`.
   - **Manual actions & mid-cycle edge cases**:
     - **Skip (`skip_focus_phase`)**: Advances immediately to the next phase in the cycle sequence without recording an incomplete Focus session into `focus_sessions`. Disabled/no-op while `phase === "idle"`. If `autoCycle` is `true` and the timer was running, the next phase starts running (unless skipping `long_break`, which finishes the cycle into `idle` with `cycleCompleted = true`). If paused, the next phase stays paused.
     - **Reset (`reset_focus_timer`)**: Returns to `idle`, `cycleSession = 1`, `cycleCompleted = false`, with `remainingSecs` and `totalSecs` set to `activeCycle.focusMins * 60`.
     - **Select Active Cycle (`select_focus_cycle`)**: Persists `active_focus_cycle_id`, resets the timer to `idle` at `cycleSession = 1` with the newly selected cycle's Focus duration (prevents mid-cycle duration mismatch). *(Call #1)*
     - **Delete Active Custom Cycle (`delete_focus_cycle`)**: Rejects built-in IDs. If deleting the currently active custom cycle (whether `idle`, running, or paused), falls back `active_focus_cycle_id` to `"deep-work"`, resets timer state to `idle` (`cycleSession = 1`, `cycleCompleted = false`, Deep Work focus duration), and emits `focus-timer-updated`. *(Call #6)*
     - **Edit Active Custom Cycle (`save_focus_cycle`)**: Updates SQLite and refreshes `active_cycle`. If `phase === "idle"`, immediately updates `remainingSecs`, `totalSecs`, `cycleName`, `cycleTotalSessions`, and `nextPhase`. If `phase !== "idle"`, keeps the current phase countdown running/paused undisturbed, updates `cycleName`/`cycleTotalSessions`, clamps `cycleSession` to `1..=new_N`, and uses the updated durations from the next phase transition onward. *(Call #6)*
     - **Manual Mode Switch (`Focus | Short Break | Long Break`)**: Starts the chosen phase using the active cycle's configured duration for that phase while keeping `cycleSession` within `1..=N` and clearing `cycleCompleted`. An internal `advanceSessionAfterBreak: bool` flag ensures `cycleSession` only increments (`(cycleSession + 1).min(N)`) when `short_break` followed a completed/skipped `focus` session—so manually starting `Short Break` from `idle` or on `Session N/N` returns cleanly to `focus` at the same `cycleSession` without skipping Session 1 or exceeding `N`. *(Call #7)*
     - **Quick Focus Override (Option 2)**: Retains one-off quick focus duration chips (`15m`, `25m`, `45m`, `60m`, and `Custom` `1..=240` mins) that invoke `start_focus_timer("focus", Some(secs), label)` to run a single Focus session with an ad-hoc duration **without mutating** the saved cycle preset in SQLite:
       - When an overridden Focus session completes naturally (`00:00`), the actual overridden `totalSecs` is recorded into `focus_sessions`, then the timer advances into the active cycle's break (`short_break` or `long_break`).
       - The next Focus session (after break) and `reset_focus_timer` always revert cleanly to `activeCycle.focusMins * 60` (`idle` at `cycleSession = 1` on reset).
       - In **Timeline** layout, the currently active Focus segment uses the actual override minute weight (`totalSecs / 60`) while running/paused. In **Zen** layout, Quick Override controls live inside the setup card (`idle` / opened setup panel) and stay hidden during active Zen countdown.
       - Existing `save_last_focus_secs` / `load_last_focus_secs` helpers in `db/mod.rs` remain intact for database/test backward compatibility, while app startup restores the Focus timer using the `focus_mins * 60` of `active_focus_cycle_id` (`deep-work` defaults to `3000s`).

3. **Three Switchable Focus Design Layouts (`760×520`)**:
   - Controlled by `AppSettings.focusLayout`: `"sidebar" | "timeline" | "zen"`, defaulting to `"sidebar"`.
   - Switching layout preserves live timer state (`FocusTimerStatus`), task label, and active cycle without resetting the countdown.
   - Layout switcher is accessible in **two places**:
     1. Compact icon-only `.segmented-control` switcher (`Sidebar | Timeline | Zen`, with `aria-label` & tooltip) in `FocusView` header alongside the primary view tabs (`Timer | Stats` for Sidebar & Zen, `Timer | Cycles | Stats` for Timeline) and compact session badge, sized to fit `760px` at `16px` font without wrapping or overflow. Clicking any layout's `Daily Goal` summary card/strip also jumps straight to `Stats`. *(Call #2 & #8)*
     2. `Focus Layout` selector (`CustomSelect`) in `SettingsView -> Appearance`.
   - Layout definitions:
     - **Sidebar (default)**: Header shows `Timer | Stats` `.segmented-control`. Left sidebar (`~216px`, `var(--bg-sidebar)`) following the `SettingsView`/`NotesView` pattern lists Built-in & Custom cycles, `+` button to create a custom cycle, edit/delete actions on custom items, `Auto Cycle` toggle, and compact `Daily Goal` progress. Right main canvas shows the progress ring, phase pill + `Session X / N`, next-phase preview (`Next: Short Break 10m` or `Cycle Complete`), task label input, `Start/Pause`, `Skip`, `Reset` controls, and `.segmented-control` for manual mode override (`Focus | Short | Long`). Custom cycle creation/editing opens an inline card/drawer in the right pane or sidebar without overflowing `760×520`.
     - **Timeline**: Header shows `Timer | Cycles | Stats` `.segmented-control`. Inside `Timer`: top bar with cycle `CustomSelect` + `Auto Cycle` toggle; proportional **Cycle Timeline bar** (`2N` segments sized relatively to minute weights, highlighting completed, active fill %, and upcoming phases including Long Break); centered large tabular clock + `Session X / N` + task input + `Start/Pause`, `Skip`, `Reset` + `.segmented-control` manual mode switch (`Focus | Short | Long`); and slim `Daily Goal` strip at the bottom. Inside `Cycles`: full list + editor for creating, editing, and deleting named custom cycles. *(Call #7)*
     - **Zen**: Header shows `Timer | Stats` `.segmented-control`. Adaptive 2-state layout:
       - While `phase === "idle"` (or when the user toggles inline setup open): centered setup card with cycle `CustomSelect`, compact custom cycle CRUD trigger/form, `Auto Cycle` toggle, task input, `Start Cycle` primary CTA, and compact `Daily Goal` summary.
       - While running/paused (`phase !== "idle"`): collapses setup chrome and omits manual phase buttons to show only phase pill + `Session X / N`, large clock, task label, minimalist cycle dot stepper + next-phase indicator, `Pause/Resume`, `Skip`, `Reset`, and a subtle button to reopen setup/adjustments. *(Call #7)*

4. **Design System Uniformity**:
   - Replace `.focus-tabs` and `.focus-mode-switch` with standard `.segmented-control` / `.segmented-btn`.
   - Replace hardcoded `#162e26` / `#0b1f18` break colors with theme-adaptive `color-mix(in srgb, #10b981 ..., ...)` tokens that maintain contrast in both Light and Dark themes.
   - Standardize card radii (`10–12px`), controls/inputs (`--radius-item` / `8px`), `<CustomSelect />`, and `<EmptyState />` for empty session history in `Stats`.
   - Unify UI copy to concise English matching the rest of Super Command (`Focus Timer`, `Cycles`, `Auto Cycle`, `Daily Goal`, `Completed Sessions`, `Skip`, `Reset`). *(Marked below as our call.)*
   - Include cycle progress in ambient indicators: Root footer / searchbar pill and system tray tooltip show `Focus 2/4 · 49:12` when `cycleTotalSessions > 1` (or `Short Break 2/4 · 09:45`).

### Non-Goals
- Heterogeneous durations within a single cycle (e.g., Focus #1 = 50m and Focus #3 = 10m in the same cycle).
- Endless auto-looping after Long Break completes.
- Cloud sync or importing/exporting cycle JSON files.
- Changing the launcher window dimensions (`760×520`).

### Anti-Goals
- Content overflow, clipped buttons, or unexpected scrollbars inside `760×520` at `fontSize = 16` or `uiDensity = "compact"`.
- Duplicating timer countdown logic or preset state across the three UI layouts.
- Breaking existing `focus_sessions` history rows or failing to deserialize older SQLite `settings` records.

## 3. Approaches Considered

| Approach | Summary | Trade-offs | Decision |
| --- | --- | --- | --- |
| **A. Built-ins + 1 Inline Custom Slot** | Store a single custom tuple in `AppSettings`. | Minimal UI, but prevents saving distinct routines (e.g., Study vs. Coding). | Dropped |
| **B. Built-ins + Multi-Preset Named Custom Cycles (SQLite)** | Persist custom cycles in a dedicated `focus_cycles` table; expose built-ins + customs across all 3 Focus layouts. | Adds CRUD table & 3 commands, cleanly unlocks Sidebar & Timeline Cycles workflows and future extensibility. | **Selected** |
| **C. Configure Cycles in Settings Only** | Put all cycle duration editors in `SettingsView`, keep `FocusView` display-only. | Forces tab/view switching whenever tweaking a cycle before starting. | Dropped |

## 4. Architecture & Data Contracts

### Data Models (`src-tauri/src/models.rs` & `src/types.ts`)

```rust
pub struct FocusCyclePreset {
    pub id: String,
    pub name: String,
    pub focus_mins: u32,
    pub short_break_mins: u32,
    pub long_break_mins: u32,
    pub sessions_before_long_break: u32,
    pub is_builtin: bool,
    pub created_at: i64,
    pub updated_at: i64,
}
```

Updated `FocusTimerStatus`:
- Existing fields preserved: `phase`, `remainingSecs`, `totalSecs`, `isRunning`, `label`, `completedSessions` (today's lifetime count / session count).
- New fields:
  - `cycleId: string` — active preset id (default `"deep-work"`)
  - `cycleName: string` — active preset display name
  - `cycleSession: number` — `1..=cycleTotalSessions` (current focus session index within the cycle)
  - `cycleTotalSessions: number` — `sessionsBeforeLongBreak` of the active cycle
  - `nextPhase: "focus" | "short_break" | "long_break" | "complete"` — computed next step
  - `nextPhaseSecs: number` — duration of next step in seconds (`0` when `nextPhase === "complete"`)
  - `cycleCompleted: boolean` — `true` right after Long Break finishes (or is skipped) until next start/reset/select

Updated `AppSettings`:
- `focus_layout` / `focusLayout`: `"sidebar" | "timeline" | "zen"` (`#[serde(default = "default_focus_layout")]` -> `"sidebar"`)
- `active_focus_cycle_id` / `activeFocusCycleId`: `String` (`#[serde(default = "default_active_focus_cycle_id")]` -> `"deep-work"`)
- `auto_cycle` / `autoCycle`: `bool` (`#[serde(default = "default_auto_cycle")]` -> `true`)
- Keep `auto_start_break` deserializable/compatible during DB load: read `"focus.auto_cycle"` first, else fall back to `"focus.auto_start_break"`, else default `true`. Sync `auto_start_break` and `auto_cycle` safely in TypeScript/Rust during migration so existing tests/callers do not break.

### SQLite Schema (`src-tauri/src/db/mod.rs`)

New table created in `Database::migrate()`:

```sql
CREATE TABLE IF NOT EXISTS focus_cycles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    focus_mins INTEGER NOT NULL,
    short_break_mins INTEGER NOT NULL,
    long_break_mins INTEGER NOT NULL,
    sessions_before_long_break INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
```

- Built-in presets (`deep-work`, `pomodoro`, `sprint`) are defined canonically in Rust and prepended in `list_focus_cycles()` before custom rows ordered by `updated_at DESC`.
- Saving a custom preset (`save_focus_cycle`) enforces validation and rejects attempts to overwrite built-in IDs.
- Deleting (`delete_focus_cycle`) rejects built-in IDs and returns the updated preset list.
- Settings keys persisted in `settings`: `"focus.layout"`, `"focus.active_cycle_id"`, `"focus.auto_cycle"` (plus writing `"focus.auto_start_break"` consistently if retained).

### Tauri Commands (`src-tauri/src/lib.rs` & `src/api/tauri.ts`)

- `list_focus_cycles() -> Vec<FocusCyclePreset>`
- `save_focus_cycle(id: Option<String>, name: String, focus_mins: u32, short_break_mins: u32, long_break_mins: u32, sessions_before_long_break: u32) -> FocusCyclePreset`
- `delete_focus_cycle(id: String) -> FocusTimerStatus` (or returns updated `{ cycles, status }` / emits updates — builder may return `FocusTimerStatus` or trigger reload; prefer updating active cycle to `"deep-work"` if deleted was active and emitting `focus-timer-updated`).
- `select_focus_cycle(cycle_id: String) -> FocusTimerStatus` (persists `focus.active_cycle_id`, resets timer state to `idle` with the selected preset).
- `skip_focus_phase() -> FocusTimerStatus` (advances phase using cycle rules, updates UI & tray tooltip).
- Existing commands updated to use the active preset:
  - `start_focus_timer(phase, duration_secs?, label?)`: when `duration_secs` is `None`, uses the active cycle's duration for `phase` rather than static constants.
  - `toggle_focus_timer()`: when `idle`, starts `"focus"` at `cycleSession = 1` using active cycle's `focus_mins * 60` (and clears `cycleCompleted`).
  - `reset_focus_timer()`: resets to `idle`, `cycleSession = 1`, `cycleCompleted = false`, active cycle's `focus_mins * 60`.
  - `update_settings(settings)`: syncs `auto_cycle` (and active cycle if `activeFocusCycleId` changed) into `AppState.focus_timer`.

## 5. Decisions Breakdown

### Decided by User
- Core default rhythm: **Deep Work** (`50m` Focus / `10m` Short Break / `30m` Long Break / `4` sessions).
- Auto behavior: Full automatic transition through **1 complete cycle** with notification sounds, stopping cleanly after Long Break finishes.
- Built-in presets: `Deep Work (50/10/30 ×4)`, `Pomodoro (25/5/15 ×4)`, `Sprint (15/3/10 ×4)`.
- Custom cycles: Named multi-preset custom cycles persisted locally.
- Quick Focus Override: Retaining one-off `15m | 25m | 45m | 60m | Custom` focus duration chips without mutating saved cycle presets.
- Layout architecture: 3 selectable Focus layouts (`Sidebar`, `Timeline`, `Zen`) with **`Sidebar` as default**.
- Design system polish across `FocusView` to match the rest of Super Command.

### Calls / Defaults Proposed by Assistant (Reviewable)
1. **Switching active cycle resets an active/idle timer to `idle` Session `1/N`**: Keeps `remainingSecs`, `cycleSession`, and `nextPhase` deterministic instead of splicing two different cycles mid-run.
2. **Layout switcher lives in BOTH `FocusView` header (icon-only `.segmented-control`) AND `Settings -> Appearance`**: Quick switching while using Focus + discoverability inside Appearance settings without crowding the `760px` header.
3. **`autoCycle` defaults to `true` for fresh installs**, while existing users who already saved `focus.auto_start_break` preserve their stored boolean on first load.
4. **Uniform English UI labels in `FocusView`** (`Focus Timer`, `Cycles`, `Auto Cycle`, `Daily Goal`, `Completed Sessions`, `Skip`) instead of mixed English/Indonesian, matching `TasksView`, `NotesView`, `SettingsView`, and `HelpView`.
5. **Skipping a phase does not log an incomplete Focus session** to `focus_sessions` / Daily Goal; only natural completion (`00:00`) records stats.
6. **Deleting active custom cycle falls back to `deep-work` and resets to `idle`; editing active custom cycle applies non-destructively** (updates immediately if `idle`, or finishes the current countdown and clamps `cycleSession <= new_N` if running/paused).
7. **Manual Mode Switch (`Focus | Short | Long`) is boundary-safe and scoped to `Sidebar` & `Timeline`**: Uses `advanceSessionAfterBreak` so manual breaks do not skip Session 1 or overflow `N`; `Zen` active view omits manual phase buttons to preserve minimal focus UI.
8. **`Stats` access in `Sidebar` and `Zen` keeps the `Timer | Stats` header `.segmented-control`**, plus clicking `Daily Goal` jumps to `Stats` (matching existing behavior).

### Left to Builder / Implementation Plan
- Exact React sub-component decomposition (`src/components/focus/...` or helper components inside `src/views/FocusView.tsx`).
- Exact CSS proportions, `lucide-react` icon choices, and responsive tightening within `760×520` under `compact` density and `16px` font size.
- Unit tests (`focus_timer.rs`, `db/mod.rs`, `App.test.tsx`) covering cycle transitions, `sessions_before_long_break = 1` edge case, persistence roundtrips, all 3 layouts, and theme consistency.
