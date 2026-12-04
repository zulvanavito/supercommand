use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use chrono::Utc;
use tauri::{AppHandle, Emitter};

use crate::db::Database;
use crate::services::win32_focus;

static SUPPRESS_SELF_UPDATE: AtomicBool = AtomicBool::new(false);

pub struct ClipboardImage {
    pub data_url: String,
    pub width: u32,
    pub height: u32,
    pub byte_len: usize,
}

pub fn start_clipboard_monitor(app: AppHandle, db: Database) {
    #[cfg(windows)]
    std::thread::spawn(move || {
        run_windows_clipboard_loop(app, db);
    });
}

pub fn set_clipboard_text(text: &str) -> Result<(), String> {
    SUPPRESS_SELF_UPDATE.store(true, Ordering::SeqCst);
    let res = write_windows_clipboard_text(text);
    if res.is_err() {
        SUPPRESS_SELF_UPDATE.store(false, Ordering::SeqCst);
    }
    res
}

pub fn set_clipboard_image(data_url: &str) -> Result<(), String> {
    SUPPRESS_SELF_UPDATE.store(true, Ordering::SeqCst);
    let res = write_windows_clipboard_image(data_url);
    if res.is_err() {
        SUPPRESS_SELF_UPDATE.store(false, Ordering::SeqCst);
    }
    res
}

pub fn set_clipboard_files(paths: &[String]) -> Result<(), String> {
    SUPPRESS_SELF_UPDATE.store(true, Ordering::SeqCst);
    let res = write_windows_clipboard_files(paths);
    if res.is_err() {
        SUPPRESS_SELF_UPDATE.store(false, Ordering::SeqCst);
    }
    res
}

pub fn get_clipboard_text() -> Option<String> {
    #[cfg(windows)]
    {
        read_windows_clipboard_text()
    }
    #[cfg(not(windows))]
    {
        None
    }
}

#[cfg(windows)]
struct ClipboardGuard;

#[cfg(windows)]
impl Drop for ClipboardGuard {
    fn drop(&mut self) {
        unsafe {
            let _ = windows::Win32::System::DataExchange::CloseClipboard();
        }
    }
}

#[cfg(windows)]
fn open_clipboard_with_retry() -> Option<ClipboardGuard> {
    use windows::Win32::System::DataExchange::OpenClipboard;

    for attempt in 0..5 {
        if unsafe { OpenClipboard(None) }.is_ok() {
            return Some(ClipboardGuard);
        }
        if attempt < 4 {
            std::thread::sleep(std::time::Duration::from_millis(15));
        }
    }
    None
}

