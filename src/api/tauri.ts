import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  AppSettings,
  ClipboardEntry,
  FilePreview,
  FileSearchItem,
  FocusCyclePreset,
  FocusStats,
  FocusTimerStatus,
  HotkeyStatus,
  LaunchActionKind,
  NoteEntry,
  OpenWindowItem,
  PickedColor,
  QuickReminder,
  QuicklinkItem,
  ReminderFiredEvent,
  RootSearchResponse,
  RunningAppProcess,
  SnippetEntry,
  SystemInfoSnapshot,
  TaskItem,
  TaskPriority,
  TaskStatus,
} from "../types";

const iconCache = new Map<string, string | null>();
const iconInflight = new Map<string, Promise<string | null>>();

export const api = {
  searchRoot(query: string): Promise<RootSearchResponse> {
    return invoke<RootSearchResponse>("search_root", { query });
  },
  getAppIcon(id: string): Promise<string | null> {
    if (iconCache.has(id)) {
      return Promise.resolve(iconCache.get(id) ?? null);
    }
    const existing = iconInflight.get(id);
    if (existing) {
      return existing;
    }
    const req = invoke<string | null>("get_app_icon", { id })
      .then((res) => {
        const val = res ?? null;
        iconCache.set(id, val);
        return val;
      })
      .catch(() => null)
      .finally(() => {
        iconInflight.delete(id);
      });
    iconInflight.set(id, req);
    return req;
  },
  launchAppItem(id: string, action: LaunchActionKind): Promise<void> {
    return invoke<void>("launch_app_item", { id, action });
  },
  togglePinApp(id: string, pinned: boolean): Promise<void> {
    return invoke<void>("toggle_pin_app", { id, pinned });
  },
  setItemAlias(id: string, alias: string): Promise<string | null> {
    return invoke<string | null>("set_item_alias", { id, alias });
  },
  refreshAppIndex(): Promise<number> {
    return invoke<number>("refresh_app_index");
  },
  copyTextAndHide(text: string): Promise<void> {
    return invoke<void>("copy_text_and_hide", { text });
  },
  pasteTextAndHide(text: string): Promise<void> {
    return invoke<void>("paste_text_and_hide", { text });
  },
  listClipboardItems(query: string, limit = 100): Promise<ClipboardEntry[]> {
    return invoke<ClipboardEntry[]>("list_clipboard_items", { query, limit });
  },
  pasteClipboardItem(id: string, pasteToPrevious: boolean): Promise<void> {
    return invoke<void>("paste_clipboard_item", { id, pasteToPrevious });
  },
  togglePinClipboard(id: string, pinned: boolean): Promise<void> {
    return invoke<void>("toggle_pin_clipboard", { id, pinned });
  },
  deleteClipboardItem(id: string): Promise<void> {
    return invoke<void>("delete_clipboard_item", { id });
  },
  clearClipboardHistory(keepPinned: boolean): Promise<void> {
    return invoke<void>("clear_clipboard_history", { keepPinned });
  },
  getSettings(): Promise<AppSettings> {
    return invoke<AppSettings>("get_settings");
  },
  getHotkeyStatus(): Promise<HotkeyStatus> {
    return invoke<HotkeyStatus>("get_hotkey_status");
  },
  updateSettings(settings: AppSettings): Promise<AppSettings> {
    return invoke<AppSettings>("update_settings", { settings });
  },
  hideLauncher(): Promise<void> {
    return invoke<void>("hide_launcher");
  },
  setLauncherCompact(compact: boolean): Promise<void> {
    return invoke<void>("set_launcher_compact", { compact });
  },
  searchUserFiles(query: string, category = "all", forceRefresh = false): Promise<FileSearchItem[]> {
    return invoke<FileSearchItem[]>("search_user_files", { query, category, forceRefresh });
  },
  getFilePreview(path: string): Promise<FilePreview | null> {
    return invoke<FilePreview | null>("get_file_preview", { path });
  },
  openFileItem(path: string, reveal = false): Promise<void> {
    return invoke<void>("open_file_item", { path, reveal });
  },
  listRunningApps(query: string): Promise<RunningAppProcess[]> {
    return invoke<RunningAppProcess[]>("list_running_apps", { query });
  },
  killRunningApp(pid: number): Promise<void> {
    return invoke<void>("kill_running_app", { pid });
  },
  listOpenWindows(query: string): Promise<OpenWindowItem[]> {
    return invoke<OpenWindowItem[]>("list_open_windows", { query });
  },
  focusOpenWindow(hwnd: number): Promise<void> {
    return invoke<void>("focus_open_window", { hwnd });
  },
  listNotes(query: string): Promise<NoteEntry[]> {
    return invoke<NoteEntry[]>("list_notes", { query });
  },
  saveNote(id: string | null, content: string): Promise<NoteEntry> {
    return invoke<NoteEntry>("save_note", { id, content });
  },
  togglePinNote(id: string, pinned: boolean): Promise<void> {
    return invoke<void>("toggle_pin_note", { id, pinned });
  },
  deleteNote(id: string): Promise<void> {
    return invoke<void>("delete_note", { id });
  },
  listSnippets(query: string): Promise<SnippetEntry[]> {
    return invoke<SnippetEntry[]>("list_snippets", { query });
  },
  saveSnippet(
    id: string | null,
    name: string,
    keyword: string,
    content: string
  ): Promise<SnippetEntry> {
    return invoke<SnippetEntry>("save_snippet", { id, name, keyword, content });
  },
  deleteSnippet(id: string): Promise<void> {
    return invoke<void>("delete_snippet", { id });
  },
  pasteSnippet(content: string): Promise<void> {
    return invoke<void>("paste_snippet", { content });
  },
  copySnippet(content: string): Promise<void> {
    return invoke<void>("copy_snippet", { content });
  },
  openExternalUrl(url: string): Promise<void> {
    return invoke<void>("open_external_url", { url });
  },
  getFxUpdatedAt(): Promise<number | null> {
    return invoke<number | null>("get_fx_updated_at");
  },
  saveFxRates(rates: Record<string, number>): Promise<number> {
    return invoke<number>("save_fx_rates", { rates });
  },
  getFocusTimer(): Promise<FocusTimerStatus> {
    return invoke<FocusTimerStatus>("get_focus_timer");
  },
  startFocusTimer(
    phase: string,
    durationSecs?: number,
    label?: string
  ): Promise<FocusTimerStatus> {
    return invoke<FocusTimerStatus>("start_focus_timer", {
      phase,
      durationSecs,
      label,
    });
  },
  toggleFocusTimer(): Promise<FocusTimerStatus> {
    return invoke<FocusTimerStatus>("toggle_focus_timer");
  },
  resetFocusTimer(): Promise<FocusTimerStatus> {
    return invoke<FocusTimerStatus>("reset_focus_timer");
  },
  listFocusCycles(): Promise<FocusCyclePreset[]> {
    return invoke<FocusCyclePreset[]>("list_focus_cycles");
  },
  saveFocusCycle(input: {
    id: string | null;
    name: string;
    focusMins: number;
    shortBreakMins: number;
    longBreakMins: number;
    sessionsBeforeLongBreak: number;
  }): Promise<FocusCyclePreset> {
    return invoke<FocusCyclePreset>("save_focus_cycle", {
      id: input.id,
      name: input.name,
      focusMins: input.focusMins,
      shortBreakMins: input.shortBreakMins,
      longBreakMins: input.longBreakMins,
      sessionsBeforeLongBreak: input.sessionsBeforeLongBreak,
    });
  },
  deleteFocusCycle(id: string): Promise<FocusTimerStatus> {
    return invoke<FocusTimerStatus>("delete_focus_cycle", { id });
  },
  selectFocusCycle(cycleId: string): Promise<FocusTimerStatus> {
    return invoke<FocusTimerStatus>("select_focus_cycle", { cycleId });
  },
  skipFocusPhase(): Promise<FocusTimerStatus> {
    return invoke<FocusTimerStatus>("skip_focus_phase");
  },
  getFocusStats(): Promise<FocusStats> {
    return invoke<FocusStats>("get_focus_stats");
  },
  updateFocusGoal(dailySessions: number, dailyMinutes: number): Promise<FocusStats> {
    return invoke<FocusStats>("update_focus_goal", {
      dailySessions,
      dailyMinutes,
    });
  },
  deleteFocusSession(id: string): Promise<FocusStats> {
    return invoke<FocusStats>("delete_focus_session", { id });
  },
  pickScreenColor(): Promise<PickedColor | null> {
    return invoke<PickedColor | null>("pick_screen_color");
  },
  getColorHistory(): Promise<PickedColor[]> {
    return invoke<PickedColor[]>("get_color_history");
  },
  addQuickReminder(title: string, durationSecs: number): Promise<QuickReminder> {
    return invoke<QuickReminder>("add_quick_reminder", { title, durationSecs });
  },
  listQuickReminders(): Promise<QuickReminder[]> {
    return invoke<QuickReminder[]>("list_quick_reminders");
  },
  cancelQuickReminder(id: string): Promise<QuickReminder[]> {
    return invoke<QuickReminder[]>("cancel_quick_reminder", { id });
  },
  getSystemInfo(): Promise<SystemInfoSnapshot> {
    return invoke<SystemInfoSnapshot>("get_system_info");
  },
  listTasks(query: string): Promise<TaskItem[]> {
    return invoke<TaskItem[]>("list_tasks", { query });
  },
  saveTask(
    id: string | null,
    title: string,
    status: TaskStatus,
    priority: TaskPriority,
    dueDate: string | null
  ): Promise<TaskItem> {
    return invoke<TaskItem>("save_task", {
      id,
      title,
      status,
      priority,
      dueDate,
    });
  },
  deleteTask(id: string): Promise<void> {
    return invoke<void>("delete_task", { id });
  },
  listQuicklinks(): Promise<QuicklinkItem[]> {
    return invoke<QuicklinkItem[]>("list_quicklinks");
  },
  saveQuicklink(
    id: string | null,
    name: string,
    url: string
  ): Promise<QuicklinkItem> {
    return invoke<QuicklinkItem>("save_quicklink", { id, name, url });
  },
  deleteQuicklink(id: string): Promise<void> {
    return invoke<void>("delete_quicklink", { id });
  },
  onLauncherShown(
    cb: (targetView?: "root" | "clipboard" | "focus" | "color") => void
  ): Promise<UnlistenFn> {
    return listen<string>("launcher-shown", (ev) =>
      cb(
        ev.payload === "clipboard"
          ? "clipboard"
          : ev.payload === "focus"
            ? "focus"
            : ev.payload === "color"
              ? "color"
              : "root"
      )
    );
  },
  onFocusTimerUpdated(cb: (status: FocusTimerStatus) => void): Promise<UnlistenFn> {
    return listen<FocusTimerStatus>("focus-timer-updated", (e) => cb(e.payload));
  },
  onClipboardUpdated(cb: (entry: ClipboardEntry) => void): Promise<UnlistenFn> {
    return listen<ClipboardEntry>("clipboard-updated", (e) => cb(e.payload));
  },
  onAppsReindexed(cb: (count: number) => void): Promise<UnlistenFn> {
    return listen<number>("apps-reindexed", (e) => cb(e.payload));
  },
  onReminderFired(cb: (ev: ReminderFiredEvent) => void): Promise<UnlistenFn> {
    return listen<ReminderFiredEvent>("reminder-fired", (e) => cb(e.payload));
  },
  onRemindersUpdated(cb: (items: QuickReminder[]) => void): Promise<UnlistenFn> {
    return listen<QuickReminder[]>("reminders-updated", (e) => cb(e.payload));
  },
};
