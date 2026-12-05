# Focus Auto-Cycle, Custom Presets & Multi-Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add full 1-cycle Focus automation, named custom cycle presets in SQLite, Quick Focus Override preservation, three switchable Focus layouts (`Sidebar` default, `Timeline`, `Zen`), and design-system uniformity across `FocusView`.

**Architecture:** `FocusCyclePreset` and an upgraded `FocusTimerState` cycle state machine live in Rust (`models.rs`, `services/focus_timer.rs`) backed by a SQLite `focus_cycles` table (`db/mod.rs`) and Tauri commands (`lib.rs`). On the frontend, shared state, Quick Override controls, and custom cycle CRUD components power three interchangeable `FocusView` layout shells (`sidebar`, `timeline`, `zen`) styled with theme-adaptive CSS tokens and Super Command's standard components.

**Tech Stack:** Rust + Tauri v2 + `rusqlite` + `serde`, React 18 + TypeScript + `lucide-react` + Vitest (`@testing-library/react`).

**Spec:** `docs/superpowers/specs/2026-12-05-focus-auto-cycle-layout-design.md`

## Global Constraints

- Window size is fixed at `760×520`; no layout may overflow or clip interactive controls at `fontSize: 16` or `uiDensity: "compact"`.
- Follow `AGENTS.md`: never stop `super-command.exe` without filtering `$_.Path -like "D:\01 Projects\rea-raycast\*"`.
- Rust test command (PowerShell): `$env:Path = "C:\Users\shawn\.cargo\bin;$env:Path"; $env:CARGO_NET_OFFLINE = "true"; cargo test --manifest-path src-tauri/Cargo.toml`
- Frontend verification commands: `pnpm typecheck` and `pnpm exec vitest run`
- Built-in immutable cycles (`is_builtin = true`):
  - `deep-work` ("Deep Work", default): `50m` focus / `10m` short break / `30m` long break / `4` sessions
  - `pomodoro` ("Pomodoro"): `25m` focus / `5m` short break / `15m` long break / `4` sessions
  - `sprint` ("Sprint"): `15m` focus / `3m` short break / `10m` long break / `4` sessions
- Custom preset validation bounds: `name` trimmed `1..=40` chars, `focus_mins` `1..=180`, `short_break_mins` `1..=60`, `long_break_mins` `1..=120`, `sessions_before_long_break` `1..=12`.
- Break styling must use theme-adaptive `color-mix(...)` tokens (no hardcoded dark hex `#162e26` or `#0b1f18`).
- Reuse standard `.segmented-control` / `.segmented-btn`, `<CustomSelect />`, and `<EmptyState />`; keep all `FocusView` UI copy in concise, uniform English (`Focus Timer`, `Cycles`, `Auto Cycle`, `Daily Goal`, `Completed Sessions`, `Skip`, `Reset`).

## Review Focus

- `sessions_before_long_break == 1`: Focus 1 must transition directly to `long_break` (skipping `short_break`), then stop at `idle` with `cycle_completed = true` after `long_break` — pinned by Task 1 (`single_session_cycle_skips_short_break_and_completes_after_long_break`).
- Manual `Short Break` started from `idle` (`cycle_session = 1`) or at `Session N/N`: completing the manual break must return to `focus` at the same `cycle_session` without skipping Session 1 or overflowing past `N` — pinned by Task 1 (`manual_short_break_at_boundaries_preserves_cycle_session`).
- Quick Focus Override (`start_focus_timer("focus", Some(secs), ...)` mid-cycle): completing the overridden Focus must log the overridden duration, advance to the active cycle's Break, and revert the subsequent Focus session (and `reset()`) back to `active_cycle.focus_mins * 60` — pinned by Task 1 (`quick_override_logs_actual_duration_then_reverts_to_cycle_focus`).
- Legacy SQLite settings migration (`focus.auto_start_break = false` without `focus.auto_cycle`): must preserve `false` rather than overwriting with fresh-install default `true`, while fresh DBs load `auto_cycle = true` — pinned by Task 2 (`migrates_legacy_auto_start_break_and_defaults_fresh_auto_cycle_true`).
- Built-in preset protection and deleting the active custom preset while running/paused: mutating or deleting built-ins must return `Err`, and deleting the active custom cycle mid-run must fall back `active_focus_cycle_id` to `"deep-work"` and reset the timer to `idle` — pinned by Task 2 (`focus_cycles_crud_protects_builtins_and_validates_bounds`) and Task 2 (`delete_active_cycle_resets_to_deep_work`).

