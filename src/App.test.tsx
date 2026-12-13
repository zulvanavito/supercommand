import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { api } from "./api/tauri";
import type { AppSettings, FocusTimerStatus, TaskItem } from "./types";
import { FocusView } from "./views/FocusView";

vi.mock("./api/tauri", () => ({
  api: {
    searchRoot: vi.fn(),
    getAppIcon: vi.fn().mockResolvedValue("data:image/png;base64,iVBORw0KGgo="),
    launchAppItem: vi.fn().mockResolvedValue(undefined),
    togglePinApp: vi.fn().mockResolvedValue(undefined),
    setItemAlias: vi.fn().mockResolvedValue("clip"),
    refreshAppIndex: vi.fn().mockResolvedValue(42),
    copyTextAndHide: vi.fn().mockResolvedValue(undefined),
    pasteTextAndHide: vi.fn().mockResolvedValue(undefined),
    listClipboardItems: vi.fn(),
    pasteClipboardItem: vi.fn().mockResolvedValue(undefined),
    togglePinClipboard: vi.fn().mockResolvedValue(undefined),
    deleteClipboardItem: vi.fn().mockResolvedValue(undefined),
    clearClipboardHistory: vi.fn().mockResolvedValue(undefined),
    getSettings: vi.fn(),
    getHotkeyStatus: vi.fn(),
    updateSettings: vi.fn(),
    hideLauncher: vi.fn().mockResolvedValue(undefined),
    setLauncherCompact: vi.fn().mockResolvedValue(undefined),
    searchUserFiles: vi.fn(),
    getFilePreview: vi.fn().mockResolvedValue(null),
    openFileItem: vi.fn().mockResolvedValue(undefined),
    listRunningApps: vi.fn(),
    killRunningApp: vi.fn().mockResolvedValue(undefined),
    listOpenWindows: vi.fn(),
    focusOpenWindow: vi.fn().mockResolvedValue(undefined),
    listNotes: vi.fn(),
    saveNote: vi.fn(),
    togglePinNote: vi.fn().mockResolvedValue(undefined),
    deleteNote: vi.fn().mockResolvedValue(undefined),
    listSnippets: vi.fn(),
    saveSnippet: vi.fn(),
    deleteSnippet: vi.fn().mockResolvedValue(undefined),
    pasteSnippet: vi.fn().mockResolvedValue(undefined),
    copySnippet: vi.fn().mockResolvedValue(undefined),
    openExternalUrl: vi.fn().mockResolvedValue(undefined),
    getFxUpdatedAt: vi.fn().mockResolvedValue(Math.floor(Date.now() / 1000)),
    saveFxRates: vi.fn().mockResolvedValue(Math.floor(Date.now() / 1000)),
    getFocusTimer: vi.fn().mockResolvedValue({
      phase: "idle",
      remainingSecs: 1500,
      totalSecs: 1500,
      isRunning: false,
      label: "",
      completedSessions: 0,
      cycleId: "deep-work",
      cycleName: "Deep Work",
      cycleSession: 1,
      cycleTotalSessions: 4,
      nextPhase: "focus",
      nextPhaseSecs: 3000,
      cycleCompleted: false,
    }),
    startFocusTimer: vi.fn().mockImplementation(async (phase: string, durationSecs?: number, label?: string) => ({
      phase,
      remainingSecs: durationSecs ?? 1500,
      totalSecs: durationSecs ?? 1500,
      isRunning: true,
      label: label ?? "",
      completedSessions: 0,
      cycleId: "deep-work",
      cycleName: "Deep Work",
      cycleSession: 1,
      cycleTotalSessions: 4,
      nextPhase: "short_break",
      nextPhaseSecs: 600,
      cycleCompleted: false,
    })),
    toggleFocusTimer: vi.fn().mockResolvedValue({
      phase: "focus",
      remainingSecs: 1500,
      totalSecs: 1500,
      isRunning: false,
      label: "",
      completedSessions: 0,
      cycleId: "deep-work",
      cycleName: "Deep Work",
      cycleSession: 1,
      cycleTotalSessions: 4,
      nextPhase: "short_break",
      nextPhaseSecs: 600,
      cycleCompleted: false,
    }),
    resetFocusTimer: vi.fn().mockResolvedValue({
      phase: "idle",
      remainingSecs: 1500,
      totalSecs: 1500,
      isRunning: false,
      label: "",
      completedSessions: 0,
      cycleId: "deep-work",
      cycleName: "Deep Work",
      cycleSession: 1,
      cycleTotalSessions: 4,
      nextPhase: "focus",
      nextPhaseSecs: 3000,
      cycleCompleted: false,
    }),
    listFocusCycles: vi.fn().mockResolvedValue([
      {
        id: "deep-work",
        name: "Deep Work",
        focusMins: 50,
        shortBreakMins: 10,
        longBreakMins: 30,
        sessionsBeforeLongBreak: 4,
        isBuiltin: true,
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: "pomodoro",
        name: "Pomodoro",
        focusMins: 25,
        shortBreakMins: 5,
        longBreakMins: 15,
        sessionsBeforeLongBreak: 4,
        isBuiltin: true,
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: "sprint",
        name: "Sprint",
        focusMins: 15,
        shortBreakMins: 3,
        longBreakMins: 10,
        sessionsBeforeLongBreak: 4,
        isBuiltin: true,
        createdAt: 0,
        updatedAt: 0,
      },
    ]),
    saveFocusCycle: vi.fn(),
    deleteFocusCycle: vi.fn(),
    selectFocusCycle: vi.fn(),
    skipFocusPhase: vi.fn(),
    getFocusStats: vi.fn().mockResolvedValue({
      todaySessions: 0,
      todaySecs: 0,
      weekSessions: 0,
      weekSecs: 0,
      totalSessions: 0,
      totalSecs: 0,
      currentStreakDays: 0,
      dailyGoal: { dailySessions: 4, dailyMinutes: 120 },
      last7Days: [],
      recentSessions: [],
    }),
    updateFocusGoal: vi.fn(),
    deleteFocusSession: vi.fn(),
    pickScreenColor: vi.fn().mockResolvedValue(null),
    getColorHistory: vi.fn().mockResolvedValue([]),
    addQuickReminder: vi.fn(),
    listQuickReminders: vi.fn().mockResolvedValue([]),
    cancelQuickReminder: vi.fn().mockResolvedValue([]),
    getSystemInfo: vi.fn(),
    listTasks: vi.fn().mockResolvedValue([]),
    saveTask: vi.fn(),
    deleteTask: vi.fn().mockResolvedValue(undefined),
    listQuicklinks: vi.fn().mockResolvedValue([]),
    saveQuicklink: vi.fn(),
    deleteQuicklink: vi.fn().mockResolvedValue(undefined),
    onLauncherShown: vi.fn().mockResolvedValue(() => {}),
    onFocusTimerUpdated: vi.fn().mockResolvedValue(() => {}),
    onClipboardUpdated: vi.fn().mockResolvedValue(() => {}),
    onAppsReindexed: vi.fn().mockResolvedValue(() => {}),
    onReminderFired: vi.fn().mockResolvedValue(() => {}),
    onRemindersUpdated: vi.fn().mockResolvedValue(() => {}),
  },
}));

const baseSettings = {
  hotkey: "Alt+Space",
  clipboardHotkey: "Ctrl+Shift+V",
  launchAtStartup: false,
  clipboardRetention: "P1M",
  excludedApps: ["1Password.exe"],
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

function selectCustomOption(label: string, optionName: string | RegExp) {
  const trigger = screen.getByRole("combobox", { name: label });
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("option", { name: optionName }));
}

