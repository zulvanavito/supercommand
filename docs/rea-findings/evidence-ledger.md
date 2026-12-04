# Evidence Ledger — Analisis Raycast for Windows (`v2.12.1.0`)

Dokumen ini mencatat seluruh bukti observasi dari **REA (Reverse Engineer Anything)** serta batasan cakupan (*limitations* & *unknowns*) selama investigasi fase 1 terhadap instalasi lokal Raycast for Windows (`Raycast.Raycast_2.12.1.0_x64__qypenmj9wpt2a`).

## 1. Catatan Bukti REA (Observed & Derived)

| Subjek Target | Operasi REA | Evidence ID (Utama / Ringkasan) | Ringkasan Temuan Terverifikasi |
| :--- | :--- | :--- | :--- |
| `Raycast\Raycast.dll` (`sha256: 43c97bd7f3e10d0146d8be5acba06051f13c290e548291be05b49d1646c84a50`, 9.62 MB) | `inspect_managed_artifact` (`detail: "summary"`) | `ev_2decfd689baadbff76d511b58c7364fef8a135b7b3eadd0c83be921189adeddb` / `ev_271853d08c3fb34c93f3204b3b84abad86d14c1b290d8caaf9a7e2a713e2e013` | Assembly CIL modern `.NETCoreApp,Version=v10.0` (`x86_64`, `il-only`). Metadata CLI lengkap: `6.424` TypeDef, `50.251` MethodDef, `942` ImplMap, `94` AssemblyRef (`Wpf.Ui`, `Microsoft.Web.WebView2.Wpf`, `CommunityToolkit.Mvvm`, `H.NotifyIcon.Wpf`, `UIAutomationClient`, `Microsoft.Recognizers.Text`), `101` ManifestResource. |
| `Raycast\Raycast.dll` | `inspect_managed_native_boundaries` | `ev_c8265c363c011659fa098968e030b8dd40b46e55c4d4cec6ed807835b2c7a3fe` | `36` ModuleRef & `942` deklarasi P/Invoke: `USER32.dll` (`114`, termasuk `AddClipboardFormatListener`, `SetWindowsHookExW`, `AllowSetForegroundWindow`, `AttachThreadInput`, `EnumDisplayMonitors`, `GetMonitorInfoW`, `GetDpiForWindow`, `SetWindowCompositionAttribute`), `SHELL32.dll` (`19`, `ShellExecuteW`, `SHGetFileInfoW`, `ExtractIconW`), `dwmapi.dll` (`5`), dan `native` (`623` binding Rust UniFFI pada namespace `display`, `native`, `raycast_host`, `shortcuts`, `system_cursors`, `window_management`). |
| `Raycast\Raycast.exe` (`sha256: b2827b7db09e184f811b25233f788422859df0597c6d2a4ce8d87c1c8545fbc7`) | `inspect_pe_resources` | `ev_7482b24b13bf76cf769c2c333a407095c76527f70c089ae5b4c0b737195e6d1b` | 10 entri resource PE32+ valid (tanpa eksekusi biner). |
| `backend\calculator-rs.win32-x64-msvc.node` (`4.74 MB`) | `inspect_rust_binary` | `ev_e95b9521aa589eda6069ea72f525b64efd3a10c43cc856741f3d0fa28ea10fbc` | PE32+ `amd64`, ditemukan jalur `/rustc/b940084d7eb6a299eb4bfeb8e34901bc051e7ac4/` (inferensi biner Rust). Bagian `.dep-v0` tidak ada. |
| `backend\indexer.win32-x64-msvc.node` (`18.33 MB`) | `inspect_rust_binary` | `ev_b8a2651a9c7411b3a0d5b570e10e4274595a6a0cc16f31cbc8b7f0a48a85f4c9` | PE32+ `amd64`, ditemukan jalur `/rustc/b940084d7eb6a299eb4bfeb8e34901bc051e7ac4/` (inferensi biner Rust). Bagian `.dep-v0` tidak ada. |
| `backend\win32-x64.node` (`2.38 MB`) | `inspect_rust_binary` | `ev_8861af2fd8aac02fae51a018403908dcb82c80a65d7e07fdcba401d0b968b3da` | PE32+ `amd64`; `.dep-v0` dan jalur `/rustc/` tidak ditemukan (`rustc_commit: null`). |
| `Raycast\backend` (`package.json`, `indexer-worker.mjs`) | `analyze_javascript_application` (`detail: "summary"`) | `ev_fb7a90c44490554af62f37e2312f9da4e9cf0e6b4d128d5c9f57a689a910e473` / `ev_5b6aef6aa3564bc32ae184c0a9689f08472e39862b82435826dc421243c778bb` | 10 file relevan terinventarisasi; `indexer-worker.mjs` memakai `node:path` dan worker terpisah untuk indexing. |
| `Raycast\frontend` (`main-window.html`, `calculator-settings-view`, `clipboard-history-*`, `applications-settings-view`) | `analyze_javascript_application` & `trace_application_feature` | `ev_ed780a3439ce6f957475be71b5f5d296f11d867cbe560c140fa3226e148065c7`, `ev_aaf3da57a1a1f6de7ac47acadf40c84ed86bb797f5d5c3bdda94fc02b7cb0ef4`, `ev_daff35d0c9edad105f96eb47e879589fb3abb2a19fea117cb990d1b283a0dd6c`, `ev_447fa3db04610e25a26c9945484e6a361b12cb853f47c17c058db3c234abe7d4` | Frontend dibundle dengan Rolldown/Vite ke dalam `WebView2` (`main-window.html` memuat `rolldown-runtime` + `startup-*.js`). Mengungkap dependensi UI untuk pengaturan Calculator, Clipboard History (`historyDuration`, `disabledApplications`, `clipboard-filters`), dan Launcher. |
| `Raycast\frontend` (`launcher-settings-view`, `use-clipboard-filters`) | `analyze_javascript_application` & `trace_application_feature` | `ev_81eb2c75c7053680382e61ac74864defffb1908c0ad3b7a5b489ee386a88dbb8`, `ev_240655d58d50eb589824b7c76c4ed0c0175e71b63609c1a71fd08ab6dd9b9a38` | `LauncherSettingsView` terhubung ke `fallback-command-utils` dan preferensi pencarian; `use-clipboard-filters` memakai RPC `ipc.backend.clipboard.{getFilters,setFilter,deleteFilter}`. |

