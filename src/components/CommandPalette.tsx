import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlarmClock,
  AlertTriangle,
  AppWindow,
  CheckSquare,
  ClipboardList,
  Cpu,
  FileCode2,
  FolderSearch,
  Globe,
  HelpCircle,
  Layers,
  Link2,
  Lock,
  LogOut,
  Moon,
  Pin,
  Pipette,
  PlusCircle,
  Power,
  RefreshCw,
  RotateCw,
  Search,
  Settings,
  Smile,
  StickyNote,
  SunMoon,
  Terminal,
  Timer,
  Trash2,
  Volume1,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from "lucide-react";
import { api } from "../api/tauri";
import type {
  CalcResult,
  CommandArgSpec,
  FocusTimerStatus,
  LaunchActionKind,
  QuickReminder,
  ReminderDraft,
  RootDisplayMode,
  SearchResultItem,
} from "../types";
import { formatFocusClock, formatFocusPhase } from "../views/FocusView";
import { ActionPanel, type PaletteAction } from "./ActionPanel";
import { CalculatorBanner } from "./CalculatorBanner";
import { SuperCommandMiniLogo } from "./SuperCommandLogo";

interface CommandPaletteProps {
  query: string;
  onQueryChange: (q: string) => void;
  calculator: CalcResult | null;
  reminderDraft?: ReminderDraft | null;
  activeReminders?: QuickReminder[];
  nowSecs?: number;
  items: SearchResultItem[];
  rootDisplayMode?: RootDisplayMode;
  statusMessage: string | null;
  focusTimer?: FocusTimerStatus | null;
  onCopyCalc: (value: string) => void;
  onPasteCalc?: (value: string) => void;
  onStartReminder?: (title: string, durationSecs: number) => void;
  onCancelReminder?: (id: string) => void;
  onExecuteItem: (item: SearchResultItem, action: LaunchActionKind) => void;
  onExecuteInlineCommand?: (
    item: SearchResultItem,
    args: Record<string, string>
  ) => Promise<void> | void;
  onDeleteQuicklink?: (item: SearchResultItem) => Promise<void> | void;
  onTogglePinApp: (item: SearchResultItem) => void;
  onSetAlias?: (item: SearchResultItem, alias: string) => Promise<void> | void;
  onCopyPath: (path: string) => void;
  onEscapeHide: () => void;
  focusNonce: number;
}

function formatReminderClock(secs: number): string {
  const safe = Math.max(0, Math.floor(secs));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
  }
  if (m > 0) {
    return `${m}m ${String(s).padStart(2, "0")}s`;
  }
  return `${s}s`;
}

function parseReminderQueryClient(input: string): ReminderDraft | null {
  const tokens = input.trim().split(/\s+/);
  if (tokens.length < 2) return null;
  const head = tokens[0].toLowerCase();
  if (head !== "timer" && head !== "remind") return null;
  let idx = 1;
  while (
    idx < tokens.length &&
    (tokens[idx].toLowerCase() === "me" || tokens[idx].toLowerCase() === "in")
  ) {
    idx += 1;
  }
  const unitMult = (u: string): number | null => {
    switch (u.toLowerCase()) {
      case "s":
      case "sec":
      case "secs":
      case "second":
      case "seconds":
      case "detik":
      case "dtk":
        return 1;
      case "m":
      case "min":
      case "mins":
      case "minute":
      case "minutes":
      case "menit":
      case "mnt":
        return 60;
      case "h":
      case "hr":
      case "hrs":
      case "hour":
      case "hours":
      case "jam":
        return 3600;
      default:
        return null;
    }
  };
  let total = 0;
  let found = false;
  while (idx < tokens.length) {
    const tok = tokens[idx];
    const attached = [...tok.matchAll(/(\d+)([a-zA-Z]+)/g)];
    if (
      attached.length > 0 &&
      attached.map((m) => m[0]).join("") === tok &&
      attached.every((m) => unitMult(m[2]) !== null)
    ) {
      for (const m of attached) {
        total += Number(m[1]) * (unitMult(m[2]) ?? 0);
      }
      found = true;
      idx += 1;
    } else if (/^\d+$/.test(tok) && idx + 1 < tokens.length) {
      const mult = unitMult(tokens[idx + 1].replace(/[,.]+$/, ""));
      if (mult !== null) {
        total += Number(tok) * mult;
        found = true;
        idx += 2;
      } else {
        break;
      }
    } else {
      break;
    }
  }
  if (!found || total <= 0) return null;
  const clamped = Math.min(86_400, Math.max(1, total));
  const title = tokens.slice(idx).join(" ").trim() || "Reminder";
  return {
    title,
    durationSecs: clamped,
    formattedDuration: formatReminderClock(clamped),
  };
}