describe("Super Command Launcher UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getSettings).mockResolvedValue(baseSettings);
    vi.mocked(api.getHotkeyStatus).mockResolvedValue({
      activeHotkey: "Ctrl+Alt+Space",
      warning: "'Alt+Space' in use; using 'Ctrl+Alt+Space' instead",
    });
    vi.mocked(api.updateSettings).mockImplementation(async (s) => s);
    vi.mocked(api.listRunningApps).mockResolvedValue([
      {
        pid: 4242,
        name: "notepad.exe",
        title: "Untitled - Notepad",
        execPath: "C:\\Windows\\System32\\notepad.exe",
      },
    ]);
    vi.mocked(api.listOpenWindows).mockResolvedValue([
      {
        hwnd: 1001,
        pid: 500,
        name: "Code.exe",
        title: "rea-raycast - Visual Studio Code",
        execPath: "C:\\VSCode\\Code.exe",
        isMinimized: false,
      },
      {
        hwnd: 1002,
        pid: 500,
        name: "Code.exe",
        title: "Docs - Visual Studio Code",
        execPath: "C:\\VSCode\\Code.exe",
        isMinimized: true,
      },
    ]);
    vi.mocked(api.searchUserFiles).mockResolvedValue([
      {
        name: "budget.xlsx",
        path: "C:\\Users\\shawn\\Documents\\budget.xlsx",
        parentDir: "C:\\Users\\shawn\\Documents",
        extension: "xlsx",
        kindLabel: "document",
        isDir: false,
        sizeBytes: 15360,
        modifiedAt: 1700000100,
      },
    ]);
    const nowSecs = Math.floor(Date.now() / 1000);
    vi.mocked(api.listNotes).mockResolvedValue([
      {
        id: "note-1",
        title: "Sprint Plan",
        content: "Sprint Plan\nFinish quick notes",
        isPinned: false,
        createdAt: nowSecs - 120,
        updatedAt: nowSecs - 60,
      },
    ]);
    vi.mocked(api.listSnippets).mockResolvedValue([]);
    vi.mocked(api.saveNote).mockImplementation(async (id, content) => {
      const firstLine =
        content
          .split("\n")
          .map((l) => l.trim())
          .find(Boolean) ?? "Untitled Note";
      return {
        id: id ?? "note-new",
        title: firstLine,
        content,
        isPinned: false,
        createdAt: nowSecs,
        updatedAt: nowSecs,
      };
    });
    vi.mocked(api.listClipboardItems).mockResolvedValue([
      {
        id: "clip-1",
        contentHash: "abc",
        contentType: "text",
        textContent: "cargo test --offline",
        previewText: "cargo test --offline",
        charCount: 20,
        sourceAppName: "WindowsTerminal.exe",
        sourceAppPath: null,
        isPinned: false,
        createdAt: nowSecs,
        lastCopiedAt: nowSecs,
      },
      {
        id: "clip-2",
        contentHash: "def",
        contentType: "image",
        textContent: "data:image/png;base64,iVBORw0KGgo=",
        previewText: "Screenshot (800×600)",
        charCount: 2048,
        sourceAppName: "SnippingTool.exe",
        sourceAppPath: null,
        isPinned: false,
        createdAt: nowSecs - 60,
        lastCopiedAt: nowSecs - 60,
      },
      {
        id: "clip-3",
        contentHash: "ghi",
        contentType: "color",
        textContent: "#60cdff",
        previewText: "#60cdff",
        charCount: 7,
        sourceAppName: "Figma.exe",
        sourceAppPath: null,
        isPinned: false,
        createdAt: nowSecs - 120,
        lastCopiedAt: nowSecs - 120,
      },
      {
        id: "clip-4",
        contentHash: "jkl",
        contentType: "file",
        textContent: "C:\\Temp\\report.pdf\nC:\\Temp\\notes.txt",
        previewText: "report.pdf (+1 files)",
        charCount: 2,
        sourceAppName: "explorer.exe",
        sourceAppPath: null,
        isPinned: false,
        createdAt: 1700000000,
        lastCopiedAt: 1700000000,
      },
    ]);
    vi.mocked(api.searchRoot).mockImplementation(async (q: string) => {
      if (q === "15% of 240") {
        return {
          calculator: {
            input: "15% of 240",
            result: "36",
            secondary: null,
            kindLabel: "Percentage",
            copyValue: "36",
          },
          items: [],
        };
      }
      return {
        calculator: null,
        items: [
          {
            id: "builtin:clipboard-history",
            kind: "command",
            name: "Clipboard History",
            subtitle: "Search and paste previously copied items",
            execPath: "",
            launchTarget: "",
            sourceKind: "builtin",
            isPinned: false,
            frecencyScore: 0,
            matchScore: 100,
            hitCount: 0,
          },
          {
            id: "app_1",
            kind: "app",
            name: "Visual Studio Code",
            subtitle: "start_menu_lnk",
            execPath: "C:\\Program Files\\VSCode\\Code.exe",
            launchTarget: "C:\\Program Files\\VSCode\\Code.exe",
            sourceKind: "start_menu_lnk",
            isPinned: false,
            frecencyScore: 10,
            matchScore: 90,
            hitCount: 1,
          },
        ],
      };
    });
  });

  it("renders inline calculator banner and copies on Enter", async () => {
    render(<App />);
    const input = await screen.findByLabelText("Search launcher");
    fireEvent.change(input, { target: { value: "15% of 240" } });

    const banner = await screen.findByTestId("calculator-banner");
    expect(banner).toHaveTextContent("36");
    expect(banner).toHaveTextContent("Expression");
    expect(banner).toHaveTextContent("Result");
    expect(screen.getByText('Use "15% of 240" with...')).toBeInTheDocument();
    expect(screen.getByText("Google Search")).toBeInTheDocument();

    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => {
      expect(api.copyTextAndHide).toHaveBeenCalledWith("36");
    });

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => {
      expect(api.openExternalUrl).toHaveBeenCalledWith(
        "https://www.google.com/search?q=15%25%20of%20240"
      );
    });
  });

  it("opens Action Panel via Ctrl+K and triggers Open Application", async () => {
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    const scrollIntoViewMock = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoViewMock;
    try {
      render(<App />);
      const input = await screen.findByLabelText("Search launcher");
      await screen.findByText("Visual Studio Code");

      const iconImg = await screen.findByAltText("Visual Studio Code");
      expect(iconImg).toHaveClass("app-icon-img");
      expect(iconImg).toHaveAttribute("src", "data:image/png;base64,iVBORw0KGgo=");

      scrollIntoViewMock.mockClear();
      fireEvent.keyDown(input, { key: "ArrowDown" });

      await waitFor(() => {
        expect(scrollIntoViewMock).toHaveBeenCalledWith({ block: "nearest" });
        const scrolledEl = scrollIntoViewMock.mock.instances[0] as HTMLElement;
        expect(scrolledEl).toHaveAttribute("aria-selected", "true");
        expect(scrolledEl).toHaveTextContent("Clipboard History");
      });

      fireEvent.keyDown(input, { key: "ArrowUp" });
      fireEvent.keyDown(input, { key: "k", ctrlKey: true });

      const menu = await screen.findByRole("menu", { name: "Item Actions" });
      expect(menu).toHaveTextContent("Run as Administrator");

      fireEvent.click(
        screen.getByRole("menuitem", { name: /Open Application/i })
      );
      await waitFor(() => {
        expect(api.launchAppItem).toHaveBeenCalledWith("app_1", "open");
      });
    } finally {
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    }
  });

  it("navigates into Clipboard History view and pastes selected item", async () => {
    render(<App />);
    const clipCmd = await screen.findByText("Clipboard History");
    fireEvent.click(clipCmd);

    const clipSearch = await screen.findByLabelText("Search clipboard history");
    const matches = await screen.findAllByText(/WindowsTerminal\.exe/);
    expect(matches.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Today")).toBeInTheDocument();
    expect(screen.getByText("Older")).toBeInTheDocument();

    fireEvent.keyDown(clipSearch, { key: "Enter" });
    await waitFor(() => {
      expect(api.pasteClipboardItem).toHaveBeenCalledWith("clip-1", true);
    });

    fireEvent.keyDown(clipSearch, { key: "ArrowDown" });
    const previewImg = await waitFor(() => {
      const el = document.querySelector("img.clip-image-preview");
      expect(el).not.toBeNull();
      return el as HTMLImageElement;
    });
    expect(previewImg).toHaveAttribute("src", "data:image/png;base64,iVBORw0KGgo=");
    expect(screen.getByText("2.0 KB")).toBeInTheDocument();

    selectCustomOption("Filter clipboard type", "Files Only");
    expect(await screen.findByText("C:\\Temp\\report.pdf")).toBeInTheDocument();
    expect(screen.getByText("report.pdf (+1 files)")).toBeInTheDocument();
    expect(screen.getByText("Files")).toBeInTheDocument();

    selectCustomOption("Filter clipboard type", "Colors Only");

    const colorPreview = await screen.findByTestId("clip-color-preview");
    expect(colorPreview.querySelector(".clip-color-card")).not.toBeNull();
    expect(colorPreview).toHaveTextContent("#60cdff");
    expect(screen.getByText("Information")).toBeInTheDocument();

    fireEvent.keyDown(clipSearch, { key: "k", ctrlKey: true });
    const clipMenu = await screen.findByRole("menu", { name: "Item Actions" });
    expect(clipMenu).toHaveTextContent("Pin Item");
    expect(clipMenu).toHaveTextContent("Clear Unpinned Items");
  });

  it("opens Settings view and saves updated preferences", async () => {
    render(<App />);
    await screen.findByText("Visual Studio Code");
    const input = screen.getByLabelText("Search launcher");

    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:settings",
          kind: "command",
          name: "Launcher Settings",
          subtitle: "Configure hotkey, calculator, and clipboard retention",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });
    fireEvent.change(input, { target: { value: "settings" } });

    const settingsCmd = await screen.findByText("Launcher Settings");
    fireEvent.click(settingsCmd);

    const hotkeyRecorder = await screen.findByRole("button", {
      name: "Global Hotkey",
    });
    expect(screen.getByTestId("settings-app-version")).toHaveTextContent(
      "v1.0.0"
    );
    expect(screen.getByTestId("settings-sidebar-version")).toHaveTextContent(
      "v1.0.0"
    );
    expect(
      screen.getByText(/Active fallback: Ctrl\+Alt\+Space/i)
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Apply" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Revert" })
    ).not.toBeInTheDocument();

    // Hotkeys require recording + explicit Apply
    fireEvent.click(hotkeyRecorder);
    fireEvent.keyDown(hotkeyRecorder, { key: " ", code: "Space", ctrlKey: true });
    expect(api.updateSettings).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ hotkey: "Ctrl+Space" })
      );
    });

    // Startup switch auto-saves immediately
    fireEvent.click(screen.getByLabelText("Launch at Windows Startup"));
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          hotkey: "Ctrl+Space",
          launchAtStartup: true,
        })
      );
    });

    // Appearance category: Indigo preset + Home Screen Items auto-save
    fireEvent.click(screen.getByRole("tab", { name: "Appearance" }));
    fireEvent.click(screen.getByLabelText("Accent color Indigo"));
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ accentColor: "#6e7bf2" })
      );
      expect(
        document.documentElement.style.getPropertyValue("--accent")
      ).toBe("#6e7bf2");
    });

    selectCustomOption("Home Screen Items", "Favorites + 5 Suggestions");
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ rootDisplayMode: "top_5" })
      );
    });

    // Search Files category: add custom folder auto-saves immediately
    fireEvent.click(screen.getByRole("tab", { name: "Search Files" }));
    fireEvent.change(screen.getByLabelText("Add search folder"), {
      target: { value: "D:\\01 Projects" },
    });
    fireEvent.click(screen.getByText("Add Folder"));

    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          hotkey: "Ctrl+Space",
          launchAtStartup: true,
          accentColor: "#6e7bf2",
          rootDisplayMode: "top_5",
          customSearchFolders: ["D:\\01 Projects"],
        })
      );
    });
  });

  it("groups pinned items under Favorites and unpinned items under Suggestions", async () => {
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "app_pinned",
          kind: "app",
          name: "Firefox",
          subtitle: "Application",
          execPath: "C:\\Program Files\\Mozilla Firefox\\firefox.exe",
          launchTarget: "C:\\Program Files\\Mozilla Firefox\\firefox.exe",
          sourceKind: "start_menu_lnk",
          isPinned: true,
          frecencyScore: 20,
          matchScore: 100,
          hitCount: 3,
        },
        {
          id: "builtin:settings",
          kind: "command",
          name: "Launcher Settings",
          subtitle: "Configure hotkey, calculator, and clipboard retention",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 90,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    const firefoxIcon = await screen.findByAltText("Firefox");
    expect(firefoxIcon.closest(".item-icon")).toBeNull();
    expect(screen.getByText("Favorites")).toBeInTheDocument();
    expect(screen.getByText("Suggestions")).toBeInTheDocument();
    expect(screen.getByText("Application")).toBeInTheDocument();
    expect(screen.getByText("Command")).toBeInTheDocument();
  });

  it("navigates into Search Files view, renders text preview + Metadata, and opens selected file", async () => {
    vi.mocked(api.getFilePreview).mockResolvedValueOnce({
      kind: "text",
      content: "fn main() {}",
      truncated: true,
    });
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:search-files",
          kind: "command",
          name: "Search Files",
          subtitle: "File Search",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    const searchFilesCmd = await screen.findByText("Search Files");
    fireEvent.click(searchFilesCmd);

    const fileInput = await screen.findByLabelText("Search files");
    expect(await screen.findByText("Metadata")).toBeInTheDocument();
    const textPreview = await screen.findByTestId("file-text-preview");
    expect(textPreview).toHaveTextContent("fn main() {}");
    expect(textPreview).toHaveTextContent("preview truncated");
    expect(screen.getByText("C:\\Users\\shawn\\Documents")).toBeInTheDocument();
    expect(screen.getByText("15.0 KB")).toBeInTheDocument();
    expect(screen.getByText("XLSX")).toBeInTheDocument();

    fireEvent.keyDown(fileInput, { key: "Enter" });
    await waitFor(() => {
      expect(api.openFileItem).toHaveBeenCalledWith(
        "C:\\Users\\shawn\\Documents\\budget.xlsx",
        false
      );
    });
  });

  it("navigates into Search Emoji & Symbols view, filters emojis, and pastes on Enter", async () => {
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:search-emoji",
          kind: "command",
          name: "Search Emoji & Symbols",
          subtitle: "Emoji Picker",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    const emojiCmd = await screen.findByText("Search Emoji & Symbols");
    fireEvent.click(emojiCmd);

    const emojiInput = await screen.findByLabelText("Search Emoji & Symbols");
    expect(screen.getByText("Frequently Used")).toBeInTheDocument();

    fireEvent.change(emojiInput, { target: { value: "rocket" } });
    fireEvent.keyDown(emojiInput, { key: "Enter" });

    await waitFor(() => {
      expect(api.pasteTextAndHide).toHaveBeenCalledWith("🚀");
    });
  });

  it("silently fetches and saves FX rates when cached rates are missing or stale", async () => {
    vi.mocked(api.getFxUpdatedAt).mockResolvedValueOnce(null);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ rates: { USD: 1, EUR: 0.91, IDR: 15950 } }),
    });
    vi.stubGlobal("fetch", fetchMock);
    try {
      render(<App />);
      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith("https://open.er-api.com/v6/latest/USD");
        expect(api.saveFxRates).toHaveBeenCalledWith({
          USD: 1,
          EUR: 0.91,
          IDR: 15950,
        });
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("hides unpinned suggestions and empty-state message in favorites_only mode when nothing is pinned", async () => {
    vi.mocked(api.getSettings).mockResolvedValueOnce({
      ...baseSettings,
      rootDisplayMode: "favorites_only",
    });

    render(<App />);
    await waitFor(() => {
      expect(api.getSettings).toHaveBeenCalled();
    });

    expect(screen.queryByText("Visual Studio Code")).not.toBeInTheDocument();
    expect(screen.queryByText("Suggestions")).not.toBeInTheDocument();
    expect(screen.queryByText(/No matching apps/i)).not.toBeInTheDocument();
  });

  it("opens Kill Running App view, kills selected process via Enter, and keeps launcher open", async () => {
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:kill-app",
          kind: "command",
          name: "Kill Running App",
          subtitle: "Force Close App",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    const killCmd = await screen.findByText("Kill Running App");
    fireEvent.click(killCmd);

    const procInput = await screen.findByLabelText("Filter running apps");
    expect(await screen.findByText("notepad.exe")).toBeInTheDocument();
    expect(screen.getByText("PID 4242")).toBeInTheDocument();

    fireEvent.keyDown(procInput, { key: "Enter" });
    await waitFor(() => {
      expect(api.killRunningApp).toHaveBeenCalledWith(4242);
    });
    expect(screen.queryByText("notepad.exe")).not.toBeInTheDocument();
    expect(screen.getByText("Killed notepad.exe (PID 4242)")).toBeInTheDocument();
  });

  it("opens Quick Notes, auto-saves edits, pastes via Ctrl+Enter, and creates new notes", async () => {
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:quick-notes",
          kind: "command",
          name: "Quick Notes",
          subtitle: "Scratchpad & Notes",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    const notesCmd = await screen.findByText("Quick Notes");
    fireEvent.click(notesCmd);

    const editor = (await screen.findByLabelText("Note content")) as HTMLTextAreaElement;
    await waitFor(() => {
      expect(api.listNotes).toHaveBeenCalledWith("");
      expect(editor.value).toBe("Sprint Plan\nFinish quick notes");
    });

    fireEvent.change(editor, { target: { value: "Updated sprint note" } });
    expect(screen.getByText(/Saving\.\.\./)).toBeInTheDocument();

    await waitFor(() => {
      expect(api.saveNote).toHaveBeenCalledWith("note-1", "Updated sprint note");
      expect(screen.getByText(/3 words · 19 chars · Saved/)).toBeInTheDocument();
    });

    fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });
    await waitFor(() => {
      expect(api.pasteTextAndHide).toHaveBeenCalledWith("Updated sprint note");
    });

    const newBtn = screen.getByLabelText("New note");
    fireEvent.click(newBtn);
    await waitFor(() => {
      expect(api.saveNote).toHaveBeenCalledWith(null, "");
      expect(editor.value).toBe("");
    });

    vi.mocked(api.listNotes).mockResolvedValueOnce([]);
    fireEvent.keyDown(editor, { key: "d", ctrlKey: true });
    await waitFor(() => {
      expect(api.deleteNote).toHaveBeenCalledWith("note-new");
    });
  });

  it("flushes unsaved Quick Notes edits on unmount", async () => {
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:quick-notes",
          kind: "command",
          name: "Quick Notes",
          subtitle: "Scratchpad & Notes",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    const { unmount } = render(<App />);
    const notesCmd = await screen.findByText("Quick Notes");
    fireEvent.click(notesCmd);

    const editor = (await screen.findByLabelText("Note content")) as HTMLTextAreaElement;
    await waitFor(() => {
      expect(editor.value).toBe("Sprint Plan\nFinish quick notes");
    });

    vi.mocked(api.saveNote).mockClear();
    fireEvent.change(editor, { target: { value: "Pending edit before unmount" } });
    expect(api.saveNote).not.toHaveBeenCalled();

    unmount();
    await waitFor(() => {
      expect(api.saveNote).toHaveBeenCalledWith("note-1", "Pending edit before unmount");
    });
  });

  it("opens Focus Timer, starts a 25m focus session, and displays active countdown in Root Search footer", async () => {
    vi.mocked(api.startFocusTimer).mockResolvedValueOnce({
      phase: "focus",
      remainingSecs: 1500,
      totalSecs: 1500,
      isRunning: true,
      label: "Write docs",
      completedSessions: 0,
      cycleId: "single",
      cycleName: "Single",
      cycleSession: 1,
      cycleTotalSessions: 1,
      nextPhase: "long_break",
      nextPhaseSecs: 900,
      cycleCompleted: false,
    });
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:focus-timer",
          kind: "command",
          name: "Focus Timer",
          subtitle: "Pomodoro Focus & Break Timer",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    const focusCmd = await screen.findByText("Focus Timer");
    fireEvent.click(focusCmd);

    const taskInput = await screen.findByLabelText("Focus task label");
    fireEvent.change(taskInput, { target: { value: "Write docs" } });
    fireEvent.click(screen.getByText("Start Focus"));

    await waitFor(() => {
      expect(api.startFocusTimer).toHaveBeenCalledWith("focus", 1500, "Write docs");
    });

    fireEvent.click(screen.getByLabelText("Back to launcher"));
    const footerFocus = await screen.findByTestId("footer-focus-status");
    expect(footerFocus).toHaveTextContent("Focus · 25:00");
  });

  it("supports additional focus presets and custom focus duration", async () => {
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:focus-timer",
          kind: "command",
          name: "Focus Timer",
          subtitle: "Pomodoro Focus & Break Timer",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    const focusCmd = await screen.findByText("Focus Timer");
    fireEvent.click(focusCmd);

    const preset45 = await screen.findByRole("button", { name: "45m" });
    fireEvent.click(preset45);

    await waitFor(() => {
      expect(api.startFocusTimer).toHaveBeenCalledWith("focus", 2700, undefined);
    });

    fireEvent.click(screen.getByRole("button", { name: "Custom" }));
    const customInput = await screen.findByLabelText("Custom focus minutes");
    fireEvent.change(customInput, { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: "Start Custom" }));

    await waitFor(() => {
      expect(api.startFocusTimer).toHaveBeenCalledWith("focus", 2400, undefined);
    });
  });

  it("opens Color Picker, displays picked HEX/RGB/HSL formats, and copies selected format", async () => {
    const sampleColor = {
      r: 59,
      g: 130,
      b: 246,
      hex: "#3B82F6",
      hexLower: "#3b82f6",
      rgb: "rgb(59, 130, 246)",
      hsl: "hsl(217, 91%, 60%)",
      x: 420,
      y: 260,
    };
    vi.mocked(api.pickScreenColor).mockResolvedValueOnce(sampleColor);
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:color-picker",
          kind: "command",
          name: "Color Picker",
          subtitle: "Pick a pixel color from screen (Eyedropper)",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    const pickerCmd = await screen.findByText("Color Picker");
    fireEvent.click(pickerCmd);

    await waitFor(() => {
      expect(api.pickScreenColor).toHaveBeenCalledTimes(1);
    });

    expect(await screen.findByTestId("picked-color-swatch")).toBeInTheDocument();
    expect(screen.getByText("#3b82f6")).toBeInTheDocument();
    expect(screen.getByText("rgb(59, 130, 246)")).toBeInTheDocument();
    expect(screen.getByText("hsl(217, 91%, 60%)")).toBeInTheDocument();

    fireEvent.click(screen.getByText("rgb(59, 130, 246)"));
    expect(api.copyTextAndHide).toHaveBeenCalledWith("rgb(59, 130, 246)");

    fireEvent.click(screen.getByRole("button", { name: /Pick Again/i }));
    await waitFor(() => {
      expect(api.pickScreenColor).toHaveBeenCalledTimes(2);
    });
  });

  it("hides list and footer and shrinks window in search_bar_only mode until user types, showing inline focus pill", async () => {
    vi.mocked(api.getSettings).mockResolvedValueOnce({
      ...baseSettings,
      rootDisplayMode: "search_bar_only",
    });
    vi.mocked(api.getFocusTimer).mockResolvedValueOnce({
      phase: "focus",
      remainingSecs: 1500,
      totalSecs: 1500,
      isRunning: true,
      label: "Deep work",
      completedSessions: 0,
      cycleId: "single",
      cycleName: "Single",
      cycleSession: 1,
      cycleTotalSessions: 1,
      nextPhase: "long_break",
      nextPhaseSecs: 900,
      cycleCompleted: false,
    });
    vi.mocked(api.searchRoot).mockResolvedValue({
      calculator: null,
      items: [
        {
          id: "app_pinned",
          kind: "app",
          name: "Pinned App",
          subtitle: "Application",
          execPath: "C:\\Pinned.exe",
          launchTarget: "C:\\Pinned.exe",
          sourceKind: "start_menu_lnk",
          isPinned: true,
          frecencyScore: 100,
          matchScore: 100,
          hitCount: 5,
        },
      ],
    });

    render(<App />);

    await waitFor(() => {
      expect(api.setLauncherCompact).toHaveBeenLastCalledWith(true);
    });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.queryByText("Super Command")).not.toBeInTheDocument();
    expect(screen.getByTestId("searchbar-focus-status")).toHaveTextContent(
      "Focus · 25:00"
    );

    const input = screen.getByLabelText("Search launcher");
    fireEvent.change(input, { target: { value: "pin" } });

    await waitFor(() => {
      expect(api.setLauncherCompact).toHaveBeenLastCalledWith(false);
    });
    expect(await screen.findByRole("listbox")).toBeInTheDocument();
    expect(screen.getByText("Pinned App")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "" } });
    await waitFor(() => {
      expect(api.setLauncherCompact).toHaveBeenLastCalledWith(true);
    });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("live-previews and auto-saves custom HEX accent color, ignores invalid HEX, and supports 2-click Reset to Defaults", async () => {
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:settings",
          kind: "command",
          name: "Launcher Settings",
          subtitle: "Configure hotkey, calculator, and clipboard retention",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    const settingsCmd = await screen.findByText("Launcher Settings");
    fireEvent.click(settingsCmd);

    fireEvent.click(await screen.findByRole("tab", { name: "Appearance" }));
    const hexInput = await screen.findByLabelText("Custom accent hex");
    fireEvent.change(hexInput, { target: { value: "#facc15" } });
    await waitFor(() => {
      expect(document.documentElement.style.getPropertyValue("--accent")).toBe("#facc15");
      expect(document.documentElement.style.getPropertyValue("--accent-fg")).toBe("#111111");
    });

    fireEvent.change(hexInput, { target: { value: "#2563EB" } });
    await waitFor(() => {
      expect(document.documentElement.style.getPropertyValue("--accent")).toBe("#2563eb");
      expect(document.documentElement.style.getPropertyValue("--accent-fg")).toBe("#ffffff");
    });

    // Incomplete/invalid hex does not overwrite valid accent
    fireEvent.change(hexInput, { target: { value: "#12" } });
    expect(document.documentElement.style.getPropertyValue("--accent")).toBe("#2563eb");

    // Debounced auto-save commits normalized #2563eb
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          accentColor: "#2563eb",
        })
      );
    });

    // 2-click Reset to Defaults restores default Lagoon accent
    fireEvent.click(screen.getByRole("button", { name: /Reset to Defaults/i }));
    fireEvent.click(screen.getByRole("button", { name: /Confirm Reset/i }));

    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenLastCalledWith(
        expect.objectContaining({
          hotkey: "Alt+Space",
          accentColor: "#00b4d8",
          backgroundColor: "#191919",
        })
      );
      expect(document.documentElement.style.getPropertyValue("--accent")).toBe("#00b4d8");
    });
  });

  it("supports Background Theme presets, custom light/dark HEX auto-derivation, and Reset to Defaults", async () => {
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:settings",
          kind: "command",
          name: "Launcher Settings",
          subtitle: "Configure hotkey, calculator, and clipboard retention",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    fireEvent.click(await screen.findByText("Launcher Settings"));
    fireEvent.click(await screen.findByRole("tab", { name: "Appearance" }));

    fireEvent.click(screen.getByLabelText("Background theme Dark Lagoon"));
    await waitFor(() => {
      expect(document.documentElement.style.getPropertyValue("--bg-shell")).toBe("#070d1f");
      expect(document.documentElement.style.getPropertyValue("--bg-surface")).toBe("#0d1730");
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          backgroundColor: "#070d1f",
        })
      );
    });

    const bgHexInput = await screen.findByLabelText("Custom background hex");
    fireEvent.change(bgHexInput, { target: { value: "#f4f6f8" } });
    await waitFor(() => {
      expect(document.documentElement.style.getPropertyValue("--bg-shell")).toBe("#f4f6f8");
      expect(document.documentElement.style.getPropertyValue("--text-primary")).toBe("#111827");
    });

    // Incomplete/invalid hex does not overwrite valid background
    fireEvent.change(bgHexInput, { target: { value: "#zz" } });
    expect(document.documentElement.style.getPropertyValue("--bg-shell")).toBe("#f4f6f8");

    // Debounced auto-save commits normalized #f4f6f8
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          backgroundColor: "#f4f6f8",
        })
      );
    });

    // 2-click Reset to Defaults restores default Charcoal background
    fireEvent.click(screen.getByRole("button", { name: /Reset to Defaults/i }));
    fireEvent.click(screen.getByRole("button", { name: /Confirm Reset/i }));

    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenLastCalledWith(
        expect.objectContaining({
          backgroundColor: "#191919",
        })
      );
      expect(document.documentElement.style.getPropertyValue("--bg-shell")).toBe("#191919");
    });
  });

  it("live-previews, auto-saves, and resets Font Family, Font Size, Monospace Font, and UI Density", async () => {
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:settings",
          kind: "command",
          name: "Launcher Settings",
          subtitle: "Configure hotkey, calculator, and clipboard retention",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    fireEvent.click(await screen.findByText("Launcher Settings"));
    fireEvent.click(await screen.findByRole("tab", { name: "Appearance" }));

    // Preset Font Family -> inter
    selectCustomOption("Font Family", "Inter");
    await waitFor(() => {
      expect(document.documentElement.style.getPropertyValue("--font-sans")).toContain('"Inter"');
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ fontFamily: "inter" })
      );
    });

    // Custom Font Family -> "Poppins"
    selectCustomOption("Font Family", "Custom Font...");
    const customFontInput = await screen.findByLabelText("Custom font family");
    fireEvent.change(customFontInput, { target: { value: "Poppins" } });
    await waitFor(() => {
      expect(document.documentElement.style.getPropertyValue("--font-sans")).toContain('"Poppins"');
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ fontFamily: "Poppins" })
      );
    });

    // Font Size -> 16px via Segmented Control
    fireEvent.click(screen.getByRole("radio", { name: "16px" }));
    await waitFor(() => {
      expect(document.documentElement.style.getPropertyValue("--font-size-base")).toBe("16px");
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ fontSize: 16 })
      );
    });

    // Monospace Font -> jetbrains
    selectCustomOption("Monospace Font", "JetBrains Mono");
    await waitFor(() => {
      expect(document.documentElement.style.getPropertyValue("--font-mono")).toContain(
        '"JetBrains Mono"'
      );
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ monoFontFamily: "jetbrains" })
      );
    });

    // UI Density -> Compact via Segmented Control
    fireEvent.click(screen.getByRole("radio", { name: "Compact" }));
    await waitFor(() => {
      expect(document.documentElement.style.getPropertyValue("--row-pad-y")).toBe("5px");
      expect(document.documentElement.style.getPropertyValue("--item-gap")).toBe("7px");
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ uiDensity: "compact" })
      );
    });

    // 2-click Reset to Defaults restores defaults
    fireEvent.click(screen.getByRole("button", { name: /Reset to Defaults/i }));
    fireEvent.click(screen.getByRole("button", { name: /Confirm Reset/i }));

    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenLastCalledWith(
        expect.objectContaining({
          fontFamily: "system",
          fontSize: 14,
          monoFontFamily: "cascadia",
          uiDensity: "comfortable",
        })
      );
      expect(document.documentElement.style.getPropertyValue("--font-size-base")).toBe("14px");
      expect(document.documentElement.style.getPropertyValue("--row-pad-y")).toBe("9px");
    });
  });

  it("records hotkeys via keycap recorder, cancels recording on Escape without closing Settings, clears Clipboard Hotkey, and shows Apply/Revert contextually", async () => {
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:settings",
          kind: "command",
          name: "Launcher Settings",
          subtitle: "Configure hotkey, calculator, and clipboard retention",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    fireEvent.click(await screen.findByText("Launcher Settings"));

    const globalBtn = await screen.findByRole("button", { name: "Global Hotkey" });
    const clipBtn = screen.getByRole("button", { name: "Clipboard Hotkey" });
    expect(globalBtn).toHaveTextContent("Alt");
    expect(globalBtn).toHaveTextContent("Space");
    expect(clipBtn).toHaveTextContent("Ctrl");
    expect(clipBtn).toHaveTextContent("Shift");
    expect(clipBtn).toHaveTextContent("V");
    expect(
      screen.queryByRole("button", { name: "Apply" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Revert" })
    ).not.toBeInTheDocument();

    // Enter recording mode
    fireEvent.click(globalBtn);
    expect(globalBtn).toHaveTextContent("Press shortcut...");

    // Standalone modifier is ignored
    fireEvent.keyDown(window, { key: "Control", ctrlKey: true });
    expect(globalBtn).toHaveTextContent("Press shortcut...");

    // Escape cancels recording without closing Settings
    fireEvent.keyDown(window, { key: "Escape" });
    expect(globalBtn).toHaveTextContent("Alt");
    expect(globalBtn).toHaveTextContent("Space");
    expect(
      screen.getByRole("tabpanel", { name: "General" })
    ).toBeInTheDocument();

    // Record Ctrl+Shift+K -> shows Apply & Revert
    fireEvent.click(globalBtn);
    fireEvent.keyDown(window, {
      key: "k",
      code: "KeyK",
      ctrlKey: true,
      shiftKey: true,
    });
    expect(globalBtn).toHaveTextContent("Ctrl");
    expect(globalBtn).toHaveTextContent("Shift");
    expect(globalBtn).toHaveTextContent("K");
    expect(screen.getByRole("button", { name: "Apply" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Revert" })).toBeInTheDocument();

    // Revert restores Alt+Space and hides Apply & Revert
    fireEvent.click(screen.getByRole("button", { name: "Revert" }));
    expect(globalBtn).toHaveTextContent("Alt");
    expect(globalBtn).toHaveTextContent("Space");
    expect(
      screen.queryByRole("button", { name: "Apply" })
    ).not.toBeInTheDocument();

    // Clear Clipboard Hotkey -> shows Disabled & Apply
    fireEvent.click(
      screen.getByRole("button", { name: "Clear Clipboard Hotkey" })
    );
    expect(clipBtn).toHaveTextContent("Disabled");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          hotkey: "Alt+Space",
          clipboardHotkey: "",
        })
      );
    });
  });

  it("requires confirmation before executing destructive power actions and executes quick toggles directly", async () => {
    vi.mocked(api.searchRoot).mockResolvedValue({
      calculator: null,
      items: [
        {
          id: "builtin:sys-toggle-mute",
          kind: "command",
          name: "System: Toggle Mute",
          subtitle: "Mute or unmute Windows master volume",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
        {
          id: "builtin:sys-restart",
          kind: "command",
          name: "System: Restart",
          subtitle: "Restart Windows immediately (confirmation required)",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 95,
          hitCount: 0,
        },
      ],
    });

    render(<App />);

    const muteCmd = await screen.findByText("System: Toggle Mute");
    fireEvent.click(muteCmd);
    await waitFor(() => {
      expect(api.launchAppItem).toHaveBeenCalledWith("builtin:sys-toggle-mute", "open");
    });

    const restartCmd = screen.getByText("System: Restart");
    fireEvent.click(restartCmd);

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Restart Windows?");
    expect(api.launchAppItem).not.toHaveBeenCalledWith("builtin:sys-restart", "open");

    fireEvent.click(screen.getByRole("button", { name: /Cancel/i }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(api.launchAppItem).not.toHaveBeenCalledWith("builtin:sys-restart", "open");

    fireEvent.click(restartCmd);
    await screen.findByRole("alertdialog");
    fireEvent.click(screen.getByRole("button", { name: "Restart" }));

    await waitFor(() => {
      expect(api.launchAppItem).toHaveBeenCalledWith("builtin:sys-restart", "open");
    });
  });

  it("supports Ctrl+Enter auto-paste on calculator results and setting custom item alias via Ctrl+K", async () => {
    vi.mocked(api.searchRoot).mockResolvedValue({
      calculator: {
        input: "15% of 240",
        result: "36",
        secondary: null,
        kindLabel: "Percentage",
        copyValue: "36",
      },
      items: [
        {
          id: "builtin:clipboard-history",
          kind: "command",
          name: "Clipboard History",
          subtitle: "Search and paste previously copied items",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
          alias: "cb",
        },
      ],
    });

    render(<App />);
    const input = screen.getByLabelText("Search launcher");
    fireEvent.change(input, { target: { value: "15% of 240" } });

    await screen.findByTestId("calculator-banner");
    expect(screen.getByText("cb")).toBeInTheDocument();

    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
    await waitFor(() => {
      expect(api.pasteTextAndHide).toHaveBeenCalledWith("36");
    });

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "k", ctrlKey: true });

    const aliasAction = await screen.findByText("Edit Alias (cb)");
    fireEvent.click(aliasAction);

    const aliasInput = await screen.findByLabelText("Item alias");
    fireEvent.change(aliasInput, { target: { value: "clip" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Alias" }));

    await waitFor(() => {
      expect(api.setItemAlias).toHaveBeenCalledWith(
        "builtin:clipboard-history",
        "clip"
      );
    });
  });

  it("displays Focus Timer statistics, recent history, custom daily goal update, and session deletion", async () => {
    const initialStats = {
      todaySessions: 2,
      todaySecs: 3000,
      weekSessions: 3,
      weekSecs: 4500,
      totalSessions: 5,
      totalSecs: 7500,
      currentStreakDays: 2,
      dailyGoal: { dailySessions: 4, dailyMinutes: 120 },
      last7Days: [
        { date: "2026-11-27", dayLabel: "Fri", sessions: 0, totalSecs: 0 },
        { date: "2026-11-28", dayLabel: "Sat", sessions: 0, totalSecs: 0 },
        { date: "2026-11-29", dayLabel: "Sun", sessions: 0, totalSecs: 0 },
        { date: "2026-11-30", dayLabel: "Mon", sessions: 0, totalSecs: 0 },
        { date: "2026-12-01", dayLabel: "Tue", sessions: 0, totalSecs: 0 },
        { date: "2026-12-02", dayLabel: "Wed", sessions: 1, totalSecs: 1500 },
        { date: "2026-12-03", dayLabel: "Thu", sessions: 2, totalSecs: 3000 },
      ],
      recentSessions: [
        {
          id: "sess-1",
          label: "Build Stats Feature",
          durationSecs: 1500,
          completedAt: Math.floor(Date.now() / 1000) - 120,
        },
      ],
    };
    vi.mocked(api.getFocusStats).mockResolvedValue(initialStats);
    vi.mocked(api.updateFocusGoal).mockResolvedValueOnce({
      ...initialStats,
      dailyGoal: { dailySessions: 6, dailyMinutes: 180 },
    });
    vi.mocked(api.deleteFocusSession).mockResolvedValueOnce({
      ...initialStats,
      todaySessions: 1,
      recentSessions: [],
    });
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:focus-timer",
          kind: "command",
          name: "Focus Timer",
          subtitle: "Pomodoro Focus & Break Timer",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
          alias: "ft",
        },
      ],
    });

    render(<App />);
    const focusCmd = await screen.findByText("Focus Timer");
    fireEvent.click(focusCmd);

    expect(await screen.findByTestId("focus-goal-mini")).toHaveTextContent(
      "Today: 2/4 sessions · 50/120m"
    );

    const autoCycleSwitch = screen.getByRole("switch", {
      name: "Auto Cycle",
    });
    expect(autoCycleSwitch).toBeChecked();
    fireEvent.click(autoCycleSwitch);
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ autoCycle: false })
      );
    });

    const headerStreak = await screen.findByTestId("focus-streak-pill");
    expect(headerStreak).toHaveTextContent("2d");
    expect(headerStreak.querySelector("svg")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Stats/i }));
    expect(await screen.findByText("Build Stats Feature")).toBeInTheDocument();
    const streakKpi = screen.getByTestId("focus-streak-kpi");
    expect(streakKpi).toHaveTextContent("2d");
    expect(streakKpi).toHaveTextContent("Keep it going");
    expect(streakKpi.querySelector("svg")).toBeInTheDocument();
    expect(streakKpi).not.toHaveTextContent(/Streak/i);

    fireEvent.click(screen.getByRole("button", { name: "Edit Goal" }));
    fireEvent.change(screen.getByLabelText("Goal sessions"), {
      target: { value: "6" },
    });
    fireEvent.change(screen.getByLabelText("Goal minutes"), {
      target: { value: "180" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Goal" }));

    await waitFor(() => {
      expect(api.updateFocusGoal).toHaveBeenCalledWith(6, 180);
      expect(screen.getByText("2 / 6 (33%)")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText("Delete session Build Stats Feature"));
    await waitFor(() => {
      expect(api.deleteFocusSession).toHaveBeenCalledWith("sess-1");
    });
  });

  it("opens Bantuan view, switches sidebar categories, and filters help topics via search", async () => {
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:help",
          kind: "command",
          name: "Bantuan",
          subtitle: "Panduan fitur, shortcut, dan cara kerja",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
          alias: "help",
        },
      ],
    });

    render(<App />);
    const helpCmd = await screen.findByText("Bantuan");
    fireEvent.click(helpCmd);

    expect(await screen.findByText("Menggunakan Root Search")).toBeInTheDocument();
    expect(screen.getByText("Alias Bawaan & Alias Kustom")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Fokus & Color Picker" }));
    expect(
      await screen.findByText("Focus Timer, Riwayat & Target Harian")
    ).toBeInTheDocument();
    expect(screen.getByText("Color Picker (Eyedropper Layar)")).toBeInTheDocument();

    const searchInput = screen.getByLabelText("Cari bantuan");
    fireEvent.change(searchInput, { target: { value: "Ctrl+Enter" } });

    expect(await screen.findByTestId("help-match-count")).toBeInTheDocument();
    expect(screen.getByText("Salin & Quick Auto-Paste")).toBeInTheDocument();
    expect(screen.getByText("Quick Notes")).toBeInTheDocument();
    expect(
      screen.queryByText("Color Picker (Eyedropper Layar)")
    ).not.toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: "sha256" } });
    expect(await screen.findByText("Ekspresi yang Didukung")).toBeInTheDocument();
  });

  it("supports configuring Color Picker copy format in Settings and displays copied format badge", async () => {
    vi.mocked(api.getSettings).mockResolvedValue({
      ...baseSettings,
      colorPickerFormat: "rgb",
    });
    vi.mocked(api.pickScreenColor).mockResolvedValueOnce({
      r: 59,
      g: 130,
      b: 246,
      hex: "#3B82F6",
      hexLower: "#3b82f6",
      rgb: "rgb(59, 130, 246)",
      hsl: "hsl(217, 91%, 60%)",
      x: 120,
      y: 240,
    });
    vi.mocked(api.searchRoot).mockResolvedValue({
      calculator: null,
      items: [
        {
          id: "builtin:color-picker",
          kind: "command",
          name: "Color Picker",
          subtitle: "Pick any pixel color from the screen",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
          alias: "cp",
        },
        {
          id: "builtin:settings",
          kind: "command",
          name: "Launcher Settings",
          subtitle: "Configure hotkey, calculator, and clipboard retention",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 95,
          hitCount: 0,
          alias: "set",
        },
      ],
    });

    render(<App />);
    const settingsCmd = await screen.findByText("Launcher Settings");
    fireEvent.click(settingsCmd);

    fireEvent.click(await screen.findByRole("tab", { name: "Appearance" }));
    const fmtSelect = await screen.findByRole("combobox", {
      name: "Color Picker Copy Format",
    });
    expect(fmtSelect).toHaveTextContent(/RGB/i);
    selectCustomOption("Color Picker Copy Format", /HSL/i);

    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ colorPickerFormat: "hsl" })
      );
    });

    fireEvent.click(screen.getByLabelText("Back to launcher"));
    const pickerCmd = await screen.findByText("Color Picker");
    fireEvent.click(pickerCmd);

    const swatch = await screen.findByTestId("picked-color-swatch");
    expect(swatch).toHaveTextContent(
      "Copied hsl(217, 91%, 60%) to clipboard"
    );
  });

  it("opens Switch Running Window view, filters windows, and focuses selected window on Enter", async () => {
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:switch-window",
          kind: "command",
          name: "Switch Running Window",
          subtitle: "Jump to an open application window",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
          alias: "sw",
        },
      ],
    });
    vi.mocked(api.listOpenWindows).mockImplementation(async (q: string) => {
      const all = [
        {
          hwnd: 1001,
          pid: 500,
          name: "Code.exe",
          title: "rea-raycast - Visual Studio Code",
          execPath: "C:\\VSCode\\Code.exe",
          isMinimized: false,
        },
        {
          hwnd: 1002,
          pid: 500,
          name: "Code.exe",
          title: "Docs - Visual Studio Code",
          execPath: "C:\\VSCode\\Code.exe",
          isMinimized: true,
        },
      ];
      const trimmed = q.trim().toLowerCase();
      return trimmed
        ? all.filter(
            (w) =>
              w.title.toLowerCase().includes(trimmed) ||
              w.name.toLowerCase().includes(trimmed)
          )
        : all;
    });

    render(<App />);
    const swCmd = await screen.findByText("Switch Running Window");
    fireEvent.click(swCmd);

    expect(
      await screen.findByText("rea-raycast - Visual Studio Code")
    ).toBeInTheDocument();
    expect(screen.getByText("Docs - Visual Studio Code")).toBeInTheDocument();
    expect(screen.getByText("Minimized")).toBeInTheDocument();

    const filterInput = screen.getByLabelText("Filter open windows");
    fireEvent.change(filterInput, { target: { value: "Docs" } });

    await waitFor(() => {
      expect(api.listOpenWindows).toHaveBeenCalledWith("Docs");
      expect(
        screen.queryByText("rea-raycast - Visual Studio Code")
      ).not.toBeInTheDocument();
    });

    fireEvent.keyDown(filterInput, { key: "Enter" });
    await waitFor(() => {
      expect(api.focusOpenWindow).toHaveBeenCalledWith(1002);
    });
  });

  it("opens Snippets view, creates and saves a snippet with placeholders, pastes, and deletes it", async () => {
    const nowSecs = Math.floor(Date.now() / 1000);
    let storedSnippets = [
      {
        id: "snip-1",
        name: "Email Signature",
        keyword: "!sig",
        content: "Best regards,\nShawn",
        createdAt: nowSecs - 100,
        updatedAt: nowSecs - 50,
      },
    ];
    vi.mocked(api.listSnippets).mockImplementation(async () => storedSnippets);
    vi.mocked(api.saveSnippet).mockImplementation(
      async (id, name, keyword, content) => {
        const entry = {
          id: id ?? "snip-2",
          name,
          keyword,
          content,
          createdAt: nowSecs,
          updatedAt: nowSecs + 1,
        };
        storedSnippets = [entry, ...storedSnippets.filter((s) => s.id !== entry.id)];
        return entry;
      }
    );
    vi.mocked(api.deleteSnippet).mockImplementation(async (id) => {
      storedSnippets = storedSnippets.filter((s) => s.id !== id);
    });
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:snippets",
          kind: "command",
          name: "Snippets",
          subtitle: "Save & paste reusable text templates",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
          alias: "sn",
        },
      ],
    });

    render(<App />);
    const snippetsCmd = await screen.findByText("Snippets");
    fireEvent.click(snippetsCmd);

    expect(await screen.findByText("Email Signature")).toBeInTheDocument();
    expect(screen.getByText("!sig")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "New snippet" }));
    fireEvent.change(screen.getByLabelText("Snippet name"), {
      target: { value: "Daily Standup" },
    });
    fireEvent.change(screen.getByLabelText("Snippet keyword"), {
      target: { value: "!standup" },
    });
    fireEvent.change(screen.getByLabelText("Snippet content"), {
      target: { value: "Date: {date}\nClip: {clipboard}" },
    });

    fireEvent.click(screen.getByRole("button", { name: /^Save$/i }));
    await waitFor(() => {
      expect(api.saveSnippet).toHaveBeenCalledWith(
        null,
        "Daily Standup",
        "!standup",
        "Date: {date}\nClip: {clipboard}"
      );
    });
    expect(await screen.findByText("!standup")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Paste$/i }));
    await waitFor(() => {
      expect(api.pasteSnippet).toHaveBeenCalledWith(
        "Date: {date}\nClip: {clipboard}"
      );
    });

    fireEvent.click(screen.getByLabelText("Delete snippet"));
    await waitFor(() => {
      expect(api.deleteSnippet).toHaveBeenCalledWith("snip-2");
    });
  });

  it("supports Quick Reminder creation from Root Search, active countdown pill, and fired alert dismissal", async () => {
    const firedHandlers: Array<
      (ev: { id: string; title: string; durationSecs: number }) => void
    > = [];
    vi.mocked(api.onReminderFired).mockImplementation(async (cb) => {
      firedHandlers.push(cb);
      return () => {};
    });
    vi.mocked(api.addQuickReminder).mockImplementation(async (title, durationSecs) => ({
      id: "rem-1",
      title,
      durationSecs,
      endsAt: Math.floor(Date.now() / 1000) + durationSecs,
    }));
    vi.mocked(api.cancelQuickReminder).mockResolvedValue([]);
    vi.mocked(api.searchRoot).mockImplementation(async (q: string) => ({
      calculator: null,
      reminderDraft: q.startsWith("timer 10m")
        ? {
            title: "matikan kompor",
            durationSecs: 600,
            formattedDuration: "10m 00s",
          }
        : null,
      items: [],
    }));

    render(<App />);
    const input = screen.getByLabelText("Search launcher");
    fireEvent.change(input, { target: { value: "timer 10m matikan kompor" } });

    const banner = await screen.findByTestId("reminder-banner");
    expect(banner).toHaveTextContent("Set Reminder: 10m 00s — matikan kompor");

    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => {
      expect(api.addQuickReminder).toHaveBeenCalledWith("matikan kompor", 600);
    });

    const pill = await screen.findByTestId("active-reminder-pill");
    expect(pill).toHaveTextContent("matikan kompor");

    expect(firedHandlers.length).toBeGreaterThan(0);
    firedHandlers[0]({ id: "rem-1", title: "matikan kompor", durationSecs: 600 });
    const dialog = await screen.findByTestId("reminder-fired-dialog");
    expect(dialog).toHaveTextContent("Reminder: matikan kompor");

    fireEvent.click(screen.getByRole("button", { name: /Dismiss/i }));
    await waitFor(() => {
      expect(screen.queryByTestId("reminder-fired-dialog")).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText("Cancel reminder matikan kompor"));
    await waitFor(() => {
      expect(api.cancelQuickReminder).toHaveBeenCalledWith("rem-1");
    });
  });

  it("opens System Info view, renders metrics, and copies selected metric on Enter", async () => {
    vi.mocked(api.getSystemInfo).mockResolvedValue({
      cpuUsagePct: 24.5,
      memoryUsedGb: 10.2,
      memoryTotalGb: 32.0,
      memoryUsedPct: 32,
      diskDrive: "C:",
      diskFreeGb: 180.5,
      diskTotalGb: 500.0,
      diskUsedPct: 64,
      batteryLabel: "85% (Charging)",
      batteryPct: 85,
      isCharging: true,
      localIp: "192.168.1.42",
    });
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:system-info",
          kind: "command",
          name: "System Info",
          subtitle: "CPU, RAM, Disk, Battery & Local IP",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
          alias: "sys",
        },
      ],
    });

    render(<App />);
    const sysCmd = await screen.findByText("System Info");
    fireEvent.click(sysCmd);

    expect(await screen.findByText("24.5%")).toBeInTheDocument();
    expect(screen.getByText("10.2 / 32.0 GB (32%)")).toBeInTheDocument();
    expect(screen.getByText("180.5 GB free / 500.0 GB (64% used)")).toBeInTheDocument();
    expect(screen.getByText("85% (Charging)")).toBeInTheDocument();
    expect(screen.getByText("192.168.1.42")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Enter" });
    await waitFor(() => {
      expect(api.copyTextAndHide).toHaveBeenCalledWith("24.5%");
    });
  });

  it("filters ActionPanel items via bottom Search input and closes on Escape", async () => {
    render(<App />);
    await screen.findByText("Visual Studio Code");

    const input = screen.getByLabelText("Search launcher");
    // Visual Studio Code (app_1, frecencyScore: 10) is already selected in Suggestions
    fireEvent.keyDown(input, { key: "k", ctrlKey: true });

    const menu = await screen.findByRole("menu", { name: "Item Actions" });
    expect(menu).toHaveTextContent("Actions");
    const actionSearch = screen.getByLabelText("Search actions");
    expect(actionSearch).toHaveFocus();

    fireEvent.change(actionSearch, { target: { value: "admin" } });
    expect(menu).toHaveTextContent("Run as Administrator");
    expect(menu).not.toHaveTextContent("Open Containing Folder");

    fireEvent.keyDown(actionSearch, { key: "Enter" });
    await waitFor(() => {
      expect(api.launchAppItem).toHaveBeenCalledWith(
        "app_1",
        "runAsAdmin"
      );
    });
    expect(
      screen.queryByRole("menu", { name: "Item Actions" })
    ).not.toBeInTheDocument();

    // Re-open ActionPanel and verify Escape closes it without hiding launcher
    fireEvent.keyDown(input, { key: "k", ctrlKey: true });
    expect(
      await screen.findByRole("menu", { name: "Item Actions" })
    ).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(
      screen.queryByRole("menu", { name: "Item Actions" })
    ).not.toBeInTheDocument();
  });

  it("supports Quick Tasks create, status grouping with counts, ActionPanel priority/status updates, and deletion", async () => {
    let storedTasks: TaskItem[] = [
      {
        id: "t1",
        title: "Refactor ActionPanel",
        status: "in_progress",
        priority: "high",
        dueDate: "2026-12-08",
        createdAt: 100,
        updatedAt: 200,
      },
      {
        id: "t2",
        title: "Write release notes",
        status: "todo",
        priority: "medium",
        dueDate: null,
        createdAt: 110,
        updatedAt: 150,
      },
    ];

    vi.mocked(api.listTasks).mockImplementation(async (q: string) => {
      const clean = q.trim().toLowerCase();
      if (!clean) return [...storedTasks];
      return storedTasks.filter(
        (t) =>
          t.title.toLowerCase().includes(clean) ||
          t.status.toLowerCase().includes(clean) ||
          t.priority.toLowerCase().includes(clean)
      );
    });
    vi.mocked(api.saveTask).mockImplementation(
      async (id, title, status, priority, dueDate) => {
        if (id) {
          storedTasks = storedTasks.map((t) =>
            t.id === id
              ? { ...t, title, status, priority, dueDate, updatedAt: 999 }
              : t
          );
          return storedTasks.find((t) => t.id === id)!;
        }
        const created = {
          id: "t3",
          title,
          status,
          priority,
          dueDate,
          createdAt: 500,
          updatedAt: 500,
        };
        storedTasks = [created, ...storedTasks];
        return created;
      }
    );
    vi.mocked(api.deleteTask).mockImplementation(async (id) => {
      storedTasks = storedTasks.filter((t) => t.id !== id);
    });

    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:tasks",
          kind: "command",
          name: "Quick Tasks",
          subtitle: "Manage personal tasks, status & priorities",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
          alias: "tk",
        },
      ],
    });

    render(<App />);
    fireEvent.click(await screen.findByText("Quick Tasks"));

    // Grouped sections with counts & soft tinted status pills
    expect(await screen.findByText("Refactor ActionPanel")).toBeInTheDocument();
    expect(screen.getByText("Write release notes")).toBeInTheDocument();
    expect(screen.getAllByText("In Progress").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("Todo").length).toBeGreaterThanOrEqual(2);
    const todoStatusPill = screen.getByRole("button", {
      name: "Status Todo for Write release notes",
    });
    expect(todoStatusPill).toHaveClass("task-status-pill", "todo");
    const progStatusPill = screen.getByRole("button", {
      name: "Status In Progress for Refactor ActionPanel",
    });
    expect(progStatusPill).toHaveClass("task-status-pill", "in_progress");
    fireEvent.click(todoStatusPill);
    await waitFor(() => {
      expect(api.saveTask).toHaveBeenCalledWith(
        "t2",
        "Write release notes",
        "in_progress",
        "medium",
        null
      );
    });

    // Create a new task via New Task button
    fireEvent.click(screen.getByRole("button", { name: "New task" }));
    fireEvent.change(screen.getByLabelText("Task title"), {
      target: { value: "Deploy v0.2" },
    });
    selectCustomOption("Task priority", "Priority: Urgent");
    fireEvent.change(screen.getByLabelText("Task due date"), {
      target: { value: "2026-12-15" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Task" }));

    expect(await screen.findByText("Deploy v0.2")).toBeInTheDocument();
    expect(screen.getByText("2026-12-15")).toBeInTheDocument();

    // Use searchable ActionPanel to set priority to Urgent on first task
    const filterInput = screen.getByLabelText("Filter tasks");
    fireEvent.keyDown(filterInput, { key: "k", ctrlKey: true });
    const actionSearch = await screen.findByLabelText("Search actions");
    fireEvent.change(actionSearch, { target: { value: "urgent" } });
    fireEvent.keyDown(actionSearch, { key: "Enter" });

    await waitFor(() => {
      expect(api.saveTask).toHaveBeenCalledWith(
        "t1",
        "Refactor ActionPanel",
        "in_progress",
        "urgent",
        "2026-12-08"
      );
    });

    // Delete active task via ActionPanel search
    fireEvent.keyDown(filterInput, { key: "k", ctrlKey: true });
    const delSearch = await screen.findByLabelText("Search actions");
    fireEvent.change(delSearch, { target: { value: "delete" } });
    fireEvent.keyDown(delSearch, { key: "Enter" });

    await waitFor(() => {
      expect(api.deleteTask).toHaveBeenCalledWith("t1");
      expect(
        screen.queryByText("Refactor ActionPanel")
      ).not.toBeInTheDocument();
    });
  });

  it("supports Inline Command Arguments with Tab navigation, required validation, Backspace focus return, Create Task, and Create Quicklink", async () => {
    vi.mocked(api.saveTask).mockResolvedValueOnce({
      id: "t-inline",
      title: "Ship Tahap 2",
      status: "todo",
      priority: "high",
      dueDate: "2026-12-04",
      createdAt: 100,
      updatedAt: 100,
    });
    vi.mocked(api.saveQuicklink).mockResolvedValueOnce({
      id: "ql-1",
      name: "GitHub",
      url: "https://github.com",
      createdAt: 200,
    });

    vi.mocked(api.searchRoot).mockImplementation(async (q: string) => {
      const low = q.trim().toLowerCase();
      if (low === "create quicklink") {
        return {
          calculator: null,
          items: [
            {
              id: "builtin:create-quicklink",
              kind: "command",
              name: "Create Quicklink",
              subtitle: "Save a web quicklink to launch from Root Search",
              execPath: "",
              launchTarget: "",
              sourceKind: "builtin",
              isPinned: false,
              frecencyScore: 0,
              matchScore: 100,
              hitCount: 0,
            },
          ],
        };
      }
      if (low === "github") {
        return {
          calculator: null,
          items: [
            {
              id: "quicklink:ql-1",
              kind: "quicklink",
              name: "GitHub",
              subtitle: "https://github.com",
              execPath: "",
              launchTarget: "https://github.com",
              sourceKind: "quicklink",
              isPinned: false,
              frecencyScore: 0,
              matchScore: 100,
              hitCount: 0,
            },
          ],
        };
      }
      return {
        calculator: null,
        items: [
          {
            id: "builtin:create-task",
            kind: "command",
            name: "Create Task",
            subtitle: "Create a task inline with Tab arguments",
            execPath: "",
            launchTarget: "",
            sourceKind: "builtin",
            isPinned: false,
            frecencyScore: 0,
            matchScore: 100,
            hitCount: 0,
          },
        ],
      };
    });

    render(<App />);
    await screen.findByText("Create Task");

    const searchInput = screen.getByLabelText("Search launcher");
    const titlePill = await screen.findByLabelText("Title*");
    const metaPill = screen.getByLabelText(
      'Due / Priority (eg. "today" / "high")'
    );

    // Tab moves focus into first inline argument pill
    fireEvent.keyDown(searchInput, { key: "Tab" });
    expect(titlePill).toHaveFocus();

    // Enter when required pill is empty sets error state and keeps focus
    fireEvent.keyDown(titlePill, { key: "Enter" });
    expect(titlePill).toHaveClass("error");
    expect(api.saveTask).not.toHaveBeenCalled();

    // Backspace on empty first pill returns focus to main search input
    fireEvent.keyDown(titlePill, { key: "Backspace" });
    expect(searchInput).toHaveFocus();

    // Tab -> fill Title -> Tab -> fill Meta -> Enter executes Create Task
    fireEvent.keyDown(searchInput, { key: "Tab" });
    fireEvent.change(titlePill, { target: { value: "Ship Tahap 2" } });
    fireEvent.keyDown(titlePill, { key: "Tab" });
    expect(metaPill).toHaveFocus();
    fireEvent.change(metaPill, { target: { value: "high 2026-12-04" } });
    fireEvent.keyDown(metaPill, { key: "Enter" });

    await waitFor(() => {
      expect(api.saveTask).toHaveBeenCalledWith(
        null,
        "Ship Tahap 2",
        "todo",
        "high",
        "2026-12-04"
      );
    });
    expect(
      (await screen.findAllByText("Task created: Ship Tahap 2")).length
    ).toBeGreaterThan(0);

    // Create Quicklink inline
    fireEvent.change(searchInput, { target: { value: "create quicklink" } });
    const qlNamePill = await screen.findByLabelText("Name*");
    const qlUrlPill = screen.getByLabelText("URL (https://...)*");
    fireEvent.change(qlNamePill, { target: { value: "GitHub" } });
    fireEvent.change(qlUrlPill, { target: { value: "github.com" } });
    fireEvent.keyDown(qlUrlPill, { key: "Enter" });

    await waitFor(() => {
      expect(api.saveQuicklink).toHaveBeenCalledWith(
        null,
        "GitHub",
        "https://github.com"
      );
    });

    // Search for created quicklink and delete it via ActionPanel
    fireEvent.change(searchInput, { target: { value: "github" } });
    expect(await screen.findByText("GitHub")).toBeInTheDocument();
    fireEvent.keyDown(searchInput, { key: "k", ctrlKey: true });
    const actionSearch = await screen.findByLabelText("Search actions");
    fireEvent.change(actionSearch, { target: { value: "delete" } });
    fireEvent.keyDown(actionSearch, { key: "Enter" });

    await waitFor(() => {
      expect(api.deleteQuicklink).toHaveBeenCalledWith("ql-1");
    });
  });

  it("renders idle Favorites/Suggestions/Commands sections, mini logo footer, contextual Open Command/Application labels, and ActionPanel section dividers", async () => {
    vi.mocked(api.searchRoot).mockImplementation(async (q: string) => {
      if (q === "1+1") {
        return {
          calculator: {
            input: "1+1",
            result: "2",
            secondary: null,
            kindLabel: "Math",
            copyValue: "2",
          },
          items: [],
        };
      }
      return {
        calculator: null,
        items: [
          {
            id: "app_pin",
            kind: "app",
            name: "Terminal",
            subtitle: "Application",
            execPath: "C:\\Windows\\wt.exe",
            launchTarget: "C:\\Windows\\wt.exe",
            sourceKind: "app",
            isPinned: true,
            frecencyScore: 30,
            matchScore: 120,
            hitCount: 5,
          },
          {
            id: "builtin:clipboard-history",
            kind: "command",
            name: "Clipboard History",
            subtitle: "Search clipboard",
            execPath: "",
            launchTarget: "",
            sourceKind: "builtin",
            isPinned: false,
            frecencyScore: 15,
            matchScore: 100,
            hitCount: 4,
          },
          {
            id: "builtin:focus-timer",
            kind: "command",
            name: "Focus Timer",
            subtitle: "Pomodoro timer",
            execPath: "",
            launchTarget: "",
            sourceKind: "builtin",
            isPinned: false,
            frecencyScore: 0,
            matchScore: 90,
            hitCount: 0,
          },
          {
            id: "app_extra",
            kind: "app",
            name: "Calculator App",
            subtitle: "Application",
            execPath: "C:\\Windows\\calc.exe",
            launchTarget: "C:\\Windows\\calc.exe",
            sourceKind: "app",
            isPinned: false,
            frecencyScore: 0,
            matchScore: 80,
            hitCount: 0,
          },
          {
            id: "quicklink:ql-docs",
            kind: "quicklink",
            name: "Tauri Docs",
            subtitle: "https://v2.tauri.app",
            execPath: "",
            launchTarget: "https://v2.tauri.app",
            sourceKind: "quicklink",
            isPinned: false,
            frecencyScore: 0,
            matchScore: 70,
            hitCount: 0,
          },
        ],
      };
    });

    render(<App />);
    expect(await screen.findByText("Favorites")).toBeInTheDocument();
    expect(screen.getByText("Suggestions")).toBeInTheDocument();
    expect(screen.getByText("Commands")).toBeInTheDocument();
    expect(screen.getByText("Applications")).toBeInTheDocument();

    // Footer shows mini logo without "Super Command" text when idle
    expect(screen.getByTestId("footer-mini-logo")).toBeInTheDocument();
    expect(screen.queryByText("Super Command")).not.toBeInTheDocument();

    // Row 0 is pinned app ("Terminal") -> footer says Open Application
    const primaryAction = screen.getByTestId("footer-primary-action");
    expect(primaryAction).toHaveTextContent("Open Application");

    // Open ActionPanel on Terminal -> verify section divider + Configure group
    const input = screen.getByLabelText("Search launcher");
    fireEvent.keyDown(input, { key: "k", ctrlKey: true });
    const menu = await screen.findByRole("menu", { name: "Item Actions" });
    expect(menu.querySelector('[role="separator"]')).not.toBeNull();
    expect(menu).toHaveTextContent("Configure");
    fireEvent.keyDown(window, { key: "Escape" });

    // ArrowDown to Clipboard History (command) -> Open Command
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(primaryAction).toHaveTextContent("Open Command");

    // ArrowDown twice to Tauri Docs (quicklink) -> Open Quicklink
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(primaryAction).toHaveTextContent("Open Quicklink");

    // Math query -> Copy Answer
    fireEvent.change(input, { target: { value: "1+1" } });
    expect(await screen.findByText("2")).toBeInTheDocument();
    expect(screen.getByTestId("footer-primary-action")).toHaveTextContent(
      "Copy Answer"
    );
  });

  it("CustomSelect closes popover on Escape without exiting Settings and supports Segmented Control toggles", async () => {
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:settings",
          kind: "command",
          name: "Launcher Settings",
          subtitle: "Configure hotkey, calculator, and clipboard retention",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    fireEvent.click(await screen.findByText("Launcher Settings"));
    fireEvent.click(await screen.findByRole("tab", { name: "Appearance" }));

    const trigger = await screen.findByRole("combobox", {
      name: "Home Screen Items",
    });
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByRole("listbox", { name: "Home Screen Items options" })
    ).toBeInTheDocument();

    // Escape closes dropdown only; Settings tabpanel stays mounted
    fireEvent.keyDown(window, { key: "Escape" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.getByRole("tabpanel", { name: "Appearance" })
    ).toBeInTheDocument();
  });

  it("exposes formatted copy, expression copy, Continue Calculating, and Number Format setting", async () => {
    vi.mocked(api.searchRoot).mockImplementation(async (q: string) => {
      if (q === "69.000 * 5") {
        return {
          calculator: {
            input: "69.000 * 5",
            result: "345.000",
            secondary: null,
            kindLabel: "Calculator",
            copyValue: "345000",
          },
          items: [],
        };
      }
      return {
        calculator: null,
        items: [
          {
            id: "builtin:settings",
            kind: "command",
            name: "Launcher Settings",
            subtitle: "Configure hotkey, calculator, and clipboard retention",
            execPath: "",
            launchTarget: "",
            sourceKind: "builtin",
            isPinned: false,
            frecencyScore: 0,
            matchScore: 100,
            hitCount: 0,
          },
        ],
      };
    });

    render(<App />);
    const input = (await screen.findByLabelText("Search launcher")) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "69.000 * 5" } });

    const banner = await screen.findByTestId("calculator-banner");
    expect(banner).toHaveTextContent("345.000");
    expect(screen.getByTestId("calculator-kind-label")).toHaveTextContent(
      "Calculator"
    );

    fireEvent.keyDown(input, { key: "k", ctrlKey: true });
    const menu = await screen.findByRole("menu", { name: "Item Actions" });
    expect(menu).toHaveTextContent("Copy Result (345000)");
    expect(menu).toHaveTextContent("Copy Formatted (345.000)");
    expect(menu).toHaveTextContent("Copy Expression & Result");
    expect(menu).toHaveTextContent("Continue Calculating");

    fireEvent.click(
      screen.getByRole("menuitem", { name: /Continue Calculating/i })
    );
    await waitFor(() => {
      expect(input.value).toBe("345000 ");
    });

    // Switch to Settings -> Calculator and toggle Number Format to US
    fireEvent.change(input, { target: { value: "settings" } });
    fireEvent.click(await screen.findByText("Launcher Settings"));
    fireEvent.click(await screen.findByRole("tab", { name: "Calculator" }));

    const usBtn = await screen.findByRole("radio", {
      name: "US (1,000.50)",
    });
    expect(
      screen.getByRole("radio", { name: "ID (1.000,50)" })
    ).toHaveAttribute("aria-checked", "true");

    fireEvent.click(usBtn);
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ calcNumberFormat: "us" })
      );
    });
  });

  it("displays focus cycle progress in Root Search footer and searchbar pill", async () => {
    vi.mocked(api.getFocusTimer).mockResolvedValueOnce({
      phase: "focus",
      remainingSecs: 1500,
      totalSecs: 1500,
      isRunning: true,
      label: "Deep work",
      completedSessions: 1,
      cycleId: "deep-work",
      cycleName: "Deep Work",
      cycleSession: 2,
      cycleTotalSessions: 4,
      nextPhase: "short_break",
      nextPhaseSecs: 600,
      cycleCompleted: false,
    });
    vi.mocked(api.searchRoot).mockResolvedValue({
      calculator: null,
      items: [],
    });

    const { unmount } = render(<App />);
    const footerFocus = await screen.findByTestId("footer-focus-status");
    expect(footerFocus).toHaveTextContent("Focus 2/4 · 25:00");
    unmount();

    vi.mocked(api.getSettings).mockResolvedValueOnce({
      ...baseSettings,
      rootDisplayMode: "search_bar_only",
    });
    vi.mocked(api.getFocusTimer).mockResolvedValueOnce({
      phase: "focus",
      remainingSecs: 1500,
      totalSecs: 1500,
      isRunning: true,
      label: "Deep work",
      completedSessions: 1,
      cycleId: "deep-work",
      cycleName: "Deep Work",
      cycleSession: 2,
      cycleTotalSessions: 4,
      nextPhase: "short_break",
      nextPhaseSecs: 600,
      cycleCompleted: false,
    });

    render(<App />);
    const searchbarFocus = await screen.findByTestId("searchbar-focus-status");
    expect(searchbarFocus).toHaveTextContent("Focus 2/4 · 25:00");
  });

  it("changes Focus Layout from Settings Appearance tab", async () => {
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:settings",
          kind: "command",
          name: "Launcher Settings",
          subtitle: "Configure hotkey, calculator, and clipboard retention",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    fireEvent.click(await screen.findByText("Launcher Settings"));
    fireEvent.click(await screen.findByRole("tab", { name: "Appearance" }));

    selectCustomOption("Focus Layout", "Timeline");

    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ focusLayout: "timeline" })
      );
    });
  });

  it("restores search focus after closing ActionPanel with Escape and allows pinning built-in commands", async () => {
    render(<App />);
    const input = (await screen.findByLabelText("Search launcher")) as HTMLInputElement;
    await screen.findByText("Clipboard History");

    expect(document.activeElement).toBe(input);

    // Open ActionPanel for first item (Clipboard History command)
    fireEvent.keyDown(input, { key: "k", ctrlKey: true });
    const menu = await screen.findByRole("menu", { name: "Item Actions" });
    const actionSearch = screen.getByLabelText("Search actions");
    expect(document.activeElement).toBe(actionSearch);
    expect(menu).toHaveTextContent("Pin to Top");

    // Closing via Escape must immediately restore focus back to the search input
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(
        screen.queryByRole("menu", { name: "Item Actions" })
      ).not.toBeInTheDocument();
      expect(document.activeElement).toBe(input);
    });

    // Arrow key navigation works immediately without clicking (moves to Clipboard History)
    fireEvent.keyDown(input, { key: "ArrowDown" });
    const options = screen.getAllByRole("option");
    expect(options[1]).toHaveAttribute("aria-selected", "true");
    expect(options[1]).toHaveTextContent("Clipboard History");

    // Open ActionPanel on Clipboard History and trigger Pin to Top
    fireEvent.keyDown(input, { key: "k", ctrlKey: true });
    const cmdMenu = await screen.findByRole("menu", { name: "Item Actions" });
    expect(cmdMenu).toHaveTextContent("Pin to Top");
    fireEvent.click(screen.getByRole("menuitem", { name: /Pin to Top/i }));

    await waitFor(() => {
      expect(api.togglePinApp).toHaveBeenCalledWith(
        "builtin:clipboard-history",
        true
      );
      expect(document.activeElement).toBe(input);
    });
  });

  it("Focus Sidebar layout lists built-in cycles, selects cycle, toggles Auto Cycle, and creates/deletes custom cycles", async () => {
    const initialCycles = [
      {
        id: "deep-work",
        name: "Deep Work",
        focusMins: 50,
        shortBreakMins: 10,
        longBreakMins: 30,
        sessionsBeforeLongBreak: 4,
        isBuiltin: true,
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: "pomodoro",
        name: "Pomodoro",
        focusMins: 25,
        shortBreakMins: 5,
        longBreakMins: 15,
        sessionsBeforeLongBreak: 4,
        isBuiltin: true,
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: "sprint",
        name: "Sprint",
        focusMins: 15,
        shortBreakMins: 3,
        longBreakMins: 10,
        sessionsBeforeLongBreak: 4,
        isBuiltin: true,
        createdAt: 0,
        updatedAt: 0,
      },
    ];
    let cycleStore = [...initialCycles];
    vi.mocked(api.listFocusCycles).mockImplementation(async () => [...cycleStore]);
    vi.mocked(api.selectFocusCycle).mockResolvedValueOnce({
      phase: "idle",
      remainingSecs: 25 * 60,
      totalSecs: 25 * 60,
      isRunning: false,
      label: "",
      completedSessions: 0,
      cycleId: "pomodoro",
      cycleName: "Pomodoro",
      cycleSession: 1,
      cycleTotalSessions: 4,
      nextPhase: "focus",
      nextPhaseSecs: 25 * 60,
      cycleCompleted: false,
    });
    vi.mocked(api.saveFocusCycle).mockImplementation(async (input) => {
      const saved = {
        id: input.id ?? "custom-study",
        name: input.name.trim(),
        focusMins: input.focusMins,
        shortBreakMins: input.shortBreakMins,
        longBreakMins: input.longBreakMins,
        sessionsBeforeLongBreak: input.sessionsBeforeLongBreak,
        isBuiltin: false,
        createdAt: 100,
        updatedAt: 100,
      };
      cycleStore = [...cycleStore.filter((c) => c.id !== saved.id), saved];
      return saved;
    });
    vi.mocked(api.deleteFocusCycle).mockImplementation(async (id) => {
      cycleStore = cycleStore.filter((c) => c.id !== id);
      return {
        phase: "idle",
        remainingSecs: 50 * 60,
        totalSecs: 50 * 60,
        isRunning: false,
        label: "",
        completedSessions: 0,
        cycleId: "deep-work",
        cycleName: "Deep Work",
        cycleSession: 1,
        cycleTotalSessions: 4,
        nextPhase: "focus",
        nextPhaseSecs: 50 * 60,
        cycleCompleted: false,
      };
    });
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:focus-timer",
          kind: "command",
          name: "Focus Timer",
          subtitle: "Pomodoro Focus & Break Timer",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    fireEvent.click(await screen.findByText("Focus Timer"));

    expect(await screen.findByText("Deep Work")).toBeInTheDocument();
    expect(screen.getByText("Pomodoro")).toBeInTheDocument();
    expect(screen.getByText("Sprint")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Pomodoro/i }));
    await waitFor(() => {
      expect(api.selectFocusCycle).toHaveBeenCalledWith("pomodoro");
    });

    const autoCycleSwitch = screen.getByRole("switch", { name: "Auto Cycle" });
    expect(autoCycleSwitch).toBeChecked();
    fireEvent.click(autoCycleSwitch);
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ autoCycle: false })
      );
    });
    fireEvent.click(autoCycleSwitch);
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ autoCycle: true })
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Create custom cycle" }));
    fireEvent.change(screen.getByLabelText("Cycle name"), {
      target: { value: "Study Block" },
    });
    fireEvent.change(screen.getByLabelText("Focus minutes"), {
      target: { value: "250" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Cycle" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Focus duration must be 1 to 180 minutes/i
    );
    expect(api.saveFocusCycle).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Focus minutes"), {
      target: { value: "45" },
    });
    fireEvent.change(screen.getByLabelText("Short break minutes"), {
      target: { value: "8" },
    });
    fireEvent.change(screen.getByLabelText("Long break minutes"), {
      target: { value: "20" },
    });
    fireEvent.change(screen.getByLabelText("Sessions before long break"), {
      target: { value: "3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Cycle" }));

    await waitFor(() => {
      expect(api.saveFocusCycle).toHaveBeenCalledWith({
        id: null,
        name: "Study Block",
        focusMins: 45,
        shortBreakMins: 8,
        longBreakMins: 20,
        sessionsBeforeLongBreak: 3,
      });
    });
    expect(await screen.findByText("Study Block")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Edit cycle Study Block" }));
    fireEvent.change(screen.getByLabelText("Cycle name"), {
      target: { value: "Study Block v2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Cycle" }));

    await waitFor(() => {
      expect(api.saveFocusCycle).toHaveBeenCalledWith({
        id: "custom-study",
        name: "Study Block v2",
        focusMins: 45,
        shortBreakMins: 8,
        longBreakMins: 20,
        sessionsBeforeLongBreak: 3,
      });
    });
    expect(await screen.findByText("Study Block v2")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Delete cycle Study Block v2" })
    );
    await waitFor(() => {
      expect(api.deleteFocusCycle).toHaveBeenCalledWith("custom-study");
    });
    await waitFor(() => {
      expect(screen.queryByText("Study Block v2")).not.toBeInTheDocument();
    });
  });

  it("Focus Timer switches layouts across Sidebar, Timeline, and Zen with 2N timeline segments and Zen active mode", async () => {
    vi.mocked(api.getFocusTimer).mockResolvedValueOnce({
      phase: "focus",
      remainingSecs: 2700,
      totalSecs: 2700,
      isRunning: true,
      label: "Ship UI",
      completedSessions: 1,
      cycleId: "deep-work",
      cycleName: "Deep Work",
      cycleSession: 2,
      cycleTotalSessions: 4,
      nextPhase: "short_break",
      nextPhaseSecs: 600,
      cycleCompleted: false,
    });
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:focus-timer",
          kind: "command",
          name: "Focus Timer",
          subtitle: "Pomodoro Focus & Break Timer",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    fireEvent.click(await screen.findByText("Focus Timer"));

    const layoutGroup = await screen.findByRole("radiogroup", {
      name: "Focus layout",
    });
    expect(layoutGroup).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Timeline" }));
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ focusLayout: "timeline" })
      );
    });

    expect(screen.getByRole("tab", { name: /Cycles/i })).toBeInTheDocument();
    const timelineBar = screen.getByTestId("focus-timeline-bar");
    const segments = timelineBar.querySelectorAll(
      '[data-testid="focus-timeline-segment"]'
    );
    expect(segments).toHaveLength(8);
    expect((segments[0] as HTMLElement).style.flexGrow).toBe("50");
    expect((segments[2] as HTMLElement).style.flexGrow).toBe("45");
    expect((segments[7] as HTMLElement).style.flexGrow).toBe("30");

    fireEvent.click(screen.getByRole("tab", { name: /Cycles/i }));
    expect(await screen.findByText("Pomodoro")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /Timer/i }));

    fireEvent.click(screen.getByRole("radio", { name: "Zen" }));
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ focusLayout: "zen" })
      );
    });

    expect(screen.queryByRole("switch", { name: "Auto Cycle" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Focus task label")).not.toBeInTheDocument();
    expect(screen.getByTestId("focus-clock")).toHaveTextContent("45:00");
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Cycle Setup/i }));
    expect(screen.getByRole("switch", { name: "Auto Cycle" })).toBeInTheDocument();
  });

  it("Focus Timer Skip calls skipFocusPhase and renders Cycle Complete when cycleCompleted is true", async () => {
    vi.mocked(api.getFocusTimer).mockResolvedValueOnce({
      phase: "focus",
      remainingSecs: 1500,
      totalSecs: 1500,
      isRunning: true,
      label: "Deep focus",
      completedSessions: 0,
      cycleId: "deep-work",
      cycleName: "Deep Work",
      cycleSession: 1,
      cycleTotalSessions: 4,
      nextPhase: "short_break",
      nextPhaseSecs: 600,
      cycleCompleted: false,
    });
    vi.mocked(api.skipFocusPhase).mockResolvedValueOnce({
      phase: "idle",
      remainingSecs: 3000,
      totalSecs: 3000,
      isRunning: false,
      label: "Deep focus",
      completedSessions: 4,
      cycleId: "deep-work",
      cycleName: "Deep Work",
      cycleSession: 1,
      cycleTotalSessions: 4,
      nextPhase: "focus",
      nextPhaseSecs: 3000,
      cycleCompleted: true,
    });
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:focus-timer",
          kind: "command",
          name: "Focus Timer",
          subtitle: "Pomodoro Focus & Break Timer",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    fireEvent.click(await screen.findByText("Focus Timer"));

    expect(await screen.findByText(/Next: Short Break 10m/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));

    await waitFor(() => {
      expect(api.skipFocusPhase).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByTestId("focus-cycle-completed")).toHaveTextContent(
      /Cycle Complete/i
    );
  });

  it("Focus Quick Override leaves cycles unchanged and empty Stats history renders EmptyState", async () => {
    vi.mocked(api.getFocusStats).mockResolvedValue({
      todaySessions: 0,
      todaySecs: 0,
      weekSessions: 0,
      weekSecs: 0,
      totalSessions: 0,
      totalSecs: 0,
      currentStreakDays: 0,
      dailyGoal: { dailySessions: 4, dailyMinutes: 120 },
      last7Days: [],
      recentSessions: [],
    });
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:focus-timer",
          kind: "command",
          name: "Focus Timer",
          subtitle: "Pomodoro Focus & Break Timer",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    fireEvent.click(await screen.findByText("Focus Timer"));

    fireEvent.click(await screen.findByRole("button", { name: "45m" }));
    await waitFor(() => {
      expect(api.startFocusTimer).toHaveBeenCalledWith("focus", 2700, undefined);
    });
    expect(api.saveFocusCycle).not.toHaveBeenCalled();
    expect(api.selectFocusCycle).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("tab", { name: /Stats/i }));
    const emptyEl = (await screen.findByText(/No completed sessions yet/i)).closest(
      ".empty-state"
    );
    expect(emptyEl).not.toBeNull();
  });

  it("FocusView standalone render defaults to built-ins, fetches cycles, and switches layout/Auto Cycle locally", async () => {
    const onStatusChange = vi.fn();
    const onBack = vi.fn();
    render(
      <FocusView
        status={null}
        onStatusChange={onStatusChange}
        onBack={onBack}
      />
    );

    await waitFor(() => {
      expect(api.listFocusCycles).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByText("Deep Work")).toBeInTheDocument();
    expect(screen.getByTestId("focus-clock")).toHaveTextContent("50:00");
    expect(screen.getByText(/Next: Focus 50m/i)).toBeInTheDocument();

    const autoSwitch = screen.getByRole("switch", { name: "Auto Cycle" });
    expect(autoSwitch).toBeChecked();
    fireEvent.click(autoSwitch);
    expect(autoSwitch).not.toBeChecked();

    fireEvent.click(screen.getByRole("radio", { name: "Timeline" }));
    expect(screen.getByTestId("focus-timeline-bar")).toBeInTheDocument();
  });

  it("Focus Timeline tab switches clear open cycleEditor and restore Space toggle and Escape navigation", async () => {
    vi.mocked(api.getFocusTimer).mockResolvedValueOnce({
      phase: "focus",
      remainingSecs: 1500,
      totalSecs: 1500,
      isRunning: false,
      label: "Review PR",
      completedSessions: 0,
      cycleId: "deep-work",
      cycleName: "Deep Work",
      cycleSession: 1,
      cycleTotalSessions: 4,
      nextPhase: "short_break",
      nextPhaseSecs: 600,
      cycleCompleted: false,
    });
    vi.mocked(api.searchRoot).mockResolvedValue({
      calculator: null,
      items: [
        {
          id: "builtin:focus-timer",
          kind: "command",
          name: "Focus Timer",
          subtitle: "Pomodoro Focus & Break Timer",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    fireEvent.click(await screen.findByText("Focus Timer"));

    fireEvent.click(await screen.findByRole("radio", { name: "Timeline" }));
    fireEvent.click(screen.getByRole("tab", { name: /Cycles/i }));

    fireEvent.click(screen.getByRole("button", { name: "Create custom cycle" }));
    expect(screen.getByRole("button", { name: "Save Cycle" })).toBeInTheDocument();
    expect(screen.queryByText(/Start\/Pause/i)).not.toBeInTheDocument();

    // Switching back to Timer tab clears cycleEditor, restores footer hint, and re-enables Space/Esc
    fireEvent.click(screen.getByRole("tab", { name: /Timer/i }));
    expect(screen.getByText(/Start\/Pause/i)).toBeInTheDocument();

    fireEvent.keyDown(window, { key: " " });
    await waitFor(() => {
      expect(api.toggleFocusTimer).toHaveBeenCalledTimes(1);
    });

    // Re-opening Cycles tab confirms editor state was cleared
    fireEvent.click(screen.getByRole("tab", { name: /Cycles/i }));
    expect(
      screen.queryByRole("button", { name: "Save Cycle" })
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Timer/i }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(await screen.findByLabelText("Search launcher")).toBeInTheDocument();
  });

  it("syncs activeFocusCycleId across selectFocusCycle, deleteFocusCycle, and onFocusTimerUpdated before updateSettings", async () => {
    let timerListener: ((next: FocusTimerStatus) => void) | null = null;
    vi.mocked(api.onFocusTimerUpdated).mockImplementation(async (cb) => {
      timerListener = cb;
      return () => {};
    });

    const cyclesWithCustom = [
      {
        id: "deep-work",
        name: "Deep Work",
        focusMins: 50,
        shortBreakMins: 10,
        longBreakMins: 30,
        sessionsBeforeLongBreak: 4,
        isBuiltin: true,
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: "pomodoro",
        name: "Pomodoro",
        focusMins: 25,
        shortBreakMins: 5,
        longBreakMins: 15,
        sessionsBeforeLongBreak: 4,
        isBuiltin: true,
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: "sprint",
        name: "Sprint",
        focusMins: 15,
        shortBreakMins: 3,
        longBreakMins: 10,
        sessionsBeforeLongBreak: 4,
        isBuiltin: true,
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: "custom-study",
        name: "Study Block",
        focusMins: 45,
        shortBreakMins: 8,
        longBreakMins: 20,
        sessionsBeforeLongBreak: 3,
        isBuiltin: false,
        createdAt: 100,
        updatedAt: 100,
      },
    ];
    let cycleStore = [...cyclesWithCustom];
    vi.mocked(api.listFocusCycles).mockImplementation(async () => [...cycleStore]);
    vi.mocked(api.selectFocusCycle).mockImplementation(async (cycleId) => {
      const found = cycleStore.find((c) => c.id === cycleId) ?? cycleStore[0];
      return {
        phase: "idle",
        remainingSecs: found.focusMins * 60,
        totalSecs: found.focusMins * 60,
        isRunning: false,
        label: "",
        completedSessions: 0,
        cycleId: found.id,
        cycleName: found.name,
        cycleSession: 1,
        cycleTotalSessions: found.sessionsBeforeLongBreak,
        nextPhase: "focus",
        nextPhaseSecs: found.focusMins * 60,
        cycleCompleted: false,
      };
    });
    vi.mocked(api.deleteFocusCycle).mockImplementation(async (id) => {
      cycleStore = cycleStore.filter((c) => c.id !== id);
      return {
        phase: "idle",
        remainingSecs: 50 * 60,
        totalSecs: 50 * 60,
        isRunning: false,
        label: "",
        completedSessions: 0,
        cycleId: "deep-work",
        cycleName: "Deep Work",
        cycleSession: 1,
        cycleTotalSessions: 4,
        nextPhase: "focus",
        nextPhaseSecs: 50 * 60,
        cycleCompleted: false,
      };
    });
    vi.mocked(api.searchRoot).mockResolvedValue({
      calculator: null,
      items: [
        {
          id: "builtin:focus-timer",
          kind: "command",
          name: "Focus Timer",
          subtitle: "Pomodoro Focus & Break Timer",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    fireEvent.click(await screen.findByText("Focus Timer"));

    fireEvent.click(await screen.findByRole("button", { name: /Pomodoro/i }));
    await waitFor(() => {
      expect(api.selectFocusCycle).toHaveBeenCalledWith("pomodoro");
    });

    fireEvent.click(screen.getByRole("radio", { name: "Timeline" }));
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenLastCalledWith(
        expect.objectContaining({
          focusLayout: "timeline",
          activeFocusCycleId: "pomodoro",
        })
      );
    });

    fireEvent.click(screen.getByRole("switch", { name: "Auto Cycle" }));
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenLastCalledWith(
        expect.objectContaining({
          focusLayout: "timeline",
          autoCycle: false,
          autoStartBreak: false,
          activeFocusCycleId: "pomodoro",
        })
      );
    });

    fireEvent.click(screen.getByRole("tab", { name: /Cycles/i }));
    expect(
      await screen.findByRole("button", { name: "Use cycle Pomodoro" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Use cycle Deep Work" })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Use cycle Study Block" }));
    await waitFor(() => {
      expect(api.selectFocusCycle).toHaveBeenCalledWith("custom-study");
    });

    fireEvent.click(screen.getByRole("button", { name: "Delete cycle Study Block" }));
    await waitFor(() => {
      expect(api.deleteFocusCycle).toHaveBeenCalledWith("custom-study");
    });

    fireEvent.click(screen.getByRole("radio", { name: "Zen" }));
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenLastCalledWith(
        expect.objectContaining({
          focusLayout: "zen",
          activeFocusCycleId: "deep-work",
        })
      );
    });

    act(() => {
      timerListener?.({
        phase: "focus",
        remainingSecs: 900,
        totalSecs: 900,
        isRunning: true,
        label: "Sprint run",
        completedSessions: 0,
        cycleId: "sprint",
        cycleName: "Sprint",
        cycleSession: 1,
        cycleTotalSessions: 4,
        nextPhase: "short_break",
        nextPhaseSecs: 180,
        cycleCompleted: false,
      });
    });

    fireEvent.click(screen.getByRole("button", { name: /Cycle Setup/i }));
    fireEvent.click(screen.getByRole("switch", { name: "Auto Cycle" }));
    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenLastCalledWith(
        expect.objectContaining({
          focusLayout: "zen",
          autoCycle: true,
          autoStartBreak: true,
          activeFocusCycleId: "sprint",
        })
      );
    });
  });

  it("coalesces rapid consecutive patchSettings, ignores out-of-order responses, preserves concurrent cycle updates, and rolls back on error", async () => {
    const createDeferred = <T,>() => {
      let resolve!: (val: T) => void;
      let reject!: (err: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };

    let timerListener: ((next: FocusTimerStatus) => void) | null = null;
    vi.mocked(api.onFocusTimerUpdated).mockImplementation(async (cb) => {
      timerListener = cb;
      return () => {};
    });

    const d1 = createDeferred<AppSettings>();
    const d2 = createDeferred<AppSettings>();
    const d3 = createDeferred<AppSettings>();
    const d4 = createDeferred<AppSettings>();
    const d5 = createDeferred<AppSettings>();
    vi.mocked(api.updateSettings)
      .mockReturnValueOnce(d1.promise)
      .mockReturnValueOnce(d2.promise)
      .mockReturnValueOnce(d3.promise)
      .mockReturnValueOnce(d4.promise)
      .mockReturnValueOnce(d5.promise)
      .mockRejectedValueOnce(new Error("Settings write failed"));

    vi.mocked(api.searchRoot).mockResolvedValue({
      calculator: null,
      items: [
        {
          id: "builtin:focus-timer",
          kind: "command",
          name: "Focus Timer",
          subtitle: "Pomodoro Focus & Break Timer",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    fireEvent.click(await screen.findByText("Focus Timer"));
    await waitFor(() => {
      expect(api.getSettings).toHaveBeenCalledTimes(1);
    });

    fireEvent.click(await screen.findByRole("radio", { name: "Timeline" }));
    fireEvent.click(screen.getByRole("switch", { name: "Auto Cycle" }));

    expect(api.updateSettings).toHaveBeenCalledTimes(2);
    expect(vi.mocked(api.updateSettings).mock.calls[1][0]).toEqual(
      expect.objectContaining({
        focusLayout: "timeline",
        autoCycle: false,
        autoStartBreak: false,
      })
    );

    await act(async () => {
      d2.resolve({
        ...baseSettings,
        focusLayout: "timeline",
        autoCycle: false,
        autoStartBreak: false,
      });
    });
    await act(async () => {
      d1.resolve({
        ...baseSettings,
        focusLayout: "timeline",
        autoCycle: true,
        autoStartBreak: true,
      });
    });

    expect(screen.getByRole("switch", { name: "Auto Cycle" })).not.toBeChecked();
    expect(screen.getByTestId("focus-timeline-bar")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Zen" }));
    expect(api.updateSettings).toHaveBeenCalledTimes(3);

    act(() => {
      timerListener?.({
        phase: "idle",
        remainingSecs: 1500,
        totalSecs: 1500,
        isRunning: false,
        label: "",
        completedSessions: 0,
        cycleId: "pomodoro",
        cycleName: "Pomodoro",
        cycleSession: 1,
        cycleTotalSessions: 4,
        nextPhase: "focus",
        nextPhaseSecs: 1500,
        cycleCompleted: false,
      });
    });

    await act(async () => {
      d3.resolve({
        ...baseSettings,
        focusLayout: "zen",
        autoCycle: false,
        autoStartBreak: false,
        activeFocusCycleId: "deep-work",
      });
    });

    fireEvent.click(screen.getByRole("switch", { name: "Auto Cycle" }));
    expect(api.updateSettings).toHaveBeenNthCalledWith(
      4,
      expect.objectContaining({
        focusLayout: "zen",
        autoCycle: true,
        activeFocusCycleId: "pomodoro",
      })
    );

    fireEvent.click(screen.getByRole("radio", { name: "Sidebar" }));
    expect(api.updateSettings).toHaveBeenNthCalledWith(
      5,
      expect.objectContaining({
        focusLayout: "sidebar",
        autoCycle: true,
        activeFocusCycleId: "pomodoro",
      })
    );

    // An older in-flight rejection must not roll back newer local state.
    await act(async () => {
      d4.reject(new Error("Stale patch failed"));
    });
    expect(screen.getByRole("switch", { name: "Auto Cycle" })).toBeChecked();

    await act(async () => {
      d5.resolve({
        ...baseSettings,
        focusLayout: "sidebar",
        autoCycle: true,
        autoStartBreak: true,
        activeFocusCycleId: "pomodoro",
      });
    });

    fireEvent.click(screen.getByRole("switch", { name: "Auto Cycle" }));
    await waitFor(() => {
      expect(screen.getByRole("switch", { name: "Auto Cycle" })).toBeChecked();
    });

    fireEvent.click(screen.getByLabelText("Back to launcher"));
    const statusPills = await screen.findAllByText(/Settings write failed/i);
    expect(statusPills.length).toBeGreaterThan(0);
    expect(screen.queryByText(/Stale patch failed/i)).not.toBeInTheDocument();
  });

  it("prevents duplicate FocusCycleForm submissions while saveFocusCycle is in flight", async () => {
    let resolveSave!: (cycle: {
      id: string;
      name: string;
      focusMins: number;
      shortBreakMins: number;
      longBreakMins: number;
      sessionsBeforeLongBreak: number;
      isBuiltin: boolean;
      createdAt: number;
      updatedAt: number;
    }) => void;
    vi.mocked(api.saveFocusCycle).mockImplementationOnce(
      () =>
        new Promise((res) => {
          resolveSave = res;
        })
    );
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:focus-timer",
          kind: "command",
          name: "Focus Timer",
          subtitle: "Pomodoro Focus & Break Timer",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    fireEvent.click(await screen.findByText("Focus Timer"));
    expect(await screen.findByText("Deep Work")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Create custom cycle" }));
    fireEvent.change(screen.getByLabelText("Cycle name"), {
      target: { value: "Deep Study" },
    });

    const submitBtn = screen.getByRole("button", { name: "Save Cycle" });
    const form = submitBtn.closest("form")!;
    fireEvent.submit(form);
    expect(await screen.findByRole("button", { name: "Saving..." })).toBeDisabled();

    fireEvent.submit(form);
    expect(api.saveFocusCycle).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveSave({
        id: "custom-deep-study",
        name: "Deep Study",
        focusMins: 45,
        shortBreakMins: 10,
        longBreakMins: 25,
        sessionsBeforeLongBreak: 4,
        isBuiltin: false,
        createdAt: 100,
        updatedAt: 100,
      });
    });
  });

  it("displays application version in Launcher Settings sidebar and General tab", async () => {
    vi.mocked(api.searchRoot).mockResolvedValueOnce({
      calculator: null,
      items: [
        {
          id: "builtin:settings",
          kind: "command",
          name: "Settings",
          subtitle: "Open Preferences",
          execPath: "",
          launchTarget: "",
          sourceKind: "builtin",
          isPinned: false,
          frecencyScore: 0,
          matchScore: 100,
          hitCount: 0,
        },
      ],
    });

    render(<App />);
    fireEvent.click(await screen.findByText("Settings"));

    expect(await screen.findByTestId("settings-sidebar-version")).toHaveTextContent(
      "v1.0.0"
    );
    expect(screen.getByTestId("settings-app-version")).toHaveTextContent(
      "v1.0.0"
    );
  });
});