---

### Task 1: Rust Cycle Models & `FocusTimerState` Engine

**Files:**
- Modify: `src-tauri/src/models.rs:88-199`
- Modify: `src-tauri/src/services/focus_timer.rs:1-316`
- Modify: `src-tauri/src/db/mod.rs:1895-1914` (minimal test struct initializer update so workspace Cargo compiles)
- Modify: `src-tauri/src/lib.rs:977-991,1195-1300` (minimal call-site adjustment to `start_focus_timer` & `FocusTimerState::restored` so Cargo builds cleanly; full DB persistence & commands follow in Task 2)
- Test: `src-tauri/src/services/focus_timer.rs` (`mod tests`)

**Interfaces:**
- Produces in `src-tauri/src/models.rs`:
  - `FocusCyclePreset { id: String, name: String, focus_mins: u32, short_break_mins: u32, long_break_mins: u32, sessions_before_long_break: u32, is_builtin: bool, created_at: i64, updated_at: i64 }` (`#[serde(rename_all = "camelCase")]`)
  - `FocusTimerStatus` additions (`#[serde(rename_all = "camelCase")]`): `cycle_id: String`, `cycle_name: String`, `cycle_session: u32`, `cycle_total_sessions: u32`, `next_phase: String` (`"focus" | "short_break" | "long_break" | "complete"`), `next_phase_secs: u64`, `cycle_completed: bool`
  - `AppSettings` additions (`#[serde(default = ...)]`): `focus_layout: String` (`"sidebar"`), `active_focus_cycle_id: String` (`"deep-work"`), `auto_cycle: bool` (`true`), keeping `auto_start_break: bool`
- Produces in `src-tauri/src/services/focus_timer.rs`:
  - `pub const DEFAULT_CYCLE_ID: &str = "deep-work";`
  - `pub fn builtin_focus_cycles() -> Vec<FocusCyclePreset>`
  - `pub fn find_builtin_focus_cycle(id: &str) -> Option<FocusCyclePreset>`
  - `pub fn validate_cycle_input(name: &str, focus_mins: u32, short_break_mins: u32, long_break_mins: u32, sessions: u32) -> Result<String, String>`
  - `FocusTimerState::restored(completed_sessions: u32, cycle: FocusCyclePreset, auto_cycle: bool) -> Self`
  - `FocusTimerState::select_cycle(&mut self, cycle: FocusCyclePreset) -> FocusTimerStatus`
  - `FocusTimerState::refresh_active_cycle(&mut self, cycle: FocusCyclePreset)` (updates live preset non-destructively when edited, clamping `cycle_session <= cycle.sessions_before_long_break`)
  - `FocusTimerState::skip_phase(&mut self) -> FocusTimerStatus`
  - `FocusTimerState::start(&mut self, phase: &str, duration_secs: Option<u64>, label: Option<String>) -> FocusTimerStatus`
  - `FocusTimerState::toggle_pause(&mut self) -> FocusTimerStatus`
  - `FocusTimerState::reset(&mut self) -> FocusTimerStatus`
  - `FocusTimerState::tick_detailed(&mut self) -> Option<FocusTickOutcome>`

- [ ] **Step 1: Write failing unit tests in `src-tauri/src/services/focus_timer.rs`**

