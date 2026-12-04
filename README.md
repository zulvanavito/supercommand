<p align="center">
  <img src="src-tauri/icons/128x128.png" alt="Super Command Logo" width="88" />
</p>

<h1 align="center">Super Command</h1>

<p align="center">
  <strong>Super Command</strong> (<code>v0.1.0</code>) adalah aplikasi <em>command palette</em> dan <em>productivity launcher</em> desktop untuk Windows yang ringan dan cepat. Dibangun dengan <strong>Tauri v2</strong>, <strong>React 19 + TypeScript</strong>, <strong>Rust</strong>, <strong>Win32 API</strong>, dan <strong>SQLite</strong>.
</p>

---

## Fitur Utama

### 1. Command Palette & App Launcher
- **Pencarian Fuzzy & Frecency**: Mengindeks aplikasi dari Start Menu (`.lnk`), `AppsFolder`, dan Registry `Uninstall`, lengkap dengan ekstraksi ikon asli Windows serta peringkat *frecency* berbasis frekuensi dan waktu akses.
- **Alias Bawaan & Alias Kustom**: Akses fitur langsung dengan alias singkat atau tetapkan alias kustom pada aplikasi/perintah melalui `Ctrl+K`.
- **Mode Tampilan Awal & Web Fallback**: Mendukung mode tampilan awal saat kotak pencarian kosong (`Search Box Only`, `Compact / Favorites Only`, `Favorites + 5 Suggestions`, `Favorites + 10 Suggestions`, `All Suggestions`) serta *fallback* pencarian web (*Google*, *DuckDuckGo*, *GitHub*).

### 2. Kalkulator, Konversi & Dev Utilities Inline
Evaluasi langsung di Root Search tanpa perlu membuka jendela tambahan:
- **Aritmetika & Persentase Natural**: `1250 * 0.15`, `15% of 240`, `200 + 10%`.
- **Konversi Mata Uang**: `100 usd to idr`, `500 usd in eur` dengan sinkronisasi kurs via `open.er-api.com` serta fallback kurs offline tersimpan di SQLite.
- **Satuan & CSS**: Konversi satuan panjang/suhu/data serta `rem` ↔ `px` (basis `remToPx` dapat diatur).
- **Warna & Zona Waktu**: Konversi `#hex` ↔ `rgb()` ↔ `hsl()`, serta zona waktu & tanggal (`now in Tokyo`, `15:00 WIB to UTC`, `days until YYYY-MM-DD`).
- **Developer Utilities**:
  - `pw`, `pw <panjang>`, `pw <panjang> nosym` — generator password acak aman dengan indikator kekuatan.
  - `uuid` — generator UUID v4.
  - `b64 <teks>` / `b64d <base64>` — encode/decode Base64.
  - `urlenc <teks>` / `urldec <teks>` — encode/decode URL.
  - `sha256 <teks>` — hash SHA-256 hex.
- Tekan `Enter` untuk menyalin hasil, atau `Ctrl+Enter` untuk langsung menempel (*auto-paste*) ke jendela aplikasi aktif sebelumnya.

### 3. Clipboard History (`cb` / `Ctrl+Shift+V`)
- Pemantauan clipboard Windows *real-time* melalui listener Win32 (`WM_CLIPBOARDUPDATE`) untuk **teks**, **tautan**, **email**, **warna**, **gambar/screenshot** (`CF_BITMAP` / `CF_DIB`), dan **file Explorer** (`CF_HDROP`).
- Filter berdasarkan tipe item, pengelompokan tanggal (`Pinned`, `Today`, `Yesterday`, `Older`), pratinjau kartu warna/gambar/daftar file, pengecualian aplikasi sensitif (seperti `1Password.exe`, `Bitwarden.exe`, `KeePassXC.exe`), dan pengaturan masa simpan otomatis.

### 4. Quick Tasks (`tk`), Quick Notes (`qn`) & Snippets (`sn`)
- **Quick Tasks**: Daftar tugas pribadi dengan pengelompokan status (`In Progress`, `Todo`, `Done`), prioritas (`Urgent`, `High`, `Medium`, `Low`), *due date*, filter cepat, serta ubah status/prioritas lewat **Action Panel** (`Ctrl+K`).
- **Quick Notes**: Catatan *split-pane* dengan *auto-save*, fitur *pin*, pencarian, serta opsi copy atau paste cepat ke aplikasi aktif.
- **Snippets / Text Expander**: Template teks reusable dengan `keyword` dan ekspansi placeholder otomatis untuk `{date}`, `{time}`, `{datetime}`, dan `{clipboard}` saat disalin atau ditempel (`Ctrl+Enter`).

