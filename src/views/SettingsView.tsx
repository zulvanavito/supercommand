import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Calculator,
  ClipboardList,
  FolderSearch,
  Keyboard,
  Palette,
  RefreshCw,
  RotateCcw,
  X,
} from "lucide-react";
import {
  ACCENT_PRESETS,
  BACKGROUND_PRESETS,
  FONT_FAMILY_PRESETS,
  FONT_SIZE_OPTIONS,
  MONO_FONT_PRESETS,
  UI_DENSITY_OPTIONS,
  applyAppearanceTheme,
  normalizeHexColor,
  resolveAccentPreset,
  resolveBackgroundPreset,
  sanitizeCustomFontName,
} from "../theme";
import { CustomSelect } from "../components/CustomSelect";
import { SuperCommandMiniLogo } from "../components/SuperCommandLogo";
import type {
  AppSettings,
  CalcNumberFormat,
  ColorPickerFormat,
  FocusLayoutMode,
  RootDisplayMode,
  UiDensity,
} from "../types";

export const DEFAULT_SETTINGS: AppSettings = {
  hotkey: "Alt+Space",
  clipboardHotkey: "Ctrl+Shift+V",
  launchAtStartup: false,
  clipboardRetention: "P1M",
  excludedApps: ["1Password.exe", "Bitwarden.exe", "KeePassXC.exe"],
  remToPx: 16,
  colorDetection: true,
  calcNumberFormat: "id",
  accentColor: "#00b4d8",
  backgroundColor: "#191919",
  fontFamily: "system",
  fontSize: 14,
  monoFontFamily: "cascadia",
  uiDensity: "comfortable",
  rootDisplayMode: "all",
  customSearchFolders: [],
  colorPickerFormat: "hex",
  autoStartBreak: false,
  focusLayout: "sidebar",
  activeFocusCycleId: "deep-work",
  autoCycle: true,
};

type SettingsTab = "general" | "appearance" | "calculator" | "clipboard" | "files";

interface SettingsCategory {
  id: SettingsTab;
  label: string;
  subtitle: string;
  icon: typeof Keyboard;
}

const SETTINGS_CATEGORIES: SettingsCategory[] = [
  {
    id: "general",
    label: "General",
    subtitle: "Shortcuts, startup behavior, and application index",
    icon: Keyboard,
  },
  {
    id: "appearance",
    label: "Appearance",
    subtitle: "Colors, typography, density, and home screen layout",
    icon: Palette,
  },
  {
    id: "calculator",
    label: "Calculator",
    subtitle: "Number format, unit conversion rates, and inline color detection",
    icon: Calculator,
  },
  {
    id: "clipboard",
    label: "Clipboard",
    subtitle: "History retention and privacy exclusions",
    icon: ClipboardList,
  },
  {
    id: "files",
    label: "Search Files",
    subtitle: "Additional folders indexed for quick file search",
    icon: FolderSearch,
  },
];

const ROOT_DISPLAY_OPTIONS: Array<{ label: string; value: RootDisplayMode }> = [
  { label: "Search Box Only (Minimal)", value: "search_bar_only" },
  { label: "Compact (Favorites Only)", value: "favorites_only" },
  { label: "Favorites + 5 Suggestions", value: "top_5" },
  { label: "Favorites + 10 Suggestions", value: "top_10" },
  { label: "All Suggestions", value: "all" },
];

const COLOR_PICKER_FORMAT_OPTIONS: Array<{ label: string; value: ColorPickerFormat }> = [
  { label: "HEX (#3B82F6)", value: "hex" },
  { label: "HEX Lowercase (#3b82f6)", value: "hex_lower" },
  { label: "RGB (rgb(59, 130, 246))", value: "rgb" },
  { label: "HSL (hsl(217, 91%, 60%))", value: "hsl" },
];

const FOCUS_LAYOUT_OPTIONS: Array<{ label: string; value: FocusLayoutMode }> = [
  { label: "Sidebar", value: "sidebar" },
  { label: "Timeline", value: "timeline" },
  { label: "Zen", value: "zen" },
];

const RETENTION_OPTIONS = [
  { label: "5 Minutes", value: "5m" },
  { label: "1 Hour", value: "60m" },
  { label: "1 Day", value: "P1D" },
  { label: "1 Week", value: "P1W" },
  { label: "1 Month", value: "P1M" },
  { label: "3 Months", value: "P3M" },
  { label: "Unlimited", value: "unlimited" },
];

const APP_VERSION_LABEL = `v${
  typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "1.0.0"
}`;

const CALC_NUMBER_FORMAT_OPTIONS: Array<{
  label: string;
  value: CalcNumberFormat;
}> = [
  { label: "ID (1.000,50)", value: "id" },
  { label: "US (1,000.50)", value: "us" },
];

function parseShortcutTokens(shortcut: string): string[] {
  return shortcut
    .split("+")
    .map((t) => t.trim())
    .filter(Boolean);
}

