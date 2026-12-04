use std::collections::HashMap;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use chrono::Utc;
use sha2::{Digest, Sha256};

use crate::models::AppEntry;

pub fn collect_installed_apps() -> Vec<AppEntry> {
    let now = Utc::now().timestamp();
    let mut by_key: HashMap<String, AppEntry> = HashMap::new();

    #[cfg(windows)]
    {
        for entry in collect_start_menu_shortcuts(now) {
            let key = entry.name.to_lowercase();
            by_key.entry(key).or_insert(entry);
        }
        for entry in collect_apps_folder_entries(now) {
            let key = entry.name.to_lowercase();
            by_key.entry(key).or_insert(entry);
        }
        for entry in collect_registry_uninstall_apps(now) {
            let key = entry.name.to_lowercase();
            by_key.entry(key).or_insert(entry);
        }
    }

    let mut list: Vec<AppEntry> = by_key.into_values().collect();
    list.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    list
}

fn stable_id(prefix: &str, unique_key: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(prefix.as_bytes());
    hasher.update(b":");
    hasher.update(unique_key.to_lowercase().as_bytes());
    let hex = format!("{:x}", hasher.finalize());
    format!("{prefix}_{}", &hex[..16])
}

fn should_skip_name(name: &str) -> bool {
    let l = name.to_lowercase();
    l.is_empty()
        || l.contains("uninstall")
        || l.contains("readme")
        || l.contains("documentation")
        || l.contains("help")
        || l.contains("release notes")
        || l.contains("website")
        || l.starts_with("visit ")
}

