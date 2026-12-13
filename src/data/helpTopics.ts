export type HelpCategoryId =
  | "quickstart"
  | "calculator"
  | "clipboard-notes"
  | "focus-color"
  | "files-emoji-process"
  | "window-system-settings";

export interface HelpShortcut {
  keys: string[];
  label: string;
}

export interface HelpCard {
  id: string;
  title: string;
  summary: string;
  steps?: string[];
  examples?: Array<{ query: string; result: string }>;
  shortcuts?: HelpShortcut[];
  howItWorks?: string;
}

export interface HelpCategory {
  id: HelpCategoryId;
  label: string;
  subtitle: string;
  cards: HelpCard[];
}

export const HELP_CATEGORIES: HelpCategory[] = [
  {
    id: "quickstart",
    label: "Mulai Cepat & Alias",
    subtitle: "Navigasi Root Search, pin aplikasi, mode minimalis, dan alias cepat",
    cards: [
      {
        id: "launcher-basics",
        title: "Menggunakan Root Search",
        summary:
          "Tekan hotkey global untuk memanggil launcher di monitor tempat kursor berada, lalu ketik nama aplikasi, perintah, atau ekspresi.",
        steps: [
          "Tekan Alt+Space (atau shortcut kustom) untuk menampilkan atau menyembunyikan launcher.",
          "Gunakan Panah Atas/Bawah atau mouse untuk memilih item, lalu tekan Enter untuk menjalankan.",
          "Tekan Ctrl+K pada item terpilih untuk membuka Action Panel (Run as Administrator, Open Containing Folder, Copy Path, Pin to Top, atau Set Alias).",
          "Di Launcher Settings → Appearance → Home Screen Items, Anda bisa memilih Search Box Only (Minimal) agar saat kosong hanya muncul kotak teks (jendela menyusut otomatis hingga Anda mulai mengetik).",
        ],
        shortcuts: [
          { keys: ["Alt", "Space"], label: "Buka / tutup launcher" },
          { keys: ["Ctrl", "K"], label: "Buka Action Panel" },
          { keys: ["Enter"], label: "Jalankan item terpilih" },
          { keys: ["Esc"], label: "Hapus query / tutup jendela" },
        ],
        howItWorks:
          "Peringkat hasil menggabungkan kecocokan fuzzy nama/kata kunci dengan skor frecency yang meluruh seiring waktu, plus bonus untuk item yang di-Pin agar aplikasi favorit selalu di atas.",
      },
      {
        id: "aliases",
        title: "Alias Bawaan & Alias Kustom",
        summary:
          "Ketik alias singkat (1–4 huruf) untuk langsung menempatkan aplikasi atau perintah di peringkat #1 tanpa mengetik nama panjang.",
        examples: [
          { query: "cb", result: "Clipboard History" },
          { query: "qn / sn / tk / ft / cp", result: "Quick Notes / Snippets / Quick Tasks / Focus Timer / Color Picker" },
          { query: "ff / em / kill", result: "Search Files / Search Emoji & Symbols / Kill Running App" },
          { query: "sw / set / help", result: "Switch Running Window / Launcher Settings / Bantuan" },
          { query: "sys", result: "System Info (CPU, RAM, Disk, Battery, Local IP)" },
          { query: "mute / dark", result: "System: Toggle Mute / Toggle Dark / Light Mode" },
          { query: "wl / wr / wm / wc", result: "Window: Left / Right Half / Maximize / Center" },
        ],
        steps: [
          "Pilih aplikasi atau command apa pun di Root Search lalu tekan Ctrl+K.",
          "Pilih Set Alias (atau Edit Alias), ketik kata kunci singkat (maks 24 karakter, tanpa spasi), lalu tekan Save Alias.",
          "Kosongkan kolom alias dan simpan untuk menghapus alias (atau menonaktifkan alias bawaan pada perintah tersebut).",
        ],
        howItWorks:
          "Alias kustom disimpan di SQLite (settings key launcher.aliases) secara unik per item dan diberi bobot cocok persis tertinggi sehingga mengalahkan pencarian biasa.",
      },
      {
        id: "inline-args-quicklinks",
        title: "Inline Command Arguments & Quicklinks",
        summary:
          "Isi argumen perintah langsung di search bar menggunakan pill interaktif tanpa membuka form penuh, serta simpan tautan web cepat (Quicklinks).",
        examples: [
          { query: "Create Task", result: "[Title*] [Due / Priority] → tambah ke Quick Tasks" },
          { query: "Create Quick Note", result: "[Note content*] → simpan instan ke Quick Notes" },
          { query: "Create Snippet", result: "[Name*] [Keyword*] [Content*] → simpan snippet" },
          { query: "Set Quick Reminder", result: "[Duration*] [Message] → mulai timer cepat" },
          { query: "Create Quicklink", result: "[Name*] [URL*] → akses tautan langsung di Root Search" },
        ],
        steps: [
          "Sorot salah satu perintah berargumen di Root Search, lalu tekan Tab untuk langsung masuk ke pill argumen pertama.",
          "Gunakan Tab / Shift+Tab untuk berpindah antar pill, Backspace pada pill kosong untuk mundur, lalu tekan Enter untuk validasi & eksekusi.",
          "Quicklink yang tersimpan otomatis muncul di Root Search (mendukung alias kustom & hapus lewat Ctrl+K → Delete Quicklink).",
        ],
        shortcuts: [
          { keys: ["Tab"], label: "Masuk / lanjut ke pill argumen berikutnya" },
          { keys: ["Shift", "Tab"], label: "Mundur ke pill sebelumnya atau kotak pencarian" },
          { keys: ["Enter"], label: "Validasi & jalankan perintah inline" },
        ],
      },
    ],
  },
  {
    id: "calculator",
    label: "Kalkulator & Konversi",
    subtitle: "Hitung instan di search bar dengan salin cepat atau Auto-Paste",
    cards: [
      {
        id: "calc-expressions",
        title: "Ekspresi yang Didukung",
        summary:
          "Cukup ketik ekspresi kalkulator, konversi, generator password, atau utilitas developer langsung di kotak pencarian Root Search; hasil tampil otomatis di banner atas tanpa menekan tombol tambahan.",
        examples: [
          { query: "69.000 * 5  |  69k x 5  |  1,5jt * 2", result: "Aritmetika dengan ribuan titik, koma desimal, & shorthand (k/rb/jt/m/b)" },
          { query: "69.000 * 5 + 11%  |  15% of 240", result: "Persentase relatif pajak/diskon & persentase natural" },
          { query: "12 km to mi  |  100 km/h to mph  |  24 px to rem", result: "Konversi panjang, berat, luas, volume, kecepatan, suhu, & CSS rem/px" },
          { query: "Rp 100.000 to usd  |  500 usd in idr", result: "Konversi mata uang (FX) dengan simbol/kode" },
          { query: "255 to hex  |  0xff to dec  |  42 to bin", result: "Konversi bilangan programmer (Hex / Bin / Oct / Dec)" },
          { query: "#3b82f6  |  rgb(59, 130, 246)", result: "Konversi warna HEX ↔ RGB ↔ HSL + pratinjau swatch" },
          { query: "now in Tokyo  |  15:00 WIB to UTC", result: "Zona waktu & hitung hari (days until YYYY-MM-DD)" },
          { query: "pw  |  pw 20  |  pw 16 nosym", result: "Generator password acak aman (CSPRNG) + indikator kekuatan" },
          { query: "uuid", result: "Buat UUID v4 acak baru" },
          { query: "b64 halo dunia  |  b64d aGFsbyBkdW5pYQ==", result: "Encode & decode Base64 instan" },
          { query: "urlenc a & b  |  urldec a%20%26%20b", result: "Encode & decode URL percent-encoding" },
          { query: "sha256 teks rahasia", result: "Hitung hash SHA-256 (64 karakter hex)" },
        ],
        howItWorks:
          "Default format angka mendukung pemisah ribuan titik (ID: 1.000,50) dan dapat diubah ke format US (1,000.50) di Settings → Calculator → Number Format. Tekan Ctrl+K untuk Copy Formatted, Copy Expression & Result, atau Continue Calculating. Kurs mata uang disinkronkan secara silent bila cache SQLite berumur > 6 jam.",
      },
      {
        id: "calc-paste",
        title: "Salin & Quick Auto-Paste",
        summary:
          "Salin hasil perhitungan atau langsung tempel ke aplikasi yang sedang Anda ketik sebelumnya.",
        shortcuts: [
          { keys: ["Enter"], label: "Salin hasil ke clipboard & tutup launcher" },
          { keys: ["Ctrl", "Enter"], label: "Auto-Paste langsung ke jendela aktif sebelumnya" },
          { keys: ["Ctrl", "K"], label: "Pilih Copy Result atau Paste to Active App" },
        ],
        howItWorks:
          "Saat launcher muncul, handle jendela aktif terakhir (HWND) disimpan oleh backend Win32. Menekan Ctrl+Enter menyembunyikan launcher, mengembalikan fokus ke jendela tersebut, lalu mengirim Ctrl+V via SendInput.",
      },
    ],
  },
  {
    id: "clipboard-notes",
    label: "Clipboard & Quick Notes",
    subtitle: "Riwayat salinan multi-format, catatan cepat split-pane, & template Snippets",
    cards: [
      {
        id: "clipboard-history",
        title: "Clipboard History",
        summary:
          "Menyimpan otomatis teks, tautan, email, kode warna, gambar/screenshot, hingga file yang disalin dari Windows Explorer.",
        steps: [
          "Buka lewat perintah Clipboard History (alias cb) atau tekan langsung hotkey Ctrl+Shift+V.",
          "Gunakan dropdown filter untuk menyaring tipe (All, Text, Images, Files, Links, Emails, Colors).",
          "Tekan Enter untuk langsung menempel ke aplikasi sebelumnya, atau Ctrl+K untuk Pin Item, Delete, maupun Clear Unpinned Items.",
        ],
        shortcuts: [
          { keys: ["Ctrl", "Shift", "V"], label: "Buka Clipboard History langsung" },
          { keys: ["Enter"], label: "Tempel item ke aplikasi sebelumnya" },
          { keys: ["Ctrl", "K"], label: "Pin / Hapus item riwayat" },
        ],
        howItWorks:
          "Berjalan pasif menggunakan event listener Win32 (AddClipboardFormatListener), otomatis melewati salinan dari aplikasi sensitif di daftar Excluded Applications, membatasi maks 25 gambar, dan memangkas item tak-terpin sesuai masa retensi.",
      },
      {
        id: "quick-notes",
        title: "Quick Notes",
        summary:
          "Catatan cepat bergaya split-pane (daftar catatan di kiri, editor di kanan) yang tersimpan permanen di SQLite.",
        steps: [
          "Buka Quick Notes (alias qn). Baris pertama catatan otomatis menjadi judul di daftar.",
          "Mulai mengetik langsung: perubahan tersimpan otomatis setelah jeda 300ms serta di-flush saat pindah catatan atau menutup tampilan.",
          "Tekan Tab di dalam editor untuk menyisipkan 2 spasi indentasi.",
        ],
        shortcuts: [
          { keys: ["Ctrl", "N"], label: "Buat catatan baru" },
          { keys: ["Ctrl", "Enter"], label: "Paste isi/teks terseleksi ke aplikasi sebelumnya" },
          { keys: ["Ctrl", "Shift", "C"], label: "Salin catatan ke clipboard" },
          { keys: ["Ctrl", "D"], label: "Hapus catatan aktif" },
          { keys: ["Ctrl", "K"], label: "Menu aksi (Pin, Paste, Copy, Delete)" },
        ],
      },
      {
        id: "snippets",
        title: "Snippets & Text Expander",
        summary:
          "Simpan template teks berulang dengan keyword opsional (mis. !sig) serta placeholder dinamis yang otomatis diisi saat ditempel.",
        examples: [
          { query: "{date}  |  {time}", result: "Tanggal (YYYY-MM-DD) & waktu lokal (HH:MM)" },
          { query: "{datetime}", result: "Tanggal + waktu lokal (YYYY-MM-DD HH:MM)" },
          { query: "{clipboard}", result: "Isi teks clipboard Windows saat snippet ditempel" },
        ],
        steps: [
          "Buka Snippets (alias sn), klik + New (Ctrl+N), isi Name, Keyword opsional (mis. !sig atau !standup), dan isi Content.",
          "Klik chip placeholder di bawah editor untuk menyisipkan {date}, {time}, {datetime}, atau {clipboard}. Perubahan tersimpan otomatis ke SQLite atau lewat tombol Save (Ctrl+S).",
          "Cari snippet lewat nama, keyword, atau isi konten; tekan Enter (di kotak pencarian) atau Ctrl+Enter untuk langsung mengekspansi placeholder dan menempel ke aplikasi sebelumnya.",
        ],
        shortcuts: [
          { keys: ["Ctrl", "N"], label: "Buat snippet baru" },
          { keys: ["Ctrl", "S"], label: "Simpan snippet" },
          { keys: ["Ctrl", "Enter"], label: "Expand & Paste ke aplikasi aktif" },
          { keys: ["Ctrl", "Shift", "C"], label: "Expand & Copy ke clipboard" },
          { keys: ["Ctrl", "D"], label: "Hapus snippet aktif" },
          { keys: ["Ctrl", "K"], label: "Buka Action Panel" },
        ],
      },
      {
        id: "quick-tasks",
        title: "Quick Tasks (tk)",
        summary:
          "Kelola daftar tugas pribadi lengkap dengan status (In Progress, Todo, Done), prioritas, dan tanggal jatuh tempo.",
        steps: [
          "Buka Quick Tasks lewat Root Search atau ketik alias tk.",
          "Tekan Ctrl+N (atau klik + New Task) untuk menambah tugas baru beserta status, prioritas (Urgent hingga Low/None), dan due date opsional.",
          "Gunakan kotak filter untuk menyaring berdasarkan judul, status, atau prioritas; klik ikon status atau tekan Space untuk mengganti status cepat, atau tekan Ctrl+K untuk membuka Action Panel yang bisa dicari.",
        ],
        shortcuts: [
          { keys: ["Ctrl", "N"], label: "Tambah tugas baru" },
          { keys: ["Space"], label: "Ganti status tugas terpilih (saat filter kosong)" },
          { keys: ["Ctrl", "K"], label: "Ubah status, prioritas, atau edit tugas" },
          { keys: ["Ctrl", "D"], label: "Hapus tugas terpilih" },
        ],
      },
    ],
  },
  {
    id: "focus-color",
    label: "Fokus & Color Picker",
    subtitle: "Timer Pomodoro + statistik target harian & pengambil warna layar",
    cards: [
      {
        id: "focus-timer",
        title: "Focus Timer, Riwayat & Target Harian",
        summary:
          "Timer Pomodoro di latar belakang lengkap dengan memori durasi terakhir, Auto-start Break, progres target harian, grafik 7 hari, streak, dan riwayat sesi selesai.",
        steps: [
          "Buka Focus Timer (alias ft), isi label tugas (opsional), lalu pilih preset (15m, 25m, 45m, 60m) atau masukkan durasi custom (1–240 menit). Durasi fokus terakhir otomatis tersimpan dan dipulihkan saat aplikasi dibuka kembali.",
          "Aktifkan toggle Auto-start Break jika ingin fase Short/Long Break langsung berjalan otomatis begitu sesi Focus mencapai 00:00.",
          "Tutup launcher (Esc) dan lanjutkan bekerja: sisa waktu tetap tampil di tooltip system tray, footer Root Search, atau pill kanan saat mode Search Box Only.",
          "Ketika sesi berakhir di 00:00, Windows memutar bunyi notifikasi (MessageBeep) dan otomatis memunculkan Focus Timer ke fase Short Break (5m) atau Long Break (15m setiap 4 sesi).",
          "Buka tab Stats untuk melihat ringkasan Today/7 Days/All Time, grafik batang 7 hari, streak harian, menghapus riwayat sesi, serta klik Edit Goal untuk mengubah target sesi & menit harian (default 4 sesi / 120 menit).",
        ],
        shortcuts: [
          { keys: ["Space"], label: "Start / Pause / Resume (di tab Timer)" },
          { keys: ["Esc"], label: "Kembali ke launcher (timer tetap berjalan)" },
        ],
        howItWorks:
          "Hanya sesi Focus yang benar-benar selesai sampai 00:00 yang dicatat ke tabel focus_sessions SQLite; break maupun sesi yang di-reset tidak dicatat agar statistik tetap akurat. Durasi fokus terakhir dan opsi Auto-start Break ikut tersimpan di SQLite.",
      },
      {
        id: "color-picker",
        title: "Color Picker (Eyedropper Layar)",
        summary:
          "Ambil warna piksel mana pun di layar dengan kaca pembesar 11×11 piksel tanpa memicu klik di aplikasi belakangnya, lengkap dengan riwayat warna permanen.",
        steps: [
          "Jalankan Color Picker (alias cp). Launcher bersembunyi dan layar dibekukan sesaat sebagai overlay lintas monitor.",
          "Arahkan crosshair ke piksel target (gunakan tombol Panah untuk geser presisi 1 piksel).",
          "Klik Kiri atau tekan Enter/Space untuk mengambil warna (otomatis disalin sesuai format pilihan Anda & masuk Clipboard History), atau Klik Kanan/Esc untuk batal.",
          "Hingga 20 warna terakhir tersimpan permanen di SQLite. Atur format salin default (HEX, HEX Lowercase, RGB, atau HSL) di Launcher Settings → Appearance → Color Picker Copy Format, atau klik format mana saja di hasil Color Picker untuk menyalin ulang.",
        ],
        shortcuts: [
          { keys: ["↑ ↓ ← →"], label: "Geser kursor 1 piksel saat membidik" },
          { keys: ["P"], label: "Pick Again dari tampilan Color Picker" },
        ],
      },
      {
        id: "quick-reminders",
        title: "Quick Reminder (Timer Cepat)",
        summary:
          "Pasang pengingat hitung mundur cepat langsung dari Root Search tanpa mencampuri statistik sesi Pomodoro Focus Timer.",
        examples: [
          { query: "timer 10m matikan kompor", result: "Set pengingat 10 menit dengan label 'matikan kompor'" },
          { query: "remind 15m standup", result: "Set pengingat 15 menit untuk standup" },
          { query: "timer 45s", result: "Timer singkat 45 detik (label default 'Reminder')" },
        ],
        steps: [
          "Ketik timer atau remind diikuti durasi (s/sec/detik, m/min/menit, h/hr/jam) dan pesan pengingat opsional di Root Search.",
          "Tekan Enter pada banner pengingat untuk memulai timer di latar belakang. Sisa waktu tampil di badge footer/search bar dan dapat dibatalkan kapan saja lewat tombol silang.",
          "Saat waktu habis, launcher memutar notifikasi bunyi Windows dan memunculkan dialog pengingat dengan tombol Dismiss (Esc / Enter).",
        ],
      },
    ],
  },
  {
    id: "files-emoji-process",
    label: "File, Emoji & Proses",
    subtitle: "Pencarian file lokal + pratinjau, pemilih emoji, dan pengelola proses",
    cards: [
      {
        id: "search-files",
        title: "Search Files & Pratinjau",
        summary:
          "Cari file dan folder lokal di Desktop, Documents, Downloads, serta folder tambahan pilihan Anda beserta pratinjau langsung.",
        steps: [
          "Buka Search Files (alias ff) lalu ketik nama file atau filter kategori (Any, Images, Videos, Documents, Folders).",
          "Panel kanan otomatis menampilkan pratinjau gambar atau cuplikan 60 baris pertama untuk file teks/kode (hingga 16 KB) serta tabel metadata.",
          "Tambahkan folder proyek atau kerja ekstra di Launcher Settings → Search Files agar ikut terindeks.",
        ],
        shortcuts: [
          { keys: ["Enter"], label: "Buka file atau folder" },
          { keys: ["Ctrl", "O"], label: "Show in Explorer" },
          { keys: ["Ctrl", "K"], label: "Open / Show in Explorer / Copy Path" },
        ],
      },
      {
        id: "emoji-and-kill",
        title: "Search Emoji & Kill Running App",
        summary:
          "Sisipkan emoji dengan cepat ke aplikasi aktif atau hentikan aplikasi Windows yang tidak merespons.",
        steps: [
          "Search Emoji & Symbols (alias em): navigasi grid 8 kolom memakai 4 tombol Panah; emoji yang sering dipakai muncul di grup Frequently Used. Tekan Enter untuk langsung paste atau Ctrl+C untuk salin.",
          "Kill Running App (alias kill): menampilkan daftar jendela aplikasi yang sedang aktif beserta PID-nya; tekan Enter atau Force Quit di Ctrl+K untuk menutup paksa.",
        ],
        howItWorks:
          "Kill Running App memfilter jendela visible top-level dan menolak mematikan proses sistem kritis Windows (seperti csrss.exe, lsass.exe, explorer.exe, dwm.exe) maupun proses launcher sendiri.",
      },
    ],
  },
  {
    id: "window-system-settings",
    label: "Jendela, Sistem & Pengaturan",
    subtitle: "Atur posisi jendela, quick toggles, aksi daya aman, & Launcher Settings",
    cards: [
      {
        id: "window-system",
        title: "Window Management, Quick Toggles & Power",
        summary:
          "Atur ukuran jendela aplikasi lain, ubah volume/tema Windows secara instan, dan jalankan aksi sistem berbahaya dengan konfirmasi aman.",
        steps: [
          "Switch Running Window (alias sw): menampilkan semua jendela aplikasi yang sedang terbuka (termasuk beberapa jendela Chrome atau VS Code sekaligus), menandai jendela yang berstatus Minimized, serta langsung memulihkan dan memfokuskan jendela target saat Anda menekan Enter (Ctrl+R untuk refresh daftar).",
          "System Info (alias sys): menampilkan CPU usage, penggunaan RAM, kapasitas Disk, status Battery, dan Local IP aktif yang diperbarui otomatis tiap 2 detik; klik baris atau tekan Enter untuk menyalin nilainya.",
          "Window Commands: Window: Left Half (wl), Right Half (wr), Maximize (wm), Center (wc), dan Minimize bekerja pada jendela eksternal yang aktif sebelum launcher dibuka.",
          "System Quick Toggles: System: Toggle Mute (mute), Volume Up, Volume Down, dan Toggle Dark / Light Mode (dark) langsung mengubah volume atau tema Windows tanpa dialog tambahan.",
          "Power & Aksi Berbahaya: System: Restart, Shut Down, Sign Out, dan Empty Recycle Bin selalu menampilkan dialog konfirmasi aman (Enter konfirmasi / Esc batal) sebelum dijalankan.",
        ],
      },
      {
        id: "settings-behavior",
        title: "Cara Kerja Launcher Settings",
        summary:
          "Pengaturan dibagi menjadi 5 kategori (General, Appearance, Calculator, Clipboard, Search Files) dengan penyimpanan otomatis.",
        steps: [
          "Pengaturan biasa (Accent Color & Background Theme preset/custom HEX, Font Family, Font Size, Monospace Font, UI Density, Home Screen Items, Toggle Switch Startup & Color Detection, folder & excluded apps) otomatis tersimpan seketika (atau debounce 250ms).",
          "Global Hotkey & Clipboard History Hotkey memakai tombol Apply / Revert terpisah supaya tidak gagal mendaftar shortcut saat baru diketik setengah jalan.",
          "Gunakan Reset to Defaults di pojok kanan atas (konfirmasi 2-klik) bila ingin mengembalikan seluruh pengaturan ke bawaan awal.",
        ],
        shortcuts: [
          { keys: ["Alt", "1–5"], label: "Pindah cepat antar tab di Settings" },
          { keys: ["Alt", "1–6"], label: "Pindah cepat antar kategori di Bantuan" },
        ],
      },
    ],
  },
];
