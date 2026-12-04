import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  CheckSquare,
  Circle,
  CircleDashed,
  CircleDot,
  Clock,
  Flag,
  Minus,
  Plus,
} from "lucide-react";
import { api } from "../api/tauri";
import { ActionPanel, type PaletteAction } from "../components/ActionPanel";
import { CustomSelect } from "../components/CustomSelect";
import { EmptyState } from "../components/EmptyState";
import { SuperCommandMiniLogo } from "../components/SuperCommandLogo";
import type { TaskItem, TaskPriority, TaskStatus } from "../types";

interface TasksViewProps {
  onBack: () => void;
}

const STATUS_GROUPS: Array<{ status: TaskStatus; label: string }> = [
  { status: "in_progress", label: "In Progress" },
  { status: "todo", label: "Todo" },
  { status: "done", label: "Done" },
];

const STATUS_LABEL: Record<TaskStatus, string> = {
  in_progress: "In Progress",
  todo: "Todo",
  done: "Done",
};

const PRIORITY_LABEL: Record<TaskPriority, string> = {
  urgent: "Urgent",
  high: "High",
  medium: "Medium",
  low: "Low",
  none: "None",
};

function nextCycledStatus(current: TaskStatus): TaskStatus {
  if (current === "todo") return "in_progress";
  if (current === "in_progress") return "done";
  return "todo";
}

function renderStatusIcon(status: TaskStatus) {
  if (status === "in_progress") return <CircleDot size={15} />;
  if (status === "done") return <CheckCircle2 size={15} />;
  return <Circle size={15} />;
}

function renderStatusPillIcon(status: TaskStatus) {
  if (status === "in_progress") return <CircleDashed size={13} />;
  if (status === "done") return <CheckCircle2 size={13} />;
  return <Clock size={13} />;
}

function renderPriorityIcon(priority: TaskPriority) {
  if (priority === "urgent") return <AlertCircle size={12} />;
  if (priority === "none") return <Minus size={12} />;
  return <Flag size={12} />;
}