const INLINE_COMMAND_ARGS: Record<string, CommandArgSpec[]> = {
  "builtin:create-task": [
    { key: "title", placeholder: "Title*", required: true },
    {
      key: "meta",
      placeholder: 'Due / Priority (eg. "today" / "high")',
      required: false,
    },
  ],
  "builtin:create-note": [
    { key: "content", placeholder: "Note content*", required: true },
  ],
  "builtin:create-snippet": [
    { key: "name", placeholder: "Name*", required: true },
    { key: "keyword", placeholder: "Keyword*", required: true },
    { key: "content", placeholder: "Content*", required: true },
  ],
  "builtin:create-reminder": [
    {
      key: "duration",
      placeholder: 'Duration (eg. "10m")*',
      required: true,
    },
    { key: "message", placeholder: "Message", required: false },
  ],
  "builtin:create-quicklink": [
    { key: "name", placeholder: "Name*", required: true },
    { key: "url", placeholder: "URL (https://...)*", required: true },
  ],
};

function buildWebFallbackItems(trimmedQuery: string): SearchResultItem[] {
  const encoded = encodeURIComponent(trimmedQuery);
  const providers: Array<[string, string, string, string]> = [
    ["web:google", "Google Search", "Search on Google", `https://www.google.com/search?q=${encoded}`],
    ["web:ddg", "DuckDuckGo Search", "Search on DuckDuckGo", `https://duckduckgo.com/?q=${encoded}`],
    ["web:bing", "Bing", "Search on Bing", `https://www.bing.com/search?q=${encoded}`],
  ];
  return providers.map(([id, name, subtitle, url]) => ({
    id,
    kind: "web",
    name,
    subtitle,
    execPath: "",
    launchTarget: url,
    sourceKind: "web",
    isPinned: false,
    frecencyScore: 0,
    matchScore: 0,
    hitCount: 0,
  }));
}

interface ConfirmCommandSpec {
  title: string;
  description: string;
  confirmLabel: string;
}

const CONFIRM_COMMANDS: Record<string, ConfirmCommandSpec> = {
  "builtin:sys-restart": {
    title: "Restart Windows?",
    description:
      "All open applications will be closed and Windows will restart immediately.",
    confirmLabel: "Restart",
  },
  "builtin:sys-shutdown": {
    title: "Shut Down Windows?",
    description:
      "All open applications will be closed and this PC will turn off immediately.",
    confirmLabel: "Shut Down",
  },
  "builtin:sys-sign-out": {
    title: "Sign Out of Windows?",
    description:
      "Your current Windows session will end and unsaved work in open apps may be lost.",
    confirmLabel: "Sign Out",
  },
  "builtin:sys-empty-trash": {
    title: "Empty Recycle Bin?",
    description:
      "All items currently in the Recycle Bin will be permanently deleted.",
    confirmLabel: "Empty Bin",
  },
};

const SYSTEM_COMMAND_ICONS: Record<string, typeof Terminal> = {
  "builtin:sys-empty-trash": Trash2,
  "builtin:sys-lock": Lock,
  "builtin:sys-sleep": Moon,
  "builtin:sys-toggle-mute": VolumeX,
  "builtin:sys-volume-up": Volume2,
  "builtin:sys-volume-down": Volume1,
  "builtin:sys-toggle-theme": SunMoon,
  "builtin:sys-sign-out": LogOut,
  "builtin:sys-restart": RotateCw,
  "builtin:sys-shutdown": Power,
};

