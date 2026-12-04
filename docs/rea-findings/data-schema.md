# Desain Skema Data Lokal (`rea-raycast`)

Karena file `.db` milik instalasi Raycast tidak terbaca sebagai SQLite polos oleh `inspect_sqlite_database` (*"file is not a database"*, tercatat di [evidence-ledger.md](file:///d:/01%20Projects/rea-raycast/docs/rea-findings/evidence-ledger.md)), skema di bawah ini merupakan **desain baru clean-room** untuk database SQLite lokal aplikasi `rea-raycast` (`rea_raycast.db` dalam mode `WAL`).

---

## Diagram Entitas

```mermaid
erDiagram
    APPS {
        TEXT id PK
        TEXT name
        TEXT exec_path
        TEXT launch_target
        TEXT launch_args
        TEXT source_kind
        TEXT keywords
        INTEGER is_pinned
        INTEGER updated_at
    }
    FRECENCY {
        TEXT item_id PK
        TEXT item_kind
        INTEGER hit_count
        REAL score
        INTEGER last_used_at
    }
    CLIPBOARD_ITEMS {
        TEXT id PK
        TEXT content_hash UK
        TEXT content_type
        TEXT text_content
        TEXT preview_text
        INTEGER char_count
        TEXT source_app_name
        TEXT source_app_path
        INTEGER is_pinned
        INTEGER created_at
        INTEGER last_copied_at
    }
    SETTINGS {
        TEXT key PK
        TEXT value_json
        INTEGER updated_at
    }
    APPS ||--o| FRECENCY : "ranked_by"
```

---

## DDL SQLite

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- 1. Indeks Aplikasi & Perintah
CREATE TABLE IF NOT EXISTS apps (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    exec_path TEXT NOT NULL,
    launch_target TEXT NOT NULL,
    launch_args TEXT,
    working_dir TEXT,
    source_kind TEXT NOT NULL, -- 'start_menu_lnk' | 'registry' | 'appx' | 'builtin'
    keywords TEXT NOT NULL DEFAULT '',
    is_pinned INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_apps_name ON apps(name COLLATE NOCASE);

-- 2. Tabel Frecency (Peluruhan berbasis waktu + frekuensi)
CREATE TABLE IF NOT EXISTS frecency (
    item_id TEXT PRIMARY KEY,
    item_kind TEXT NOT NULL,   -- 'app' | 'command'
    hit_count INTEGER NOT NULL DEFAULT 0,
    score REAL NOT NULL DEFAULT 0.0,
    last_used_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_frecency_score ON frecency(score DESC, last_used_at DESC);

-- 3. Riwayat Clipboard
CREATE TABLE IF NOT EXISTS clipboard_items (
    id TEXT PRIMARY KEY,
    content_hash TEXT NOT NULL UNIQUE,
    content_type TEXT NOT NULL, -- 'text' | 'link' | 'color'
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

-- 4. Pengaturan Aplikasi (Key-Value JSON)
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);
```

---

## Daftar Kunci `settings` Awal

| Key | Tipe / Nilai Default | Keterangan |
| :--- | :--- | :--- |
| `launcher.hotkey` | `"Alt+Space"` | Global shortcut toggle overlay launcher |
| `clipboard.retention` | `"P1M"` | Opsi: `"5m"`, `"60m"`, `"P1D"`, `"P1W"`, `"P1M"`, `"P3M"`, `"unlimited"` |
| `clipboard.excluded_apps` | `["1Password.exe", "Bitwarden.exe", "KeePassXC.exe"]` | Nama executable yang dikecualikan dari perekaman clipboard |
| `calculator.rem_to_px` | `16` | Rasio konversi `rem` ↔ `px` |
| `calculator.color_detection` | `true` | Aktifkan konversi warna hex/rgb/hsl di kalkulator |
