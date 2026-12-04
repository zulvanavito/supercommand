use crate::models::FocusTimerStatus;

pub const DEFAULT_FOCUS_SECS: u64 = 25 * 60;
pub const DEFAULT_SHORT_BREAK_SECS: u64 = 5 * 60;
pub const DEFAULT_LONG_BREAK_SECS: u64 = 15 * 60;
pub const MAX_FOCUS_SECS: u64 = 240 * 60;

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
    pub last_focus_secs: u64,
    pub auto_start_break: bool,
}

impl Default for FocusTimerState {
    fn default() -> Self {
        Self {
            phase: "idle".to_string(),
            remaining_secs: DEFAULT_FOCUS_SECS,
            total_secs: DEFAULT_FOCUS_SECS,
            is_running: false,
            label: String::new(),
            completed_sessions: 0,
            last_focus_secs: DEFAULT_FOCUS_SECS,
            auto_start_break: false,
        }
    }
}

impl FocusTimerState {
    pub fn restored(
        completed_sessions: u32,
        last_focus_secs: u64,
        auto_start_break: bool,
    ) -> Self {
        let secs = if last_focus_secs == 0 {
            DEFAULT_FOCUS_SECS
        } else {
            last_focus_secs.min(MAX_FOCUS_SECS)
        };
        Self {
            phase: "idle".to_string(),
            remaining_secs: secs,
            total_secs: secs,
            is_running: false,
            label: String::new(),
            completed_sessions,
            last_focus_secs: secs,
            auto_start_break,
        }
    }

    pub fn with_completed_sessions(completed_sessions: u32) -> Self {
        Self::restored(completed_sessions, DEFAULT_FOCUS_SECS, false)
    }