Replace existing unit tests in `src-tauri/src/services/focus_timer.rs` with updated tests covering the new cycle contract and the Review Focus cases:
  - `deep_work_default_cycle_auto_advances_4_sessions_and_stops_after_long_break`: verifies `deep-work` defaults (`50/10/30 ×4`), `auto_cycle = true` auto-transitions `focus 1 -> short_break 1 -> focus 2 -> short_break 2 -> focus 3 -> short_break 3 -> focus 4 -> long_break -> idle` with `cycle_completed == true`, `cycle_session == 1`, `is_running == false`, and `completed_sessions == 4`.
  - `auto_cycle_disabled_pauses_at_every_phase_boundary`: verifies `auto_cycle = false` still advances phases and `cycle_session` along the active cycle, setting `is_running == false` on each transition.
  - `single_session_cycle_skips_short_break_and_completes_after_long_break`: custom cycle with `sessions_before_long_break: 1` transitions `focus (1/1) -> long_break (1/1, next_phase == "complete") -> idle (cycle_completed == true)`.
  - `manual_short_break_at_boundaries_preserves_cycle_session`: manually calling `start("short_break", ...)` from `idle` (`cycle_session == 1`) completes back to `focus` at `cycle_session == 1`; manually starting `short_break` while `cycle_session == N` (`N = 4`) completes back to `focus` at `cycle_session == 4` (never `5`).
  - `quick_override_logs_actual_duration_then_reverts_to_cycle_focus`: calling `start("focus", Some(3), Some("Quick"))` with `deep-work` emits `completed_focus == Some(("Quick", 3))`, moves to `short_break` (`600s`), and subsequent `focus` and `reset()` use `3000s` (`50m`).
  - `skip_phase_advances_without_logging_and_updates_tray_tooltip`: calling `skip_phase()` from `idle` stays `idle`; from running `focus` moves to `short_break` running without returning `completed_focus`; from paused stays paused; skipping `long_break` ends in `idle` with `cycle_completed = true`; `tray_tooltip()` includes `"Focus 2/4"` when `cycle_total_sessions > 1`.
  - `refresh_active_cycle_clamps_session_when_shrinking_total_sessions`: shrinking `sessions_before_long_break` from `4` to `2` while on `cycle_session == 4` clamps `cycle_session` to `2` without interrupting countdown.

- [ ] **Step 2: Run tests to verify failure**

Run:
```powershell
$env:Path = "C:\Users\shawn\.cargo\bin;$env:Path"; $env:CARGO_NET_OFFLINE = "true"; cargo test --manifest-path src-tauri/Cargo.toml focus_timer
```
Expected: FAIL to compile because `FocusCyclePreset`, `FocusTimerState::select_cycle`, `skip_phase`, and new `FocusTimerStatus` fields do not exist yet.

- [ ] **Step 3: Update `src-tauri/src/models.rs` types and serde defaults**

Add `FocusCyclePreset`, expand `FocusTimerStatus` with `cycle_id`, `cycle_name`, `cycle_session`, `cycle_total_sessions`, `next_phase`, `next_phase_secs`, `cycle_completed`, and add `focus_layout` (`"sidebar"`), `active_focus_cycle_id` (`"deep-work"`), and `auto_cycle` (`true`) with `#[serde(default = ...)]` helpers on `AppSettings`. Update `src-tauri/src/db/mod.rs:1895-1914` struct literal `settings_roundtrip_persists_all_fields` to supply the new `AppSettings` fields so `cargo test` compiles cleanly in Task 1.

- [ ] **Step 4: Implement cycle engine in `src-tauri/src/services/focus_timer.rs` and update minimal caller in `src-tauri/src/lib.rs`**

Implement:
- `builtin_focus_cycles()` (`deep-work` 50/10/30 ×4, `pomodoro` 25/5/15 ×4, `sprint` 15/3/10 ×4), `find_builtin_focus_cycle(id)`, and `validate_cycle_input(...)`.
- `FocusTimerState` storing `active_cycle: FocusCyclePreset`, `cycle_session: u32`, `cycle_completed: bool`, `auto_cycle: bool`, and `advance_session_after_break: bool`.
- Deterministic transition helpers (`advance_from_focus`, `advance_from_break`, `compute_next_step`) shared cleanly between `tick_detailed()` and `skip_phase()` so completion and skipping never drift.
- Ensure `start("focus", None, ...)` uses `active_cycle.focus_mins * 60` and clears `cycle_completed`, `start("short_break" | "long_break", None, ...)` sets `advance_session_after_break = false`, `tick_detailed()` logs `completed_focus` ONLY on natural `focus -> 0`, and `restored(...)` / `lib.rs` startup initializes with the `deep-work` fallback until Task 2 wires SQLite cycle loading.