export function TasksView({ onBack }: TasksViewProps) {
  const filterInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const statusTimerRef = useRef<number | null>(null);

  const [query, setQuery] = useState("");
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [composerMode, setComposerMode] = useState<"create" | "edit" | null>(
    null
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState("");
  const [statusDraft, setStatusDraft] = useState<TaskStatus>("todo");
  const [priorityDraft, setPriorityDraft] = useState<TaskPriority>("none");
  const [dueDateDraft, setDueDateDraft] = useState("");

  useEffect(() => {
    return () => {
      if (statusTimerRef.current !== null) {
        window.clearTimeout(statusTimerRef.current);
        statusTimerRef.current = null;
      }
    };
  }, []);

  const flash = useCallback((msg: string) => {
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
    }
    setStatusMsg(msg);
    statusTimerRef.current = window.setTimeout(() => {
      statusTimerRef.current = null;
      setStatusMsg((curr) => (curr === msg ? null : curr));
    }, 2000);
  }, []);

  const loadTasks = useCallback(
    async (q: string) => {
      try {
        const rows = await api.listTasks(q);
        setTasks(rows);
      } catch (err) {
        flash(String(err));
      }
    },
    [flash]
  );

  useEffect(() => {
    filterInputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (composerMode) {
      titleInputRef.current?.focus();
    }
  }, [composerMode]);

  useEffect(() => {
    let cancelled = false;
    const delay = query.trim() ? 90 : 0;
    const timer = window.setTimeout(() => {
      void api
        .listTasks(query)
        .then((rows) => {
          if (!cancelled) setTasks(rows);
        })
        .catch((err) => {
          if (!cancelled) flash(String(err));
        });
    }, delay);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, flash]);

  const { groups, flatTasks } = useMemo(() => {
    const builtGroups: Array<{
      status: TaskStatus;
      label: string;
      rows: Array<{ task: TaskItem; flatIdx: number }>;
    }> = [];
    const flat: TaskItem[] = [];

    for (const grp of STATUS_GROUPS) {
      const matching = tasks.filter((t) => t.status === grp.status);
      if (matching.length === 0) continue;
      const rows = matching.map((task) => {
        const flatIdx = flat.length;
        flat.push(task);
        return { task, flatIdx };
      });
      builtGroups.push({ status: grp.status, label: grp.label, rows });
    }
    return { groups: builtGroups, flatTasks: flat };
  }, [tasks]);

  useEffect(() => {
    setSelectedIdx((prev) =>
      flatTasks.length === 0 ? 0 : Math.min(prev, flatTasks.length - 1)
    );
  }, [flatTasks.length]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(
      '[aria-selected="true"]'
    );
    activeEl?.scrollIntoView?.({ block: "nearest" });
  }, [selectedIdx, flatTasks.length]);

  const activeTask = flatTasks[selectedIdx] ?? flatTasks[0] ?? null;

  const openCreateComposer = useCallback(() => {
    setComposerMode("create");
    setEditingId(null);
    setTitleDraft("");
    setStatusDraft("todo");
    setPriorityDraft("none");
    setDueDateDraft("");
  }, []);

  const openEditComposer = useCallback((task: TaskItem) => {
    setComposerMode("edit");
    setEditingId(task.id);
    setTitleDraft(task.title);
    setStatusDraft(task.status);
    setPriorityDraft(task.priority);
    setDueDateDraft(task.dueDate ?? "");
  }, []);

  const handleSaveComposer = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleanTitle = titleDraft.trim();
    if (!cleanTitle) return;
    try {
      const saved = await api.saveTask(
        editingId,
        cleanTitle,
        statusDraft,
        priorityDraft,
        dueDateDraft.trim() || null
      );
      setComposerMode(null);
      setEditingId(null);
      await loadTasks(query);
      flash(editingId ? `Updated "${saved.title}"` : `Added "${saved.title}"`);
      filterInputRef.current?.focus();
    } catch (err) {
      flash(String(err));
    }
  };

  const handleUpdateTaskField = useCallback(
    async (
      task: TaskItem,
      nextStatus: TaskStatus,
      nextPriority: TaskPriority,
      notice: string
    ) => {
      try {
        await api.saveTask(
          task.id,
          task.title,
          nextStatus,
          nextPriority,
          task.dueDate
        );
        await loadTasks(query);
        flash(notice);
      } catch (err) {
        flash(String(err));
      }
    },
    [flash, loadTasks, query]
  );

  const handleDeleteTask = useCallback(
    async (task: TaskItem) => {
      try {
        await api.deleteTask(task.id);
        setTasks((prev) => prev.filter((t) => t.id !== task.id));
        flash(`Deleted "${task.title}"`);
      } catch (err) {
        flash(String(err));
      }
    },
    [flash]
  );

  const actions = useMemo<PaletteAction[]>(() => {
    if (!activeTask) return [];
    return [
      {
        id: "status-in-progress",
        section: "Status",
        label: "Set Status: In Progress",
        onTrigger: () =>
          void handleUpdateTaskField(
            activeTask,
            "in_progress",
            activeTask.priority,
            "Moved to In Progress"
          ),
      },
      {
        id: "status-todo",
        section: "Status",
        label: "Set Status: Todo",
        onTrigger: () =>
          void handleUpdateTaskField(
            activeTask,
            "todo",
            activeTask.priority,
            "Moved to Todo"
          ),
      },
      {
        id: "status-done",
        section: "Status",
        label: "Set Status: Done",
        onTrigger: () =>
          void handleUpdateTaskField(
            activeTask,
            "done",
            activeTask.priority,
            "Marked as Done"
          ),
      },
      {
        id: "prio-urgent",
        section: "Priority",
        label: "Set Priority: Urgent",
        onTrigger: () =>
          void handleUpdateTaskField(
            activeTask,
            activeTask.status,
            "urgent",
            "Priority: Urgent"
          ),
      },
      {
        id: "prio-high",
        section: "Priority",
        label: "Set Priority: High",
        onTrigger: () =>
          void handleUpdateTaskField(
            activeTask,
            activeTask.status,
            "high",
            "Priority: High"
          ),
      },
      {
        id: "prio-medium",
        section: "Priority",
        label: "Set Priority: Medium",
        onTrigger: () =>
          void handleUpdateTaskField(
            activeTask,
            activeTask.status,
            "medium",
            "Priority: Medium"
          ),
      },
      {
        id: "prio-low",
        section: "Priority",
        label: "Set Priority: Low",
        onTrigger: () =>
          void handleUpdateTaskField(
            activeTask,
            activeTask.status,
            "low",
            "Priority: Low"
          ),
      },
      {
        id: "prio-none",
        section: "Priority",
        label: "Set Priority: None",
        onTrigger: () =>
          void handleUpdateTaskField(
            activeTask,
            activeTask.status,
            "none",
            "Priority: None"
          ),
      },
      {
        id: "edit-task",
        label: "Edit Title / Due Date",
        shortcut: "Enter",
        onTrigger: () => openEditComposer(activeTask),
      },
      {
        id: "delete-task",
        label: "Delete Task",
        shortcut: "Ctrl+D",
        danger: true,
        onTrigger: () => void handleDeleteTask(activeTask),
      },
    ];
  }, [activeTask, handleDeleteTask, handleUpdateTaskField, openEditComposer]);

  const handleFilterKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (actionsOpen) return;

    if (e.ctrlKey && e.key.toLowerCase() === "n") {
      e.preventDefault();
      openCreateComposer();
      return;
    }

    if (e.ctrlKey && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (activeTask) setActionsOpen(true);
      return;
    }

    if (e.ctrlKey && e.key.toLowerCase() === "d" && activeTask) {
      e.preventDefault();
      void handleDeleteTask(activeTask);
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      if (composerMode) {
        setComposerMode(null);
      } else if (query) {
        setQuery("");
      } else {
        onBack();
      }
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (flatTasks.length) {
        setSelectedIdx((p) => (p + 1) % flatTasks.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (flatTasks.length) {
        setSelectedIdx((p) => (p - 1 + flatTasks.length) % flatTasks.length);
      }
    } else if (e.key === " " && query.trim() === "" && activeTask) {
      e.preventDefault();
      const next = nextCycledStatus(activeTask.status);
      void handleUpdateTaskField(
        activeTask,
        next,
        activeTask.priority,
        `Status: ${STATUS_LABEL[next]}`
      );
    } else if (e.key === "Enter" && activeTask && !composerMode) {
      e.preventDefault();
      openEditComposer(activeTask);
    }
  };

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
        <input
          ref={filterInputRef}
          className="search-input"
          placeholder="Filter by title, status, or priority..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleFilterKeyDown}
          aria-label="Filter tasks"
        />
        {statusMsg && <span className="pill">{statusMsg}</span>}
        <button
          type="button"
          className="icon-btn primary"
          onClick={openCreateComposer}
          aria-label="New task"
        >
          <Plus size={13} /> New Task
        </button>
      </div>

      {composerMode && (
        <form
          className="task-composer"
          onSubmit={(e) => void handleSaveComposer(e)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              setComposerMode(null);
              filterInputRef.current?.focus();
            }
          }}
        >
          <input
            ref={titleInputRef}
            type="text"
            className="setting-input"
            placeholder="What needs to get done?"
            aria-label="Task title"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
          />
          <div className="task-composer-grid">
            <CustomSelect
              ariaLabel="Task status"
              variant="fill"
              value={statusDraft}
              options={[
                { value: "todo", label: "Todo" },
                { value: "in_progress", label: "In Progress" },
                { value: "done", label: "Done" },
              ]}
              onChange={(val) => setStatusDraft(val as TaskStatus)}
            />
            <CustomSelect
              ariaLabel="Task priority"
              variant="fill"
              value={priorityDraft}
              options={[
                { value: "none", label: "Priority: None" },
                { value: "low", label: "Priority: Low" },
                { value: "medium", label: "Priority: Medium" },
                { value: "high", label: "Priority: High" },
                { value: "urgent", label: "Priority: Urgent" },
              ]}
              onChange={(val) => setPriorityDraft(val as TaskPriority)}
            />
            <input
              type="text"
              className="setting-input"
              aria-label="Task due date"
              placeholder="YYYY-MM-DD"
              value={dueDateDraft}
              onChange={(e) => setDueDateDraft(e.target.value)}
            />
          </div>
          <div className="task-composer-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setComposerMode(null);
                filterInputRef.current?.focus();
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="icon-btn primary"
              disabled={!titleDraft.trim()}
            >
              {composerMode === "edit" ? "Update Task" : "Save Task"}
            </button>
          </div>
        </form>
      )}

      <div
        ref={listRef}
        className="main-scroll"
        role="listbox"
        aria-label="Tasks"
      >
        {groups.length === 0 ? (
          <EmptyState
            icon={<CheckSquare size={28} />}
            title={
              query.trim()
                ? `No tasks matching "${query}".`
                : "No tasks yet."
            }
            hint={
              !query.trim() ? (
                <>
                  Press <kbd>Ctrl</kbd>+<kbd>N</kbd> or click New Task
                </>
              ) : undefined
            }
          />
        ) : (
          groups.map((group) => (
            <div key={group.status}>
              <div className="section-label">
                <span>{group.label}</span>
                <span className="section-count">{group.rows.length}</span>
              </div>
              {group.rows.map(({ task, flatIdx }) => {
                const isSelected = flatIdx === selectedIdx;
                return (
                  <div
                    key={task.id}
                    role="option"
                    aria-selected={isSelected}
                    className={`result-row${isSelected ? " selected" : ""}`}
                    onMouseMove={() => {
                      if (selectedIdx !== flatIdx) setSelectedIdx(flatIdx);
                    }}
                    onClick={() => setSelectedIdx(flatIdx)}
                    onDoubleClick={() => openEditComposer(task)}
                  >
                    <button
                      type="button"
                      className={`task-status-btn ${task.status}`}
                      aria-label={`Cycle status for ${task.title}`}
                      title={`Cycle status (${STATUS_LABEL[task.status]})`}
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = nextCycledStatus(task.status);
                        void handleUpdateTaskField(
                          task,
                          next,
                          task.priority,
                          `Status: ${STATUS_LABEL[next]}`
                        );
                      }}
                    >
                      {renderStatusIcon(task.status)}
                    </button>
                    <div className="item-main">
                      <span
                        className={`task-title${task.status === "done" ? " done" : ""}`}
                      >
                        {task.title}
                      </span>
                      <span className="task-tag">
                        #TK-{String(flatIdx + 1).padStart(2, "0")}
                      </span>
                    </div>
                    <div className="item-badges">
                      {task.dueDate && (
                        <span className="task-due-pill">{task.dueDate}</span>
                      )}
                      <button
                        type="button"
                        className={`task-status-pill ${task.status}`}
                        aria-label={`Status ${STATUS_LABEL[task.status]} for ${task.title}`}
                        title="Click to cycle status"
                        onClick={(e) => {
                          e.stopPropagation();
                          const next = nextCycledStatus(task.status);
                          void handleUpdateTaskField(
                            task,
                            next,
                            task.priority,
                            `Status: ${STATUS_LABEL[next]}`
                          );
                        }}
                      >
                        {renderStatusPillIcon(task.status)}
                        <span>{STATUS_LABEL[task.status]}</span>
                      </button>
                      <span className={`task-priority-badge ${task.priority}`}>
                        {renderPriorityIcon(task.priority)}
                        <span>{PRIORITY_LABEL[task.priority]}</span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>

      {actionsOpen && (
        <ActionPanel
          actions={actions}
          title={activeTask ? activeTask.title : "Task Actions"}
          searchPlaceholder="Filter task actions..."
          onClose={() => {
            setActionsOpen(false);
            filterInputRef.current?.focus();
          }}
        />
      )}

      <div className="footer-bar">
        <span className="footer-brand">
          <SuperCommandMiniLogo />
          <span>{flatTasks.length} tasks</span>
        </span>
        <div className="footer-hints">
          <span className="hint-item">
            <kbd>Ctrl</kbd>+<kbd>N</kbd> New
          </span>
          <span className="hint-item">
            <kbd>Space</kbd> Cycle Status
          </span>
          <span className="hint-item">
            <kbd>Ctrl</kbd>+<kbd>K</kbd> Actions
          </span>
          <span className="hint-item">
            <kbd>Esc</kbd> {composerMode ? "Cancel" : query ? "Clear" : "Back"}
          </span>
        </div>
      </div>
    </>
  );
}
