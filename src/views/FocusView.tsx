import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  BarChart3,
  Clock,
  Flame,
  Focus,
  GanttChart,
  ListChecks,
  PanelLeft,
  Pencil,
  SlidersHorizontal,
  Timer,
  Trash2,
} from "lucide-react";
import { api } from "../api/tauri";
import { CustomSelect } from "../components/CustomSelect";
import { EmptyState } from "../components/EmptyState";
import {
  BUILTIN_FOCUS_CYCLES,
  FocusCycleForm,
  FocusCycleList,
  type FocusCycleSavePayload,
} from "../components/focus/FocusCycleManager";
import {
  AutoCycleSwitch,
  CycleDotsStepper,
  CycleTimelineBar,
  DailyGoalMini,
  ManualModeSwitch,
  NextPhasePreview,
  QuickOverrideChips,
  TaskLabelInput,
  TimerActionRow,
  getFocusMicrocopy,
} from "../components/focus/FocusSharedControls";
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

type ActiveFocusLayout = "sidebar" | "timeline" | "zen";
type FocusTab = "timer" | "cycles" | "stats";
type CycleEditorState =
  | { mode: "create" }
  | { mode: "edit"; cycle: FocusCyclePreset }
  | null;

const LAYOUT_OPTIONS: Array<{
  value: ActiveFocusLayout;
  label: string;
  Icon: typeof PanelLeft;
}> = [
  { value: "sidebar", label: "Sidebar", Icon: PanelLeft },
  { value: "timeline", label: "Timeline", Icon: GanttChart },
  { value: "zen", label: "Zen", Icon: Focus },
];

const RING_RADIUS = 82;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function normalizeFocusLayout(raw?: string): ActiveFocusLayout {
  if (raw === "timeline" || raw === "zen") return raw;
  return "sidebar";
}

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
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(ts * 1000).toLocaleDateString();
}

