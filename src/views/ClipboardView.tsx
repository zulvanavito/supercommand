import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  AtSign,
  Clipboard,
  File as FileIcon,
  Image as ImageIcon,
  Link2,
  Pin,
} from "lucide-react";
import { ActionPanel, type PaletteAction } from "../components/ActionPanel";
import { CustomSelect } from "../components/CustomSelect";
import { EmptyState } from "../components/EmptyState";
import { SuperCommandMiniLogo } from "../components/SuperCommandLogo";
import type { ClipboardEntry } from "../types";

interface ClipboardViewProps {
  items: ClipboardEntry[];
  query: string;
  onQueryChange: (q: string) => void;
  onPasteItem: (id: string, pasteToPrevious: boolean) => void;
  onTogglePin: (entry: ClipboardEntry) => void;
  onDeleteItem: (id: string) => void;
  onClearUnpinned: () => void;
  onBack: () => void;
}

const FILTER_OPTIONS = [
  { label: "All Types", value: "all" },
  { label: "Text Only", value: "text" },
  { label: "Images Only", value: "image" },
  { label: "Files Only", value: "file" },
  { label: "Links Only", value: "link" },
  { label: "Emails Only", value: "email" },
  { label: "Colors Only", value: "color" },
];

type GroupLabel = "Pinned" | "Today" | "Yesterday" | "Older";
const GROUP_ORDER: GroupLabel[] = ["Pinned", "Today", "Yesterday", "Older"];

function classifyGroup(
  entry: ClipboardEntry,
  todayStartSecs: number,
  yesterdayStartSecs: number
): GroupLabel {
  if (entry.isPinned) return "Pinned";
  if (entry.lastCopiedAt >= todayStartSecs) return "Today";
  if (entry.lastCopiedAt >= yesterdayStartSecs) return "Yesterday";
  return "Older";
}

