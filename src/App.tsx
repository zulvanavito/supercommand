import { useCallback, useEffect, useRef, useState } from "react";
import { AlarmClock } from "lucide-react";
import { api } from "./api/tauri";
import { CommandPalette } from "./components/CommandPalette";
import { applyAppearanceTheme } from "./theme";
import type {
  AppSettings,
  ClipboardEntry,
  FocusCyclePreset,
  FocusTimerStatus,
  LaunchActionKind,
  LauncherView,
  PickedColor,
  QuickReminder,
  ReminderFiredEvent,
  RootSearchResponse,
  SearchResultItem,
  TaskPriority,
} from "./types";
import { ClipboardView } from "./views/ClipboardView";
import {
  ColorPickerView,
  getColorValueForFormat,
} from "./views/ColorPickerView";
import { EmojiView } from "./views/EmojiView";
import { FileSearchView } from "./views/FileSearchView";
import { FocusView } from "./views/FocusView";
import { HelpView } from "./views/HelpView";
import { NotesView } from "./views/NotesView";
import { ProcessView } from "./views/ProcessView";
import { DEFAULT_SETTINGS, SettingsView } from "./views/SettingsView";
import { SnippetsView } from "./views/SnippetsView";
import { SystemInfoView } from "./views/SystemInfoView";
import { TasksView } from "./views/TasksView";
import { WindowSwitcherView } from "./views/WindowSwitcherView";

function parseInlineDurationSecs(raw: string): number | null {
  const tokens = raw.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return null;
  const unitMult = (u: string): number | null => {
    switch (u.toLowerCase()) {
      case "s":
      case "sec":
      case "secs":
      case "second":
      case "seconds":
      case "detik":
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
  let idx = 0;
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
    } else if (/^\d+$/.test(tok) && tokens.length === 1) {
      total = Number(tok) * 60;
      found = true;
      break;
    } else {
      break;
    }
  }
  if (!found || total <= 0) return null;
  return Math.min(86_400, Math.max(1, total));
}

