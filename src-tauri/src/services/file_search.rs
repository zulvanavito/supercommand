use std::collections::HashSet;
use std::io::Read as _;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant, UNIX_EPOCH};

use crate::models::{FilePreview, FileSearchItem};

const MAX_SCAN_DEPTH: usize = 4;
const MAX_PREVIEW_BYTES: u64 = 5 * 1024 * 1024;
const MAX_TEXT_PREVIEW_BYTES: u64 = 16 * 1024;
const MAX_TEXT_PREVIEW_LINES: usize = 60;
const CACHE_TTL: Duration = Duration::from_secs(30);

struct FileIndexCache {
    roots_key: String,
    cached_at: Instant,
    items: Vec<FileSearchItem>,
}

static FILE_INDEX_CACHE: OnceLock<Mutex<Option<FileIndexCache>>> = OnceLock::new();

fn cache_mutex() -> &'static Mutex<Option<FileIndexCache>> {
    FILE_INDEX_CACHE.get_or_init(|| Mutex::new(None))
}

pub fn invalidate_file_cache() {
    if let Ok(mut guard) = cache_mutex().lock() {
        *guard = None;
    }
}

pub fn search_user_files(
    query: &str,
    category: &str,
    custom_folders: &[String],
    force_refresh: bool,
    limit: usize,
) -> Vec<FileSearchItem> {
    let roots = user_scan_roots(custom_folders);
    search_files_in_roots(&roots, query, category, force_refresh, limit)
}

pub(crate) fn search_files_in_roots(
    roots: &[PathBuf],
    query: &str,
    category: &str,
    force_refresh: bool,
    limit: usize,
) -> Vec<FileSearchItem> {
    let roots_key = roots
        .iter()
        .map(|p| p.to_string_lossy().to_lowercase())
        .collect::<Vec<_>>()
        .join("\n");

    let cached_items = if !force_refresh {
        cache_mutex().lock().ok().and_then(|guard| {
            guard.as_ref().and_then(|c| {
                if c.roots_key == roots_key && c.cached_at.elapsed() < CACHE_TTL {
                    Some(c.items.clone())
                } else {
                    None
                }
            })
        })
    } else {
        None
    };

    let all_items = match cached_items {
        Some(items) => items,
        None => {
            let scanned = scan_roots_uncached(roots);
            if let Ok(mut guard) = cache_mutex().lock() {
                *guard = Some(FileIndexCache {
                    roots_key,
                    cached_at: Instant::now(),
                    items: scanned.clone(),
                });
            }
            scanned
        }
    };

    filter_and_rank_items(&all_items, query, category, limit)
}

fn scan_roots_uncached(roots: &[PathBuf]) -> Vec<FileSearchItem> {
    let mut out = Vec::new();
    for root in roots {
        walk_user_dir(root, 0, &mut out);
    }
    out
}

fn filter_and_rank_items(
    items: &[FileSearchItem],
    query: &str,
    category: &str,
    limit: usize,
) -> Vec<FileSearchItem> {
    let q = query.trim().to_lowercase();
    let cat = category.trim().to_lowercase();
    let mut scored: Vec<(i64, FileSearchItem)> = Vec::new();

    for item in items {
        if !(cat.is_empty() || cat == "all" || item.kind_label == cat) {
            continue;
        }
        if let Some(score) = score_file_match(&item.name, &item.parent_dir, &q) {
            scored.push((score, item.clone()));
        }
    }

    scored.sort_by(|a, b| {
        b.0.cmp(&a.0)
            .then_with(|| b.1.modified_at.cmp(&a.1.modified_at))
            .then_with(|| a.1.name.to_lowercase().cmp(&b.1.name.to_lowercase()))
    });

    scored.into_iter().take(limit).map(|(_, item)| item).collect()
}

