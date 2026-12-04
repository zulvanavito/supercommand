import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Calculator,
  ClipboardList,
  FolderSearch,
  HelpCircle,
  Search,
  SlidersHorizontal,
  Sparkles,
  Timer,
} from "lucide-react";
import { SuperCommandMiniLogo } from "../components/SuperCommandLogo";
import {
  HELP_CATEGORIES,
  type HelpCard,
  type HelpCategory,
  type HelpCategoryId,
} from "../data/helpTopics";

interface HelpViewProps {
  onBack: () => void;
}

const CATEGORY_ICONS: Record<HelpCategoryId, typeof Sparkles> = {
  quickstart: Sparkles,
  calculator: Calculator,
  "clipboard-notes": ClipboardList,
  "focus-color": Timer,
  "files-emoji-process": FolderSearch,
  "window-system-settings": SlidersHorizontal,
};

function cardMatchesQuery(card: HelpCard, category: HelpCategory, q: string): boolean {
  const parts: string[] = [
    category.label,
    category.subtitle,
    card.title,
    card.summary,
    card.howItWorks ?? "",
    ...(card.steps ?? []),
    ...(card.examples?.flatMap((ex) => [ex.query, ex.result]) ?? []),
    ...(card.shortcuts?.flatMap((sc) => [...sc.keys, sc.keys.join("+"), sc.label]) ?? []),
  ];
  return parts.some((text) => text.toLowerCase().includes(q));
}

export function HelpView({ onBack }: HelpViewProps) {
  const [activeId, setActiveId] = useState<HelpCategoryId>("quickstart");
  const [query, setQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    searchInputRef.current?.focus();
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (query.trim().length > 0) {
          setQuery("");
          searchInputRef.current?.focus();
        } else {
          onBack();
        }
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const idx = Number.parseInt(e.key, 10) - 1;
        if (idx >= 0 && idx < HELP_CATEGORIES.length) {
          e.preventDefault();
          setQuery("");
          setActiveId(HELP_CATEGORIES[idx].id);
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onBack, query]);

  const trimmedQuery = query.trim().toLowerCase();
  const isFiltering = trimmedQuery.length > 0;

  const visibleGroups = useMemo(() => {
    if (!isFiltering) {
      const active =
        HELP_CATEGORIES.find((cat) => cat.id === activeId) ?? HELP_CATEGORIES[0];
      return [{ category: active, cards: active.cards }];
    }
    return HELP_CATEGORIES.map((category) => ({
      category,
      cards: category.cards.filter((card) =>
        cardMatchesQuery(card, category, trimmedQuery)
      ),
    })).filter((group) => group.cards.length > 0);
  }, [activeId, isFiltering, trimmedQuery]);

  const totalMatches = useMemo(
    () => visibleGroups.reduce((sum, g) => sum + g.cards.length, 0),
    [visibleGroups]
  );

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
        <Search size={15} color="var(--text-muted)" />
        <input
          ref={searchInputRef}
          className="search-input"
          placeholder="Cari fitur, shortcut, atau alias di Bantuan..."
          aria-label="Cari bantuan"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {isFiltering ? (
          <span className="pill" data-testid="help-match-count">
            {totalMatches} topik
          </span>
        ) : (
          <span className="pill help-header-badge">
            <HelpCircle size={12} /> Bantuan
          </span>
        )}
      </div>

      <div className="settings-layout">
        <nav
          className="settings-sidebar"
          role="tablist"
          aria-label="Kategori bantuan"
          aria-orientation="vertical"
        >
          {HELP_CATEGORIES.map((cat) => {
            const Icon = CATEGORY_ICONS[cat.id];
            const active = !isFiltering && cat.id === activeId;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`settings-nav-btn${active ? " active" : ""}`}
                onClick={() => {
                  setQuery("");
                  setActiveId(cat.id);
                }}
              >
                <Icon size={15} />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </nav>

        <section
          className="settings-content"
          role="tabpanel"
          aria-label={isFiltering ? "Hasil pencarian bantuan" : visibleGroups[0]?.category.label}
        >
          {visibleGroups.length === 0 ? (
            <div className="empty-state">
              Tidak ada topik bantuan yang cocok untuk "{query}".
            </div>
          ) : (
            visibleGroups.map(({ category, cards }) => (
              <div key={category.id} className="help-group">
                <header className="settings-section-header">
                  <h2>{category.label}</h2>
                  <p>{category.subtitle}</p>
                </header>

                {cards.map((card) => (
                  <article key={card.id} className="setting-card help-card">
                    <h3 className="help-card-title">{card.title}</h3>
                    <p className="help-card-summary">{card.summary}</p>

                    {card.steps && card.steps.length > 0 && (
                      <ul className="help-steps">
                        {card.steps.map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ul>
                    )}

                    {card.examples && card.examples.length > 0 && (
                      <div className="help-examples">
                        {card.examples.map((ex) => (
                          <div key={ex.query} className="help-example-row">
                            <code className="help-example-query">{ex.query}</code>
                            <span className="help-example-result">{ex.result}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {card.shortcuts && card.shortcuts.length > 0 && (
                      <div className="help-shortcuts">
                        {card.shortcuts.map((sc) => (
                          <div key={sc.label} className="help-shortcut-item">
                            <span className="help-shortcut-keys">
                              {sc.keys.map((k) => (
                                <kbd key={k}>{k}</kbd>
                              ))}
                            </span>
                            <span className="help-shortcut-label">{sc.label}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {card.howItWorks && (
                      <div className="help-how-it-works">
                        <strong>Cara kerja:</strong> {card.howItWorks}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            ))
          )}
        </section>
      </div>

      <div className="footer-bar">
        <span className="footer-brand">
          <SuperCommandMiniLogo />
          <span>Bantuan · Super Command</span>
        </span>
        <div className="footer-hints">
          <span className="hint-item">
            Kategori <kbd>Alt</kbd> <kbd>1–6</kbd>
          </span>
          <span className="footer-sep" aria-hidden="true">
            |
          </span>
          <span className="hint-item">
            Kembali <kbd>Esc</kbd>
          </span>
        </div>
      </div>
    </>
  );
}
