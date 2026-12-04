use std::path::Path;

use crate::models::{OpenWindowItem, RunningAppProcess};

pub fn is_protected_process_name(name: &str) -> bool {
    let base = Path::new(name)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(name)
        .trim()
        .to_lowercase();
    matches!(
        base.as_str(),
        "svchost.exe"
            | "csrss.exe"
            | "smss.exe"
            | "wininit.exe"
            | "winlogon.exe"
            | "lsass.exe"
            | "dwm.exe"
            | "system"
            | "explorer.exe"
    )
}

pub fn filter_running_apps(
    mut items: Vec<RunningAppProcess>,
    query: &str,
) -> Vec<RunningAppProcess> {
    let q = query.trim().to_lowercase();
    if !q.is_empty() {
        items.retain(|item| {
            item.name.to_lowercase().contains(&q)
                || item.title.to_lowercase().contains(&q)
                || item.pid.to_string().contains(&q)
        });
    }
    items.sort_by(|a, b| {
        a.name
            .to_lowercase()
            .cmp(&b.name.to_lowercase())
            .then_with(|| a.title.to_lowercase().cmp(&b.title.to_lowercase()))
            .then_with(|| a.pid.cmp(&b.pid))
    });
    items
}

pub(crate) fn should_ignore_open_window(name: &str, title: &str) -> bool {
    let t = title.trim();
    if t.is_empty() {
        return true;
    }
    if t.eq_ignore_ascii_case("Task Switching") {
        return true;
    }
    if name.eq_ignore_ascii_case("explorer.exe") && t.eq_ignore_ascii_case("Program Manager") {
        return true;
    }
    false
}

pub fn filter_open_windows(mut items: Vec<OpenWindowItem>, query: &str) -> Vec<OpenWindowItem> {
    let q = query.trim().to_lowercase();
    if !q.is_empty() {
        items.retain(|item| {
            item.title.to_lowercase().contains(&q) || item.name.to_lowercase().contains(&q)
        });
    }
    items
}

#[cfg(windows)]
mod imp {
    use std::collections::HashSet;
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;
    use std::path::Path;

    use windows::core::PWSTR;
    use windows::Win32::Foundation::{BOOL, CloseHandle, HWND, LPARAM};
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, TerminateProcess, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_TERMINATE,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowLongW, GetWindowTextLengthW, GetWindowTextW,
        GetWindowThreadProcessId, IsIconic, IsWindowVisible, GWL_EXSTYLE, WS_EX_TOOLWINDOW,
    };

    use super::{
        filter_open_windows, filter_running_apps, is_protected_process_name,
        should_ignore_open_window,
    };
    use crate::models::{OpenWindowItem, RunningAppProcess};

    struct EnumContext {
        self_pid: u32,
        seen_pids: HashSet<u32>,
        items: Vec<RunningAppProcess>,
    }

    struct OpenWindowEnumContext {
        self_pid: u32,
        items: Vec<OpenWindowItem>,
    }

    fn query_process_image(pid: u32) -> Option<(String, String)> {
        unsafe {
            let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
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
                return None;
            }
            let exec_path = OsString::from_wide(&buf[..size as usize])
                .to_string_lossy()
                .to_string();
            let name = Path::new(&exec_path)
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or(&exec_path)
                .to_string();
            Some((name, exec_path))
        }
    }

    unsafe extern "system" fn enum_windows_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
        if !IsWindowVisible(hwnd).as_bool() {
            return BOOL(1);
        }
        let len = GetWindowTextLengthW(hwnd);
        if len <= 0 {
            return BOOL(1);
        }

        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        let ctx = &mut *(lparam.0 as *mut EnumContext);
        if pid == 0 || pid == ctx.self_pid || ctx.seen_pids.contains(&pid) {
            return BOOL(1);
        }

        let mut title_buf = vec![0u16; (len as usize) + 1];
        let copied = GetWindowTextW(hwnd, &mut title_buf);
        if copied <= 0 {
            return BOOL(1);
        }
        let title = OsString::from_wide(&title_buf[..copied as usize])
            .to_string_lossy()
            .trim()
            .to_string();
        if title.is_empty() {
            return BOOL(1);
        }

        let Some((name, exec_path)) = query_process_image(pid) else {
            return BOOL(1);
        };
        if is_protected_process_name(&name) {
            return BOOL(1);
        }

        ctx.seen_pids.insert(pid);
        ctx.items.push(RunningAppProcess {
            pid,
            name,
            title,
            exec_path,
        });
        BOOL(1)
    }

    pub fn list_running_apps(query: &str) -> Vec<RunningAppProcess> {
        let mut ctx = EnumContext {
            self_pid: std::process::id(),
            seen_pids: HashSet::new(),
            items: Vec::new(),
        };
        unsafe {
            let _ = EnumWindows(
                Some(enum_windows_cb),
                LPARAM(&mut ctx as *mut EnumContext as isize),
            );
        }
        filter_running_apps(ctx.items, query)
    }

    unsafe extern "system" fn enum_open_windows_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
        if !IsWindowVisible(hwnd).as_bool() {
            return BOOL(1);
        }
        let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
        if (ex_style & WS_EX_TOOLWINDOW.0) != 0 {
            return BOOL(1);
        }
        let len = GetWindowTextLengthW(hwnd);
        if len <= 0 {
            return BOOL(1);
        }

        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        let ctx = &mut *(lparam.0 as *mut OpenWindowEnumContext);
        if pid == 0 || pid == ctx.self_pid {
            return BOOL(1);
        }

        let mut title_buf = vec![0u16; (len as usize) + 1];
        let copied = GetWindowTextW(hwnd, &mut title_buf);
        if copied <= 0 {
            return BOOL(1);
        }
        let title = OsString::from_wide(&title_buf[..copied as usize])
            .to_string_lossy()
            .trim()
            .to_string();

        let Some((name, exec_path)) = query_process_image(pid) else {
            return BOOL(1);
        };
        if should_ignore_open_window(&name, &title) {
            return BOOL(1);
        }

        let is_minimized = IsIconic(hwnd).as_bool();
        ctx.items.push(OpenWindowItem {
            hwnd: hwnd.0 as isize,
            pid,
            name,
            title,
            exec_path,
            is_minimized,
        });
        BOOL(1)
    }

    pub fn list_open_windows(query: &str) -> Vec<OpenWindowItem> {
        let mut ctx = OpenWindowEnumContext {
            self_pid: std::process::id(),
            items: Vec::new(),
        };
        unsafe {
            let _ = EnumWindows(
                Some(enum_open_windows_cb),
                LPARAM(&mut ctx as *mut OpenWindowEnumContext as isize),
            );
        }
        filter_open_windows(ctx.items, query)
    }

    pub fn kill_process_by_pid(pid: u32) -> Result<(), String> {
        if pid == 0 || pid == std::process::id() {
            return Err("Refusing to terminate protected or current process".to_string());
        }
        if let Some((name, _)) = query_process_image(pid) {
            if is_protected_process_name(&name) {
                return Err(format!("Refusing to terminate protected process: {name}"));
            }
        }
        unsafe {
            let handle = OpenProcess(PROCESS_TERMINATE, false, pid)
                .map_err(|e| format!("Failed to open process {pid}: {e}"))?;
            let term_res = TerminateProcess(handle, 1);
            let _ = CloseHandle(handle);
            term_res.map_err(|e| format!("Failed to terminate process {pid}: {e}"))?;
        }
        Ok(())
    }
}

