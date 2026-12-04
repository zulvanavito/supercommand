#[cfg(windows)]
mod imp {
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;
    use std::path::Path;

    use windows::core::{HSTRING, PWSTR};
    use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, POINT, WPARAM};
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromPoint, MonitorFromWindow, MONITORINFO,
        MONITOR_DEFAULTTONEAREST,
    };
    use windows::Win32::System::Registry::{
        RegCloseKey, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW, HKEY,
        HKEY_CURRENT_USER, KEY_QUERY_VALUE, KEY_SET_VALUE, REG_DWORD, REG_SZ, REG_VALUE_TYPE,
    };
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, VIRTUAL_KEY,
        VK_CONTROL, VK_V, VK_VOLUME_DOWN, VK_VOLUME_MUTE, VK_VOLUME_UP,
    };
    use windows::Win32::UI::Shell::{
        SHEmptyRecycleBinW, ShellExecuteW, SHERB_NOCONFIRMATION, SHERB_NOPROGRESSUI, SHERB_NOSOUND,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        AllowSetForegroundWindow, GetCursorPos, GetForegroundWindow, GetWindowThreadProcessId,
        IsIconic, IsWindow, SendMessageTimeoutW, SetForegroundWindow, SetWindowPos, ShowWindow,
        ASFW_ANY, HWND_BROADCAST, SMTO_ABORTIFHUNG, SWP_NOZORDER, SW_HIDE, SW_MAXIMIZE,
        SW_MINIMIZE, SW_RESTORE, SW_SHOWNORMAL, WM_SETTINGCHANGE,
    };

    pub fn capture_external_foreground_hwnd() -> Option<isize> {
        unsafe {
            let hwnd = GetForegroundWindow();
            if hwnd.0.is_null() {
                return None;
            }
            let mut pid: u32 = 0;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            if pid == std::process::id() {
                return None;
            }
            Some(hwnd.0 as isize)
        }
    }

    pub fn get_cursor_monitor_work_area() -> Option<(i32, i32, i32, i32)> {
        unsafe {
            let mut pt = POINT::default();
            if GetCursorPos(&mut pt).is_err() {
                return None;
            }
            let hmon = MonitorFromPoint(pt, MONITOR_DEFAULTTONEAREST);
            monitor_work_area(hmon)
        }
    }

    fn monitor_work_area(hmon: windows::Win32::Graphics::Gdi::HMONITOR) -> Option<(i32, i32, i32, i32)> {
        if hmon.0.is_null() {
            return None;
        }
        let mut mi = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if !unsafe { GetMonitorInfoW(hmon, &mut mi).as_bool() } {
            return None;
        }
        Some((
            mi.rcWork.left,
            mi.rcWork.top,
            mi.rcWork.right,
            mi.rcWork.bottom,
        ))
    }

    pub fn get_foreground_process_info() -> (Option<String>, Option<String>) {
        unsafe {
            let hwnd = GetForegroundWindow();
            if hwnd.0.is_null() {
                return (None, None);
            }
            let mut pid: u32 = 0;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            if pid == 0 {
                return (None, None);
            }
            let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
                return (None, None);
            };
            let mut buf = vec![0u16; 1024];
            let mut size = buf.len() as u32;
            let ok = QueryFullProcessImageNameW(
                handle,
                PROCESS_NAME_WIN32,
                PWSTR(buf.as_mut_ptr()),
                &mut size,
            );
            let _ = CloseHandle(handle);
            if ok.is_err() || size == 0 {
                return (None, None);
            }
            let full = OsString::from_wide(&buf[..size as usize])
                .to_string_lossy()
                .to_string();
            let name = Path::new(&full)
                .file_name()
                .and_then(|s| s.to_str())
                .map(|s| s.to_string());
            (name, Some(full))
        }
    }

    pub fn restore_focus_and_paste(target_hwnd: Option<isize>) {
        unsafe {
            let _ = AllowSetForegroundWindow(ASFW_ANY);
            if let Some(raw) = target_hwnd {
                let hwnd = HWND(raw as *mut core::ffi::c_void);
                let _ = SetForegroundWindow(hwnd);
                std::thread::sleep(std::time::Duration::from_millis(80));
            }
            let inputs = [
                key_input(VK_CONTROL, false),
                key_input(VK_V, false),
                key_input(VK_V, true),
                key_input(VK_CONTROL, true),
            ];
            let _ = SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
        }
    }

    pub fn set_windows_autostart(enabled: bool) -> Result<(), String> {
        let subkey = HSTRING::from(r"Software\Microsoft\Windows\CurrentVersion\Run");
        let value_name = HSTRING::from("Super Command");
        let mut key = HKEY::default();
        unsafe {
            let err = RegOpenKeyExW(HKEY_CURRENT_USER, &subkey, 0, KEY_SET_VALUE, &mut key);
            if err.is_err() {
                return Err(format!("Failed to open Run key ({:?})", err));
            }
            let res = if enabled {
                match std::env::current_exe() {
                    Ok(exe) => {
                        let cmd = format!("\"{}\" --minimized", exe.display());
                        let mut wide: Vec<u16> = cmd.encode_utf16().collect();
                        wide.push(0);
                        let bytes = std::slice::from_raw_parts(
                            wide.as_ptr() as *const u8,
                            wide.len() * 2,
                        );
                        let set_err = RegSetValueExW(key, &value_name, 0, REG_SZ, Some(bytes));
                        if set_err.is_err() {
                            Err(format!("Failed to set startup entry ({:?})", set_err))
                        } else {
                            Ok(())
                        }
                    }
                    Err(e) => Err(format!("Failed to locate executable: {e}")),
                }
            } else {
                let _ = RegDeleteValueW(key, &value_name);
                Ok(())
            };
            let _ = RegCloseKey(key);
            res
        }
    }

    pub fn apply_window_command(target_hwnd: Option<isize>, cmd_id: &str) -> Result<(), String> {
        let Some(raw) = target_hwnd else {
            return Err("No active external window found".to_string());
        };
        let hwnd = HWND(raw as *mut core::ffi::c_void);
        unsafe {
            let _ = AllowSetForegroundWindow(ASFW_ANY);
            match cmd_id {
                "builtin:win-maximize" => {
                    let _ = ShowWindow(hwnd, SW_MAXIMIZE);
                    let _ = SetForegroundWindow(hwnd);
                    Ok(())
                }
                "builtin:win-minimize" => {
                    let _ = ShowWindow(hwnd, SW_MINIMIZE);
                    Ok(())
                }
                _ => {
                    let hmon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
                    let work = monitor_work_area(hmon)
                        .or_else(get_cursor_monitor_work_area)
                        .ok_or_else(|| "Could not determine monitor work area".to_string())?;
                    let (x, y, cx, cy) = super::compute_window_rect(work, cmd_id)
                        .ok_or_else(|| format!("Unknown window command: {cmd_id}"))?;
                    let _ = ShowWindow(hwnd, SW_RESTORE);
                    SetWindowPos(hwnd, None, x, y, cx, cy, SWP_NOZORDER).map_err(|e| e.to_string())?;
                    let _ = SetForegroundWindow(hwnd);
                    Ok(())
                }
            }
        }
    }

    pub fn focus_open_window(raw_hwnd: isize) -> Result<(), String> {
        if raw_hwnd == 0 {
            return Err("Invalid window handle".to_string());
        }
        let hwnd = HWND(raw_hwnd as *mut core::ffi::c_void);
        unsafe {
            if !IsWindow(hwnd).as_bool() {
                return Err("Window is no longer open".to_string());
            }
            if IsIconic(hwnd).as_bool() {
                let _ = ShowWindow(hwnd, SW_RESTORE);
            }
            let _ = AllowSetForegroundWindow(ASFW_ANY);
            let _ = SetForegroundWindow(hwnd);
        }
        Ok(())
    }

    pub fn execute_system_command(cmd_id: &str) -> Result<(), String> {
        unsafe {
            match cmd_id {
                "builtin:sys-lock" => shell_rundll("user32.dll,LockWorkStation"),
                "builtin:sys-sleep" => shell_rundll("powrprof.dll,SetSuspendState 0,1,0"),
                "builtin:sys-empty-trash" => {
                    let _ = SHEmptyRecycleBinW(
                        HWND::default(),
                        None,
                        SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND,
                    );
                    Ok(())
                }
                "builtin:sys-toggle-mute" => {
                    send_volume_key(VK_VOLUME_MUTE, 1);
                    Ok(())
                }
                "builtin:sys-volume-up" => {
                    send_volume_key(VK_VOLUME_UP, 5);
                    Ok(())
                }
                "builtin:sys-volume-down" => {
                    send_volume_key(VK_VOLUME_DOWN, 5);
                    Ok(())
                }
                "builtin:sys-toggle-theme" => toggle_windows_dark_light_mode(),
                "builtin:sys-restart" | "builtin:sys-shutdown" | "builtin:sys-sign-out" => {
                    let args = super::shutdown_args_for_command(cmd_id)
                        .ok_or_else(|| format!("Unknown system command: {cmd_id}"))?;
                    shell_exec_hidden("shutdown.exe", args)
                }
                _ => Err(format!("Unknown system command: {cmd_id}")),
            }
        }
    }

    unsafe fn send_volume_key(vk: VIRTUAL_KEY, taps: usize) {
        let mut inputs = Vec::with_capacity(taps * 2);
        for _ in 0..taps {
            inputs.push(key_input(vk, false));
            inputs.push(key_input(vk, true));
        }
        let _ = SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }

    unsafe fn shell_exec_hidden(exe: &str, args: &str) -> Result<(), String> {
        let verb = HSTRING::from("open");
        let exe_h = HSTRING::from(exe);
        let arg_h = HSTRING::from(args);
        let res = ShellExecuteW(None, &verb, &exe_h, &arg_h, None, SW_HIDE);
        if (res.0 as isize) <= 32 {
            return Err(format!("System command failed ({})", res.0 as isize));
        }
        Ok(())
    }

    unsafe fn toggle_windows_dark_light_mode() -> Result<(), String> {
        let subkey = HSTRING::from(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");
        let mut key = HKEY::default();
        let err = RegOpenKeyExW(
            HKEY_CURRENT_USER,
            &subkey,
            0,
            KEY_QUERY_VALUE | KEY_SET_VALUE,
            &mut key,
        );
        if err.is_err() {
            return Err(format!("Failed to open Personalize registry key ({:?})", err));
        }

        let apps_name = HSTRING::from("AppsUseLightTheme");
        let sys_name = HSTRING::from("SystemUsesLightTheme");
        let mut val_type = REG_VALUE_TYPE::default();
        let mut dword_buf = [0u8; 4];
        let mut buf_len = 4u32;
        let current = if RegQueryValueExW(
            key,
            &apps_name,
            None,
            Some(&mut val_type),
            Some(dword_buf.as_mut_ptr()),
            Some(&mut buf_len),
        )
        .is_ok()
            && val_type == REG_DWORD
            && buf_len == 4
        {
            Some(u32::from_le_bytes(dword_buf))
        } else {
            None
        };

        let next = super::next_windows_theme_dword(current);
        let next_bytes = next.to_le_bytes();
        let res_apps = RegSetValueExW(key, &apps_name, 0, REG_DWORD, Some(&next_bytes));
        let res_sys = RegSetValueExW(key, &sys_name, 0, REG_DWORD, Some(&next_bytes));
        let _ = RegCloseKey(key);

        if res_apps.is_err() || res_sys.is_err() {
            return Err("Failed to update Windows theme preference".to_string());
        }

        let param = HSTRING::from("ImmersiveColorSet");
        let _ = SendMessageTimeoutW(
            HWND_BROADCAST,
            WM_SETTINGCHANGE,
            WPARAM(0),
            LPARAM(param.as_ptr() as isize),
            SMTO_ABORTIFHUNG,
            1000,
            None,
        );
        Ok(())
    }

    unsafe fn shell_rundll(args: &str) -> Result<(), String> {
        let verb = HSTRING::from("open");
        let exe = HSTRING::from("rundll32.exe");
        let arg_h = HSTRING::from(args);
        let res = ShellExecuteW(None, &verb, &exe, &arg_h, None, SW_SHOWNORMAL);
        if (res.0 as isize) <= 32 {
            return Err(format!("System command failed ({})", res.0 as isize));
        }
        Ok(())
    }

    pub fn play_notification_beep() {
        unsafe {
            let _ = windows::Win32::System::Diagnostics::Debug::MessageBeep(
                windows::Win32::UI::WindowsAndMessaging::MB_ICONINFORMATION,
            );
        }
    }

    fn key_input(vk: VIRTUAL_KEY, key_up: bool) -> INPUT {
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: vk,
                    wScan: 0,
                    dwFlags: if key_up {
                        KEYEVENTF_KEYUP
                    } else {
                        Default::default()
                    },
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        }
    }
}