pub(crate) fn user_scan_roots(custom_folders: &[String]) -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(profile) = std::env::var("USERPROFILE") {
        let base = PathBuf::from(profile);
        for sub in ["Desktop", "Documents", "Downloads"] {
            candidates.push(base.join(sub));
        }
    }
    for raw in custom_folders {
        let trimmed = raw.trim();
        if !trimmed.is_empty() {
            candidates.push(PathBuf::from(trimmed));
        }
    }

    let mut seen = HashSet::new();
    let mut roots = Vec::new();
    for path in candidates {
        if !path.is_dir() {
            continue;
        }
        let key = std::fs::canonicalize(&path)
            .unwrap_or_else(|_| path.clone())
            .to_string_lossy()
            .to_lowercase();
        if seen.insert(key) {
            roots.push(path);
        }
    }
    roots
}

fn walk_user_dir(dir: &Path, depth: usize, out: &mut Vec<FileSearchItem>) {
    if depth >= MAX_SCAN_DEPTH {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };

    for entry in entries.flatten() {
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if ft.is_symlink() {
            continue;
        }
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|s| s.to_str()).map(|s| s.to_string()) else {
            continue;
        };
        let is_dir = ft.is_dir();
        if is_dir && should_skip_dir(&name) {
            continue;
        }
        if !is_dir && name.starts_with('.') {
            continue;
        }

        let extension = if is_dir {
            String::new()
        } else {
            path.extension()
                .and_then(|e| e.to_str())
                .unwrap_or("")
                .to_lowercase()
        };
        let kind_label = classify_file_kind(is_dir, &extension);
        let parent_dir = path
            .parent()
            .and_then(|p| p.to_str())
            .unwrap_or("")
            .to_string();
        let meta = entry.metadata().ok();
        let size_bytes = if is_dir {
            0
        } else {
            meta.as_ref().map(|m| m.len()).unwrap_or(0)
        };
        let modified_at = meta
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);

        out.push(FileSearchItem {
            name,
            path: path.to_string_lossy().to_string(),
            parent_dir,
            extension,
            kind_label: kind_label.to_string(),
            is_dir,
            size_bytes,
            modified_at,
        });

        if is_dir {
            walk_user_dir(&path, depth + 1, out);
        }
    }
}

pub(crate) fn should_skip_dir(name: &str) -> bool {
    if name.starts_with('.') {
        return true;
    }
    matches!(
        name.to_lowercase().as_str(),
        "node_modules"
            | "target"
            | "$recycle.bin"
            | "appdata"
            | "__pycache__"
            | "dist"
            | "build"
            | "venv"
            | ".venv"
            | "vendor"
            | "coverage"
    )
}

pub(crate) fn classify_file_kind(is_dir: bool, ext: &str) -> &'static str {
    if is_dir {
        return "folder";
    }
    match ext.to_lowercase().as_str() {
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "svg" | "ico" => "image",
        "mp4" | "mkv" | "mov" | "avi" | "webm" | "wmv" => "video",
        "pdf" | "doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx" | "txt" | "md" | "csv"
        | "json" | "yaml" | "yml" | "toml" => "document",
        _ => "file",
    }
}

pub(crate) fn score_file_match(name: &str, parent_dir: &str, q_lower: &str) -> Option<i64> {
    if q_lower.is_empty() {
        return Some(0);
    }
    let name_lower = name.to_lowercase();
    if name_lower == q_lower {
        return Some(1000);
    }
    if name_lower.starts_with(q_lower) {
        return Some(700);
    }
    if name_lower.contains(q_lower) {
        return Some(400);
    }
    if is_subsequence(&name_lower, q_lower) {
        return Some(250);
    }
    if parent_dir.to_lowercase().contains(q_lower) {
        return Some(150);
    }
    None
}

fn is_subsequence(haystack: &str, needle: &str) -> bool {
    let mut chars = needle.chars();
    let Some(mut target) = chars.next() else {
        return true;
    };
    for ch in haystack.chars() {
        if ch == target {
            match chars.next() {
                Some(next) => target = next,
                None => return true,
            }
        }
    }
    false
}

