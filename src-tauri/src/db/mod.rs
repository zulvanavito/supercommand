use std::collections::HashMap;
use std::path::Path;
use std::sync::{Arc, Mutex};

use chrono::{DateTime, Duration as ChronoDuration, Local, NaiveDate, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use sha2::{Digest, Sha256};

use crate::models::{
    AppEntry, AppSettings, ClipboardEntry, FocusCyclePreset, FocusDailyPoint, FocusGoal,
    FocusSessionEntry, FocusStats, NoteEntry, PickedColor, QuicklinkItem, SnippetEntry,
    TaskItem,
};
use crate::services::focus_timer::{
    builtin_focus_cycles, find_builtin_focus_cycle, validate_cycle_input, DEFAULT_CYCLE_ID,
    DEFAULT_FOCUS_SECS, MAX_FOCUS_SECS,
};
use crate::services::frecency;

#[derive(Clone)]
pub struct Database {
    conn: Arc<Mutex<Connection>>,
}

#[derive(Debug, Clone)]
pub struct FrecencyRecord {
    pub item_id: String,
    pub item_kind: String,
    pub hit_count: i64,
    pub score: f64,
    pub last_used_at: i64,
}

impl Database {
    pub fn open_file(path: &Path) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create db dir: {e}"))?;
        }
        let conn = Connection::open(path).map_err(|e| format!("Failed to open db: {e}"))?;
        let db = Self {
            conn: Arc::new(Mutex::new(conn)),
        };
        db.migrate()?;
        Ok(db)
    }

    pub fn open_in_memory() -> Result<Self, String> {
        let conn = Connection::open_in_memory().map_err(|e| format!("Failed to open mem db: {e}"))?;
        let db = Self {
            conn: Arc::new(Mutex::new(conn)),
        };
        db.migrate()?;
        Ok(db)
    }

    fn migrate(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA foreign_keys = ON;

            CREATE TABLE IF NOT EXISTS apps (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                exec_path TEXT NOT NULL,
                launch_target TEXT NOT NULL,
                launch_args TEXT,
                working_dir TEXT,
                source_kind TEXT NOT NULL,
                keywords TEXT NOT NULL DEFAULT '',
                is_pinned INTEGER NOT NULL DEFAULT 0,
                updated_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_apps_name ON apps(name COLLATE NOCASE);

            CREATE TABLE IF NOT EXISTS frecency (
                item_id TEXT PRIMARY KEY,
                item_kind TEXT NOT NULL,
                hit_count INTEGER NOT NULL DEFAULT 0,
                score REAL NOT NULL DEFAULT 0.0,
                last_used_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_frecency_score ON frecency(score DESC, last_used_at DESC);

            CREATE TABLE IF NOT EXISTS clipboard_items (
                id TEXT PRIMARY KEY,
                content_hash TEXT NOT NULL UNIQUE,
                content_type TEXT NOT NULL,
                text_content TEXT NOT NULL,
                preview_text TEXT NOT NULL,
                char_count INTEGER NOT NULL,
                source_app_name TEXT,
                source_app_path TEXT,
                is_pinned INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                last_copied_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_clipboard_recent
                ON clipboard_items(is_pinned DESC, last_copied_at DESC);

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS app_icons (
                app_id TEXT PRIMARY KEY,
                data_url TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS notes (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                content TEXT NOT NULL,
                is_pinned INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_notes_recent
                ON notes(is_pinned DESC, updated_at DESC);

            CREATE TABLE IF NOT EXISTS focus_sessions (
                id TEXT PRIMARY KEY,
                label TEXT NOT NULL DEFAULT '',
                duration_secs INTEGER NOT NULL,
                completed_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_focus_sessions_completed
                ON focus_sessions(completed_at DESC);

            CREATE TABLE IF NOT EXISTS focus_cycles (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                focus_mins INTEGER NOT NULL,
                short_break_mins INTEGER NOT NULL,
                long_break_mins INTEGER NOT NULL,
                sessions_before_long_break INTEGER NOT NULL,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_focus_cycles_updated
                ON focus_cycles(updated_at DESC);

            CREATE TABLE IF NOT EXISTS snippets (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                keyword TEXT NOT NULL DEFAULT '',
                content TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_snippets_recent
                ON snippets(updated_at DESC);

            CREATE TABLE IF NOT EXISTS tasks (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'todo',
                priority TEXT NOT NULL DEFAULT 'none',
                due_date TEXT,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_tasks_status_updated
                ON tasks(status, updated_at DESC);

            CREATE TABLE IF NOT EXISTS quicklinks (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                url TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_quicklinks_name
                ON quicklinks(name COLLATE NOCASE);
            ",
        )
        .map_err(|e| format!("Migration failed: {e}"))?;
        Ok(())
    }

    pub fn replace_apps(&self, entries: &[AppEntry]) -> Result<usize, String> {
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;

        // Preserve pinned flags across re-indexing
        let mut pinned_ids = std::collections::HashSet::new();
        {
            let mut stmt = tx
                .prepare("SELECT id FROM apps WHERE is_pinned = 1")
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |r| r.get::<_, String>(0))
                .map_err(|e| e.to_string())?;
            for row in rows.flatten() {
                pinned_ids.insert(row);
            }
        }

        tx.execute("DELETE FROM apps", [])
            .map_err(|e| e.to_string())?;

        {
            let mut stmt = tx
                .prepare(
                    "INSERT INTO apps (id, name, exec_path, launch_target, launch_args, working_dir, source_kind, keywords, is_pinned, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                )
                .map_err(|e| e.to_string())?;

            for entry in entries {
                let pinned = if entry.is_pinned || pinned_ids.contains(&entry.id) {
                    1
                } else {
                    0
                };
                stmt.execute(params![
                    entry.id,
                    entry.name,
                    entry.exec_path,
                    entry.launch_target,
                    entry.launch_args,
                    entry.working_dir,
                    entry.source_kind,
                    entry.keywords,
                    pinned,
                    entry.updated_at,
                ])
                .map_err(|e| e.to_string())?;
            }
        }

        tx.commit().map_err(|e| e.to_string())?;
        Ok(entries.len())
    }

    pub fn list_apps(&self) -> Result<Vec<AppEntry>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, name, exec_path, launch_target, launch_args, working_dir, source_kind, keywords, is_pinned, updated_at
                 FROM apps ORDER BY name COLLATE NOCASE",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(AppEntry {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    exec_path: row.get(2)?,
                    launch_target: row.get(3)?,
                    launch_args: row.get(4)?,
                    working_dir: row.get(5)?,
                    source_kind: row.get(6)?,
                    keywords: row.get(7)?,
                    is_pinned: row.get::<_, i64>(8)? != 0,
                    updated_at: row.get(9)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut list = Vec::new();
        for item in rows {
            list.push(item.map_err(|e| e.to_string())?);
        }
        Ok(list)
    }

    pub fn get_app_by_id(&self, id: &str) -> Result<Option<AppEntry>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, name, exec_path, launch_target, launch_args, working_dir, source_kind, keywords, is_pinned, updated_at
             FROM apps WHERE id = ?1",
            params![id],
            |row| {
                Ok(AppEntry {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    exec_path: row.get(2)?,
                    launch_target: row.get(3)?,
                    launch_args: row.get(4)?,
                    working_dir: row.get(5)?,
                    source_kind: row.get(6)?,
                    keywords: row.get(7)?,
                    is_pinned: row.get::<_, i64>(8)? != 0,
                    updated_at: row.get(9)?,
                })
            },
        )
        .optional()
        .map_err(|e| e.to_string())
    }

    fn load_pinned_from_conn(conn: &Connection) -> Result<std::collections::HashSet<String>, String> {
        let json_str: Option<String> = conn
            .query_row(
                "SELECT value_json FROM settings WHERE key = 'launcher.pinned_items'",
                [],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        let Some(raw) = json_str else {
            return Ok(std::collections::HashSet::new());
        };
        let list = serde_json::from_str::<Vec<String>>(&raw).unwrap_or_default();
        Ok(list.into_iter().collect())
    }

    fn save_pinned_to_conn(
        conn: &Connection,
        set: &std::collections::HashSet<String>,
        now_ts: i64,
    ) -> Result<(), String> {
        let mut sorted: Vec<String> = set.iter().cloned().collect();
        sorted.sort();
        let val = serde_json::to_string(&sorted).map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO settings (key, value_json, updated_at)
             VALUES ('launcher.pinned_items', ?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
            params![val, now_ts],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn load_pinned_items(&self) -> Result<std::collections::HashSet<String>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        Self::load_pinned_from_conn(&conn)
    }

    pub fn set_app_pinned(&self, id: &str, pinned: bool) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        if id.starts_with("builtin:") || id.starts_with("quicklink:") {
            let mut set = Self::load_pinned_from_conn(&conn)?;
            if pinned {
                set.insert(id.to_string());
            } else {
                set.remove(id);
            }
            return Self::save_pinned_to_conn(&conn, &set, Utc::now().timestamp());
        }
        conn.execute(
            "UPDATE apps SET is_pinned = ?1 WHERE id = ?2",
            params![if pinned { 1 } else { 0 }, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn record_hit(&self, item_id: &str, item_kind: &str, now_ts: i64) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let existing: Option<(i64, f64, i64)> = conn
            .query_row(
                "SELECT hit_count, score, last_used_at FROM frecency WHERE item_id = ?1",
                params![item_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        let (hit_count, score) = match existing {
            Some((hits, old_score, last_ts)) => {
                let decayed = frecency::decayed_score(old_score, last_ts, now_ts);
                (hits + 1, decayed + 10.0)
            }
            None => (1, 10.0),
        };

        conn.execute(
            "INSERT INTO frecency (item_id, item_kind, hit_count, score, last_used_at)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(item_id) DO UPDATE SET
               item_kind = excluded.item_kind,
               hit_count = excluded.hit_count,
               score = excluded.score,
               last_used_at = excluded.last_used_at",
            params![item_id, item_kind, hit_count, score, now_ts],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn list_frecency_map(&self) -> Result<std::collections::HashMap<String, FrecencyRecord>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare("SELECT item_id, item_kind, hit_count, score, last_used_at FROM frecency")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok(FrecencyRecord {
                    item_id: r.get(0)?,
                    item_kind: r.get(1)?,
                    hit_count: r.get(2)?,
                    score: r.get(3)?,
                    last_used_at: r.get(4)?,
                })
            })
            .map_err(|e| e.to_string())?;
        let mut map = std::collections::HashMap::new();
        for rec in rows {
            let rec = rec.map_err(|e| e.to_string())?;
            map.insert(rec.item_id.clone(), rec);
        }
        Ok(map)
    }

    pub fn upsert_clipboard_text(
        &self,
        text: &str,
        source_app_name: Option<&str>,
        source_app_path: Option<&str>,
        now_ts: i64,
    ) -> Result<ClipboardEntry, String> {
        let content_type = classify_clipboard_text(text);
        let preview_text = build_preview(text);
        let char_count = text.chars().count() as i64;
        self.upsert_clipboard_row(
            content_type,
            text,
            &preview_text,
            char_count,
            source_app_name,
            source_app_path,
            now_ts,
        )
    }

    pub fn upsert_clipboard_image(
        &self,
        data_url: &str,
        width: u32,
        height: u32,
        byte_len: usize,
        source_app_name: Option<&str>,
        source_app_path: Option<&str>,
        now_ts: i64,
    ) -> Result<ClipboardEntry, String> {
        let preview_text = format!("Screenshot ({width}×{height})");
        let entry = self.upsert_clipboard_row(
            "image",
            data_url,
            &preview_text,
            byte_len as i64,
            source_app_name,
            source_app_path,
            now_ts,
        )?;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "DELETE FROM clipboard_items
             WHERE content_type = 'image' AND is_pinned = 0
               AND id NOT IN (
                 SELECT id FROM clipboard_items
                 WHERE content_type = 'image' AND is_pinned = 0
                 ORDER BY last_copied_at DESC
                 LIMIT 25
               )",
            [],
        )
        .map_err(|e| e.to_string())?;
        Ok(entry)
    }

    pub fn upsert_clipboard_files(
        &self,
        paths: &[String],
        source_app_name: Option<&str>,
        source_app_path: Option<&str>,
        now_ts: i64,
    ) -> Result<ClipboardEntry, String> {
        let clean: Vec<String> = paths
            .iter()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();
        if clean.is_empty() {
            return Err("No file paths".to_string());
        }
        let joined = clean.join("\n");
        let first_name = Path::new(&clean[0])
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or(&clean[0]);
        let preview_text = if clean.len() == 1 {
            first_name.to_string()
        } else {
            format!("{first_name} (+{} files)", clean.len() - 1)
        };
        self.upsert_clipboard_row(
            "file",
            &joined,
            &preview_text,
            clean.len() as i64,
            source_app_name,
            source_app_path,
            now_ts,
        )
    }

    pub fn touch_clipboard_item(&self, id: &str, now_ts: i64) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE clipboard_items SET last_copied_at = ?1 WHERE id = ?2",
            params![now_ts, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    fn upsert_clipboard_row(
        &self,
        content_type: &str,
        content: &str,
        preview_text: &str,
        char_count: i64,
        source_app_name: Option<&str>,
        source_app_path: Option<&str>,
        now_ts: i64,
    ) -> Result<ClipboardEntry, String> {
        let mut hasher = Sha256::new();
        hasher.update(content.as_bytes());
        let content_hash = format!("{:x}", hasher.finalize());

        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let existing_id: Option<String> = conn
            .query_row(
                "SELECT id FROM clipboard_items WHERE content_hash = ?1",
                params![content_hash],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        let id = match existing_id {
            Some(id) => {
                conn.execute(
                    "UPDATE clipboard_items
                     SET last_copied_at = ?1,
                         source_app_name = COALESCE(?2, source_app_name),
                         source_app_path = COALESCE(?3, source_app_path)
                     WHERE id = ?4",
                    params![now_ts, source_app_name, source_app_path, id],
                )
                .map_err(|e| e.to_string())?;
                id
            }
            None => {
                let id = uuid::Uuid::new_v4().to_string();
                conn.execute(
                    "INSERT INTO clipboard_items
                     (id, content_hash, content_type, text_content, preview_text, char_count, source_app_name, source_app_path, is_pinned, created_at, last_copied_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0, ?9, ?9)",
                    params![
                        id,
                        content_hash,
                        content_type,
                        content,
                        preview_text,
                        char_count,
                        source_app_name,
                        source_app_path,
                        now_ts,
                    ],
                )
                .map_err(|e| e.to_string())?;
                id
            }
        };

        conn.query_row(
            "SELECT id, content_hash, content_type, text_content, preview_text, char_count, source_app_name, source_app_path, is_pinned, created_at, last_copied_at
             FROM clipboard_items WHERE id = ?1",
            params![id],
            row_to_clipboard,
        )
        .map_err(|e| e.to_string())
    }

    pub fn list_clipboard_items(&self, query: &str, limit: usize) -> Result<Vec<ClipboardEntry>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let q = query.trim();
        let mut items = Vec::new();
        if q.is_empty() {
            let mut stmt = conn
                .prepare(
                    "SELECT id, content_hash, content_type, text_content, preview_text, char_count, source_app_name, source_app_path, is_pinned, created_at, last_copied_at
                     FROM clipboard_items
                     ORDER BY is_pinned DESC, last_copied_at DESC
                     LIMIT ?1",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![limit as i64], row_to_clipboard)
                .map_err(|e| e.to_string())?;
            for r in rows {
                items.push(r.map_err(|e| e.to_string())?);
            }
        } else {
            let pattern = format!("%{}%", q.to_lowercase());
            let mut stmt = conn
                .prepare(
                    "SELECT id, content_hash, content_type, text_content, preview_text, char_count, source_app_name, source_app_path, is_pinned, created_at, last_copied_at
                     FROM clipboard_items
                     WHERE LOWER(preview_text) LIKE ?1
                        OR (content_type != 'image' AND LOWER(text_content) LIKE ?1)
                        OR LOWER(COALESCE(source_app_name, '')) LIKE ?1
                     ORDER BY is_pinned DESC, last_copied_at DESC
                     LIMIT ?2",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![pattern, limit as i64], row_to_clipboard)
                .map_err(|e| e.to_string())?;
            for r in rows {
                items.push(r.map_err(|e| e.to_string())?);
            }
        }
        Ok(items)
    }

    pub fn get_clipboard_item(&self, id: &str) -> Result<Option<ClipboardEntry>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, content_hash, content_type, text_content, preview_text, char_count, source_app_name, source_app_path, is_pinned, created_at, last_copied_at
             FROM clipboard_items WHERE id = ?1",
            params![id],
            row_to_clipboard,
        )
        .optional()
        .map_err(|e| e.to_string())
    }

    pub fn set_clipboard_pinned(&self, id: &str, pinned: bool) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE clipboard_items SET is_pinned = ?1 WHERE id = ?2",
            params![if pinned { 1 } else { 0 }, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_clipboard_item(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM clipboard_items WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn clear_clipboard_history(&self, keep_pinned: bool) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        if keep_pinned {
            conn.execute("DELETE FROM clipboard_items WHERE is_pinned = 0", [])
        } else {
            conn.execute("DELETE FROM clipboard_items", [])
        }
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn prune_clipboard_retention(&self, retention: &str, now_ts: i64) -> Result<usize, String> {
        let Some(max_age_secs) = retention_seconds(retention) else {
            return Ok(0);
        };
        let cutoff = now_ts - max_age_secs;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let deleted = conn
            .execute(
                "DELETE FROM clipboard_items WHERE is_pinned = 0 AND last_copied_at < ?1",
                params![cutoff],
            )
            .map_err(|e| e.to_string())?;
        Ok(deleted)
    }

    pub fn load_settings(&self) -> Result<AppSettings, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut settings = AppSettings::default();
        let mut explicit_auto_cycle: Option<bool> = None;
        let mut legacy_auto_start_break: Option<bool> = None;
        let mut stmt = conn
            .prepare("SELECT key, value_json FROM settings")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| e.to_string())?;

        for row in rows {
            let (k, v) = row.map_err(|e| e.to_string())?;
            match k.as_str() {
                "launcher.hotkey" => {
                    if let Ok(val) = serde_json::from_str::<String>(&v) {
                        settings.hotkey = val;
                    }
                }
                "launcher.clipboard_hotkey" => {
                    if let Ok(val) = serde_json::from_str::<String>(&v) {
                        settings.clipboard_hotkey = val;
                    }
                }
                "launcher.autostart" => {
                    if let Ok(val) = serde_json::from_str::<bool>(&v) {
                        settings.launch_at_startup = val;
                    }
                }
                "clipboard.retention" => {
                    if let Ok(val) = serde_json::from_str::<String>(&v) {
                        settings.clipboard_retention = val;
                    }
                }
                "clipboard.excluded_apps" => {
                    if let Ok(val) = serde_json::from_str::<Vec<String>>(&v) {
                        settings.excluded_apps = val;
                    }
                }
                "calculator.rem_to_px" => {
                    if let Ok(val) = serde_json::from_str::<f64>(&v) {
                        if val > 0.0 {
                            settings.rem_to_px = val;
                        }
                    }
                }
                "calculator.color_detection" => {
                    if let Ok(val) = serde_json::from_str::<bool>(&v) {
                        settings.color_detection = val;
                    }
                }
                "calculator.number_format" => {
                    if let Ok(val) = serde_json::from_str::<String>(&v) {
                        settings.calc_number_format = match val.as_str() {
                            "us" => "us".to_string(),
                            _ => "id".to_string(),
                        };
                    }
                }
                "appearance.accent_color" => {
                    if let Ok(val) = serde_json::from_str::<String>(&v) {
                        settings.accent_color = val;
                    }
                }
                "appearance.background_color" => {
                    if let Ok(val) = serde_json::from_str::<String>(&v) {
                        settings.background_color = val;
                    }
                }
                "appearance.font_family" => {
                    if let Ok(val) = serde_json::from_str::<String>(&v) {
                        let trimmed = val.trim();
                        if !trimmed.is_empty() {
                            settings.font_family = trimmed.to_string();
                        }
                    }
                }
                "appearance.font_size" => {
                    if let Ok(val) = serde_json::from_str::<u8>(&v) {
                        settings.font_size = val.clamp(12, 16);
                    }
                }
                "appearance.mono_font_family" => {
                    if let Ok(val) = serde_json::from_str::<String>(&v) {
                        let trimmed = val.trim();
                        if !trimmed.is_empty() {
                            settings.mono_font_family = trimmed.to_string();
                        }
                    }
                }
                "appearance.ui_density" => {
                    if let Ok(val) = serde_json::from_str::<String>(&v) {
                        settings.ui_density = match val.as_str() {
                            "compact" | "comfortable" => val,
                            _ => "comfortable".to_string(),
                        };
                    }
                }
                "launcher.root_display_mode" => {
                    if let Ok(val) = serde_json::from_str::<String>(&v) {
                        settings.root_display_mode = val;
                    }
                }
                "files.custom_folders" => {
                    if let Ok(val) = serde_json::from_str::<Vec<String>>(&v) {
                        settings.custom_search_folders = val;
                    }
                }
                "appearance.color_picker_format" => {
                    if let Ok(val) = serde_json::from_str::<String>(&v) {
                        settings.color_picker_format = match val.as_str() {
                            "hex" | "hex_lower" | "rgb" | "hsl" => val,
                            _ => "hex".to_string(),
                        };
                    }
                }
                "focus.layout" => {
                    if let Ok(val) = serde_json::from_str::<String>(&v) {
                        settings.focus_layout = normalize_focus_layout(&val).to_string();
                    }
                }
                "focus.active_cycle_id" => {
                    if let Ok(val) = serde_json::from_str::<String>(&v) {
                        let trimmed = val.trim();
                        if !trimmed.is_empty() {
                            settings.active_focus_cycle_id = trimmed.to_string();
                        }
                    }
                }
                "focus.auto_cycle" => {
                    if let Ok(val) = serde_json::from_str::<bool>(&v) {
                        explicit_auto_cycle = Some(val);
                    }
                }
                "focus.auto_start_break" => {
                    if let Ok(val) = serde_json::from_str::<bool>(&v) {
                        settings.auto_start_break = val;
                        legacy_auto_start_break = Some(val);
                    }
                }
                _ => {}
            }
        }
        settings.auto_cycle = explicit_auto_cycle
            .or(legacy_auto_start_break)
            .unwrap_or(settings.auto_cycle);
        Ok(settings)
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<(), String> {
        let now = Utc::now().timestamp();
        let color_fmt = match settings.color_picker_format.as_str() {
            "hex" | "hex_lower" | "rgb" | "hsl" => settings.color_picker_format.as_str(),
            _ => "hex",
        };
        let font_family = {
            let trimmed = settings.font_family.trim();
            if trimmed.is_empty() {
                "system"
            } else {
                trimmed
            }
        };
        let font_size = settings.font_size.clamp(12, 16);
        let mono_font_family = {
            let trimmed = settings.mono_font_family.trim();
            if trimmed.is_empty() {
                "cascadia"
            } else {
                trimmed
            }
        };
        let ui_density = match settings.ui_density.as_str() {
            "compact" => "compact",
            _ => "comfortable",
        };
        let calc_number_format = match settings.calc_number_format.as_str() {
            "us" => "us",
            _ => "id",
        };
        let focus_layout = normalize_focus_layout(&settings.focus_layout);
        let active_focus_cycle_id = {
            let trimmed = settings.active_focus_cycle_id.trim();
            if trimmed.is_empty() {
                DEFAULT_CYCLE_ID
            } else {
                trimmed
            }
        };
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let pairs = [
            ("launcher.hotkey", serde_json::to_string(&settings.hotkey)),
            (
                "launcher.clipboard_hotkey",
                serde_json::to_string(&settings.clipboard_hotkey),
            ),
            (
                "launcher.autostart",
                serde_json::to_string(&settings.launch_at_startup),
            ),
            (
                "clipboard.retention",
                serde_json::to_string(&settings.clipboard_retention),
            ),
            (
                "clipboard.excluded_apps",
                serde_json::to_string(&settings.excluded_apps),
            ),
            (
                "calculator.rem_to_px",
                serde_json::to_string(&settings.rem_to_px),
            ),
            (
                "calculator.color_detection",
                serde_json::to_string(&settings.color_detection),
            ),
            (
                "calculator.number_format",
                serde_json::to_string(&calc_number_format),
            ),
            (
                "appearance.accent_color",
                serde_json::to_string(&settings.accent_color),
            ),
            (
                "appearance.background_color",
                serde_json::to_string(&settings.background_color),
            ),
            (
                "appearance.font_family",
                serde_json::to_string(&font_family),
            ),
            (
                "appearance.font_size",
                serde_json::to_string(&font_size),
            ),
            (
                "appearance.mono_font_family",
                serde_json::to_string(&mono_font_family),
            ),
            (
                "appearance.ui_density",
                serde_json::to_string(&ui_density),
            ),
            (
                "appearance.color_picker_format",
                serde_json::to_string(&color_fmt),
            ),
            (
                "launcher.root_display_mode",
                serde_json::to_string(&settings.root_display_mode),
            ),
            (
                "files.custom_folders",
                serde_json::to_string(&settings.custom_search_folders),
            ),
            (
                "focus.auto_start_break",
                serde_json::to_string(&settings.auto_start_break),
            ),
            (
                "focus.layout",
                serde_json::to_string(&focus_layout),
            ),
            (
                "focus.active_cycle_id",
                serde_json::to_string(&active_focus_cycle_id),
            ),
            (
                "focus.auto_cycle",
                serde_json::to_string(&settings.auto_cycle),
            ),
        ];
        for (k, res) in pairs {
            let val = res.map_err(|e| e.to_string())?;
            tx.execute(
                "INSERT INTO settings (key, value_json, updated_at)
                 VALUES (?1, ?2, ?3)
                 ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
                params![k, val, now],
            )
            .map_err(|e| e.to_string())?;
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_app_icon(&self, app_id: &str) -> Result<Option<String>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT data_url FROM app_icons WHERE app_id = ?1",
            params![app_id],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .map_err(|e| e.to_string())
    }

    pub fn save_app_icon(&self, app_id: &str, data_url: &str, now_ts: i64) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO app_icons (app_id, data_url, updated_at)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(app_id) DO UPDATE SET data_url = excluded.data_url, updated_at = excluded.updated_at",
            params![app_id, data_url, now_ts],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn load_fx_rates(&self) -> Result<Option<crate::services::calculator::FxRates>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let row: Option<(String, i64)> = conn
            .query_row(
                "SELECT value_json, updated_at FROM settings WHERE key = 'calculator.fx_rates'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        let Some((json_str, updated_at)) = row else {
            return Ok(None);
        };
        let rates = serde_json::from_str::<std::collections::HashMap<String, f64>>(&json_str)
            .map_err(|e| e.to_string())?;
        Ok(Some(crate::services::calculator::FxRates {
            rates,
            updated_at: Some(updated_at),
        }))
    }

    pub fn save_fx_rates(
        &self,
        rates: &std::collections::HashMap<String, f64>,
        now_ts: i64,
    ) -> Result<crate::services::calculator::FxRates, String> {
        let mut cleaned = std::collections::HashMap::with_capacity(rates.len());
        for (code, &rate) in rates {
            let norm = code.trim().to_uppercase();
            if norm.len() == 3
                && norm.chars().all(|c| c.is_ascii_alphabetic())
                && rate.is_finite()
                && rate > 0.0
            {
                cleaned.insert(norm, rate);
            }
        }
        if cleaned.is_empty() {
            return Err("No valid currency rates provided".to_string());
        }
        let json_str = serde_json::to_string(&cleaned).map_err(|e| e.to_string())?;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO settings (key, value_json, updated_at)
             VALUES ('calculator.fx_rates', ?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
            params![json_str, now_ts],
        )
        .map_err(|e| e.to_string())?;
        Ok(crate::services::calculator::FxRates {
            rates: cleaned,
            updated_at: Some(now_ts),
        })
    }

    pub fn load_aliases(&self) -> Result<std::collections::HashMap<String, String>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let json_str: Option<String> = conn
            .query_row(
                "SELECT value_json FROM settings WHERE key = 'launcher.aliases'",
                [],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        let Some(raw) = json_str else {
            return Ok(std::collections::HashMap::new());
        };
        serde_json::from_str::<std::collections::HashMap<String, String>>(&raw)
            .map_err(|e| e.to_string())
    }

    pub fn set_alias(
        &self,
        item_id: &str,
        raw_alias: &str,
        now_ts: i64,
    ) -> Result<Option<String>, String> {
        let clean: String = raw_alias
            .trim()
            .chars()
            .filter(|c| !c.is_whitespace())
            .take(24)
            .collect::<String>()
            .to_lowercase();

        let mut map = self.load_aliases()?;
        if clean.is_empty() {
            if frecency::default_alias_for(item_id).is_some() {
                map.insert(item_id.to_string(), String::new());
            } else {
                map.remove(item_id);
            }
        } else {
            map.retain(|k, v| k == item_id || v != &clean);
            map.insert(item_id.to_string(), clean.clone());
        }

        let json_str = serde_json::to_string(&map).map_err(|e| e.to_string())?;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO settings (key, value_json, updated_at)
             VALUES ('launcher.aliases', ?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
            params![json_str, now_ts],
        )
        .map_err(|e| e.to_string())?;

        Ok(if clean.is_empty() { None } else { Some(clean) })
    }

    pub fn load_color_history(&self) -> Result<Vec<PickedColor>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let raw: Option<String> = conn
            .query_row(
                "SELECT value_json FROM settings WHERE key = 'color.history'",
                [],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        let Some(json_str) = raw else {
            return Ok(Vec::new());
        };
        let mut list = serde_json::from_str::<Vec<PickedColor>>(&json_str).unwrap_or_default();
        list.truncate(20);
        Ok(list)
    }

    pub fn save_color_history(&self, items: &[PickedColor], now_ts: i64) -> Result<(), String> {
        let capped: Vec<PickedColor> = items.iter().take(20).cloned().collect();
        let json_str = serde_json::to_string(&capped).map_err(|e| e.to_string())?;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO settings (key, value_json, updated_at)
             VALUES ('color.history', ?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
            params![json_str, now_ts],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn load_last_focus_secs(&self) -> Result<u64, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let raw: Option<String> = conn
            .query_row(
                "SELECT value_json FROM settings WHERE key = 'focus.last_duration_secs'",
                [],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        let Some(json_str) = raw else {
            return Ok(DEFAULT_FOCUS_SECS);
        };
        let secs = serde_json::from_str::<u64>(&json_str).unwrap_or(DEFAULT_FOCUS_SECS);
        if secs == 0 {
            Ok(DEFAULT_FOCUS_SECS)
        } else {
            Ok(secs.min(MAX_FOCUS_SECS))
        }
    }

    pub fn save_last_focus_secs(&self, secs: u64, now_ts: i64) -> Result<(), String> {
        let clamped = secs.clamp(1, MAX_FOCUS_SECS);
        let json_str = serde_json::to_string(&clamped).map_err(|e| e.to_string())?;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO settings (key, value_json, updated_at)
             VALUES ('focus.last_duration_secs', ?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
            params![json_str, now_ts],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn save_active_focus_cycle_id(&self, cycle_id: &str, now_ts: i64) -> Result<(), String> {
        let clean_id = {
            let trimmed = cycle_id.trim();
            if trimmed.is_empty() {
                DEFAULT_CYCLE_ID
            } else {
                trimmed
            }
        };
        let json_str = serde_json::to_string(&clean_id).map_err(|e| e.to_string())?;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO settings (key, value_json, updated_at)
             VALUES ('focus.active_cycle_id', ?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
            params![json_str, now_ts],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn list_focus_cycles(&self) -> Result<Vec<FocusCyclePreset>, String> {
        let mut cycles = builtin_focus_cycles();
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, name, focus_mins, short_break_mins, long_break_mins, sessions_before_long_break, created_at, updated_at
                 FROM focus_cycles
                 ORDER BY updated_at DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], row_to_focus_cycle)
            .map_err(|e| e.to_string())?;
        for r in rows {
            let preset = r.map_err(|e| e.to_string())?;
            if find_builtin_focus_cycle(&preset.id).is_none() {
                cycles.push(preset);
            }
        }
        Ok(cycles)
    }

    pub fn get_focus_cycle(&self, id: &str) -> Result<Option<FocusCyclePreset>, String> {
        let clean = id.trim();
        if clean.is_empty() {
            return Ok(None);
        }
        if let Some(builtin) = find_builtin_focus_cycle(clean) {
            return Ok(Some(builtin));
        }
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, name, focus_mins, short_break_mins, long_break_mins, sessions_before_long_break, created_at, updated_at
             FROM focus_cycles WHERE id = ?1",
            params![clean],
            row_to_focus_cycle,
        )
        .optional()
        .map_err(|e| e.to_string())
    }

    pub fn save_focus_cycle(
        &self,
        id: Option<&str>,
        name: &str,
        focus_mins: u32,
        short_break_mins: u32,
        long_break_mins: u32,
        sessions_before_long_break: u32,
        now_ts: i64,
    ) -> Result<FocusCyclePreset, String> {
        let requested_id = id.map(str::trim).filter(|s| !s.is_empty());
        if let Some(target_id) = requested_id {
            if find_builtin_focus_cycle(target_id).is_some() {
                return Err("Built-in focus cycles cannot be modified".to_string());
            }
        }
        let clean_name = validate_cycle_input(
            name,
            focus_mins,
            short_break_mins,
            long_break_mins,
            sessions_before_long_break,
        )?;

        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let existing_id: Option<String> = match requested_id {
            Some(target_id) => conn
                .query_row(
                    "SELECT id FROM focus_cycles WHERE id = ?1",
                    params![target_id],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?,
            None => None,
        };

        let final_id = match existing_id {
            Some(found_id) => {
                conn.execute(
                    "UPDATE focus_cycles
                     SET name = ?1, focus_mins = ?2, short_break_mins = ?3, long_break_mins = ?4, sessions_before_long_break = ?5, updated_at = ?6
                     WHERE id = ?7",
                    params![
                        clean_name,
                        focus_mins as i64,
                        short_break_mins as i64,
                        long_break_mins as i64,
                        sessions_before_long_break as i64,
                        now_ts,
                        found_id,
                    ],
                )
                .map_err(|e| e.to_string())?;
                found_id
            }
            None => {
                let new_id = requested_id
                    .map(str::to_string)
                    .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
                conn.execute(
                    "INSERT INTO focus_cycles
                     (id, name, focus_mins, short_break_mins, long_break_mins, sessions_before_long_break, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
                    params![
                        new_id,
                        clean_name,
                        focus_mins as i64,
                        short_break_mins as i64,
                        long_break_mins as i64,
                        sessions_before_long_break as i64,
                        now_ts,
                    ],
                )
                .map_err(|e| e.to_string())?;
                new_id
            }
        };

        conn.query_row(
            "SELECT id, name, focus_mins, short_break_mins, long_break_mins, sessions_before_long_break, created_at, updated_at
             FROM focus_cycles WHERE id = ?1",
            params![final_id],
            row_to_focus_cycle,
        )
        .map_err(|e| e.to_string())
    }

    pub fn delete_focus_cycle(&self, id: &str) -> Result<bool, String> {
        let clean_id = id.trim();
        if find_builtin_focus_cycle(clean_id).is_some() {
            return Err("Built-in focus cycles cannot be deleted".to_string());
        }
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let deleted = conn
            .execute("DELETE FROM focus_cycles WHERE id = ?1", params![clean_id])
            .map_err(|e| e.to_string())?;
        Ok(deleted > 0)
    }

    pub fn record_focus_session(
        &self,
        label: &str,
        duration_secs: u64,
        completed_at: i64,
    ) -> Result<FocusSessionEntry, String> {
        let trimmed = label.trim();
        let final_label = if trimmed.is_empty() {
            "Focus Session".to_string()
        } else {
            trimmed.chars().take(80).collect()
        };
        let entry = FocusSessionEntry {
            id: uuid::Uuid::new_v4().to_string(),
            label: final_label,
            duration_secs,
            completed_at,
        };
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO focus_sessions (id, label, duration_secs, completed_at)
             VALUES (?1, ?2, ?3, ?4)",
            params![
                entry.id,
                entry.label,
                entry.duration_secs as i64,
                entry.completed_at
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(entry)
    }

    pub fn delete_focus_session(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM focus_sessions WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn load_focus_goal(&self) -> Result<FocusGoal, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let json_str: Option<String> = conn
            .query_row(
                "SELECT value_json FROM settings WHERE key = 'focus.daily_goal'",
                [],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        let Some(raw) = json_str else {
            return Ok(FocusGoal::default());
        };
        let mut goal = serde_json::from_str::<FocusGoal>(&raw).unwrap_or_default();
        goal.daily_sessions = goal.daily_sessions.clamp(1, 24);
        goal.daily_minutes = goal.daily_minutes.clamp(15, 720);
        Ok(goal)
    }

    pub fn save_focus_goal(
        &self,
        daily_sessions: u32,
        daily_minutes: u32,
        now_ts: i64,
    ) -> Result<FocusGoal, String> {
        let goal = FocusGoal {
            daily_sessions: daily_sessions.clamp(1, 24),
            daily_minutes: daily_minutes.clamp(15, 720),
        };
        let json_str = serde_json::to_string(&goal).map_err(|e| e.to_string())?;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO settings (key, value_json, updated_at)
             VALUES ('focus.daily_goal', ?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
            params![json_str, now_ts],
        )
        .map_err(|e| e.to_string())?;
        Ok(goal)
    }

    pub fn get_focus_stats(&self, now_ts: i64, recent_limit: usize) -> Result<FocusStats, String> {
        let daily_goal = self.load_focus_goal()?;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, label, duration_secs, completed_at
                 FROM focus_sessions
                 ORDER BY completed_at DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                let dur: i64 = r.get(2)?;
                Ok(FocusSessionEntry {
                    id: r.get(0)?,
                    label: r.get(1)?,
                    duration_secs: dur.max(0) as u64,
                    completed_at: r.get(3)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut all_sessions = Vec::new();
        for item in rows {
            all_sessions.push(item.map_err(|e| e.to_string())?);
        }

        let today = ts_to_local_date(now_ts);
        let week_start = today - ChronoDuration::days(6);
        let mut by_date: HashMap<NaiveDate, (u32, u64)> = HashMap::new();
        let mut total_sessions: u32 = 0;
        let mut total_secs: u64 = 0;

        for entry in &all_sessions {
            total_sessions += 1;
            total_secs += entry.duration_secs;
            let day = ts_to_local_date(entry.completed_at);
            let slot = by_date.entry(day).or_insert((0, 0));
            slot.0 += 1;
            slot.1 += entry.duration_secs;
        }

        let (today_sessions, today_secs) = by_date.get(&today).copied().unwrap_or((0, 0));
        let mut week_sessions: u32 = 0;
        let mut week_secs: u64 = 0;
        let mut last_7_days = Vec::with_capacity(7);
        for offset in (0..=6).rev() {
            let d = today - ChronoDuration::days(offset);
            let (s, secs) = by_date.get(&d).copied().unwrap_or((0, 0));
            if d >= week_start {
                week_sessions += s;
                week_secs += secs;
            }
            last_7_days.push(FocusDailyPoint {
                date: d.format("%Y-%m-%d").to_string(),
                day_label: d.format("%a").to_string(),
                sessions: s,
                total_secs: secs,
            });
        }

        let mut current_streak_days: u32 = 0;
        let mut cursor = if by_date.contains_key(&today) {
            today
        } else {
            today - ChronoDuration::days(1)
        };
        while by_date.get(&cursor).is_some_and(|&(s, _)| s > 0) {
            current_streak_days += 1;
            cursor -= ChronoDuration::days(1);
        }

        let recent_sessions = if recent_limit == 0 {
            Vec::new()
        } else {
            all_sessions.into_iter().take(recent_limit).collect()
        };

        Ok(FocusStats {
            today_sessions,
            today_secs,
            week_sessions,
            week_secs,
            total_sessions,
            total_secs,
            current_streak_days,
            daily_goal,
            last_7_days,
            recent_sessions,
        })
    }

    pub fn list_notes(&self, query: &str) -> Result<Vec<NoteEntry>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let q = query.trim();
        let mut notes = Vec::new();
        if q.is_empty() {
            let mut stmt = conn
                .prepare(
                    "SELECT id, title, content, is_pinned, created_at, updated_at
                     FROM notes
                     ORDER BY is_pinned DESC, updated_at DESC",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], row_to_note)
                .map_err(|e| e.to_string())?;
            for r in rows {
                notes.push(r.map_err(|e| e.to_string())?);
            }
        } else {
            let pattern = format!("%{}%", q.to_lowercase());
            let mut stmt = conn
                .prepare(
                    "SELECT id, title, content, is_pinned, created_at, updated_at
                     FROM notes
                     WHERE LOWER(title) LIKE ?1 OR LOWER(content) LIKE ?1
                     ORDER BY is_pinned DESC, updated_at DESC",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![pattern], row_to_note)
                .map_err(|e| e.to_string())?;
            for r in rows {
                notes.push(r.map_err(|e| e.to_string())?);
            }
        }
        Ok(notes)
    }

    pub fn save_note(&self, id: Option<&str>, content: &str, now_ts: i64) -> Result<NoteEntry, String> {
        let title = derive_note_title(content);
        let requested_id = id.map(str::trim).filter(|s| !s.is_empty());
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        let existing_id: Option<String> = match requested_id {
            Some(target_id) => conn
                .query_row(
                    "SELECT id FROM notes WHERE id = ?1",
                    params![target_id],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?,
            None => None,
        };

        let final_id = match existing_id {
            Some(found_id) => {
                conn.execute(
                    "UPDATE notes SET title = ?1, content = ?2, updated_at = ?3 WHERE id = ?4",
                    params![title, content, now_ts, found_id],
                )
                .map_err(|e| e.to_string())?;
                found_id
            }
            None => {
                let new_id = requested_id
                    .map(str::to_string)
                    .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
                conn.execute(
                    "INSERT INTO notes (id, title, content, is_pinned, created_at, updated_at)
                     VALUES (?1, ?2, ?3, 0, ?4, ?4)",
                    params![new_id, title, content, now_ts],
                )
                .map_err(|e| e.to_string())?;
                new_id
            }
        };

        conn.query_row(
            "SELECT id, title, content, is_pinned, created_at, updated_at
             FROM notes WHERE id = ?1",
            params![final_id],
            row_to_note,
        )
        .map_err(|e| e.to_string())
    }

    pub fn set_note_pinned(&self, id: &str, pinned: bool) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE notes SET is_pinned = ?1 WHERE id = ?2",
            params![if pinned { 1 } else { 0 }, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_note(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM notes WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn list_snippets(&self, query: &str) -> Result<Vec<SnippetEntry>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let q = query.trim().to_lowercase();
        let mut snippets = Vec::new();
        if q.is_empty() {
            let mut stmt = conn
                .prepare(
                    "SELECT id, name, keyword, content, created_at, updated_at
                     FROM snippets
                     ORDER BY updated_at DESC",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], row_to_snippet)
                .map_err(|e| e.to_string())?;
            for r in rows {
                snippets.push(r.map_err(|e| e.to_string())?);
            }
        } else {
            let contains = format!("%{q}%");
            let prefix = format!("{q}%");
            let mut stmt = conn
                .prepare(
                    "SELECT id, name, keyword, content, created_at, updated_at
                     FROM snippets
                     WHERE LOWER(name) LIKE ?1 OR LOWER(keyword) LIKE ?1 OR LOWER(content) LIKE ?1
                     ORDER BY
                       CASE
                         WHEN keyword != '' AND LOWER(keyword) = ?2 THEN 0
                         WHEN keyword != '' AND LOWER(keyword) LIKE ?3 THEN 1
                         ELSE 2
                       END,
                       updated_at DESC",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![contains, q, prefix], row_to_snippet)
                .map_err(|e| e.to_string())?;
            for r in rows {
                snippets.push(r.map_err(|e| e.to_string())?);
            }
        }
        Ok(snippets)
    }

    pub fn save_snippet(
        &self,
        id: Option<&str>,
        name: &str,
        keyword: &str,
        content: &str,
        now_ts: i64,
    ) -> Result<SnippetEntry, String> {
        let clean_name_trimmed = name.trim();
        let clean_name: String = if clean_name_trimmed.is_empty() {
            "Untitled Snippet".to_string()
        } else {
            clean_name_trimmed.chars().take(80).collect()
        };
        let clean_keyword: String = keyword
            .trim()
            .chars()
            .filter(|c| !c.is_whitespace())
            .take(32)
            .collect();
        let requested_id = id.map(str::trim).filter(|s| !s.is_empty());
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        let existing_id: Option<String> = match requested_id {
            Some(target_id) => conn
                .query_row(
                    "SELECT id FROM snippets WHERE id = ?1",
                    params![target_id],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?,
            None => None,
        };

        let final_id = match existing_id {
            Some(found_id) => {
                conn.execute(
                    "UPDATE snippets SET name = ?1, keyword = ?2, content = ?3, updated_at = ?4 WHERE id = ?5",
                    params![clean_name, clean_keyword, content, now_ts, found_id],
                )
                .map_err(|e| e.to_string())?;
                found_id
            }
            None => {
                let new_id = requested_id
                    .map(str::to_string)
                    .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
                conn.execute(
                    "INSERT INTO snippets (id, name, keyword, content, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
                    params![new_id, clean_name, clean_keyword, content, now_ts],
                )
                .map_err(|e| e.to_string())?;
                new_id
            }
        };

        conn.query_row(
            "SELECT id, name, keyword, content, created_at, updated_at
             FROM snippets WHERE id = ?1",
            params![final_id],
            row_to_snippet,
        )
        .map_err(|e| e.to_string())
    }

    pub fn delete_snippet(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM snippets WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn list_tasks(&self, query: &str) -> Result<Vec<TaskItem>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let q = query.trim().to_lowercase();
        let mut tasks = Vec::new();
        let order_clause = "ORDER BY
          CASE status
            WHEN 'in_progress' THEN 0
            WHEN 'todo' THEN 1
            ELSE 2
          END,
          CASE priority
            WHEN 'urgent' THEN 0
            WHEN 'high' THEN 1
            WHEN 'medium' THEN 2
            WHEN 'low' THEN 3
            ELSE 4
          END,
          updated_at DESC";

        if q.is_empty() {
            let sql = format!(
                "SELECT id, title, status, priority, due_date, created_at, updated_at
                 FROM tasks
                 {order_clause}"
            );
            let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], row_to_task)
                .map_err(|e| e.to_string())?;
            for r in rows {
                tasks.push(r.map_err(|e| e.to_string())?);
            }
        } else {
            let contains = format!("%{q}%");
            let status_q = q.replace(' ', "_");
            let contains_status = format!("%{status_q}%");
            let sql = format!(
                "SELECT id, title, status, priority, due_date, created_at, updated_at
                 FROM tasks
                 WHERE LOWER(title) LIKE ?1
                    OR LOWER(status) LIKE ?1
                    OR LOWER(status) LIKE ?2
                    OR LOWER(priority) LIKE ?1
                    OR LOWER(COALESCE(due_date, '')) LIKE ?1
                 {order_clause}"
            );
            let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![contains, contains_status], row_to_task)
                .map_err(|e| e.to_string())?;
            for r in rows {
                tasks.push(r.map_err(|e| e.to_string())?);
            }
        }
        Ok(tasks)
    }

    pub fn save_task(
        &self,
        id: Option<&str>,
        title: &str,
        status: &str,
        priority: &str,
        due_date: Option<&str>,
        now_ts: i64,
    ) -> Result<TaskItem, String> {
        let trimmed_title = title.trim();
        let clean_title: String = if trimmed_title.is_empty() {
            "Untitled Task".to_string()
        } else {
            trimmed_title.chars().take(160).collect()
        };
        let clean_status = normalize_task_status(status);
        let clean_priority = normalize_task_priority(priority);
        let clean_due = due_date
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.chars().take(32).collect::<String>());
        let requested_id = id.map(str::trim).filter(|s| !s.is_empty());
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        let existing_id: Option<String> = match requested_id {
            Some(target_id) => conn
                .query_row(
                    "SELECT id FROM tasks WHERE id = ?1",
                    params![target_id],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?,
            None => None,
        };

        let final_id = match existing_id {
            Some(found_id) => {
                conn.execute(
                    "UPDATE tasks SET title = ?1, status = ?2, priority = ?3, due_date = ?4, updated_at = ?5 WHERE id = ?6",
                    params![clean_title, clean_status, clean_priority, clean_due, now_ts, found_id],
                )
                .map_err(|e| e.to_string())?;
                found_id
            }
            None => {
                let new_id = requested_id
                    .map(str::to_string)
                    .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
                conn.execute(
                    "INSERT INTO tasks (id, title, status, priority, due_date, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
                    params![new_id, clean_title, clean_status, clean_priority, clean_due, now_ts],
                )
                .map_err(|e| e.to_string())?;
                new_id
            }
        };

        conn.query_row(
            "SELECT id, title, status, priority, due_date, created_at, updated_at
             FROM tasks WHERE id = ?1",
            params![final_id],
            row_to_task,
        )
        .map_err(|e| e.to_string())
    }

    pub fn delete_task(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM tasks WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn list_quicklinks(&self) -> Result<Vec<QuicklinkItem>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, name, url, created_at
                 FROM quicklinks
                 ORDER BY created_at DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], row_to_quicklink)
            .map_err(|e| e.to_string())?;
        let mut items = Vec::new();
        for r in rows {
            items.push(r.map_err(|e| e.to_string())?);
        }
        Ok(items)
    }

    pub fn get_quicklink_by_id(&self, id: &str) -> Result<Option<QuicklinkItem>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, name, url, created_at FROM quicklinks WHERE id = ?1",
            params![id],
            row_to_quicklink,
        )
        .optional()
        .map_err(|e| e.to_string())
    }

    pub fn save_quicklink(
        &self,
        id: Option<&str>,
        name: &str,
        url: &str,
        now_ts: i64,
    ) -> Result<QuicklinkItem, String> {
        let valid_url = crate::services::launcher::validate_http_url(url)?;
        let trimmed_name = name.trim();
        let clean_name: String = if trimmed_name.is_empty() {
            "Quicklink".to_string()
        } else {
            trimmed_name.chars().take(80).collect()
        };
        let requested_id = id.map(str::trim).filter(|s| !s.is_empty());
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        let existing_id: Option<String> = match requested_id {
            Some(target_id) => conn
                .query_row(
                    "SELECT id FROM quicklinks WHERE id = ?1",
                    params![target_id],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?,
            None => None,
        };

        let final_id = match existing_id {
            Some(found_id) => {
                conn.execute(
                    "UPDATE quicklinks SET name = ?1, url = ?2 WHERE id = ?3",
                    params![clean_name, valid_url, found_id],
                )
                .map_err(|e| e.to_string())?;
                found_id
            }
            None => {
                let new_id = requested_id
                    .map(str::to_string)
                    .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
                conn.execute(
                    "INSERT INTO quicklinks (id, name, url, created_at)
                     VALUES (?1, ?2, ?3, ?4)",
                    params![new_id, clean_name, valid_url, now_ts],
                )
                .map_err(|e| e.to_string())?;
                new_id
            }
        };

        conn.query_row(
            "SELECT id, name, url, created_at FROM quicklinks WHERE id = ?1",
            params![final_id],
            row_to_quicklink,
        )
        .map_err(|e| e.to_string())
    }

    pub fn delete_quicklink(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM quicklinks WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        let ql_key = format!("quicklink:{id}");
        if let Ok(mut set) = Self::load_pinned_from_conn(&conn) {
            if set.remove(&ql_key) {
                let _ = Self::save_pinned_to_conn(&conn, &set, Utc::now().timestamp());
            }
        }
        Ok(())
    }
}

pub fn normalize_focus_layout(layout: &str) -> &'static str {
    match layout.trim() {
        "timeline" => "timeline",
        "zen" => "zen",
        _ => "sidebar",
    }
}

fn row_to_focus_cycle(row: &rusqlite::Row<'_>) -> rusqlite::Result<FocusCyclePreset> {
    Ok(FocusCyclePreset {
        id: row.get(0)?,
        name: row.get(1)?,
        focus_mins: row.get::<_, i64>(2)?.max(1) as u32,
        short_break_mins: row.get::<_, i64>(3)?.max(1) as u32,
        long_break_mins: row.get::<_, i64>(4)?.max(1) as u32,
        sessions_before_long_break: row.get::<_, i64>(5)?.max(1) as u32,
        is_builtin: false,
        created_at: row.get(6)?,
        updated_at: row.get(7)?,
    })
}

pub fn ts_to_local_date(ts: i64) -> NaiveDate {
    DateTime::<Utc>::from_timestamp(ts, 0)
        .unwrap_or_else(Utc::now)
        .with_timezone(&Local)
        .date_naive()
}

fn derive_note_title(content: &str) -> String {
    let Some(first_line) = content.lines().map(str::trim).find(|l| !l.is_empty()) else {
        return "Untitled Note".to_string();
    };
    let stripped = first_line.trim_start_matches('#').trim();
    if stripped.is_empty() {
        return "Untitled Note".to_string();
    }
    if stripped.chars().take(81).count() <= 80 {
        stripped.to_string()
    } else {
        let mut out: String = stripped.chars().take(79).collect();
        out.push('…');
        out
    }
}

fn row_to_note(row: &rusqlite::Row<'_>) -> rusqlite::Result<NoteEntry> {
    Ok(NoteEntry {
        id: row.get(0)?,
        title: row.get(1)?,
        content: row.get(2)?,
        is_pinned: row.get::<_, i64>(3)? != 0,
        created_at: row.get(4)?,
        updated_at: row.get(5)?,
    })
}

fn row_to_snippet(row: &rusqlite::Row<'_>) -> rusqlite::Result<SnippetEntry> {
    Ok(SnippetEntry {
        id: row.get(0)?,
        name: row.get(1)?,
        keyword: row.get(2)?,
        content: row.get(3)?,
        created_at: row.get(4)?,
        updated_at: row.get(5)?,
    })
}

fn normalize_task_status(status: &str) -> &'static str {
    match status.trim().to_lowercase().as_str() {
        "in_progress" | "in progress" => "in_progress",
        "done" => "done",
        _ => "todo",
    }
}

fn normalize_task_priority(priority: &str) -> &'static str {
    match priority.trim().to_lowercase().as_str() {
        "urgent" => "urgent",
        "high" => "high",
        "medium" => "medium",
        "low" => "low",
        _ => "none",
    }
}

fn row_to_task(row: &rusqlite::Row<'_>) -> rusqlite::Result<TaskItem> {
    Ok(TaskItem {
        id: row.get(0)?,
        title: row.get(1)?,
        status: row.get(2)?,
        priority: row.get(3)?,
        due_date: row.get(4)?,
        created_at: row.get(5)?,
        updated_at: row.get(6)?,
    })
}

fn row_to_quicklink(row: &rusqlite::Row<'_>) -> rusqlite::Result<QuicklinkItem> {
    Ok(QuicklinkItem {
        id: row.get(0)?,
        name: row.get(1)?,
        url: row.get(2)?,
        created_at: row.get(3)?,
    })
}

fn row_to_clipboard(row: &rusqlite::Row<'_>) -> rusqlite::Result<ClipboardEntry> {
    Ok(ClipboardEntry {
        id: row.get(0)?,
        content_hash: row.get(1)?,
        content_type: row.get(2)?,
        text_content: row.get(3)?,
        preview_text: row.get(4)?,
        char_count: row.get(5)?,
        source_app_name: row.get(6)?,
        source_app_path: row.get(7)?,
        is_pinned: row.get::<_, i64>(8)? != 0,
        created_at: row.get(9)?,
        last_copied_at: row.get(10)?,
    })
}

pub fn retention_seconds(retention: &str) -> Option<i64> {
    match retention {
        "5m" => Some(5 * 60),
        "60m" => Some(60 * 60),
        "P1D" => Some(24 * 60 * 60),
        "P1W" => Some(7 * 24 * 60 * 60),
        "P1M" => Some(30 * 24 * 60 * 60),
        "P3M" => Some(90 * 24 * 60 * 60),
        "unlimited" => None,
        _ => Some(30 * 24 * 60 * 60),
    }
}

pub fn classify_clipboard_text(text: &str) -> &'static str {
    let trimmed = text.trim();
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        if !trimmed.contains(char::is_whitespace) {
            return "link";
        }
    }
    if crate::services::calculator::is_hex_color(trimmed) {
        return "color";
    }
    if is_email_address(trimmed) {
        return "email";
    }
    "text"
}

fn is_email_address(trimmed: &str) -> bool {
    if trimmed.is_empty() || trimmed.contains('/') || trimmed.chars().any(char::is_whitespace) {
        return false;
    }
    let Some((local, domain)) = trimmed.split_once('@') else {
        return false;
    };
    !local.is_empty()
        && !domain.contains('@')
        && domain.contains('.')
        && !domain.starts_with('.')
        && !domain.ends_with('.')
        && !domain.contains("..")
}

fn build_preview(text: &str) -> String {
    let single_line: String = text
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    let mut out = String::new();
    for (idx, ch) in single_line.chars().enumerate() {
        if idx >= 140 {
            out.push('…');
            break;
        }
        out.push(ch);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clipboard_deduplication_and_pin_protection() {
        let db = Database::open_in_memory().unwrap();
        let e1 = db
            .upsert_clipboard_text("hello world", Some("Code.exe"), None, 1000)
            .unwrap();
        let e2 = db
            .upsert_clipboard_text("second item", Some("Notepad.exe"), None, 1010)
            .unwrap();
        let e1_again = db
            .upsert_clipboard_text("hello world", Some("Code.exe"), None, 1020)
            .unwrap();

        assert_eq!(e1.id, e1_again.id);
        let items = db.list_clipboard_items("", 50).unwrap();
        assert_eq!(items.len(), 2);
        assert_eq!(items[0].id, e1.id);

        db.set_clipboard_pinned(&e2.id, true).unwrap();
        let pruned = db.prune_clipboard_retention("5m", 2000).unwrap();
        assert_eq!(pruned, 1);

        let remaining = db.list_clipboard_items("", 50).unwrap();
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].id, e2.id);
    }

    #[test]
    fn clipboard_images_are_searchable_and_capped_without_removing_pinned() {
        let db = Database::open_in_memory().unwrap();
        let pinned = db
            .upsert_clipboard_image("data:image/png;base64,PIN", 100, 100, 128, Some("SnippingTool.exe"), None, 10)
            .unwrap();
        db.set_clipboard_pinned(&pinned.id, true).unwrap();

        for i in 0..27 {
            db.upsert_clipboard_image(
                &format!("data:image/png;base64,IMG{i}"),
                800,
                600,
                2048,
                Some("ScreenClippingHost.exe"),
                None,
                100 + i as i64,
            )
            .unwrap();
        }

        let found = db.list_clipboard_items("screenshot", 50).unwrap();
        assert_eq!(found.len(), 26); // 1 pinned + 25 unpinned cap
        assert_eq!(found[0].id, pinned.id);

        // Must not match inside raw base64 payload for image rows
        let base64_match = db.list_clipboard_items("img25", 50).unwrap();
        assert!(base64_match.is_empty());
    }

    #[test]
    fn settings_roundtrip_persists_all_fields() {
        let db = Database::open_in_memory().unwrap();
        let custom = AppSettings {
            hotkey: "Ctrl+Space".to_string(),
            clipboard_hotkey: "Ctrl+Alt+V".to_string(),
            launch_at_startup: true,
            clipboard_retention: "P1W".to_string(),
            excluded_apps: vec!["KeePass.exe".to_string()],
            rem_to_px: 14.0,
            color_detection: false,
            calc_number_format: "us".to_string(),
            accent_color: "#6e7bf2".to_string(),
            background_color: "#070d1f".to_string(),
            font_family: "inter".to_string(),
            font_size: 16,
            mono_font_family: "jetbrains".to_string(),
            ui_density: "compact".to_string(),
            root_display_mode: "top_5".to_string(),
            custom_search_folders: vec![r"D:\01 Projects".to_string()],
            color_picker_format: "rgb".to_string(),
            auto_start_break: true,
            focus_layout: "timeline".to_string(),
            active_focus_cycle_id: "pomodoro".to_string(),
            auto_cycle: false,
        };
        db.save_settings(&custom).unwrap();
        let loaded = db.load_settings().unwrap();
        assert_eq!(loaded.hotkey, "Ctrl+Space");
        assert_eq!(loaded.clipboard_hotkey, "Ctrl+Alt+V");
        assert!(loaded.launch_at_startup);
        assert_eq!(loaded.clipboard_retention, "P1W");
        assert_eq!(loaded.excluded_apps, vec!["KeePass.exe".to_string()]);
        assert_eq!(loaded.rem_to_px, 14.0);
        assert!(!loaded.color_detection);
        assert_eq!(loaded.calc_number_format, "us");
        assert_eq!(loaded.accent_color, "#6e7bf2");
        assert_eq!(loaded.background_color, "#070d1f");
        assert_eq!(loaded.font_family, "inter");
        assert_eq!(loaded.font_size, 16);
        assert_eq!(loaded.mono_font_family, "jetbrains");
        assert_eq!(loaded.ui_density, "compact");
        assert_eq!(loaded.root_display_mode, "top_5");
        assert_eq!(
            loaded.custom_search_folders,
            vec![r"D:\01 Projects".to_string()]
        );
        assert_eq!(loaded.color_picker_format, "rgb");
        assert!(loaded.auto_start_break);
        assert_eq!(loaded.focus_layout, "timeline");
        assert_eq!(loaded.active_focus_cycle_id, "pomodoro");
        assert!(!loaded.auto_cycle);
    }

    #[test]
    fn classifies_email_link_color_and_plain_text() {
        assert_eq!(classify_clipboard_text("user@example.com"), "email");
        assert_eq!(
            classify_clipboard_text("https://example.com/user@test.com"),
            "link"
        );
        assert_eq!(classify_clipboard_text("#60cdff"), "color");
        assert_eq!(classify_clipboard_text("hello @world"), "text");
        assert_eq!(classify_clipboard_text("invalid@domain"), "text");
    }

    #[test]
    fn upserts_and_searches_clipboard_files() {
        let db = Database::open_in_memory().unwrap();
        let single = db
            .upsert_clipboard_files(
                &[r"C:\Docs\readme.md".to_string()],
                Some("explorer.exe"),
                None,
                500,
            )
            .unwrap();
        assert_eq!(single.content_type, "file");
        assert_eq!(single.preview_text, "readme.md");
        assert_eq!(single.char_count, 1);

        let multi = db
            .upsert_clipboard_files(
                &[
                    r"C:\Temp\report.pdf".to_string(),
                    r"C:\Temp\notes.txt".to_string(),
                ],
                Some("explorer.exe"),
                None,
                600,
            )
            .unwrap();
        assert_eq!(multi.preview_text, "report.pdf (+1 files)");
        assert_eq!(multi.char_count, 2);

        let found = db.list_clipboard_items("report.pdf", 20).unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].id, multi.id);
    }

    #[test]
    fn persists_and_loads_fx_rates() {
        let db = Database::open_in_memory().unwrap();
        assert!(db.load_fx_rates().unwrap().is_none());

        let mut raw = std::collections::HashMap::new();
        raw.insert("usd".to_string(), 1.0);
        raw.insert("idr".to_string(), 15900.0);
        raw.insert("INVALID".to_string(), 2.0);
        raw.insert("eur".to_string(), -0.5);

        let saved = db.save_fx_rates(&raw, 1_700_000_500).unwrap();
        assert_eq!(saved.updated_at, Some(1_700_000_500));
        assert_eq!(saved.rates.get("IDR"), Some(&15900.0));
        assert!(!saved.rates.contains_key("EUR"));

        let loaded = db.load_fx_rates().unwrap().unwrap();
        assert_eq!(loaded.updated_at, Some(1_700_000_500));
        assert_eq!(loaded.rates.get("USD"), Some(&1.0));
        assert_eq!(loaded.rates.get("IDR"), Some(&15900.0));
    }

    #[test]
    fn notes_crud_title_derivation_pin_order_and_search() {
        assert_eq!(derive_note_title(""), "Untitled Note");
        assert_eq!(derive_note_title("   \n\t \n"), "Untitled Note");
        assert_eq!(derive_note_title("###   "), "Untitled Note");
        assert_eq!(derive_note_title("\n  # Daily Todo \nitem 1"), "Daily Todo");
        assert_eq!(derive_note_title("Plain first line\nsecond"), "Plain first line");

        let exact_80 = "a".repeat(80);
        assert_eq!(derive_note_title(&exact_80), exact_80);

        let long_line = "x".repeat(95);
        let derived_long = derive_note_title(&long_line);
        assert_eq!(derived_long.chars().count(), 80);
        assert!(derived_long.ends_with('…'));

        let db = Database::open_in_memory().unwrap();
        let n1 = db
            .save_note(None, "# Sprint Plan\nFinish quick notes", 100)
            .unwrap();
        assert_eq!(n1.title, "Sprint Plan");
        assert!(!n1.is_pinned);
        assert_eq!(n1.created_at, 100);
        assert_eq!(n1.updated_at, 100);

        let n2 = db
            .save_note(None, "Shopping List\nMilk and coffee", 200)
            .unwrap();
        assert_eq!(n2.title, "Shopping List");

        // Unpinned notes ordered by updated_at DESC
        let all = db.list_notes("").unwrap();
        assert_eq!(all.len(), 2);
        assert_eq!(all[0].id, n2.id);
        assert_eq!(all[1].id, n1.id);

        // Pin older note -> moves to top
        db.set_note_pinned(&n1.id, true).unwrap();
        let all = db.list_notes("").unwrap();
        assert_eq!(all[0].id, n1.id);
        assert!(all[0].is_pinned);

        // Update existing note -> preserves created_at and is_pinned
        let updated = db
            .save_note(Some(&n1.id), "## Updated Sprint\nShip release", 300)
            .unwrap();
        assert_eq!(updated.id, n1.id);
        assert_eq!(updated.title, "Updated Sprint");
        assert_eq!(updated.created_at, 100);
        assert_eq!(updated.updated_at, 300);
        assert!(updated.is_pinned);

        // Search by title and by content (case-insensitive)
        let by_title = db.list_notes("updated").unwrap();
        assert_eq!(by_title.len(), 1);
        assert_eq!(by_title[0].id, n1.id);

        let by_content = db.list_notes("coffee").unwrap();
        assert_eq!(by_content.len(), 1);
        assert_eq!(by_content[0].id, n2.id);

        // Delete note
        db.delete_note(&n2.id).unwrap();
        let remaining = db.list_notes("").unwrap();
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].id, n1.id);
    }

    #[test]
    fn persists_updates_and_clears_aliases() {
        let db = Database::open_in_memory().unwrap();
        assert!(db.load_aliases().unwrap().is_empty());

        let saved = db.set_alias("app_code", " VS Code ", 100).unwrap();
        assert_eq!(saved.as_deref(), Some("vscode"));
        assert_eq!(
            db.load_aliases().unwrap().get("app_code").map(String::as_str),
            Some("vscode")
        );

        // Assigning the same alias to another item transfers uniqueness
        db.set_alias("app_notes", "VSCODE", 200).unwrap();
        let map = db.load_aliases().unwrap();
        assert!(!map.contains_key("app_code"));
        assert_eq!(map.get("app_notes").map(String::as_str), Some("vscode"));

        // Clearing custom app removes key; clearing builtin records empty override
        assert_eq!(db.set_alias("app_notes", "  ", 300).unwrap(), None);
        assert!(!db.load_aliases().unwrap().contains_key("app_notes"));

        assert_eq!(
            db.set_alias("builtin:clipboard-history", "", 400).unwrap(),
            None
        );
        assert_eq!(
            db.load_aliases()
                .unwrap()
                .get("builtin:clipboard-history")
                .map(String::as_str),
            Some("")
        );
    }

    #[test]
    fn records_focus_sessions_computes_stats_streak_and_custom_goal() {
        let db = Database::open_in_memory().unwrap();
        let now = Utc::now().timestamp();
        let default_stats = db.get_focus_stats(now, 10).unwrap();
        assert_eq!(default_stats.daily_goal, FocusGoal::default());
        assert_eq!(default_stats.today_sessions, 0);
        assert_eq!(default_stats.last_7_days.len(), 7);

        let updated_goal = db.save_focus_goal(6, 180, now).unwrap();
        assert_eq!(updated_goal.daily_sessions, 6);
        assert_eq!(updated_goal.daily_minutes, 180);

        let s1 = db.record_focus_session("Deep Work", 1500, now).unwrap();
        let s2 = db.record_focus_session("", 900, now - 60).unwrap();
        assert_eq!(s2.label, "Focus Session");
        // Yesterday session -> 2-day streak
        let _s3 = db
            .record_focus_session("Yesterday Task", 2700, now - 86_400)
            .unwrap();

        let stats = db.get_focus_stats(now, 10).unwrap();
        assert_eq!(stats.today_sessions, 2);
        assert_eq!(stats.today_secs, 2400);
        assert_eq!(stats.week_sessions, 3);
        assert_eq!(stats.total_sessions, 3);
        assert_eq!(stats.total_secs, 5100);
        assert_eq!(stats.current_streak_days, 2);
        assert_eq!(stats.daily_goal.daily_sessions, 6);
        assert_eq!(stats.daily_goal.daily_minutes, 180);
        assert_eq!(stats.recent_sessions.len(), 3);

        db.delete_focus_session(&s1.id).unwrap();
        let after_del = db.get_focus_stats(now, 10).unwrap();
        assert_eq!(after_del.today_sessions, 1);
        assert_eq!(after_del.total_sessions, 2);
    }

    #[test]
    fn persists_color_history_and_last_focus_duration() {
        let db = Database::open_in_memory().unwrap();
        assert!(db.load_color_history().unwrap().is_empty());
        assert_eq!(db.load_last_focus_secs().unwrap(), DEFAULT_FOCUS_SECS);

        let colors: Vec<PickedColor> = (0..25)
            .map(|i| PickedColor {
                r: i,
                g: 10,
                b: 20,
                hex: format!("#{i:02X}0A14"),
                hex_lower: format!("#{i:02x}0a14"),
                rgb: format!("rgb({i}, 10, 20)"),
                hsl: "hsl(0, 0%, 10%)".to_string(),
                x: i as i32,
                y: 0,
            })
            .collect();
        db.save_color_history(&colors, 500).unwrap();
        let loaded_colors = db.load_color_history().unwrap();
        assert_eq!(loaded_colors.len(), 20);
        assert_eq!(loaded_colors[0].hex, "#000A14");
        assert_eq!(loaded_colors[19].hex, "#130A14");

        db.save_last_focus_secs(2700, 600).unwrap();
        assert_eq!(db.load_last_focus_secs().unwrap(), 2700);

        db.save_last_focus_secs(MAX_FOCUS_SECS + 999, 700).unwrap();
        assert_eq!(db.load_last_focus_secs().unwrap(), MAX_FOCUS_SECS);
    }

    #[test]
    fn snippets_crud_and_search() {
        let db = Database::open_in_memory().unwrap();
        assert!(db.list_snippets("").unwrap().is_empty());

        let s1 = db
            .save_snippet(None, "Email Signature", "!sig", "Best regards,\nShawn", 100)
            .unwrap();
        assert_eq!(s1.name, "Email Signature");
        assert_eq!(s1.keyword, "!sig");
        assert_eq!(s1.created_at, 100);

        let s2 = db
            .save_snippet(None, "", "  !std  ", "Standup {date}: {clipboard}", 200)
            .unwrap();
        assert_eq!(s2.name, "Untitled Snippet");
        assert_eq!(s2.keyword, "!std");

        // Update s1 -> preserves created_at and updates content + updated_at
        let updated = db
            .save_snippet(
                Some(&s1.id),
                "Work Signature",
                "!sig",
                "Regards, Shawn\n{date}",
                300,
            )
            .unwrap();
        assert_eq!(updated.id, s1.id);
        assert_eq!(updated.name, "Work Signature");
        assert_eq!(updated.created_at, 100);
        assert_eq!(updated.updated_at, 300);

        let all = db.list_snippets("").unwrap();
        assert_eq!(all.len(), 2);
        assert_eq!(all[0].id, s1.id);

        // Search by exact keyword puts matching keyword first even if content matches elsewhere
        let by_kw = db.list_snippets("!std").unwrap();
        assert_eq!(by_kw.len(), 1);
        assert_eq!(by_kw[0].id, s2.id);

        let by_content = db.list_snippets("{clipboard}").unwrap();
        assert_eq!(by_content.len(), 1);
        assert_eq!(by_content[0].id, s2.id);

        let by_name = db.list_snippets("work sig").unwrap();
        assert_eq!(by_name.len(), 1);
        assert_eq!(by_name[0].id, s1.id);

        db.delete_snippet(&s2.id).unwrap();
        let remaining = db.list_snippets("").unwrap();
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].id, s1.id);
    }

    #[test]
    fn tasks_crud_and_filter() {
        let db = Database::open_in_memory().unwrap();
        let t_done = db
            .save_task(None, "Ship v0.1 release", "done", "low", None, 100)
            .unwrap();
        let t_todo_high = db
            .save_task(None, "Review PR", "todo", "high", Some("2026-12-10"), 200)
            .unwrap();
        let t_prog = db
            .save_task(None, "Build ActionPanel", "in_progress", "urgent", None, 300)
            .unwrap();
        let t_untitled = db
            .save_task(None, "   ", "invalid", "invalid", Some("  "), 400)
            .unwrap();

        assert_eq!(t_untitled.title, "Untitled Task");
        assert_eq!(t_untitled.status, "todo");
        assert_eq!(t_untitled.priority, "none");
        assert_eq!(t_untitled.due_date, None);

        // Ordered by status (in_progress -> todo -> done) and priority (urgent -> high -> none)
        let all = db.list_tasks("").unwrap();
        assert_eq!(all.len(), 4);
        assert_eq!(all[0].id, t_prog.id);
        assert_eq!(all[1].id, t_todo_high.id);
        assert_eq!(all[2].id, t_untitled.id);
        assert_eq!(all[3].id, t_done.id);

        // Filter by title, status (with space), and priority
        let by_status = db.list_tasks("in progress").unwrap();
        assert_eq!(by_status.len(), 1);
        assert_eq!(by_status[0].id, t_prog.id);

        let by_prio = db.list_tasks("high").unwrap();
        assert_eq!(by_prio.len(), 1);
        assert_eq!(by_prio[0].id, t_todo_high.id);

        // Update existing task preserves created_at
        let updated = db
            .save_task(
                Some(&t_todo_high.id),
                "Review PR #42",
                "in_progress",
                "urgent",
                Some("2026-12-12"),
                500,
            )
            .unwrap();
        assert_eq!(updated.id, t_todo_high.id);
        assert_eq!(updated.created_at, 200);
        assert_eq!(updated.updated_at, 500);
        assert_eq!(updated.status, "in_progress");

        db.delete_task(&t_done.id).unwrap();
        assert_eq!(db.list_tasks("").unwrap().len(), 3);
    }

    #[test]
    fn quicklinks_crud_and_url_validation() {
        let db = Database::open_in_memory().unwrap();
        // Reject invalid URL scheme
        assert!(db
            .save_quicklink(None, "Bad Link", "javascript:alert(1)", 100)
            .is_err());

        let q1 = db
            .save_quicklink(None, "GitHub", "https://github.com", 100)
            .unwrap();
        let q2 = db
            .save_quicklink(None, "  ", "http://localhost:3000", 200)
            .unwrap();
        assert_eq!(q2.name, "Quicklink");

        let list = db.list_quicklinks().unwrap();
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].id, q2.id);

        let updated = db
            .save_quicklink(Some(&q1.id), "GitHub Home", "https://github.com/explore", 300)
            .unwrap();
        assert_eq!(updated.id, q1.id);
        assert_eq!(updated.name, "GitHub Home");
        assert_eq!(updated.url, "https://github.com/explore");

        let loaded = db.get_quicklink_by_id(&q1.id).unwrap().unwrap();
        assert_eq!(loaded.name, "GitHub Home");

        db.delete_quicklink(&q2.id).unwrap();
        let remaining = db.list_quicklinks().unwrap();
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].id, q1.id);
    }

    #[test]
    fn persists_and_clears_pinned_commands_and_quicklinks() {
        let db = Database::open_in_memory().unwrap();
        assert!(db.load_pinned_items().unwrap().is_empty());

        let ql = db
            .save_quicklink(None, "Docs", "https://tauri.app", 100)
            .unwrap();
        let ql_id = format!("quicklink:{}", ql.id);

        db.set_app_pinned("builtin:clipboard-history", true)
            .unwrap();
        db.set_app_pinned(&ql_id, true).unwrap();

        let pinned = db.load_pinned_items().unwrap();
        assert!(pinned.contains("builtin:clipboard-history"));
        assert!(pinned.contains(&ql_id));

        db.set_app_pinned("builtin:clipboard-history", false)
            .unwrap();
        let pinned_after_unpin = db.load_pinned_items().unwrap();
        assert!(!pinned_after_unpin.contains("builtin:clipboard-history"));
        assert!(pinned_after_unpin.contains(&ql_id));

        db.delete_quicklink(&ql.id).unwrap();
        assert!(!db.load_pinned_items().unwrap().contains(&ql_id));
    }

    #[test]
    fn migrates_legacy_auto_start_break_and_defaults_fresh_auto_cycle_true() {
        let fresh = Database::open_in_memory().unwrap();
        let fresh_loaded = fresh.load_settings().unwrap();
        assert!(fresh_loaded.auto_cycle);
        assert_eq!(fresh_loaded.focus_layout, "sidebar");
        assert_eq!(fresh_loaded.active_focus_cycle_id, "deep-work");

        let legacy_false_db = Database::open_in_memory().unwrap();
        {
            let conn = legacy_false_db.conn.lock().unwrap();
            conn.execute(
                "INSERT INTO settings (key, value_json, updated_at) VALUES ('focus.auto_start_break', 'false', 100)",
                [],
            )
            .unwrap();
        }
        let legacy_false = legacy_false_db.load_settings().unwrap();
        assert!(!legacy_false.auto_cycle);
        assert!(!legacy_false.auto_start_break);

        let legacy_true_db = Database::open_in_memory().unwrap();
        {
            let conn = legacy_true_db.conn.lock().unwrap();
            conn.execute(
                "INSERT INTO settings (key, value_json, updated_at) VALUES ('focus.auto_start_break', 'true', 100)",
                [],
            )
            .unwrap();
        }
        let legacy_true = legacy_true_db.load_settings().unwrap();
        assert!(legacy_true.auto_cycle);
        assert!(legacy_true.auto_start_break);

        // Explicit focus.auto_cycle wins over legacy key regardless of row order
        let explicit_db = Database::open_in_memory().unwrap();
        {
            let conn = explicit_db.conn.lock().unwrap();
            conn.execute(
                "INSERT INTO settings (key, value_json, updated_at) VALUES ('focus.auto_cycle', 'false', 100)",
                [],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO settings (key, value_json, updated_at) VALUES ('focus.auto_start_break', 'true', 100)",
                [],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO settings (key, value_json, updated_at) VALUES ('focus.layout', '\"invalid\"', 100)",
                [],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO settings (key, value_json, updated_at) VALUES ('focus.active_cycle_id', '\"   \"', 100)",
                [],
            )
            .unwrap();
        }
        let explicit_loaded = explicit_db.load_settings().unwrap();
        assert!(!explicit_loaded.auto_cycle);
        assert!(explicit_loaded.auto_start_break);
        assert_eq!(explicit_loaded.focus_layout, "sidebar");
        assert_eq!(explicit_loaded.active_focus_cycle_id, "deep-work");
    }

    #[test]
    fn focus_cycles_crud_protects_builtins_and_validates_bounds() {
        let db = Database::open_in_memory().unwrap();
        let initial = db.list_focus_cycles().unwrap();
        assert_eq!(initial.len(), 3);
        assert_eq!(initial[0].id, "deep-work");
        assert_eq!(initial[1].id, "pomodoro");
        assert_eq!(initial[2].id, "sprint");
        assert!(initial.iter().all(|c| c.is_builtin));

        assert_eq!(db.get_focus_cycle("pomodoro").unwrap().unwrap().focus_mins, 25);
        assert!(db.get_focus_cycle("missing").unwrap().is_none());

        for builtin_id in ["deep-work", "pomodoro", "sprint"] {
            assert!(db
                .save_focus_cycle(Some(builtin_id), "Hijack", 30, 5, 15, 4, 100)
                .is_err());
            assert!(db.delete_focus_cycle(builtin_id).is_err());
        }

        assert!(db.save_focus_cycle(None, "   ", 30, 5, 15, 4, 100).is_err());
        assert!(db
            .save_focus_cycle(None, &"x".repeat(41), 30, 5, 15, 4, 100)
            .is_err());
        assert!(db.save_focus_cycle(None, "Bad", 0, 5, 15, 4, 100).is_err());
        assert!(db.save_focus_cycle(None, "Bad", 181, 5, 15, 4, 100).is_err());
        assert!(db.save_focus_cycle(None, "Bad", 30, 0, 15, 4, 100).is_err());
        assert!(db.save_focus_cycle(None, "Bad", 30, 61, 15, 4, 100).is_err());
        assert!(db.save_focus_cycle(None, "Bad", 30, 5, 0, 4, 100).is_err());
        assert!(db.save_focus_cycle(None, "Bad", 30, 5, 121, 4, 100).is_err());
        assert!(db.save_focus_cycle(None, "Bad", 30, 5, 15, 0, 100).is_err());
        assert!(db.save_focus_cycle(None, "Bad", 30, 5, 15, 13, 100).is_err());

        let c1 = db
            .save_focus_cycle(None, "  Writing Block  ", 45, 7, 20, 3, 100)
            .unwrap();
        assert!(!c1.id.is_empty());
        assert!(!c1.is_builtin);
        assert_eq!(c1.name, "Writing Block");
        assert_eq!(c1.created_at, 100);
        assert_eq!(c1.updated_at, 100);

        let c2 = db
            .save_focus_cycle(Some("   "), "Code Review", 20, 4, 12, 2, 200)
            .unwrap();
        assert!(!c2.id.is_empty());
        assert_ne!(c2.id, c1.id);

        let listed = db.list_focus_cycles().unwrap();
        assert_eq!(listed.len(), 5);
        assert_eq!(listed[3].id, c2.id);
        assert_eq!(listed[4].id, c1.id);

        let updated = db
            .save_focus_cycle(Some(&c1.id), "Deep Writing", 60, 10, 25, 4, 300)
            .unwrap();
        assert_eq!(updated.id, c1.id);
        assert_eq!(updated.name, "Deep Writing");
        assert_eq!(updated.focus_mins, 60);
        assert_eq!(updated.created_at, 100);
        assert_eq!(updated.updated_at, 300);

        let reordered = db.list_focus_cycles().unwrap();
        assert_eq!(reordered[3].id, c1.id);
        assert_eq!(reordered[4].id, c2.id);

        assert!(db.delete_focus_cycle(&c2.id).unwrap());
        assert!(!db.delete_focus_cycle(&c2.id).unwrap());
        assert!(db.get_focus_cycle(&c2.id).unwrap().is_none());
        assert_eq!(db.list_focus_cycles().unwrap().len(), 4);
    }
}