- [ ] **Step 5: Run `focus_timer` unit tests and full Cargo compilation check**

Run:
```powershell
$env:Path = "C:\Users\shawn\.cargo\bin;$env:Path"; $env:CARGO_NET_OFFLINE = "true"; cargo test --manifest-path src-tauri/Cargo.toml focus_timer
```
Expected: PASS — all `focus_timer::tests` green and binary compiles cleanly.

- [ ] **Step 6: Commit**

```powershell
git add src-tauri/src/models.rs src-tauri/src/services/focus_timer.rs src-tauri/src/db/mod.rs src-tauri/src/lib.rs
git commit -m "feat(focus): add cycle presets and full auto-cycle state machine"
```

---

### Task 2: SQLite `focus_cycles` CRUD, Settings Migration & Tauri Commands

**Files:**
- Modify: `src-tauri/src/db/mod.rs` (`migrate()`, `load_settings()`, `save_settings()`, `focus_cycles` methods, tests)
- Modify: `src-tauri/src/lib.rs` (5 new Tauri commands + update `start_focus_timer`, `toggle_focus_timer`, `reset_focus_timer`, `update_settings`, startup restoration, and `invoke_handler!`)
- Test: `src-tauri/src/db/mod.rs` (`mod tests`), `src-tauri/src/lib.rs` (`mod tests`)

**Interfaces:**
- Consumes from Task 1: `FocusCyclePreset`, `FocusTimerStatus`, `AppSettings`, `focus_timer::builtin_focus_cycles`, `focus_timer::find_builtin_focus_cycle`, `focus_timer::validate_cycle_input`, `focus_timer::DEFAULT_CYCLE_ID`, `FocusTimerState::{select_cycle, refresh_active_cycle, skip_phase}`
- Produces in `src-tauri/src/db/mod.rs`:
  - Table `focus_cycles(id, name, focus_mins, short_break_mins, long_break_mins, sessions_before_long_break, created_at, updated_at)`
  - `pub fn list_focus_cycles(&self) -> Result<Vec<FocusCyclePreset>, String>`
  - `pub fn get_focus_cycle(&self, id: &str) -> Result<Option<FocusCyclePreset>, String>`
  - `pub fn save_focus_cycle(&self, id: Option<&str>, name: &str, focus_mins: u32, short_break_mins: u32, long_break_mins: u32, sessions_before_long_break: u32, now_ts: i64) -> Result<FocusCyclePreset, String>`
  - `pub fn delete_focus_cycle(&self, id: &str) -> Result<bool, String>`
- Produces Tauri commands in `src-tauri/src/lib.rs`:
  - `list_focus_cycles() -> Result<Vec<FocusCyclePreset>, String>`
  - `save_focus_cycle(app, state, id: Option<String>, name: String, focus_mins: u32, short_break_mins: u32, long_break_mins: u32, sessions_before_long_break: u32) -> Result<FocusCyclePreset, String>`
  - `delete_focus_cycle(app, state, id: String) -> Result<FocusTimerStatus, String>`
  - `select_focus_cycle(app, state, cycle_id: String) -> Result<FocusTimerStatus, String>`
  - `skip_focus_phase(app, state) -> Result<FocusTimerStatus, String>`

- [ ] **Step 1: Write failing database and command tests in `src-tauri/src/db/mod.rs` and `src-tauri/src/lib.rs`**