---

## 2. Observasi Shell Terpisah (Bukan REA Evidence)

Daftar nama `TypeDef` / namespace pada tabel metadata `#~` `Raycast.dll` dibaca dengan skrip Python baca-saja dari header ECMA-335:
- Namespace utama: `Raycast.AppWindows.*`, `Raycast.Backend.*`, `Raycast.Features.Applications.*`, `Raycast.Features.Clipboard.*`, `Raycast.Handlers.{Applications,Clipboard,Hotkey}.*`, `Raycast.IPC.Types.*`, `Raycast.Platform.{Tray,UIAccess}.*`, `Raycast.Windowing.WebView.*`.
- Kolektor aplikasi yang terlihat di `Raycast.Features.Applications`: `FolderApplicationsCollector`, `MsixApplicationsCollector`, `ControlPanelItemsDiscovery`, `RegistryGameScanner`, `IconCache`, `ApplicationLauncher`.

---

## 3. Batasan & Hal yang Tetap *Unknown* (Belum Terbuka)

1. **`inspect_managed_members` pada `Raycast.dll` (`ev_3ffaebd33322d49957dfab434853ac13863bd820c11ee368cdb0ecdb2edcf22d`):**
   - Gagal di tahap admisi metadata (`resource-limit`: *"Managed metadata exceeds the 67108864 byte representation budget"* karena ukuran `Raycast.dll` memiliki 50.251 method & 68.391 custom attribute). Dengan demikian isi tubuh metode CIL di `Raycast.dll` tidak dibaca oleh REA.
2. **Bundle JS Monolitik (`backend/index.mjs` 8.1 MB & `frontend/startup-pT87kq3o.js` 6.0 MB):**
   - `backend/index.mjs` melebihi batas waktu 3 menit saat analisis semantik penuh; `startup-pT87kq3o.js` menghabiskan batas heap worker JS 1024 MiB (`ev_5d28bb71ec23a684b8bea73c6d520262e6fa5d90ab3a960e4204f713a8b5e8f8`). Logika bisnis internal yang tergabung di kedua file monolitik tersebut tetap **unknown** secara statis oleh REA.
3. **Database Lokal (`app_index.db`, `frecency.db`, `clipboard.db`):**
   - `inspect_sqlite_database` melaporkan `invalid_format: "file is not a database"`. Header/konten database dienkripsi atau memakai format non-SQLite polos, sehingga skema aktual database Raycast tetap **unknown**.
4. **Native Binaries (`native.dll`, `*.node`):**
   - Sesuai ruang lingkup tanpa Ghidra, implementasi internal fungsi Rust/C++ di dalam `native.dll`, `calculator-rs.win32-x64-msvc.node`, `indexer.win32-x64-msvc.node`, dan `win32-x64.node` tetap **unknown** — hanya kontrak P/Invoke & UniFFI dan identitas build-nya yang diobservasi.
