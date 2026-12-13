pub mod db;
pub mod models;
pub mod services;

use std::sync::Mutex;
use std::time::{Duration, Instant};

use chrono::{Local, Utc};
use serde::Serialize;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, Size, State, WindowEvent};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

use db::Database;
use models::{
    AppSettings, CalcResult, ClipboardEntry, FilePreview, FileSearchItem, FocusCyclePreset,
    FocusStats, FocusTimerStatus, LaunchActionKind, NoteEntry, OpenWindowItem, PickedColor,
    QuickReminder, QuicklinkItem, ReminderDraft, RunningAppProcess, SearchResultItem, SnippetEntry,
    SystemInfoSnapshot, TaskItem,
};
use services::{
    app_indexer, calculator, clipboard, color_picker, file_search, focus_timer, frecency,
    launcher, process_manager, reminders, snippets, system_info, win32_focus,
};

const LAUNCHER_WIDTH: f64 = 760.0;
const LAUNCHER_FULL_HEIGHT: f64 = 520.0;
const LAUNCHER_COMPACT_HEIGHT: f64 = 56.0;

pub struct AppState {
    pub db: Database,
    pub last_external_hwnd: Mutex<Option<isize>>,
    pub active_hotkey: Mutex<String>,
    pub active_clipboard_hotkey: Mutex<String>,
    pub hotkey_warning: Mutex<Option<String>>,
    pub suppress_blur_until: Mutex<Instant>,
    pub fx_rates: Mutex<Option<calculator::FxRates>>,
    pub focus_timer: Mutex<focus_timer::FocusTimerState>,
    pub color_history: Mutex<Vec<PickedColor>>,
    pub is_compact_window: Mutex<bool>,
    pub reminders: Mutex<Vec<QuickReminder>>,
    pub last_cpu_sample: Mutex<Option<system_info::CpuSample>>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HotkeyStatus {
    pub active_hotkey: String,
    pub warning: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RootSearchResponse {
    pub calculator: Option<CalcResult>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reminder_draft: Option<ReminderDraft>,
    pub items: Vec<SearchResultItem>,
}

fn builtin_cmd(id: &str, name: &str, subtitle: &str) -> SearchResultItem {
    SearchResultItem {
        id: id.to_string(),
        kind: "command".to_string(),
        name: name.to_string(),
        subtitle: subtitle.to_string(),
        exec_path: String::new(),
        launch_target: String::new(),
        source_kind: "builtin".to_string(),
        is_pinned: false,
        frecency_score: 0.0,
        match_score: 0.0,
        hit_count: 0,
        alias: None,
    }
}

fn builtin_commands() -> Vec<SearchResultItem> {
    vec![
        builtin_cmd(
            "builtin:search-files",
            "Search Files",
            "File Search",
        ),
        builtin_cmd(
            "builtin:search-emoji",
            "Search Emoji & Symbols",
            "Emoji Picker",
        ),
        builtin_cmd(
            "builtin:kill-app",
            "Kill Running App",
            "Force Close App",
        ),
        builtin_cmd(
            "builtin:switch-window",
            "Switch Running Window",
            "Jump to an open application window",
        ),
        builtin_cmd(
            "builtin:system-info",
            "System Info",
            "CPU, RAM, Disk, Battery & Local IP",
        ),
        builtin_cmd(
            "builtin:clipboard-history",
            "Clipboard History",
            "Search and paste previously copied items",
        ),
        builtin_cmd(
            "builtin:quick-notes",
            "Quick Notes",
            "Scratchpad & Notes",
        ),
        builtin_cmd(
            "builtin:snippets",
            "Snippets",
            "Save & paste reusable text templates",
        ),
        builtin_cmd(
            "builtin:tasks",
            "Quick Tasks",
            "Manage personal tasks, status & priorities",
        ),
        builtin_cmd(
            "builtin:create-task",
            "Create Task",
            "Create a task inline with Tab arguments",
        ),
        builtin_cmd(
            "builtin:create-note",
            "Create Quick Note",
            "Create a quick note inline from Root Search",
        ),
        builtin_cmd(
            "builtin:create-snippet",
            "Create Snippet",
            "Create a reusable snippet inline",
        ),
        builtin_cmd(
            "builtin:create-reminder",
            "Set Quick Reminder",
            "Start a quick countdown reminder inline",
        ),
        builtin_cmd(
            "builtin:create-quicklink",
            "Create Quicklink",
            "Save a web quicklink to launch from Root Search",
        ),
        builtin_cmd(
            "builtin:focus-timer",
            "Focus Timer",
            "Pomodoro Focus & Break Timer",
        ),
        builtin_cmd(
            "builtin:color-picker",
            "Color Picker",
            "Pick a pixel color from screen (Eyedropper)",
        ),
        builtin_cmd(
            "builtin:refresh-apps",
            "Refresh Installed Apps",
            "Re-scan Start Menu, Registry, and Store apps",
        ),
        builtin_cmd(
            "builtin:settings",
            "Launcher Settings",
            "Configure hotkey, calculator, and clipboard retention",
        ),
        builtin_cmd(
            "builtin:help",
            "Bantuan",
            "Panduan fitur, shortcut, dan cara kerja",
        ),
        builtin_cmd(
            "builtin:win-left",
            "Window: Left Half",
            "Snap active window to the left half of screen",
        ),
        builtin_cmd(
            "builtin:win-right",
            "Window: Right Half",
            "Snap active window to the right half of screen",
        ),
        builtin_cmd(
            "builtin:win-maximize",
            "Window: Maximize",
            "Maximize active window to full screen",
        ),
        builtin_cmd(
            "builtin:win-center",
            "Window: Center",
            "Center active window at 75% screen size",
        ),
        builtin_cmd(
            "builtin:win-minimize",
            "Window: Minimize",
            "Minimize active window to taskbar",
        ),
        builtin_cmd(
            "builtin:sys-empty-trash",
            "System: Empty Recycle Bin",
            "Permanently clear all items in Recycle Bin",
        ),
        builtin_cmd(
            "builtin:sys-lock",
            "System: Lock Screen",
            "Lock Windows workstation immediately",
        ),
        builtin_cmd(
            "builtin:sys-sleep",
            "System: Sleep",
            "Put Windows into sleep mode",
        ),
        builtin_cmd(
            "builtin:sys-toggle-mute",
            "System: Toggle Mute",
            "Mute or unmute Windows master volume",
        ),
        builtin_cmd(
            "builtin:sys-volume-up",
            "System: Volume Up",
            "Increase Windows volume (+10%)",
        ),
        builtin_cmd(
            "builtin:sys-volume-down",
            "System: Volume Down",
            "Decrease Windows volume (-10%)",
        ),
        builtin_cmd(
            "builtin:sys-toggle-theme",
            "System: Toggle Dark / Light Mode",
            "Switch Windows apps and system theme between Dark and Light",
        ),
        builtin_cmd(
            "builtin:sys-sign-out",
            "System: Sign Out",
            "Sign out of current Windows session (confirmation required)",
        ),
        builtin_cmd(
            "builtin:sys-restart",
            "System: Restart",
            "Restart Windows immediately (confirmation required)",
        ),
        builtin_cmd(
            "builtin:sys-shutdown",
            "System: Shut Down",
            "Shut down Windows immediately (confirmation required)",
        ),
    ]
}

fn apply_launcher_compact_size(app: &AppHandle, compact: bool) {
    let state = app.state::<AppState>();
    let changed = {
        let Ok(mut guard) = state.is_compact_window.lock() else {
            return;
        };
        if *guard == compact {
            false
        } else {
            *guard = compact;
            true
        }
    };
    if !changed {
        return;
    }
    if let Some(window) = app.get_webview_window("main") {
        let height = if compact {
            LAUNCHER_COMPACT_HEIGHT
        } else {
            LAUNCHER_FULL_HEIGHT
        };
        let _ = window.set_size(Size::Logical(LogicalSize::new(LAUNCHER_WIDTH, height)));
    }
}

fn position_window_on_cursor_monitor(window: &tauri::WebviewWindow) {
    let scale = window.scale_factor().unwrap_or(1.0);
    let ref_w = (LAUNCHER_WIDTH * scale).round() as i32;
    let ref_h = (LAUNCHER_FULL_HEIGHT * scale).round() as i32;
    if let Some((left, top, right, bottom)) = win32_focus::get_cursor_monitor_work_area() {
        let work_w = right - left;
        let work_h = bottom - top;
        let x = left + ((work_w - ref_w) / 2).max(0);
        let y = top + ((work_h - ref_h) / 3).max(24);
        let _ = window.set_position(PhysicalPosition::new(x, y));
    }
}

pub fn toggle_launcher_window(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let is_visible = window.is_visible().unwrap_or(false);
    if is_visible {
        let _ = window.hide();
        return;
    }

    show_launcher_window(app, 280);
}

pub fn toggle_clipboard_window(app: &AppHandle) {
    show_launcher_window_view(app, 280, "clipboard");
}

pub fn show_launcher_window(app: &AppHandle, suppress_blur_ms: u64) {
    show_launcher_window_view(app, suppress_blur_ms, "root");
}

pub fn show_launcher_window_view(app: &AppHandle, suppress_blur_ms: u64, target_view: &str) {
    if target_view != "root" {
        apply_launcher_compact_size(app, false);
    }
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let state = app.state::<AppState>();
    if let Some(hwnd) = win32_focus::capture_external_foreground_hwnd() {
        if let Ok(mut guard) = state.last_external_hwnd.lock() {
            *guard = Some(hwnd);
        }
    }

    if let Ok(mut guard) = state.suppress_blur_until.lock() {
        *guard = Instant::now() + Duration::from_millis(suppress_blur_ms);
    }

    position_window_on_cursor_monitor(&window);
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
    let _ = app.emit("launcher-shown", target_view);
}

#[tauri::command]
fn search_root(state: State<'_, AppState>, query: String) -> Result<RootSearchResponse, String> {
    let settings = state.db.load_settings()?;
    let fx = state.fx_rates.lock().ok().and_then(|g| g.clone());
    let reminder_draft = reminders::parse_reminder_query(&query);
    let calc = if reminder_draft.is_some() {
        None
    } else {
        calculator::evaluate_with_options(
            &query,
            settings.rem_to_px,
            settings.color_detection,
            fx.as_ref(),
            calculator::NumberFormat::from_setting(&settings.calc_number_format),
        )
    };
    let apps = state.db.list_apps()?;
    let quicklinks = state.db.list_quicklinks().unwrap_or_default();
    let fmap = state.db.list_frecency_map()?;
    let aliases = state.db.load_aliases().unwrap_or_default();
    let pinned_items = state.db.load_pinned_items().unwrap_or_default();
    let now = Utc::now().timestamp();
    let mut candidates = builtin_commands();
    for cmd in &mut candidates {
        cmd.is_pinned = pinned_items.contains(&cmd.id);
    }
    for ql in quicklinks {
        let ql_id = format!("quicklink:{}", ql.id);
        candidates.push(SearchResultItem {
            id: ql_id.clone(),
            kind: "quicklink".to_string(),
            name: ql.name,
            subtitle: ql.url.clone(),
            exec_path: String::new(),
            launch_target: ql.url,
            source_kind: "quicklink".to_string(),
            is_pinned: pinned_items.contains(&ql_id),
            frecency_score: 0.0,
            match_score: 0.0,
            hit_count: 0,
            alias: None,
        });
    }
    let items = frecency::rank_search_results(
        &query,
        &apps,
        &candidates,
        &fmap,
        &aliases,
        now,
        30,
    );
    Ok(RootSearchResponse {
        calculator: calc,
        reminder_draft,
        items,
    })
}

#[tauri::command]
fn launch_app_item(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    action: LaunchActionKind,
) -> Result<(), String> {
    if id.starts_with("builtin:") {
        let now = Utc::now().timestamp();
        if id.starts_with("builtin:win-") {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.hide();
            }
            let target = state.last_external_hwnd.lock().ok().and_then(|g| *g);
            win32_focus::apply_window_command(target, &id)?;
        } else if id.starts_with("builtin:sys-") {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.hide();
            }
            win32_focus::execute_system_command(&id)?;
        }
        state.db.record_hit(&id, "command", now)?;
        return Ok(());
    }