function formatShortcutFromKeyEvent(e: KeyboardEvent): string | null {
  const ignoredKeys = new Set([
    "Control",
    "Alt",
    "Shift",
    "Meta",
    "AltGraph",
    "OS",
    "Process",
    "Dead",
    "Unidentified",
  ]);
  if (ignoredKeys.has(e.key)) {
    return null;
  }

  const mods: string[] = [];
  if (e.ctrlKey) mods.push("Ctrl");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");

  let mainKey: string | null = null;
  if (
    e.key === " " ||
    e.key === "Spacebar" ||
    e.key === "Space" ||
    e.code === "Space"
  ) {
    mainKey = "Space";
  } else if (/^F([1-9]|1[0-2])$/i.test(e.key)) {
    mainKey = e.key.toUpperCase();
  } else if (/^[a-zA-Z]$/.test(e.key)) {
    mainKey = e.key.toUpperCase();
  } else if (/^Key([A-Z])$/.test(e.code)) {
    mainKey = e.code.slice(3);
  } else if (/^[0-9]$/.test(e.key)) {
    mainKey = e.key;
  } else if (/^Digit([0-9])$/.test(e.code)) {
    mainKey = e.code.slice(5);
  } else {
    const namedKeys: Record<string, string> = {
      ArrowUp: "Up",
      ArrowDown: "Down",
      ArrowLeft: "Left",
      ArrowRight: "Right",
      Tab: "Tab",
      Backspace: "Backspace",
      Delete: "Delete",
      Home: "Home",
      End: "End",
      PageUp: "PageUp",
      PageDown: "PageDown",
      Insert: "Insert",
    };
    if (namedKeys[e.key]) {
      mainKey = namedKeys[e.key];
    } else if (e.key.length === 1) {
      mainKey = e.key;
    }
  }

  if (!mainKey) {
    return null;
  }
  const isFunctionKey = /^F([1-9]|1[0-2])$/.test(mainKey);
  if (mods.length === 0 && !isFunctionKey) {
    return null;
  }
  return [...mods, mainKey].join("+");
}

interface HotkeyRecorderProps {
  ariaLabel: string;
  value: string;
  isRecording: boolean;
  allowClear?: boolean;
  onStartRecording: () => void;
  onCancelRecording: () => void;
  onClear?: () => void;
}

function HotkeyRecorder({
  ariaLabel,
  value,
  isRecording,
  allowClear = false,
  onStartRecording,
  onCancelRecording,
  onClear,
}: HotkeyRecorderProps) {
  const tokens = parseShortcutTokens(value);

  return (
    <div className="hotkey-recorder-wrap">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-pressed={isRecording}
        className={`hotkey-recorder-btn${isRecording ? " recording" : ""}`}
        onClick={() => (isRecording ? onCancelRecording() : onStartRecording())}
        onBlur={() => {
          if (isRecording) {
            onCancelRecording();
          }
        }}
      >
        <Keyboard
          size={13}
          className="hotkey-recorder-icon"
          aria-hidden="true"
        />
        {isRecording ? (
          <span className="hotkey-recording-text">Press shortcut...</span>
        ) : tokens.length > 0 ? (
          <span className="hotkey-keycaps">
            {tokens.map((tok, i) => (
              <kbd key={`${tok}-${i}`}>{tok}</kbd>
            ))}
          </span>
        ) : (
          <span className="hotkey-disabled-text">Disabled</span>
        )}
      </button>
      {allowClear && !isRecording && value.trim().length > 0 && onClear && (
        <button
          type="button"
          className="hotkey-clear-btn"
          aria-label={`Clear ${ariaLabel}`}
          title="Disable shortcut"
          onClick={onClear}
        >
          <X size={12} />
        </button>
      )}
    </div>
  );
}

