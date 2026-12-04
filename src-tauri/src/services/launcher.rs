use crate::models::{AppEntry, LaunchActionKind};

#[cfg(windows)]
pub fn launch_app(app: &AppEntry, action: LaunchActionKind) -> Result<(), String> {
    use std::path::Path;
    use windows::core::HSTRING;
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    match action {
        LaunchActionKind::Open => {
            let verb = HSTRING::from("open");
            let target = HSTRING::from(app.launch_target.as_str());
            let args = app.launch_args.as_deref().map(HSTRING::from);
            let wd = app.working_dir.as_deref().map(HSTRING::from);

            let res = unsafe {
                ShellExecuteW(
                    None,
                    &verb,
                    &target,
                    args.as_ref().unwrap_or(&HSTRING::new()),
                    wd.as_ref().unwrap_or(&HSTRING::new()),
                    SW_SHOWNORMAL,
                )
            };
            if (res.0 as isize) <= 32 {
                return Err(format!(
                    "ShellExecuteW failed with code {} for {}",
                    res.0 as isize, app.launch_target
                ));
            }
            Ok(())
        }
        LaunchActionKind::RunAsAdmin => {
            let verb = HSTRING::from("runas");
            let target = HSTRING::from(app.launch_target.as_str());
            let args = app.launch_args.as_deref().map(HSTRING::from);
            let wd = app.working_dir.as_deref().map(HSTRING::from);
            let res = unsafe {
                ShellExecuteW(
                    None,
                    &verb,
                    &target,
                    args.as_ref().unwrap_or(&HSTRING::new()),
                    wd.as_ref().unwrap_or(&HSTRING::new()),
                    SW_SHOWNORMAL,
                )
            };
            if (res.0 as isize) <= 32 {
                return Err(format!(
                    "Elevated launch failed with code {}",
                    res.0 as isize
                ));
            }
            Ok(())
        }
        LaunchActionKind::RevealInFolder => {
            let path = if Path::new(&app.exec_path).exists() {
                app.exec_path.as_str()
            } else if Path::new(&app.launch_target).exists() {
                app.launch_target.as_str()
            } else {
                return Err("This app entry does not map to a filesystem path".to_string());
            };
            let verb = HSTRING::from("open");
            let explorer = HSTRING::from("explorer.exe");
            let arg = HSTRING::from(format!("/select,\"{path}\""));
            let res = unsafe { ShellExecuteW(None, &verb, &explorer, &arg, None, SW_SHOWNORMAL) };
            if (res.0 as isize) <= 32 {
                return Err(format!("Failed to open Explorer ({})", res.0 as isize));
            }
            Ok(())
        }
    }
}

#[cfg(not(windows))]
pub fn launch_app(_app: &AppEntry, _action: LaunchActionKind) -> Result<(), String> {
    Err("Launching apps is only implemented on Windows".to_string())
}

pub fn validate_http_url(url: &str) -> Result<String, String> {
    let trimmed = url.trim();
    let lower = trimmed.to_ascii_lowercase();
    if !(lower.starts_with("https://") || lower.starts_with("http://"))
        || trimmed.chars().any(char::is_whitespace)
    {
        return Err("Only http:// and https:// URLs are supported".to_string());
    }
    Ok(trimmed.to_string())
}

#[cfg(windows)]
pub fn open_url(url: &str) -> Result<(), String> {
    use windows::core::HSTRING;
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    let clean = validate_http_url(url)?;
    let verb = HSTRING::from("open");
    let target = HSTRING::from(clean.as_str());
    let res = unsafe { ShellExecuteW(None, &verb, &target, None, None, SW_SHOWNORMAL) };
    if (res.0 as isize) <= 32 {
        return Err(format!("Failed to open URL ({})", res.0 as isize));
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn open_url(url: &str) -> Result<(), String> {
    let _ = validate_http_url(url)?;
    Err("Opening URLs requires Windows".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_http_and_https_urls_only() {
        assert_eq!(
            validate_http_url(" https://www.google.com/search?q=hi ").unwrap(),
            "https://www.google.com/search?q=hi"
        );
        assert!(validate_http_url("http://localhost:3000").is_ok());
        assert!(validate_http_url("file:///C:/Windows/win.ini").is_err());
        assert!(validate_http_url("cmd.exe").is_err());
        assert!(validate_http_url("https://example.com/a b").is_err());
    }
}