    pub fn snapshot(&self) -> FocusTimerStatus {
        FocusTimerStatus {
            phase: self.phase.clone(),
            remaining_secs: self.remaining_secs,
            total_secs: self.total_secs,
            is_running: self.is_running,
            label: self.label.clone(),
            completed_sessions: self.completed_sessions,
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
            .unwrap_or_else(|| default_secs_for_phase(normalized));
        if normalized == "focus" {
            self.last_focus_secs = secs;
        }
        self.phase = normalized.to_string();
        self.remaining_secs = secs;
        self.total_secs = secs;
        self.is_running = true;
        if let Some(next_label) = label {
            self.label = next_label.trim().to_string();
        }
        self.snapshot()
    }

    pub fn toggle_pause(&mut self) -> FocusTimerStatus {
        if self.phase == "idle" {
            return self.start("focus", Some(self.last_focus_secs), None);
        }
        self.is_running = !self.is_running;
        self.snapshot()
    }

    pub fn reset(&mut self) -> FocusTimerStatus {
        self.phase = "idle".to_string();
        self.remaining_secs = self.last_focus_secs;
        self.total_secs = self.last_focus_secs;
        self.is_running = false;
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

        // Session finished (remaining reached 0)
        let mut completed_focus = None;
        if self.phase == "focus" {
            completed_focus = Some((self.label.clone(), self.total_secs));
            self.completed_sessions += 1;
            let next_phase = if self.completed_sessions % 4 == 0 {
                "long_break"
            } else {
                "short_break"
            };
            let next_secs = default_secs_for_phase(next_phase);
            self.phase = next_phase.to_string();
            self.remaining_secs = next_secs;
            self.total_secs = next_secs;
            self.is_running = self.auto_start_break;
        } else {
            self.phase = "focus".to_string();
            self.remaining_secs = self.last_focus_secs;
            self.total_secs = self.last_focus_secs;
            self.is_running = false;
        }
        Some(FocusTickOutcome {
            status: self.snapshot(),
            finished: true,
            completed_focus,
        })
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
        let suffix = if self.is_running { "" } else { " (Paused)" };
        format!("Super Command · {phase_name} {mins:02}:{secs:02}{suffix}")
    }
}

fn default_secs_for_phase(phase: &str) -> u64 {
    match phase {
        "short_break" => DEFAULT_SHORT_BREAK_SECS,
        "long_break" => DEFAULT_LONG_BREAK_SECS,
        _ => DEFAULT_FOCUS_SECS,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn starts_pauses_and_resets_timer() {
        let mut timer = FocusTimerState::default();
        assert_eq!(timer.snapshot().phase, "idle");

        let started = timer.toggle_pause();
        assert_eq!(started.phase, "focus");
        assert!(started.is_running);
        assert_eq!(started.remaining_secs, DEFAULT_FOCUS_SECS);

        let paused = timer.toggle_pause();
        assert!(!paused.is_running);
        assert!(timer.tick().is_none());

        let reset = timer.reset();
        assert_eq!(reset.phase, "idle");
        assert!(!reset.is_running);
        assert_eq!(reset.remaining_secs, DEFAULT_FOCUS_SECS);
    }

    #[test]
    fn transitions_focus_to_short_and_long_break_on_completion() {
        let mut timer = FocusTimerState::default();
        for session in 1..=4 {
            timer.start("focus", Some(2), Some("Deep work".to_string()));
            let (mid, fin1) = timer.tick().unwrap();
            assert!(!fin1);
            assert_eq!(mid.remaining_secs, 1);

            let (done, fin2) = timer.tick().unwrap();
            assert!(fin2);
            assert!(!done.is_running);
            assert_eq!(done.completed_sessions, session);
            if session == 4 {
                assert_eq!(done.phase, "long_break");
                assert_eq!(done.remaining_secs, DEFAULT_LONG_BREAK_SECS);
            } else {
                assert_eq!(done.phase, "short_break");
                assert_eq!(done.remaining_secs, DEFAULT_SHORT_BREAK_SECS);
            }
        }
    }

    #[test]
    fn remembers_custom_focus_duration_across_break_and_reset() {
        let mut timer = FocusTimerState::default();
        let clamped = timer.start("focus", Some(MAX_FOCUS_SECS + 120), None);
        assert_eq!(clamped.total_secs, MAX_FOCUS_SECS);

        timer.start("focus", Some(3), Some("Custom block".to_string()));
        assert_eq!(timer.last_focus_secs, 3);

        // Complete 3s focus -> enters short break
        timer.tick();
        timer.tick();
        let (on_break, fin_focus) = timer.tick().unwrap();
        assert!(fin_focus);
        assert_eq!(on_break.phase, "short_break");

        // Short break tick to completion should return to custom 3s focus
        timer.is_running = true;
        timer.remaining_secs = 1;
        let (next_focus, fin_break) = timer.tick().unwrap();
        assert!(fin_break);
        assert_eq!(next_focus.phase, "focus");
        assert_eq!(next_focus.total_secs, 3);
        assert_eq!(next_focus.remaining_secs, 3);

        let reset = timer.reset();
        assert_eq!(reset.phase, "idle");
        assert_eq!(reset.total_secs, 3);
        assert_eq!(reset.remaining_secs, 3);

        let restarted = timer.toggle_pause();
        assert_eq!(restarted.phase, "focus");
        assert_eq!(restarted.total_secs, 3);
    }

    #[test]
    fn reports_completed_focus_session_only_for_focus_phase() {
        let mut timer = FocusTimerState::with_completed_sessions(2);
        timer.start("focus", Some(1), Some("Architecture review".to_string()));
        let focus_done = timer.tick_detailed().unwrap();
        assert!(focus_done.finished);
        assert_eq!(
            focus_done.completed_focus,
            Some(("Architecture review".to_string(), 1))
        );
        assert_eq!(focus_done.status.completed_sessions, 3);

        // Completing a break does not emit a completed focus session
        timer.is_running = true;
        timer.remaining_secs = 1;
        let break_done = timer.tick_detailed().unwrap();
        assert!(break_done.finished);
        assert_eq!(break_done.completed_focus, None);
    }

    #[test]
    fn auto_starts_break_when_enabled_and_restores_last_duration() {
        let mut timer = FocusTimerState::restored(1, 45 * 60, true);
        assert_eq!(timer.snapshot().phase, "idle");
        assert_eq!(timer.snapshot().total_secs, 45 * 60);
        assert_eq!(timer.snapshot().remaining_secs, 45 * 60);

        timer.start("focus", Some(1), Some("Ship Opsi A".to_string()));
        let done = timer.tick_detailed().unwrap();
        assert!(done.finished);
        assert_eq!(done.status.phase, "short_break");
        assert!(done.status.is_running);

        timer.remaining_secs = 1;
        let back_to_focus = timer.tick_detailed().unwrap();
        assert!(back_to_focus.finished);
        assert_eq!(back_to_focus.status.phase, "focus");
        assert!(!back_to_focus.status.is_running);
        assert_eq!(back_to_focus.status.total_secs, 1);
    }
}
