import { useEffect, useState } from "react";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import type { FocusCyclePreset } from "../../types";

export const BUILTIN_FOCUS_CYCLES: FocusCyclePreset[] = [
  {
    id: "deep-work",
    name: "Deep Work",
    focusMins: 50,
    shortBreakMins: 10,
    longBreakMins: 30,
    sessionsBeforeLongBreak: 4,
    isBuiltin: true,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "pomodoro",
    name: "Pomodoro",
    focusMins: 25,
    shortBreakMins: 5,
    longBreakMins: 15,
    sessionsBeforeLongBreak: 4,
    isBuiltin: true,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "sprint",
    name: "Sprint",
    focusMins: 15,
    shortBreakMins: 3,
    longBreakMins: 10,
    sessionsBeforeLongBreak: 4,
    isBuiltin: true,
    createdAt: 0,
    updatedAt: 0,
  },
];

export interface FocusCycleSavePayload {
  id: string | null;
  name: string;
  focusMins: number;
  shortBreakMins: number;
  longBreakMins: number;
  sessionsBeforeLongBreak: number;
}

interface CycleFormDraft {
  name: string;
  focusMins: string;
  shortBreakMins: string;
  longBreakMins: string;
  sessionsBeforeLongBreak: string;
}

export function formatCycleCadence(cycle: FocusCyclePreset): string {
  return `${cycle.focusMins}/${cycle.shortBreakMins}/${cycle.longBreakMins}m · ${cycle.sessionsBeforeLongBreak}×`;
}

function parseStrictInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const val = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(val) ? val : null;
}

export function validateCycleDraft(
  draft: CycleFormDraft
):
  | {
      ok: true;
      data: Omit<FocusCycleSavePayload, "id">;
    }
  | {
      ok: false;
      error: string;
    } {
  const name = draft.name.trim();
  if (name.length === 0) {
    return { ok: false, error: "Cycle name is required." };
  }
  if (name.length > 40) {
    return { ok: false, error: "Cycle name must be 40 characters or fewer." };
  }
  const focusMins = parseStrictInt(draft.focusMins);
  if (focusMins === null || focusMins < 1 || focusMins > 180) {
    return { ok: false, error: "Focus duration must be 1 to 180 minutes." };
  }
  const shortBreakMins = parseStrictInt(draft.shortBreakMins);
  if (shortBreakMins === null || shortBreakMins < 1 || shortBreakMins > 60) {
    return { ok: false, error: "Short break must be 1 to 60 minutes." };
  }
  const longBreakMins = parseStrictInt(draft.longBreakMins);
  if (longBreakMins === null || longBreakMins < 1 || longBreakMins > 120) {
    return { ok: false, error: "Long break must be 1 to 120 minutes." };
  }
  const sessionsBeforeLongBreak = parseStrictInt(draft.sessionsBeforeLongBreak);
  if (
    sessionsBeforeLongBreak === null ||
    sessionsBeforeLongBreak < 1 ||
    sessionsBeforeLongBreak > 12
  ) {
    return {
      ok: false,
      error: "Sessions before long break must be 1 to 12.",
    };
  }
  return {
    ok: true,
    data: {
      name,
      focusMins,
      shortBreakMins,
      longBreakMins,
      sessionsBeforeLongBreak,
    },
  };
}

interface FocusCycleFormProps {
  initialCycle: FocusCyclePreset | null;
  saving?: boolean;
  serverError?: string | null;
  onSubmit: (payload: FocusCycleSavePayload) => Promise<void> | void;
  onCancel: () => void;
}