    if let Some(raw_id) = id.strip_prefix("quicklink:") {
        let Some(ql) = state.db.get_quicklink_by_id(raw_id)? else {
            return Err(format!("Quicklink not found: {id}"));
        };
        launcher::open_url(&ql.url)?;
        let now = Utc::now().timestamp();
        state.db.record_hit(&id, "quicklink", now)?;
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.hide();
        }
        return Ok(());
    }

    let Some(entry) = state.db.get_app_by_id(&id)? else {
        return Err(format!("Application not found: {id}"));
    };
    launcher::launch_app(&entry, action)?;
    let now = Utc::now().timestamp();
    state.db.record_hit(&id, "app", now)?;
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
    Ok(())
}

#[tauri::command]
fn toggle_pin_app(state: State<'_, AppState>, id: String, pinned: bool) -> Result<(), String> {
    state.db.set_app_pinned(&id, pinned)
}

#[tauri::command]
fn set_item_alias(
    state: State<'_, AppState>,
    id: String,
    alias: String,
) -> Result<Option<String>, String> {
    state.db.set_alias(&id, &alias, Utc::now().timestamp())
}

#[tauri::command]
fn refresh_app_index(app: AppHandle, state: State<'_, AppState>) -> Result<usize, String> {
    let collected = app_indexer::collect_installed_apps();
    let count = state.db.replace_apps(&collected)?;
    let _ = app.emit("apps-reindexed", count);
    Ok(count)
}

#[tauri::command]
fn copy_text_and_hide(app: AppHandle, text: String) -> Result<(), String> {
    clipboard::set_clipboard_text(&text)?;
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
    Ok(())
}

#[tauri::command]
fn paste_text_and_hide(
    app: AppHandle,
    state: State<'_, AppState>,
    text: String,
) -> Result<(), String> {
    clipboard::set_clipboard_text(&text)?;
    let now = Utc::now().timestamp();
    let _ = state.db.upsert_clipboard_text(&text, None, None, now);
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
    let target = state
        .last_external_hwnd
        .lock()
        .ok()
        .and_then(|g| *g);
    std::thread::spawn(move || {
        win32_focus::restore_focus_and_paste(target);
    });
    Ok(())
}