Add unit tests:
  - In `src-tauri/src/db/mod.rs`:
    - `focus_cycles_crud_protects_builtins_and_validates_bounds`: verifies `list_focus_cycles()` starts with the 3 built-ins (`deep-work` first); `save_focus_cycle` creates custom presets (`is_builtin == false`), rejects empty names or out-of-range durations (`focus_mins = 0` or `> 180`), and rejects built-in ID edits; `delete_focus_cycle` rejects `"deep-work"` / `"pomodoro"` / `"sprint"` and deletes custom rows cleanly.
    - `migrates_legacy_auto_start_break_and_defaults_fresh_auto_cycle_true`: fresh DB `load_settings()` returns `auto_cycle == true`, `focus_layout == "sidebar"`, `active_focus_cycle_id == "deep-work"`; inserting legacy `"focus.auto_start_break" = "false"` without `"focus.auto_cycle"` loads `auto_cycle == false`.
    - Update `settings_roundtrip_persists_all_fields` to test `focus_layout: "timeline"`, `active_focus_cycle_id: "pomodoro"`, and `auto_cycle: false`.
  - In `src-tauri/src/lib.rs`:
    - `delete_active_cycle_resets_to_deep_work` & `edit_active_cycle_refreshes_timer_non_destructively` using pure state helper functions so active-cycle fallback (`deep-work` + `idle`) and mid-run clamping are verified without spawning a Tauri runtime.

- [ ] **Step 2: Run tests to verify failure**

Run:
```powershell
$env:Path = "C:\Users\shawn\.cargo\bin;$env:Path"; $env:CARGO_NET_OFFLINE = "true"; cargo test --manifest-path src-tauri/Cargo.toml focus_cycles
```
Expected: FAIL — `list_focus_cycles` / `save_focus_cycle` / `delete_focus_cycle` not implemented.

- [ ] **Step 3: Implement `focus_cycles` schema, CRUD, and settings persistence in `src-tauri/src/db/mod.rs`**

- Create `focus_cycles` table in `migrate()`.
- Implement `list_focus_cycles`, `get_focus_cycle`, `save_focus_cycle`, and `delete_focus_cycle` using `builtin_focus_cycles()` + SQLite queries (`updated_at DESC`).
- Update `load_settings()` and `save_settings()` for `"focus.layout"` (validating `"sidebar" | "timeline" | "zen"`), `"focus.active_cycle_id"`, and `"focus.auto_cycle"` (falling back to `"focus.auto_start_break"` if `"focus.auto_cycle"` is absent, otherwise defaulting to `true`). Keep `save_last_focus_secs`/`load_last_focus_secs` untouched for backward compatibility.

- [ ] **Step 4: Wire Tauri commands, startup cycle loading, and `update_settings` sync in `src-tauri/src/lib.rs`**

- At startup in `.setup()`, resolve `db.get_focus_cycle(&settings.active_focus_cycle_id)` falling back to `deep-work`, and restore `FocusTimerState::restored(initial_today_sessions, active_cycle, settings.auto_cycle)`.
- Implement `list_focus_cycles`, `save_focus_cycle`, `delete_focus_cycle`, `select_focus_cycle`, and `skip_focus_phase`, register all 5 in `tauri::generate_handler![]`, emit `focus-timer-updated` + update tray tooltip on mutations affecting `focus_timer`.
- Update `update_settings()` to sync `auto_cycle` (and active cycle if `active_focus_cycle_id` changed, resetting idle/changed cycle cleanly and emitting `focus-timer-updated`).
- Note: Keep `start_focus_timer` writing `save_last_focus_secs` only when an explicit `duration_secs` is passed (or safely ignore cycle startups so preset changes drive startup duration).

- [ ] **Step 5: Run full Cargo test suite**

Run:
```powershell
$env:Path = "C:\Users\shawn\.cargo\bin;$env:Path"; $env:CARGO_NET_OFFLINE = "true"; cargo test --manifest-path src-tauri/Cargo.toml
```
Expected: PASS — all Rust unit tests green with 0 warnings/failures.

- [ ] **Step 6: Commit**

```powershell
git add src-tauri/src/db/mod.rs src-tauri/src/lib.rs
git commit -m "feat(focus): persist custom cycles and expose cycle Tauri commands"
```

---

### Task 3: Frontend Types, Tauri API Wrapper, Ambient Cycle Pill & Appearance Settings

**Files:**
- Modify: `src/types.ts:100-170`
- Modify: `src/api/tauri.ts:165-198`
- Modify: `src/views/SettingsView.tsx:45-140,1215-1245`
- Modify: `src/components/CommandPalette.tsx:740-752,1004-1015`
- Modify: `src/App.tsx:260-365,802-820`
- Modify: `src/views/FocusView.tsx:7-16` (additive optional props + export helper `formatFocusCompactBadge(status)` so existing `FocusView` keeps passing while ready for Task 4)
- Modify: `src/App.test.tsx:45-135,818-862,960-975` (update mock defaults + add Settings `Focus Layout` & Root footer `2/4` badge tests; keep `formatFocusCompactBadge` backward-safe when `cycleTotalSessions <= 1` or optional in mock data)

