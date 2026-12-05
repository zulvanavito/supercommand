use crate::models::{FocusCyclePreset, FocusTimerStatus};

pub const DEFAULT_CYCLE_ID: &str = "deep-work";
pub const DEFAULT_FOCUS_SECS: u64 = 25 * 60;
pub const MAX_FOCUS_SECS: u64 = 240 * 60;

fn builtin_preset(
    id: &str,
    name: &str,
    focus_mins: u32,
    short_break_mins: u32,
    long_break_mins: u32,
    sessions_before_long_break: u32,
) -> FocusCyclePreset {
    FocusCyclePreset {
        id: id.to_string(),
        name: name.to_string(),
        focus_mins,
        short_break_mins,
        long_break_mins,
        sessions_before_long_break,
        is_builtin: true,
        created_at: 0,
        updated_at: 0,
    }
}

pub fn builtin_focus_cycles() -> Vec<FocusCyclePreset> {
    vec![
        builtin_preset(DEFAULT_CYCLE_ID, "Deep Work", 50, 10, 30, 4),
        builtin_preset("pomodoro", "Pomodoro", 25, 5, 15, 4),
        builtin_preset("sprint", "Sprint", 15, 3, 10, 4),
    ]
}

pub fn find_builtin_focus_cycle(id: &str) -> Option<FocusCyclePreset> {
    builtin_focus_cycles().into_iter().find(|c| c.id == id)
}

pub fn validate_cycle_input(
    name: &str,
    focus_mins: u32,
    short_break_mins: u32,
    long_break_mins: u32,
    sessions: u32,
) -> Result<String, String> {
    let trimmed = name.trim();
    let len = trimmed.chars().count();
    if len == 0 {
        return Err("Cycle name is required".to_string());
    }
    if len > 40 {
        return Err("Cycle name must be 40 characters or fewer".to_string());
    }
    if !(1..=180).contains(&focus_mins) {
        return Err("Focus duration must be between 1 and 180 minutes".to_string());
    }
    if !(1..=60).contains(&short_break_mins) {
        return Err("Short break must be between 1 and 60 minutes".to_string());
    }
    if !(1..=120).contains(&long_break_mins) {
        return Err("Long break must be between 1 and 120 minutes".to_string());
    }
    if !(1..=12).contains(&sessions) {
        return Err("Sessions before long break must be between 1 and 12".to_string());
    }
    Ok(trimmed.to_string())
}

#[derive(Debug, Clone)]
pub struct FocusTickOutcome {
    pub status: FocusTimerStatus,
    pub finished: bool,
    pub completed_focus: Option<(String, u64)>,
}

#[derive(Debug, Clone)]
pub struct FocusTimerState {
    pub phase: String,
    pub remaining_secs: u64,
    pub total_secs: u64,
    pub is_running: bool,
    pub label: String,
    pub completed_sessions: u32,
    pub active_cycle: FocusCyclePreset,
    pub cycle_session: u32,
    pub cycle_completed: bool,
    pub auto_cycle: bool,
    advance_session_after_break: bool,
}

impl Default for FocusTimerState {
    fn default() -> Self {
        Self::restored(
            0,
            builtin_preset(DEFAULT_CYCLE_ID, "Deep Work", 50, 10, 30, 4),
            true,
        )
    }
}

impl FocusTimerState {
    pub fn restored(completed_sessions: u32, cycle: FocusCyclePreset, auto_cycle: bool) -> Self {
        let focus_secs = cycle_phase_secs(&cycle, "focus");
        Self {
            phase: "idle".to_string(),
            remaining_secs: focus_secs,
            total_secs: focus_secs,
            is_running: false,
            label: String::new(),
            completed_sessions,
            active_cycle: cycle,
            cycle_session: 1,
            cycle_completed: false,
            auto_cycle,
            advance_session_after_break: false,
        }
    }

    fn cycle_total_sessions(&self) -> u32 {
        self.active_cycle.sessions_before_long_break.max(1)
    }

    fn phase_secs(&self, phase: &str) -> u64 {
        cycle_phase_secs(&self.active_cycle, phase)
    }

    fn compute_next_step(&self) -> (String, u64) {
        match self.phase.as_str() {
            "focus" => {
                if self.cycle_session >= self.cycle_total_sessions() {
                    ("long_break".to_string(), self.phase_secs("long_break"))
                } else {
                    ("short_break".to_string(), self.phase_secs("short_break"))
                }
            }
            "long_break" => ("complete".to_string(), 0),
            _ => ("focus".to_string(), self.phase_secs("focus")),
        }
    }

