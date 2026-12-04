# Spesifikasi Arsitektur Clean-Room (`rea-raycast`)

Dokumen ini menerjemahkan hasil observasi REA atas arsitektur Raycast for Windows ke desain aplikasi baru berbasis **Tauri v2 (Rust + React/TypeScript)** untuk tiga fitur MVP.

---

## 1. Perbandingan Arsitektur Asli vs Desain Target (`rea-raycast`)

| Komponen | Raycast Windows (Terobservasi via REA) | Desain Baru `rea-raycast` (Tauri v2) |
| :--- | :--- | :--- |
| **Desktop Shell & UI Host** | .NET 10 WPF (`Raycast.dll`, `Wpf.Ui`) + `WebView2` (`ev_2decfd68...`) | **Tauri v2** (WebView2 native Windows + Rust core, tanpa runtime Node/CLR terpisah) |
| **Native OS Layer** | P/Invoke `USER32`/`SHELL32`/`dwmapi` + `native.dll` Rust UniFFI (`ev_c8265c36...`) | Crate **`windows` (Win32 API)** langsung di dalam Rust backend Tauri (`src-tauri`) |
| **Backend & Services** | Node.js `index.mjs` + native `.node` addons (Rust `calculator-rs`, `indexer`) (`ev_e95b9521...`, `ev_b8a2651a...`) | Modul layanan Rust native langsung (`app_indexer`, `frecency`, `calculator`, `clipboard`) + Tauri IPC `invoke` |
| **Frontend UI** | Web bundle (React + Rolldown/Vite) di WebView2 (`ev_aaf3da57...`) | **React 19 + TypeScript + Vite** (desain UI orisinal milik kita, bebas aset proprietary) |
| **Penyimpanan Lokal** | File `.db` terenkripsi (format internal unknown) | **SQLite (`rusqlite` + WAL mode)** lokal dengan skema bersih di `app_local_data_dir` |

---

## 2. Kontrak Perilaku per Subsistem MVP

### A. Window Launcher & Global Hotkey
Dari kontrak `USER32.dll` + `raycast_host`/`uiaccess` yang diamati di `ev_c8265c36...`:
1. **Frameless Overlay Always-on-Top:**
   - Jendela utama tidak memiliki title bar OS (`decorations: false`), `transparent: true`, `always_on_top: true`, `skip_taskbar: true`, dimulai tersembunyi (`visible: false`), dan dikendalikan melalui **System Tray** + **Global Hotkey** (default `Alt+Space`).
2. **Penempatan Multi-Monitor & DPI:**
   - Saat hotkey dipicu, ambil posisi kursor (`GetCursorPos` / monitor aktif via Tauri monitor API), lalu pusatkan jendela secara horizontal dan sedikit di atas tengah vertikal pada **work area monitor tempat kursor berada**.
3. **Focus Management & Blur Auto-Hide:**
   - Sebelum menampilkan launcher, catat HWND foreground window terakhir yang bukan milik aplikasi kita (`GetForegroundWindow`) agar aksi seperti *paste clipboard* dapat mengembalikan fokus ke target aplikasi sebelumnya.
   - Saat window launcher kehilangan fokus (`WindowEvent::Focused(false)`), sembunyikan overlay secara otomatis (kecuali saat Action Panel/dialog internal terbuka atau dalam jeda singkat transisi).
   - Menekan `Escape` saat berada di sub-halaman (mis. Clipboard History) kembali ke Root Search; menekan `Escape` di Root Search menyembunyikan launcher.

### B. App Search, Indexing & Frecency
Dari namespace `Raycast.Features.Applications.*` & `SHELL32.dll` (`ev_c8265c36...`):
1. **Multi-Source Windows Discovery (Background):**
   - **Start Menu Shortcuts (`.lnk`):** Pindai `%ProgramData%\Microsoft\Windows\Start Menu\Programs` dan `%APPDATA%\Microsoft\Windows\Start Menu\Programs`, lalu resolve target `.exe` / argumen / working directory melalui Windows Shell (`IShellLinkW`).
   - **Registry Installed Apps:** Baca `HKLM`/`HKCU` `Software\Microsoft\Windows\CurrentVersion\Uninstall` untuk aplikasi yang tidak membuat shortcut Start Menu standar (filter entri sistem/uninstaller).
   - **MSIX / Store Apps (Opsional ringan):** Pindai entri `shell:AppsFolder` / `Get-StartApps` untuk aplikasi UWP/MSIX (seperti Windows Terminal, Calculator, Settings).
2. **Fuzzy Matching & Frecency Ranking:**
   - Setiap query mencari kecocokan subsekuensi / prefix / token pada `name` dan `keywords`.
   - Skor akhir menggabungkan **Skor Kecocokan Teks** + **Skor Frecency** (`frecency = sum_decayed_hits` berdasarkan jumlah pemakaian dan waktu akses terakhir, mis. peluruhan eksponensial per hari) + bonus *Pinned*.
   - Saat query kosong, tampilkan daftar perintah built-in + aplikasi yang paling sering/baru dipakai.
