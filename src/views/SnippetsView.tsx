import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Copy, CornerDownLeft, FileCode2, Plus, Save, Trash2 } from "lucide-react";
import { api } from "../api/tauri";
import { ActionPanel, type PaletteAction } from "../components/ActionPanel";
import { EmptyState } from "../components/EmptyState";
import { SuperCommandMiniLogo } from "../components/SuperCommandLogo";
import type { SnippetEntry } from "../types";

interface SnippetsViewProps {
  onBack: () => void;
}

type SaveStatus = "Saved" | "Saving..." | "Save failed";

const PLACEHOLDER_TOKENS: Array<{ token: string; desc: string }> = [
  { token: "{date}", desc: "YYYY-MM-DD" },
  { token: "{time}", desc: "HH:MM" },
  { token: "{datetime}", desc: "Date & time" },
  { token: "{clipboard}", desc: "Clipboard text" },
];

function upsertAndSortSnippets(
  list: SnippetEntry[],
  saved: SnippetEntry
): SnippetEntry[] {
  const filtered = list.filter((s) => s.id !== saved.id);
  return [saved, ...filtered].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function SnippetsView({ onBack }: SnippetsViewProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState("");
  const [snippets, setSnippets] = useState<SnippetEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftKeyword, setDraftKeyword] = useState("");
  const [draftContent, setDraftContent] = useState("");
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("Saved");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [actionsOpen, setActionsOpen] = useState(false);

  const queryRef = useRef(query);
  const snippetsRef = useRef(snippets);
  const selectedIdRef = useRef(selectedId);
  const draftNameRef = useRef(draftName);
  const draftKeywordRef = useRef(draftKeyword);
  const draftContentRef = useRef(draftContent);
  const actionsOpenRef = useRef(actionsOpen);
  const isDirtyRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const statusTimerRef = useRef<number | null>(null);
  const saveInFlightRef = useRef<Promise<SnippetEntry | null> | null>(null);
  const deletedIdsRef = useRef(new Set<string>());
  const selectSeqRef = useRef(0);
  const mountedRef = useRef(true);

  queryRef.current = query;
  snippetsRef.current = snippets;
  selectedIdRef.current = selectedId;
  draftNameRef.current = draftName;
  draftKeywordRef.current = draftKeyword;
  draftContentRef.current = draftContent;
  actionsOpenRef.current = actionsOpen;

  const flash = useCallback((msg: string) => {
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
    }
    setStatusMsg(msg);
    statusTimerRef.current = window.setTimeout(() => {
      statusTimerRef.current = null;
      if (mountedRef.current) {
        setStatusMsg((curr) => (curr === msg ? null : curr));
      }
    }, 2000);
  }, []);

  const flushSave = useCallback(async (force = false): Promise<SnippetEntry | null> => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    if (saveInFlightRef.current) {
      await saveInFlightRef.current;
    }

    if (force) {
      isDirtyRef.current = true;
    }

    let lastSaved: SnippetEntry | null = null;
    while (isDirtyRef.current) {
      const targetId = selectedIdRef.current;
      if (targetId !== null && deletedIdsRef.current.has(targetId)) {
        isDirtyRef.current = false;
        break;
      }
      const nameToSave = draftNameRef.current;
      const keywordToSave = draftKeywordRef.current;
      const contentToSave = draftContentRef.current;
      isDirtyRef.current = false;
      if (mountedRef.current) {
        setSaveStatus("Saving...");
      }

      const promise = api
        .saveSnippet(targetId, nameToSave, keywordToSave, contentToSave)
        .then((saved) => {
          if (deletedIdsRef.current.has(saved.id)) {
            return null;
          }
          if (targetId === null && selectedIdRef.current === null) {
            selectedIdRef.current = saved.id;
            if (mountedRef.current) {
              setSelectedId(saved.id);
            }
          }
          if (!mountedRef.current) return saved;
          setSnippets((prev) => {
            const next = upsertAndSortSnippets(prev, saved);
            snippetsRef.current = next;
            return next;
          });
          if (!isDirtyRef.current) {
            setSaveStatus("Saved");
          }
          return saved;
        })
        .catch(() => {
          isDirtyRef.current = true;
          if (mountedRef.current) {
            setSaveStatus("Save failed");
          }
          return null;
        })
        .finally(() => {
          if (saveInFlightRef.current === promise) {
            saveInFlightRef.current = null;
          }
        });

      saveInFlightRef.current = promise;
      lastSaved = await promise;
      if (!lastSaved) break;
    }

    return (
      lastSaved ??
      snippetsRef.current.find((s) => s.id === selectedIdRef.current) ??
      null
    );
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    searchInputRef.current?.focus();
    return () => {
      mountedRef.current = false;
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (statusTimerRef.current !== null) {
        window.clearTimeout(statusTimerRef.current);
        statusTimerRef.current = null;
      }
      if (isDirtyRef.current) {
        void flushSave();
      }
    };
  }, [flushSave]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (isDirtyRef.current || saveInFlightRef.current) {
        await flushSave();
      }
      try {
        const rows = await api.listSnippets(query);
        if (cancelled) return;
        snippetsRef.current = rows;
        setSnippets(rows);

        const currentId = selectedIdRef.current;
        const existing = currentId ? rows.find((s) => s.id === currentId) : undefined;
        if (existing) {
          if (!isDirtyRef.current) {
            draftNameRef.current = existing.name;
            draftKeywordRef.current = existing.keyword;
            draftContentRef.current = existing.content;
            setDraftName(existing.name);
            setDraftKeyword(existing.keyword);
            setDraftContent(existing.content);
          }
        } else if (!isDirtyRef.current) {
          const first = rows[0] ?? null;
          selectedIdRef.current = first?.id ?? null;
          setSelectedId(first?.id ?? null);
          const n = first?.name ?? "";
          const k = first?.keyword ?? "";
          const c = first?.content ?? "";
          draftNameRef.current = n;
          draftKeywordRef.current = k;
          draftContentRef.current = c;
          setDraftName(n);
          setDraftKeyword(k);
          setDraftContent(c);
          setSaveStatus("Saved");
        }
      } catch {
        if (!cancelled) {
          snippetsRef.current = [];
          setSnippets([]);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [query, flushSave]);

  useEffect(() => {
    const container = listRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>('[aria-selected="true"]');
    activeEl?.scrollIntoView?.({ block: "nearest" });
  }, [selectedId, snippets]);

  const scheduleDraftChange = useCallback(
    (nextName: string, nextKeyword: string, nextContent: string) => {
      draftNameRef.current = nextName;
      draftKeywordRef.current = nextKeyword;
      draftContentRef.current = nextContent;
      setDraftName(nextName);
      setDraftKeyword(nextKeyword);
      setDraftContent(nextContent);
      isDirtyRef.current = true;
      setSaveStatus("Saving...");

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        void flushSave();
      }, 350);
    },
    [flushSave]
  );

  const selectSnippet = useCallback(
    async (snippet: SnippetEntry) => {
      const seq = ++selectSeqRef.current;
      if (snippet.id === selectedIdRef.current && !isDirtyRef.current) {
        return;
      }
      await flushSave();
      if (!mountedRef.current || selectSeqRef.current !== seq) return;
      const latest = snippetsRef.current.find((s) => s.id === snippet.id) ?? snippet;
      if (deletedIdsRef.current.has(latest.id)) return;
      selectedIdRef.current = latest.id;
      setSelectedId(latest.id);
      draftNameRef.current = latest.name;
      draftKeywordRef.current = latest.keyword;
      draftContentRef.current = latest.content;
      setDraftName(latest.name);
      setDraftKeyword(latest.keyword);
      setDraftContent(latest.content);
      isDirtyRef.current = false;
      setSaveStatus("Saved");
    },
    [flushSave]
  );

  const handleNewSnippet = useCallback(async () => {
    if (isDirtyRef.current || saveInFlightRef.current) {
      await flushSave();
    }
    ++selectSeqRef.current;
    selectedIdRef.current = null;
    setSelectedId(null);
    draftNameRef.current = "";
    draftKeywordRef.current = "";
    draftContentRef.current = "";
    setDraftName("");
    setDraftKeyword("");
    setDraftContent("");
    isDirtyRef.current = false;
    setSaveStatus("Saved");
    nameInputRef.current?.focus();
  }, [flushSave]);

  const handleSaveNow = useCallback(async () => {
    const saved = await flushSave(true);
    if (saved) {
      flash("Snippet saved");
    }
  }, [flash, flushSave]);

  const handlePasteActive = useCallback(async () => {
    const text = draftContentRef.current;
    if (!text) return;
    if (isDirtyRef.current) {
      await flushSave();
    }
    await api.pasteSnippet(text);
  }, [flushSave]);

  const handleCopyActive = useCallback(async () => {
    const text = draftContentRef.current;
    if (!text) return;
    if (isDirtyRef.current) {
      await flushSave();
    }
    await api.copySnippet(text);
    flash("Copied expanded snippet");
  }, [flash, flushSave]);

  const handleDeleteActive = useCallback(async () => {
    const targetId = selectedIdRef.current;
    if (!targetId) {
      draftNameRef.current = "";
      draftKeywordRef.current = "";
      draftContentRef.current = "";
      setDraftName("");
      setDraftKeyword("");
      setDraftContent("");
      isDirtyRef.current = false;
      setSaveStatus("Saved");
      return;
    }
    ++selectSeqRef.current;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    isDirtyRef.current = false;
    deletedIdsRef.current.add(targetId);

    if (saveInFlightRef.current) {
      await saveInFlightRef.current;
    }

    try {
      await api.deleteSnippet(targetId);
      const rows = await api.listSnippets(queryRef.current);
      if (!mountedRef.current) return;
      snippetsRef.current = rows;
      setSnippets(rows);
      const next = rows[0] ?? null;
      selectedIdRef.current = next?.id ?? null;
      setSelectedId(next?.id ?? null);
      draftNameRef.current = next?.name ?? "";
      draftKeywordRef.current = next?.keyword ?? "";
      draftContentRef.current = next?.content ?? "";
      setDraftName(next?.name ?? "");
      setDraftKeyword(next?.keyword ?? "");
      setDraftContent(next?.content ?? "");
      setSaveStatus("Saved");
      flash("Snippet deleted");
    } catch {
      deletedIdsRef.current.delete(targetId);
    }
  }, [flash]);

  const handleBack = useCallback(async () => {
    if (isDirtyRef.current) {
      await flushSave();
    }
    onBack();
  }, [flushSave, onBack]);

  const insertPlaceholder = (token: string) => {
    const el = editorRef.current;
    const current = draftContentRef.current;
    if (el && typeof el.selectionStart === "number" && typeof el.selectionEnd === "number") {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = current.slice(0, start) + token + current.slice(end);
      scheduleDraftChange(draftNameRef.current, draftKeywordRef.current, next);
      requestAnimationFrame(() => {
        if (editorRef.current) {
          editorRef.current.focus();
          editorRef.current.selectionStart = start + token.length;
          editorRef.current.selectionEnd = start + token.length;
        }
      });
    } else {
      scheduleDraftChange(draftNameRef.current, draftKeywordRef.current, current + token);
    }
  };

  const activeSnippet = useMemo(
    () => snippets.find((s) => s.id === selectedId) ?? null,
    [snippets, selectedId]
  );

  const actions = useMemo<PaletteAction[]>(() => {
    const list: PaletteAction[] = [];
    if (draftContent.length > 0) {
      list.push(
        {
          id: "paste-snippet",
          label: "Expand & Paste to Active App",
          shortcut: "Ctrl+Enter",
          onTrigger: () => {
            void handlePasteActive();
          },
        },
        {
          id: "copy-snippet",
          label: "Expand & Copy Snippet",
          shortcut: "Ctrl+Shift+C",
          onTrigger: () => {
            void handleCopyActive();
          },
        }
      );
    }
    list.push(
      {
        id: "save-snippet",
        label: "Save Snippet",
        shortcut: "Ctrl+S",
        onTrigger: () => {
          void handleSaveNow();
        },
      },
      {
        id: "new-snippet",
        label: "New Snippet",
        shortcut: "Ctrl+N",
        onTrigger: () => {
          void handleNewSnippet();
        },
      }
    );
    if (activeSnippet) {
      list.push({
        id: "delete-snippet",
        label: "Delete Snippet",
        shortcut: "Ctrl+D",
        onTrigger: () => {
          void handleDeleteActive();
        },
      });
    }
    return list;
  }, [
    activeSnippet,
    draftContent.length,
    handleCopyActive,
    handleDeleteActive,
    handleNewSnippet,
    handlePasteActive,
    handleSaveNow,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (actionsOpenRef.current) return;

      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (actions.length > 0) setActionsOpen(true);
        return;
      }
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        void handleNewSnippet();
        return;
      }
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSaveNow();
        return;
      }
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key === "Enter") {
        e.preventDefault();
        void handlePasteActive();
        return;
      }
      if (e.ctrlKey && e.shiftKey && !e.altKey && e.key.toLowerCase() === "c") {
        e.preventDefault();
        void handleCopyActive();
        return;
      }
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "d") {
        e.preventDefault();
        void handleDeleteActive();
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        if (
          queryRef.current &&
          document.activeElement === searchInputRef.current
        ) {
          setQuery("");
        } else {
          void handleBack();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    actions.length,
    handleBack,
    handleCopyActive,
    handleDeleteActive,
    handleNewSnippet,
    handlePasteActive,
    handleSaveNow,
  ]);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (actionsOpen) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHoveredId(null);
      if (snippets.length === 0) return;
      const idx = snippets.findIndex((s) => s.id === selectedIdRef.current);
      const nextIdx = idx < 0 ? 0 : (idx + 1) % snippets.length;
      void selectSnippet(snippets[nextIdx]);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHoveredId(null);
      if (snippets.length === 0) return;
      const idx = snippets.findIndex((s) => s.id === selectedIdRef.current);
      const nextIdx =
        idx < 0 ? snippets.length - 1 : (idx - 1 + snippets.length) % snippets.length;
      void selectSnippet(snippets[nextIdx]);
    } else if (e.key === "Enter" && !e.ctrlKey && draftContentRef.current) {
      e.preventDefault();
      void handlePasteActive();
    }
  };

  return (
    <>
      <div className="search-bar">
        <button
          type="button"
          className="icon-btn"
          onClick={() => void handleBack()}
          aria-label="Back to launcher"
        >
          <ArrowLeft size={14} />
        </button>
        <input
          ref={searchInputRef}
          className="search-input"
          placeholder="Search snippets or keywords (!sig)..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleSearchKeyDown}
          aria-label="Search snippets"
        />
        {statusMsg && <span className="pill">{statusMsg}</span>}
        <button
          type="button"
          className="icon-btn primary"
          onClick={() => void handleNewSnippet()}
          aria-label="New snippet"
        >
          <Plus size={13} /> New
        </button>
      </div>

      <div className="split-pane">
        <div
          ref={listRef}
          className="clip-list"
          role="listbox"
          aria-label="Snippets list"
          onMouseLeave={() => setHoveredId(null)}
        >
          {snippets.length === 0 ? (
            <EmptyState
              icon={<FileCode2 size={28} />}
              title={
                query.trim()
                  ? "No snippets matching your search."
                  : "No snippets yet. Fill the editor or click + New."
              }
              hint={
                !query.trim() ? (
                  <>
                    Press <kbd>Ctrl</kbd>+<kbd>N</kbd>
                  </>
                ) : undefined
              }
            />
          ) : (
            snippets.map((item) => {
              const isSelected = item.id === selectedId;
              const isHovered = item.id === hoveredId;
              return (
                <div
                  key={item.id}
                  role="option"
                  aria-selected={isSelected}
                  className={`clip-row ${isSelected ? "selected" : ""} ${isHovered ? "hovered" : ""}`}
                  onMouseMove={() => {
                    if (hoveredId !== item.id) setHoveredId(item.id);
                  }}
                  onClick={() => void selectSnippet(item)}
                >
                  <div className="clip-row-head">
                    <FileCode2 size={13} className="clip-type-icon" />
                    <span className="clip-preview-line">
                      {item.name || "Untitled Snippet"}
                    </span>
                  </div>
                  <div className="note-row-meta">
                    {item.keyword && (
                      <span className="alias-badge">{item.keyword}</span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="clip-detail">
          <div className="snippet-editor-pane">
            <div className="snippet-meta-grid">
              <label className="snippet-field">
                <span className="snippet-field-label">Name</span>
                <input
                  ref={nameInputRef}
                  className="setting-input"
                  placeholder="e.g. Email Signature"
                  aria-label="Snippet name"
                  value={draftName}
                  onChange={(e) =>
                    scheduleDraftChange(e.target.value, draftKeyword, draftContent)
                  }
                />
              </label>
              <label className="snippet-field">
                <span className="snippet-field-label">Keyword (optional)</span>
                <input
                  className="setting-input"
                  placeholder="!sig (optional)"
                  aria-label="Snippet keyword"
                  maxLength={32}
                  value={draftKeyword}
                  onChange={(e) =>
                    scheduleDraftChange(draftName, e.target.value, draftContent)
                  }
                />
              </label>
            </div>

            <textarea
              ref={editorRef}
              className="note-editor snippet-textarea"
              aria-label="Snippet content"
              placeholder="Write reusable text... Supports {date}, {time}, {datetime}, {clipboard}"
              value={draftContent}
              onChange={(e) =>
                scheduleDraftChange(draftName, draftKeyword, e.target.value)
              }
            />

            <div className="snippet-placeholders">
              <span className="snippet-field-label">Placeholders:</span>
              {PLACEHOLDER_TOKENS.map((p) => (
                <button
                  key={p.token}
                  type="button"
                  className="snippet-placeholder-chip"
                  title={p.desc}
                  onClick={() => insertPlaceholder(p.token)}
                >
                  {p.token}
                </button>
              ))}
            </div>

            <div className="snippet-editor-actions">
              <div className="snippet-action-group">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => void handleSaveNow()}
                >
                  <Save size={13} /> Save
                </button>
                <button
                  type="button"
                  className="icon-btn primary"
                  disabled={!draftContent}
                  onClick={() => void handlePasteActive()}
                >
                  <CornerDownLeft size={13} /> Paste
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  disabled={!draftContent}
                  onClick={() => void handleCopyActive()}
                >
                  <Copy size={13} /> Copy
                </button>
              </div>
              <button
                type="button"
                className="icon-btn danger"
                disabled={!activeSnippet && !draftContent && !draftName}
                aria-label="Delete snippet"
                onClick={() => void handleDeleteActive()}
              >
                <Trash2 size={13} /> Delete
              </button>
            </div>
          </div>
        </div>
      </div>

      {actionsOpen && (
        <ActionPanel
          actions={actions}
          onClose={() => {
            setActionsOpen(false);
            editorRef.current?.focus();
          }}
        />
      )}

      <div className="footer-bar">
        <span className="footer-brand">
          <SuperCommandMiniLogo />
          <span>
            {snippets.length} snippets · {saveStatus}
          </span>
        </span>
        <div className="footer-hints">
          <span className="hint-item">
            New <kbd>Ctrl</kbd> <kbd>N</kbd>
          </span>
          <span className="footer-sep" aria-hidden="true">
            |
          </span>
          <span className="hint-item">
            Expand &amp; Paste <kbd>Ctrl</kbd> <kbd>↵</kbd>
          </span>
          <span className="footer-sep" aria-hidden="true">
            |
          </span>
          <button
            type="button"
            className="footer-action-btn"
            onClick={() => setActionsOpen((o) => !o)}
            disabled={actions.length === 0}
          >
            Actions <kbd>Ctrl</kbd> <kbd>K</kbd>
          </button>
        </div>
      </div>
    </>
  );
}
