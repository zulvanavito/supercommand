import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, BarChart3, ChevronRight, Pause, Play, RotateCcw, Timer, Trash2 } from "lucide-react";
import { api } from "../api/tauri";
import { SuperCommandMiniLogo } from "../components/SuperCommandLogo";
import type {
  FocusCyclePreset,
  FocusLayoutMode,
  FocusStats,
  FocusTimerStatus,
} from "../types";

interface FocusViewProps {
  status: FocusTimerStatus | null;
  focusLayout?: FocusLayoutMode;
  cycles?: FocusCyclePreset[];
  onChangeFocusLayout?: (layout: FocusLayoutMode) => void;
  onReloadCycles?: () => void;
  autoCycle?: boolean;
  onToggleAutoCycle?: (enabled: boolean) => void;
  autoStartBreak?: boolean;
  onToggleAutoStartBreak?: (enabled: boolean) => void;
  onStatusChange: (next: FocusTimerStatus) => void;
  onBack: () => void;
}

const FOCUS_PRESETS: Array<{ label: string; secs: number }> = [
  { label: "15m", secs: 15 * 60 },
  { label: "25m", secs: 25 * 60 },
  { label: "45m", secs: 45 * 60 },
  { label: "60m", secs: 60 * 60 },
];

const MODE_OPTIONS: Array<{
  label: string;
  phase: "focus" | "short_break" | "long_break";
  defaultSecs: number;
}> = [
  { label: "Focus", phase: "focus", defaultSecs: 25 * 60 },
  { label: "Short Break", phase: "short_break", defaultSecs: 5 * 60 },
  { label: "Long Break", phase: "long_break", defaultSecs: 15 * 60 },
];