export function ClipboardView({
  items,
  query,
  onQueryChange,
  onPasteItem,
  onTogglePin,
  onDeleteItem,
  onClearUnpinned,
  onBack,
}: ClipboardViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [actionsOpen, setActionsOpen] = useState(false);

  const { groupedSections, orderedItems } = useMemo(() => {
    const filtered =
      typeFilter === "all"
        ? items
        : items.filter((item) => item.contentType === typeFilter);

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayStartSecs = Math.floor(startOfToday.getTime() / 1000);
    const yesterdayStartSecs = todayStartSecs - 86400;

    const buckets: Record<GroupLabel, ClipboardEntry[]> = {
      Pinned: [],
      Today: [],
      Yesterday: [],
      Older: [],
    };
    for (const item of filtered) {
      buckets[classifyGroup(item, todayStartSecs, yesterdayStartSecs)].push(item);
    }

    const sections: Array<{
      label: GroupLabel;
      rows: Array<{ item: ClipboardEntry; flatIdx: number }>;
    }> = [];
    const flat: ClipboardEntry[] = [];
    for (const label of GROUP_ORDER) {
      const list = buckets[label];
      if (!list.length) continue;
      const rows = list.map((item) => {
        const flatIdx = flat.length;
        flat.push(item);
        return { item, flatIdx };
      });
      sections.push({ label, rows });
    }
    return { groupedSections: sections, orderedItems: flat };
  }, [items, typeFilter]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setSelectedIdx((prev) =>
      orderedItems.length === 0 ? 0 : Math.min(prev, orderedItems.length - 1)
    );
  }, [orderedItems.length, typeFilter]);

  useEffect(() => {
    const container = listRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>('[aria-selected="true"]');
    activeEl?.scrollIntoView?.({ block: "nearest" });
    if (selectedIdx === 0) {
      container.scrollTop = 0;
    }
  }, [selectedIdx]);

  const active = orderedItems[selectedIdx] ?? null;

  const actions = useMemo<PaletteAction[]>(() => {
    const list: PaletteAction[] = [];
    if (active) {
      list.push(
        {
          id: "paste",
          label: "Paste to App",
          shortcut: "Enter",
          onTrigger: () => onPasteItem(active.id, true),
        },
        {
          id: "copy",
          label: "Copy to Clipboard",
          onTrigger: () => onPasteItem(active.id, false),
        },
        {
          id: "pin",
          label: active.isPinned ? "Unpin Item" : "Pin Item",
          shortcut: "Ctrl+P",
          onTrigger: () => onTogglePin(active),
        },
        {
          id: "delete",
          label: "Delete Item",
          shortcut: "Ctrl+Backspace",
          onTrigger: () => onDeleteItem(active.id),
        }
      );
    }
    list.push({
      id: "clear-unpinned",
      label: "Clear Unpinned Items",
      onTrigger: () => onClearUnpinned(),
    });
    return list;
  }, [active, onClearUnpinned, onDeleteItem, onPasteItem, onTogglePin]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (actionsOpen) return;

    if (e.ctrlKey && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (actions.length > 0) {
        setActionsOpen(true);
      }
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      if (query) {
        onQueryChange("");
      } else {
        onBack();
      }
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (orderedItems.length) {
        setSelectedIdx((p) => (p + 1) % orderedItems.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (orderedItems.length) {
        setSelectedIdx((p) => (p - 1 + orderedItems.length) % orderedItems.length);
      }
    } else if (e.key === "Enter" && active) {
      e.preventDefault();
      onPasteItem(active.id, !e.ctrlKey);
    } else if (e.ctrlKey && e.key.toLowerCase() === "p" && active) {
      e.preventDefault();
      onTogglePin(active);
    } else if (e.ctrlKey && e.key === "Backspace" && active) {
      e.preventDefault();
      onDeleteItem(active.id);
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
          placeholder="Search clipboard history..."
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={handleKeyDown}
          aria-label="Search clipboard history"
        />
        <CustomSelect
          ariaLabel="Filter clipboard type"
          variant="compact"
          value={typeFilter}
          options={FILTER_OPTIONS}
          onChange={(val) => {
            setTypeFilter(val);
            setSelectedIdx(0);
          }}
        />
      </div>

      <div className="split-pane">
        <div ref={listRef} className="clip-list" role="listbox" aria-label="Clipboard entries">
          {orderedItems.length === 0 ? (
            <EmptyState
              icon={<Clipboard size={28} />}
              title="No clipboard items matching this filter."
            />
          ) : (
            groupedSections.map((section) => (
              <div key={section.label}>
                <div className="clip-group-header">{section.label}</div>
                {section.rows.map(({ item, flatIdx }) => (
                  <div
                    key={item.id}
                    role="option"
                    aria-selected={flatIdx === selectedIdx}
                    className={`clip-row ${flatIdx === selectedIdx ? "selected" : ""}`}
                    onMouseMove={() => {
                      if (selectedIdx !== flatIdx) setSelectedIdx(flatIdx);
                    }}
                    onClick={() => onPasteItem(item.id, true)}
                  >
                    {item.contentType === "image" && (
                      <img
                        className="clip-thumb"
                        src={item.textContent}
                        alt={item.previewText}
                        draggable={false}
                      />
                    )}
                    <div className="clip-preview-line">
                      {item.contentType === "link" && (
                        <Link2 size={12} style={{ marginRight: 5, verticalAlign: "-1px" }} />
                      )}
                      {item.contentType === "email" && (
                        <AtSign size={12} style={{ marginRight: 5, verticalAlign: "-1px" }} />
                      )}
                      {item.contentType === "color" && (
                        <span
                          className="clip-color-dot"
                          style={{ backgroundColor: item.textContent.trim() }}
                        />
                      )}
                      {item.contentType === "image" && (
                        <ImageIcon size={12} style={{ marginRight: 5, verticalAlign: "-1px" }} />
                      )}
                      {item.contentType === "file" && (
                        <FileIcon size={12} style={{ marginRight: 5, verticalAlign: "-1px" }} />
                      )}
                      {item.contentType === "text" && (
                        <Clipboard size={12} style={{ marginRight: 5, verticalAlign: "-1px" }} />
                      )}
                      {item.previewText}
                    </div>
                    {item.isPinned && (
                      <Pin size={10} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                    )}
                  </div>
                ))}
              </div>
            ))
          )}
        </div>

        <div className="clip-detail">
          {active ? (
            <>
              {active.contentType === "image" ? (
                <div className="clip-image-box">
                  <img
                    className="clip-image-preview"
                    src={active.textContent}
                    alt={active.previewText}
                  />
                </div>
              ) : active.contentType === "color" ? (
                <div className="clip-color-box" data-testid="clip-color-preview">
                  <div className="clip-color-card">
                    <div
                      className="clip-color-swatch-lg"
                      style={{ backgroundColor: active.textContent.trim() }}
                    />
                    <div className="clip-color-value">{active.textContent.trim()}</div>
                  </div>
                </div>
              ) : active.contentType === "file" ? (
                <div className="clip-file-box">
                  {active.textContent
                    .split("\n")
                    .filter(Boolean)
                    .map((filePath) => (
                      <div key={filePath} className="clip-file-item">
                        <FileIcon size={13} color="var(--accent)" style={{ flexShrink: 0 }} />
                        <span>{filePath}</span>
                      </div>
                    ))}
                </div>
              ) : (
                <pre className="clip-content-box">{active.textContent}</pre>
              )}

              <div className="clip-info-section">
                <div className="clip-info-title">Information</div>
                <div className="clip-info-row">
                  <span className="clip-info-label">Source</span>
                  <span>{active.sourceAppName ?? "Unknown"}</span>
                </div>
                <div className="clip-info-row">
                  <span className="clip-info-label">Type</span>
                  <span>{active.contentType}</span>
                </div>
                <div className="clip-info-row">
                  <span className="clip-info-label">
                    {active.contentType === "image"
                      ? "Size"
                      : active.contentType === "file"
                        ? "Files"
                        : "Characters"}
                  </span>
                  <span>
                    {active.contentType === "image"
                      ? formatBytes(active.charCount)
                      : active.charCount}
                  </span>
                </div>
                <div className="clip-info-row">
                  <span className="clip-info-label">Copied</span>
                  <span>{new Date(active.lastCopiedAt * 1000).toLocaleString()}</span>
                </div>
              </div>
            </>
          ) : (
            <EmptyState
              icon={<Clipboard size={28} />}
              title="Select a clipboard item to preview"
            />
          )}
        </div>
      </div>

      {actionsOpen && (
        <ActionPanel
          actions={actions}
          onClose={() => {
            setActionsOpen(false);
            inputRef.current?.focus();
          }}
        />
      )}

      <div className="footer-bar">
        <span className="footer-brand">
          <SuperCommandMiniLogo />
          <span>Clipboard History ({orderedItems.length})</span>
        </span>
        <div className="footer-hints">
          <span className="hint-item">
            <kbd>Enter</kbd> Paste
          </span>
          <button
            type="button"
            className="footer-action-btn"
            onClick={() => setActionsOpen((o) => !o)}
            disabled={actions.length === 0}
          >
            Actions <kbd>Ctrl</kbd>+<kbd>K</kbd>
          </button>
          <span className="hint-item">
            <kbd>Esc</kbd> Back
          </span>
        </div>
      </div>
    </>
  );
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