interface ToggleSwitchProps {
  ariaLabel: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function ToggleSwitch({ ariaLabel, checked, onChange }: ToggleSwitchProps) {
  return (
    <label className="toggle-switch">
      <input
        type="checkbox"
        role="switch"
        aria-label={ariaLabel}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="toggle-track" aria-hidden="true">
        <span className="toggle-thumb" />
      </span>
    </label>
  );
}

interface SettingsViewProps {
  settings: AppSettings;
  activeHotkey?: string;
  hotkeyWarning?: string | null;
  onSave: (next: AppSettings) => Promise<void>;
  onRefreshIndex: () => Promise<number>;
  onBack: () => void;
}

export function SettingsView({
  settings,
  activeHotkey,
  hotkeyWarning,
  onSave,
  onRefreshIndex,
  onBack,
}: SettingsViewProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>("general");
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [hotkeyDraft, setHotkeyDraft] = useState(settings.hotkey);
  const [clipboardHotkeyDraft, setClipboardHotkeyDraft] = useState(
    settings.clipboardHotkey
  );
  const [accentHexInput, setAccentHexInput] = useState<string>(
    () => resolveAccentPreset(settings.accentColor).accent
  );
  const [bgHexInput, setBgHexInput] = useState<string>(
    () => resolveBackgroundPreset(settings.backgroundColor).shell
  );
  const [customFontOpen, setCustomFontOpen] = useState<boolean>(
    () =>
      !FONT_FAMILY_PRESETS.some(
        (p) => p.id === (settings.fontFamily ?? "").toLowerCase()
      )
  );
  const [customFontInput, setCustomFontInput] = useState<string>(() =>
    FONT_FAMILY_PRESETS.some(
      (p) => p.id === (settings.fontFamily ?? "").toLowerCase()
    )
      ? ""
      : settings.fontFamily
  );
  const [customMonoOpen, setCustomMonoOpen] = useState<boolean>(
    () =>
      !MONO_FONT_PRESETS.some(
        (p) => p.id === (settings.monoFontFamily ?? "").toLowerCase()
      )
  );
  const [customMonoInput, setCustomMonoInput] = useState<string>(() =>
    MONO_FONT_PRESETS.some(
      (p) => p.id === (settings.monoFontFamily ?? "").toLowerCase()
    )
      ? ""
      : settings.monoFontFamily
  );
  const [newExcluded, setNewExcluded] = useState("");
  const [newFolder, setNewFolder] = useState("");
  const [status, setStatus] = useState<{
    kind: "idle" | "saving" | "saved" | "error";
    text: string;
  }>({ kind: "idle", text: "" });
  const [hotkeyError, setHotkeyError] = useState<string | null>(null);
  const [applyingHotkeys, setApplyingHotkeys] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [recordingField, setRecordingField] = useState<
    "global" | "clipboard" | null
  >(null);

  const draftRef = useRef(draft);
  draftRef.current = draft;
  const savedSettingsRef = useRef(settings);
  savedSettingsRef.current = settings;
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const pendingTimerRef = useRef<number | null>(null);
  const pendingPayloadRef = useRef<AppSettings | null>(null);
  const prevSyncedHotkeysRef = useRef({
    hotkey: settings.hotkey,
    clipboardHotkey: settings.clipboardHotkey,
  });
  const prevSyncedFontsRef = useRef({
    fontFamily: settings.fontFamily,
    monoFontFamily: settings.monoFontFamily,
  });

  useEffect(() => {
    if (
      prevSyncedHotkeysRef.current.hotkey !== settings.hotkey ||
      prevSyncedHotkeysRef.current.clipboardHotkey !== settings.clipboardHotkey
    ) {
      setHotkeyDraft(settings.hotkey);
      setClipboardHotkeyDraft(settings.clipboardHotkey);
      prevSyncedHotkeysRef.current = {
        hotkey: settings.hotkey,
        clipboardHotkey: settings.clipboardHotkey,
      };
    }
    if (!pendingPayloadRef.current) {
      setDraft(settings);
      setAccentHexInput(resolveAccentPreset(settings.accentColor).accent);
      setBgHexInput(resolveBackgroundPreset(settings.backgroundColor).shell);
      if (prevSyncedFontsRef.current.fontFamily !== settings.fontFamily) {
        prevSyncedFontsRef.current.fontFamily = settings.fontFamily;
        const isFontPreset = FONT_FAMILY_PRESETS.some(
          (p) => p.id === (settings.fontFamily ?? "").toLowerCase()
        );
        if (!isFontPreset) {
          setCustomFontOpen(true);
          setCustomFontInput(settings.fontFamily);
        }
      }
      if (
        prevSyncedFontsRef.current.monoFontFamily !== settings.monoFontFamily
      ) {
        prevSyncedFontsRef.current.monoFontFamily = settings.monoFontFamily;
        const isMonoPreset = MONO_FONT_PRESETS.some(
          (p) => p.id === (settings.monoFontFamily ?? "").toLowerCase()
        );
        if (!isMonoPreset) {
          setCustomMonoOpen(true);
          setCustomMonoInput(settings.monoFontFamily);
        }
      }
    }
  }, [settings]);

  useEffect(() => {
    applyAppearanceTheme(draft.accentColor, draft.backgroundColor, {
      fontFamily: draft.fontFamily,
      fontSize: draft.fontSize,
      monoFontFamily: draft.monoFontFamily,
      uiDensity: draft.uiDensity,
    });
  }, [
    draft.accentColor,
    draft.backgroundColor,
    draft.fontFamily,
    draft.fontSize,
    draft.monoFontFamily,
    draft.uiDensity,
  ]);

  useEffect(() => {
    return () => {
      if (pendingTimerRef.current !== null && pendingPayloadRef.current) {
        window.clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
        const payload = pendingPayloadRef.current;
        pendingPayloadRef.current = null;
        void onSaveRef.current(payload).catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (recordingField !== null) {
        e.preventDefault();
        if (e.key === "Escape") {
          setRecordingField(null);
          return;
        }
        const combo = formatShortcutFromKeyEvent(e);
        if (combo) {
          if (recordingField === "global") {
            setHotkeyDraft(combo);
          } else {
            setClipboardHotkeyDraft(combo);
          }
          if (hotkeyError) {
            setHotkeyError(null);
          }
          setRecordingField(null);
        }
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        if (confirmReset) {
          setConfirmReset(false);
        } else {
          onBack();
        }
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const idx = Number.parseInt(e.key, 10) - 1;
        if (idx >= 0 && idx < SETTINGS_CATEGORIES.length) {
          e.preventDefault();
          setActiveTab(SETTINGS_CATEGORIES[idx].id);
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [confirmReset, onBack, recordingField, hotkeyError]);

  const persistSettings = async (
    next: AppSettings,
    successText = "Saved"
  ): Promise<boolean> => {
    setStatus({ kind: "saving", text: "Saving..." });
    try {
      await onSaveRef.current(next);
      setStatus({ kind: "saved", text: successText });
      return true;
    } catch (err) {
      setStatus({ kind: "error", text: String(err) });
      return false;
    }
  };

  const commitRegularSetting = (
    updater: (base: AppSettings) => AppSettings,
    debounceMs = 0
  ) => {
    const nextDraft = updater(draftRef.current);
    setDraft(nextDraft);
    draftRef.current = nextDraft;

    const payload: AppSettings = {
      ...nextDraft,
      hotkey: savedSettingsRef.current.hotkey,
      clipboardHotkey: savedSettingsRef.current.clipboardHotkey,
    };

    if (pendingTimerRef.current !== null) {
      window.clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }

    if (debounceMs > 0) {
      pendingPayloadRef.current = payload;
      setStatus({ kind: "saving", text: "Saving..." });
      pendingTimerRef.current = window.setTimeout(() => {
        pendingTimerRef.current = null;
        const toSave = pendingPayloadRef.current;
        pendingPayloadRef.current = null;
        if (toSave) {
          void persistSettings(toSave);
        }
      }, debounceMs);
    } else {
      pendingPayloadRef.current = null;
      void persistSettings(payload);
    }
  };

  const hotkeyDirty =
    hotkeyDraft.trim() !== settings.hotkey.trim() ||
    clipboardHotkeyDraft.trim() !== settings.clipboardHotkey.trim();

  const handleApplyHotkeys = async () => {
    setRecordingField(null);
    setApplyingHotkeys(true);
    setHotkeyError(null);
    const payload: AppSettings = {
      ...draftRef.current,
      hotkey: hotkeyDraft.trim(),
      clipboardHotkey: clipboardHotkeyDraft.trim(),
    };
    try {
      await onSaveRef.current(payload);
      setStatus({ kind: "saved", text: "Hotkeys applied" });
    } catch (err) {
      const msg = String(err);
      setHotkeyError(msg);
      setStatus({ kind: "error", text: msg });
    } finally {
      setApplyingHotkeys(false);
    }
  };

  const handleRevertHotkeys = () => {
    setRecordingField(null);
    setHotkeyDraft(settings.hotkey);
    setClipboardHotkeyDraft(settings.clipboardHotkey);
    setHotkeyError(null);
  };

  const handleConfirmReset = async () => {
    setRecordingField(null);
    if (pendingTimerRef.current !== null) {
      window.clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
    pendingPayloadRef.current = null;
    setConfirmReset(false);
    setHotkeyError(null);
    setDraft(DEFAULT_SETTINGS);
    draftRef.current = DEFAULT_SETTINGS;
    setHotkeyDraft(DEFAULT_SETTINGS.hotkey);
    setClipboardHotkeyDraft(DEFAULT_SETTINGS.clipboardHotkey);
    setAccentHexInput(DEFAULT_SETTINGS.accentColor);
    setBgHexInput(DEFAULT_SETTINGS.backgroundColor);
    setCustomFontOpen(false);
    setCustomFontInput("");
    setCustomMonoOpen(false);
    setCustomMonoInput("");
    await persistSettings(DEFAULT_SETTINGS, "Defaults restored");
  };

  const addExcludedApp = () => {
    const clean = newExcluded.trim();
    if (!clean) return;
    if (!draft.excludedApps.some((a) => a.toLowerCase() === clean.toLowerCase())) {
      commitRegularSetting((base) => ({
        ...base,
        excludedApps: [...base.excludedApps, clean],
      }));
    }
    setNewExcluded("");
  };

  const addSearchFolder = () => {
    const clean = newFolder.trim();
    if (!clean) return;
    if (
      !draft.customSearchFolders.some(
        (f) => f.toLowerCase() === clean.toLowerCase()
      )
    ) {
      commitRegularSetting((base) => ({
        ...base,
        customSearchFolders: [...base.customSearchFolders, clean],
      }));
    }
    setNewFolder("");
  };

  const currentCategory =
    SETTINGS_CATEGORIES.find((c) => c.id === activeTab) ?? SETTINGS_CATEGORIES[0];
  const resolvedAccent = resolveAccentPreset(draft.accentColor);
  const isCustomActive = !ACCENT_PRESETS.some(
    (preset) => preset.accent.toLowerCase() === resolvedAccent.accent.toLowerCase()
  );
  const isHexInputInvalid = normalizeHexColor(accentHexInput) === null;
  const resolvedBackground = resolveBackgroundPreset(draft.backgroundColor);
  const isCustomBgActive = !BACKGROUND_PRESETS.some(
    (preset) => preset.shell.toLowerCase() === resolvedBackground.shell.toLowerCase()
  );
  const isBgHexInputInvalid = normalizeHexColor(bgHexInput) === null;
  const matchedFontPreset = FONT_FAMILY_PRESETS.find(
    (p) => p.id === (draft.fontFamily ?? "").toLowerCase()
  );
  const fontSelectValue =
    matchedFontPreset && !customFontOpen ? matchedFontPreset.id : "custom";
  const matchedMonoPreset = MONO_FONT_PRESETS.find(
    (p) => p.id === (draft.monoFontFamily ?? "").toLowerCase()
  );
  const monoSelectValue =
    matchedMonoPreset && !customMonoOpen ? matchedMonoPreset.id : "custom";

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
        <span className="settings-header-title">Launcher Settings</span>
        {status.kind !== "idle" && (
          <span
            className={`pill settings-status-pill${status.kind === "error" ? " error" : ""}`}
            data-testid="settings-save-status"
          >
            {status.text}
          </span>
        )}
        {confirmReset ? (
          <div style={{ display: "inline-flex", gap: 6 }}>
            <button
              type="button"
              className="icon-btn danger"
              onClick={() => void handleConfirmReset()}
            >
              Confirm Reset
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setConfirmReset(false)}
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="icon-btn"
            onClick={() => setConfirmReset(true)}
          >
            <RotateCcw size={13} /> Reset to Defaults
          </button>
        )}
      </div>

      <div className="settings-layout">
        <aside className="settings-sidebar">
          <div
            className="settings-nav-list"
            role="tablist"
            aria-label="Settings categories"
            aria-orientation="vertical"
          >
            {SETTINGS_CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              const active = cat.id === activeTab;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`settings-nav-btn${active ? " active" : ""}`}
                  onClick={() => {
                    setRecordingField(null);
                    setActiveTab(cat.id);
                  }}
                >
                  <Icon size={15} />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>
          <div
            className="settings-sidebar-version"
            data-testid="settings-sidebar-version"
          >
            <span className="settings-version-label">Super Command</span>
            <span className="settings-version-badge">{APP_VERSION_LABEL}</span>
          </div>
        </aside>

        <section className="settings-content" role="tabpanel" aria-label={currentCategory.label}>
          <header className="settings-section-header">
            <h2>{currentCategory.label}</h2>
            <p>{currentCategory.subtitle}</p>
          </header>

          {activeTab === "general" && (
            <>
              <div className="setting-card">
                <div className="setting-row">
                  <div className="setting-meta">
                    <span className="setting-label">Global Hotkey</span>
                    <span className="setting-desc">
                      Toggle launcher overlay (e.g. Alt+Space, Ctrl+Shift+Space)
                    </span>
                    {hotkeyWarning && (
                      <span className="setting-notice">
                        Active fallback: {activeHotkey} ({hotkeyWarning})
                      </span>
                    )}
                    {hotkeyError && (
                      <span className="setting-error">{hotkeyError}</span>
                    )}
                  </div>
                  <HotkeyRecorder
                    ariaLabel="Global Hotkey"
                    value={hotkeyDraft}
                    isRecording={recordingField === "global"}
                    onStartRecording={() => setRecordingField("global")}
                    onCancelRecording={() => setRecordingField(null)}
                  />
                </div>

                <div className="setting-row">
                  <div className="setting-meta">
                    <span className="setting-label">Clipboard History Hotkey</span>
                    <span className="setting-desc">
                      Open Clipboard History directly (leave blank to disable)
                    </span>
                  </div>
                  <HotkeyRecorder
                    ariaLabel="Clipboard Hotkey"
                    value={clipboardHotkeyDraft}
                    isRecording={recordingField === "clipboard"}
                    allowClear
                    onStartRecording={() => setRecordingField("clipboard")}
                    onCancelRecording={() => setRecordingField(null)}
                    onClear={() => {
                      setClipboardHotkeyDraft("");
                      if (hotkeyError) setHotkeyError(null);
                    }}
                  />
                </div>

                {(hotkeyDirty || Boolean(hotkeyError)) && (
                  <div className="hotkey-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={!hotkeyDirty || applyingHotkeys}
                      onClick={handleRevertHotkeys}
                    >
                      Revert
                    </button>
                    <button
                      type="button"
                      className="icon-btn primary"
                      disabled={!hotkeyDirty || applyingHotkeys}
                      onClick={() => void handleApplyHotkeys()}
                    >
                      Apply
                    </button>
                  </div>
                )}
              </div>

              <div className="setting-card">
                <div className="setting-row">
                  <div className="setting-meta">
                    <span className="setting-label">Launch at Windows Startup</span>
                    <span className="setting-desc">
                      Start silently in system tray when signing in to Windows
                    </span>
                  </div>
                  <ToggleSwitch
                    ariaLabel="Launch at Windows Startup"
                    checked={draft.launchAtStartup}
                    onChange={(checked) =>
                      commitRegularSetting((base) => ({
                        ...base,
                        launchAtStartup: checked,
                      }))
                    }
                  />
                </div>

                <div className="setting-row">
                  <div className="setting-meta">
                    <span className="setting-label">App Index</span>
                    <span className="setting-desc">
                      Re-scan Start Menu, Registry, and Windows Store apps
                    </span>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={async () => {
                      const count = await onRefreshIndex();
                      setStatus({ kind: "saved", text: `Indexed ${count} apps` });
                    }}
                  >
                    <RefreshCw size={13} /> Refresh Index
                  </button>
                </div>

                <div className="setting-row">
                  <div className="setting-meta">
                    <span className="setting-label">Version</span>
                    <span className="setting-desc">
                      Current installed Super Command version
                    </span>
                  </div>
                  <span className="pill settings-version-pill" data-testid="settings-app-version">
                    {APP_VERSION_LABEL}
                  </span>
                </div>
              </div>
            </>
          )}

          {activeTab === "appearance" && (
            <div className="setting-card">
              <div className="setting-row">
                <div className="setting-meta">
                  <span className="setting-label">Accent Color</span>
                  <span className="setting-desc">
                    Choose a preset highlight color
                  </span>
                </div>
                <div className="accent-swatch-row">
                  {ACCENT_PRESETS.map((preset) => {
                    const isActive =
                      resolvedAccent.accent.toLowerCase() ===
                      preset.accent.toLowerCase();
                    return (
                      <button
                        key={preset.name}
                        type="button"
                        aria-label={`Accent color ${preset.name}`}
                        aria-pressed={isActive}
                        title={preset.name}
                        className={`accent-swatch-btn ${isActive ? "active" : ""}`}
                        style={{ backgroundColor: preset.accent }}
                        onClick={() => {
                          setAccentHexInput(preset.accent);
                          commitRegularSetting((base) => ({
                            ...base,
                            accentColor: preset.accent,
                          }));
                        }}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-meta">
                  <span className="setting-label">Custom Color</span>
                  <span className="setting-desc">
                    Pick visually or enter any HEX code
                  </span>
                </div>
                <div className="accent-custom-controls">
                  <input
                    type="color"
                    aria-label="Custom accent color picker"
                    title="Pick custom accent color"
                    className={`accent-color-picker${isCustomActive ? " active" : ""}`}
                    value={resolvedAccent.accent}
                    onChange={(e) => {
                      const next = e.target.value.toLowerCase();
                      setAccentHexInput(next);
                      commitRegularSetting(
                        (base) => ({ ...base, accentColor: next }),
                        250
                      );
                    }}
                  />
                  <input
                    type="text"
                    aria-label="Custom accent hex"
                    className={`setting-input accent-hex-input${isHexInputInvalid ? " invalid" : ""}`}
                    maxLength={7}
                    placeholder="#00b4d8"
                    value={accentHexInput}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setAccentHexInput(raw);
                      const norm = normalizeHexColor(raw);
                      if (norm) {
                        commitRegularSetting(
                          (base) => ({ ...base, accentColor: norm }),
                          250
                        );
                      }
                    }}
                    onBlur={() => {
                      if (!normalizeHexColor(accentHexInput)) {
                        setAccentHexInput(resolvedAccent.accent);
                      }
                    }}
                  />
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-meta">
                  <span className="setting-label">Background Theme</span>
                  <span className="setting-desc">
                    Choose a surface palette for the launcher shell
                  </span>
                </div>
                <div className="accent-swatch-row">
                  {BACKGROUND_PRESETS.map((preset) => {
                    const isActive =
                      resolvedBackground.shell.toLowerCase() ===
                      preset.shell.toLowerCase();
                    return (
                      <button
                        key={preset.name}
                        type="button"
                        aria-label={`Background theme ${preset.name}`}
                        aria-pressed={isActive}
                        title={preset.name}
                        className={`accent-swatch-btn bg-swatch-btn${isActive ? " active" : ""}`}
                        style={{ backgroundColor: preset.shell }}
                        onClick={() => {
                          setBgHexInput(preset.shell);
                          commitRegularSetting((base) => ({
                            ...base,
                            backgroundColor: preset.shell,
                          }));
                        }}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-meta">
                  <span className="setting-label">Custom Background</span>
                  <span className="setting-desc">
                    Pick visually or enter any HEX code (auto-derives surfaces &amp; text)
                  </span>
                </div>
                <div className="accent-custom-controls">
                  <input
                    type="color"
                    aria-label="Custom background color picker"
                    title="Pick custom background color"
                    className={`accent-color-picker${isCustomBgActive ? " active" : ""}`}
                    value={resolvedBackground.shell}
                    onChange={(e) => {
                      const next = e.target.value.toLowerCase();
                      setBgHexInput(next);
                      commitRegularSetting(
                        (base) => ({ ...base, backgroundColor: next }),
                        250
                      );
                    }}
                  />
                  <input
                    type="text"
                    aria-label="Custom background hex"
                    className={`setting-input accent-hex-input${isBgHexInputInvalid ? " invalid" : ""}`}
                    maxLength={7}
                    placeholder="#191919"
                    value={bgHexInput}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setBgHexInput(raw);
                      const norm = normalizeHexColor(raw);
                      if (norm) {
                        commitRegularSetting(
                          (base) => ({ ...base, backgroundColor: norm }),
                          250
                        );
                      }
                    }}
                    onBlur={() => {
                      if (!normalizeHexColor(bgHexInput)) {
                        setBgHexInput(resolvedBackground.shell);
                      }
                    }}
                  />
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-meta">
                  <span className="setting-label">Font Family</span>
                  <span className="setting-desc">
                    Choose a preset UI font or enter an installed system font
                  </span>
                </div>
                <div className="font-control-stack">
                  <CustomSelect
                    ariaLabel="Font Family"
                    variant="settings"
                    value={fontSelectValue}
                    options={[
                      ...FONT_FAMILY_PRESETS.map((p) => ({
                        value: p.id,
                        label: p.label,
                      })),
                      { value: "custom", label: "Custom Font..." },
                    ]}
                    onChange={(val) => {
                      if (val === "custom") {
                        setCustomFontOpen(true);
                        const existingCustom = matchedFontPreset
                          ? ""
                          : draft.fontFamily;
                        setCustomFontInput(existingCustom);
                      } else {
                        setCustomFontOpen(false);
                        setCustomFontInput("");
                        commitRegularSetting((base) => ({
                          ...base,
                          fontFamily: val,
                        }));
                      }
                    }}
                  />
                  {fontSelectValue === "custom" && (
                    <input
                      type="text"
                      aria-label="Custom font family"
                      className="setting-input"
                      style={{ width: 210 }}
                      placeholder="e.g. Poppins, Segoe UI"
                      value={customFontInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setCustomFontInput(raw);
                        const clean = sanitizeCustomFontName(raw);
                        if (clean) {
                          commitRegularSetting(
                            (base) => ({ ...base, fontFamily: clean }),
                            250
                          );
                        }
                      }}
                    />
                  )}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-meta">
                  <span className="setting-label">Font Size</span>
                  <span className="setting-desc">
                    Adjust overall UI text scale (13–16 px)
                  </span>
                </div>
                <div
                  className="segmented-control"
                  role="radiogroup"
                  aria-label="Font Size"
                >
                  {FONT_SIZE_OPTIONS.map((opt) => {
                    const active = draft.fontSize === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`segmented-btn${active ? " active" : ""}`}
                        onClick={() =>
                          commitRegularSetting((base) => ({
                            ...base,
                            fontSize: opt.value,
                          }))
                        }
                      >
                        {`${opt.value}px`}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-meta">
                  <span className="setting-label">Monospace Font</span>
                  <span className="setting-desc">
                    Font used for code previews, Snippets, System Info &amp; aliases
                  </span>
                </div>
                <div className="font-control-stack">
                  <CustomSelect
                    ariaLabel="Monospace Font"
                    variant="settings"
                    value={monoSelectValue}
                    options={[
                      ...MONO_FONT_PRESETS.map((p) => ({
                        value: p.id,
                        label: p.label,
                      })),
                      { value: "custom", label: "Custom Font..." },
                    ]}
                    onChange={(val) => {
                      if (val === "custom") {
                        setCustomMonoOpen(true);
                        const existingCustom = matchedMonoPreset
                          ? ""
                          : draft.monoFontFamily;
                        setCustomMonoInput(existingCustom);
                      } else {
                        setCustomMonoOpen(false);
                        setCustomMonoInput("");
                        commitRegularSetting((base) => ({
                          ...base,
                          monoFontFamily: val,
                        }));
                      }
                    }}
                  />
                  {monoSelectValue === "custom" && (
                    <input
                      type="text"
                      aria-label="Custom monospace font"
                      className="setting-input"
                      style={{ width: 210 }}
                      placeholder="e.g. Fira Code"
                      value={customMonoInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setCustomMonoInput(raw);
                        const clean = sanitizeCustomFontName(raw);
                        if (clean) {
                          commitRegularSetting(
                            (base) => ({ ...base, monoFontFamily: clean }),
                            250
                          );
                        }
                      }}
                    />
                  )}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-meta">
                  <span className="setting-label">UI Density</span>
                  <span className="setting-desc">
                    Control vertical row padding in lists and search results
                  </span>
                </div>
                <div
                  className="segmented-control"
                  role="radiogroup"
                  aria-label="UI Density"
                >
                  {UI_DENSITY_OPTIONS.map((opt) => {
                    const currentDensity =
                      draft.uiDensity === "compact" ? "compact" : "comfortable";
                    const active = currentDensity === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`segmented-btn${active ? " active" : ""}`}
                        onClick={() =>
                          commitRegularSetting((base) => ({
                            ...base,
                            uiDensity: opt.value as UiDensity,
                          }))
                        }
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-meta">
                  <span className="setting-label">Home Screen Items</span>
                  <span className="setting-desc">
                    Control what appears when the search box is empty
                  </span>
                </div>
                <CustomSelect
                  ariaLabel="Home Screen Items"
                  variant="settings"
                  value={draft.rootDisplayMode}
                  options={ROOT_DISPLAY_OPTIONS}
                  onChange={(val) =>
                    commitRegularSetting((base) => ({
                      ...base,
                      rootDisplayMode: val as RootDisplayMode,
                    }))
                  }
                />
              </div>

              <div className="setting-row">
                <div className="setting-meta">
                  <span className="setting-label">Color Picker Copy Format</span>
                  <span className="setting-desc">
                    Default format copied to clipboard when picking a screen color
                  </span>
                </div>
                <CustomSelect
                  ariaLabel="Color Picker Copy Format"
                  variant="settings"
                  value={draft.colorPickerFormat}
                  options={COLOR_PICKER_FORMAT_OPTIONS}
                  onChange={(val) =>
                    commitRegularSetting((base) => ({
                      ...base,
                      colorPickerFormat: val as ColorPickerFormat,
                    }))
                  }
                />
              </div>

              <div className="setting-row">
                <div className="setting-meta">
                  <span className="setting-label">Focus Layout</span>
                  <span className="setting-desc">
                    Choose the layout style used by Focus Timer
                  </span>
                </div>
                <CustomSelect
                  ariaLabel="Focus Layout"
                  variant="settings"
                  value={draft.focusLayout || "sidebar"}
                  options={FOCUS_LAYOUT_OPTIONS}
                  onChange={(val) =>
                    commitRegularSetting((base) => ({
                      ...base,
                      focusLayout: val as FocusLayoutMode,
                    }))
                  }
                />
              </div>
            </div>
          )}

          {activeTab === "calculator" && (
            <div className="setting-card">
              <div className="setting-row">
                <div className="setting-meta">
                  <span className="setting-label">Number Format</span>
                  <span className="setting-desc">
                    Use dot (1.000,50) or comma (1,000.50) as thousands separator
                  </span>
                </div>
                <div
                  className="segmented-control"
                  role="radiogroup"
                  aria-label="Calculator Number Format"
                >
                  {CALC_NUMBER_FORMAT_OPTIONS.map((opt) => {
                    const currentFormat =
                      draft.calcNumberFormat === "us" ? "us" : "id";
                    const active = currentFormat === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`segmented-btn${active ? " active" : ""}`}
                        onClick={() =>
                          commitRegularSetting((base) => ({
                            ...base,
                            calcNumberFormat: opt.value,
                          }))
                        }
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-meta">
                  <span className="setting-label">CSS rem/px Base Rate</span>
                  <span className="setting-desc">
                    Base pixel size used for rem to px conversions
                  </span>
                </div>
                <input
                  className="setting-input"
                  type="number"
                  min={1}
                  style={{ width: 90, textAlign: "right" }}
                  value={draft.remToPx}
                  onChange={(e) => {
                    const rate = Math.max(1, Number(e.target.value) || 16);
                    commitRegularSetting(
                      (base) => ({ ...base, remToPx: rate }),
                      250
                    );
                  }}
                  aria-label="REM to PX Rate"
                />
              </div>

              <div className="setting-row">
                <div className="setting-meta">
                  <span className="setting-label">Color Detection</span>
                  <span className="setting-desc">
                    Convert hex, rgb(), and hsl() values inline
                  </span>
                </div>
                <ToggleSwitch
                  ariaLabel="Color Detection"
                  checked={draft.colorDetection}
                  onChange={(checked) =>
                    commitRegularSetting((base) => ({
                      ...base,
                      colorDetection: checked,
                    }))
                  }
                />
              </div>
            </div>
          )}

          {activeTab === "clipboard" && (
            <div className="setting-card">
              <div className="setting-row">
                <div className="setting-meta">
                  <span className="setting-label">Clipboard History Retention</span>
                  <span className="setting-desc">
                    Unpinned items older than this duration are pruned automatically
                  </span>
                </div>
                <CustomSelect
                  ariaLabel="Clipboard History Retention"
                  variant="settings"
                  value={draft.clipboardRetention}
                  options={RETENTION_OPTIONS}
                  onChange={(val) =>
                    commitRegularSetting((base) => ({
                      ...base,
                      clipboardRetention: val,
                    }))
                  }
                />
              </div>

              <div className="setting-row setting-row-block">
                <div className="setting-meta">
                  <span className="setting-label">Excluded Applications</span>
                  <span className="setting-desc">
                    Ignore clipboard copies originating from password managers or private apps
                  </span>
                </div>
                <div className="setting-add-row">
                  <input
                    className="setting-input"
                    style={{ flex: 1 }}
                    placeholder="e.g. KeePass.exe"
                    value={newExcluded}
                    onChange={(e) => setNewExcluded(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addExcludedApp();
                      }
                    }}
                  />
                  <button type="button" className="icon-btn" onClick={addExcludedApp}>
                    Add
                  </button>
                </div>
                <div className="setting-chip-row">
                  {draft.excludedApps.map((appName) => (
                    <span key={appName} className="pill setting-chip">
                      {appName}
                      <button
                        type="button"
                        className="setting-chip-remove"
                        onClick={() =>
                          commitRegularSetting((base) => ({
                            ...base,
                            excludedApps: base.excludedApps.filter(
                              (a) => a !== appName
                            ),
                          }))
                        }
                        aria-label={`Remove ${appName}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === "files" && (
            <div className="setting-card">
              <div className="setting-row setting-row-block">
                <div className="setting-meta">
                  <span className="setting-label">Custom Search Folders</span>
                  <span className="setting-desc">
                    Desktop, Documents, and Downloads are always scanned automatically. Add extra folders (e.g. D:\01 Projects) below.
                  </span>
                </div>
                <div className="setting-add-row">
                  <input
                    className="setting-input"
                    style={{ flex: 1 }}
                    placeholder="e.g. D:\01 Projects"
                    aria-label="Add search folder"
                    value={newFolder}
                    onChange={(e) => setNewFolder(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addSearchFolder();
                      }
                    }}
                  />
                  <button type="button" className="icon-btn" onClick={addSearchFolder}>
                    Add Folder
                  </button>
                </div>
                <div className="setting-chip-row">
                  {draft.customSearchFolders.map((folder) => (
                    <span key={folder} className="pill setting-chip">
                      {folder}
                      <button
                        type="button"
                        className="setting-chip-remove"
                        onClick={() =>
                          commitRegularSetting((base) => ({
                            ...base,
                            customSearchFolders: base.customSearchFolders.filter(
                              (f) => f !== folder
                            ),
                          }))
                        }
                        aria-label={`Remove folder ${folder}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="footer-bar">
        <span className="footer-brand">
          <SuperCommandMiniLogo />
          <span>Launcher Settings</span>
        </span>
        <div className="footer-hints">
          <span className="hint-item">
            Tabs <kbd>Alt</kbd> <kbd>1–5</kbd>
          </span>
          <span className="footer-sep" aria-hidden="true">
            |
          </span>
          <span className="hint-item">
            Back <kbd>Esc</kbd>
          </span>
        </div>
      </div>
    </>
  );
}