#[cfg(windows)]
fn write_windows_clipboard_bytes(format: u32, bytes: &[u8]) -> Result<(), String> {
    use windows::Win32::Foundation::{HANDLE, HGLOBAL};
    use windows::Win32::System::DataExchange::{EmptyClipboard, SetClipboardData};
    use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};

    let _guard = open_clipboard_with_retry().ok_or_else(|| "Could not open clipboard".to_string())?;
    unsafe {
        if EmptyClipboard().is_err() {
            return Err("Could not empty clipboard".to_string());
        }
        let hmem: HGLOBAL = GlobalAlloc(GMEM_MOVEABLE, bytes.len()).map_err(|e| e.to_string())?;
        let ptr = GlobalLock(hmem) as *mut u8;
        if ptr.is_null() {
            return Err("GlobalLock failed".to_string());
        }
        std::ptr::copy_nonoverlapping(bytes.as_ptr(), ptr, bytes.len());
        let _ = GlobalUnlock(hmem);

        SetClipboardData(format, HANDLE(hmem.0)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(windows)]
fn write_windows_clipboard_text(text: &str) -> Result<(), String> {
    use windows::Win32::System::Ole::CF_UNICODETEXT;

    let mut utf16: Vec<u16> = text.encode_utf16().collect();
    utf16.push(0);
    let bytes = unsafe {
        std::slice::from_raw_parts(utf16.as_ptr() as *const u8, utf16.len() * 2)
    };
    write_windows_clipboard_bytes(CF_UNICODETEXT.0 as u32, bytes)
}

#[cfg(not(windows))]
fn write_windows_clipboard_text(_text: &str) -> Result<(), String> {
    Err("Clipboard write requires Windows".to_string())
}

#[cfg(windows)]
fn write_windows_clipboard_image(data_url: &str) -> Result<(), String> {
    use windows::Win32::System::Ole::CF_DIB;

    let dib_bytes = png_data_url_to_dib_bytes(data_url)?;
    write_windows_clipboard_bytes(CF_DIB.0 as u32, &dib_bytes)
}

#[cfg(not(windows))]
fn write_windows_clipboard_image(_data_url: &str) -> Result<(), String> {
    Err("Clipboard write requires Windows".to_string())
}

#[cfg(windows)]
fn write_windows_clipboard_files(paths: &[String]) -> Result<(), String> {
    use windows::Win32::System::Ole::CF_HDROP;

    let bytes = files_to_hdrop_bytes(paths)?;
    write_windows_clipboard_bytes(CF_HDROP.0 as u32, &bytes)
}

#[cfg(not(windows))]
fn write_windows_clipboard_files(_paths: &[String]) -> Result<(), String> {
    Err("Clipboard write requires Windows".to_string())
}

pub(crate) fn files_to_hdrop_bytes(paths: &[String]) -> Result<Vec<u8>, String> {
    let clean: Vec<&str> = paths.iter().map(|s| s.trim()).filter(|s| !s.is_empty()).collect();
    if clean.is_empty() {
        return Err("No file paths to copy".to_string());
    }
    let mut out = Vec::with_capacity(64);
    // DROPFILES header (20 bytes): pFiles=20, pt=(0,0), fNC=0, fWide=1
    out.extend_from_slice(&20u32.to_le_bytes());
    out.extend_from_slice(&0i32.to_le_bytes());
    out.extend_from_slice(&0i32.to_le_bytes());
    out.extend_from_slice(&0i32.to_le_bytes());
    out.extend_from_slice(&1i32.to_le_bytes());

    for path in clean {
        for code in path.encode_utf16() {
            out.extend_from_slice(&code.to_le_bytes());
        }
        out.extend_from_slice(&0u16.to_le_bytes());
    }
    out.extend_from_slice(&0u16.to_le_bytes());
    Ok(out)
}

pub(crate) fn png_data_url_to_dib_bytes(data_url: &str) -> Result<Vec<u8>, String> {
    use base64::Engine as _;
    use std::io::Cursor;

    let encoded = data_url
        .strip_prefix("data:image/png;base64,")
        .ok_or_else(|| "Unsupported image clipboard format".to_string())?;
    let png_bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded)
        .map_err(|e| format!("Invalid image base64: {e}"))?;

    let mut decoder = png::Decoder::new(Cursor::new(&png_bytes));
    decoder.set_transformations(png::Transformations::normalize_to_color8());
    let mut reader = decoder
        .read_info()
        .map_err(|e| format!("Invalid PNG header: {e}"))?;
    let buf_size = reader
        .output_buffer_size()
        .ok_or_else(|| "Invalid PNG buffer size".to_string())?;
    let mut buf = vec![0u8; buf_size];
    let info = reader
        .next_frame(&mut buf)
        .map_err(|e| format!("Failed to decode PNG frame: {e}"))?;

    let w = info.width;
    let h = info.height;
    let pixel_bytes = &buf[..info.buffer_size()];
    let row_stride = pixel_bytes.len() / (h as usize);

    let image_size = (w as usize)
        .checked_mul(h as usize)
        .and_then(|n| n.checked_mul(4))
        .ok_or_else(|| "Image dimensions overflow".to_string())?;
    let mut dib = Vec::with_capacity(40 + image_size);

    // BITMAPINFOHEADER (40 bytes, bottom-up 32bpp BI_RGB)
    dib.extend_from_slice(&40u32.to_le_bytes());
    dib.extend_from_slice(&(w as i32).to_le_bytes());
    dib.extend_from_slice(&(h as i32).to_le_bytes());
    dib.extend_from_slice(&1u16.to_le_bytes());
    dib.extend_from_slice(&32u16.to_le_bytes());
    dib.extend_from_slice(&0u32.to_le_bytes()); // BI_RGB
    dib.extend_from_slice(&(image_size as u32).to_le_bytes());
    dib.extend_from_slice(&0i32.to_le_bytes());
    dib.extend_from_slice(&0i32.to_le_bytes());
    dib.extend_from_slice(&0u32.to_le_bytes());
    dib.extend_from_slice(&0u32.to_le_bytes());

    for y in (0..h as usize).rev() {
        let row = &pixel_bytes[y * row_stride..(y + 1) * row_stride];
        match info.color_type {
            png::ColorType::Rgba => {
                for px in row.chunks_exact(4).take(w as usize) {
                    dib.extend_from_slice(&[px[2], px[1], px[0], px[3]]);
                }
            }
            png::ColorType::Rgb => {
                for px in row.chunks_exact(3).take(w as usize) {
                    dib.extend_from_slice(&[px[2], px[1], px[0], 255]);
                }
            }
            png::ColorType::GrayscaleAlpha => {
                for px in row.chunks_exact(2).take(w as usize) {
                    dib.extend_from_slice(&[px[0], px[0], px[0], px[1]]);
                }
            }
            png::ColorType::Grayscale => {
                for &g in row.iter().take(w as usize) {
                    dib.extend_from_slice(&[g, g, g, 255]);
                }
            }
            other => {
                return Err(format!("Unsupported PNG color type: {other:?}"));
            }
        }
    }

    Ok(dib)
}