    pub fn snapshot(&self) -> FocusTimerStatus {
        let (next_phase, next_phase_secs) = self.compute_next_step();
        FocusTimerStatus {
            phase: self.phase.clone(),
            remaining_secs: self.remaining_secs,
            total_secs: self.total_secs,
            is_running: self.is_running,
            label: self.label.clone(),
            completed_sessions: self.completed_sessions,
            cycle_id: self.active_cycle.id.clone(),
            cycle_name: self.active_cycle.name.clone(),
            cycle_session: self.cycle_session,
            cycle_total_sessions: self.cycle_total_sessions(),
            next_phase,
            next_phase_secs,
            cycle_completed: self.cycle_completed,
        }
    }

    pub fn select_cycle(&mut self, cycle: FocusCyclePreset) -> FocusTimerStatus {
        self.active_cycle = cycle;
        self.reset()
    }

    pub fn refresh_active_cycle(&mut self, cycle: FocusCyclePreset) {
        self.active_cycle = cycle;
        let max_sessions = self.cycle_total_sessions();
        self.cycle_session = self.cycle_session.clamp(1, max_sessions);
        if self.phase == "idle" {
            let focus_secs = self.phase_secs("focus");
            self.remaining_secs = focus_secs;
            self.total_secs = focus_secs;
        }
    }

    pub fn start(
        &mut self,
        phase: &str,
        duration_secs: Option<u64>,
        label: Option<String>,
    ) -> FocusTimerStatus {
        let normalized = match phase {
            "short_break" | "long_break" | "focus" => phase,
            _ => "focus",
        };
        let secs = duration_secs
            .filter(|&s| s > 0)
            .map(|s| s.min(MAX_FOCUS_SECS))
            .unwrap_or_else(|| self.phase_secs(normalized));
        self.phase = normalized.to_string();
        self.remaining_secs = secs;
        self.total_secs = secs;
        self.is_running = true;
        self.cycle_completed = false;
        self.advance_session_after_break = false;
        if let Some(next_label) = label {
            self.label = next_label.trim().to_string();
        }
        self.snapshot()
    }

    pub fn toggle_pause(&mut self) -> FocusTimerStatus {
        if self.phase == "idle" {
            self.cycle_session = 1;
            return self.start("focus", None, None);
        }
        self.is_running = !self.is_running;
        self.snapshot()
    }

    pub fn reset(&mut self) -> FocusTimerStatus {
        let focus_secs = self.phase_secs("focus");
        self.phase = "idle".to_string();
        self.remaining_secs = focus_secs;
        self.total_secs = focus_secs;
        self.is_running = false;
        self.cycle_session = 1;
        self.cycle_completed = false;
        self.advance_session_after_break = false;
        self.snapshot()
    }

    pub fn skip_phase(&mut self) -> FocusTimerStatus {
        if self.phase == "idle" {
            return self.snapshot();
        }
        let next_running = self.is_running && self.auto_cycle;
        self.advance_to_next_phase(next_running);
        self.snapshot()
    }

    /// Advances the timer by 1 second. Returns `Some((status, finished))` when active.
    pub fn tick(&mut self) -> Option<(FocusTimerStatus, bool)> {
        self.tick_detailed().map(|o| (o.status, o.finished))
    }

    /// Advances the timer by 1 second, returning any completed focus session `(label, duration_secs)`.
    pub fn tick_detailed(&mut self) -> Option<FocusTickOutcome> {
        if !self.is_running || self.phase == "idle" {
            return None;
        }
        if self.remaining_secs > 1 {
            self.remaining_secs -= 1;
            return Some(FocusTickOutcome {
                status: self.snapshot(),
                finished: false,
                completed_focus: None,
            });
        }

        let completed_focus = if self.phase == "focus" {
            self.completed_sessions += 1;
            Some((self.label.clone(), self.total_secs))
        } else {
            None
        };
        self.advance_to_next_phase(self.auto_cycle);
        Some(FocusTickOutcome {
            status: self.snapshot(),
            finished: true,
            completed_focus,
        })
    }