3. **Peluncuran & Aksi Sekunder (`Ctrl+K`):**
   - `Enter`: Jalankan aplikasi via `ShellExecuteW` (atau `explorer.exe shell:AppsFolder\<AUMID>` untuk MSIX), catat hit ke tabel `frecency`, dan sembunyikan jendela.
   - Action Panel (`Ctrl+K`): *Open*, *Run as Administrator* (`runas`), *Open Containing Folder* (`explorer /select,...`), *Copy Path*, *Pin / Unpin*.

### C. Calculator & Unit / Time Converter
Dari `calculator-settings-view` (`ev_447fa3db...`) dan eksistensi `calculator-rs`:
1. **Evaluasi Inline Real-Time (Zero-Latency):**
   - Setiap perubahan query pada Root Search langsung mengevaluasi apakah input adalah ekspresi kalkulator/konversi (tanpa perlu menekan `Enter` atau berpindah mode).
   - Jika valid, tampilkan kartu hasil **Calculator Banner** di baris paling atas sebelum daftar aplikasi.
2. **Kemampuan Parser Pure-Rust:**
   - **Aritmetika & Persentase:** `+`, `-`, `*`, `/`, `^`, `%`, tanda kurung, fungsi (`sqrt`, `abs`, `round`, `floor`, `ceil`, `sin`, `cos`, `tan`, `log`, `ln`), konstanta (`pi`, `e`), serta ekspresi natural seperti `15% of 240`, `200 + 10%`, `500 - 20%`.
   - **Konversi Satuan:** Panjang (`mm`, `cm`, `m`, `km`, `in`, `ft`, `yd`, `mi`), Berat (`mg`, `g`, `kg`, `lb`, `oz`), Suhu (`c`, `f`, `k`), Data (`b`, `kb`, `mb`, `gb`, `tb`, `kib`, `mib`, `gib`), Waktu/Durasi (`ms`, `s`, `min`, `h`, `d`, `wk`), dan CSS (`rem` ↔ `px` dengan `remToPxRate` yang dapat dikonfigurasi seperti teramati pada `CalculatorSettingsView`).
   - **Konversi Warna:** Deteksi & konversi format `#hex` ↔ `rgb(...)` ↔ `hsl(...)`.
   - **Konversi Waktu & Zona Waktu:** `now in <tz/kota>`, `<HH:MM> <TZ1> to <TZ2>` (mis. `WIB`, `WITA`, `WIT`, `UTC`, `PST`, `EST`, `JST`, `Tokyo`, `London`), serta selisih tanggal (`days until YYYY-MM-DD`).
3. **Aksi Cepat:** Menekan `Enter` pada hasil kalkulator menyalin nilai hasil ke clipboard dan menampilkan umpan balik singkat sebelum menyembunyikan launcher.

### D. Clipboard History
Dari `AddClipboardFormatListener` (`ev_c8265c36...`) dan `ClipboardHistorySettingsView` (`ev_daff35d0...`):
1. **Listener Berbasis Event (Tanpa Polling):**
   - Thread latar belakang khusus di Rust membuat hidden message-only window (`HWND_MESSAGE`) dan memanggil `AddClipboardFormatListener(hwnd)` untuk menerima `WM_CLIPBOARDUPDATE`.
2. **Penangkapan Metadata & Deduplikasi:**
   - Saat clipboard berubah: baca teks (`CF_UNICODETEXT`), hitung `sha256` konten, cek apakah aplikasi foreground saat ini masuk daftar `excluded_apps` (mis. password manager), lalu simpan/perbarui timestamp jika hash sudah ada (*move-to-top deduplication*).
   - Catat nama proses/aplikasi asal (`GetForegroundWindow` → `GetWindowThreadProcessId` → `QueryFullProcessImageNameW`), panjang karakter, dan tipe konten (`text`, `link`, `color`, `code`).
3. **Retensi & Prune Otomatis:**
   - Mendukung opsi durasi retensi (`5m`, `1h`, `1d`, `1w`, `1m`, `3m`, `unlimited`) sebagaimana ditemukan di `ClipboardHistorySettingsView`, plus pembersihan berkala item kedaluwarsa (kecuali item yang di-`pin`).
4. **Tampilan Split-Pane & Paste-Back:**
   - Daftar item di sisi kiri (ikon tipe, cuplikan teks 1–2 baris, aplikasi asal, waktu relatif) dan pratinjau penuh + metadata di sisi kanan.
   - `Enter` menyalin item terpilih ke clipboard (menandai flag internal agar listener tidak menganggapnya entri baru duplikat) dan menyembunyikan launcher (dengan opsi aksi *Paste to Active App* via simulasi `Ctrl+V` setelah mengembalikan fokus ke `last_foreground_hwnd`).
