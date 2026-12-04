import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Pin, Plus, StickyNote } from "lucide-react";
import { api } from "../api/tauri";
import { ActionPanel, type PaletteAction } from "../components/ActionPanel";
import { EmptyState } from "../components/EmptyState";
import { SuperCommandMiniLogo } from "../components/SuperCommandLogo";
import type { NoteEntry } from "../types";

interface NotesViewProps {
  onPasteText: (text: string) => void;
  onCopyText: (text: string) => void;
  onBack: () => void;
}

type SaveStatus = "Saved" | "Saving..." | "Save failed";

function formatRelativeTime(unixSecs: number): string {
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - unixSecs);
  if (diff < 60) return "Just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function upsertAndSortNotes(list: NoteEntry[], saved: NoteEntry): NoteEntry[] {
  const filtered = list.filter((n) => n.id !== saved.id);
  const next = [saved, ...filtered];
  next.sort((a, b) => {
    const pinDiff = Number(b.isPinned) - Number(a.isPinned);
    if (pinDiff !== 0) return pinDiff;
    return b.updatedAt - a.updatedAt;
  });
  return next;
}

export function NotesView({ onPasteText, onCopyText, onBack }: NotesViewProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState("");
  const [notes, setNotes] = useState<NoteEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [draftContent, setDraftContent] = useState("");
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("Saved");
  const [actionsOpen, setActionsOpen] = useState(false);

  const queryRef = useRef(query);
  const notesRef = useRef(notes);
  const selectedIdRef = useRef(selectedId);
  const draftRef = useRef(draftContent);
  const actionsOpenRef = useRef(actionsOpen);
  const isDirtyRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const saveInFlightRef = useRef<Promise<NoteEntry | null> | null>(null);
  const deletedIdsRef = useRef(new Set<string>());
  const creatingRef = useRef(false);
  const selectSeqRef = useRef(0);
  const mountedRef = useRef(true);

  queryRef.current = query;
  notesRef.current = notes;
  selectedIdRef.current = selectedId;
  draftRef.current = draftContent;
  actionsOpenRef.current = actionsOpen;

  const flushSave = useCallback(async (): Promise<NoteEntry | null> => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    if (saveInFlightRef.current) {
      await saveInFlightRef.current;
    }

    let lastSaved: NoteEntry | null = null;
    while (isDirtyRef.current) {
      const targetId = selectedIdRef.current;
      if (targetId !== null && deletedIdsRef.current.has(targetId)) {
        isDirtyRef.current = false;
        break;
      }
      const contentToSave = draftRef.current;
      isDirtyRef.current = false;
      if (mountedRef.current) {
        setSaveStatus("Saving...");
      }

      const promise = api
        .saveNote(targetId, contentToSave)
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
          setNotes((prev) => {
            const next = upsertAndSortNotes(prev, saved);
            notesRef.current = next;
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
      notesRef.current.find((n) => n.id === selectedIdRef.current) ??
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
        const rows = await api.listNotes(query);
        if (cancelled) return;
        notesRef.current = rows;
        setNotes(rows);

        const currentId = selectedIdRef.current;
        const existing = currentId ? rows.find((n) => n.id === currentId) : undefined;
        if (existing) {
          if (!isDirtyRef.current && draftRef.current !== existing.content) {
            draftRef.current = existing.content;
            setDraftContent(existing.content);
          }
        } else if (!isDirtyRef.current) {
          const first = rows[0] ?? null;
          selectedIdRef.current = first?.id ?? null;
          setSelectedId(first?.id ?? null);
          const nextContent = first?.content ?? "";
          draftRef.current = nextContent;
          setDraftContent(nextContent);
          setSaveStatus("Saved");
        }
      } catch {
        if (!cancelled) {
          notesRef.current = [];
          setNotes([]);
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
  }, [selectedId, notes]);

  const scheduleDraftChange = useCallback(
    (nextContent: string) => {
      draftRef.current = nextContent;
      setDraftContent(nextContent);
      isDirtyRef.current = true;
      setSaveStatus("Saving...");

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        void flushSave();
      }, 300);
    },
    [flushSave]
  );

  const selectNote = useCallback(
    async (note: NoteEntry) => {
      const seq = ++selectSeqRef.current;
      if (note.id === selectedIdRef.current && !isDirtyRef.current) {
        return;
      }
      await flushSave();
      if (!mountedRef.current || selectSeqRef.current !== seq) return;
      const latest = notesRef.current.find((n) => n.id === note.id) ?? note;
      if (deletedIdsRef.current.has(latest.id)) return;
      selectedIdRef.current = latest.id;
      setSelectedId(latest.id);
      draftRef.current = latest.content;
      setDraftContent(latest.content);
      isDirtyRef.current = false;
      setSaveStatus("Saved");
    },
    [flushSave]
  );

  const handleNewNote = useCallback(async () => {
    if (creatingRef.current) return;
    creatingRef.current = true;
    const seq = ++selectSeqRef.current;
    try {
      await flushSave();
      const created = await api.saveNote(null, "");
      if (!mountedRef.current || selectSeqRef.current !== seq) return;
      deletedIdsRef.current.delete(created.id);
      setNotes((prev) => {
        const next = upsertAndSortNotes(prev, created);
        notesRef.current = next;
        return next;
      });
      selectedIdRef.current = created.id;
      setSelectedId(created.id);
      draftRef.current = created.content;
      setDraftContent(created.content);
      isDirtyRef.current = false;
      setSaveStatus("Saved");
      editorRef.current?.focus();
    } catch {
      if (mountedRef.current) {
        setSaveStatus("Save failed");
      }
    } finally {
      creatingRef.current = false;
    }
  }, [flushSave]);

  const handleBack = useCallback(async () => {
    await flushSave();
    onBack();
  }, [flushSave, onBack]);

  const handlePasteActive = useCallback(async () => {
    const editorEl = editorRef.current;
    const hasSelection =
      editorEl !== null && editorEl.selectionStart !== editorEl.selectionEnd;
    const textToPaste = hasSelection
      ? editorEl.value.slice(editorEl.selectionStart, editorEl.selectionEnd)
      : draftRef.current;
    if (!textToPaste) return;
    await flushSave();
    onPasteText(textToPaste);
  }, [flushSave, onPasteText]);

  const handleCopyActive = useCallback(async () => {
    const text = draftRef.current;
    if (!text) return;
    await flushSave();
    onCopyText(text);
  }, [flushSave, onCopyText]);

  const handleTogglePin = useCallback(
    async (note: NoteEntry) => {
      try {
        await flushSave();
        await api.togglePinNote(note.id, !note.isPinned);
        const rows = await api.listNotes(queryRef.current);
        if (!mountedRef.current) return;
        notesRef.current = rows;
        setNotes(rows);
      } catch {
        // Ignore transient pin failures so editor state remains intact
      }
    },
    [flushSave]
  );

  const handleDeleteActive = useCallback(async () => {
    const targetId = selectedIdRef.current;
    if (!targetId) return;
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
      await api.deleteNote(targetId);
      const rows = await api.listNotes(queryRef.current);
      if (!mountedRef.current) return;
      notesRef.current = rows;
      setNotes(rows);
      const next = rows[0] ?? null;
      selectedIdRef.current = next?.id ?? null;
      setSelectedId(next?.id ?? null);
      const nextContent = next?.content ?? "";
      draftRef.current = nextContent;
      setDraftContent(nextContent);
      setSaveStatus("Saved");
    } catch {
      deletedIdsRef.current.delete(targetId);
    }
  }, []);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === selectedId) ?? null,
    [notes, selectedId]
  );

  const actions = useMemo<PaletteAction[]>(() => {
    const list: PaletteAction[] = [];
    if (activeNote || draftContent.length > 0) {
      list.push(
        {
          id: "paste-note",
          label: "Paste to Active App",
          shortcut: "Ctrl+Enter",
          onTrigger: () => {
            void handlePasteActive();
          },
        },
        {
          id: "copy-note",
          label: "Copy Note",
          shortcut: "Ctrl+Shift+C",
          onTrigger: () => {
            void handleCopyActive();
          },
        }
      );
    }
    if (activeNote) {
      list.push({
        id: "pin-note",
        label: activeNote.isPinned ? "Unpin Note" : "Pin Note",
        onTrigger: () => {
          void handleTogglePin(activeNote);
        },
      });
    }
    list.push({
      id: "new-note",
      label: "New Note",
      shortcut: "Ctrl+N",
      onTrigger: () => {
        void handleNewNote();
      },
    });
    if (activeNote) {
      list.push({
        id: "delete-note",
        label: "Delete Note",
        shortcut: "Ctrl+D",
        onTrigger: () => {
          void handleDeleteActive();
        },
      });
    }
    return list;
  }, [
    activeNote,
    draftContent.length,
    handleCopyActive,
    handleDeleteActive,
    handleNewNote,
    handlePasteActive,
    handleTogglePin,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (actionsOpenRef.current) return;

      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (actions.length > 0) {
          setActionsOpen(true);
        }
        return;
      }

      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        void handleNewNote();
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
    handleNewNote,
    handlePasteActive,
  ]);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (actionsOpen) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHoveredId(null);
      if (notes.length === 0) return;
      const idx = notes.findIndex((n) => n.id === selectedIdRef.current);
      const nextIdx = idx < 0 ? 0 : (idx + 1) % notes.length;
      void selectNote(notes[nextIdx]);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHoveredId(null);
      if (notes.length === 0) return;
      const idx = notes.findIndex((n) => n.id === selectedIdRef.current);
      const nextIdx = idx < 0 ? notes.length - 1 : (idx - 1 + notes.length) % notes.length;
      void selectNote(notes[nextIdx]);
    }
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart ?? draftRef.current.length;
      const end = el.selectionEnd ?? start;
      const next = el.value.slice(0, start) + "  " + el.value.slice(end);
      scheduleDraftChange(next);
      requestAnimationFrame(() => {
        if (editorRef.current) {
          editorRef.current.selectionStart = start + 2;
          editorRef.current.selectionEnd = start + 2;
        }
      });
    }
  };

  const trimmedDraft = draftContent.trim();
  const words = trimmedDraft ? trimmedDraft.split(/\s+/).length : 0;
  const chars = draftContent.length;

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
          placeholder="Search notes..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleSearchKeyDown}
          aria-label="Search notes"
        />
        <button
          type="button"
          className="icon-btn primary"
          onClick={() => void handleNewNote()}
          aria-label="New note"
        >
          <Plus size={13} /> New
        </button>
      </div>

      <div className="split-pane">
        <div
          ref={listRef}
          className="clip-list"
          role="listbox"
          aria-label="Notes list"
          onMouseLeave={() => setHoveredId(null)}
        >
          {notes.length === 0 ? (
            <EmptyState
              icon={<StickyNote size={28} />}
              title={
                query.trim()
                  ? "No notes matching your search."
                  : "No notes yet. Start typing or click + New."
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
            notes.map((note) => {
              const isSelected = note.id === selectedId;
              const isHovered = note.id === hoveredId;
              return (
                <div
                  key={note.id}
                  role="option"
                  aria-selected={isSelected}
                  className={`clip-row ${isSelected ? "selected" : ""} ${isHovered ? "hovered" : ""}`}
                  onMouseMove={() => {
                    if (hoveredId !== note.id) setHoveredId(note.id);
                  }}
                  onClick={() => void selectNote(note)}
                >
                  <div className="clip-preview-line">
                    {note.title || "Untitled Note"}
                  </div>
                  <div className="note-row-meta">
                    {note.isPinned && <Pin size={10} />}
                    <span>{formatRelativeTime(note.updatedAt)}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="clip-detail">
          <textarea
            ref={editorRef}
            className="note-editor"
            aria-label="Note content"
            placeholder="Write a note..."
            value={draftContent}
            onChange={(e) => scheduleDraftChange(e.target.value)}
            onKeyDown={handleEditorKeyDown}
          />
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
            {words} words · {chars} chars · {saveStatus}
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
            Paste <kbd>Ctrl</kbd> <kbd>↵</kbd>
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
