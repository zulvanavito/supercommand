use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppEntry {
    pub id: String,
    pub name: String,
    pub exec_path: String,
    pub launch_target: String,
    pub launch_args: Option<String>,
    pub working_dir: Option<String>,
    pub source_kind: String,
    pub keywords: String,
    pub is_pinned: bool,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResultItem {
    pub id: String,
    pub kind: String, // "app" | "command"
    pub name: String,
    pub subtitle: String,
    pub exec_path: String,
    pub launch_target: String,
    pub source_kind: String,
    pub is_pinned: bool,
    pub frecency_score: f64,
    pub match_score: f64,
    pub hit_count: i64,
    #[serde(default)]
    pub alias: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CalcResult {
    pub input: String,
    pub result: String,
    pub secondary: Option<String>,
    pub kind_label: String,
    pub copy_value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardEntry {
    pub id: String,
    pub content_hash: String,
    pub content_type: String, // "text" | "link" | "color"
    pub text_content: String,
    pub preview_text: String,
    pub char_count: i64,
    pub source_app_name: Option<String>,
    pub source_app_path: Option<String>,
    pub is_pinned: bool,
    pub created_at: i64,
    pub last_copied_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub hotkey: String,
    #[serde(default = "default_clipboard_hotkey")]
    pub clipboard_hotkey: String,
    #[serde(default)]
    pub launch_at_startup: bool,
    pub clipboard_retention: String,
    pub excluded_apps: Vec<String>,
    pub rem_to_px: f64,
    pub color_detection: bool,
    #[serde(default = "default_calc_number_format")]
    pub calc_number_format: String,
    #[serde(default = "default_accent_color")]
    pub accent_color: String,
    #[serde(default = "default_background_color")]
    pub background_color: String,
    #[serde(default = "default_font_family")]
    pub font_family: String,
    #[serde(default = "default_font_size")]
    pub font_size: u8,
    #[serde(default = "default_mono_font_family")]
    pub mono_font_family: String,
    #[serde(default = "default_ui_density")]
    pub ui_density: String,
    #[serde(default = "default_root_display_mode")]
    pub root_display_mode: String,
    #[serde(default)]
    pub custom_search_folders: Vec<String>,
    #[serde(default = "default_color_picker_format")]
    pub color_picker_format: String,
    #[serde(default)]
    pub auto_start_break: bool,
    #[serde(default = "default_focus_layout")]
    pub focus_layout: String,
    #[serde(default = "default_active_focus_cycle_id")]
    pub active_focus_cycle_id: String,
    #[serde(default = "default_auto_cycle")]
    pub auto_cycle: bool,
}

fn default_clipboard_hotkey() -> String {
    "Ctrl+Shift+V".to_string()
}

fn default_calc_number_format() -> String {
    "id".to_string()
}

fn default_accent_color() -> String {
    "#00b4d8".to_string()
}

fn default_background_color() -> String {
    "#191919".to_string()
}

fn default_font_family() -> String {
    "system".to_string()
}

fn default_font_size() -> u8 {
    14
}

fn default_mono_font_family() -> String {
    "cascadia".to_string()
}

fn default_ui_density() -> String {
    "comfortable".to_string()
}

fn default_root_display_mode() -> String {
    "all".to_string()
}

fn default_color_picker_format() -> String {
    "hex".to_string()
}

fn default_focus_layout() -> String {
    "sidebar".to_string()
}

fn default_active_focus_cycle_id() -> String {
    "deep-work".to_string()
}

fn default_auto_cycle() -> bool {
    true
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            hotkey: "Alt+Space".to_string(),
            clipboard_hotkey: default_clipboard_hotkey(),
            launch_at_startup: false,
            clipboard_retention: "P1M".to_string(),
            excluded_apps: vec![
                "1Password.exe".to_string(),
                "Bitwarden.exe".to_string(),
                "KeePassXC.exe".to_string(),
            ],
            rem_to_px: 16.0,
            color_detection: true,
            calc_number_format: default_calc_number_format(),
            accent_color: default_accent_color(),
            background_color: default_background_color(),
            font_family: default_font_family(),
            font_size: default_font_size(),
            mono_font_family: default_mono_font_family(),
            ui_density: default_ui_density(),
            root_display_mode: default_root_display_mode(),
            custom_search_folders: Vec::new(),
            color_picker_format: default_color_picker_format(),
            auto_start_break: false,
            focus_layout: default_focus_layout(),
            active_focus_cycle_id: default_active_focus_cycle_id(),
            auto_cycle: default_auto_cycle(),
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LaunchActionKind {
    Open,
    RunAsAdmin,
    RevealInFolder,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileSearchItem {
    pub name: String,
    pub path: String,
    pub parent_dir: String,
    pub extension: String,
    pub kind_label: String, // "folder" | "image" | "video" | "document" | "file"
    pub is_dir: bool,
    pub size_bytes: u64,
    pub modified_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FilePreview {
    pub kind: String, // "image" | "text"
    pub content: String,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FocusCyclePreset {
    pub id: String,
    pub name: String,
    pub focus_mins: u32,
    pub short_break_mins: u32,
    pub long_break_mins: u32,
    pub sessions_before_long_break: u32,
    pub is_builtin: bool,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FocusTimerStatus {
    pub phase: String, // "idle" | "focus" | "short_break" | "long_break"
    pub remaining_secs: u64,
    pub total_secs: u64,
    pub is_running: bool,
    pub label: String,
    pub completed_sessions: u32,
    pub cycle_id: String,
    pub cycle_name: String,
    pub cycle_session: u32,
    pub cycle_total_sessions: u32,
    pub next_phase: String, // "focus" | "short_break" | "long_break" | "complete"
    pub next_phase_secs: u64,
    pub cycle_completed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FocusSessionEntry {
    pub id: String,
    pub label: String,
    pub duration_secs: u64,
    pub completed_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FocusDailyPoint {
    pub date: String,
    pub day_label: String,
    pub sessions: u32,
    pub total_secs: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FocusGoal {
    pub daily_sessions: u32,
    pub daily_minutes: u32,
}

impl Default for FocusGoal {
    fn default() -> Self {
        Self {
            daily_sessions: 4,
            daily_minutes: 120,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FocusStats {
    pub today_sessions: u32,
    pub today_secs: u64,
    pub week_sessions: u32,
    pub week_secs: u64,
    pub total_sessions: u32,
    pub total_secs: u64,
    pub current_streak_days: u32,
    pub daily_goal: FocusGoal,
    pub last_7_days: Vec<FocusDailyPoint>,
    pub recent_sessions: Vec<FocusSessionEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunningAppProcess {
    pub pid: u32,
    pub name: String,
    pub title: String,
    pub exec_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OpenWindowItem {
    pub hwnd: isize,
    pub pid: u32,
    pub name: String,
    pub title: String,
    pub exec_path: String,
    pub is_minimized: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SnippetEntry {
    pub id: String,
    pub name: String,
    pub keyword: String,
    pub content: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteEntry {
    pub id: String,
    pub title: String,
    pub content: String,
    pub is_pinned: bool,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PickedColor {
    pub r: u8,
    pub g: u8,
    pub b: u8,
    pub hex: String,
    pub hex_lower: String,
    pub rgb: String,
    pub hsl: String,
    pub x: i32,
    pub y: i32,
}

impl PickedColor {
    pub fn value_for_format(&self, format: &str) -> &str {
        match format {
            "hex_lower" => &self.hex_lower,
            "rgb" => &self.rgb,
            "hsl" => &self.hsl,
            _ => &self.hex,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ReminderDraft {
    pub title: String,
    pub duration_secs: u64,
    pub formatted_duration: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct QuickReminder {
    pub id: String,
    pub title: String,
    pub duration_secs: u64,
    pub ends_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ReminderFiredEvent {
    pub id: String,
    pub title: String,
    pub duration_secs: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfoSnapshot {
    pub cpu_usage_pct: f32,
    pub memory_used_gb: f64,
    pub memory_total_gb: f64,
    pub memory_used_pct: u32,
    pub disk_drive: String,
    pub disk_free_gb: f64,
    pub disk_total_gb: f64,
    pub disk_used_pct: u32,
    pub battery_label: String,
    pub battery_pct: Option<u8>,
    pub is_charging: Option<bool>,
    pub local_ip: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskItem {
    pub id: String,
    pub title: String,
    pub status: String,   // "in_progress" | "todo" | "done"
    pub priority: String, // "none" | "low" | "medium" | "high" | "urgent"
    pub due_date: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuicklinkItem {
    pub id: String,
    pub name: String,
    pub url: String,
    pub created_at: i64,
}