**Interfaces:**
- Consumes from Task 2 Tauri IPC: `list_focus_cycles`, `save_focus_cycle`, `delete_focus_cycle`, `select_focus_cycle`, `skip_focus_phase`, updated `FocusTimerStatus` & `AppSettings`
- Produces in `src/types.ts`:
  - `export type FocusLayoutMode = "sidebar" | "timeline" | "zen" | string;`
  - `export interface FocusCyclePreset { id: string; name: string; focusMins: number; shortBreakMins: number; longBreakMins: number; sessionsBeforeLongBreak: number; isBuiltin: boolean; createdAt: number; updatedAt: number; }`
  - Expanded `FocusTimerStatus` (`cycleId`, `cycleName`, `cycleSession`, `cycleTotalSessions`, `nextPhase`, `nextPhaseSecs`, `cycleCompleted`) and `AppSettings` (`focusLayout: FocusLayoutMode`, `activeFocusCycleId: string`, `autoCycle: boolean`, keeping `autoStartBreak?: boolean` or synchronized boolean)
- Produces in `src/api/tauri.ts`:
  - `listFocusCycles(): Promise<FocusCyclePreset[]>`
  - `saveFocusCycle(input: { id: string | null; name: string; focusMins: number; shortBreakMins: number; longBreakMins: number; sessionsBeforeLongBreak: number }): Promise<FocusCyclePreset>`
  - `deleteFocusCycle(id: string): Promise<FocusTimerStatus>`
  - `selectFocusCycle(cycleId: string): Promise<FocusTimerStatus>`
  - `skipFocusPhase(): Promise<FocusTimerStatus>`
- Produces in `src/views/FocusView.tsx`:
  - Export `formatFocusCompactBadge(status: FocusTimerStatus): string` returning `"Focus 2/4 · 49:12"` when `cycleTotalSessions > 1` (or `"Focus · 49:12"` when `cycleTotalSessions <= 1`), plus `" (Paused)"` suffix when paused.

- [ ] **Step 1: Write failing Vitest assertions in `src/App.test.tsx`**

- Update `src/App.test.tsx` (`baseSettings`, `api.getFocusTimer`, `api.startFocusTimer`, inline test mocks at lines `820-827` and `964-971`) and `src/views/SettingsView.tsx:52` (`DEFAULT_SETTINGS`) with the new cycle fields (`cycleId: "deep-work"`, `cycleName: "Deep Work"`, `cycleSession: 1`, `cycleTotalSessions: 4`, `nextPhase: "short_break"`, `nextPhaseSecs: 600`, `cycleCompleted: false`, `focusLayout: "sidebar"`, `activeFocusCycleId: "deep-work"`, `autoCycle: true`), plus mocks for `listFocusCycles`, `saveFocusCycle`, `deleteFocusCycle`, `selectFocusCycle`, and `skipFocusPhase`.
- Keep `onToggleAutoStartBreak` / `autoCycle` synchronized in `src/App.tsx` (`autoCycle: enabled, autoStartBreak: enabled`) so Task 3 passes all existing tests before Task 4 updates `FocusView`.
- Add test `displays focus cycle progress in Root Search footer and searchbar pill`: verifies `cycleSession: 2, cycleTotalSessions: 4` renders `"Focus 2/4 · 25:00"`.
- Add test `changes Focus Layout from Settings Appearance tab`: navigates to `Settings -> Appearance`, selects `"Timeline"` from `<CustomSelect ariaLabel="Focus Layout" />`, and asserts `api.updateSettings` is called with `focusLayout: "timeline"`.

- [ ] **Step 2: Run Vitest to verify tests fail**

Run:
```powershell
pnpm exec vitest run src/App.test.tsx -t "Settings Appearance tab|Root Search footer"
```
Expected: FAIL — `Focus Layout` select and `Focus 2/4` formatting do not exist yet.