pub(crate) fn compute_window_rect(
    work: (i32, i32, i32, i32),
    cmd_id: &str,
) -> Option<(i32, i32, i32, i32)> {
    let (left, top, right, bottom) = work;
    let w = right - left;
    let h = bottom - top;
    match cmd_id {
        "builtin:win-left" => Some((left, top, w / 2, h)),
        "builtin:win-right" => Some((left + w / 2, top, w - w / 2, h)),
        "builtin:win-center" => {
            let cw = (w * 3) / 4;
            let ch = (h * 4) / 5;
            Some((left + (w - cw) / 2, top + (h - ch) / 2, cw, ch))
        }
        _ => None,
    }
}

pub(crate) fn next_windows_theme_dword(current_apps_light: Option<u32>) -> u32 {
    match current_apps_light {
        Some(0) | None => 1,
        Some(_) => 0,
    }
}

pub(crate) fn shutdown_args_for_command(cmd_id: &str) -> Option<&'static str> {
    match cmd_id {
        "builtin:sys-restart" => Some("/r /t 0"),
        "builtin:sys-shutdown" => Some("/s /t 0"),
        "builtin:sys-sign-out" => Some("/l"),
        _ => None,
    }
}

#[cfg(not(windows))]
mod imp {
    pub fn capture_external_foreground_hwnd() -> Option<isize> {
        None
    }
    pub fn get_cursor_monitor_work_area() -> Option<(i32, i32, i32, i32)> {
        None
    }
    pub fn get_foreground_process_info() -> (Option<String>, Option<String>) {
        (None, None)
    }
    pub fn restore_focus_and_paste(_target_hwnd: Option<isize>) {}
    pub fn set_windows_autostart(_enabled: bool) -> Result<(), String> {
        Err("Windows autostart requires Windows".to_string())
    }
    pub fn apply_window_command(_target_hwnd: Option<isize>, _cmd_id: &str) -> Result<(), String> {
        Err("Window management requires Windows".to_string())
    }
    pub fn focus_open_window(_raw_hwnd: isize) -> Result<(), String> {
        Err("Window switching requires Windows".to_string())
    }
    pub fn execute_system_command(_cmd_id: &str) -> Result<(), String> {
        Err("System commands require Windows".to_string())
    }
    pub fn play_notification_beep() {}
}

pub use imp::*;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_half_and_center_rects_for_monitor_work_area() {
        let work = (1920, 0, 3840, 1040);
        assert_eq!(
            compute_window_rect(work, "builtin:win-left"),
            Some((1920, 0, 960, 1040))
        );
        assert_eq!(
            compute_window_rect(work, "builtin:win-right"),
            Some((2880, 0, 960, 1040))
        );
        assert_eq!(
            compute_window_rect(work, "builtin:win-center"),
            Some((2160, 104, 1440, 832))
        );
    }

    #[test]
    fn maps_power_commands_and_toggles_theme_dword() {
        assert_eq!(next_windows_theme_dword(None), 1);
        assert_eq!(next_windows_theme_dword(Some(0)), 1);
        assert_eq!(next_windows_theme_dword(Some(1)), 0);

        assert_eq!(shutdown_args_for_command("builtin:sys-restart"), Some("/r /t 0"));
        assert_eq!(shutdown_args_for_command("builtin:sys-shutdown"), Some("/s /t 0"));
        assert_eq!(shutdown_args_for_command("builtin:sys-sign-out"), Some("/l"));
        assert_eq!(shutdown_args_for_command("builtin:sys-lock"), None);
    }
}
