import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { ActionPanel, type PaletteAction } from "../components/ActionPanel";
import { CustomSelect } from "../components/CustomSelect";
import { SuperCommandMiniLogo } from "../components/SuperCommandLogo";
import {
  EMOJI_CATEGORIES,
  EMOJIS,
  type EmojiCategory,
  type EmojiItem,
} from "../data/emojis";

const FREQUENT_STORAGE_KEY = "super_command_frequent_emojis";
const DEFAULT_FREQUENT_CHARS = ["🔥", "✨", "🚀", "👍", "❤️", "✅", "😂", "🙏"];
const MAX_FREQUENT = 16;
const GRID_COLS = 8;

const EMOJI_BY_CHAR = new Map<string, EmojiItem>(EMOJIS.map((e) => [e.char, e]));

function loadFrequentChars(): string[] {
  try {
    const raw = window.localStorage.getItem(FREQUENT_STORAGE_KEY);
    if (!raw) return DEFAULT_FREQUENT_CHARS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_FREQUENT_CHARS;
    const valid = parsed
      .filter((ch): ch is string => typeof ch === "string" && EMOJI_BY_CHAR.has(ch))
      .slice(0, MAX_FREQUENT);
    return valid.length ? valid : DEFAULT_FREQUENT_CHARS;
  } catch {
    return DEFAULT_FREQUENT_CHARS;
  }
}

interface EmojiViewProps {
  onPasteEmoji: (char: string) => void;
  onCopyEmoji: (char: string) => void;
  onBack: () => void;
}

interface EmojiSection {
  title: string;
  cells: Array<{ item: EmojiItem; flatIndex: number }>;
}

export function EmojiView({ onPasteEmoji, onCopyEmoji, onBack }: EmojiViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | EmojiCategory>("all");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [frequentChars, setFrequentChars] = useState<string[]>(loadFrequentChars);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const { sections, flatItems } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = (item: EmojiItem) =>
      !q ||
      item.char === q ||
      item.name.toLowerCase().includes(q) ||
      item.keywords.some((kw) => kw.toLowerCase().includes(q));

    const builtSections: EmojiSection[] = [];
    const flat: EmojiItem[] = [];

    const pushSection = (title: string, items: EmojiItem[]) => {
      if (!items.length) return;
      const cells = items.map((item) => {
        const flatIndex = flat.length;
        flat.push(item);
        return { item, flatIndex };
      });
      builtSections.push({ title, cells });
    };

    if (categoryFilter === "all") {
      const freqItems = frequentChars
        .map((ch) => EMOJI_BY_CHAR.get(ch))
        .filter((item): item is EmojiItem => Boolean(item))
        .filter(matches);
      pushSection("Frequently Used", freqItems);
    }

    const categoriesToShow =
      categoryFilter === "all" ? EMOJI_CATEGORIES : [categoryFilter];

    for (const cat of categoriesToShow) {
      const catItems = EMOJIS.filter(
        (item) => item.category === cat && matches(item)
      );
      pushSection(cat, catItems);
    }

    return { sections: builtSections, flatItems: flat };
  }, [query, categoryFilter, frequentChars]);

  useEffect(() => {
    setSelectedIdx(0);
    setActionsOpen(false);
  }, [query, categoryFilter]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(
      '[aria-selected="true"]'
    );
    activeEl?.scrollIntoView?.({ block: "nearest" });
  }, [selectedIdx, flatItems.length]);

  const active = flatItems[selectedIdx] ?? flatItems[0] ?? null;

  const recordFrequent = (ch: string) => {
    setFrequentChars((prev) => {
      const next = [ch, ...prev.filter((x) => x !== ch)].slice(0, MAX_FREQUENT);
      try {
        window.localStorage.setItem(FREQUENT_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors when persistence is unavailable.
      }
      return next;
    });
  };

  const triggerPaste = (item: EmojiItem) => {
    recordFrequent(item.char);
    onPasteEmoji(item.char);
  };

  const triggerCopy = (item: EmojiItem) => {
    recordFrequent(item.char);
    onCopyEmoji(item.char);
  };

  const actions = useMemo<PaletteAction[]>(() => {
    if (!active) return [];
    return [
      {
        id: "paste-emoji",
        label: `Paste ${active.char}`,
        shortcut: "Enter",
        onTrigger: () => triggerPaste(active),
      },
      {
        id: "copy-emoji",
        label: "Copy to Clipboard",
        shortcut: "Ctrl+C",
        onTrigger: () => triggerCopy(active),
      },
    ];
  }, [active]);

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
      return;
    }

    const len = flatItems.length;
    if (!len) return;

    if (e.key === "ArrowRight") {
      e.preventDefault();
      setSelectedIdx((p) => (p + 1) % len);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setSelectedIdx((p) => (p - 1 + len) % len);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIdx((p) => Math.min(len - 1, p + GRID_COLS));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIdx((p) => Math.max(0, p - GRID_COLS));
    } else if (e.key === "Enter" && active) {
      e.preventDefault();
      triggerPaste(active);
    } else if (e.ctrlKey && e.key.toLowerCase() === "c" && active) {
      const selStart = e.currentTarget.selectionStart ?? 0;
      const selEnd = e.currentTarget.selectionEnd ?? 0;
      if (selStart === selEnd) {
        e.preventDefault();
        triggerCopy(active);
      }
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
          placeholder="Search Emoji & Symbols..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          aria-label="Search Emoji & Symbols"
        />
        <CustomSelect
          ariaLabel="Filter emoji category"
          variant="compact"
          value={categoryFilter}
          options={[
            { value: "all", label: "All" },
            ...EMOJI_CATEGORIES.map((cat) => ({ value: cat, label: cat })),
          ]}
          onChange={(val) => setCategoryFilter(val as "all" | EmojiCategory)}
        />
      </div>

      <div
        ref={listRef}
        className="main-scroll emoji-scroll"
        role="listbox"
        aria-label="Emoji picker grid"
      >
        {sections.length === 0 ? (
          <div className="empty-state">No emoji or symbols match "{query}".</div>
        ) : (
          sections.map((section) => (
            <div key={section.title}>
              <div className="section-label">{section.title}</div>
              <div className="emoji-grid">
                {section.cells.map(({ item, flatIndex }) => {
                  const isSelected = flatIndex === selectedIdx;
                  return (
                    <button
                      key={`${section.title}-${item.char}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      aria-label={item.name}
                      title={`${item.name} · ${item.category}`}
                      className={`emoji-cell ${isSelected ? "selected" : ""}`}
                      onMouseMove={() => {
                        if (selectedIdx !== flatIndex) setSelectedIdx(flatIndex);
                      }}
                      onClick={() => triggerPaste(item)}
                    >
                      <span>{item.char}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      {actionsOpen && (
        <ActionPanel actions={actions} onClose={() => setActionsOpen(false)} />
      )}

      <div className="footer-bar">
        <span className="footer-brand">
          <SuperCommandMiniLogo />
          <span>
            {active
              ? `${active.char} ${active.name} · ${active.category}`
              : "Search Emoji & Symbols"}
          </span>
        </span>
        <div className="footer-hints">
          <span className="hint-item">
            <kbd>Enter</kbd> Paste
          </span>
          <span className="hint-item">
            <kbd>Ctrl</kbd>+<kbd>C</kbd> Copy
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