#[cfg(windows)]
pub fn open_or_reveal_file(path: &str, reveal: bool) -> Result<(), String> {
    use windows::core::HSTRING;
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    if !Path::new(path).exists() {
        return Err("File or folder no longer exists".to_string());
    }
    let verb = HSTRING::from("open");
    let res = unsafe {
        if reveal {
            let explorer = HSTRING::from("explorer.exe");
            let arg = HSTRING::from(format!("/select,\"{path}\""));
            ShellExecuteW(None, &verb, &explorer, &arg, None, SW_SHOWNORMAL)
        } else {
            let target = HSTRING::from(path);
            ShellExecuteW(None, &verb, &target, None, None, SW_SHOWNORMAL)
        }
    };
    if (res.0 as isize) <= 32 {
        return Err(format!("Failed to open path ({})", res.0 as isize));
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn open_or_reveal_file(path: &str, _reveal: bool) -> Result<(), String> {
    if !Path::new(path).exists() {
        return Err("File or folder no longer exists".to_string());
    }
    Err("Opening files requires Windows".to_string())
}

pub(crate) fn is_path_allowed_in_roots(
    canon_file: &Path,
    canon_profile: Option<&Path>,
    allowed_custom_folders: &[String],
) -> bool {
    if let Some(profile) = canon_profile {
        if canon_file.starts_with(profile) {
            return true;
        }
    }
    for folder in allowed_custom_folders {
        let trimmed = folder.trim();
        if trimmed.is_empty() {
            continue;
        }
        if let Ok(canon_folder) = std::fs::canonicalize(trimmed) {
            if canon_file.starts_with(&canon_folder) {
                return true;
            }
        }
    }
    false
}

pub fn read_image_preview_data_url(
    path: &str,
    allowed_custom_folders: &[String],
) -> Result<Option<String>, String> {
    use base64::Engine as _;

    let p = Path::new(path);
    let ext = p
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    let mime = match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        _ => return Ok(None),
    };

    let Ok(canon_file) = std::fs::canonicalize(p) else {
        return Ok(None);
    };
    let canon_profile = std::env::var("USERPROFILE")
        .ok()
        .and_then(|profile| std::fs::canonicalize(profile).ok());

    if !is_path_allowed_in_roots(&canon_file, canon_profile.as_deref(), allowed_custom_folders) {
        return Ok(None);
    }

    let Ok(meta) = std::fs::metadata(&canon_file) else {
        return Ok(None);
    };
    if !meta.is_file() || meta.len() > MAX_PREVIEW_BYTES {
        return Ok(None);
    }

    let bytes = std::fs::read(&canon_file).map_err(|e| e.to_string())?;
    let encoded = base64::engine::general_purpose::STANDARD.encode(&bytes);
    Ok(Some(format!("data:{mime};base64,{encoded}")))
}

fn is_previewable_text_ext(ext: &str) -> bool {
    matches!(
        ext,
        "txt"
            | "md"
            | "markdown"
            | "json"
            | "toml"
            | "yaml"
            | "yml"
            | "rs"
            | "ts"
            | "tsx"
            | "js"
            | "jsx"
            | "mjs"
            | "cjs"
            | "py"
            | "log"
            | "css"
            | "html"
            | "xml"
            | "csv"
            | "ini"
            | "cfg"
            | "env"
            | "sh"
            | "ps1"
            | "bat"
            | "sql"
            | "go"
            | "java"
            | "c"
            | "cpp"
            | "h"
            | "hpp"
            | "cs"
            | "rb"
            | "php"
    )
}

pub fn read_file_preview(
    path: &str,
    allowed_custom_folders: &[String],
) -> Result<Option<FilePreview>, String> {
    let p = Path::new(path);
    let ext = p
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();

    if matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "webp" | "gif") {
        return Ok(
            read_image_preview_data_url(path, allowed_custom_folders)?.map(|url| FilePreview {
                kind: "image".to_string(),
                content: url,
                truncated: false,
            }),
        );
    }

    if !is_previewable_text_ext(&ext) {
        return Ok(None);
    }

    let Ok(canon_file) = std::fs::canonicalize(p) else {
        return Ok(None);
    };
    let canon_profile = std::env::var("USERPROFILE")
        .ok()
        .and_then(|profile| std::fs::canonicalize(profile).ok());

    if !is_path_allowed_in_roots(&canon_file, canon_profile.as_deref(), allowed_custom_folders) {
        return Ok(None);
    }

    let Ok(meta) = std::fs::metadata(&canon_file) else {
        return Ok(None);
    };
    if !meta.is_file() {
        return Ok(None);
    }

    let file = std::fs::File::open(&canon_file).map_err(|e| e.to_string())?;
    let mut buf = Vec::new();
    file.take(MAX_TEXT_PREVIEW_BYTES + 1)
        .read_to_end(&mut buf)
        .map_err(|e| e.to_string())?;

    if buf.contains(&0) {
        return Ok(None);
    }

    let byte_truncated = buf.len() > MAX_TEXT_PREVIEW_BYTES as usize;
    if byte_truncated {
        buf.truncate(MAX_TEXT_PREVIEW_BYTES as usize);
    }

    let text = String::from_utf8_lossy(&buf);
    let mut lines_iter = text.lines();
    let mut collected: Vec<&str> = Vec::with_capacity(MAX_TEXT_PREVIEW_LINES);
    for line in lines_iter.by_ref().take(MAX_TEXT_PREVIEW_LINES) {
        collected.push(line);
    }
    let line_truncated = lines_iter.next().is_some();

    Ok(Some(FilePreview {
        kind: "text".to_string(),
        content: collected.join("\n"),
        truncated: byte_truncated || line_truncated,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn skips_heavy_and_hidden_directories() {
        assert!(should_skip_dir("node_modules"));
        assert!(should_skip_dir("TARGET"));
        assert!(should_skip_dir(".git"));
        assert!(should_skip_dir("$Recycle.Bin"));
        assert!(should_skip_dir("AppData"));
        assert!(should_skip_dir("venv"));
        assert!(should_skip_dir(".venv"));
        assert!(should_skip_dir("vendor"));
        assert!(should_skip_dir("coverage"));
        assert!(!should_skip_dir("Projects"));
    }

    #[test]
    fn classifies_extensions_and_scores_matches() {
        assert_eq!(classify_file_kind(true, "png"), "folder");
        assert_eq!(classify_file_kind(false, "PNG"), "image");
        assert_eq!(classify_file_kind(false, "mp4"), "video");
        assert_eq!(classify_file_kind(false, "pdf"), "document");
        assert_eq!(classify_file_kind(false, "zip"), "file");

        let exact = score_file_match("notes.md", r"C:\Users\me\Documents", "notes.md").unwrap();
        let prefix = score_file_match("notes-2026.md", r"C:\Users\me\Documents", "notes").unwrap();
        let contains = score_file_match("my-notes.md", r"C:\Users\me\Documents", "notes").unwrap();
        let parent = score_file_match("todo.txt", r"C:\Users\me\Documents\notes", "notes").unwrap();
        assert!(exact > prefix && prefix > contains && contains > parent);
        assert!(score_file_match("todo.txt", r"C:\Users\me\Documents", "zzz").is_none());
    }

    #[test]
    fn rejects_non_image_or_missing_preview() {
        assert_eq!(
            read_image_preview_data_url(r"C:\missing\photo.png", &[]).unwrap(),
            None
        );
        assert_eq!(
            read_image_preview_data_url(r"C:\Windows\explorer.exe", &[]).unwrap(),
            None
        );
    }

    #[test]
    fn deduplicates_user_scan_roots_with_custom_folders() {
        let dir = tempfile::tempdir().unwrap();
        let dir_str = dir.path().to_string_lossy().to_string();
        let desktop_dup = std::env::var("USERPROFILE")
            .map(|p| PathBuf::from(p).join("Desktop").to_string_lossy().to_string())
            .unwrap_or_default();

        let roots = user_scan_roots(&[dir_str.clone(), dir_str, desktop_dup]);
        let target_canon = std::fs::canonicalize(dir.path()).unwrap();
        let matches = roots
            .iter()
            .filter(|r| std::fs::canonicalize(r).ok().as_ref() == Some(&target_canon))
            .count();
        assert_eq!(matches, 1);
    }

    #[test]
    fn caches_scan_results_within_ttl_and_invalidates() {
        let dir = tempfile::tempdir().unwrap();
        let first_file = dir.path().join("alpha.txt");
        std::fs::write(&first_file, "one").unwrap();

        invalidate_file_cache();
        let roots = vec![dir.path().to_path_buf()];
        let initial = search_files_in_roots(&roots, "", "all", false, 50);
        assert_eq!(initial.len(), 1);

        let second_file = dir.path().join("beta.txt");
        std::fs::write(&second_file, "two").unwrap();

        // Within 30s TTL: returns cached 1 file
        let cached = search_files_in_roots(&roots, "", "all", false, 50);
        assert_eq!(cached.len(), 1);

        // After invalidation (or force_refresh): picks up second file
        invalidate_file_cache();
        let refreshed = search_files_in_roots(&roots, "", "all", false, 50);
        assert_eq!(refreshed.len(), 2);
    }

    #[test]
    fn allows_image_preview_inside_custom_folder_outside_profile() {
        let fake_profile = tempfile::tempdir().unwrap();
        let custom_dir = tempfile::tempdir().unwrap();
        let img_path = custom_dir.path().join("logo.png");
        std::fs::write(&img_path, [0x89, 0x50, 0x4E, 0x47]).unwrap();

        let canon_profile = std::fs::canonicalize(fake_profile.path()).unwrap();
        let canon_img = std::fs::canonicalize(&img_path).unwrap();

        assert!(!is_path_allowed_in_roots(
            &canon_img,
            Some(&canon_profile),
            &[]
        ));
        assert!(is_path_allowed_in_roots(
            &canon_img,
            Some(&canon_profile),
            &[custom_dir.path().to_string_lossy().to_string()]
        ));

        let data_url = read_image_preview_data_url(
            &img_path.to_string_lossy(),
            &[custom_dir.path().to_string_lossy().to_string()],
        )
        .unwrap();
        assert!(data_url
            .as_deref()
            .unwrap_or("")
            .starts_with("data:image/png;base64,"));
    }

    #[test]
    fn reads_and_truncates_text_and_code_previews() {
        let custom_dir = tempfile::tempdir().unwrap();
        let allowed = vec![custom_dir.path().to_string_lossy().to_string()];

        let rs_path = custom_dir.path().join("sample.rs");
        let lines: Vec<String> = (1..=75).map(|i| format!("let x{i} = {i};")).collect();
        std::fs::write(&rs_path, lines.join("\n")).unwrap();

        // Rejected when custom folder is not allowed (only if outside profile, so use fake profile helper + direct read check)
        let preview = read_file_preview(&rs_path.to_string_lossy(), &allowed)
            .unwrap()
            .expect("expected text preview");
        assert_eq!(preview.kind, "text");
        assert!(preview.truncated);
        assert_eq!(preview.content.lines().count(), 60);
        assert!(preview.content.starts_with("let x1 = 1;"));

        // Rejects NUL-containing binary masquerading as .log
        let bin_path = custom_dir.path().join("bad.log");
        std::fs::write(&bin_path, b"hello\x00world").unwrap();
        assert_eq!(
            read_file_preview(&bin_path.to_string_lossy(), &allowed).unwrap(),
            None
        );

        // Rejects path outside allowed roots via is_path_allowed_in_roots
        let fake_profile = tempfile::tempdir().unwrap();
        let canon_profile = std::fs::canonicalize(fake_profile.path()).unwrap();
        let canon_rs = std::fs::canonicalize(&rs_path).unwrap();
        assert!(!is_path_allowed_in_roots(&canon_rs, Some(&canon_profile), &[]));
    }
}