    fn advance_to_next_phase(&mut self, next_running: bool) {
        if self.phase == "focus" {
            self.advance_from_focus(next_running);
        } else {
            self.advance_from_break(next_running);
        }
    }

    fn advance_from_focus(&mut self, next_running: bool) {
        let total_sessions = self.cycle_total_sessions();
        let (next_phase, advance_after_break) = if self.cycle_session >= total_sessions {
            ("long_break", false)
        } else {
            ("short_break", true)
        };
        let next_secs = self.phase_secs(next_phase);
        self.phase = next_phase.to_string();
        self.remaining_secs = next_secs;
        self.total_secs = next_secs;
        self.is_running = next_running;
        self.cycle_completed = false;
        self.advance_session_after_break = advance_after_break;
    }

    fn advance_from_break(&mut self, next_running: bool) {
        let focus_secs = self.phase_secs("focus");
        if self.phase == "long_break" {
            self.phase = "idle".to_string();
            self.remaining_secs = focus_secs;
            self.total_secs = focus_secs;
            self.is_running = false;
            self.cycle_session = 1;
            self.cycle_completed = true;
            self.advance_session_after_break = false;
            return;
        }

        let total_sessions = self.cycle_total_sessions();
        if self.advance_session_after_break {
            self.cycle_session = (self.cycle_session + 1).min(total_sessions);
        }
        self.phase = "focus".to_string();
        self.remaining_secs = focus_secs;
        self.total_secs = focus_secs;
        self.is_running = next_running;
        self.cycle_completed = false;
        self.advance_session_after_break = false;
    }

    pub fn tray_tooltip(&self) -> String {
        if self.phase == "idle" {
            return "Super Command Launcher".to_string();
        }
        let mins = self.remaining_secs / 60;
        let secs = self.remaining_secs % 60;
        let phase_name = match self.phase.as_str() {
            "short_break" => "Short Break",
            "long_break" => "Long Break",
            _ => "Focus",
        };
        let total = self.cycle_total_sessions();
        let session_part = if total > 1 {
            format!(" {}/{}", self.cycle_session, total)
        } else {
            String::new()
        };
        let suffix = if self.is_running { "" } else { " (Paused)" };
        format!("Super Command · {phase_name}{session_part} {mins:02}:{secs:02}{suffix}")
    }
}