#[cfg(not(windows))]
mod imp {
    use crate::models::{OpenWindowItem, RunningAppProcess};

    pub fn list_running_apps(_query: &str) -> Vec<RunningAppProcess> {
        Vec::new()
    }

    pub fn list_open_windows(_query: &str) -> Vec<OpenWindowItem> {
        Vec::new()
    }

    pub fn kill_process_by_pid(pid: u32) -> Result<(), String> {
        if pid == 0 || pid == std::process::id() {
            return Err("Refusing to terminate protected or current process".to_string());
        }
        Err("Process termination is only implemented on Windows".to_string())
    }
}

pub use imp::{kill_process_by_pid, list_open_windows, list_running_apps};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_protected_process_names() {
        assert!(is_protected_process_name("svchost.exe"));
        assert!(is_protected_process_name("Explorer.EXE"));
        assert!(is_protected_process_name(r"C:\Windows\System32\dwm.exe"));
        assert!(is_protected_process_name("lsass.exe"));
        assert!(is_protected_process_name("System"));
        assert!(!is_protected_process_name("notepad.exe"));
        assert!(!is_protected_process_name(r"C:\Program Files\VSCode\Code.exe"));
    }

    #[test]
    fn refuses_to_kill_zero_or_current_pid() {
        assert!(kill_process_by_pid(0).is_err());
        assert!(kill_process_by_pid(std::process::id()).is_err());
    }

    #[test]
    fn filters_and_sorts_running_apps_deterministically() {
        let input = vec![
            RunningAppProcess {
                pid: 200,
                name: "notepad.exe".to_string(),
                title: "notes.txt - Notepad".to_string(),
                exec_path: r"C:\Windows\notepad.exe".to_string(),
            },
            RunningAppProcess {
                pid: 100,
                name: "Code.exe".to_string(),
                title: "rea-raycast - Visual Studio Code".to_string(),
                exec_path: r"C:\VSCode\Code.exe".to_string(),
            },
        ];
        let sorted = filter_running_apps(input.clone(), "");
        assert_eq!(sorted[0].name, "Code.exe");
        assert_eq!(sorted[1].name, "notepad.exe");

        let filtered = filter_running_apps(input, "notes.txt");
        assert_eq!(filtered.len(), 1);
        assert_eq!(filtered[0].pid, 200);
    }

    #[test]
    fn filters_open_windows_by_title_or_app() {
        assert!(should_ignore_open_window("notepad.exe", "   "));
        assert!(should_ignore_open_window("explorer.exe", "Program Manager"));
        assert!(!should_ignore_open_window(
            "explorer.exe",
            "Downloads - File Explorer"
        ));

        let windows = vec![
            OpenWindowItem {
                hwnd: 101,
                pid: 500,
                name: "Code.exe".to_string(),
                title: "App.tsx - rea-raycast - Visual Studio Code".to_string(),
                exec_path: r"C:\VSCode\Code.exe".to_string(),
                is_minimized: false,
            },
            OpenWindowItem {
                hwnd: 102,
                pid: 500,
                name: "Code.exe".to_string(),
                title: "Docs - Visual Studio Code".to_string(),
                exec_path: r"C:\VSCode\Code.exe".to_string(),
                is_minimized: true,
            },
            OpenWindowItem {
                hwnd: 201,
                pid: 900,
                name: "chrome.exe".to_string(),
                title: "Tauri Bundling Docs - Google Chrome".to_string(),
                exec_path: r"C:\Chrome\chrome.exe".to_string(),
                is_minimized: false,
            },
        ];

        let all = filter_open_windows(windows.clone(), "");
        assert_eq!(all.len(), 3);

        let by_app = filter_open_windows(windows.clone(), "code");
        assert_eq!(by_app.len(), 2);
        assert_eq!(by_app[0].hwnd, 101);
        assert_eq!(by_app[1].hwnd, 102);

        let by_title = filter_open_windows(windows, "tauri bundling");
        assert_eq!(by_title.len(), 1);
        assert_eq!(by_title[0].hwnd, 201);
    }
}