export function FocusCycleForm({
  initialCycle,
  saving = false,
  serverError = null,
  onSubmit,
  onCancel,
}: FocusCycleFormProps) {
  const [name, setName] = useState(initialCycle?.name ?? "");
  const [focusMins, setFocusMins] = useState(
    String(initialCycle?.focusMins ?? 45)
  );
  const [shortBreakMins, setShortBreakMins] = useState(
    String(initialCycle?.shortBreakMins ?? 10)
  );
  const [longBreakMins, setLongBreakMins] = useState(
    String(initialCycle?.longBreakMins ?? 25)
  );
  const [sessionsBeforeLongBreak, setSessionsBeforeLongBreak] = useState(
    String(initialCycle?.sessionsBeforeLongBreak ?? 4)
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    setName(initialCycle?.name ?? "");
    setFocusMins(String(initialCycle?.focusMins ?? 45));
    setShortBreakMins(String(initialCycle?.shortBreakMins ?? 10));
    setLongBreakMins(String(initialCycle?.longBreakMins ?? 25));
    setSessionsBeforeLongBreak(
      String(initialCycle?.sessionsBeforeLongBreak ?? 4)
    );
    setValidationError(null);
  }, [initialCycle]);

  const errorMessage = validationError ?? serverError;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const res = validateCycleDraft({
      name,
      focusMins,
      shortBreakMins,
      longBreakMins,
      sessionsBeforeLongBreak,
    });
    if (!res.ok) {
      setValidationError(res.error);
      return;
    }
    setValidationError(null);
    void onSubmit({
      id: initialCycle?.id ?? null,
      ...res.data,
    });
  };

  return (
    <form className="focus-cycle-form-card" onSubmit={handleSubmit} noValidate>
      <div className="focus-card-header">
        <span>{initialCycle ? "Edit Custom Cycle" : "Create Custom Cycle"}</span>
        <button
          type="button"
          className="icon-btn focus-icon-square"
          aria-label="Cancel cycle form"
          onClick={onCancel}
        >
          <X size={13} aria-hidden="true" />
        </button>
      </div>

      <label className="focus-field-group">
        <span className="focus-field-label">Cycle Name</span>
        <input
          type="text"
          className="setting-input focus-task-input"
          aria-label="Cycle name"
          maxLength={40}
          placeholder="e.g. Study Block"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (validationError) setValidationError(null);
          }}
        />
      </label>

      <div className="focus-cycle-form-grid">
        <label className="focus-field-group">
          <span className="focus-field-label">Focus (min)</span>
          <input
            type="number"
            min={1}
            max={180}
            className="setting-input focus-cycle-num-input"
            aria-label="Focus minutes"
            value={focusMins}
            onChange={(e) => {
              setFocusMins(e.target.value);
              if (validationError) setValidationError(null);
            }}
          />
        </label>
        <label className="focus-field-group">
          <span className="focus-field-label">Short Break (min)</span>
          <input
            type="number"
            min={1}
            max={60}
            className="setting-input focus-cycle-num-input"
            aria-label="Short break minutes"
            value={shortBreakMins}
            onChange={(e) => {
              setShortBreakMins(e.target.value);
              if (validationError) setValidationError(null);
            }}
          />
        </label>
        <label className="focus-field-group">
          <span className="focus-field-label">Long Break (min)</span>
          <input
            type="number"
            min={1}
            max={120}
            className="setting-input focus-cycle-num-input"
            aria-label="Long break minutes"
            value={longBreakMins}
            onChange={(e) => {
              setLongBreakMins(e.target.value);
              if (validationError) setValidationError(null);
            }}
          />
        </label>
        <label className="focus-field-group">
          <span className="focus-field-label">Sessions</span>
          <input
            type="number"
            min={1}
            max={12}
            className="setting-input focus-cycle-num-input"
            aria-label="Sessions before long break"
            value={sessionsBeforeLongBreak}
            onChange={(e) => {
              setSessionsBeforeLongBreak(e.target.value);
              if (validationError) setValidationError(null);
            }}
          />
        </label>
      </div>

      {errorMessage && (
        <div className="setting-error" role="alert">
          {errorMessage}
        </div>
      )}

      <div className="focus-cycle-form-actions">
        <button type="button" className="icon-btn" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="submit"
          className="icon-btn primary"
          disabled={saving}
        >
          {saving ? "Saving..." : "Save Cycle"}
        </button>
      </div>
    </form>
  );
}

interface FocusCycleListProps {
  cycles: FocusCyclePreset[];
  activeCycleId: string;
  variant: "sidebar" | "cards";
  onSelectCycle: (cycleId: string) => void;
  onCreateClick: () => void;
  onEditClick: (cycle: FocusCyclePreset) => void;
  onDeleteClick: (cycle: FocusCyclePreset) => void;
}

