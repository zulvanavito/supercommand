import { ChevronRight, Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import type { FocusCyclePreset, FocusTimerStatus } from "../../types";

export const FOCUS_PRESETS: Array<{ label: string; secs: number }> = [
  { label: "15m", secs: 15 * 60 },
  { label: "25m", secs: 25 * 60 },
  { label: "45m", secs: 45 * 60 },
  { label: "60m", secs: 60 * 60 },
];

export function formatPhaseLabel(phase: string): string {
  if (phase === "short_break") return "Short Break";
  if (phase === "long_break") return "Long Break";
  if (phase === "focus") return "Focus";
  return "Ready";
}

export function getFocusMicrocopy(current: FocusTimerStatus): string {
  if (current.phase === "idle") {
    return "Ready to start a focus block?";
  }
  const isBreak =
    current.phase === "short_break" || current.phase === "long_break";
  if (isBreak) {
    return current.isRunning
      ? "Time to recharge, take a breather"
      : "Break is ready, take a moment to rest";
  }
  return current.isRunning
    ? "Stay steady, one step at a time"
    : "Paused, resume whenever you're ready";
}

export function NextPhasePreview({ current }: { current: FocusTimerStatus }) {
  if (current.cycleCompleted) {
    return (
      <span
        className="pill focus-cycle-complete-pill"
        data-testid="focus-cycle-completed"
      >
        Cycle Complete
      </span>
    );
  }
  if (current.nextPhase === "complete") {
    return <span className="focus-next-phase">Next: Cycle Complete</span>;
  }
  const nextMins = Math.max(1, Math.round((current.nextPhaseSecs || 0) / 60));
  return (
    <span className="focus-next-phase">
      Next: {formatPhaseLabel(current.nextPhase)} {nextMins}m
    </span>
  );
}

interface TaskLabelInputProps {
  value: string;
  onChange: (next: string) => void;
  showLabel?: boolean;
}

export function TaskLabelInput({
  value,
  onChange,
  showLabel = true,
}: TaskLabelInputProps) {
  return (
    <label className="focus-field-group">
      {showLabel && <span className="focus-field-label">Focus task</span>}
      <input
        className="setting-input focus-task-input"
        placeholder="e.g. Review PR or write notes..."
        aria-label="Focus task label"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

interface QuickOverrideChipsProps {
  phase: string;
  totalSecs: number;
  showCustom: boolean;
  customMinutes: string;
  isCustomValid: boolean;
  onToggleCustom: () => void;
  onCustomMinutesChange: (val: string) => void;
  onStartPresetSecs: (secs: number) => void;
  onStartCustom: (e: React.FormEvent) => void;
  compact?: boolean;
}

export function QuickOverrideChips({
  phase,
  totalSecs,
  showCustom,
  customMinutes,
  isCustomValid,
  onToggleCustom,
  onCustomMinutesChange,
  onStartPresetSecs,
  onStartCustom,
  compact = false,
}: QuickOverrideChipsProps) {
  const isPresetMatch = FOCUS_PRESETS.some((p) => p.secs === totalSecs);
  const customChipActive = showCustom || (phase === "focus" && !isPresetMatch);

  return (
    <div className={`focus-field-group${compact ? " compact" : ""}`}>
      {!compact && <span className="focus-field-label">Quick override</span>}
      <div className="focus-chip-row">
        {FOCUS_PRESETS.map((p) => {
          const isActive = !showCustom && phase === "focus" && totalSecs === p.secs;
          return (
            <button
              key={p.secs}
              type="button"
              className={`focus-chip${isActive ? " active" : ""}`}
              onClick={() => onStartPresetSecs(p.secs)}
            >
              {p.label}
            </button>
          );
        })}
        <button
          type="button"
          className={`focus-chip${customChipActive ? " active" : ""}`}
          onClick={onToggleCustom}
        >
          Custom
        </button>
      </div>

      {showCustom && (
        <form className="focus-custom-row" onSubmit={onStartCustom}>
          <input
            type="number"
            min={1}
            max={240}
            step={1}
            className="setting-input focus-custom-input"
            aria-label="Custom focus minutes"
            placeholder="Min"
            value={customMinutes}
            onChange={(e) => onCustomMinutesChange(e.target.value)}
          />
          <span className="focus-unit">min</span>
          <button type="submit" className="icon-btn" disabled={!isCustomValid}>
            Start Custom
          </button>
        </form>
      )}
    </div>
  );
}

interface AutoCycleSwitchProps {
  checked: boolean;
  onChange: (enabled: boolean) => void;
  compact?: boolean;
}

export function AutoCycleSwitch({
  checked,
  onChange,
  compact = false,
}: AutoCycleSwitchProps) {
  return (
    <div className={`focus-toggle-row${compact ? " compact" : ""}`}>
      <div className="focus-toggle-meta">
        <span className="focus-toggle-label">Auto Cycle</span>
        {!compact && (
          <span className="focus-toggle-desc">
            Auto-advance focus and break phases
          </span>
        )}
      </div>
      <label className="toggle-switch">
        <input
          type="checkbox"
          role="switch"
          aria-label="Auto Cycle"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="toggle-track" aria-hidden="true">
          <span className="toggle-thumb" />
        </span>
      </label>
    </div>
  );
}

interface TimerActionRowProps {
  current: FocusTimerStatus;
  onToggle: () => void;
  onSkip: () => void;
  onReset: () => void;
}

export function TimerActionRow({
  current,
  onToggle,
  onSkip,
  onReset,
}: TimerActionRowProps) {
  const primaryLabel = current.isRunning
    ? "Pause"
    : current.phase === "idle"
      ? "Start Focus"
      : "Resume";

  return (
    <div className="focus-hero-controls">
      <button
        type="button"
        className="icon-btn focus-primary-pill"
        onClick={onToggle}
      >
        {current.isRunning ? (
          <Pause size={14} aria-hidden="true" />
        ) : (
          <Play size={14} aria-hidden="true" />
        )}
        <span>{primaryLabel}</span>
      </button>
      <button
        type="button"
        className="icon-btn focus-secondary-btn"
        aria-label="Skip"
        title="Skip to next phase"
        disabled={current.phase === "idle"}
        onClick={onSkip}
      >
        <SkipForward size={13} aria-hidden="true" />
        <span>Skip</span>
      </button>
      <button
        type="button"
        className="icon-btn focus-secondary-btn"
        aria-label="Reset"
        title="Reset timer"
        onClick={onReset}
      >
        <RotateCcw size={13} aria-hidden="true" />
        <span>Reset</span>
      </button>
    </div>
  );
}

interface ManualModeSwitchProps {
  phase: string;
  activeCycle: FocusCyclePreset;
  onSelectPhase: (
    phase: "focus" | "short_break" | "long_break",
    secs: number
  ) => void;
}

export function ManualModeSwitch({
  phase,
  activeCycle,
  onSelectPhase,
}: ManualModeSwitchProps) {
  const activeModePhase: "focus" | "short_break" | "long_break" =
    phase === "short_break" || phase === "long_break" ? phase : "focus";

  const options: Array<{
    label: string;
    phase: "focus" | "short_break" | "long_break";
    secs: number;
  }> = [
    { label: "Focus", phase: "focus", secs: activeCycle.focusMins * 60 },
    {
      label: "Short",
      phase: "short_break",
      secs: activeCycle.shortBreakMins * 60,
    },
    {
      label: "Long",
      phase: "long_break",
      secs: activeCycle.longBreakMins * 60,
    },
  ];

  return (
    <div
      className="segmented-control focus-mode-segmented"
      role="group"
      aria-label="Session mode"
    >
      {options.map((opt) => {
        const isActive = activeModePhase === opt.phase;
        const isBreak = opt.phase !== "focus";
        return (
          <button
            key={opt.phase}
            type="button"
            aria-pressed={isActive}
            className={`segmented-btn${isActive ? " active" : ""}${
              isActive && isBreak ? " break" : ""
            }`}
            onClick={() => onSelectPhase(opt.phase, opt.secs)}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

interface TimelineSegment {
  key: string;
  kind: "focus" | "short_break" | "long_break";
  mins: number;
  status: "completed" | "active" | "upcoming";
  fillPct: number;
  title: string;
}

export function buildTimelineSegments(
  current: FocusTimerStatus,
  activeCycle: FocusCyclePreset,
  progressPct: number
): TimelineSegment[] {
  const totalSessions = Math.max(
    1,
    activeCycle.sessionsBeforeLongBreak || current.cycleTotalSessions || 4
  );
  const currentSession = Math.min(
    totalSessions,
    Math.max(1, current.cycleSession || 1)
  );
  const overrideMins = Math.max(1, Math.round((current.totalSecs || 60) / 60));

  const segments: TimelineSegment[] = [];
  for (let s = 1; s <= totalSessions; s += 1) {
    const isActiveFocus = current.phase === "focus" && s === currentSession;
    const focusStatus: "completed" | "active" | "upcoming" =
      current.phase === "idle"
        ? "upcoming"
        : current.phase === "focus"
          ? s < currentSession
            ? "completed"
            : s === currentSession
              ? "active"
              : "upcoming"
          : current.phase === "long_break" || s <= currentSession
            ? "completed"
            : "upcoming";
    const focusMins = isActiveFocus
      ? overrideMins
      : Math.max(1, activeCycle.focusMins);
    segments.push({
      key: `focus-${s}`,
      kind: "focus",
      mins: focusMins,
      status: focusStatus,
      fillPct:
        focusStatus === "completed"
          ? 100
          : focusStatus === "active"
            ? progressPct
            : 0,
      title: `Focus ${s} · ${focusMins}m`,
    });

    if (s < totalSessions) {
      const isActiveShort =
        current.phase === "short_break" && s === currentSession;
      const shortStatus: "completed" | "active" | "upcoming" =
        current.phase === "idle"
          ? "upcoming"
          : current.phase === "focus"
            ? s < currentSession
              ? "completed"
              : "upcoming"
            : current.phase === "short_break"
              ? s < currentSession
                ? "completed"
                : s === currentSession
                  ? "active"
                  : "upcoming"
              : "completed";
      const shortMins = isActiveShort
        ? overrideMins
        : Math.max(1, activeCycle.shortBreakMins);
      segments.push({
        key: `short-${s}`,
        kind: "short_break",
        mins: shortMins,
        status: shortStatus,
        fillPct:
          shortStatus === "completed"
            ? 100
            : shortStatus === "active"
              ? progressPct
              : 0,
        title: `Short Break ${s} · ${shortMins}m`,
      });
    } else {
      const isActiveLong = current.phase === "long_break";
      const longStatus: "completed" | "active" | "upcoming" = isActiveLong
        ? "active"
        : "upcoming";
      const longMins = isActiveLong
        ? overrideMins
        : Math.max(1, activeCycle.longBreakMins);
      segments.push({
        key: `long-${s}`,
        kind: "long_break",
        mins: longMins,
        status: longStatus,
        fillPct: longStatus === "active" ? progressPct : 0,
        title: `Long Break · ${longMins}m`,
      });
    }
  }
  return segments;
}

interface CycleTimelineBarProps {
  current: FocusTimerStatus;
  activeCycle: FocusCyclePreset;
  progressPct: number;
}

export function CycleTimelineBar({
  current,
  activeCycle,
  progressPct,
}: CycleTimelineBarProps) {
  const segments = buildTimelineSegments(current, activeCycle, progressPct);
  const totalSessions = Math.max(
    1,
    activeCycle.sessionsBeforeLongBreak || current.cycleTotalSessions || 4
  );

  return (
    <div className="focus-timeline-card">
      <div className="focus-timeline-meta">
        <span className="focus-timeline-cycle-name">
          {activeCycle.name} · Session {Math.min(totalSessions, Math.max(1, current.cycleSession))} / {totalSessions}
        </span>
        <NextPhasePreview current={current} />
      </div>

      <div
        className="focus-timeline-bar"
        data-testid="focus-timeline-bar"
        role="group"
        aria-label="Cycle timeline"
      >
        {segments.map((seg) => {
          const isBreak = seg.kind !== "focus";
          return (
            <div
              key={seg.key}
              data-testid="focus-timeline-segment"
              className={`focus-timeline-seg ${seg.status}${isBreak ? " break" : ""}`}
              style={{ flexGrow: seg.mins, flexBasis: 0 }}
              title={seg.title}
            >
              <div
                className="focus-timeline-seg-fill"
                style={{ width: `${seg.fillPct}%` }}
              />
            </div>
          );
        })}
      </div>

      <div className="focus-timeline-legend">
        <span>
          {activeCycle.focusMins}m focus · {activeCycle.shortBreakMins}m short ·{" "}
          {activeCycle.longBreakMins}m long
        </span>
        <span>{segments.length} segments</span>
      </div>
    </div>
  );
}

export function CycleDotsStepper({
  current,
  activeCycle,
}: {
  current: FocusTimerStatus;
  activeCycle: FocusCyclePreset;
}) {
  const total = Math.max(
    1,
    activeCycle.sessionsBeforeLongBreak || current.cycleTotalSessions || 4
  );
  const activeIdx = Math.min(total, Math.max(1, current.cycleSession || 1));
  const isBreak =
    current.phase === "short_break" || current.phase === "long_break";

  return (
    <div className="focus-dots-row" aria-label="Cycle session progress">
      <div className="focus-dots-track">
        {Array.from({ length: total }, (_, idx) => {
          const sessionNum = idx + 1;
          const isDone =
            current.phase !== "idle" &&
            (sessionNum < activeIdx ||
              (isBreak && sessionNum === activeIdx) ||
              current.phase === "long_break");
          const isCurrent =
            current.phase === "focus" && sessionNum === activeIdx;
          return (
            <span
              key={sessionNum}
              className={`focus-dot${isDone ? " done" : ""}${
                isCurrent ? " current" : ""
              }`}
              title={`Session ${sessionNum} of ${total}`}
            />
          );
        })}
      </div>
      <span className="focus-dots-meta">
        Session {activeIdx} / {total}
      </span>
      <NextPhasePreview current={current} />
    </div>
  );
}

interface DailyGoalMiniProps {
  todaySessions: number;
  goalSessions: number;
  todayMins: number;
  goalMinutes: number;
  sessionGoalPct: number;
  variant?: "card" | "strip";
  onOpenStats: () => void;
}

export function DailyGoalMini({
  todaySessions,
  goalSessions,
  todayMins,
  goalMinutes,
  sessionGoalPct,
  variant = "card",
  onOpenStats,
}: DailyGoalMiniProps) {
  return (
    <button
      type="button"
      className={`focus-goal-mini${variant === "strip" ? " strip" : ""}`}
      data-testid="focus-goal-mini"
      onClick={onOpenStats}
    >
      <div className="focus-goal-mini-header">
        <span>Daily Goal</span>
        <span className="focus-goal-mini-link">
          Stats <ChevronRight size={12} aria-hidden="true" />
        </span>
      </div>
      <span className="focus-goal-mini-text">
        Today: {todaySessions}/{goalSessions} sessions · {todayMins}/
        {goalMinutes}m
      </span>
      <div className="focus-progress-track">
        <div
          className="focus-progress-fill"
          style={{ width: `${sessionGoalPct}%` }}
        />
      </div>
    </button>
  );
}