fn cycle_phase_secs(cycle: &FocusCyclePreset, phase: &str) -> u64 {
    let mins = match phase {
        "short_break" => cycle.short_break_mins,
        "long_break" => cycle.long_break_mins,
        _ => cycle.focus_mins,
    };
    (u64::from(mins.max(1)) * 60).min(MAX_FOCUS_SECS)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::FocusCyclePreset;

    fn custom_cycle(
        id: &str,
        name: &str,
        focus_mins: u32,
        short_break_mins: u32,
        long_break_mins: u32,
        sessions_before_long_break: u32,
    ) -> FocusCyclePreset {
        FocusCyclePreset {
            id: id.to_string(),
            name: name.to_string(),
            focus_mins,
            short_break_mins,
            long_break_mins,
            sessions_before_long_break,
            is_builtin: false,
            created_at: 100,
            updated_at: 100,
        }
    }

    #[test]
    fn deep_work_default_cycle_auto_advances_4_sessions_and_stops_after_long_break() {
        let mut timer = FocusTimerState::default();
        let initial = timer.snapshot();
        assert_eq!(initial.phase, "idle");
        assert_eq!(initial.cycle_id, DEFAULT_CYCLE_ID);
        assert_eq!(initial.cycle_name, "Deep Work");
        assert_eq!(initial.cycle_session, 1);
        assert_eq!(initial.cycle_total_sessions, 4);
        assert_eq!(initial.remaining_secs, 50 * 60);
        assert_eq!(initial.total_secs, 50 * 60);
        assert_eq!(initial.next_phase, "focus");
        assert_eq!(initial.next_phase_secs, 50 * 60);
        assert!(!initial.cycle_completed);

        let started = timer.toggle_pause();
        assert_eq!(started.phase, "focus");
        assert!(started.is_running);
        assert_eq!(started.cycle_session, 1);
        assert_eq!(started.next_phase, "short_break");
        assert_eq!(started.next_phase_secs, 10 * 60);

        for session in 1..=4 {
            timer.remaining_secs = 1;
            let focus_done = timer.tick_detailed().unwrap();
            assert!(focus_done.finished);
            assert_eq!(focus_done.completed_focus, Some((String::new(), 50 * 60)));
            assert_eq!(focus_done.status.completed_sessions, session);
            assert!(focus_done.status.is_running);
            assert_eq!(focus_done.status.cycle_session, session);

            if session < 4 {
                assert_eq!(focus_done.status.phase, "short_break");
                assert_eq!(focus_done.status.remaining_secs, 10 * 60);
                assert_eq!(focus_done.status.next_phase, "focus");
                assert_eq!(focus_done.status.next_phase_secs, 50 * 60);

                timer.remaining_secs = 1;
                let break_done = timer.tick_detailed().unwrap();
                assert!(break_done.finished);
                assert_eq!(break_done.completed_focus, None);
                assert_eq!(break_done.status.phase, "focus");
                assert!(break_done.status.is_running);
                assert_eq!(break_done.status.cycle_session, session + 1);
                assert_eq!(break_done.status.remaining_secs, 50 * 60);
            } else {
                assert_eq!(focus_done.status.phase, "long_break");
                assert_eq!(focus_done.status.remaining_secs, 30 * 60);
                assert_eq!(focus_done.status.next_phase, "complete");
                assert_eq!(focus_done.status.next_phase_secs, 0);
            }
        }

        timer.remaining_secs = 1;
        let cycle_done = timer.tick_detailed().unwrap();
        assert!(cycle_done.finished);
        assert_eq!(cycle_done.completed_focus, None);
        assert_eq!(cycle_done.status.phase, "idle");
        assert!(!cycle_done.status.is_running);
        assert_eq!(cycle_done.status.cycle_session, 1);
        assert_eq!(cycle_done.status.remaining_secs, 50 * 60);
        assert_eq!(cycle_done.status.total_secs, 50 * 60);
        assert!(cycle_done.status.cycle_completed);
        assert_eq!(cycle_done.status.completed_sessions, 4);
    }

    #[test]
    fn auto_cycle_disabled_pauses_at_every_phase_boundary() {
        let pomodoro = find_builtin_focus_cycle("pomodoro").unwrap();
        let mut timer = FocusTimerState::restored(0, pomodoro, false);
        let started = timer.start("focus", None, Some("Focus block".to_string()));
        assert_eq!(started.total_secs, 25 * 60);
        assert!(started.is_running);

        for session in 1..=4 {
            timer.remaining_secs = 1;
            let focus_done = timer.tick_detailed().unwrap();
            assert!(focus_done.finished);
            assert!(!focus_done.status.is_running);
            assert_eq!(focus_done.status.cycle_session, session);

            if session < 4 {
                assert_eq!(focus_done.status.phase, "short_break");
                assert_eq!(focus_done.status.remaining_secs, 5 * 60);
                assert!(timer.toggle_pause().is_running);

                timer.remaining_secs = 1;
                let break_done = timer.tick_detailed().unwrap();
                assert!(break_done.finished);
                assert!(!break_done.status.is_running);
                assert_eq!(break_done.status.phase, "focus");
                assert_eq!(break_done.status.cycle_session, session + 1);
                assert_eq!(break_done.status.remaining_secs, 25 * 60);
                assert!(timer.toggle_pause().is_running);
            } else {
                assert_eq!(focus_done.status.phase, "long_break");
                assert_eq!(focus_done.status.remaining_secs, 15 * 60);
                assert!(timer.toggle_pause().is_running);

                timer.remaining_secs = 1;
                let cycle_done = timer.tick_detailed().unwrap();
                assert!(cycle_done.finished);
                assert_eq!(cycle_done.status.phase, "idle");
                assert!(!cycle_done.status.is_running);
                assert!(cycle_done.status.cycle_completed);
                assert_eq!(cycle_done.status.cycle_session, 1);
            }
        }
    }

    #[test]
    fn single_session_cycle_skips_short_break_and_completes_after_long_break() {
        let single = custom_cycle("single", "Single Block", 40, 5, 20, 1);
        let mut timer = FocusTimerState::restored(0, single, true);

        let started = timer.toggle_pause();
        assert_eq!(started.phase, "focus");
        assert_eq!(started.cycle_session, 1);
        assert_eq!(started.cycle_total_sessions, 1);
        assert_eq!(started.next_phase, "long_break");
        assert_eq!(started.next_phase_secs, 20 * 60);

        timer.remaining_secs = 1;
        let focus_done = timer.tick_detailed().unwrap();
        assert_eq!(focus_done.status.phase, "long_break");
        assert!(focus_done.status.is_running);
        assert_eq!(focus_done.status.cycle_session, 1);
        assert_eq!(focus_done.status.remaining_secs, 20 * 60);
        assert_eq!(focus_done.status.next_phase, "complete");
        assert_eq!(focus_done.status.next_phase_secs, 0);
        assert!(!focus_done.status.cycle_completed);

        timer.remaining_secs = 1;
        let long_done = timer.tick_detailed().unwrap();
        assert_eq!(long_done.status.phase, "idle");
        assert!(!long_done.status.is_running);
        assert!(long_done.status.cycle_completed);
        assert_eq!(long_done.status.cycle_session, 1);
        assert_eq!(long_done.status.remaining_secs, 40 * 60);
    }

    #[test]
    fn manual_short_break_at_boundaries_preserves_cycle_session() {
        let mut timer = FocusTimerState::default();
        let sb_from_idle = timer.start("short_break", None, None);
        assert_eq!(sb_from_idle.phase, "short_break");
        assert_eq!(sb_from_idle.cycle_session, 1);
        assert_eq!(sb_from_idle.total_secs, 10 * 60);

        timer.remaining_secs = 1;
        let back_to_focus_1 = timer.tick_detailed().unwrap();
        assert_eq!(back_to_focus_1.status.phase, "focus");
        assert_eq!(back_to_focus_1.status.cycle_session, 1);
        assert_eq!(back_to_focus_1.completed_focus, None);

        // Advance naturally to Session 4/4
        for _ in 0..6 {
            timer.skip_phase();
        }
        let session_4 = timer.snapshot();
        assert_eq!(session_4.phase, "focus");
        assert_eq!(session_4.cycle_session, 4);

        let sb_at_n = timer.start("short_break", None, None);
        assert_eq!(sb_at_n.phase, "short_break");
        assert_eq!(sb_at_n.cycle_session, 4);

        timer.remaining_secs = 1;
        let back_to_focus_4 = timer.tick_detailed().unwrap();
        assert_eq!(back_to_focus_4.status.phase, "focus");
        assert_eq!(back_to_focus_4.status.cycle_session, 4);
        assert_eq!(back_to_focus_4.status.next_phase, "long_break");
    }

    #[test]
    fn quick_override_logs_actual_duration_then_reverts_to_cycle_focus() {
        let mut timer = FocusTimerState::default();
        let clamped = timer.start("focus", Some(MAX_FOCUS_SECS + 120), None);
        assert_eq!(clamped.total_secs, MAX_FOCUS_SECS);

        let quick = timer.start("focus", Some(3), Some("Quick".to_string()));
        assert_eq!(quick.phase, "focus");
        assert_eq!(quick.total_secs, 3);
        assert_eq!(quick.remaining_secs, 3);

        assert!(!timer.tick_detailed().unwrap().finished);
        assert!(!timer.tick_detailed().unwrap().finished);
        let focus_done = timer.tick_detailed().unwrap();
        assert!(focus_done.finished);
        assert_eq!(focus_done.completed_focus, Some(("Quick".to_string(), 3)));
        assert_eq!(focus_done.status.phase, "short_break");
        assert_eq!(focus_done.status.total_secs, 10 * 60);

        timer.remaining_secs = 1;
        let next_focus = timer.tick_detailed().unwrap();
        assert_eq!(next_focus.status.phase, "focus");
        assert_eq!(next_focus.status.cycle_session, 2);
        assert_eq!(next_focus.status.total_secs, 50 * 60);
        assert_eq!(next_focus.status.remaining_secs, 50 * 60);

        timer.start("focus", Some(90), None);
        let reset = timer.reset();
        assert_eq!(reset.phase, "idle");
        assert_eq!(reset.total_secs, 50 * 60);
        assert_eq!(reset.remaining_secs, 50 * 60);
        assert_eq!(reset.cycle_session, 1);
    }

    #[test]
    fn skip_phase_advances_without_logging_and_updates_tray_tooltip() {
        let mut timer = FocusTimerState::default();
        assert_eq!(timer.tray_tooltip(), "Super Command Launcher");

        let still_idle = timer.skip_phase();
        assert_eq!(still_idle.phase, "idle");
        assert!(!still_idle.cycle_completed);

        timer.toggle_pause();
        let sb = timer.skip_phase();
        assert_eq!(sb.phase, "short_break");
        assert!(sb.is_running);
        assert_eq!(sb.completed_sessions, 0);
        assert_eq!(sb.cycle_session, 1);

        let f2 = timer.skip_phase();
        assert_eq!(f2.phase, "focus");
        assert!(f2.is_running);
        assert_eq!(f2.cycle_session, 2);
        assert_eq!(f2.completed_sessions, 0);
        assert!(timer.tray_tooltip().contains("Focus 2/4"));

        let paused = timer.toggle_pause();
        assert!(!paused.is_running);
        assert_eq!(
            timer.tray_tooltip(),
            "Super Command · Focus 2/4 50:00 (Paused)"
        );

        let paused_sb = timer.skip_phase();
        assert_eq!(paused_sb.phase, "short_break");
        assert!(!paused_sb.is_running);
        assert_eq!(
            timer.tray_tooltip(),
            "Super Command · Short Break 2/4 10:00 (Paused)"
        );

        timer.start("long_break", None, None);
        let completed = timer.skip_phase();
        assert_eq!(completed.phase, "idle");
        assert!(!completed.is_running);
        assert!(completed.cycle_completed);
        assert_eq!(completed.cycle_session, 1);
    }

    #[test]
    fn refresh_active_cycle_clamps_session_when_shrinking_total_sessions() {
        let mut timer = FocusTimerState::default();
        timer.toggle_pause();
        for _ in 0..6 {
            timer.skip_phase();
        }
        assert_eq!(timer.snapshot().phase, "focus");
        assert_eq!(timer.snapshot().cycle_session, 4);
        timer.remaining_secs = 1234;

        let shrunk = custom_cycle(DEFAULT_CYCLE_ID, "Deep Work Edited", 45, 8, 25, 2);
        timer.refresh_active_cycle(shrunk);
        let status = timer.snapshot();
        assert_eq!(status.phase, "focus");
        assert_eq!(status.remaining_secs, 1234);
        assert_eq!(status.cycle_name, "Deep Work Edited");
        assert_eq!(status.cycle_total_sessions, 2);
        assert_eq!(status.cycle_session, 2);
        assert_eq!(status.next_phase, "long_break");
        assert_eq!(status.next_phase_secs, 25 * 60);

        let sprint = find_builtin_focus_cycle("sprint").unwrap();
        let selected = timer.select_cycle(sprint);
        assert_eq!(selected.phase, "idle");
        assert!(!selected.is_running);
        assert_eq!(selected.cycle_id, "sprint");
        assert_eq!(selected.cycle_session, 1);
        assert_eq!(selected.total_secs, 15 * 60);
        assert!(!selected.cycle_completed);
    }

    #[test]
    fn validates_cycle_input_and_builtin_presets() {
        let builtins = builtin_focus_cycles();
        assert_eq!(builtins.len(), 3);
        assert_eq!(builtins[0].id, "deep-work");
        assert_eq!(builtins[1].id, "pomodoro");
        assert_eq!(builtins[2].id, "sprint");
        assert!(builtins.iter().all(|c| c.is_builtin));

        assert_eq!(
            validate_cycle_input("  Study Block  ", 50, 10, 30, 4).unwrap(),
            "Study Block"
        );
        assert!(validate_cycle_input("   ", 50, 10, 30, 4).is_err());
        assert!(validate_cycle_input(&"a".repeat(41), 50, 10, 30, 4).is_err());
        assert!(validate_cycle_input("Valid", 0, 10, 30, 4).is_err());
        assert!(validate_cycle_input("Valid", 181, 10, 30, 4).is_err());
        assert!(validate_cycle_input("Valid", 50, 0, 30, 4).is_err());
        assert!(validate_cycle_input("Valid", 50, 61, 30, 4).is_err());
        assert!(validate_cycle_input("Valid", 50, 10, 0, 4).is_err());
        assert!(validate_cycle_input("Valid", 50, 10, 121, 4).is_err());
        assert!(validate_cycle_input("Valid", 50, 10, 30, 0).is_err());
        assert!(validate_cycle_input("Valid", 50, 10, 30, 13).is_err());
    }
}