### 5. Focus Timer (`ft`) & Quick Reminders (`timer` / `remind`)
- **Focus Timer (Pomodoro)**: Tampilan 2 kolom dengan *Circular SVG Progress Ring*, mode `Focus`, `Short Break`, dan `Long Break`, chip durasi cepat (`15m`, `25m`, `45m`, `60m`) maupun custom `1–240` menit, memori durasi fokus terakhir, opsi *Auto-start Break*, target harian, dan statistik 7 hari + *streak*.
- **Quick Reminders**: Buat pengingat langsung dari Root Search (mis. `timer 10m matikan kompor`, `remind 15m standup`, `timer 45s`) dengan *countdown pill* aktif dan notifikasi pop-up + bunyi saat waktu habis.

### 6. Utilitas Jendela, Proses & Sistem
- **Switch Running Window (`sw`)**: Daftar semua jendela aplikasi top-level yang sedang terbuka (termasuk status `Minimized`) untuk langsung difokuskan kembali.
- **Kill Running App (`kill`)**: Pantau proses berjalan dan hentikan proses yang bermasalah secara aman (melindungi proses kritis Windows).
- **System Info (`sys`)**: Ringkasan cepat CPU usage, RAM, kapasitas Disk, status Baterai, dan Local IP dengan aksi salin per metrik.
- **Window Management & System Commands**: Atur tata letak jendela aktif (`Left Half`, `Right Half`, `Maximize`, `Center`), plus kontrol cepat seperti `Lock`, `Mute`, `Dark Mode`, `Empty Recycle Bin`, `Restart`, dan `Shut Down` (dengan dialog konfirmasi untuk aksi destruktif).

### 7. Search Files (`ff`), Emoji Picker (`em`) & Color Picker (`cp`)
- **Search Files**: Pencarian file cepat di folder profil (`Desktop`, `Documents`, `Downloads`) dan folder kustom, filter kategori (`Images`, `Videos`, `Documents`, `Folders`), pratinjau gambar dan isi file teks/kode, serta *Open* / *Show in Explorer*.
- **Emoji & Symbols**: Grid 8-kolom per kategori dengan riwayat *Frequently Used* dan paste langsung ke aplikasi aktif.
- **Screen Color Picker**: Ambil warna langsung dari piksel layar, salin otomatis sesuai format bawaan (`HEX`, `HEX Lowercase`, `RGB`, `HSL`), dan simpan riwayat 20 warna terakhir secara permanen.

### 8. Kustomisasi Tema, Tipografi & Pusat Bantuan
- **Settings → Appearance & General**:
  - **7 Preset Accent Color**: **Lagoon** (`#00b4d8`, default), **Ocean**, **Indigo**, **Emerald**, **Amber**, **Coral**, dan **Violet**, plus *color picker* & input HEX kustom.
  - **5 Preset Background Theme**: **Charcoal** (`#191919`, default), **Dark Lagoon** (`#070d1f`), **OLED Black** (`#0c0c0e`), **Slate** (`#111827`), dan **Warm Mocha** (`#1c1917`), plus *color picker* & input HEX kustom dengan *auto-derivation* otomatis untuk warna permukaan, border, dan kontras teks terang/gelap.
  - **Tipografi & Kepadatan UI**: Pilihan *Font Family*, *Font Size* (`13–16 px`), *Monospace Font*, serta *UI Density* (`Comfortable` / `Compact`).
  - **Interactive Hotkey Recorder**: Rekam shortcut global dan Clipboard History langsung lewat penekanan kombinasi tombol.
- **Pusat Bantuan (`help`)**: Panduan fitur lengkap berbahasa Indonesia dengan pencarian topik lintas kategori dan pintasan `Alt+1–6`.

---

## Pintasan & Alias Bawaan

### Pintasan Keyboard
| Pintasan | Fungsi |
| :--- | :--- |
| `Alt+Space` | Membuka/menutup launcher (dapat diubah di Settings) |
| `Ctrl+Shift+V` | Membuka langsung **Clipboard History** (dapat diubah di Settings) |
| `Ctrl+K` | Membuka **Action Panel** (termasuk *Set/Edit Alias*) |
| `Enter` / `Ctrl+Enter` | Menjalankan/menyalin item; menempel langsung pada Kalkulator, Snippets, Notes, dan Emoji |
| `Esc` | Menutup dialog/panel, kembali ke Root Search, atau menyembunyikan launcher |

### Alias Bawaan
| Alias | Fitur | Alias | Fitur |
| :--- | :--- | :--- | :--- |
| `cb` | Clipboard History | `sw` | Switch Running Window |
| `tk` | Quick Tasks | `kill` | Kill Running App |
| `qn` | Quick Notes | `sys` | System Info |
| `sn` | Snippets / Text Expander | `set` | Launcher Settings |
| `ft` | Focus Timer | `help` | Bantuan & Panduan Fitur |
| `cp` | Screen Color Picker | `wl` / `wr` | Window Left Half / Right Half |
| `ff` | Search Files | `wm` / `wc` | Window Maximize / Center |
| `em` | Search Emoji & Symbols | `mute` / `dark` | Toggle Mute / Windows Dark Mode |

