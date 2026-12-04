use crate::models::AppEntry;

#[cfg(windows)]
pub fn extract_app_icon_data_url(app: &AppEntry) -> Option<String> {
    use std::path::Path;
    use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};

    struct ComGuard(bool);
    impl Drop for ComGuard {
        fn drop(&mut self) {
            if self.0 {
                unsafe { CoUninitialize() };
            }
        }
    }

    let _com = ComGuard(unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok() });

    let mut candidates: Vec<&str> = Vec::with_capacity(2);
    if !app.launch_target.trim().is_empty() {
        candidates.push(app.launch_target.trim());
    }
    let exec_trimmed = app.exec_path.trim();
    if !exec_trimmed.is_empty()
        && !candidates
            .iter()
            .any(|c| c.eq_ignore_ascii_case(exec_trimmed))
    {
        candidates.push(exec_trimmed);
    }

    for candidate in candidates {
        let is_shell_uri = candidate.to_ascii_lowercase().starts_with("shell:");
        if !is_shell_uri && !Path::new(candidate).exists() {
            continue;
        }
        if let Some(url) = extract_via_image_factory(candidate, is_shell_uri, 48) {
            return Some(url);
        }
        if !is_shell_uri {
            if let Some(url) = extract_via_sh_get_file_info(candidate) {
                return Some(url);
            }
        }
    }

    None
}

#[cfg(windows)]
struct OwnedHbitmap(windows::Win32::Graphics::Gdi::HBITMAP);

#[cfg(windows)]
impl Drop for OwnedHbitmap {
    fn drop(&mut self) {
        if !self.0.is_invalid() {
            unsafe {
                let _ = windows::Win32::Graphics::Gdi::DeleteObject(
                    windows::Win32::Graphics::Gdi::HGDIOBJ(self.0 .0),
                );
            }
        }
    }
}

#[cfg(windows)]
struct OwnedHicon(windows::Win32::UI::WindowsAndMessaging::HICON);

#[cfg(windows)]
impl Drop for OwnedHicon {
    fn drop(&mut self) {
        if !self.0.is_invalid() {
            unsafe {
                let _ = windows::Win32::UI::WindowsAndMessaging::DestroyIcon(self.0);
            }
        }
    }
}

#[cfg(windows)]
struct ScreenDc(windows::Win32::Graphics::Gdi::HDC);

#[cfg(windows)]
impl Drop for ScreenDc {
    fn drop(&mut self) {
        if !self.0.is_invalid() {
            unsafe {
                let _ = windows::Win32::Graphics::Gdi::ReleaseDC(
                    windows::Win32::Foundation::HWND::default(),
                    self.0,
                );
            }
        }
    }
}

#[cfg(windows)]
fn extract_via_image_factory(path: &str, allow_tile_fallback: bool, size: i32) -> Option<String> {
    use windows::core::HSTRING;
    use windows::Win32::Foundation::SIZE;
    use windows::Win32::UI::Shell::{
        IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF, SIIGBF_BIGGERSIZEOK,
        SIIGBF_ICONONLY,
    };

    let parsing_name = HSTRING::from(path);
    let factory: IShellItemImageFactory =
        unsafe { SHCreateItemFromParsingName(&parsing_name, None) }.ok()?;
    let target_size = SIZE { cx: size, cy: size };

    let hbmp = unsafe { factory.GetImage(target_size, SIIGBF_ICONONLY | SIIGBF_BIGGERSIZEOK) }
        .or_else(|err| {
            if allow_tile_fallback {
                unsafe { factory.GetImage(target_size, SIIGBF(0)) }
            } else {
                Err(err)
            }
        })
        .ok()?;

    let owned = OwnedHbitmap(hbmp);
    hbitmap_to_png_data_url(owned.0)
}

#[cfg(windows)]
fn extract_via_sh_get_file_info(path: &str) -> Option<String> {
    use std::mem::size_of;
    use windows::core::HSTRING;
    use windows::Win32::Storage::FileSystem::FILE_FLAGS_AND_ATTRIBUTES;
    use windows::Win32::UI::Shell::{SHGetFileInfoW, SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON};
    use windows::Win32::UI::WindowsAndMessaging::{GetIconInfo, ICONINFO};

    let path_h = HSTRING::from(path);
    let mut shfi = SHFILEINFOW::default();
    let res = unsafe {
        SHGetFileInfoW(
            &path_h,
            FILE_FLAGS_AND_ATTRIBUTES(0),
            Some(&mut shfi),
            size_of::<SHFILEINFOW>() as u32,
            SHGFI_ICON | SHGFI_LARGEICON,
        )
    };
    if res == 0 || shfi.hIcon.is_invalid() {
        return None;
    }

    let hicon = OwnedHicon(shfi.hIcon);
    let mut info = ICONINFO::default();
    unsafe { GetIconInfo(hicon.0, &mut info) }.ok()?;
    let _mask = OwnedHbitmap(info.hbmMask);
    let color = OwnedHbitmap(info.hbmColor);
    if color.0.is_invalid() {
        return None;
    }
    hbitmap_to_png_data_url(color.0)
}