- [ ] **Step 3: Update `src/types.ts`, `src/api/tauri.ts`, `src/views/FocusView.tsx` helper, `src/components/CommandPalette.tsx`, `src/views/SettingsView.tsx`, and `src/App.tsx`**

- Add `FocusLayoutMode`, `FocusCyclePreset`, and extended fields in `src/types.ts` and IPC wrappers in `src/api/tauri.ts`.
- Add `FOCUS_LAYOUT_OPTIONS` (`sidebar`, `timeline`, `zen`) and `<CustomSelect ariaLabel="Focus Layout" variant="settings" ... />` inside `SettingsView` Appearance tab (`src/views/SettingsView.tsx`).
- Use `formatFocusCompactBadge(focusTimer)` in `CommandPalette.tsx` for both `searchbar-focus-status` and `footer-focus-status`.
- Update `App.tsx` to load `listFocusCycles()`, keep `focusCycles` in state, sync `settings.autoCycle` + `settings.focusLayout`, and pass `focusLayout`, `cycles`, `onChangeFocusLayout`, and `onReloadCycles` into `FocusView` (with optional defaults in `FocusView` until Task 4 overhauls `FocusView`).

- [ ] **Step 4: Run `pnpm typecheck` and full `vitest`**

Run:
```powershell
pnpm typecheck; if ($LASTEXITCODE -eq 0) { pnpm exec vitest run }
```
Expected: PASS — `0` TS errors and all Vitest tests pass.

- [ ] **Step 5: Commit**

```powershell
git add src/types.ts src/api/tauri.ts src/views/SettingsView.tsx src/components/CommandPalette.tsx src/App.tsx src/views/FocusView.tsx src/App.test.tsx
git commit -m "feat(focus): add cycle API types, ambient pill, and Focus Layout setting"
```

---

### Task 4: Unified `FocusView` Overhaul (`Sidebar`, `Timeline`, `Zen`, Custom Cycle CRUD & Quick Override)

**Files:**
- Create: `src/components/focus/FocusCycleManager.tsx` (shared cycle preset list + inline/panel create/edit/delete form with client validation mirroring backend bounds)
- Create: `src/components/focus/FocusSharedControls.tsx` (shared Task input, Quick Focus Override chips `15m/25m/45m/60m/Custom`, `Auto Cycle` switch, `Start/Pause/Skip/Reset` action row, `CycleTimelineBar` `2N` segment visualizer, and `DailyGoalSummary`)
- Modify: `src/views/FocusView.tsx` (header layout switcher + `Timer | [Cycles] | Stats` tabs, `Sidebar` / `Timeline` / `Zen` shells sharing timer state, standardized `<EmptyState />` in `Stats` history, uniform English copy)
- Modify: `src/styles.css:1901-2430` (migrate `.focus-tabs` / `.focus-mode-switch` to `.segmented-control`, replace hardcoded dark break hex with `color-mix`, standardize card/control radii `10–12px` / `--radius-item`, style Sidebar, `2N` Timeline bar, and Zen 2-state layout within `760×520`)
- Modify: `src/App.test.tsx:818-905,1500-1560` (update existing Focus assertions `"Auto-start Break"` -> `"Auto Cycle"`, `"Streak 2 Hari"` -> `"2d Streak"`, and add tests for all 3 layouts, custom cycle CRUD, Skip, Cycle Complete banner, and Quick Override)

**Interfaces:**
- Consumes from Task 3: `FocusCyclePreset`, `FocusLayoutMode`, `FocusTimerStatus`, `api.{listFocusCycles, saveFocusCycle, deleteFocusCycle, selectFocusCycle, skipFocusPhase, startFocusTimer, toggleFocusTimer, resetFocusTimer, getFocusStats, updateFocusGoal, deleteFocusSession}`
- Preserves test & accessibility labels across layouts:
  - `aria-label="Back to launcher"`, `aria-label="Focus task label"`, `aria-label="Custom focus minutes"`
  - `aria-label="Auto Cycle"` (switch)
  - `aria-label="Focus layout"` (compact header icon switcher with `role="radio"` options `"Sidebar"`, `"Timeline"`, `"Zen"`)
  - Primary action button text `"Start Focus"` / `"Start Cycle"` (use consistent `"Start Focus"` / `"Pause"` / `"Resume"` / `"Skip"` / `"Reset"` so keyboard & tests stay unambiguous), `data-testid="focus-clock"`, `data-testid="focus-cycle-completed"`, `data-testid="focus-goal-mini"`