#[tauri::command]
fn list_clipboard_items(
    state: State<'_, AppState>,
    query: String,
    limit: Option<usize>,
) -> Result<Vec<ClipboardEntry>, String> {
    state
        .db
        .list_clipboard_items(&query, limit.unwrap_or(100).min(500))
}

#[tauri::command]
fn paste_clipboard_item(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    paste_to_previous: bool,
) -> Result<(), String> {
    let Some(item) = state.db.get_clipboard_item(&id)? else {
        return Err("Clipboard item no longer exists".to_string());
    };
    let now = Utc::now().timestamp();
    if item.content_type == "image" {
        clipboard::set_clipboard_image(&item.text_content)?;
        let _ = state.db.touch_clipboard_item(&item.id, now);
    } else if item.content_type == "file" {
        let paths: Vec<String> = item
            .text_content
            .lines()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();
        clipboard::set_clipboard_files(&paths)?;
        let _ = state.db.touch_clipboard_item(&item.id, now);
    } else {
        clipboard::set_clipboard_text(&item.text_content)?;
        let _ = state.db.upsert_clipboard_text(
            &item.text_content,
            item.source_app_name.as_deref(),
            item.source_app_path.as_deref(),
            now,
        );
    }

    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }

    if paste_to_previous {
        let target = state
            .last_external_hwnd
            .lock()
            .ok()
            .and_then(|g| *g);
        std::thread::spawn(move || {
            win32_focus::restore_focus_and_paste(target);
        });
    }

    Ok(())
}

#[tauri::command]
fn toggle_pin_clipboard(
    state: State<'_, AppState>,
    id: String,
    pinned: bool,
) -> Result<(), String> {
    state.db.set_clipboard_pinned(&id, pinned)
}

#[tauri::command]
fn delete_clipboard_item(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.db.delete_clipboard_item(&id)
}

#[tauri::command]
fn clear_clipboard_history(state: State<'_, AppState>, keep_pinned: bool) -> Result<(), String> {
    state.db.clear_clipboard_history(keep_pinned)
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    state.db.load_settings()
}

#[tauri::command]
async fn get_app_icon(state: State<'_, AppState>, id: String) -> Result<Option<String>, String> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if let Some(cached) = db.get_app_icon(&id)? {
            return Ok(Some(cached));
        }
        let Some(app) = db.get_app_by_id(&id)? else {
            return Ok(None);
        };
        let Some(data_url) = services::app_icon::extract_app_icon_data_url(&app) else {
            return Ok(None);
        };
        let _ = db.save_app_icon(&id, &data_url, chrono::Utc::now().timestamp());
        Ok(Some(data_url))
    })
    .await
    .map_err(|e| format!("Icon task failed: {e}"))?
}

#[tauri::command]
async fn search_user_files(
    state: State<'_, AppState>,
    query: String,
    category: Option<String>,
    force_refresh: Option<bool>,
) -> Result<Vec<FileSearchItem>, String> {
    let cat = category.unwrap_or_else(|| "all".to_string());
    let force = force_refresh.unwrap_or(false);
    let custom_folders = state
        .db
        .load_settings()
        .map(|s| s.custom_search_folders)
        .unwrap_or_default();
    tauri::async_runtime::spawn_blocking(move || {
        Ok(file_search::search_user_files(
            &query,
            &cat,
            &custom_folders,
            force,
            50,
        ))
    })
    .await
    .map_err(|e| format!("File search task failed: {e}"))?
}

#[tauri::command]
async fn get_file_preview(
    state: State<'_, AppState>,
    path: String,
) -> Result<Option<FilePreview>, String> {
    let custom_folders = state
        .db
        .load_settings()
        .map(|s| s.custom_search_folders)
        .unwrap_or_default();
    tauri::async_runtime::spawn_blocking(move || {
        file_search::read_file_preview(&path, &custom_folders)
    })
    .await
    .map_err(|e| format!("File preview task failed: {e}"))?
}

#[tauri::command]
async fn list_running_apps(query: String) -> Result<Vec<RunningAppProcess>, String> {
    tauri::async_runtime::spawn_blocking(move || Ok(process_manager::list_running_apps(&query)))
        .await
        .map_err(|e| format!("Process list task failed: {e}"))?
}

#[tauri::command]
async fn kill_running_app(pid: u32) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || process_manager::kill_process_by_pid(pid))
        .await
        .map_err(|e| format!("Kill process task failed: {e}"))?
}

#[tauri::command]
async fn list_open_windows(query: String) -> Result<Vec<OpenWindowItem>, String> {
    tauri::async_runtime::spawn_blocking(move || Ok(process_manager::list_open_windows(&query)))
        .await
        .map_err(|e| format!("Open window list task failed: {e}"))?
}

#[tauri::command]
fn focus_open_window(
    app: AppHandle,
    state: State<'_, AppState>,
    hwnd: isize,
) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
    win32_focus::focus_open_window(hwnd)?;
    let _ = state
        .db
        .record_hit("builtin:switch-window", "command", Utc::now().timestamp());
    Ok(())
}

#[tauri::command]
fn open_file_item(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
    reveal: bool,
) -> Result<(), String> {
    file_search::open_or_reveal_file(&path, reveal)?;
    let _ = state
        .db
        .record_hit("builtin:search-files", "command", Utc::now().timestamp());
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
    Ok(())
}

#[tauri::command]
fn open_external_url(app: AppHandle, url: String) -> Result<(), String> {
    launcher::open_url(&url)?;
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
    Ok(())
}

#[tauri::command]
fn get_fx_updated_at(state: State<'_, AppState>) -> Result<Option<i64>, String> {
    Ok(state
        .fx_rates
        .lock()
        .ok()
        .and_then(|g| g.as_ref().and_then(|fx| fx.updated_at)))
}

#[tauri::command]
fn save_fx_rates(
    state: State<'_, AppState>,
    rates: std::collections::HashMap<String, f64>,
) -> Result<i64, String> {
    let now = Utc::now().timestamp();
    let saved = state.db.save_fx_rates(&rates, now)?;
    if let Ok(mut guard) = state.fx_rates.lock() {
        *guard = Some(saved);
    }
    Ok(now)
}

#[tauri::command]
fn list_notes(state: State<'_, AppState>, query: String) -> Result<Vec<NoteEntry>, String> {
    state.db.list_notes(&query)
}

#[tauri::command]
fn save_note(
    state: State<'_, AppState>,
    id: Option<String>,
    content: String,
) -> Result<NoteEntry, String> {
    state
        .db
        .save_note(id.as_deref(), &content, Utc::now().timestamp())
}

#[tauri::command]
fn toggle_pin_note(state: State<'_, AppState>, id: String, pinned: bool) -> Result<(), String> {
    state.db.set_note_pinned(&id, pinned)
}

#[tauri::command]
fn delete_note(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.db.delete_note(&id)
}

#[tauri::command]
fn list_snippets(state: State<'_, AppState>, query: String) -> Result<Vec<SnippetEntry>, String> {
    state.db.list_snippets(&query)
}

#[tauri::command]
fn save_snippet(
    state: State<'_, AppState>,
    id: Option<String>,
    name: String,
    keyword: String,
    content: String,
) -> Result<SnippetEntry, String> {
    state
        .db
        .save_snippet(id.as_deref(), &name, &keyword, &content, Utc::now().timestamp())
}