fn is_installer_cache_path(path: &str) -> bool {
    path.replace('/', "\\")
        .to_lowercase()
        .contains(r"\windows\installer\")
}

fn is_valid_pe_executable(path: &Path) -> bool {
    let Ok(mut file) = std::fs::File::open(path) else {
        return false;
    };
    let mut header = [0u8; 64];
    if file.read_exact(&mut header).is_err() || header[0..2] != *b"MZ" {
        return false;
    }
    let e_lfanew = u32::from_le_bytes([header[60], header[61], header[62], header[63]]) as u64;
    if e_lfanew < 0x40 || e_lfanew > 16 * 1024 * 1024 {
        return false;
    }
    if file.seek(SeekFrom::Start(e_lfanew)).is_err() {
        return false;
    }
    let mut pe_sig = [0u8; 4];
    file.read_exact(&mut pe_sig).is_ok() && pe_sig == *b"PE\0\0"
}

fn is_launchable_exe(path: &str) -> bool {
    !path.is_empty()
        && path.to_lowercase().ends_with(".exe")
        && !is_installer_cache_path(path)
        && is_valid_pe_executable(Path::new(path))
}

#[cfg(any(windows, test))]
fn find_exe_in_install_location(app_name: &str, install_location: Option<&str>) -> Option<String> {
    let dir_str = install_location?.trim().trim_matches('"').trim();
    if dir_str.is_empty() {
        return None;
    }
    let dir = Path::new(dir_str);
    if !dir.is_dir() {
        return None;
    }
    let entries = std::fs::read_dir(dir).ok()?;
    let norm = |s: &str| -> String {
        s.chars()
            .filter(|c| c.is_ascii_alphanumeric())
            .map(|c| c.to_ascii_lowercase())
            .collect()
    };
    let norm_app = norm(app_name);

    let mut candidates = Vec::new();
    for entry in entries.flatten() {
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        let stem = p
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_lowercase();
        if stem.contains("unins")
            || stem.contains("setup")
            || stem.contains("update")
            || stem.contains("crash")
            || stem.contains("helper")
            || stem.contains("installer")
        {
            continue;
        }
        let path_str = p.to_string_lossy().to_string();
        if is_launchable_exe(&path_str) {
            candidates.push((stem, path_str));
        }
    }

    if let Some((_, best)) = candidates
        .iter()
        .find(|(stem, _)| !norm_app.is_empty() && norm(stem) == norm_app)
    {
        return Some(best.clone());
    }
    if let Some((_, best)) = candidates.iter().find(|(stem, _)| {
        let ns = norm(stem);
        !norm_app.is_empty() && (ns.contains(&norm_app) || norm_app.contains(&ns))
    }) {
        return Some(best.clone());
    }
    if candidates.len() == 1 {
        return Some(candidates.remove(0).1);
    }
    None
}

#[cfg(windows)]
fn collect_start_menu_shortcuts(now: i64) -> Vec<AppEntry> {
    use windows::core::{Interface, HSTRING, PWSTR};
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, IPersistFile, CLSCTX_INPROC_SERVER,
        COINIT_APARTMENTTHREADED, STGM_READ,
    };
    use windows::Win32::UI::Shell::{IShellLinkW, ShellLink, SLGP_RAWPATH};

    let mut roots: Vec<PathBuf> = Vec::new();
    if let Ok(pd) = std::env::var("ProgramData") {
        roots.push(PathBuf::from(pd).join(r"Microsoft\Windows\Start Menu\Programs"));
    }
    if let Ok(ad) = std::env::var("APPDATA") {
        roots.push(PathBuf::from(ad).join(r"Microsoft\Windows\Start Menu\Programs"));
    }

    let mut lnk_files = Vec::new();
    for root in roots {
        walk_lnk(&root, &mut lnk_files);
    }

    let mut out = Vec::new();
    unsafe {
        let com_init = CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok();
        for lnk in lnk_files {
            let Some(stem) = lnk.file_stem().and_then(|s| s.to_str()) else {
                continue;
            };
            if should_skip_name(stem) {
                continue;
            }
            let Ok(link): Result<IShellLinkW, _> =
                CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)
            else {
                continue;
            };
            let Ok(persist): Result<IPersistFile, _> = link.cast() else {
                continue;
            };
            let lnk_h = HSTRING::from(lnk.as_os_str());
            if persist.Load(&lnk_h, STGM_READ).is_err() {
                continue;
            }
            let mut target_buf = vec![0u16; 1024];
            let mut find_data = Default::default();
            if link
                .GetPath(&mut target_buf, &mut find_data, SLGP_RAWPATH.0 as u32)
                .is_err()
            {
                continue;
            }
            let target_len = target_buf.iter().position(|&c| c == 0).unwrap_or(0);
            let target = String::from_utf16_lossy(&target_buf[..target_len])
                .trim()
                .to_string();

            let mut args_buf = vec![0u16; 1024];
            let args = if link.GetArguments(&mut args_buf).is_ok() {
                let len = args_buf.iter().position(|&c| c == 0).unwrap_or(0);
                let s = String::from_utf16_lossy(&args_buf[..len])
                    .trim()
                    .to_string();
                if s.is_empty() { None } else { Some(s) }
            } else {
                None
            };

            let mut wd_buf = vec![0u16; 1024];
            let wd = if link.GetWorkingDirectory(&mut wd_buf).is_ok() {
                let len = wd_buf.iter().position(|&c| c == 0).unwrap_or(0);
                let s = String::from_utf16_lossy(&wd_buf[..len])
                    .trim()
                    .to_string();
                if s.is_empty() { None } else { Some(s) }
            } else {
                None
            };

            let lnk_str = lnk.to_string_lossy().to_string();
            let lower_target = target.to_lowercase();
            if !target.is_empty() && (lower_target.ends_with(".url") || lower_target.contains("unins"))
            {
                continue;
            }

            let (exec_path, launch_target, launch_args, working_dir) =
                if !target.is_empty() && is_launchable_exe(&target) {
                    (target.clone(), target, args, wd)
                } else {
                    let exec = if !target.is_empty() && !is_installer_cache_path(&target) {
                        target
                    } else {
                        lnk_str.clone()
                    };
                    (exec, lnk_str, None, None)
                };

            let _ = PWSTR::null();
            out.push(AppEntry {
                id: stable_id("app", &format!("{stem}:{exec_path}")),
                name: stem.to_string(),
                exec_path,
                launch_target,
                launch_args,
                working_dir,
                source_kind: "start_menu_lnk".to_string(),
                keywords: stem.to_string(),
                is_pinned: false,
                updated_at: now,
            });
        }
        if com_init {
            CoUninitialize();
        }
    }
    out
}

#[cfg(windows)]
fn walk_lnk(dir: &Path, acc: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir() {
            walk_lnk(&p, acc);
        } else if p
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| e.eq_ignore_ascii_case("lnk"))
        {
            acc.push(p);
        }
    }
}

