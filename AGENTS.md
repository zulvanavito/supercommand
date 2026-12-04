# Project Build & Process Guidelines

## Protecting an Installed `super-command.exe` During Builds
- **Do NOT** stop `super-command.exe` globally by process name (e.g., never run `Get-Process super-command | Stop-Process` unfiltered). The user may be running an installed copy from `%LocalAppData%\Programs\...` or `C:\Program Files\...`.
- Before compiling or rebuilding, **only** stop processes whose executable `Path` is inside `D:\01 Projects\rea-raycast\`:
  ```powershell
  Get-Process -Name "super-command" -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -like "D:\01 Projects\rea-raycast\*" } |
    Stop-Process -Force
  ```
- When running `pnpm tauri build` to produce an installer (`.msi` / NSIS `.exe`), check whether an installed `super-command.exe` (outside `D:\01 Projects\rea-raycast\`) is already running. If it is, **do NOT** launch `src-tauri\target\release\super-command.exe` after the build (to avoid global hotkey and SQLite conflicts); instead report the installer path so the user can install the update when ready.