#[cfg(windows)]
fn read_windows_clipboard_text() -> Option<String> {
    use windows::Win32::Foundation::HGLOBAL;
    use windows::Win32::System::DataExchange::GetClipboardData;
    use windows::Win32::System::Memory::{GlobalLock, GlobalUnlock};
    use windows::Win32::System::Ole::CF_UNICODETEXT;

    let _guard = open_clipboard_with_retry()?;
    unsafe {
        let Ok(handle) = GetClipboardData(CF_UNICODETEXT.0 as u32) else {
            return None;
        };
        if handle.0.is_null() {
            return None;
        }
        let hglobal = HGLOBAL(handle.0);
        let ptr = GlobalLock(hglobal) as *const u16;
        if ptr.is_null() {
            return None;
        }
        let mut len = 0usize;
        while *ptr.add(len) != 0 {
            len += 1;
            if len > 2_000_000 {
                break;
            }
        }
        let slice = std::slice::from_raw_parts(ptr, len);
        let text = String::from_utf16_lossy(slice);
        let _ = GlobalUnlock(hglobal);
        if text.is_empty() {
            None
        } else {
            Some(text)
        }
    }
}

#[cfg(windows)]
fn read_windows_clipboard_image() -> Option<ClipboardImage> {
    use base64::Engine as _;
    use std::mem::size_of;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Gdi::{
        GetDC, GetDIBits, GetObjectW, ReleaseDC, BITMAP, BITMAPINFO, BITMAPINFOHEADER, BI_RGB,
        DIB_RGB_COLORS, HBITMAP, HDC, HGDIOBJ,
    };
    use windows::Win32::System::DataExchange::GetClipboardData;
    use windows::Win32::System::Ole::CF_BITMAP;

    struct ScreenDc(HDC);
    impl Drop for ScreenDc {
        fn drop(&mut self) {
            if !self.0.is_invalid() {
                unsafe {
                    let _ = ReleaseDC(HWND::default(), self.0);
                }
            }
        }
    }

    let _guard = open_clipboard_with_retry()?;
    unsafe {
        let Ok(handle) = GetClipboardData(CF_BITMAP.0 as u32) else {
            return None;
        };
        if handle.0.is_null() {
            return None;
        }
        // Handle returned by GetClipboardData belongs to Windows clipboard; do not DeleteObject.
        let hbmp = HBITMAP(handle.0);
        let mut bmp = BITMAP::default();
        if GetObjectW(
            HGDIOBJ(hbmp.0),
            size_of::<BITMAP>() as i32,
            Some(&mut bmp as *mut BITMAP as *mut _),
        ) == 0
        {
            return None;
        }

        let w = bmp.bmWidth;
        let h = bmp.bmHeight.abs();
        if w <= 0 || h <= 0 || w > 8192 || h > 8192 {
            return None;
        }

        let dc = ScreenDc(GetDC(HWND::default()));
        if dc.0.is_invalid() {
            return None;
        }

        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                biHeight: -h,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };

        let mut rgba = vec![0u8; (w as usize) * (h as usize) * 4];
        if GetDIBits(
            dc.0,
            hbmp,
            0,
            h as u32,
            Some(rgba.as_mut_ptr() as *mut _),
            &mut bmi,
            DIB_RGB_COLORS,
        ) == 0
        {
            return None;
        }

        let mut has_alpha = false;
        for px in rgba.chunks_exact_mut(4) {
            px.swap(0, 2); // BGRA -> RGBA
            if px[3] != 0 {
                has_alpha = true;
            }
        }
        if !has_alpha {
            for px in rgba.chunks_exact_mut(4) {
                px[3] = 255;
            }
        }

        let mut png_buf = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut png_buf, w as u32, h as u32);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            let mut writer = encoder.write_header().ok()?;
            writer.write_image_data(&rgba).ok()?;
        }

        let byte_len = png_buf.len();
        let encoded = base64::engine::general_purpose::STANDARD.encode(&png_buf);
        Some(ClipboardImage {
            data_url: format!("data:image/png;base64,{encoded}"),
            width: w as u32,
            height: h as u32,
            byte_len,
        })
    }
}