#[cfg(windows)]
fn hbitmap_to_png_data_url(hbmp: windows::Win32::Graphics::Gdi::HBITMAP) -> Option<String> {
    use base64::Engine as _;
    use std::mem::size_of;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Gdi::{
        GetDC, GetDIBits, GetObjectW, BITMAP, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
        HGDIOBJ,
    };

    if hbmp.is_invalid() {
        return None;
    }

    let mut bmp = BITMAP::default();
    let copied = unsafe {
        GetObjectW(
            HGDIOBJ(hbmp.0),
            size_of::<BITMAP>() as i32,
            Some(&mut bmp as *mut BITMAP as *mut _),
        )
    };
    if copied == 0 {
        return None;
    }

    let w = bmp.bmWidth;
    let h = bmp.bmHeight.abs();
    if w <= 0 || h <= 0 || w > 512 || h > 512 {
        return None;
    }

    let dc = ScreenDc(unsafe { GetDC(HWND::default()) });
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
    let scanlines = unsafe {
        GetDIBits(
            dc.0,
            hbmp,
            0,
            h as u32,
            Some(rgba.as_mut_ptr() as *mut _),
            &mut bmi,
            DIB_RGB_COLORS,
        )
    };
    if scanlines == 0 {
        return None;
    }

    let mut has_alpha = false;
    let mut has_rgb = false;
    let mut maybe_premultiplied = true;
    let mut has_translucent = false;

    for px in rgba.chunks_exact_mut(4) {
        px.swap(0, 2); // BGRA -> RGBA
        let [r, g, b, a] = [px[0], px[1], px[2], px[3]];
        if a != 0 {
            has_alpha = true;
            if a < 255 {
                has_translucent = true;
            }
            if r > a || g > a || b > a {
                maybe_premultiplied = false;
            }
        }
        if r != 0 || g != 0 || b != 0 {
            has_rgb = true;
        }
    }

    if !has_alpha {
        if !has_rgb {
            return None;
        }
        for px in rgba.chunks_exact_mut(4) {
            px[3] = 255;
        }
    } else if maybe_premultiplied && has_translucent {
        // IShellItemImageFactory emits premultiplied ARGB DIBs; recover straight RGB for PNG.
        for px in rgba.chunks_exact_mut(4) {
            let a = px[3] as u32;
            if a > 0 && a < 255 {
                px[0] = ((px[0] as u32 * 255 + a / 2) / a).min(255) as u8;
                px[1] = ((px[1] as u32 * 255 + a / 2) / a).min(255) as u8;
                px[2] = ((px[2] as u32 * 255 + a / 2) / a).min(255) as u8;
            }
        }
    }

    let mut png_buf: Vec<u8> = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut png_buf, w as u32, h as u32);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().ok()?;
        writer.write_image_data(&rgba).ok()?;
    }

    let encoded = base64::engine::general_purpose::STANDARD.encode(&png_buf);
    Some(format!("data:image/png;base64,{encoded}"))
}

#[cfg(not(windows))]
pub fn extract_app_icon_data_url(_app: &AppEntry) -> Option<String> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(windows)]
    #[test]
    fn extracts_windows_explorer_icon_as_png_data_url() {
        let entry = AppEntry {
            id: "test_explorer".to_string(),
            name: "File Explorer".to_string(),
            exec_path: r"C:\Windows\explorer.exe".to_string(),
            launch_target: r"C:\Windows\explorer.exe".to_string(),
            launch_args: None,
            working_dir: None,
            source_kind: "start_menu_lnk".to_string(),
            keywords: "explorer".to_string(),
            is_pinned: false,
            updated_at: 0,
        };
        let url = extract_app_icon_data_url(&entry)
            .expect("expected explorer.exe to produce an icon data URL");
        assert!(url.starts_with("data:image/png;base64,"));
        assert!(url.len() > 64);
    }

    #[test]
    fn returns_none_for_missing_binary() {
        let entry = AppEntry {
            id: "missing_app".to_string(),
            name: "Missing".to_string(),
            exec_path: r"C:\definitely-missing\nope.exe".to_string(),
            launch_target: r"C:\definitely-missing\nope.exe".to_string(),
            launch_args: None,
            working_dir: None,
            source_kind: "registry".to_string(),
            keywords: "missing".to_string(),
            is_pinned: false,
            updated_at: 0,
        };
        assert!(extract_app_icon_data_url(&entry).is_none());
    }
}
