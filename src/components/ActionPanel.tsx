import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";

export interface PaletteAction {
  id: string;
  label: string;
  shortcut?: string;
  danger?: boolean;
  section?: string;
  onTrigger: () => void;
}

interface ActionPanelProps {
  actions: PaletteAction[];
  title?: string;
  searchPlaceholder?: string;
  onClose: () => void;
}

export function ActionPanel({
  actions,
  title,
  searchPlaceholder = "Search...",
  onClose,
}: ActionPanelProps) {
  const [idx, setIdx] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const overlayRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement) {
      previousFocusRef.current = active;
    }
    searchInputRef.current?.focus();

    return () => {
      const prev = previousFocusRef.current;
      if (!prev || !prev.isConnected) return;
      const current = document.activeElement;
      if (
        !current ||
        current === document.body ||
        current === document.documentElement ||
        overlayRef.current?.contains(current)
      ) {
        prev.focus();
      }
    };
  }, []);

  const filteredActions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (act) =>
        act.label.toLowerCase().includes(q) ||
        (act.section && act.section.toLowerCase().includes(q)) ||
        (act.shortcut && act.shortcut.toLowerCase().includes(q))
    );
  }, [actions, searchQuery]);

  useEffect(() => {
    setIdx(0);
  }, [searchQuery, actions]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(
      ".action-item.selected"
    );
    activeEl?.scrollIntoView?.({ block: "nearest" });
  }, [idx, filteredActions.length]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape" || (e.ctrlKey && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        setIdx((prev) =>
          filteredActions.length ? (prev + 1) % filteredActions.length : 0
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        setIdx((prev) =>
          filteredActions.length
            ? (prev - 1 + filteredActions.length) % filteredActions.length
            : 0
        );
      } else if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        const act = filteredActions[idx];
        if (act) {
          act.onTrigger();
          onClose();
        }
      }
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [filteredActions, idx, onClose]);

  if (!actions.length) {
    return null;
  }

  return (
    <div ref={overlayRef} className="action-overlay" role="menu" aria-label="Item Actions">
      <div className="action-panel-header">{title ?? "Actions"}</div>
      <div ref={listRef} className="action-list">
        {filteredActions.length === 0 ? (
          <div className="action-empty">No matching actions</div>
        ) : (
          filteredActions.map((act, i) => {
            const prev = i > 0 ? filteredActions[i - 1] : null;
            const showSectionHeader = Boolean(
              act.section && act.section !== prev?.section
            );
            const showDangerDivider = Boolean(
              !act.section && prev && act.danger && !prev.danger
            );
            const showDivider = (showSectionHeader && i > 0) || showDangerDivider;
            return (
              <div key={act.id} className="action-entry">
                {showDivider && (
                  <div className="action-divider" role="separator" />
                )}
                {showSectionHeader && (
                  <div className="action-section-label">{act.section}</div>
                )}
                <button
                  type="button"
                  role="menuitem"
                  className={`action-item${i === idx ? " selected" : ""}${act.danger ? " danger" : ""}`}
                  onMouseEnter={() => setIdx(i)}
                  onClick={() => {
                    act.onTrigger();
                    onClose();
                  }}
                >
                  <span className="action-item-label">{act.label}</span>
                  {act.shortcut && <kbd>{act.shortcut}</kbd>}
                </button>
              </div>
            );
          })
        )}
      </div>
      <div className="action-search-bar">
        <Search size={12} className="action-search-icon" aria-hidden="true" />
        <input
          ref={searchInputRef}
          type="text"
          className="action-search-input"
          aria-label="Search actions"
          placeholder={searchPlaceholder}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </div>
    </div>
  );
}