---

## Tech Stack

| Layer | Teknologi |
| :--- | :--- |
| Desktop Runtime | **Tauri v2** (`tauri`, `tauri-plugin-global-shortcut`, system tray) |
| Frontend | **React 19**, **TypeScript 5.7**, **Vite 7**, **Lucide React** |
| Backend & OS Integration | **Rust** (edition 2021), **Win32 API** via crate `windows` `0.58` |
| Database | **SQLite** mode WAL (`rusqlite` bundled) |
| Utilitas Backend | `chrono`, `chrono-tz`, `sha2`, `uuid`, `base64`, `png` |
| Pengujian | **Vitest** + **Testing Library** (frontend), **Cargo test** (backend Rust) |

---

## Struktur Proyek

```text
super-command/
├── package.json
├── vite.config.ts
├── tsconfig.json
├── AGENTS.md
├── docs/
├── src/
│   ├── App.tsx
│   ├── App.test.tsx
│   ├── main.tsx
│   ├── styles.css
│   ├── theme.ts                 # Preset Accent & Background + auto-derivation CSS tokens
│   ├── types.ts
│   ├── api/
│   ├── components/
│   │   ├── ActionPanel.tsx
│   │   ├── CalculatorBanner.tsx
│   │   ├── CommandPalette.tsx
│   │   ├── CustomSelect.tsx
│   │   ├── EmptyState.tsx
│   │   └── SuperCommandLogo.tsx
│   ├── data/
│   │   ├── emojis.ts
│   │   └── helpTopics.ts
│   ├── test/
│   └── views/
│       ├── ClipboardView.tsx
│       ├── ColorPickerView.tsx
│       ├── EmojiView.tsx
│       ├── FileSearchView.tsx
│       ├── FocusView.tsx
│       ├── HelpView.tsx
│       ├── NotesView.tsx
│       ├── ProcessView.tsx
│       ├── SettingsView.tsx
│       ├── SnippetsView.tsx
│       ├── SystemInfoView.tsx
│       ├── TasksView.tsx
│       └── WindowSwitcherView.tsx
└── src-tauri/
    ├── Cargo.toml
    ├── tauri.conf.json
    └── src/
        ├── lib.rs               # Command IPC Tauri, tray icon, global hotkeys, background tickers
        ├── main.rs
        ├── models.rs            # Struct DTO & AppSettings
        ├── db/                  # Migrasi SQLite & query CRUD
        └── services/
            ├── app_icon.rs
            ├── app_indexer.rs
            ├── calculator.rs
            ├── clipboard.rs
            ├── color_picker.rs
            ├── file_search.rs
            ├── focus_timer.rs
            ├── frecency.rs
            ├── launcher.rs
            ├── mod.rs
            ├── process_manager.rs
            ├── reminders.rs
            ├── snippets.rs
            ├── system_info.rs
            └── win32_focus.rs
```

---

## Pengembangan, Pengujian & Build Installer

### Prasyarat (Windows 10/11)
- **Node.js** & **pnpm**
- **Rust** (`rustup` / `cargo`)
- **Microsoft Visual Studio C++ Build Tools** (MSVC linker untuk kompilasi Rust di Windows)
- **WebView2 Runtime** (umumnya sudah terpasang bawaan di Windows 10/11)

### Perintah Pengembangan & Pengujian

```powershell
# Install dependensi frontend
pnpm install

# Jalankan aplikasi dalam mode development
pnpm tauri dev

# Typecheck & unit/UI test frontend
pnpm typecheck
pnpm test
pnpm build

# Jalankan unit test backend Rust
cargo test --offline --manifest-path src-tauri/Cargo.toml
```

### Build Installer Windows (`.exe` / `.msi`)

> **Catatan (`AGENTS.md`):** Sebelum melakukan rebuild saat ada instansi `super-command.exe` yang aktif, hanya hentikan proses yang berasal dari direktori proyek (`D:\01 Projects\rea-raycast\*`) agar tidak mematikan aplikasi terpasang yang sedang berjalan.

```powershell
pnpm tauri build
```

Hasil build akan tersedia di:
- **NSIS Installer (`.exe`)**: `src-tauri/target/release/bundle/nsis/Super Command_0.1.0_x64-setup.exe`
- **WiX Installer (`.msi`)**: `src-tauri/target/release/bundle/msi/Super Command_0.1.0_x64_en-US.msi`