export function FocusCycleList({
  cycles,
  activeCycleId,
  variant,
  onSelectCycle,
  onCreateClick,
  onEditClick,
  onDeleteClick,
}: FocusCycleListProps) {
  if (variant === "sidebar") {
    return (
      <div className="focus-sidebar-section">
        <div className="focus-sidebar-header">
          <span className="focus-sidebar-title">Cycles</span>
          <button
            type="button"
            className="icon-btn focus-icon-square"
            aria-label="Create custom cycle"
            title="New custom cycle"
            onClick={onCreateClick}
          >
            <Plus size={13} aria-hidden="true" />
          </button>
        </div>
        <div className="focus-cycle-list" role="list" aria-label="Focus cycles">
          {cycles.map((cycle) => {
            const isActive = cycle.id === activeCycleId;
            return (
              <div
                key={cycle.id}
                role="listitem"
                className={`focus-cycle-item${isActive ? " active" : ""}`}
              >
                <button
                  type="button"
                  className="focus-cycle-select-btn"
                  aria-pressed={isActive}
                  onClick={() => onSelectCycle(cycle.id)}
                >
                  <span className="focus-cycle-name-row">
                    <span className="focus-cycle-name">{cycle.name}</span>
                  </span>
                  <span className="focus-cycle-cadence">
                    {formatCycleCadence(cycle)}
                  </span>
                </button>
                {!cycle.isBuiltin && (
                  <div className="focus-cycle-item-actions">
                    <button
                      type="button"
                      className="focus-cycle-action-btn"
                      aria-label={`Edit cycle ${cycle.name}`}
                      title="Edit cycle"
                      onClick={() => onEditClick(cycle)}
                    >
                      <Pencil size={11} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="focus-cycle-action-btn danger"
                      aria-label={`Delete cycle ${cycle.name}`}
                      title="Delete cycle"
                      onClick={() => onDeleteClick(cycle)}
                    >
                      <Trash2 size={11} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="focus-cycles-grid-wrap">
      <div className="focus-card-header">
        <span>Cycles</span>
        <button
          type="button"
          className="icon-btn primary"
          aria-label="Create custom cycle"
          onClick={onCreateClick}
        >
          <Plus size={13} aria-hidden="true" />
          <span>New Cycle</span>
        </button>
      </div>

      <div className="focus-cycles-card-list" role="list" aria-label="Focus cycles">
        {cycles.map((cycle) => {
          const isActive = cycle.id === activeCycleId;
          return (
            <div
              key={cycle.id}
              role="listitem"
              className={`focus-cycle-card${isActive ? " active" : ""}`}
            >
              <div className="focus-cycle-card-info">
                <div className="focus-cycle-card-title-row">
                  <strong className="focus-cycle-card-name">{cycle.name}</strong>
                  <span className="pill">
                    {cycle.isBuiltin ? "Built-in" : "Custom"}
                  </span>
                </div>
                <span className="focus-cycle-card-meta">
                  {cycle.focusMins}m focus · {cycle.shortBreakMins}m short break ·{" "}
                  {cycle.longBreakMins}m long break ·{" "}
                  {cycle.sessionsBeforeLongBreak} sessions
                </span>
              </div>
              <div className="focus-cycle-card-actions">
                <button
                  type="button"
                  className={`icon-btn${isActive ? " active" : ""}`}
                  aria-pressed={isActive}
                  aria-label={`Use cycle ${cycle.name}`}
                  onClick={() => onSelectCycle(cycle.id)}
                >
                  {isActive ? (
                    <>
                      <Check size={12} aria-hidden="true" />
                      <span>Active</span>
                    </>
                  ) : (
                    <span>Use</span>
                  )}
                </button>
                {!cycle.isBuiltin && (
                  <>
                    <button
                      type="button"
                      className="icon-btn focus-icon-square"
                      aria-label={`Edit cycle ${cycle.name}`}
                      title="Edit cycle"
                      onClick={() => onEditClick(cycle)}
                    >
                      <Pencil size={12} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn danger focus-icon-square"
                      aria-label={`Delete cycle ${cycle.name}`}
                      title="Delete cycle"
                      onClick={() => onDeleteClick(cycle)}
                    >
                      <Trash2 size={12} aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