const RING_RADIUS = 82;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function formatFocusClock(secs: number): string {
  const safe = Math.max(0, Math.floor(secs));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatFocusPhase(phase: string): string {
  if (phase === "short_break") return "Short Break";
  if (phase === "long_break") return "Long Break";
  if (phase === "focus") return "Focus";
  return "Ready";
}

export function formatFocusCompactBadge(status: FocusTimerStatus): string {
  const phaseLabel = formatFocusPhase(status.phase);
  const progress =
    status.cycleTotalSessions > 1 && status.cycleSession > 0
      ? ` ${status.cycleSession}/${status.cycleTotalSessions}`
      : "";
  const clock = formatFocusClock(status.remainingSecs);
  const paused = status.isRunning ? "" : " (Paused)";
  return `${phaseLabel}${progress} · ${clock}${paused}`;
}

function formatDurationMinutes(secs: number): string {
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatCompletedAt(ts: number): string {
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - ts);
  if (diff < 60) return "baru saja";
  if (diff < 3600) return `${Math.floor(diff / 60)}m lalu`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}j lalu`;
  return new Date(ts * 1000).toLocaleDateString();
}

function getHeroMicrocopy(current: FocusTimerStatus): string {
  if (current.phase === "idle") {
    return "Siap mulai sesi baru?";
  }
  const isBreak = current.phase === "short_break" || current.phase === "long_break";
  if (isBreak) {
    return current.isRunning
      ? "Waktunya rehat — tarik napas dulu"
      : "Istirahat siap dimulai — santai sejenak";
  }
  return current.isRunning
    ? "Tetap tenang, satu langkah dulu"
    : "Dijeda sebentar — lanjut kapan siap";
}

export function FocusView({
  status,
  focusLayout: _focusLayout,
  cycles: _cycles,
  onChangeFocusLayout: _onChangeFocusLayout,
  onReloadCycles: _onReloadCycles,
  autoCycle: _autoCycle,
  onToggleAutoCycle: _onToggleAutoCycle,
  autoStartBreak = false,
  onToggleAutoStartBreak,
  onStatusChange,
  onBack,
}: FocusViewProps) {
  const current: FocusTimerStatus = status ?? {
    phase: "idle",
    remainingSecs: 25 * 60,
    totalSecs: 25 * 60,
    isRunning: false,
    label: "",
    completedSessions: 0,
    cycleId: "deep-work",
    cycleName: "Deep Work",
    cycleSession: 1,
    cycleTotalSessions: 4,
    nextPhase: "short_break",
    nextPhaseSecs: 10 * 60,
    cycleCompleted: false,
  };
  const [activeTab, setActiveTab] = useState<"timer" | "stats">("timer");
  const [taskLabel, setTaskLabel] = useState(current.label);
  const [customMinutes, setCustomMinutes] = useState("30");
  const [showCustom, setShowCustom] = useState(false);
  const [stats, setStats] = useState<FocusStats | null>(null);
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalSessionsInput, setGoalSessionsInput] = useState("4");
  const [goalMinutesInput, setGoalMinutesInput] = useState("120");

  const parsedCustomMinutes = Number.parseInt(customMinutes, 10);
  const isCustomValid =
    Number.isFinite(parsedCustomMinutes) &&
    parsedCustomMinutes >= 1 &&
    parsedCustomMinutes <= 240;

  const refreshStats = useCallback(async () => {
    const nextStats = await api.getFocusStats().catch(() => null);
    if (nextStats) {
      setStats(nextStats);
      setGoalSessionsInput(String(nextStats.dailyGoal.dailySessions));
      setGoalMinutesInput(String(nextStats.dailyGoal.dailyMinutes));
    }
  }, []);

  useEffect(() => {
    void refreshStats();
  }, [refreshStats, current.completedSessions]);

  useEffect(() => {
    if (status?.label !== undefined && status.label !== "") {
      setTaskLabel(status.label);
    }
  }, [status?.label]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (editingGoal) {
          setEditingGoal(false);
        } else {
          onBack();
        }
        return;
      }
      if (activeTab !== "timer") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "BUTTON") return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        void api.toggleFocusTimer().then(onStatusChange).catch(() => {});
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [activeTab, editingGoal, onBack, onStatusChange]);

  const progressPct =
    current.totalSecs > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(((current.totalSecs - current.remainingSecs) / current.totalSecs) * 100)
          )
        )
      : 0;
  const ringOffset = RING_CIRCUMFERENCE * (1 - progressPct / 100);
  const isBreakPhase = current.phase === "short_break" || current.phase === "long_break";
  const activeModePhase: "focus" | "short_break" | "long_break" =
    current.phase === "short_break" || current.phase === "long_break"
      ? current.phase
      : "focus";

  const handleStartPreset = async (
    phase: "focus" | "short_break" | "long_break",
    secs: number
  ) => {
    const next = await api
      .startFocusTimer(phase, secs, taskLabel.trim() || undefined)
      .catch(() => null);
    if (next) onStatusChange(next);
  };

  const handleToggle = async () => {
    if (current.phase === "idle") {
      await handleStartPreset("focus", current.totalSecs > 0 ? current.totalSecs : 25 * 60);
      return;
    }
    const next = await api.toggleFocusTimer().catch(() => null);
    if (next) onStatusChange(next);
  };

  const handleReset = async () => {
    const next = await api.resetFocusTimer().catch(() => null);
    if (next) onStatusChange(next);
  };

  const handleStartCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCustomValid) return;
    void handleStartPreset("focus", parsedCustomMinutes * 60);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const sessions = Math.min(24, Math.max(1, Number.parseInt(goalSessionsInput, 10) || 4));
    const mins = Math.min(720, Math.max(15, Number.parseInt(goalMinutesInput, 10) || 120));
    const nextStats = await api.updateFocusGoal(sessions, mins).catch(() => null);
    if (nextStats) {
      setStats(nextStats);
      setGoalSessionsInput(String(nextStats.dailyGoal.dailySessions));
      setGoalMinutesInput(String(nextStats.dailyGoal.dailyMinutes));
    }
    setEditingGoal(false);
  };

  const handleDeleteSession = async (id: string) => {
    const nextStats = await api.deleteFocusSession(id).catch(() => null);
    if (nextStats) setStats(nextStats);
  };

  const todaySessions = stats?.todaySessions ?? current.completedSessions;
  const todayMins = Math.round((stats?.todaySecs ?? 0) / 60);
  const goalSessions = stats?.dailyGoal.dailySessions ?? 4;
  const goalMinutes = stats?.dailyGoal.dailyMinutes ?? 120;
  const sessionGoalPct = Math.min(100, Math.round((todaySessions / Math.max(1, goalSessions)) * 100));
  const minuteGoalPct = Math.min(100, Math.round((todayMins / Math.max(1, goalMinutes)) * 100));
  const maxWeekSecs = Math.max(1, ...(stats?.last7Days.map((d) => d.totalSecs) ?? [1]));

  const isPresetMatch = FOCUS_PRESETS.some((p) => p.secs === current.totalSecs);
  const customChipActive =
    showCustom || (current.phase === "focus" && !isPresetMatch);

  return (
    <>
      <div className="search-bar">
        <button
          type="button"
          className="icon-btn"
          onClick={onBack}
          aria-label="Back to launcher"
        >
          <ArrowLeft size={14} />
        </button>
        <div className="focus-header-title">
          <Timer size={15} />
          <span>Focus Timer</span>
        </div>
        <div className="focus-tabs" role="tablist" aria-label="Focus sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "timer"}
            className={`focus-tab-btn${activeTab === "timer" ? " active" : ""}`}
            onClick={() => setActiveTab("timer")}
          >
            <Timer size={12} /> Timer
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "stats"}
            className={`focus-tab-btn${activeTab === "stats" ? " active" : ""}`}
            onClick={() => {
              setActiveTab("stats");
              void refreshStats();
            }}
          >
            <BarChart3 size={12} /> Stats
          </button>
        </div>
        <span className="pill">{todaySessions} sesi</span>
      </div>

      {activeTab === "timer" ? (
        <div className="focus-two-col">
          <div className={`focus-hero-card${isBreakPhase ? " break-mode" : ""}`}>
            <span className="pill focus-phase-pill">{formatFocusPhase(current.phase)}</span>

            <div className="focus-ring-wrap">
              <svg
                className="focus-ring-svg"
                viewBox="0 0 200 200"
                aria-hidden="true"
              >
                <circle
                  className="focus-ring-bg"
                  cx="100"
                  cy="100"
                  r={RING_RADIUS}
                />
                <circle
                  className="focus-ring-progress"
                  cx="100"
                  cy="100"
                  r={RING_RADIUS}
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <div className="focus-ring-center">
                <div className="focus-clock" data-testid="focus-clock">
                  {formatFocusClock(current.remainingSecs)}
                </div>
                {taskLabel.trim() && (
                  <div className="focus-ring-task" title={taskLabel}>
                    {taskLabel}
                  </div>
                )}
              </div>
            </div>

            <p className="focus-microcopy">{getHeroMicrocopy(current)}</p>

            <div className="focus-hero-controls">
              <button
                type="button"
                className="icon-btn focus-primary-pill"
                onClick={() => void handleToggle()}
              >
                {current.isRunning ? <Pause size={14} /> : <Play size={14} />}
                {current.isRunning
                  ? "Pause"
                  : current.phase === "idle"
                    ? "Start Focus"
                    : "Resume"}
              </button>
              <button
                type="button"
                className="icon-btn focus-reset-btn"
                aria-label="Reset"
                title="Reset timer"
                onClick={() => void handleReset()}
              >
                <RotateCcw size={14} />
              </button>
            </div>
          </div>

          <div className="focus-side-col">
            <div className="focus-config-card">
              <div className="focus-mode-switch" role="group" aria-label="Session mode">
                {MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.phase}
                    type="button"
                    className={`focus-mode-btn${
                      activeModePhase === opt.phase ? " active" : ""
                    }${opt.phase !== "focus" && activeModePhase === opt.phase ? " break" : ""}`}
                    onClick={() => {
                      setShowCustom(false);
                      void handleStartPreset(
                        opt.phase,
                        opt.phase === "focus"
                          ? current.phase === "idle" || current.phase === "focus"
                            ? current.totalSecs > 0
                              ? current.totalSecs
                              : opt.defaultSecs
                            : opt.defaultSecs
                          : opt.defaultSecs
                      );
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <label className="focus-field-group">
                <span className="focus-field-label">Fokus pada apa?</span>
                <input
                  className="setting-input focus-task-input"
                  placeholder="Mis. Review PR atau nulis catatan..."
                  aria-label="Focus task label"
                  value={taskLabel}
                  onChange={(e) => setTaskLabel(e.target.value)}
                />
              </label>

              <div className="focus-field-group">
                <span className="focus-field-label">Durasi cepat</span>
                <div className="focus-chip-row">
                  {FOCUS_PRESETS.map((p) => {
                    const isActive =
                      !showCustom &&
                      current.phase === "focus" &&
                      current.totalSecs === p.secs;
                    return (
                      <button
                        key={p.secs}
                        type="button"
                        className={`focus-chip${isActive ? " active" : ""}`}
                        onClick={() => {
                          setShowCustom(false);
                          void handleStartPreset("focus", p.secs);
                        }}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className={`focus-chip${customChipActive ? " active" : ""}`}
                    onClick={() => setShowCustom((prev) => !prev)}
                  >
                    Custom
                  </button>
                </div>

                {showCustom && (
                  <form className="focus-custom-row" onSubmit={handleStartCustom}>
                    <input
                      type="number"
                      min={1}
                      max={240}
                      step={1}
                      className="setting-input focus-custom-input"
                      aria-label="Custom focus minutes"
                      placeholder="Min"
                      value={customMinutes}
                      onChange={(e) => setCustomMinutes(e.target.value)}
                    />
                    <span className="focus-unit">min</span>
                    <button type="submit" className="icon-btn" disabled={!isCustomValid}>
                      Start Custom
                    </button>
                  </form>
                )}
              </div>

              <div className="focus-toggle-row">
                <div className="focus-toggle-meta">
                  <span className="focus-toggle-label">Auto-start Break</span>
                  <span className="focus-toggle-desc">
                    Langsung mulai istirahat saat fokus selesai
                  </span>
                </div>
                <label className="toggle-switch">
                  <input
                    type="checkbox"
                    role="switch"
                    aria-label="Auto-start Break"
                    checked={Boolean(autoStartBreak)}
                    onChange={(e) => onToggleAutoStartBreak?.(e.target.checked)}
                  />
                  <span className="toggle-track" aria-hidden="true">
                    <span className="toggle-thumb" />
                  </span>
                </label>
              </div>
            </div>

            {stats && (
              <button
                type="button"
                className="focus-goal-mini"
                data-testid="focus-goal-mini"
                onClick={() => {
                  setActiveTab("stats");
                  void refreshStats();
                }}
              >
                <div className="focus-goal-mini-header">
                  <span>Target Hari Ini</span>
                  <span className="focus-goal-mini-link">
                    Stats <ChevronRight size={12} />
                  </span>
                </div>
                <span className="focus-goal-mini-text">
                  Today: {todaySessions}/{goalSessions} sessions · {todayMins}/{goalMinutes}m
                </span>
                <div className="focus-progress-track">
                  <div
                    className="focus-progress-fill"
                    style={{ width: `${sessionGoalPct}%` }}
                  />
                </div>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="focus-stats-pane">
          <div className="focus-kpi-grid">
            <div className="focus-kpi-card">
              <span className="focus-kpi-label">Hari Ini</span>
              <strong className="focus-kpi-value">{todayMins}m</strong>
              <span className="focus-kpi-sub">{todaySessions} sesi selesai</span>
            </div>
            <div className="focus-kpi-card">
              <span className="focus-kpi-label">7 Hari Terakhir</span>
              <strong className="focus-kpi-value">
                {formatDurationMinutes(stats?.weekSecs ?? 0)}
              </strong>
              <span className="focus-kpi-sub">
                {(stats?.currentStreakDays ?? 0) > 0
                  ? `Streak ${stats?.currentStreakDays} Hari 🔥`
                  : "Mulai streak hari ini"}
              </span>
            </div>
            <div className="focus-kpi-card">
              <span className="focus-kpi-label">Total Fokus</span>
              <strong className="focus-kpi-value">
                {formatDurationMinutes(stats?.totalSecs ?? 0)}
              </strong>
              <span className="focus-kpi-sub">
                {stats?.totalSessions ?? 0} total sesi
              </span>
            </div>
          </div>

          <div className="focus-goal-card">
            <div className="focus-card-header">
              <span>Daily Goal</span>
              {!editingGoal && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setEditingGoal(true)}
                >
                  Edit Goal
                </button>
              )}
            </div>

            {editingGoal ? (
              <form className="focus-goal-editor" onSubmit={handleSaveGoal}>
                <label className="focus-goal-field">
                  <span>Sessions</span>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    aria-label="Goal sessions"
                    className="setting-input focus-custom-input"
                    value={goalSessionsInput}
                    onChange={(e) => setGoalSessionsInput(e.target.value)}
                  />
                </label>
                <label className="focus-goal-field">
                  <span>Minutes</span>
                  <input
                    type="number"
                    min={15}
                    max={720}
                    step={5}
                    aria-label="Goal minutes"
                    className="setting-input focus-custom-input"
                    value={goalMinutesInput}
                    onChange={(e) => setGoalMinutesInput(e.target.value)}
                  />
                </label>
                <button type="submit" className="icon-btn primary">
                  Save Goal
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setEditingGoal(false)}
                >
                  Cancel
                </button>
              </form>
            ) : (
              <div className="focus-goal-bars">
                <div className="focus-goal-bar-item">
                  <div className="focus-goal-bar-meta">
                    <span>Sessions</span>
                    <span>
                      {todaySessions} / {goalSessions} ({sessionGoalPct}%)
                    </span>
                  </div>
                  <div className="focus-progress-track">
                    <div
                      className="focus-progress-fill"
                      style={{ width: `${sessionGoalPct}%` }}
                    />
                  </div>
                </div>
                <div className="focus-goal-bar-item">
                  <div className="focus-goal-bar-meta">
                    <span>Focus Time</span>
                    <span>
                      {todayMins}m / {goalMinutes}m ({minuteGoalPct}%)
                    </span>
                  </div>
                  <div className="focus-progress-track">
                    <div
                      className="focus-progress-fill"
                      style={{ width: `${minuteGoalPct}%` }}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="focus-chart-card">
            <div className="focus-card-header">
              <span>7 Hari Terakhir</span>
              <span className="focus-unit">{stats?.weekSessions ?? 0} sesi selesai</span>
            </div>
            <div className="focus-chart-bars">
              {(stats?.last7Days ?? []).map((pt) => {
                const mins = Math.round(pt.totalSecs / 60);
                const heightPct =
                  pt.totalSecs > 0 ? Math.max(14, Math.round((pt.totalSecs / maxWeekSecs) * 100)) : 6;
                return (
                  <div
                    key={pt.date}
                    className="focus-chart-col"
                    title={`${pt.date}: ${pt.sessions} sessions (${formatDurationMinutes(pt.totalSecs)})`}
                  >
                    <span className="focus-chart-tooltip">{mins}m</span>
                    <div className="focus-chart-track">
                      <div
                        className={`focus-chart-bar${pt.totalSecs > 0 ? " filled" : ""}`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="focus-chart-day">{pt.dayLabel}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="focus-history-card">
            <div className="focus-card-header">
              <span>Completed Sessions</span>
              <span className="focus-unit">{stats?.recentSessions.length ?? 0} tampil</span>
            </div>
            {!stats || stats.recentSessions.length === 0 ? (
              <div className="focus-history-empty">
                Belum ada sesi fokus yang selesai. Selesaikan satu sesi untuk mulai mencatat progresmu!
              </div>
            ) : (
              <div className="focus-history-list">
                {stats.recentSessions.map((entry) => (
                  <div key={entry.id} className="focus-history-row">
                    <div className="focus-history-main">
                      <span className="focus-history-label">{entry.label}</span>
                      <span className="focus-history-time">
                        {formatCompletedAt(entry.completedAt)}
                      </span>
                    </div>
                    <div className="focus-history-actions">
                      <span className="pill">{formatDurationMinutes(entry.durationSecs)}</span>
                      <button
                        type="button"
                        className="icon-btn danger focus-history-delete"
                        aria-label={`Delete session ${entry.label}`}
                        onClick={() => void handleDeleteSession(entry.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="footer-bar">
        <span className="footer-brand">
          <SuperCommandMiniLogo />
          <span>Focus Timer</span>
        </span>
        <div className="footer-hints">
          {activeTab === "timer" && (
            <>
              <span className="hint-item">
                Start/Pause <kbd>Space</kbd>
              </span>
              <span className="footer-sep" aria-hidden="true">
                |
              </span>
            </>
          )}
          <span className="hint-item">
            Back <kbd>Esc</kbd>
          </span>
        </div>
      </div>
    </>
  );
}