#[cfg(windows)]
fn collect_apps_folder_entries(now: i64) -> Vec<AppEntry> {
    use windows::Win32::System::Com::{CoInitializeEx, CoTaskMemFree, CoUninitialize, COINIT_APARTMENTTHREADED};
    use windows::Win32::UI::Shell::{
        BHID_EnumItems, FOLDERID_AppsFolder, IEnumShellItems, IShellItem, SHGetKnownFolderItem,
        KF_FLAG_DEFAULT, SIGDN_NORMALDISPLAY, SIGDN_PARENTRELATIVEPARSING,
    };

    let mut out = Vec::new();
    unsafe {
        let com_init = CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok();
        let Ok(folder): Result<IShellItem, _> =
            SHGetKnownFolderItem(&FOLDERID_AppsFolder, KF_FLAG_DEFAULT, None)
        else {
            if com_init {
                CoUninitialize();
            }
            return out;
        };

        let Ok(enum_items): Result<IEnumShellItems, _> = folder.BindToHandler(None, &BHID_EnumItems)
        else {
            if com_init {
                CoUninitialize();
            }
            return out;
        };

        loop {
            let mut batch: [Option<IShellItem>; 1] = [None];
            let mut fetched = 0u32;
            if enum_items.Next(&mut batch, Some(&mut fetched)).is_err() || fetched == 0 {
                break;
            }
            let Some(item) = batch[0].take() else {
                continue;
            };
            let Ok(name_ptr) = item.GetDisplayName(SIGDN_NORMALDISPLAY) else {
                continue;
            };
            let name = name_ptr.to_string().unwrap_or_default();
            CoTaskMemFree(Some(name_ptr.0 as *const _));

            if should_skip_name(&name) {
                continue;
            }

            let Ok(parse_ptr) = item.GetDisplayName(SIGDN_PARENTRELATIVEPARSING) else {
                continue;
            };
            let parsing = parse_ptr.to_string().unwrap_or_default();
            CoTaskMemFree(Some(parse_ptr.0 as *const _));

            if parsing.is_empty() {
                continue;
            }

            let launch_target = format!("shell:AppsFolder\\{parsing}");
            out.push(AppEntry {
                id: stable_id("appx", &parsing),
                name: name.clone(),
                exec_path: launch_target.clone(),
                launch_target,
                launch_args: None,
                working_dir: None,
                source_kind: "appx".to_string(),
                keywords: format!("{name} {parsing}"),
                is_pinned: false,
                updated_at: now,
            });
        }

        if com_init {
            CoUninitialize();
        }
    }
    out
}

#[cfg(windows)]
fn collect_registry_uninstall_apps(now: i64) -> Vec<AppEntry> {
    use windows::core::{HSTRING, PWSTR};
    use windows::Win32::System::Registry::{
        RegCloseKey, RegEnumKeyExW, RegOpenKeyExW, HKEY, HKEY_CURRENT_USER,
        HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_32KEY, KEY_WOW64_64KEY,
    };

    let mut out = Vec::new();
    let hives = [
        (HKEY_LOCAL_MACHINE, KEY_READ | KEY_WOW64_64KEY),
        (HKEY_LOCAL_MACHINE, KEY_READ | KEY_WOW64_32KEY),
        (HKEY_CURRENT_USER, KEY_READ),
    ];
    let subkey = HSTRING::from(r"Software\Microsoft\Windows\CurrentVersion\Uninstall");

    unsafe {
        for (hive, access) in hives {
            let mut root = HKEY::default();
            if RegOpenKeyExW(hive, &subkey, 0, access, &mut root).is_err() {
                continue;
            }
            let mut idx = 0u32;
            loop {
                let mut name_buf = [0u16; 256];
                let mut len = name_buf.len() as u32;
                if RegEnumKeyExW(
                    root,
                    idx,
                    PWSTR(name_buf.as_mut_ptr()),
                    &mut len,
                    None,
                    PWSTR::null(),
                    None,
                    None,
                )
                .is_err()
                {
                    break;
                }
                idx += 1;
                let sub_name = String::from_utf16_lossy(&name_buf[..len as usize]);
                let sub_h = HSTRING::from(sub_name);
                let mut app_key = HKEY::default();
                if RegOpenKeyExW(root, &sub_h, 0, access, &mut app_key).is_err() {
                    continue;
                }

                let display_name = reg_read_string(app_key, "DisplayName");
                let display_icon = reg_read_string(app_key, "DisplayIcon");
                let install_location = reg_read_string(app_key, "InstallLocation");
                let _ = RegCloseKey(app_key);

                let Some(name) = display_name else {
                    continue;
                };
                if should_skip_name(&name) {
                    continue;
                }
                let icon_candidate = display_icon
                    .as_deref()
                    .and_then(|icon| icon.split(',').next())
                    .map(|s| s.trim().trim_matches('"').to_string())
                    .unwrap_or_default();
                let exe_candidate = if is_launchable_exe(&icon_candidate) {
                    icon_candidate
                } else if let Some(found) =
                    find_exe_in_install_location(&name, install_location.as_deref())
                {
                    found
                } else {
                    continue;
                };
                if exe_candidate.to_lowercase().contains("unins") {
                    continue;
                }

                out.push(AppEntry {
                    id: stable_id("reg", &format!("{name}:{exe_candidate}")),
                    name: name.clone(),
                    exec_path: exe_candidate.clone(),
                    launch_target: exe_candidate,
                    launch_args: None,
                    working_dir: None,
                    source_kind: "registry".to_string(),
                    keywords: name,
                    is_pinned: false,
                    updated_at: now,
                });
            }
            let _ = RegCloseKey(root);
        }
    }
    out
}