#[cfg(windows)]
struct MonitorContext {
    app: AppHandle,
    db: Database,
    last_hash: Arc<std::sync::Mutex<String>>,
}

#[cfg(windows)]
fn run_windows_clipboard_loop(app: AppHandle, db: Database) {
    use windows::core::w;
    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows::Win32::System::DataExchange::{
        AddClipboardFormatListener, RemoveClipboardFormatListener,
    };
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GetMessageW,
        GetWindowLongPtrW, RegisterClassW, SetWindowLongPtrW, TranslateMessage, GWLP_USERDATA,
        HWND_MESSAGE, MSG, WM_CLIPBOARDUPDATE, WNDCLASSW,
    };

    unsafe extern "system" fn wnd_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        if msg == WM_CLIPBOARDUPDATE {
            let ptr = GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *const MonitorContext;
            if !ptr.is_null() {
                let ctx = &*ptr;
                handle_clipboard_event(ctx);
            }
            return LRESULT(0);
        }
        DefWindowProcW(hwnd, msg, wparam, lparam)
    }

    unsafe {
        let hinstance = GetModuleHandleW(None).unwrap_or_default();
        let class_name = w!("SuperCommandClipboardMonitor");
        let wc = WNDCLASSW {
            lpfnWndProc: Some(wnd_proc),
            hInstance: hinstance.into(),
            lpszClassName: class_name,
            ..Default::default()
        };
        RegisterClassW(&wc);

        let hwnd = match CreateWindowExW(
            Default::default(),
            class_name,
            w!("ClipboardMonitor"),
            Default::default(),
            0,
            0,
            0,
            0,
            HWND_MESSAGE,
            None,
            hinstance,
            None,
        ) {
            Ok(h) => h,
            Err(_) => return,
        };

        let ctx = Box::new(MonitorContext {
            app,
            db,
            last_hash: Arc::new(std::sync::Mutex::new(String::new())),
        });
        let ctx_ptr = Box::into_raw(ctx);
        SetWindowLongPtrW(hwnd, GWLP_USERDATA, ctx_ptr as isize);

        if AddClipboardFormatListener(hwnd).is_err() {
            let _ = DestroyWindow(hwnd);
            let _ = Box::from_raw(ctx_ptr);
            return;
        }

        let mut msg = MSG::default();
        while GetMessageW(&mut msg, HWND::default(), 0, 0).into() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }

        let _ = RemoveClipboardFormatListener(hwnd);
        let _ = DestroyWindow(hwnd);
        let _ = Box::from_raw(ctx_ptr);
    }
}

#[cfg(windows)]
fn read_windows_clipboard_files() -> Option<Vec<String>> {
    use windows::Win32::System::DataExchange::GetClipboardData;
    use windows::Win32::System::Ole::CF_HDROP;
    use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};

    let _guard = open_clipboard_with_retry()?;
    unsafe {
        let Ok(handle) = GetClipboardData(CF_HDROP.0 as u32) else {
            return None;
        };
        if handle.0.is_null() {
            return None;
        }
        let hdrop = HDROP(handle.0);
        let count = DragQueryFileW(hdrop, 0xFFFFFFFF, None);
        if count == 0 {
            return None;
        }
        let mut paths = Vec::with_capacity(count as usize);
        for i in 0..count {
            let len = DragQueryFileW(hdrop, i, None);
            if len == 0 || len > 32_768 {
                continue;
            }
            let mut buf = vec![0u16; (len as usize) + 1];
            let copied = DragQueryFileW(hdrop, i, Some(&mut buf));
            if copied > 0 {
                paths.push(String::from_utf16_lossy(&buf[..copied as usize]));
            }
        }
        if paths.is_empty() {
            None
        } else {
            Some(paths)
        }
    }
}

#[cfg(windows)]
enum CapturedClipboard {
    Files(Vec<String>),
    Text(String),
    Image(ClipboardImage),
}

