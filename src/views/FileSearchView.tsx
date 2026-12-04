import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, File as FileIcon, FileText, Film, Folder, Image as ImageIcon } from "lucide-react";
import { api } from "../api/tauri";
import { ActionPanel, type PaletteAction } from "../components/ActionPanel";
import { CustomSelect } from "../components/CustomSelect";
import { EmptyState } from "../components/EmptyState";
import { SuperCommandMiniLogo } from "../components/SuperCommandLogo";
import type { FilePreview, FileSearchItem } from "../types";
import { formatBytes } from "./ClipboardView";

interface FileSearchViewProps {
  onOpenFile: (path: string, reveal: boolean) => void;
  onCopyPath: (path: string) => void;
  onBack: () => void;
}

const FILE_CATEGORIES = [
  { label: "Any", value: "all" },
  { label: "Images", value: "image" },
  { label: "Videos", value: "video" },
  { label: "Documents", value: "document" },
  { label: "Folders", value: "folder" },
];

export function FileSearchView({
  onOpenFile,
  onCopyPath,
  onBack,
}: FileSearchViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [items, setItems] = useState<FileSearchItem[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [preview, setPreview] = useState<FilePreview | null>(null);
  const [actionsOpen, setActionsOpen] = useState(false);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const delay = query.trim() ? 120 : 0;
    const timer = window.setTimeout(() => {
      void api
        .searchUserFiles(query, category)
        .then((rows) => {
          if (!cancelled) {
            setItems(rows);
            setSelectedIdx(0);
          }
        })
        .catch(() => {
          if (!cancelled) setItems([]);
        });
    }, delay);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, category]);

  useEffect(() => {
    const container = listRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>('[aria-selected="true"]');
    activeEl?.scrollIntoView?.({ block: "nearest" });
    if (selectedIdx === 0) {
      container.scrollTop = 0;
    }
  }, [selectedIdx]);

  const active = items[selectedIdx] ?? null;

  useEffect(() => {
    let cancelled = false;
    setPreview(null);
    if (!active || active.isDir) {
      return;
    }
    void api
      .getFilePreview(active.path)
      .then((res) => {
        if (!cancelled) setPreview(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [active]);

  const actions = useMemo<PaletteAction[]>(() => {
    if (!active) return [];
    return [
      {
        id: "open-file",
        label: "Open File",
        shortcut: "Enter",
        onTrigger: () => onOpenFile(active.path, false),
      },
      {
        id: "reveal-file",
        label: "Open Containing Folder",
        shortcut: "Ctrl+O",
        onTrigger: () => onOpenFile(active.path, true),
      },
      {
        id: "copy-file-path",
        label: "Copy Path",
        onTrigger: () => onCopyPath(active.path),
      },
    ];
  }, [active, onCopyPath, onOpenFile]);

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
      onOpenFile(active.path, false);
    } else if (e.ctrlKey && e.key.toLowerCase() === "o" && active) {
      e.preventDefault();
      onOpenFile(active.path, true);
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
          placeholder="Search files..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          aria-label="Search files"
        />
        <CustomSelect
          ariaLabel="Filter file type"
          variant="compact"
          value={category}
          options={FILE_CATEGORIES}
          onChange={setCategory}
        />
      </div>

      <div className="split-pane">
        <div ref={listRef} className="clip-list" role="listbox" aria-label="Search files results">
          {items.length === 0 ? (
            <EmptyState
              icon={<Folder size={28} />}
              title="No matching files found."
            />
          ) : (
            <div>
              <div className="clip-group-header">
                {query.trim() ? "Results" : "Recently Used"}
              </div>
              {items.map((item, idx) => (
                <div
                  key={item.path}
                  role="option"
                  aria-selected={idx === selectedIdx}
                  className={`clip-row ${idx === selectedIdx ? "selected" : ""}`}
                  onMouseMove={() => {
                    if (selectedIdx !== idx) setSelectedIdx(idx);
                  }}
                  onClick={() => onOpenFile(item.path, false)}
                >
                  <div className="clip-preview-line">
                    {renderFileTypeIcon(item.kindLabel, 13)}
                    {item.name}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="clip-detail">
          {active ? (
            <>
              {preview?.kind === "text" ? (
                <pre
                  className="clip-content-box file-text-preview"
                  data-testid="file-text-preview"
                >
                  {preview.content}
                  {preview.truncated ? "\n\n… (preview truncated)" : ""}
                </pre>
              ) : (
                <div className="clip-image-box">
                  {preview?.kind === "image" ? (
                    <img
                      className="clip-image-preview"
                      src={preview.content}
                      alt={active.name}
                    />
                  ) : (
                    <div className="file-preview-placeholder">
                      {renderFileTypeIcon(active.kindLabel, 42)}
                      <span className="file-preview-ext">
                        {active.isDir
                          ? "Folder"
                          : active.extension
                            ? `.${active.extension}`
                            : "File"}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div className="clip-info-section">
                <div className="clip-info-title">Metadata</div>
                <div className="clip-info-row">
                  <span className="clip-info-label">Name</span>
                  <span className="file-meta-val">{active.name}</span>
                </div>
                <div className="clip-info-row">
                  <span className="clip-info-label">Where</span>
                  <span className="file-meta-val">{active.parentDir}</span>
                </div>
                <div className="clip-info-row">
                  <span className="clip-info-label">Type</span>
                  <span>{formatTypeLabel(active)}</span>
                </div>
                <div className="clip-info-row">
                  <span className="clip-info-label">Size</span>
                  <span>{active.isDir ? "—" : formatBytes(active.sizeBytes)}</span>
                </div>
              </div>
            </>
          ) : (
            <EmptyState
              icon={<FileText size={28} />}
              title="Select a file or folder to inspect"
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
          <span>Search Files</span>
        </span>
        <div className="footer-hints">
          <span className="hint-item">
            <kbd>Enter</kbd> Open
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

function renderFileTypeIcon(kindLabel: string, size: number) {
  const style = size <= 16 ? { marginRight: 6, verticalAlign: "-2px" } : undefined;
  switch (kindLabel) {
    case "folder":
      return <Folder size={size} style={style} color="var(--accent)" />;
    case "image":
      return <ImageIcon size={size} style={style} color="var(--accent)" />;
    case "video":
      return <Film size={size} style={style} color="var(--accent)" />;
    case "document":
      return <FileText size={size} style={style} color="var(--accent)" />;
    default:
      return <FileIcon size={size} style={style} color="var(--accent)" />;
  }
}

function formatTypeLabel(item: FileSearchItem): string {
  if (item.isDir) return "Folder";
  if (item.extension) return item.extension.toUpperCase();
  return item.kindLabel;
}