#[cfg(windows)]
unsafe fn reg_read_string(key: windows::Win32::System::Registry::HKEY, value_name: &str) -> Option<String> {
    use windows::core::HSTRING;
    use windows::Win32::System::Registry::{RegQueryValueExW, REG_SZ, REG_VALUE_TYPE};

    let name_h = HSTRING::from(value_name);
    let mut ty = REG_VALUE_TYPE::default();
    let mut size = 0u32;
    if RegQueryValueExW(key, &name_h, None, Some(&mut ty), None, Some(&mut size)).is_err() {
        return None;
    }
    if ty != REG_SZ || size < 2 {
        return None;
    }
    let mut buf = vec![0u8; size as usize];
    if RegQueryValueExW(
        key,
        &name_h,
        None,
        Some(&mut ty),
        Some(buf.as_mut_ptr()),
        Some(&mut size),
    )
    .is_err()
    {
        return None;
    }
    let words: Vec<u16> = buf[..size as usize]
        .chunks_exact(2)
        .map(|c| u16::from_le_bytes([c[0], c[1]]))
        .take_while(|&w| w != 0)
        .collect();
    let s = String::from_utf16_lossy(&words).trim().to_string();
    if s.is_empty() { None } else { Some(s) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filters_uninstaller_and_readme_noise() {
        assert!(should_skip_name("Uninstall Foo"));
        assert!(should_skip_name("Readme"));
        assert!(!should_skip_name("Visual Studio Code"));
    }

    #[test]
    fn stable_id_is_deterministic_case_insensitive() {
        assert_eq!(
            stable_id("app", "Code:C:\\App\\Code.exe"),
            stable_id("app", "code:c:\\app\\code.exe")
        );
    }

    #[test]
    fn collects_apps_without_panicking() {
        let apps = collect_installed_apps();
        assert!(!apps.is_empty(), "expected at least one discovered Windows app");
    }

    #[test]
    fn rejects_msi_installer_icon_stubs_and_non_pe_files() {
        assert!(is_installer_cache_path(
            r"C:\WINDOWS\Installer\{7F2D0A80-42AA-4E92-887C-881A7CC79852}\FigcraftIcon.exe"
        ));

        let dir = tempfile::tempdir().unwrap();
        let ico_stub = dir.path().join("FigcraftIcon.exe");
        std::fs::write(&ico_stub, [0u8, 0, 1, 0, 1, 0, 16, 16]).unwrap();
        assert!(!is_valid_pe_executable(&ico_stub));
        assert!(!is_launchable_exe(&ico_stub.to_string_lossy()));

        let mut pe_bytes = vec![0u8; 0x50];
        pe_bytes[0] = b'M';
        pe_bytes[1] = b'Z';
        pe_bytes[60..64].copy_from_slice(&0x40u32.to_le_bytes());
        pe_bytes[0x40..0x44].copy_from_slice(b"PE\0\0");

        let real_exe = dir.path().join("Figcraft.exe");
        std::fs::write(&real_exe, &pe_bytes).unwrap();
        assert!(is_valid_pe_executable(&real_exe));
        assert!(is_launchable_exe(&real_exe.to_string_lossy()));

        let unins_exe = dir.path().join("unins000.exe");
        std::fs::write(&unins_exe, &pe_bytes).unwrap();

        let resolved =
            find_exe_in_install_location("Figcraft", dir.path().to_str()).unwrap();
        assert_eq!(resolved, real_exe.to_string_lossy());
    }
}
