export interface AppEntry {
  id: string;
  name: string;
  execPath: string;
  launchTarget: string;
  launchArgs: string | null;
  workingDir: string | null;
  sourceKind: string;
  keywords: string;
  isPinned: boolean;
  updatedAt: number;
}

export interface SearchResultItem {
  id: string;
  kind: "app" | "command" | string;
  name: string;
  subtitle: string;
  execPath: string;
  launchTarget: string;
  sourceKind: string;
  isPinned: boolean;
  frecencyScore: number;
  matchScore: number;
  hitCount: number;
  alias?: string | null;
}

export interface CalcResult {
  input: string;
  result: string;
  secondary: string | null;
  kindLabel: string;
  copyValue: string;
}

export interface ReminderDraft {
  title: string;
  durationSecs: number;
  formattedDuration: string;
}

export interface QuickReminder {
  id: string;
  title: string;
  durationSecs: number;
  endsAt: number;
}

export interface ReminderFiredEvent {
  id: string;
  title: string;
  durationSecs: number;
}

export interface SystemInfoSnapshot {
  cpuUsagePct: number;
  memoryUsedGb: number;
  memoryTotalGb: number;
  memoryUsedPct: number;
  diskDrive: string;
  diskFreeGb: number;
  diskTotalGb: number;
  diskUsedPct: number;
  batteryLabel: string;
  batteryPct: number | null;
  isCharging: boolean | null;
  localIp: string;
}

export interface RootSearchResponse {
  calculator: CalcResult | null;
  reminderDraft?: ReminderDraft | null;
  items: SearchResultItem[];
}

export interface ClipboardEntry {
  id: string;
  contentHash: string;
  contentType: "text" | "link" | "color" | "email" | "image" | "file" | string;
  textContent: string;
  previewText: string;
  charCount: number;
  sourceAppName: string | null;
  sourceAppPath: string | null;
  isPinned: boolean;
  createdAt: number;
  lastCopiedAt: number;
}

export type RootDisplayMode =
  | "search_bar_only"
  | "favorites_only"
  | "top_5"
  | "top_10"
  | "all"
  | string;

export type ColorPickerFormat = "hex" | "hex_lower" | "rgb" | "hsl" | string;

export type UiDensity = "comfortable" | "compact" | string;

export type CalcNumberFormat = "id" | "us" | string;

export type FocusLayoutMode = "sidebar" | "timeline" | "zen" | string;

export interface FocusCyclePreset {
  id: string;
  name: string;
  focusMins: number;
  shortBreakMins: number;
  longBreakMins: number;
  sessionsBeforeLongBreak: number;
  isBuiltin: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface AppSettings {
  hotkey: string;
  clipboardHotkey: string;
  launchAtStartup: boolean;
  clipboardRetention: string;
  excludedApps: string[];
  remToPx: number;
  colorDetection: boolean;
  calcNumberFormat: CalcNumberFormat;
  accentColor: string;
  backgroundColor: string;
  fontFamily: string;
  fontSize: number;
  monoFontFamily: string;
  uiDensity: UiDensity;
  rootDisplayMode: RootDisplayMode;
  customSearchFolders: string[];
  colorPickerFormat: ColorPickerFormat;
  autoStartBreak: boolean;
  focusLayout: FocusLayoutMode;
  activeFocusCycleId: string;
  autoCycle: boolean;
}

export interface HotkeyStatus {
  activeHotkey: string;
  warning: string | null;
}

export type LaunchActionKind = "open" | "runAsAdmin" | "revealInFolder";

export type LauncherView =
  | "root"
  | "clipboard"
  | "files"
  | "emoji"
  | "processes"
  | "windows"
  | "notes"
  | "snippets"
  | "tasks"
  | "focus"
  | "color"
  | "system-info"
  | "help"
  | "settings";

export interface PickedColor {
  r: number;
  g: number;
  b: number;
  hex: string;
  hexLower: string;
  rgb: string;
  hsl: string;
  x: number;
  y: number;
}

export interface FocusTimerStatus {
  phase: "idle" | "focus" | "short_break" | "long_break" | string;
  remainingSecs: number;
  totalSecs: number;
  isRunning: boolean;
  label: string;
  completedSessions: number;
  cycleId: string;
  cycleName: string;
  cycleSession: number;
  cycleTotalSessions: number;
  nextPhase: "focus" | "short_break" | "long_break" | "complete" | string;
  nextPhaseSecs: number;
  cycleCompleted: boolean;
}

export interface FocusSessionEntry {
  id: string;
  label: string;
  durationSecs: number;
  completedAt: number;
}

export interface FocusDailyPoint {
  date: string;
  dayLabel: string;
  sessions: number;
  totalSecs: number;
}

export interface FocusGoal {
  dailySessions: number;
  dailyMinutes: number;
}

export interface FocusStats {
  todaySessions: number;
  todaySecs: number;
  weekSessions: number;
  weekSecs: number;
  totalSessions: number;
  totalSecs: number;
  currentStreakDays: number;
  dailyGoal: FocusGoal;
  last7Days: FocusDailyPoint[];
  recentSessions: FocusSessionEntry[];
}

export interface NoteEntry {
  id: string;
  title: string;
  content: string;
  isPinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface FileSearchItem {
  name: string;
  path: string;
  parentDir: string;
  extension: string;
  kindLabel: "folder" | "image" | "video" | "document" | "file" | string;
  isDir: boolean;
  sizeBytes: number;
  modifiedAt: number;
}

export interface FilePreview {
  kind: "image" | "text";
  content: string;
  truncated: boolean;
}

export interface RunningAppProcess {
  pid: number;
  name: string;
  title: string;
  execPath: string;
}

export interface OpenWindowItem {
  hwnd: number;
  pid: number;
  name: string;
  title: string;
  execPath: string;
  isMinimized: boolean;
}

export interface SnippetEntry {
  id: string;
  name: string;
  keyword: string;
  content: string;
  createdAt: number;
  updatedAt: number;
}

export type TaskStatus = "in_progress" | "todo" | "done";
export type TaskPriority = "none" | "low" | "medium" | "high" | "urgent";

export interface TaskItem {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface QuicklinkItem {
  id: string;
  name: string;
  url: string;
  createdAt: number;
}

export interface CommandArgSpec {
  key: string;
  placeholder: string;
  required?: boolean;
}