#[tauri::command]
fn delete_snippet(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.db.delete_snippet(&id)
}

#[tauri::command]
fn list_tasks(state: State<'_, AppState>, query: String) -> Result<Vec<TaskItem>, String> {
    state.db.list_tasks(&query)
}

#[tauri::command]
fn save_task(
    state: State<'_, AppState>,
    id: Option<String>,
    title: String,
    status: String,
    priority: String,
    due_date: Option<String>,
) -> Result<TaskItem, String> {
    state.db.save_task(
        id.as_deref(),
        &title,
        &status,
        &priority,
        due_date.as_deref(),
        Utc::now().timestamp(),
    )
}

#[tauri::command]
fn delete_task(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.db.delete_task(&id)
}

#[tauri::command]
fn list_quicklinks(state: State<'_, AppState>) -> Result<Vec<QuicklinkItem>, String> {
    state.db.list_quicklinks()
}

#[tauri::command]
fn save_quicklink(
    state: State<'_, AppState>,
    id: Option<String>,
    name: String,
    url: String,
) -> Result<QuicklinkItem, String> {
    state
        .db
        .save_quicklink(id.as_deref(), &name, &url, Utc::now().timestamp())
}

#[tauri::command]
fn delete_quicklink(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.db.delete_quicklink(&id)
}

#[tauri::command]
fn paste_snippet(
    app: AppHandle,
    state: State<'_, AppState>,
    content: String,
) -> Result<(), String> {
    let clip = clipboard::get_clipboard_text().unwrap_or_default();
    let expanded = snippets::expand_snippet_placeholders(&content, &clip, Local::now());
    let _ = state
        .db
        .record_hit("builtin:snippets", "command", Utc::now().timestamp());
    paste_text_and_hide(app, state, expanded)
}

#[tauri::command]
fn copy_snippet(
    app: AppHandle,
    state: State<'_, AppState>,
    content: String,
) -> Result<(), String> {
    let clip = clipboard::get_clipboard_text().unwrap_or_default();
    let expanded = snippets::expand_snippet_placeholders(&content, &clip, Local::now());
    let now = Utc::now().timestamp();
    let _ = state
        .db
        .upsert_clipboard_text(&expanded, Some("Snippets"), None, now);
    let _ = state.db.record_hit("builtin:snippets", "command", now);
    copy_text_and_hide(app, expanded)
}

#[tauri::command]
fn add_quick_reminder(
    app: AppHandle,
    state: State<'_, AppState>,
    title: String,
    duration_secs: u64,
) -> Result<QuickReminder, String> {
    let clean_title = {
        let t = title.trim();
        if t.is_empty() {
            "Reminder".to_string()
        } else {
            t.chars().take(120).collect()
        }
    };
    let clamped = duration_secs.clamp(1, 86_400);
    let item = QuickReminder {
        id: uuid::Uuid::new_v4().to_string(),
        title: clean_title,
        duration_secs: clamped,
        ends_at: Utc::now().timestamp() + clamped as i64,
    };
    let snapshot = {
        let mut guard = state.reminders.lock().map_err(|e| e.to_string())?;
        guard.push(item.clone());
        guard.sort_by_key(|r| r.ends_at);
        guard.clone()
    };
    let _ = app.emit("reminders-updated", &snapshot);
    Ok(item)
}

#[tauri::command]
fn list_quick_reminders(state: State<'_, AppState>) -> Result<Vec<QuickReminder>, String> {
    let guard = state.reminders.lock().map_err(|e| e.to_string())?;
    Ok(guard.clone())
}