export function FocusView({
  status,
  focusLayout,
  cycles,
  onChangeFocusLayout,
  onReloadCycles,
  autoCycle,
  onToggleAutoCycle,
  autoStartBreak,
  onToggleAutoStartBreak,
  onStatusChange,
  onBack,
}: FocusViewProps) {
  const current: FocusTimerStatus = status ?? {
    phase: "idle",
    remainingSecs: 50 * 60,
    totalSecs: 50 * 60,
    isRunning: false,
    label: "",
    completedSessions: 0,
    cycleId: "deep-work",
    cycleName: "Deep Work",
    cycleSession: 1,
    cycleTotalSessions: 4,
    nextPhase: "focus",
    nextPhaseSecs: 3000,
    cycleCompleted: false,
  };

  const [localLayout, setLocalLayout] = useState<ActiveFocusLayout>(() =>
    normalizeFocusLayout(focusLayout)
  );
  const activeLayout: ActiveFocusLayout =
    focusLayout !== undefined ? normalizeFocusLayout(focusLayout) : localLayout;

  const [localCycles, setLocalCycles] =
    useState<FocusCyclePreset[]>(BUILTIN_FOCUS_CYCLES);
  const [localAutoCycle, setLocalAutoCycle] = useState(true);

  const [activeTab, setActiveTab] = useState<FocusTab>("timer");
  const [taskLabel, setTaskLabel] = useState(current.label);
  const [customMinutes, setCustomMinutes] = useState("30");
  const [showCustom, setShowCustom] = useState(false);
  const [stats, setStats] = useState<FocusStats | null>(null);
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalSessionsInput, setGoalSessionsInput] = useState("4");
  const [goalMinutesInput, setGoalMinutesInput] = useState("120");
  const [cycleEditor, setCycleEditor] = useState<CycleEditorState>(null);
  const [cycleSaving, setCycleSaving] = useState(false);
  const [cycleError, setCycleError] = useState<string | null>(null);
  const [zenSetupOpen, setZenSetupOpen] = useState(false);

  const parsedCustomMinutes = Number.parseInt(customMinutes, 10);
  const isCustomValid =
    Number.isFinite(parsedCustomMinutes) &&
    parsedCustomMinutes >= 1 &&
    parsedCustomMinutes <= 240;

  useEffect(() => {
    if (cycles !== undefined) return;
    let active = true;
    void api
      .listFocusCycles()
      .then((rows) => {
        if (active && rows.length > 0) setLocalCycles(rows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [cycles]);

  const availableCycles = useMemo(() => {
    const source = cycles !== undefined ? cycles : localCycles;
    return source.length > 0 ? source : BUILTIN_FOCUS_CYCLES;
  }, [cycles, localCycles]);

  const activeCycle = useMemo(
    () =>
      availableCycles.find((c) => c.id === current.cycleId) ??
      availableCycles[0] ??
      BUILTIN_FOCUS_CYCLES[0],
    [availableCycles, current.cycleId]
  );

  const isAutoCycle =
    autoCycle !== undefined
      ? Boolean(autoCycle)
      : autoStartBreak !== undefined
        ? Boolean(autoStartBreak)
        : localAutoCycle;

  const handleToggleAutoCycle = (enabled: boolean) => {
    if (onToggleAutoCycle) {
      onToggleAutoCycle(enabled);
    } else if (onToggleAutoStartBreak) {
      onToggleAutoStartBreak(enabled);
    } else {
      setLocalAutoCycle(enabled);
    }
  };

  const handleChangeLayout = (next: ActiveFocusLayout) => {
    if (next !== "timeline" && activeTab === "cycles") {
      setActiveTab("timer");
    }
    setCycleEditor(null);
    setCycleError(null);
    if (focusLayout === undefined) {
      setLocalLayout(next);
    }
    onChangeFocusLayout?.(next);
  };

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

  const handleStartPreset = useCallback(
    async (
      phase: "focus" | "short_break" | "long_break",
      secs: number
    ) => {
      const next = await api
        .startFocusTimer(phase, secs, taskLabel.trim() || undefined)
        .catch(() => null);
      if (next) {
        onStatusChange(next);
        setZenSetupOpen(false);
      }
    },
    [onStatusChange, taskLabel]
  );

  const handleToggle = useCallback(async () => {
    if (current.phase === "idle") {
      const defaultFocusSecs =
        current.totalSecs > 0
          ? current.totalSecs
          : activeCycle.focusMins * 60;
      await handleStartPreset("focus", defaultFocusSecs);
      return;
    }
    const next = await api.toggleFocusTimer().catch(() => null);
    if (next) onStatusChange(next);
  }, [activeCycle.focusMins, current.phase, current.totalSecs, handleStartPreset, onStatusChange]);

  const handleSkip = useCallback(async () => {
    const next = await api.skipFocusPhase().catch(() => null);
    if (next) onStatusChange(next);
  }, [onStatusChange]);

  const handleReset = useCallback(async () => {
    const next = await api.resetFocusTimer().catch(() => null);
    if (next) {
      onStatusChange(next);
      setZenSetupOpen(false);
    }
  }, [onStatusChange]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === "Escape") {
        e.preventDefault();
        if (cycleEditor) {
          setCycleEditor(null);
          setCycleError(null);
        } else if (editingGoal) {
          setEditingGoal(false);
        } else {
          onBack();
        }
        return;
      }
      if (activeTab !== "timer" || cycleEditor) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "BUTTON" ||
        tag === "SELECT"
      ) {
        return;
      }
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        void handleToggle();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [activeTab, cycleEditor, editingGoal, handleToggle, onBack]);

  const handleStartCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCustomValid) return;
    setShowCustom(false);
    void handleStartPreset("focus", parsedCustomMinutes * 60);
  };

  const handleSelectCycle = async (cycleId: string) => {
    const next = await api.selectFocusCycle(cycleId).catch(() => null);
    if (next) onStatusChange(next);
  };

  const handleSaveCycle = async (payload: FocusCycleSavePayload) => {
    setCycleSaving(true);
    setCycleError(null);
    try {
      const saved = await api.saveFocusCycle(payload);
      if (cycles === undefined) {
        const rows = await api.listFocusCycles().catch(() => null);
        if (rows && rows.length > 0) {
          setLocalCycles(rows);
        } else {
          setLocalCycles((prev) => [
            ...prev.filter((c) => c.id !== saved.id),
            saved,
          ]);
        }
      } else {
        onReloadCycles?.();
      }
      setCycleEditor(null);
    } catch (err) {
      setCycleError(String(err));
    } finally {
      setCycleSaving(false);
    }
  };

  const handleDeleteCycle = async (cycle: FocusCyclePreset) => {
    if (cycle.isBuiltin) return;
    try {
      const nextStatus = await api.deleteFocusCycle(cycle.id);
      if (nextStatus) onStatusChange(nextStatus);
      if (cycles === undefined) {
        const rows = await api.listFocusCycles().catch(() => null);
        if (rows && rows.length > 0) {
          setLocalCycles(rows);
        } else {
          setLocalCycles((prev) => prev.filter((c) => c.id !== cycle.id));
        }
      } else {
        onReloadCycles?.();
      }
      if (cycleEditor?.mode === "edit" && cycleEditor.cycle.id === cycle.id) {
        setCycleEditor(null);
        setCycleError(null);
      }
    } catch (err) {
      setCycleError(String(err));
    }
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const sessions = Math.min(
      24,
      Math.max(1, Number.parseInt(goalSessionsInput, 10) || 4)
    );
    const mins = Math.min(
      720,
      Math.max(15, Number.parseInt(goalMinutesInput, 10) || 120)
    );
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

  const progressPct =
    current.totalSecs > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              ((current.totalSecs - current.remainingSecs) / current.totalSecs) *
                100
            )
          )
        )
      : 0;
  const ringOffset = RING_CIRCUMFERENCE * (1 - progressPct / 100);
  const isBreakPhase =
    current.phase === "short_break" || current.phase === "long_break";
  const totalCycleSessions = Math.max(
    1,
    activeCycle.sessionsBeforeLongBreak || current.cycleTotalSessions || 4
  );
  const currentSessionNum = Math.min(
    totalCycleSessions,
    Math.max(1, current.cycleSession || 1)
  );

  const todaySessions = stats?.todaySessions ?? current.completedSessions;
  const todayMins = Math.round((stats?.todaySecs ?? 0) / 60);
  const streakDays = stats?.currentStreakDays ?? 0;
  const goalSessions = stats?.dailyGoal.dailySessions ?? 4;
  const goalMinutes = stats?.dailyGoal.dailyMinutes ?? 120;
  const sessionGoalPct = Math.min(
    100,
    Math.round((todaySessions / Math.max(1, goalSessions)) * 100)
  );
  const minuteGoalPct = Math.min(
    100,
    Math.round((todayMins / Math.max(1, goalMinutes)) * 100)
  );
  const maxWeekSecs = Math.max(
    1,
    ...(stats?.last7Days.map((d) => d.totalSecs) ?? [1])
  );

  const cycleSelectOptions = useMemo(
    () =>
      availableCycles.map((c) => ({
        value: c.id,
        label: `${c.name} (${c.focusMins}/${c.shortBreakMins}m)`,
      })),
    [availableCycles]
  );

  const selectTab = (nextTab: FocusTab) => {
    setCycleEditor(null);
    setCycleError(null);
    setActiveTab(nextTab);
    if (nextTab === "stats") {
      void refreshStats();
    }
  };

  const showZenSetup = current.phase === "idle" || zenSetupOpen;

  const cycleEditorForm = cycleEditor ? (
    <FocusCycleForm
      initialCycle={cycleEditor.mode === "edit" ? cycleEditor.cycle : null}
      saving={cycleSaving}
      serverError={cycleError}
      onSubmit={handleSaveCycle}
      onCancel={() => {
        setCycleEditor(null);
        setCycleError(null);
      }}
    />
  ) : null;

  return (
    <>
      <div className="search-bar focus-header">
        <button
          type="button"
          className="icon-btn"
          onClick={onBack}
          aria-label="Back to launcher"
        >
          <ArrowLeft size={14} aria-hidden="true" />
        </button>
        <div className="focus-header-title">
          <Timer size={15} aria-hidden="true" />
          <span>Focus Timer</span>
        </div>

        <div
          className="segmented-control"
          role="tablist"
          aria-label="Focus sections"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "timer"}
            className={`segmented-btn focus-nav-tab${
              activeTab === "timer" ? " active" : ""
            }`}
            onClick={() => selectTab("timer")}
          >
            <Timer size={12} aria-hidden="true" />
            <span>Timer</span>
          </button>
          {activeLayout === "timeline" && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "cycles"}
              className={`segmented-btn focus-nav-tab${
                activeTab === "cycles" ? " active" : ""
              }`}
              onClick={() => selectTab("cycles")}
            >
              <ListChecks size={12} aria-hidden="true" />
              <span>Cycles</span>
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "stats"}
            className={`segmented-btn focus-nav-tab${
              activeTab === "stats" ? " active" : ""
            }`}
            onClick={() => selectTab("stats")}
          >
            <BarChart3 size={12} aria-hidden="true" />
            <span>Stats</span>
          </button>
        </div>

        <div
          className="segmented-control focus-layout-switcher"
          role="radiogroup"
          aria-label="Focus layout"
        >
          {LAYOUT_OPTIONS.map(({ value, label, Icon }) => {
            const active = activeLayout === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={label}
                title={label}
                className={`segmented-btn focus-layout-btn${
                  active ? " active" : ""
                }`}
                onClick={() => handleChangeLayout(value)}
              >
                <Icon size={13} aria-hidden="true" />
              </button>
            );
          })}
        </div>

        {streakDays > 0 && (
          <span
            className="pill focus-streak-pill"
            data-testid="focus-streak-pill"
            title={`${streakDays}-day focus streak`}
            aria-label={`${streakDays} day focus streak`}
          >
            <Flame
              size={12}
              className="focus-flame-icon active"
              fill="currentColor"
              aria-hidden="true"
            />
            <span>{streakDays}d</span>
          </span>
        )}
        <span className="pill focus-session-pill">{todaySessions} sessions</span>
      </div>

      {activeTab === "stats" ? (
        <div className="focus-stats-pane">
          <div className="focus-kpi-grid">
            <div className="focus-kpi-card">
              <span className="focus-kpi-label">Today</span>
              <strong className="focus-kpi-value">{todayMins}m</strong>
              <span className="focus-kpi-sub">
                {todaySessions} sessions
              </span>
            </div>
            <div className="focus-kpi-card">
              <span className="focus-kpi-label">Last 7 Days</span>
              <strong className="focus-kpi-value">
                {formatDurationMinutes(stats?.weekSecs ?? 0)}
              </strong>
              <span className="focus-kpi-sub">
                {stats?.weekSessions ?? 0} sessions
              </span>
            </div>
            <div className="focus-kpi-card">
              <span className="focus-kpi-label">Total Focus</span>
              <strong className="focus-kpi-value">
                {formatDurationMinutes(stats?.totalSecs ?? 0)}
              </strong>
              <span className="focus-kpi-sub">
                {stats?.totalSessions ?? 0} total
              </span>
            </div>
            <div
              className={`focus-kpi-card${streakDays > 0 ? " focus-kpi-flame" : ""}`}
              data-testid="focus-streak-kpi"
            >
              <span className="focus-kpi-label">Active Days</span>
              <strong
                className="focus-kpi-value focus-streak-value"
                aria-label={`${streakDays} day focus streak`}
              >
                <Flame
                  size={18}
                  className={`focus-flame-icon${streakDays > 0 ? " active" : ""}`}
                  fill={streakDays > 0 ? "currentColor" : "none"}
                  aria-hidden="true"
                />
                <span>{streakDays}d</span>
              </strong>
              <span className={`focus-kpi-sub${streakDays > 0 ? " flame" : ""}`}>
                {streakDays > 0 ? "Keep it going" : "Start today"}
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
              <span>Last 7 Days</span>
              <span className="focus-unit">
                {stats?.weekSessions ?? 0} sessions completed
              </span>
            </div>
            <div className="focus-chart-bars">
              {(stats?.last7Days ?? []).map((pt) => {
                const mins = Math.round(pt.totalSecs / 60);
                const heightPct =
                  pt.totalSecs > 0
                    ? Math.max(14, Math.round((pt.totalSecs / maxWeekSecs) * 100))
                    : 6;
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
              <span className="focus-unit">
                {stats?.recentSessions.length ?? 0} shown
              </span>
            </div>
            {!stats || stats.recentSessions.length === 0 ? (
              <EmptyState
                icon={<Clock size={26} />}
                title="No completed sessions yet"
                hint="Finish a focus session to start tracking your progress."
              />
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
                      <span className="pill">
                        {formatDurationMinutes(entry.durationSecs)}
                      </span>
                      <button
                        type="button"
                        className="icon-btn danger focus-history-delete"
                        aria-label={`Delete session ${entry.label}`}
                        onClick={() => void handleDeleteSession(entry.id)}
                      >
                        <Trash2 size={12} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : activeLayout === "timeline" && activeTab === "cycles" ? (
        <div className="focus-cycles-pane">
          {cycleEditorForm}
          {!cycleEditor && cycleError && (
            <div className="setting-error" role="alert">
              {cycleError}
            </div>
          )}
          <FocusCycleList
            variant="cards"
            cycles={availableCycles}
            activeCycleId={activeCycle.id}
            onSelectCycle={(id) => void handleSelectCycle(id)}
            onCreateClick={() => {
              setCycleError(null);
              setCycleEditor({ mode: "create" });
            }}
            onEditClick={(cycle) => {
              setCycleError(null);
              setCycleEditor({ mode: "edit", cycle });
            }}
            onDeleteClick={(cycle) => void handleDeleteCycle(cycle)}
          />
        </div>
      ) : activeLayout === "sidebar" ? (
        <div className="focus-sidebar-layout">
          <aside className="focus-sidebar" aria-label="Cycle presets">
            <FocusCycleList
              variant="sidebar"
              cycles={availableCycles}
              activeCycleId={activeCycle.id}
              onSelectCycle={(id) => void handleSelectCycle(id)}
              onCreateClick={() => {
                setCycleError(null);
                setCycleEditor({ mode: "create" });
              }}
              onEditClick={(cycle) => {
                setCycleError(null);
                setCycleEditor({ mode: "edit", cycle });
              }}
              onDeleteClick={(cycle) => void handleDeleteCycle(cycle)}
            />

            <AutoCycleSwitch
              compact
              checked={isAutoCycle}
              onChange={handleToggleAutoCycle}
            />

            {stats && (
              <DailyGoalMini
                todaySessions={todaySessions}
                goalSessions={goalSessions}
                todayMins={todayMins}
                goalMinutes={goalMinutes}
                sessionGoalPct={sessionGoalPct}
                onOpenStats={() => selectTab("stats")}
              />
            )}
          </aside>

          <div className="focus-sidebar-main">
            {cycleEditorForm ?? (
              <>
                {cycleError && (
                  <div className="setting-error" role="alert">
                    {cycleError}
                  </div>
                )}
                <div
                  className={`focus-hero-card focus-sidebar-hero${
                    isBreakPhase ? " break-mode" : ""
                  }`}
                >
                  <div className="focus-hero-top-row">
                    <span className="pill focus-phase-pill">
                      {formatFocusPhase(current.phase)}
                    </span>
                    <span className="focus-session-counter">
                      Session {currentSessionNum} / {totalCycleSessions}
                    </span>
                    <NextPhasePreview current={current} />
                  </div>

                  <div className="focus-ring-wrap compact">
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

                  <p className="focus-microcopy">{getFocusMicrocopy(current)}</p>

                  <TimerActionRow
                    current={current}
                    onToggle={() => void handleToggle()}
                    onSkip={() => void handleSkip()}
                    onReset={() => void handleReset()}
                  />
                </div>

                <div className="focus-config-card">
                  <div className="focus-config-top-row">
                    <TaskLabelInput
                      showLabel={false}
                      value={taskLabel}
                      onChange={setTaskLabel}
                    />
                    <ManualModeSwitch
                      phase={current.phase}
                      activeCycle={activeCycle}
                      onSelectPhase={(phase, secs) => {
                        setShowCustom(false);
                        void handleStartPreset(phase, secs);
                      }}
                    />
                  </div>
                  <QuickOverrideChips
                    compact
                    phase={current.phase}
                    totalSecs={current.totalSecs}
                    showCustom={showCustom}
                    customMinutes={customMinutes}
                    isCustomValid={isCustomValid}
                    onToggleCustom={() => setShowCustom((prev) => !prev)}
                    onCustomMinutesChange={setCustomMinutes}
                    onStartPresetSecs={(secs) => {
                      setShowCustom(false);
                      void handleStartPreset("focus", secs);
                    }}
                    onStartCustom={handleStartCustom}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      ) : activeLayout === "timeline" ? (
        <div className="focus-timeline-pane">
          <div className="focus-timeline-topbar">
            <div className="focus-timeline-cycle-picker">
              <span className="focus-field-label">Cycle</span>
              <CustomSelect
                ariaLabel="Active cycle"
                variant="compact"
                value={activeCycle.id}
                options={cycleSelectOptions}
                onChange={(id) => void handleSelectCycle(id)}
              />
            </div>
            <AutoCycleSwitch
              compact
              checked={isAutoCycle}
              onChange={handleToggleAutoCycle}
            />
          </div>

          <CycleTimelineBar
            current={current}
            activeCycle={activeCycle}
            progressPct={progressPct}
          />

          <div
            className={`focus-timeline-stage${
              isBreakPhase ? " break-mode" : ""
            }`}
          >
            <div className="focus-timeline-stage-head">
              <span className="pill focus-phase-pill">
                {formatFocusPhase(current.phase)}
              </span>
              <span className="focus-microcopy">
                {getFocusMicrocopy(current)}
              </span>
            </div>

            <div className="focus-clock focus-timeline-clock" data-testid="focus-clock">
              {formatFocusClock(current.remainingSecs)}
            </div>

            <div className="focus-timeline-stage-controls">
              <TaskLabelInput
                showLabel={false}
                value={taskLabel}
                onChange={setTaskLabel}
              />
              <TimerActionRow
                current={current}
                onToggle={() => void handleToggle()}
                onSkip={() => void handleSkip()}
                onReset={() => void handleReset()}
              />
            </div>
          </div>

          <div className="focus-timeline-overrides">
            <ManualModeSwitch
              phase={current.phase}
              activeCycle={activeCycle}
              onSelectPhase={(phase, secs) => {
                setShowCustom(false);
                void handleStartPreset(phase, secs);
              }}
            />
            <QuickOverrideChips
              compact
              phase={current.phase}
              totalSecs={current.totalSecs}
              showCustom={showCustom}
              customMinutes={customMinutes}
              isCustomValid={isCustomValid}
              onToggleCustom={() => setShowCustom((prev) => !prev)}
              onCustomMinutesChange={setCustomMinutes}
              onStartPresetSecs={(secs) => {
                setShowCustom(false);
                void handleStartPreset("focus", secs);
              }}
              onStartCustom={handleStartCustom}
            />
          </div>

          {stats && (
            <DailyGoalMini
              variant="strip"
              todaySessions={todaySessions}
              goalSessions={goalSessions}
              todayMins={todayMins}
              goalMinutes={goalMinutes}
              sessionGoalPct={sessionGoalPct}
              onOpenStats={() => selectTab("stats")}
            />
          )}
        </div>
      ) : (
        <div className="focus-zen-pane">
          {cycleEditorForm ? (
            <div className="focus-zen-editor-wrap">{cycleEditorForm}</div>
          ) : showZenSetup ? (
            <div
              className={`focus-zen-setup-card${
                isBreakPhase ? " break-mode" : ""
              }`}
            >
              <div className="focus-zen-setup-head">
                <div className="focus-hero-top-row">
                  <span className="pill focus-phase-pill">
                    {formatFocusPhase(current.phase)}
                  </span>
                  <span className="focus-clock focus-zen-mini-clock" data-testid="focus-clock">
                    {formatFocusClock(current.remainingSecs)}
                  </span>
                  <NextPhasePreview current={current} />
                </div>
                {current.phase !== "idle" && (
                  <button
                    type="button"
                    className="icon-btn focus-zen-setup-toggle"
                    aria-expanded={true}
                    onClick={() => setZenSetupOpen(false)}
                  >
                    <SlidersHorizontal size={12} aria-hidden="true" />
                    <span>Cycle Setup</span>
                  </button>
                )}
              </div>

              {cycleError && (
                <div className="setting-error" role="alert">
                  {cycleError}
                </div>
              )}

              <div className="focus-zen-cycle-row">
                <div className="focus-zen-select-wrap">
                  <CustomSelect
                    ariaLabel="Active cycle"
                    variant="fill"
                    value={activeCycle.id}
                    options={cycleSelectOptions}
                    onChange={(id) => void handleSelectCycle(id)}
                  />
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Create custom cycle"
                  onClick={() => {
                    setCycleError(null);
                    setCycleEditor({ mode: "create" });
                  }}
                >
                  + Custom
                </button>
                {!activeCycle.isBuiltin && (
                  <>
                    <button
                      type="button"
                      className="icon-btn focus-icon-square"
                      aria-label={`Edit cycle ${activeCycle.name}`}
                      title="Edit cycle"
                      onClick={() => {
                        setCycleError(null);
                        setCycleEditor({ mode: "edit", cycle: activeCycle });
                      }}
                    >
                      <Pencil size={12} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn danger focus-icon-square"
                      aria-label={`Delete cycle ${activeCycle.name}`}
                      title="Delete cycle"
                      onClick={() => void handleDeleteCycle(activeCycle)}
                    >
                      <Trash2 size={12} aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>

              <TaskLabelInput
                showLabel={false}
                value={taskLabel}
                onChange={setTaskLabel}
              />

              <QuickOverrideChips
                compact
                phase={current.phase}
                totalSecs={current.totalSecs}
                showCustom={showCustom}
                customMinutes={customMinutes}
                isCustomValid={isCustomValid}
                onToggleCustom={() => setShowCustom((prev) => !prev)}
                onCustomMinutesChange={setCustomMinutes}
                onStartPresetSecs={(secs) => {
                  setShowCustom(false);
                  void handleStartPreset("focus", secs);
                }}
                onStartCustom={handleStartCustom}
              />

              <AutoCycleSwitch
                compact
                checked={isAutoCycle}
                onChange={handleToggleAutoCycle}
              />

              <TimerActionRow
                current={current}
                onToggle={() => void handleToggle()}
                onSkip={() => void handleSkip()}
                onReset={() => void handleReset()}
              />

              {stats && (
                <DailyGoalMini
                  variant="strip"
                  todaySessions={todaySessions}
                  goalSessions={goalSessions}
                  todayMins={todayMins}
                  goalMinutes={goalMinutes}
                  sessionGoalPct={sessionGoalPct}
                  onOpenStats={() => selectTab("stats")}
                />
              )}
            </div>
          ) : (
            <div
              className={`focus-zen-active${isBreakPhase ? " break-mode" : ""}`}
            >
              <div className="focus-zen-active-meta">
                <span className="pill focus-phase-pill">
                  {formatFocusPhase(current.phase)}
                </span>
                <span className="focus-session-counter">
                  {activeCycle.name} · Session {currentSessionNum} /{" "}
                  {totalCycleSessions}
                </span>
              </div>

              <div
                className="focus-clock focus-zen-clock"
                data-testid="focus-clock"
              >
                {formatFocusClock(current.remainingSecs)}
              </div>

              {taskLabel.trim() ? (
                <div className="focus-zen-task" title={taskLabel}>
                  {taskLabel}
                </div>
              ) : (
                <p className="focus-microcopy">{getFocusMicrocopy(current)}</p>
              )}

              <CycleDotsStepper current={current} activeCycle={activeCycle} />

              <TimerActionRow
                current={current}
                onToggle={() => void handleToggle()}
                onSkip={() => void handleSkip()}
                onReset={() => void handleReset()}
              />

              <button
                type="button"
                className="icon-btn focus-zen-setup-toggle"
                aria-expanded={false}
                onClick={() => setZenSetupOpen(true)}
              >
                <SlidersHorizontal size={12} aria-hidden="true" />
                <span>Cycle Setup</span>
              </button>
            </div>
          )}
        </div>
      )}

      <div className="footer-bar">
        <span className="footer-brand">
          <SuperCommandMiniLogo />
          <span>Focus Timer</span>
        </span>
        <div className="footer-hints">
          {activeTab === "timer" && !cycleEditor && (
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