#[cfg(windows)]
fn handle_clipboard_event(ctx: &MonitorContext) {
    use sha2::{Digest, Sha256};

    if SUPPRESS_SELF_UPDATE.swap(false, Ordering::SeqCst) {
        return;
    }

    let (app_name, app_path) = win32_focus::get_foreground_process_info();
    let Ok(settings) = ctx.db.load_settings() else {
        return;
    };
    if let Some(ref proc_name) = app_name {
        if settings
            .excluded_apps
            .iter()
            .any(|ex| ex.eq_ignore_ascii_case(proc_name))
        {
            return;
        }
    }

    let captured = if let Some(files) = read_windows_clipboard_files() {
        CapturedClipboard::Files(files)
    } else if let Some(text) = read_windows_clipboard_text() {
        if !text.trim().is_empty() {
            CapturedClipboard::Text(text)
        } else if let Some(img) = read_windows_clipboard_image() {
            CapturedClipboard::Image(img)
        } else {
            return;
        }
    } else if let Some(img) = read_windows_clipboard_image() {
        CapturedClipboard::Image(img)
    } else {
        return;
    };

    let joined_files = match &captured {
        CapturedClipboard::Files(paths) => Some(paths.join("\n")),
        _ => None,
    };
    let content_bytes: &[u8] = match &captured {
        CapturedClipboard::Files(_) => joined_files.as_deref().unwrap_or("").as_bytes(),
        CapturedClipboard::Text(t) => t.as_bytes(),
        CapturedClipboard::Image(img) => img.data_url.as_bytes(),
    };
    let mut hasher = Sha256::new();
    hasher.update(content_bytes);
    let hash = format!("{:x}", hasher.finalize());

    if let Ok(mut prev) = ctx.last_hash.lock() {
        if *prev == hash {
            return;
        }
        *prev = hash;
    }

    let now = Utc::now().timestamp();
    let _ = ctx
        .db
        .prune_clipboard_retention(&settings.clipboard_retention, now);

    let saved = match captured {
        CapturedClipboard::Files(files) => ctx.db.upsert_clipboard_files(
            &files,
            app_name.as_deref(),
            app_path.as_deref(),
            now,
        ),
        CapturedClipboard::Text(text) => ctx.db.upsert_clipboard_text(
            &text,
            app_name.as_deref(),
            app_path.as_deref(),
            now,
        ),
        CapturedClipboard::Image(img) => ctx.db.upsert_clipboard_image(
            &img.data_url,
            img.width,
            img.height,
            img.byte_len,
            app_name.as_deref(),
            app_path.as_deref(),
            now,
        ),
    };
    if let Ok(entry) = saved {
        let _ = ctx.app.emit("clipboard-updated", entry);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::Engine as _;

    #[test]
    fn converts_png_data_url_to_bottom_up_dib() {
        // 1x2 RGBA PNG: top row pure red (255,0,0,255), bottom row pure blue (0,0,255,255)
        let rgba = [255, 0, 0, 255, 0, 0, 255, 255];
        let mut png_buf = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut png_buf, 1, 2);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            let mut writer = encoder.write_header().unwrap();
            writer.write_image_data(&rgba).unwrap();
        }
        let data_url = format!(
            "data:image/png;base64,{}",
            base64::engine::general_purpose::STANDARD.encode(&png_buf)
        );

        let dib = png_data_url_to_dib_bytes(&data_url).unwrap();
        assert_eq!(dib.len(), 40 + 8);
        assert_eq!(u32::from_le_bytes(dib[0..4].try_into().unwrap()), 40);
        assert_eq!(i32::from_le_bytes(dib[4..8].try_into().unwrap()), 1);
        assert_eq!(i32::from_le_bytes(dib[8..12].try_into().unwrap()), 2);
        // Bottom row (blue) comes first in bottom-up CF_DIB in BGRA order
        assert_eq!(&dib[40..44], &[255, 0, 0, 255]);
        // Top row (red) comes second in BGRA order
        assert_eq!(&dib[44..48], &[0, 0, 255, 255]);
    }

    #[test]
    fn builds_valid_hdrop_bytes_with_double_null_utf16() {
        let bytes = files_to_hdrop_bytes(&[
            r"C:\A.txt".to_string(),
            r"D:\B.png".to_string(),
        ])
        .unwrap();

        assert_eq!(u32::from_le_bytes(bytes[0..4].try_into().unwrap()), 20);
        assert_eq!(i32::from_le_bytes(bytes[16..20].try_into().unwrap()), 1);

        let utf16_units: Vec<u16> = bytes[20..]
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        let expected: Vec<u16> = r"C:\A.txt"
            .encode_utf16()
            .chain([0])
            .chain(r"D:\B.png".encode_utf16())
            .chain([0, 0])
            .collect();
        assert_eq!(utf16_units, expected);
    }
}
