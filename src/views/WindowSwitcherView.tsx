import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Layers, RefreshCw } from "lucide-react";
import { api } from "../api/tauri";
import { EmptyState } from "../components/EmptyState";
import { SuperCommandMiniLogo } from "../components/SuperCommandLogo";
import type { OpenWindowItem } from "../types";

interface WindowSwitcherViewProps {
  onSwitched?: () => void;
  onBack: () => void;
}

export function WindowSwitcherView({
  onSwitched,
  onBack,
}: WindowSwitcherViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const statusTimerRef = useRef<number | null>(null);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<OpenWindowItem[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);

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
        .listOpenWindows(query)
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

  const handleFocusWindow = useCallback(
    async (target: OpenWindowItem) => {
      try {
        await api.focusOpenWindow(target.hwnd);
        onSwitched?.();
      } catch (err) {
        flash(String(err));
      }
    },
    [flash, onSwitched]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.ctrlKey && e.key.toLowerCase() === "r") {
      e.preventDefault();
      setRefreshNonce((n) => n + 1);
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
      if (items.length) {
        setSelectedIdx((p) => (p - 1 + items.length) % items.length);
      }
    } else if (e.key === "Enter" && active) {
      e.preventDefault();
      void handleFocusWindow(active);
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
          placeholder="Switch to open window..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          aria-label="Filter open windows"
        />
        {statusMsg && <span className="pill">{statusMsg}</span>}
        <button
          type="button"
          className="icon-btn"
          onClick={() => setRefreshNonce((n) => n + 1)}
          aria-label="Refresh open windows"
        >
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      <div
        ref={listRef}
        className="main-scroll"
        role="listbox"
        aria-label="Open windows"
      >
        {items.length === 0 ? (
          <EmptyState
            icon={<Layers size={28} />}
            title={
              query.trim()
                ? `No open windows matching "${query}".`
                : "No open windows found."
            }
          />
        ) : (
          <>
            <div className="section-label">
              <span>Open Windows</span>
              <span className="section-count">{items.length}</span>
            </div>
            {items.map((item, idx) => {
              const isSelected = idx === selectedIdx;
              return (
                <div
                  key={item.hwnd}
                  role="option"
                  aria-selected={isSelected}
                  className={`result-row ${isSelected ? "selected" : ""}`}
                  onMouseMove={() => {
                    if (selectedIdx !== idx) setSelectedIdx(idx);
                  }}
                  onClick={() => {
                    void handleFocusWindow(item);
                  }}
                >
                  <div className="item-icon">
                    <Layers size={15} />
                  </div>
                  <div className="item-main">
                    <span className="item-name">{item.title}</span>
                    <span className="item-subtitle">{item.name}</span>
                  </div>
                  <div className="item-badges">
                    {item.isMinimized && <span className="pill">Minimized</span>}
                    <span className="item-kind-label">Window</span>
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>

      <div className="footer-bar">
        <span className="footer-brand">
          <SuperCommandMiniLogo />
          <span>{items.length} open windows</span>
        </span>
        <div className="footer-hints">
          <span className="hint-item">
            <kbd>Enter</kbd> Switch
          </span>
          <span className="hint-item">
            <kbd>Ctrl</kbd>+<kbd>R</kbd> Refresh
          </span>
          <span className="hint-item">
            <kbd>Esc</kbd> {query ? "Clear" : "Back"}
          </span>
        </div>
      </div>
    </>
  );
}
