import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, RefreshCw, XCircle } from "lucide-react";
import { api } from "../api/tauri";
import { ActionPanel, type PaletteAction } from "../components/ActionPanel";
import { EmptyState } from "../components/EmptyState";
import { SuperCommandMiniLogo } from "../components/SuperCommandLogo";
import type { RunningAppProcess } from "../types";

interface ProcessViewProps {
  onCopyPid: (pid: number) => void;
  onBack: () => void;
}

export function ProcessView({ onCopyPid, onBack }: ProcessViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<RunningAppProcess[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const flash = useCallback((msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => {
      setStatusMsg((curr) => (curr === msg ? null : curr));
    }, 2200);
  }, []);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const delay = query.trim() ? 90 : 0;
    const timer = window.setTimeout(() => {
      void api
        .listRunningApps(query)
        .then((rows) => {
          if (!cancelled) setItems(rows);
        })
        .catch((err) => {
          if (!cancelled) flash(String(err));
        });
    }, delay);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, refreshNonce, flash]);

  useEffect(() => {
    setSelectedIdx((prev) =>
      items.length === 0 ? 0 : Math.min(prev, items.length - 1)
    );
  }, [items.length]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(
      '[aria-selected="true"]'
    );
    activeEl?.scrollIntoView?.({ block: "nearest" });
  }, [selectedIdx, items.length]);

  const active = items[selectedIdx] ?? items[0] ?? null;

  const handleKill = useCallback(
    async (target: RunningAppProcess) => {
      try {
        await api.killRunningApp(target.pid);
        setItems((prev) => prev.filter((p) => p.pid !== target.pid));
        flash(`Killed ${target.name} (PID ${target.pid})`);
      } catch (err) {
        flash(String(err));
      }
    },
    [flash]
  );

  const actions = useMemo<PaletteAction[]>(() => {
    if (!active) return [];
    return [
      {
        id: "force-quit",
        label: "Force Quit App",
        shortcut: "Enter",
        onTrigger: () => {
          void handleKill(active);
        },
      },
      {
        id: "copy-pid",
        label: `Copy PID (${active.pid})`,
        onTrigger: () => onCopyPid(active.pid),
      },
    ];
  }, [active, handleKill, onCopyPid]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (actionsOpen) return;

    if (e.ctrlKey && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (actions.length > 0) setActionsOpen(true);
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      if (query) {
        setQuery("");
      } else {
        onBack();
      }
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (items.length) setSelectedIdx((p) => (p + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (items.length) setSelectedIdx((p) => (p - 1 + items.length) % items.length);
    } else if (e.key === "Enter" && active) {
      e.preventDefault();
      void handleKill(active);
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
          ref={inputRef}
          className="search-input"
          placeholder="Filter running apps..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          aria-label="Filter running apps"
        />
        {statusMsg && <span className="pill">{statusMsg}</span>}
        <button
          type="button"
          className="icon-btn"
          onClick={() => setRefreshNonce((n) => n + 1)}
          aria-label="Refresh running apps"
        >
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      <div
        ref={listRef}
        className="main-scroll"
        role="listbox"
        aria-label="Running apps"
      >
        {items.length === 0 ? (
          <EmptyState
            icon={<XCircle size={28} />}
            title={
              query.trim()
                ? `No running windowed apps matching "${query}".`
                : "No running windowed apps found."
            }
          />
        ) : (
          <>
            <div className="section-label">
              <span>Running Apps</span>
              <span className="section-count">{items.length}</span>
            </div>
            {items.map((item, idx) => {
              const isSelected = idx === selectedIdx;
              return (
                <div
                  key={item.pid}
                  role="option"
                  aria-selected={isSelected}
                  className={`result-row ${isSelected ? "selected" : ""}`}
                  onMouseMove={() => {
                    if (selectedIdx !== idx) setSelectedIdx(idx);
                  }}
                  onClick={() => {
                    void handleKill(item);
                  }}
                >
                  <div className="item-icon">
                    <XCircle size={15} />
                  </div>
                  <div className="item-main">
                    <span className="item-name">{item.name}</span>
                    <span className="item-subtitle">{item.title}</span>
                  </div>
                  <div className="item-badges">
                    <span className="item-kind-label">PID {item.pid}</span>
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>

      {actionsOpen && (
        <ActionPanel actions={actions} onClose={() => setActionsOpen(false)} />
      )}

      <div className="footer-bar">
        <span className="footer-brand">
          <SuperCommandMiniLogo />
          <span>{items.length} open apps</span>
        </span>
        <div className="footer-hints">
          <span className="hint-item">
            <kbd>Enter</kbd> Force Quit
          </span>
          <span className="hint-item">
            <kbd>Ctrl</kbd>+<kbd>K</kbd> Actions
          </span>
          <span className="hint-item">
            <kbd>Esc</kbd> {query ? "Clear" : "Back"}
          </span>
        </div>
      </div>
    </>
  );
}