- [ ] **Step 1: Write failing Vitest tests in `src/App.test.tsx` for the overhauled `FocusView`**

Add/update tests covering:
  - Default `Sidebar` layout shows built-in cycle presets (`Deep Work`, `Pomodoro`, `Sprint`), switches cycles via `api.selectFocusCycle`, toggles `Auto Cycle` (`updateSettings` with `autoCycle`), creates a custom cycle (`api.saveFocusCycle`), and deletes a custom cycle (`api.deleteFocusCycle`).
  - Layout switching in header (`Sidebar` -> `Timeline` -> `Zen`) updates settings (`focusLayout`) immediately, shows the `Cycles` tab and `2N`-segment proportional timeline bar in `Timeline` mode, and hides setup controls when `phase !== "idle"` in `Zen` mode.
  - `Skip` triggers `api.skipFocusPhase()` and updates status; `cycleCompleted: true` renders completion notice in hero card.
  - Quick Focus Override (`45m` chip & `Custom` `40m` input + `Start Custom`) remains available and calls `api.startFocusTimer("focus", 2700 | 2400, ...)` without altering saved cycles; `Stats` history empty state uses shared `.empty-state`.

- [ ] **Step 2: Run Vitest to verify new `FocusView` tests fail**

Run:
```powershell
pnpm exec vitest run src/App.test.tsx -t "Focus"
```
Expected: FAIL — `Sidebar` cycle list, `Timeline` `Cycles` tab, `Zen` switcher, `Skip` button, and custom cycle form are not implemented yet.

- [ ] **Step 3: Create `src/components/focus/FocusCycleManager.tsx` and `src/components/focus/FocusSharedControls.tsx`**

- Extract clean, focused subcomponents so `FocusView.tsx` does not duplicate Quick Override, `Auto Cycle`, task label, custom cycle validation (`1..=40` chars, `1..=180` / `1..=60` / `1..=120` / `1..=12`), `2N` proportional timeline bars (`totalSecs / 60` override weight when active), or hero controls across the 3 layouts.

- [ ] **Step 4: Implement 3-layout `FocusView.tsx` overhaul and design-system styles in `src/styles.css`**

- Unify all `FocusView` headings, tabs, buttons, empty states (`<EmptyState />`), `<CustomSelect />`, `.segmented-control`, and English copy (`Focus Timer`, `Cycles`, `Auto Cycle`, `Daily Goal`, `Completed Sessions`).
- Replace `.focus-hero-card.break-mode` and break pill/button styles with theme-adaptive `color-mix(in srgb, #10b981 ..., var(--bg-surface) / var(--text-primary))` tokens so Light and Dark themes both stay crisp.
- Ensure compact density (`--row-pad-y`) and `fontSize: 16` fit cleanly inside `760×520` without clipping controls or overlapping footer hints (`Start/Pause Space | Back Esc`).

- [ ] **Step 5: Run full verification suite (`typecheck`, `vitest`, `cargo test`)**

Run:
```powershell
pnpm typecheck; if ($LASTEXITCODE -eq 0) { pnpm exec vitest run }
```
and:
```powershell
$env:Path = "C:\Users\shawn\.cargo\bin;$env:Path"; $env:CARGO_NET_OFFLINE = "true"; cargo test --manifest-path src-tauri/Cargo.toml
```
Expected: PASS — 0 TypeScript errors, all Vitest tests pass, and all Rust unit tests pass.

- [ ] **Step 6: Commit**

```powershell
git add src/components/focus/FocusCycleManager.tsx src/components/focus/FocusSharedControls.tsx src/views/FocusView.tsx src/styles.css src/App.test.tsx
git commit -m "feat(focus): overhaul FocusView with Sidebar, Timeline, and Zen layouts"
```