#[tauri::command]
fn cancel_quick_reminder(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<Vec<QuickReminder>, String> {
    let snapshot = {
        let mut guard = state.reminders.lock().map_err(|e| e.to_string())?;
        guard.retain(|r| r.id != id);
        guard.clone()
    };
    let _ = app.emit("reminders-updated", &snapshot);
    Ok(snapshot)
}

#[tauri::command]
async fn get_system_info(state: State<'_, AppState>) -> Result<SystemInfoSnapshot, String> {
    let prev = state
        .last_cpu_sample
        .lock()
        .ok()
        .and_then(|g| *g);
    let (snapshot, next_sample) = tauri::async_runtime::spawn_blocking(move || {
        system_info::collect_system_info(prev)
    })
    .await
    .map_err(|e| format!("System info task failed: {e}"))?;
    if let Ok(mut guard) = state.last_cpu_sample.lock() {
        *guard = next_sample;
    }
    Ok(snapshot)
}

fn sync_focus_timer_ui(app: &AppHandle, status: &FocusTimerStatus, tooltip: &str) {
    let _ = app.emit("focus-timer-updated", status);
    if let Some(tray) = app.tray_by_id("main-tray") {
        let _ = tray.set_tooltip(Some(tooltip));
    }
}

fn default_focus_cycle() -> FocusCyclePreset {
    focus_timer::find_builtin_focus_cycle(focus_timer::DEFAULT_CYCLE_ID)
        .expect("built-in deep-work cycle missing")
}

fn resolve_focus_cycle_or_default(db: &Database, cycle_id: &str) -> FocusCyclePreset {
    db.get_focus_cycle(cycle_id)
        .ok()
        .flatten()
        .unwrap_or_else(default_focus_cycle)
}

fn save_focus_cycle_in_state(
    db: &Database,
    timer: &Mutex<focus_timer::FocusTimerState>,
    id: Option<&str>,
    name: &str,
    focus_mins: u32,
    short_break_mins: u32,
    long_break_mins: u32,
    sessions_before_long_break: u32,
    now_ts: i64,
) -> Result<(FocusCyclePreset, Option<(FocusTimerStatus, String)>), String> {
    let saved = db.save_focus_cycle(
        id,
        name,
        focus_mins,
        short_break_mins,
        long_break_mins,
        sessions_before_long_break,
        now_ts,
    )?;
    let sync = {
        let mut guard = timer.lock().map_err(|e| e.to_string())?;
        if guard.active_cycle.id == saved.id {
            guard.refresh_active_cycle(saved.clone());
            Some((guard.snapshot(), guard.tray_tooltip()))
        } else {
            None
        }
    };
    Ok((saved, sync))
}

fn delete_focus_cycle_in_state(
    db: &Database,
    timer: &Mutex<focus_timer::FocusTimerState>,
    id: &str,
    now_ts: i64,
) -> Result<(FocusTimerStatus, String, bool), String> {
    let target_id = id.trim();
    db.delete_focus_cycle(target_id)?;
    let (status, tooltip, was_active) = {
        let mut guard = timer.lock().map_err(|e| e.to_string())?;
        if guard.active_cycle.id == target_id {
            let status = guard.select_cycle(default_focus_cycle());
            (status, guard.tray_tooltip(), true)
        } else {
            (guard.snapshot(), guard.tray_tooltip(), false)
        }
    };
    if was_active {
        db.save_active_focus_cycle_id(focus_timer::DEFAULT_CYCLE_ID, now_ts)?;
    }
    Ok((status, tooltip, was_active))
}

fn select_focus_cycle_in_state(
    db: &Database,
    timer: &Mutex<focus_timer::FocusTimerState>,
    cycle_id: &str,
    now_ts: i64,
) -> Result<(FocusTimerStatus, String), String> {
    let cycle = db
        .get_focus_cycle(cycle_id)?
        .ok_or_else(|| format!("Focus cycle not found: {cycle_id}"))?;
    db.save_active_focus_cycle_id(&cycle.id, now_ts)?;
    let mut guard = timer.lock().map_err(|e| e.to_string())?;
    let status = guard.select_cycle(cycle);
    Ok((status, guard.tray_tooltip()))
}

fn sync_focus_timer_with_settings(
    timer: &mut focus_timer::FocusTimerState,
    next_cycle: &FocusCyclePreset,
    auto_cycle: bool,
) -> Option<(FocusTimerStatus, String)> {
    timer.auto_cycle = auto_cycle;
    if timer.active_cycle.id != next_cycle.id {
        let status = timer.select_cycle(next_cycle.clone());
        Some((status, timer.tray_tooltip()))
    } else {
        None
    }
}

#[tauri::command]
fn list_focus_cycles(state: State<'_, AppState>) -> Result<Vec<FocusCyclePreset>, String> {
    state.db.list_focus_cycles()
}

#[tauri::command]
fn save_focus_cycle(
    app: AppHandle,
    state: State<'_, AppState>,
    id: Option<String>,
    name: String,
    focus_mins: u32,
    short_break_mins: u32,
    long_break_mins: u32,
    sessions_before_long_break: u32,
) -> Result<FocusCyclePreset, String> {
    let (saved, sync) = save_focus_cycle_in_state(
        &state.db,
        &state.focus_timer,
        id.as_deref(),
        &name,
        focus_mins,
        short_break_mins,
        long_break_mins,
        sessions_before_long_break,
        Utc::now().timestamp(),
    )?;
    if let Some((status, tooltip)) = sync {
        sync_focus_timer_ui(&app, &status, &tooltip);
    }
    Ok(saved)
}

#[tauri::command]
fn delete_focus_cycle(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<FocusTimerStatus, String> {
    let (status, tooltip, was_active) = delete_focus_cycle_in_state(
        &state.db,
        &state.focus_timer,
        &id,
        Utc::now().timestamp(),
    )?;
    if was_active {
        sync_focus_timer_ui(&app, &status, &tooltip);
    }
    Ok(status)
}

#[tauri::command]
fn select_focus_cycle(
    app: AppHandle,
    state: State<'_, AppState>,
    cycle_id: String,
) -> Result<FocusTimerStatus, String> {
    let (status, tooltip) = select_focus_cycle_in_state(
        &state.db,
        &state.focus_timer,
        &cycle_id,
        Utc::now().timestamp(),
    )?;
    sync_focus_timer_ui(&app, &status, &tooltip);
    Ok(status)
}

#[tauri::command]
fn skip_focus_phase(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<FocusTimerStatus, String> {
    let (status, tooltip) = {
        let mut guard = state.focus_timer.lock().map_err(|e| e.to_string())?;
        let s = guard.skip_phase();
        (s, guard.tray_tooltip())
    };
    sync_focus_timer_ui(&app, &status, &tooltip);
    Ok(status)
}

#[tauri::command]
fn get_focus_timer(state: State<'_, AppState>) -> Result<FocusTimerStatus, String> {
    let guard = state.focus_timer.lock().map_err(|e| e.to_string())?;
    Ok(guard.snapshot())
}

#[tauri::command]
fn get_focus_stats(state: State<'_, AppState>) -> Result<FocusStats, String> {
    state.db.get_focus_stats(Utc::now().timestamp(), 30)
}

#[tauri::command]
fn update_focus_goal(
    state: State<'_, AppState>,
    daily_sessions: u32,
    daily_minutes: u32,
) -> Result<FocusStats, String> {
    let now = Utc::now().timestamp();
    state
        .db
        .save_focus_goal(daily_sessions, daily_minutes, now)?;
    state.db.get_focus_stats(now, 30)
}

#[tauri::command]
fn delete_focus_session(state: State<'_, AppState>, id: String) -> Result<FocusStats, String> {
    state.db.delete_focus_session(&id)?;
    state.db.get_focus_stats(Utc::now().timestamp(), 30)
}

#[tauri::command]
fn start_focus_timer(
    app: AppHandle,
    state: State<'_, AppState>,
    phase: String,
    duration_secs: Option<u64>,
    label: Option<String>,
) -> Result<FocusTimerStatus, String> {
    let (status, tooltip) = {
        let mut guard = state.focus_timer.lock().map_err(|e| e.to_string())?;
        let s = guard.start(&phase, duration_secs, label);
        (s, guard.tray_tooltip())
    };
    if status.phase == "focus" && duration_secs.is_some_and(|s| s > 0) {
        let _ = state
            .db
            .save_last_focus_secs(status.total_secs, Utc::now().timestamp());
    }
    sync_focus_timer_ui(&app, &status, &tooltip);
    Ok(status)
}

#[tauri::command]
fn toggle_focus_timer(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<FocusTimerStatus, String> {
    let (status, tooltip) = {
        let mut guard = state.focus_timer.lock().map_err(|e| e.to_string())?;
        let s = guard.toggle_pause();
        (s, guard.tray_tooltip())
    };
    sync_focus_timer_ui(&app, &status, &tooltip);
    Ok(status)
}

#[tauri::command]
fn reset_focus_timer(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<FocusTimerStatus, String> {
    let (status, tooltip) = {
        let mut guard = state.focus_timer.lock().map_err(|e| e.to_string())?;
        let s = guard.reset();
        (s, guard.tray_tooltip())
    };
    sync_focus_timer_ui(&app, &status, &tooltip);
    Ok(status)
}

#[tauri::command]
fn get_color_history(state: State<'_, AppState>) -> Result<Vec<PickedColor>, String> {
    let guard = state.color_history.lock().map_err(|e| e.to_string())?;
    Ok(guard.clone())
}

#[tauri::command]
async fn pick_screen_color(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<PickedColor>, String> {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }

    let picked = tauri::async_runtime::spawn_blocking(move || {
        // Wait briefly so DWM finishes hiding the launcher before capturing screen.
        std::thread::sleep(Duration::from_millis(140));
        color_picker::pick_screen_color()
    })
    .await
    .map_err(|e| format!("Color picker task failed: {e}"))??;

    if let Some(color) = picked {
        let copy_fmt = state
            .db
            .load_settings()
            .map(|s| s.color_picker_format)
            .unwrap_or_else(|_| "hex".to_string());
        let copied_value = color.value_for_format(&copy_fmt);
        let now = Utc::now().timestamp();
        clipboard::set_clipboard_text(copied_value)?;
        if let Ok(entry) = state.db.upsert_clipboard_text(
            copied_value,
            Some("Color Picker"),
            None,
            now,
        ) {
            let _ = app.emit("clipboard-updated", entry);
        }
        let history_snapshot = {
            if let Ok(mut guard) = state.color_history.lock() {
                guard.retain(|c| c.hex != color.hex);
                guard.insert(0, color.clone());
                guard.truncate(20);
                Some(guard.clone())
            } else {
                None
            }
        };
        if let Some(snapshot) = history_snapshot {
            let _ = state.db.save_color_history(&snapshot, now);
        }
        show_launcher_window_view(&app, 700, "color");
        return Ok(Some(color));
    }

    Ok(None)
}

#[tauri::command]
fn get_hotkey_status(state: State<'_, AppState>) -> Result<HotkeyStatus, String> {
    let active = state
        .active_hotkey
        .lock()
        .map(|g| g.clone())
        .unwrap_or_else(|_| "Alt+Space".to_string());
    let warning = state
        .hotkey_warning
        .lock()
        .map(|g| g.clone())
        .unwrap_or(None);
    Ok(HotkeyStatus {
        active_hotkey: active,
        warning,
    })
}

fn register_shortcut_handler(
    app: &AppHandle,
    shortcut: &str,
    clipboard_mode: bool,
) -> Result<(), String> {
    app.global_shortcut()
        .on_shortcut(shortcut, move |app, _sc, event| {
            if event.state() == ShortcutState::Pressed {
                if clipboard_mode {
                    toggle_clipboard_window(app);
                } else {
                    toggle_launcher_window(app);
                }
            }
        })
        .map_err(|e| e.to_string())
}

fn should_rebind_hotkey(saved: &str, active: &str, next: &str) -> bool {
    let saved_t = saved.trim();
    let active_t = active.trim();
    let next_t = next.trim();
    !next_t.eq_ignore_ascii_case(saved_t) && !next_t.eq_ignore_ascii_case(active_t)
}

#[tauri::command]
fn update_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    mut settings: AppSettings,
) -> Result<AppSettings, String> {
    let prev_saved = state.db.load_settings().unwrap_or_default();
    let next_hotkey = settings.hotkey.trim().to_string();
    if next_hotkey.is_empty() {
        return Err("Global hotkey cannot be empty".to_string());
    }
    let next_cb_hotkey = settings.clipboard_hotkey.trim().to_string();
    if !next_cb_hotkey.is_empty() && next_cb_hotkey.eq_ignore_ascii_case(&next_hotkey) {
        return Err("Clipboard hotkey must differ from launcher hotkey".to_string());
    }
    settings.hotkey = next_hotkey.clone();
    settings.clipboard_hotkey = next_cb_hotkey.clone();
    settings.color_picker_format = match settings.color_picker_format.as_str() {
        "hex" | "hex_lower" | "rgb" | "hsl" => settings.color_picker_format.clone(),
        _ => "hex".to_string(),
    };
    settings.focus_layout = db::normalize_focus_layout(&settings.focus_layout).to_string();
    let next_focus_cycle =
        resolve_focus_cycle_or_default(&state.db, &settings.active_focus_cycle_id);
    settings.active_focus_cycle_id = next_focus_cycle.id.clone();

    let prev_hotkey = state
        .active_hotkey
        .lock()
        .map(|g| g.clone())
        .unwrap_or_else(|_| "Alt+Space".to_string());

    if should_rebind_hotkey(&prev_saved.hotkey, &prev_hotkey, &next_hotkey) {
        let gs = app.global_shortcut();
        let _ = gs.unregister(prev_hotkey.as_str());
        if let Err(err) = register_shortcut_handler(&app, next_hotkey.as_str(), false) {
            let _ = register_shortcut_handler(&app, prev_hotkey.as_str(), false);
            return Err(format!("Failed to bind hotkey '{next_hotkey}': {err}"));
        }
        if let Ok(mut guard) = state.active_hotkey.lock() {
            *guard = next_hotkey.clone();
        }
        if let Ok(mut w_guard) = state.hotkey_warning.lock() {
            *w_guard = None;
        }
    }

    let prev_cb_hotkey = state
        .active_clipboard_hotkey
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();

    if should_rebind_hotkey(&prev_saved.clipboard_hotkey, &prev_cb_hotkey, &next_cb_hotkey) {
        let gs = app.global_shortcut();
        if !prev_cb_hotkey.is_empty() {
            let _ = gs.unregister(prev_cb_hotkey.as_str());
        }
        if !next_cb_hotkey.is_empty() {
            if let Err(err) = register_shortcut_handler(&app, next_cb_hotkey.as_str(), true) {
                if !prev_cb_hotkey.is_empty() {
                    let _ = register_shortcut_handler(&app, prev_cb_hotkey.as_str(), true);
                }
                return Err(format!(
                    "Failed to bind clipboard hotkey '{next_cb_hotkey}': {err}"
                ));
            }
        }
        if let Ok(mut guard) = state.active_clipboard_hotkey.lock() {
            *guard = next_cb_hotkey.clone();
        }
    }

    win32_focus::set_windows_autostart(settings.launch_at_startup)?;
    state.db.save_settings(&settings)?;
    let timer_sync = if let Ok(mut guard) = state.focus_timer.lock() {
        sync_focus_timer_with_settings(&mut guard, &next_focus_cycle, settings.auto_cycle)
    } else {
        None
    };
    if let Some((status, tooltip)) = timer_sync {
        sync_focus_timer_ui(&app, &status, &tooltip);
    }
    file_search::invalidate_file_cache();
    let _ = state
        .db
        .prune_clipboard_retention(&settings.clipboard_retention, Utc::now().timestamp());
    Ok(settings)
}

#[tauri::command]
fn hide_launcher(app: AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
}

#[tauri::command]
fn set_launcher_compact(app: AppHandle, compact: bool) {
    apply_launcher_compact_size(&app, compact);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            let data_dir = app.path().app_local_data_dir()?;
            let db_path = data_dir.join("super_command.db");
            let db = Database::open_file(&db_path).map_err(std::io::Error::other)?;
            let settings = db.load_settings().unwrap_or_default();

            let mut active_hotkey = settings.hotkey.clone();
            let mut hotkey_warning: Option<String> = None;
            if let Err(err) =
                register_shortcut_handler(app.handle(), settings.hotkey.as_str(), false)
            {
                let fallbacks = ["Ctrl+Alt+Space", "Alt+Shift+Space", "Ctrl+Shift+Space"];
                let mut bound_fallback = None;
                for fb in fallbacks {
                    if fb != settings.hotkey
                        && register_shortcut_handler(app.handle(), fb, false).is_ok()
                    {
                        bound_fallback = Some(fb.to_string());
                        break;
                    }
                }
                if let Some(fb) = bound_fallback {
                    hotkey_warning = Some(format!(
                        "'{}' in use; using '{}' instead",
                        settings.hotkey, fb
                    ));
                    active_hotkey = fb;
                } else {
                    hotkey_warning = Some(format!(
                        "Hotkey '{}' unavailable ({err}); open via Tray or Settings",
                        settings.hotkey
                    ));
                }
                eprintln!(
                    "Global shortcut notice: {}",
                    hotkey_warning.as_deref().unwrap_or("")
                );
            }

            let mut active_clipboard_hotkey = settings.clipboard_hotkey.trim().to_string();
            if active_clipboard_hotkey.eq_ignore_ascii_case(&active_hotkey) {
                active_clipboard_hotkey.clear();
            } else if !active_clipboard_hotkey.is_empty() {
                if let Err(err) =
                    register_shortcut_handler(app.handle(), active_clipboard_hotkey.as_str(), true)
                {
                    eprintln!(
                        "Clipboard shortcut '{}' unavailable ({err})",
                        active_clipboard_hotkey
                    );
                    active_clipboard_hotkey.clear();
                }
            }

            let fx_rates = db.load_fx_rates().ok().flatten();
            let initial_today_sessions = db
                .get_focus_stats(Utc::now().timestamp(), 0)
                .map(|s| s.today_sessions)
                .unwrap_or(0);
            let initial_cycle = resolve_focus_cycle_or_default(&db, &settings.active_focus_cycle_id);
            let initial_color_history = db.load_color_history().unwrap_or_default();

            app.manage(AppState {
                db: db.clone(),
                last_external_hwnd: Mutex::new(None),
                active_hotkey: Mutex::new(active_hotkey.clone()),
                active_clipboard_hotkey: Mutex::new(active_clipboard_hotkey),
                hotkey_warning: Mutex::new(hotkey_warning),
                suppress_blur_until: Mutex::new(Instant::now() + Duration::from_millis(700)),
                fx_rates: Mutex::new(fx_rates),
                focus_timer: Mutex::new(focus_timer::FocusTimerState::restored(
                    initial_today_sessions,
                    initial_cycle,
                    settings.auto_cycle,
                )),
                color_history: Mutex::new(initial_color_history),
                is_compact_window: Mutex::new(false),
                reminders: Mutex::new(Vec::new()),
                last_cpu_sample: Mutex::new(None),
            });
            println!("Super Command ready (hotkey: {active_hotkey}).");

            // System tray
            let show_i = MenuItem::with_id(app, "show", "Toggle Launcher", true, None::<&str>)?;
            let reindex_i = MenuItem::with_id(app, "reindex", "Refresh App Index", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_i, &reindex_i, &quit_i])?;

            let mut tray_builder = TrayIconBuilder::with_id("main-tray")
                .menu(&menu)
                .tooltip("Super Command Launcher")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => toggle_launcher_window(app),
                    "reindex" => {
                        let app_handle = app.clone();
                        std::thread::spawn(move || {
                            let state = app_handle.state::<AppState>();
                            let apps = app_indexer::collect_installed_apps();
                            if let Ok(count) = state.db.replace_apps(&apps) {
                                let _ = app_handle.emit("apps-reindexed", count);
                            }
                        });
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        toggle_launcher_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            tray_builder.build(app)?;

            // Auto-hide overlay on window blur
            if let Some(main_win) = app.get_webview_window("main") {
                let win_clone = main_win.clone();
                let app_clone = app.handle().clone();
                main_win.on_window_event(move |event| match event {
                    WindowEvent::CloseRequested { api, .. } => {
                        api.prevent_close();
                        let _ = win_clone.hide();
                    }
                    WindowEvent::Focused(false) => {
                        let state = app_clone.state::<AppState>();
                        let suppressed = state
                            .suppress_blur_until
                            .lock()
                            .map(|t| Instant::now() < *t)
                            .unwrap_or(false);
                        if !suppressed {
                            let _ = win_clone.hide();
                        }
                    }
                    _ => {}
                });
            }

            // Start background app indexing & clipboard monitor
            let app_for_idx = app.handle().clone();
            let db_for_idx = db.clone();
            std::thread::spawn(move || {
                let apps = app_indexer::collect_installed_apps();
                if let Ok(count) = db_for_idx.replace_apps(&apps) {
                    let _ = app_for_idx.emit("apps-reindexed", count);
                }
            });

            clipboard::start_clipboard_monitor(app.handle().clone(), db);

            // Background Pomodoro Focus ticker
            let app_for_timer = app.handle().clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(Duration::from_secs(1));
                let tick_res = {
                    let state = app_for_timer.state::<AppState>();
                    let Ok(mut guard) = state.focus_timer.lock() else {
                        continue;
                    };
                    guard
                        .tick_detailed()
                        .map(|outcome| (outcome, guard.tray_tooltip()))
                };
                if let Some((outcome, tooltip)) = tick_res {
                    if let Some((label, duration_secs)) = outcome.completed_focus {
                        let state = app_for_timer.state::<AppState>();
                        let _ = state.db.record_focus_session(
                            &label,
                            duration_secs,
                            Utc::now().timestamp(),
                        );
                    }
                    sync_focus_timer_ui(&app_for_timer, &outcome.status, &tooltip);
                    if outcome.finished {
                        win32_focus::play_notification_beep();
                        show_launcher_window_view(&app_for_timer, 700, "focus");
                    }
                }

                let due_res = {
                    let state = app_for_timer.state::<AppState>();
                    let res = if let Ok(mut guard) = state.reminders.lock() {
                        if guard.is_empty() {
                            None
                        } else {
                            let fired = reminders::collect_due_reminders(&mut guard, Utc::now().timestamp());
                            if fired.is_empty() {
                                None
                            } else {
                                Some((fired, guard.clone()))
                            }
                        }
                    } else {
                        None
                    };
                    res
                };
                if let Some((fired, remaining)) = due_res {
                    let _ = app_for_timer.emit("reminders-updated", &remaining);
                    win32_focus::play_notification_beep();
                    for ev in fired {
                        let _ = app_for_timer.emit("reminder-fired", ev);
                    }
                    show_launcher_window_view(&app_for_timer, 700, "root");
                }
            });

            // Start silently in tray when launched with --minimized (e.g. Windows startup)
            let start_minimized = std::env::args().any(|a| a == "--minimized");
            if !start_minimized {
                if settings.root_display_mode == "search_bar_only" {
                    apply_launcher_compact_size(app.handle(), true);
                }
                show_launcher_window(app.handle(), 700);
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            search_root,
            launch_app_item,
            toggle_pin_app,
            set_item_alias,
            refresh_app_index,
            copy_text_and_hide,
            paste_text_and_hide,
            list_clipboard_items,
            paste_clipboard_item,
            toggle_pin_clipboard,
            delete_clipboard_item,
            clear_clipboard_history,
            get_settings,
            get_app_icon,
            get_hotkey_status,
            update_settings,
            hide_launcher,
            set_launcher_compact,
            search_user_files,
            get_file_preview,
            open_file_item,
            list_running_apps,
            kill_running_app,
            list_open_windows,
            focus_open_window,
            open_external_url,
            get_fx_updated_at,
            save_fx_rates,
            list_notes,
            save_note,
            toggle_pin_note,
            delete_note,
            list_snippets,
            save_snippet,
            delete_snippet,
            paste_snippet,
            copy_snippet,
            list_tasks,
            save_task,
            delete_task,
            list_quicklinks,
            save_quicklink,
            delete_quicklink,
            get_focus_timer,
            get_focus_stats,
            update_focus_goal,
            delete_focus_session,
            start_focus_timer,
            toggle_focus_timer,
            reset_focus_timer,
            skip_focus_phase,
            list_focus_cycles,
            save_focus_cycle,
            delete_focus_cycle,
            select_focus_cycle,
            get_color_history,
            pick_screen_color,
            add_quick_reminder,
            list_quick_reminders,
            cancel_quick_reminder,
            get_system_info,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn skips_rebind_when_saved_hotkey_unchanged_despite_fallback() {
        assert!(!should_rebind_hotkey(
            "Alt+Space",
            "Ctrl+Alt+Space",
            "Alt+Space"
        ));
        assert!(!should_rebind_hotkey(
            "alt+space",
            "Ctrl+Alt+Space",
            " Alt+Space "
        ));
        assert!(should_rebind_hotkey(
            "Alt+Space",
            "Ctrl+Alt+Space",
            "Ctrl+Space"
        ));
        assert!(!should_rebind_hotkey("Ctrl+Shift+V", "", "Ctrl+Shift+V"));
        assert!(should_rebind_hotkey("Ctrl+Shift+V", "Ctrl+Shift+V", ""));
    }

    #[test]
    fn delete_active_cycle_resets_to_deep_work() {
        let db = Database::open_in_memory().unwrap();
        let custom = db
            .save_focus_cycle(None, "Custom Flow", 30, 5, 15, 3, 100)
            .unwrap();
        let other = db
            .save_focus_cycle(None, "Other Flow", 20, 4, 10, 2, 110)
            .unwrap();
        let timer = Mutex::new(focus_timer::FocusTimerState::default());

        let (selected, _) =
            select_focus_cycle_in_state(&db, &timer, &custom.id, 120).unwrap();
        assert_eq!(selected.cycle_id, custom.id);
        assert_eq!(selected.total_secs, 30 * 60);
        assert_eq!(db.load_settings().unwrap().active_focus_cycle_id, custom.id);

        // Start running and advance to session 2, then pause before deleting
        {
            let mut guard = timer.lock().unwrap();
            guard.toggle_pause();
            guard.skip_phase();
            guard.skip_phase();
            let snap = guard.toggle_pause();
            assert_eq!(snap.phase, "focus");
            assert!(!snap.is_running);
            assert_eq!(snap.cycle_session, 2);
        }

        // Deleting an inactive cycle must NOT reset the active timer
        let (unchanged, _, was_active) =
            delete_focus_cycle_in_state(&db, &timer, &other.id, 130).unwrap();
        assert!(!was_active);
        assert_eq!(unchanged.cycle_id, custom.id);
        assert_eq!(unchanged.phase, "focus");
        assert_eq!(unchanged.cycle_session, 2);

        // Resume active timer to test deletion while running as well
        {
            let mut guard = timer.lock().unwrap();
            assert!(guard.toggle_pause().is_running);
        }

        let (reset_status, tooltip, was_active) =
            delete_focus_cycle_in_state(&db, &timer, &custom.id, 140).unwrap();
        assert!(was_active);
        assert_eq!(reset_status.phase, "idle");
        assert!(!reset_status.is_running);
        assert_eq!(reset_status.cycle_id, focus_timer::DEFAULT_CYCLE_ID);
        assert_eq!(reset_status.cycle_name, "Deep Work");
        assert_eq!(reset_status.remaining_secs, 50 * 60);
        assert_eq!(reset_status.total_secs, 50 * 60);
        assert_eq!(reset_status.cycle_session, 1);
        assert_eq!(reset_status.cycle_total_sessions, 4);
        assert_eq!(tooltip, "Super Command Launcher");
        assert_eq!(
            db.load_settings().unwrap().active_focus_cycle_id,
            focus_timer::DEFAULT_CYCLE_ID
        );
        assert!(db.get_focus_cycle(&custom.id).unwrap().is_none());
    }

    #[test]
    fn edit_active_cycle_refreshes_timer_non_destructively() {
        let db = Database::open_in_memory().unwrap();
        let custom = db
            .save_focus_cycle(None, "Study", 40, 8, 20, 4, 100)
            .unwrap();
        let other = db
            .save_focus_cycle(None, "Side Preset", 10, 2, 5, 2, 110)
            .unwrap();
        let timer = Mutex::new(focus_timer::FocusTimerState::default());

        select_focus_cycle_in_state(&db, &timer, &custom.id, 120).unwrap();

        // Editing an inactive preset leaves active timer untouched
        let (_, other_sync) =
            save_focus_cycle_in_state(&db, &timer, Some(&other.id), "Side Edited", 12, 3, 6, 2, 130)
                .unwrap();
        assert!(other_sync.is_none());

        // Editing active preset while idle updates remaining_secs and total_secs
        let (_, idle_sync) =
            save_focus_cycle_in_state(&db, &timer, Some(&custom.id), "Study v2", 25, 5, 15, 4, 140)
                .unwrap();
        let (idle_status, _) = idle_sync.unwrap();
        assert_eq!(idle_status.phase, "idle");
        assert_eq!(idle_status.cycle_name, "Study v2");
        assert_eq!(idle_status.remaining_secs, 25 * 60);
        assert_eq!(idle_status.total_secs, 25 * 60);

        // Advance active timer to session 4/4 with mid-session countdown
        {
            let mut guard = timer.lock().unwrap();
            guard.toggle_pause();
            for _ in 0..6 {
                guard.skip_phase();
            }
            guard.remaining_secs = 777;
            assert_eq!(guard.snapshot().cycle_session, 4);
        }

        // Shrinking sessions_before_long_break preserves countdown and clamps cycle_session <= new_N
        let (_, active_sync) =
            save_focus_cycle_in_state(&db, &timer, Some(&custom.id), "Study Compact", 60, 6, 18, 2, 150)
                .unwrap();
        let (active_status, _) = active_sync.unwrap();
        assert_eq!(active_status.phase, "focus");
        assert!(active_status.is_running);
        assert_eq!(active_status.remaining_secs, 777);
        assert_eq!(active_status.cycle_name, "Study Compact");
        assert_eq!(active_status.cycle_session, 2);
        assert_eq!(active_status.cycle_total_sessions, 2);
        assert_eq!(active_status.next_phase, "long_break");
        assert_eq!(active_status.next_phase_secs, 18 * 60);
    }

    #[test]
    fn resolves_startup_cycle_and_syncs_update_settings() {
        let db = Database::open_in_memory().unwrap();
        let custom = db
            .save_focus_cycle(None, "Startup Custom", 35, 7, 21, 3, 100)
            .unwrap();
        assert_eq!(resolve_focus_cycle_or_default(&db, &custom.id).id, custom.id);
        assert_eq!(
            resolve_focus_cycle_or_default(&db, "deleted-or-unknown").id,
            focus_timer::DEFAULT_CYCLE_ID
        );

        let mut timer = focus_timer::FocusTimerState::restored(
            0,
            resolve_focus_cycle_or_default(&db, &custom.id),
            true,
        );
        // Same cycle ID, only auto_cycle changes -> no timer reset
        assert!(sync_focus_timer_with_settings(&mut timer, &custom, false).is_none());
        assert!(!timer.auto_cycle);

        // Switching cycle ID in settings resets timer to the newly selected cycle
        let pomodoro = db.get_focus_cycle("pomodoro").unwrap().unwrap();
        let (status, _) = sync_focus_timer_with_settings(&mut timer, &pomodoro, true).unwrap();
        assert!(timer.auto_cycle);
        assert_eq!(status.cycle_id, "pomodoro");
        assert_eq!(status.phase, "idle");
        assert_eq!(status.total_secs, 25 * 60);

        // Unknown cycle ID rejected by select_focus_cycle_in_state
        assert!(select_focus_cycle_in_state(&db, &Mutex::new(timer), "nope", 200).is_err());
    }
}