function formatLocalDateOffset(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseTaskMetaArg(raw: string): {
  priority: TaskPriority;
  dueDate: string | null;
} {
  let priority: TaskPriority = "none";
  const dueTokens: string[] = [];
  for (const part of raw.trim().split(/\s+/).filter(Boolean)) {
    const low = part.toLowerCase();
    if (
      low === "urgent" ||
      low === "high" ||
      low === "medium" ||
      low === "low" ||
      low === "none"
    ) {
      priority = low;
    } else if (low === "today") {
      dueTokens.push(formatLocalDateOffset(0));
    } else if (low === "tomorrow") {
      dueTokens.push(formatLocalDateOffset(1));
    } else {
      dueTokens.push(part);
    }
  }
  return {
    priority,
    dueDate: dueTokens.length > 0 ? dueTokens.join(" ") : null,
  };
}

export function App() {
  const [view, setView] = useState<LauncherView>("root");
  const [query, setQuery] = useState("");
  const [rootData, setRootData] = useState<RootSearchResponse>({
    calculator: null,
    items: [],
  });
  const [clipQuery, setClipQuery] = useState("");
  const [clipItems, setClipItems] = useState<ClipboardEntry[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [activeHotkey, setActiveHotkey] = useState<string>("Alt+Space");
  const [hotkeyWarning, setHotkeyWarning] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [focusTimer, setFocusTimer] = useState<FocusTimerStatus | null>(null);
  const [focusCycles, setFocusCycles] = useState<FocusCyclePreset[]>([]);
  const [pickedColor, setPickedColor] = useState<PickedColor | null>(null);
  const [colorHistory, setColorHistory] = useState<PickedColor[]>([]);
  const [activeReminders, setActiveReminders] = useState<QuickReminder[]>([]);
  const [firedReminders, setFiredReminders] = useState<ReminderFiredEvent[]>([]);
  const [nowSecs, setNowSecs] = useState(() => Math.floor(Date.now() / 1000));
  const [focusNonce, setFocusNonce] = useState(0);

  const queryRef = useRef(query);
  const clipQueryRef = useRef(clipQuery);
  const viewRef = useRef(view);
  const settingsRef = useRef(settings);
  const committedSettingsRef = useRef(settings);
  const patchSeqRef = useRef(0);
  const committedSeqRef = useRef(0);
  const focusSyncedCycleRef = useRef<string | null>(null);
  const statusTimerRef = useRef<number | null>(null);
  const fxSyncInFlightRef = useRef(false);
  queryRef.current = query;
  clipQueryRef.current = clipQuery;
  viewRef.current = view;

  const isCompactBar =
    view === "root" &&
    settings.rootDisplayMode === "search_bar_only" &&
    query.trim().length === 0;

  useEffect(() => {
    void api.setLauncherCompact(isCompactBar).catch(() => {});
  }, [isCompactBar]);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current !== null) {
        window.clearTimeout(statusTimerRef.current);
        statusTimerRef.current = null;
      }
    };
  }, []);

  const flashStatus = useCallback((msg: string) => {
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
    }
    setStatusMessage(msg);
    statusTimerRef.current = window.setTimeout(() => {
      statusTimerRef.current = null;
      setStatusMessage((curr) => (curr === msg ? null : curr));
    }, 2200);
  }, []);

  const loadRoot = useCallback(async (q: string) => {
    try {
      const res = await api.searchRoot(q);
      setRootData(res);
    } catch (err) {
      flashStatus(String(err));
    }
  }, [flashStatus]);

  const loadClipboard = useCallback(async (q: string) => {
    try {
      const rows = await api.listClipboardItems(q);
      setClipItems(rows);
    } catch (err) {
      flashStatus(String(err));
    }
  }, [flashStatus]);

  const loadFocusCycles = useCallback(async () => {
    try {
      const rows = await api.listFocusCycles();
      setFocusCycles(rows);
    } catch {
      // Keep existing cycles if fetch fails.
    }
  }, []);

  const handleFocusStatusChange = useCallback((next: FocusTimerStatus) => {
    setFocusTimer(next);
    const nextCycleId = next.cycleId?.trim();
    if (!nextCycleId) return;
    focusSyncedCycleRef.current = nextCycleId;
    if (nextCycleId !== settingsRef.current.activeFocusCycleId) {
      settingsRef.current = {
        ...settingsRef.current,
        activeFocusCycleId: nextCycleId,
      };
      committedSettingsRef.current = {
        ...committedSettingsRef.current,
        activeFocusCycleId: nextCycleId,
      };
      setSettings((prev) =>
        prev.activeFocusCycleId === nextCycleId
          ? prev
          : { ...prev, activeFocusCycleId: nextCycleId }
      );
    }
  }, []);

  const commitSettingsResponse = useCallback(
    (seq: number, sentCycleId: string, saved: AppSettings) => {
      const currentCycleId = settingsRef.current.activeFocusCycleId;
      const resolved =
        currentCycleId !== sentCycleId
          ? { ...saved, activeFocusCycleId: currentCycleId }
          : saved;
      if (seq > committedSeqRef.current) {
        committedSeqRef.current = seq;
        committedSettingsRef.current = resolved;
      }
      if (seq !== patchSeqRef.current) return;
      settingsRef.current = resolved;
      setSettings(resolved);
    },
    []
  );

  const patchSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      const seq = ++patchSeqRef.current;
      const next = { ...settingsRef.current, ...patch };
      const sentCycleId = next.activeFocusCycleId;
      settingsRef.current = next;
      setSettings(next);

      void api
        .updateSettings(next)
        .then((saved) => {
          commitSettingsResponse(seq, sentCycleId, saved);
        })
        .catch((err) => {
          if (seq !== patchSeqRef.current) return;
          const rollback = committedSettingsRef.current;
          settingsRef.current = rollback;
          setSettings(rollback);
          flashStatus(err ? String(err) : "Failed to save settings");
        });
    },
    [commitSettingsResponse, flashStatus]
  );

  useEffect(() => {
    applyAppearanceTheme(settings.accentColor, settings.backgroundColor, {
      fontFamily: settings.fontFamily,
      fontSize: settings.fontSize,
      monoFontFamily: settings.monoFontFamily,
      uiDensity: settings.uiDensity,
    });
  }, [
    settings.accentColor,
    settings.backgroundColor,
    settings.fontFamily,
    settings.fontSize,
    settings.monoFontFamily,
    settings.uiDensity,
  ]);

  useEffect(() => {
    void loadRoot(query);
  }, [query, loadRoot]);

  useEffect(() => {
    if (view === "clipboard") {
      void loadClipboard(clipQuery);
    }
  }, [view, clipQuery, loadClipboard]);

  useEffect(() => {
    let active = true;
    void api.getSettings().then((s) => {
      if (!active || patchSeqRef.current !== 0) return;
      const syncedCycleId = focusSyncedCycleRef.current;
      const resolved =
        syncedCycleId && syncedCycleId !== s.activeFocusCycleId
          ? { ...s, activeFocusCycleId: syncedCycleId }
          : s;
      committedSettingsRef.current = resolved;
      settingsRef.current = resolved;
      setSettings(resolved);
    }).catch(() => {});

    void api.getHotkeyStatus().then((st) => {
      if (active) {
        setActiveHotkey(st.activeHotkey);
        setHotkeyWarning(st.warning);
      }
    }).catch(() => {});

    void api.getFocusTimer().then((st) => {
      if (active) setFocusTimer(st);
    }).catch(() => {});

    void api.listFocusCycles().then((rows) => {
      if (active) setFocusCycles(rows);
    }).catch(() => {});

    void api.getColorHistory().then((rows) => {
      if (active) {
        setColorHistory(rows);
        if (rows.length > 0) {
          setPickedColor((prev) => prev ?? rows[0]);
        }
      }
    }).catch(() => {});

    void api.listQuickReminders().then((rows) => {
      if (active) {
        setActiveReminders(rows);
      }
    }).catch(() => {});

    const syncFxIfStale = async () => {
      if (fxSyncInFlightRef.current) return;
      fxSyncInFlightRef.current = true;
      try {
        const updatedAt = await api.getFxUpdatedAt();
        const nowSecs = Math.floor(Date.now() / 1000);
        if (updatedAt !== null && nowSecs - updatedAt <= 6 * 3600) {
          return;
        }
        const res = await fetch("https://open.er-api.com/v6/latest/USD");
        if (!res.ok) return;
        const data = (await res.json()) as { rates?: unknown };
        if (
          data?.rates &&
          typeof data.rates === "object" &&
          !Array.isArray(data.rates)
        ) {
          await api.saveFxRates(data.rates as Record<string, number>);
          if (active && queryRef.current.trim()) {
            void loadRoot(queryRef.current);
          }
        }
      } catch {
        // Offline or network failures silently keep cached/default FX rates.
      } finally {
        fxSyncInFlightRef.current = false;
      }
    };

    void syncFxIfStale();

    const cleanups: Array<() => void> = [];
    const register = (promise: Promise<() => void>) => {
      void promise
        .then((unlisten) => {
          if (active) {
            cleanups.push(unlisten);
          } else {
            unlisten();
          }
        })
        .catch(() => {});
    };

    register(
      api.onLauncherShown((targetView) => {
        if (targetView === "clipboard") {
          setClipQuery("");
          setView("clipboard");
          setFocusNonce((n) => n + 1);
          void loadClipboard("");
          return;
        }
        if (targetView === "focus") {
          setView("focus");
          setFocusNonce((n) => n + 1);
          void loadFocusCycles();
          return;
        }
        if (targetView === "color") {
          setView("color");
          setFocusNonce((n) => n + 1);
          void api
            .getColorHistory()
            .then((rows) => {
              setColorHistory(rows);
              if (rows.length > 0) setPickedColor(rows[0]);
            })
            .catch(() => {});
          return;
        }
        setView("root");
        setFocusNonce((n) => n + 1);
        void loadRoot(queryRef.current);
        void syncFxIfStale();
      })
    );

    register(
      api.onFocusTimerUpdated((next) => {
        handleFocusStatusChange(next);
      })
    );

    register(
      api.onClipboardUpdated(() => {
        if (viewRef.current === "clipboard") {
          void loadClipboard(clipQueryRef.current);
        }
      })
    );

    register(
      api.onAppsReindexed((count) => {
        flashStatus(`Indexed ${count} apps`);
        void loadRoot(queryRef.current);
      })
    );

    register(
      api.onRemindersUpdated((rows) => {
        setActiveReminders(rows);
      })
    );

    register(
      api.onReminderFired((ev) => {
        setFiredReminders((prev) =>
          prev.some((r) => r.id === ev.id) ? prev : [...prev, ev]
        );
      })
    );

    return () => {
      active = false;
      for (const fn of cleanups) fn();
    };
  }, [flashStatus, handleFocusStatusChange, loadClipboard, loadRoot]);

  const handlePickColor = useCallback(async () => {
    try {
      const picked = await api.pickScreenColor();
      if (picked) {
        setPickedColor(picked);
        setColorHistory((prev) =>
          [picked, ...prev.filter((c) => c.hex !== picked.hex)].slice(0, 20)
        );
        setView("color");
        const copiedVal = getColorValueForFormat(
          picked,
          settingsRef.current.colorPickerFormat
        );
        flashStatus(`Copied ${copiedVal}`);
      }
    } catch (err) {
      flashStatus(String(err));
    }
  }, [flashStatus]);

  const handleExecuteItem = async (
    item: SearchResultItem,
    action: LaunchActionKind
  ) => {
    if (item.kind === "web") {
      await api.openExternalUrl(item.launchTarget);
      setQuery("");
      return;
    }
    if (item.id === "builtin:search-files") {
      await api.launchAppItem(item.id, "open").catch(() => {});
      setView("files");
      return;
    }
    if (item.id === "builtin:search-emoji") {
      await api.launchAppItem(item.id, "open").catch(() => {});
      setView("emoji");
      return;
    }
    if (item.id === "builtin:kill-app") {
      await api.launchAppItem(item.id, "open").catch(() => {});
      setView("processes");
      return;
    }
    if (item.id === "builtin:switch-window") {
      await api.launchAppItem(item.id, "open").catch(() => {});
      setView("windows");
      return;
    }
    if (item.id === "builtin:system-info") {
      await api.launchAppItem(item.id, "open").catch(() => {});
      setView("system-info");
      return;
    }
    if (item.id === "builtin:clipboard-history") {
      await api.launchAppItem(item.id, "open").catch(() => {});
      setClipQuery("");
      setView("clipboard");
      return;
    }
    if (item.id === "builtin:quick-notes") {
      await api.launchAppItem(item.id, "open").catch(() => {});
      setView("notes");
      return;
    }
    if (item.id === "builtin:snippets") {
      await api.launchAppItem(item.id, "open").catch(() => {});
      setView("snippets");
      return;
    }
    if (item.id === "builtin:tasks") {
      await api.launchAppItem(item.id, "open").catch(() => {});
      setView("tasks");
      return;
    }
    if (item.id === "builtin:focus-timer") {
      await api.launchAppItem(item.id, "open").catch(() => {});
      setView("focus");
      return;
    }
    if (item.id === "builtin:color-picker") {
      await api.launchAppItem(item.id, "open").catch(() => {});
      await handlePickColor();
      return;
    }
    if (item.id === "builtin:help") {
      await api.launchAppItem(item.id, "open").catch(() => {});
      setView("help");
      return;
    }
    if (item.id === "builtin:settings") {
      await api.launchAppItem(item.id, "open").catch(() => {});
      const seqAtStart = patchSeqRef.current;
      const fresh = await api.getSettings().catch(() => settingsRef.current);
      if (patchSeqRef.current === seqAtStart) {
        committedSettingsRef.current = fresh;
        settingsRef.current = fresh;
        setSettings(fresh);
      }
      setView("settings");
      return;
    }
    if (item.id === "builtin:refresh-apps") {
      await api.launchAppItem(item.id, "open").catch(() => {});
      const count = await api.refreshAppIndex();
      flashStatus(`Indexed ${count} apps`);
      await loadRoot(query);
      return;
    }

    try {
      await api.launchAppItem(item.id, action);
      setQuery("");
    } catch (err) {
      flashStatus(String(err));
    }
  };

  const handleExecuteInlineCommand = useCallback(
    async (item: SearchResultItem, args: Record<string, string>) => {
      try {
        if (item.id === "builtin:create-task") {
          const title = (args.title ?? "").trim();
          const { priority, dueDate } = parseTaskMetaArg(args.meta ?? "");
          const created = await api.saveTask(null, title, "todo", priority, dueDate);
          setQuery("");
          flashStatus(`Task created: ${created.title}`);
          return;
        }
        if (item.id === "builtin:create-note") {
          const content = (args.content ?? "").trim();
          await api.saveNote(null, content);
          setQuery("");
          flashStatus("Quick Note saved");
          return;
        }
        if (item.id === "builtin:create-snippet") {
          const name = (args.name ?? "").trim();
          const keyword = (args.keyword ?? "").trim();
          const content = args.content ?? "";
          const saved = await api.saveSnippet(null, name, keyword, content);
          setQuery("");
          flashStatus(`Snippet saved: ${saved.name}`);
          return;
        }
        if (item.id === "builtin:create-reminder") {
          const secs = parseInlineDurationSecs(args.duration ?? "");
          if (!secs) {
            flashStatus('Invalid duration (e.g. "10m", "45s", "1h")');
            return;
          }
          const title = (args.message ?? "").trim() || "Reminder";
          const created = await api.addQuickReminder(title, secs);
          setActiveReminders((prev) =>
            [...prev.filter((r) => r.id !== created.id), created].sort(
              (a, b) => a.endsAt - b.endsAt
            )
          );
          setNowSecs(Math.floor(Date.now() / 1000));
          setQuery("");
          flashStatus(`Reminder set: ${created.title}`);
          return;
        }
        if (item.id === "builtin:create-quicklink") {
          const name = (args.name ?? "").trim();
          let rawUrl = (args.url ?? "").trim();
          if (rawUrl && !/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(rawUrl)) {
            rawUrl = `https://${rawUrl}`;
          }
          const saved = await api.saveQuicklink(null, name, rawUrl);
          setQuery("");
          await loadRoot("");
          flashStatus(`Quicklink saved: ${saved.name}`);
        }
      } catch (err) {
        flashStatus(String(err));
      }
    },
    [flashStatus, loadRoot]
  );

  const handleDeleteQuicklink = useCallback(
    async (item: SearchResultItem) => {
      const rawId = item.id.startsWith("quicklink:")
        ? item.id.slice("quicklink:".length)
        : item.id;
      try {
        await api.deleteQuicklink(rawId);
        flashStatus(`Deleted quicklink: ${item.name}`);
        await loadRoot(queryRef.current);
      } catch (err) {
        flashStatus(String(err));
      }
    },
    [flashStatus, loadRoot]
  );

  useEffect(() => {
    if (activeReminders.length === 0) return;
    setNowSecs(Math.floor(Date.now() / 1000));
    const timer = window.setInterval(() => {
      setNowSecs(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeReminders.length]);

  const currentFiredReminder = firedReminders[0] ?? null;

  useEffect(() => {
    if (!currentFiredReminder) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        setFiredReminders((prev) => prev.slice(1));
      }
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [currentFiredReminder]);

  return (
    <main className={isCompactBar ? "launcher-shell compact-bar" : "launcher-shell"}>
      {view === "root" && (
        <CommandPalette
          query={query}
          onQueryChange={setQuery}
          calculator={rootData.calculator}
          reminderDraft={rootData.reminderDraft}
          activeReminders={activeReminders}
          nowSecs={nowSecs}
          items={rootData.items}
          rootDisplayMode={settings.rootDisplayMode}
          statusMessage={statusMessage}
          focusTimer={focusTimer}
          onCopyCalc={(val) => {
            void api.copyTextAndHide(val);
            flashStatus(`Copied ${val}`);
          }}
          onPasteCalc={(val) => {
            void api.pasteTextAndHide(val);
          }}
          onStartReminder={(title, durationSecs) => {
            void api
              .addQuickReminder(title, durationSecs)
              .then((created) => {
                setActiveReminders((prev) =>
                  [...prev.filter((r) => r.id !== created.id), created].sort(
                    (a, b) => a.endsAt - b.endsAt
                  )
                );
                setNowSecs(Math.floor(Date.now() / 1000));
                setQuery("");
                flashStatus(`Reminder set: ${created.title}`);
              })
              .catch((err) => flashStatus(String(err)));
          }}
          onCancelReminder={(id) => {
            void api
              .cancelQuickReminder(id)
              .then((rows) => {
                setActiveReminders(rows);
                flashStatus("Reminder cancelled");
              })
              .catch((err) => flashStatus(String(err)));
          }}
          onExecuteItem={(item, action) => {
            void handleExecuteItem(item, action);
          }}
          onExecuteInlineCommand={handleExecuteInlineCommand}
          onDeleteQuicklink={handleDeleteQuicklink}
          onTogglePinApp={(item) => {
            void api.togglePinApp(item.id, !item.isPinned).then(() => loadRoot(query));
          }}
          onSetAlias={async (item, nextAlias) => {
            try {
              const saved = await api.setItemAlias(item.id, nextAlias);
              flashStatus(saved ? `Alias "${saved}" saved` : "Alias cleared");
              await loadRoot(query);
            } catch (err) {
              flashStatus(String(err));
            }
          }}
          onCopyPath={(p) => {
            void api.copyTextAndHide(p);
          }}
          onEscapeHide={() => {
            void api.hideLauncher();
          }}
          focusNonce={focusNonce}
        />
      )}

      {view === "clipboard" && (
        <ClipboardView
          items={clipItems}
          query={clipQuery}
          onQueryChange={setClipQuery}
          onPasteItem={(id, pasteToPrev) => {
            void api.pasteClipboardItem(id, pasteToPrev);
          }}
          onTogglePin={(entry) => {
            void api
              .togglePinClipboard(entry.id, !entry.isPinned)
              .then(() => loadClipboard(clipQuery));
          }}
          onDeleteItem={(id) => {
            void api.deleteClipboardItem(id).then(() => loadClipboard(clipQuery));
          }}
          onClearUnpinned={() => {
            void api.clearClipboardHistory(true).then(() => loadClipboard(clipQuery));
          }}
          onBack={() => {
            setView("root");
            setFocusNonce((n) => n + 1);
          }}
        />
      )}

      {view === "files" && (
        <FileSearchView
          onOpenFile={(path, reveal) => {
            void api.openFileItem(path, reveal);
          }}
          onCopyPath={(path) => {
            void api.copyTextAndHide(path);
          }}
          onBack={() => {
            setView("root");
            setFocusNonce((n) => n + 1);
          }}
        />
      )}

      {view === "emoji" && (
        <EmojiView
          onPasteEmoji={(ch) => {
            void api.pasteTextAndHide(ch);
          }}
          onCopyEmoji={(ch) => {
            void api.copyTextAndHide(ch);
            flashStatus(`Copied ${ch}`);
          }}
          onBack={() => {
            setView("root");
            setFocusNonce((n) => n + 1);
          }}
        />
      )}

      {view === "processes" && (
        <ProcessView
          onCopyPid={(pid) => {
            void api.copyTextAndHide(String(pid));
          }}
          onBack={() => {
            setView("root");
            setFocusNonce((n) => n + 1);
          }}
        />
      )}

      {view === "windows" && (
        <WindowSwitcherView
          onSwitched={() => {
            setView("root");
            setQuery("");
          }}
          onBack={() => {
            setView("root");
            setFocusNonce((n) => n + 1);
          }}
        />
      )}

      {view === "notes" && (
        <NotesView
          onPasteText={(text) => {
            void api.pasteTextAndHide(text);
          }}
          onCopyText={(text) => {
            void api.copyTextAndHide(text);
            flashStatus("Copied note");
          }}
          onBack={() => {
            setView("root");
            setFocusNonce((n) => n + 1);
          }}
        />
      )}

      {view === "snippets" && (
        <SnippetsView
          onBack={() => {
            setView("root");
            setFocusNonce((n) => n + 1);
          }}
        />
      )}

      {view === "tasks" && (
        <TasksView
          onBack={() => {
            setView("root");
            setFocusNonce((n) => n + 1);
          }}
        />
      )}

      {view === "focus" && (
        <FocusView
          status={focusTimer}
          focusLayout={settings.focusLayout}
          cycles={focusCycles}
          onChangeFocusLayout={(layout) => {
            patchSettings({ focusLayout: layout });
          }}
          onReloadCycles={() => {
            void loadFocusCycles();
          }}
          autoCycle={settings.autoCycle}
          onToggleAutoCycle={(enabled) => {
            patchSettings({ autoCycle: enabled, autoStartBreak: enabled });
          }}
          autoStartBreak={settings.autoStartBreak}
          onToggleAutoStartBreak={(enabled) => {
            patchSettings({ autoCycle: enabled, autoStartBreak: enabled });
          }}
          onStatusChange={handleFocusStatusChange}
          onBack={() => {
            setView("root");
            setFocusNonce((n) => n + 1);
          }}
        />
      )}

      {view === "color" && (
        <ColorPickerView
          color={pickedColor}
          history={colorHistory}
          defaultFormat={settings.colorPickerFormat}
          onSelectColor={setPickedColor}
          onCopyValue={(val) => {
            void api.copyTextAndHide(val);
            flashStatus(`Copied ${val}`);
          }}
          onPickAgain={() => {
            void handlePickColor();
          }}
          onBack={() => {
            setView("root");
            setFocusNonce((n) => n + 1);
          }}
        />
      )}

      {view === "system-info" && (
        <SystemInfoView
          onCopyValue={(val, label) => {
            void api.copyTextAndHide(val);
            flashStatus(`Copied ${label}`);
          }}
          onBack={() => {
            setView("root");
            setFocusNonce((n) => n + 1);
          }}
        />
      )}

      {view === "help" && (
        <HelpView
          onBack={() => {
            setView("root");
            setFocusNonce((n) => n + 1);
          }}
        />
      )}

      {view === "settings" && (
        <SettingsView
          settings={settings}
          activeHotkey={activeHotkey}
          hotkeyWarning={hotkeyWarning}
          onSave={async (next) => {
            const seq = ++patchSeqRef.current;
            const updated = await api.updateSettings(next);
            commitSettingsResponse(seq, next.activeFocusCycleId, updated);
            const st = await api.getHotkeyStatus().catch(() => null);
            if (st) {
              setActiveHotkey(st.activeHotkey);
              setHotkeyWarning(st.warning);
            }
          }}
          onRefreshIndex={async () => {
            const count = await api.refreshAppIndex();
            await loadRoot(query);
            return count;
          }}
          onBack={() => {
            setView("root");
            setFocusNonce((n) => n + 1);
          }}
        />
      )}

      {currentFiredReminder && (
        <div
          className="confirm-backdrop"
          onClick={() => setFiredReminders((prev) => prev.slice(1))}
        >
          <div
            className="confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            data-testid="reminder-fired-dialog"
            aria-labelledby="reminder-fired-title"
            aria-describedby="reminder-fired-desc"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="confirm-header">
              <span className="confirm-icon reminder-alert-icon" aria-hidden="true">
                <AlarmClock size={18} />
              </span>
              <div>
                <h3 id="reminder-fired-title" className="confirm-title">
                  Reminder: {currentFiredReminder.title}
                </h3>
                <p id="reminder-fired-desc" className="confirm-desc">
                  Your {Math.max(1, Math.round(currentFiredReminder.durationSecs / 60))}m
                  {" "}({currentFiredReminder.durationSecs}s) timer has finished.
                </p>
              </div>
            </div>
            <div className="confirm-actions">
              <button
                type="button"
                className="icon-btn primary"
                onClick={() => setFiredReminders((prev) => prev.slice(1))}
              >
                Dismiss <kbd>Esc</kbd>
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default App;