export function CommandPalette({
  query,
  onQueryChange,
  calculator,
  reminderDraft,
  activeReminders = [],
  nowSecs,
  items,
  rootDisplayMode = "all",
  statusMessage,
  focusTimer,
  onCopyCalc,
  onPasteCalc,
  onStartReminder,
  onCancelReminder,
  onExecuteItem,
  onExecuteInlineCommand,
  onDeleteQuicklink,
  onTogglePinApp,
  onSetAlias,
  onCopyPath,
  onEscapeHide,
  focusNonce,
}: CommandPaletteProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const aliasInputRef = useRef<HTMLInputElement>(null);
  const argInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [argValues, setArgValues] = useState<Record<string, string>>({});
  const [argErrorKey, setArgErrorKey] = useState<string | null>(null);
  const [pendingConfirmItem, setPendingConfirmItem] =
    useState<SearchResultItem | null>(null);
  const [aliasDialogItem, setAliasDialogItem] =
    useState<SearchResultItem | null>(null);
  const [aliasDraft, setAliasDraft] = useState("");

  const triggerItem = useCallback(
    (item: SearchResultItem, action: LaunchActionKind) => {
      if (action === "open" && item.id in CONFIRM_COMMANDS) {
        setActionsOpen(false);
        setPendingConfirmItem(item);
        return;
      }
      onExecuteItem(item, action);
    },
    [onExecuteItem]
  );

  useEffect(() => {
    if (!aliasDialogItem) return;
    aliasInputRef.current?.focus();
    aliasInputRef.current?.select();
  }, [aliasDialogItem]);

  useEffect(() => {
    if (!pendingConfirmItem) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setPendingConfirmItem(null);
        inputRef.current?.focus();
      } else if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        const target = pendingConfirmItem;
        setPendingConfirmItem(null);
        onExecuteItem(target, "open");
      }
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [pendingConfirmItem, onExecuteItem]);

  const effectiveReminder = useMemo(() => {
    if (reminderDraft !== undefined) return reminderDraft;
    return parseReminderQueryClient(query);
  }, [query, reminderDraft]);

  const topBannerIsReminder = effectiveReminder !== null && calculator === null;
  const hasTopBanner = calculator !== null || topBannerIsReminder;

  const { sections, orderedItems } = useMemo(() => {
    const trimmed = query.trim();
    if (trimmed.length === 0 && rootDisplayMode === "search_bar_only") {
      return { sections: [], orderedItems: [] };
    }
    const topOffset = hasTopBanner ? 1 : 0;
    const flat: SearchResultItem[] = [];
    const builtSections: Array<{
      label: string;
      rows: Array<{ item: SearchResultItem; rowIdx: number }>;
    }> = [];

    const pushSection = (label: string, group: SearchResultItem[]) => {
      if (!group.length) return;
      const rows = group.map((item) => {
        const rowIdx = topOffset + flat.length;
        flat.push(item);
        return { item, rowIdx };
      });
      builtSections.push({ label, rows });
    };

    if (trimmed.length > 0) {
      pushSection("Results", items);
      pushSection(`Use "${trimmed}" with...`, buildWebFallbackItems(trimmed));
      return { sections: builtSections, orderedItems: flat };
    }

    pushSection(
      "Favorites",
      items.filter((item) => item.isPinned)
    );
    const unpinnedAll = items.filter((item) => !item.isPinned);
    if (rootDisplayMode !== "favorites_only") {
      const maxSuggestions = rootDisplayMode === "top_10" ? 10 : 5;
      const frecencyPool = unpinnedAll.filter(
        (i) => i.frecencyScore > 0 || i.hitCount > 0
      );
      const suggestions = (
        frecencyPool.length > 0 ? frecencyPool : unpinnedAll
      ).slice(0, maxSuggestions);
      pushSection("Suggestions", suggestions);

      if (rootDisplayMode === "all") {
        const suggestedIds = new Set(suggestions.map((i) => i.id));
        const rest = unpinnedAll.filter((i) => !suggestedIds.has(i.id));
        pushSection(
          "Commands",
          rest.filter((i) => i.kind === "command" || i.kind === "quicklink")
        );
        pushSection(
          "Applications",
          rest.filter((i) => i.kind !== "command" && i.kind !== "quicklink")
        );
      }
    }
    return { sections: builtSections, orderedItems: flat };
  }, [hasTopBanner, items, query, rootDisplayMode]);

  const totalCount = (hasTopBanner ? 1 : 0) + orderedItems.length;

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusNonce]);

  useEffect(() => {
    setSelectedIndex(0);
    setActionsOpen(false);
  }, [query, hasTopBanner, orderedItems.length]);

  useEffect(() => {
    const container = listRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>('[aria-selected="true"]');
    activeEl?.scrollIntoView?.({ block: "nearest" });
    if (selectedIndex === 0) {
      container.scrollTop = 0;
    }
  }, [selectedIndex]);

  const selectedIsCalc = calculator !== null && selectedIndex === 0;
  const selectedIsReminder = topBannerIsReminder && selectedIndex === 0;
  const selectedItem = useMemo(() => {
    if (selectedIsCalc || selectedIsReminder) return null;
    const itemIdx = hasTopBanner ? selectedIndex - 1 : selectedIndex;
    return orderedItems[itemIdx] ?? null;
  }, [hasTopBanner, orderedItems, selectedIndex, selectedIsCalc, selectedIsReminder]);

  const activeArgSpecs = useMemo(() => {
    if (!selectedItem) return null;
    return INLINE_COMMAND_ARGS[selectedItem.id] ?? null;
  }, [selectedItem]);

  useEffect(() => {
    setArgValues({});
    setArgErrorKey(null);
  }, [selectedItem?.id]);

  const submitInlineCommand = useCallback(async () => {
    if (!selectedItem || !activeArgSpecs || !onExecuteInlineCommand) return;
    for (let i = 0; i < activeArgSpecs.length; i += 1) {
      const spec = activeArgSpecs[i];
      if (spec.required && !(argValues[spec.key] ?? "").trim()) {
        setArgErrorKey(spec.key);
        argInputRefs.current[i]?.focus();
        return;
      }
    }
    setArgErrorKey(null);
    await onExecuteInlineCommand(selectedItem, argValues);
    setArgValues({});
    inputRef.current?.focus();
  }, [activeArgSpecs, argValues, onExecuteInlineCommand, selectedItem]);

  const actions = useMemo<PaletteAction[]>(() => {
    if (selectedIsCalc && calculator) {
      const canContinue =
        calculator.kindLabel !== "Color" &&
        calculator.kindLabel !== "UUID v4" &&
        calculator.kindLabel !== "Password" &&
        calculator.kindLabel !== "SHA-256" &&
        /^-?(\d|0x|0b|0o)/i.test(calculator.copyValue.trim());

      const list: PaletteAction[] = [
        {
          id: "copy-result",
          label: `Copy Result (${calculator.copyValue})`,
          shortcut: "Enter",
          onTrigger: () => onCopyCalc(calculator.copyValue),
        },
        {
          id: "paste-result",
          label: "Paste to Active App",
          shortcut: "Ctrl+Enter",
          onTrigger: () => (onPasteCalc ?? onCopyCalc)(calculator.copyValue),
        },
      ];

      if (calculator.result !== calculator.copyValue) {
        list.push({
          id: "copy-formatted",
          section: "Copy Formats",
          label: `Copy Formatted (${calculator.result})`,
          onTrigger: () => onCopyCalc(calculator.result),
        });
      }

      list.push({
        id: "copy-expression-result",
        section: "Copy Formats",
        label: "Copy Expression & Result",
        onTrigger: () => onCopyCalc(`${calculator.input} = ${calculator.result}`),
      });

      if (calculator.kindLabel === "Color" && calculator.secondary) {
        const secondaryVal = calculator.secondary;
        list.push({
          id: "copy-secondary-color",
          section: "Copy Formats",
          label: `Copy Secondary (${secondaryVal})`,
          onTrigger: () => onCopyCalc(secondaryVal),
        });
      }

      if (canContinue) {
        const nextQuery = `${calculator.copyValue} `;
        list.push({
          id: "continue-calculating",
          section: "Calculator",
          label: "Continue Calculating",
          onTrigger: () => {
            onQueryChange(nextQuery);
            window.setTimeout(() => inputRef.current?.focus(), 0);
          },
        });
      }

      return list;
    }
    if (!selectedItem) return [];
    if (
      selectedItem.kind === "command" ||
      selectedItem.kind === "web" ||
      selectedItem.kind === "quicklink"
    ) {
      const list: PaletteAction[] = [
        {
          id: "run-command",
          label:
            selectedItem.kind === "web"
              ? "Search in Browser"
              : selectedItem.kind === "quicklink"
                ? "Open Quicklink"
                : "Run Command",
          shortcut: "Enter",
          onTrigger: () => triggerItem(selectedItem, "open"),
        },
      ];
      if (selectedItem.kind === "quicklink") {
        list.push({
          id: "copy-url",
          label: "Copy URL",
          onTrigger: () => onCopyPath(selectedItem.launchTarget),
        });
      }
      if (selectedItem.kind === "command" || selectedItem.kind === "quicklink") {
        list.push({
          id: "pin",
          section: "Configure",
          label: selectedItem.isPinned
            ? selectedItem.kind === "quicklink"
              ? "Unpin Quicklink"
              : "Unpin Command"
            : "Pin to Top",
          onTrigger: () => onTogglePinApp(selectedItem),
        });
      }
      if (
        (selectedItem.kind === "command" || selectedItem.kind === "quicklink") &&
        onSetAlias
      ) {
        list.push({
          id: "set-alias",
          section: "Configure",
          label: selectedItem.alias
            ? `Edit Alias (${selectedItem.alias})`
            : "Set Alias",
          onTrigger: () => {
            setAliasDraft(selectedItem.alias ?? "");
            setAliasDialogItem(selectedItem);
          },
        });
      }
      if (selectedItem.kind === "quicklink" && onDeleteQuicklink) {
        list.push({
          id: "delete-quicklink",
          section: "Danger",
          label: "Delete Quicklink",
          danger: true,
          onTrigger: () => {
            void onDeleteQuicklink(selectedItem);
          },
        });
      }
      return list;
    }
    const list: PaletteAction[] = [
      {
        id: "open",
        label: "Open Application",
        shortcut: "Enter",
        onTrigger: () => onExecuteItem(selectedItem, "open"),
      },
      {
        id: "run-admin",
        label: "Run as Administrator",
        onTrigger: () => onExecuteItem(selectedItem, "runAsAdmin"),
      },
    ];
    if (selectedItem.execPath && !selectedItem.execPath.startsWith("shell:")) {
      list.push(
        {
          id: "reveal",
          label: "Open Containing Folder",
          onTrigger: () => onExecuteItem(selectedItem, "revealInFolder"),
        },
        {
          id: "copy-path",
          label: "Copy Path",
          onTrigger: () => onCopyPath(selectedItem.execPath),
        }
      );
    }
    list.push({
      id: "pin",
      section: "Configure",
      label: selectedItem.isPinned ? "Unpin Application" : "Pin to Top",
      onTrigger: () => onTogglePinApp(selectedItem),
    });
    if (onSetAlias) {
      list.push({
        id: "set-alias",
        section: "Configure",
        label: selectedItem.alias
          ? `Edit Alias (${selectedItem.alias})`
          : "Set Alias",
        onTrigger: () => {
          setAliasDraft(selectedItem.alias ?? "");
          setAliasDialogItem(selectedItem);
        },
      });
    }
    return list;
  }, [
    calculator,
    onCopyCalc,
    onCopyPath,
    onDeleteQuicklink,
    onExecuteItem,
    onPasteCalc,
    onQueryChange,
    onSetAlias,
    onTogglePinApp,
    selectedIsCalc,
    selectedItem,
    triggerItem,
  ]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (actionsOpen || pendingConfirmItem || aliasDialogItem) return;

    if (e.ctrlKey && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (actions.length > 0) {
        setActionsOpen(true);
      }
      return;
    }

    if (e.key === "Tab" && !e.shiftKey && activeArgSpecs && activeArgSpecs.length > 0) {
      e.preventDefault();
      argInputRefs.current[0]?.focus();
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (totalCount > 0) {
        setSelectedIndex((prev) => (prev + 1) % totalCount);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (totalCount > 0) {
        setSelectedIndex((prev) => (prev - 1 + totalCount) % totalCount);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (selectedIsCalc && calculator) {
        if (e.ctrlKey && onPasteCalc) {
          onPasteCalc(calculator.copyValue);
        } else {
          onCopyCalc(calculator.copyValue);
        }
      } else if (selectedIsReminder && effectiveReminder && onStartReminder) {
        onStartReminder(effectiveReminder.title, effectiveReminder.durationSecs);
      } else if (selectedItem && activeArgSpecs && onExecuteInlineCommand) {
        void submitInlineCommand();
      } else if (selectedItem) {
        triggerItem(selectedItem, "open");
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      if (query) {
        onQueryChange("");
      } else {
        onEscapeHide();
      }
    }
  };

  const isMinimalEmpty =
    rootDisplayMode === "search_bar_only" && query.trim().length === 0;
  const nearestReminder = activeReminders[0] ?? null;
  const nearestRemaining = nearestReminder
    ? Math.max(0, nearestReminder.endsAt - (nowSecs ?? Math.floor(Date.now() / 1000)))
    : 0;

  return (
    <>
      <div className="search-bar">
        <Search size={18} color="var(--text-muted)" />
        <input
          ref={inputRef}
          className="search-input"
          placeholder="Search apps, commands, math, units, or timer 10m..."
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={handleKeyDown}
          aria-label="Search launcher"
          autoFocus
        />
        {activeArgSpecs && !isMinimalEmpty && (
          <div className="inline-args-row" data-testid="inline-args-row">
            {activeArgSpecs.map((spec, idx) => (
              <input
                key={spec.key}
                ref={(el) => {
                  argInputRefs.current[idx] = el;
                }}
                type="text"
                className={`inline-arg-pill${argErrorKey === spec.key ? " error" : ""}`}
                aria-label={spec.placeholder}
                placeholder={spec.placeholder}
                value={argValues[spec.key] ?? ""}
                onChange={(e) => {
                  const val = e.target.value;
                  setArgValues((prev) => ({ ...prev, [spec.key]: val }));
                  if (argErrorKey === spec.key && val.trim()) {
                    setArgErrorKey(null);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Tab" && !e.shiftKey) {
                    if (idx + 1 < activeArgSpecs.length) {
                      e.preventDefault();
                      argInputRefs.current[idx + 1]?.focus();
                    }
                  } else if (e.key === "Tab" && e.shiftKey) {
                    e.preventDefault();
                    if (idx > 0) {
                      argInputRefs.current[idx - 1]?.focus();
                    } else {
                      inputRef.current?.focus();
                    }
                  } else if (
                    e.key === "Backspace" &&
                    (argValues[spec.key] ?? "").length === 0
                  ) {
                    e.preventDefault();
                    if (idx > 0) {
                      argInputRefs.current[idx - 1]?.focus();
                    } else {
                      inputRef.current?.focus();
                    }
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    void submitInlineCommand();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    setArgValues({});
                    setArgErrorKey(null);
                    inputRef.current?.focus();
                  }
                }}
              />
            ))}
          </div>
        )}
        {statusMessage ? (
          <span className="pill">{statusMessage}</span>
        ) : (
          isMinimalEmpty && (
            <>
              {focusTimer && focusTimer.phase !== "idle" && (
                <span
                  className={`pill focus-inline-pill${focusTimer.isRunning ? "" : " paused"}`}
                  data-testid="searchbar-focus-status"
                >
                  <Timer size={11} />
                  {formatFocusPhase(focusTimer.phase)} · {formatFocusClock(focusTimer.remainingSecs)}
                  {focusTimer.isRunning ? "" : " (Paused)"}
                </span>
              )}
              {nearestReminder && (
                <span className="pill reminder-pill" data-testid="active-reminder-pill">
                  <AlarmClock size={11} />
                  {formatReminderClock(nearestRemaining)} · {nearestReminder.title}
                </span>
              )}
            </>
          )
        )}
      </div>

      {!isMinimalEmpty && (
        <div ref={listRef} className="main-scroll" role="listbox" aria-label="Launcher results">
          {calculator && (
            <CalculatorBanner
              calc={calculator}
              selected={selectedIsCalc}
              onSelect={() => setSelectedIndex(0)}
              onCopy={() => onCopyCalc(calculator.copyValue)}
            />
          )}

          {topBannerIsReminder && effectiveReminder && (
            <div
              role="option"
              aria-selected={selectedIsReminder}
              data-testid="reminder-banner"
              className={`reminder-banner${selectedIsReminder ? " selected" : ""}`}
              onMouseMove={() => {
                if (selectedIndex !== 0) setSelectedIndex(0);
              }}
              onClick={() =>
                onStartReminder?.(effectiveReminder.title, effectiveReminder.durationSecs)
              }
            >
              <div className="item-icon reminder-banner-icon">
                <AlarmClock size={16} />
              </div>
              <div className="reminder-banner-main">
                <span className="reminder-banner-title">
                  Set Reminder: {effectiveReminder.formattedDuration} — {effectiveReminder.title}
                </span>
                <span className="reminder-banner-sub">
                  Runs in background without affecting Pomodoro stats
                </span>
              </div>
              <span className="pill">Enter to Start</span>
            </div>
          )}

          {sections.length > 0 ? (
            sections.map((section) => (
              <div key={section.label}>
                <div className="section-label">
                  <span>{section.label}</span>
                  <span className="section-count">{section.rows.length}</span>
                </div>
                {section.rows.map(({ item, rowIdx }) => {
                  const isSelected = selectedIndex === rowIdx;
                  return (
                    <div
                      key={item.id}
                      role="option"
                      aria-selected={isSelected}
                      className={`result-row ${isSelected ? "selected" : ""}`}
                      onMouseMove={() => {
                        if (selectedIndex !== rowIdx) setSelectedIndex(rowIdx);
                      }}
                      onClick={() => {
                        if (INLINE_COMMAND_ARGS[item.id] && onExecuteInlineCommand) {
                          setSelectedIndex(rowIdx);
                          setArgErrorKey(null);
                          window.setTimeout(() => argInputRefs.current[0]?.focus(), 0);
                        } else {
                          triggerItem(item, "open");
                        }
                      }}
                    >
                      {renderItemIcon(item)}
                      <div className="item-main">
                        <span className="item-name">{item.name}</span>
                        {(item.kind === "command" || item.kind === "web") && (
                          <span className="item-subtitle">{item.subtitle}</span>
                        )}
                      </div>
                      <div className="item-badges">
                        {item.alias && (
                          <span className="alias-badge" title={`Alias: ${item.alias}`}>
                            {item.alias}
                          </span>
                        )}
                        {item.isPinned && (
                          <span
                            title="Pinned"
                            style={{ display: "inline-flex", color: "var(--text-muted)" }}
                          >
                            <Pin size={11} />
                          </span>
                        )}
                        <span className="item-kind-label">
                          {item.kind === "quicklink"
                            ? "Quicklink"
                            : item.kind === "command" || item.kind === "web"
                              ? "Command"
                              : "Application"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))
          ) : (
            !calculator &&
            query.trim().length > 0 && (
              <div className="empty-state">
                No matching apps or commands for "{query}"
              </div>
            )
          )}
        </div>
      )}

      {actionsOpen && (
        <ActionPanel actions={actions} onClose={() => setActionsOpen(false)} />
      )}

      {pendingConfirmItem && CONFIRM_COMMANDS[pendingConfirmItem.id] && (
        <div
          className="confirm-backdrop"
          onClick={() => {
            setPendingConfirmItem(null);
            inputRef.current?.focus();
          }}
        >
          <div
            className="confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-title"
            aria-describedby="confirm-dialog-desc"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="confirm-header">
              <span className="confirm-icon" aria-hidden="true">
                <AlertTriangle size={18} />
              </span>
              <div>
                <h3 id="confirm-dialog-title" className="confirm-title">
                  {CONFIRM_COMMANDS[pendingConfirmItem.id].title}
                </h3>
                <p id="confirm-dialog-desc" className="confirm-desc">
                  {CONFIRM_COMMANDS[pendingConfirmItem.id].description}
                </p>
              </div>
            </div>
            <div className="confirm-actions">
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setPendingConfirmItem(null);
                  inputRef.current?.focus();
                }}
              >
                Cancel <kbd>Esc</kbd>
              </button>
              <button
                type="button"
                className="icon-btn danger-solid"
                onClick={() => {
                  const target = pendingConfirmItem;
                  setPendingConfirmItem(null);
                  onExecuteItem(target, "open");
                }}
              >
                {CONFIRM_COMMANDS[pendingConfirmItem.id].confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {aliasDialogItem && (
        <div
          className="confirm-backdrop"
          onClick={() => {
            setAliasDialogItem(null);
            inputRef.current?.focus();
          }}
        >
          <form
            className="confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="alias-dialog-title"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              const target = aliasDialogItem;
              setAliasDialogItem(null);
              void Promise.resolve(onSetAlias?.(target, aliasDraft)).finally(() => {
                inputRef.current?.focus();
              });
            }}
          >
            <div>
              <h3 id="alias-dialog-title" className="confirm-title">
                Alias for "{aliasDialogItem.name}"
              </h3>
              <p className="confirm-desc">
                Type a short keyword to trigger this item immediately. Leave blank to clear.
              </p>
            </div>
            <input
              ref={aliasInputRef}
              className="setting-input"
              aria-label="Item alias"
              maxLength={24}
              placeholder="e.g. cb, vs, note (blank to clear)"
              value={aliasDraft}
              onChange={(e) => setAliasDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  setAliasDialogItem(null);
                  inputRef.current?.focus();
                }
              }}
            />
            <div className="confirm-actions">
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setAliasDialogItem(null);
                  inputRef.current?.focus();
                }}
              >
                Cancel <kbd>Esc</kbd>
              </button>
              <button type="submit" className="icon-btn primary">
                Save Alias
              </button>
            </div>
          </form>
        </div>
      )}

      {!isMinimalEmpty && (
        <div className="footer-bar">
          <span className="footer-brand">
            {focusTimer && focusTimer.phase !== "idle" && !statusMessage ? (
              <>
                <span className="footer-brand-icon">
                  <Timer size={11} />
                </span>
                <span className="footer-focus-text" data-testid="footer-focus-status">
                  {formatFocusPhase(focusTimer.phase)} ·{" "}
                  {formatFocusClock(focusTimer.remainingSecs)}
                  {focusTimer.isRunning ? "" : " (Paused)"}
                </span>
              </>
            ) : (
              <>
                <SuperCommandMiniLogo testId="footer-mini-logo" />
                {statusMessage && <span className="pill">{statusMessage}</span>}
              </>
            )}
            {nearestReminder && (
              <span className="pill reminder-pill" data-testid="active-reminder-pill">
                <AlarmClock size={11} />
                <span>
                  {formatReminderClock(nearestRemaining)} · {nearestReminder.title}
                </span>
                {onCancelReminder && (
                  <button
                    type="button"
                    className="reminder-cancel-btn"
                    aria-label={`Cancel reminder ${nearestReminder.title}`}
                    title="Cancel reminder"
                    onClick={() => onCancelReminder(nearestReminder.id)}
                  >
                    <X size={10} />
                  </button>
                )}
              </span>
            )}
          </span>
          <div className="footer-hints">
            <span className="hint-item" data-testid="footer-primary-action">
              {selectedIsCalc
                ? "Copy Answer"
                : selectedIsReminder
                  ? "Start Reminder"
                  : selectedItem?.kind === "quicklink"
                    ? "Open Quicklink"
                    : selectedItem?.kind === "app"
                      ? "Open Application"
                      : "Open Command"}{" "}
              <kbd>↵</kbd>
            </span>
            {selectedIsCalc && (
              <>
                <span className="footer-sep" aria-hidden="true">
                  |
                </span>
                <span className="hint-item">
                  Paste <kbd>Ctrl</kbd> <kbd>↵</kbd>
                </span>
              </>
            )}
            <span className="footer-sep" aria-hidden="true">
              |
            </span>
            <button
              type="button"
              className="hint-item footer-actions-btn"
              onClick={() => {
                if (actions.length > 0) setActionsOpen((o) => !o);
              }}
            >
              Actions <kbd>Ctrl</kbd> <kbd>K</kbd>
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function getCommandCategoryClass(item: SearchResultItem): string {
  if (item.kind === "quicklink" || item.kind === "web") {
    return "cat-links";
  }
  const id = item.id;
  if (
    id.startsWith("builtin:sys-") ||
    id.startsWith("builtin:win-") ||
    id === "builtin:kill-app" ||
    id === "builtin:switch-window" ||
    id === "builtin:system-info"
  ) {
    return "cat-system";
  }
  if (
    id === "builtin:clipboard-history" ||
    id === "builtin:quick-notes" ||
    id === "builtin:create-note"
  ) {
    return "cat-notes";
  }
  if (
    id === "builtin:tasks" ||
    id === "builtin:create-task" ||
    id === "builtin:snippets" ||
    id === "builtin:create-snippet"
  ) {
    return "cat-tasks";
  }
  if (id === "builtin:focus-timer" || id === "builtin:create-reminder") {
    return "cat-focus";
  }
  if (id === "builtin:create-quicklink") {
    return "cat-links";
  }
  return "cat-tools";
}

function AppItemIcon({ appId, name }: { appId: string; name: string }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSrc(null);
    void api.getAppIcon(appId).then((url) => {
      if (!cancelled) {
        setSrc(url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [appId]);

  if (src) {
    return <img className="app-icon-img" src={src} alt={name} draggable={false} />;
  }
  return (
    <div className="item-icon cat-tools">
      <AppWindow size={12} />
    </div>
  );
}

function renderItemIcon(item: SearchResultItem) {
  if (item.kind === "web") {
    return (
      <div className="item-icon cat-links">
        <Globe size={12} />
      </div>
    );
  }
  if (item.kind === "quicklink") {
    return (
      <div className="item-icon cat-links">
        <Link2 size={12} />
      </div>
    );
  }
  if (item.kind === "command") {
    let icon = <Terminal size={12} />;
    if (item.id === "builtin:search-files") icon = <FolderSearch size={12} />;
    else if (item.id === "builtin:search-emoji") icon = <Smile size={12} />;
    else if (item.id === "builtin:kill-app") icon = <XCircle size={12} />;
    else if (item.id === "builtin:switch-window") icon = <Layers size={12} />;
    else if (item.id === "builtin:system-info") icon = <Cpu size={12} />;
    else if (item.id === "builtin:clipboard-history") icon = <ClipboardList size={12} />;
    else if (item.id === "builtin:quick-notes") icon = <StickyNote size={12} />;
    else if (item.id === "builtin:snippets") icon = <FileCode2 size={12} />;
    else if (item.id === "builtin:tasks") icon = <CheckSquare size={12} />;
    else if (item.id === "builtin:create-task") icon = <PlusCircle size={12} />;
    else if (item.id === "builtin:create-note") icon = <PlusCircle size={12} />;
    else if (item.id === "builtin:create-snippet") icon = <PlusCircle size={12} />;
    else if (item.id === "builtin:create-reminder") icon = <AlarmClock size={12} />;
    else if (item.id === "builtin:create-quicklink") icon = <Link2 size={12} />;
    else if (item.id === "builtin:focus-timer") icon = <Timer size={12} />;
    else if (item.id === "builtin:color-picker") icon = <Pipette size={12} />;
    else if (item.id === "builtin:refresh-apps") icon = <RefreshCw size={12} />;
    else if (item.id === "builtin:help") icon = <HelpCircle size={12} />;
    else if (item.id === "builtin:settings") icon = <Settings size={12} />;
    else if (item.id in SYSTEM_COMMAND_ICONS) {
      const SysIcon = SYSTEM_COMMAND_ICONS[item.id];
      icon = <SysIcon size={12} />;
    }
    return <div className={`item-icon ${getCommandCategoryClass(item)}`}>{icon}</div>;
  }
  return <AppItemIcon appId={item.id} name={item.name} />;
}
