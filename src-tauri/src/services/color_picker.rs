use std::sync::atomic::{AtomicBool, Ordering};

use crate::models::PickedColor;

static PICKER_ACTIVE: AtomicBool = AtomicBool::new(false);

struct PickerActiveGuard;

impl Drop for PickerActiveGuard {
    fn drop(&mut self) {
        PICKER_ACTIVE.store(false, Ordering::SeqCst);
    }
}

pub fn rgb_to_hsl(r: u8, g: u8, b: u8) -> (u16, u8, u8) {
    let rf = r as f64 / 255.0;
    let gf = g as f64 / 255.0;
    let bf = b as f64 / 255.0;

    let max = rf.max(gf).max(bf);
    let min = rf.min(gf).min(bf);
    let l = (max + min) / 2.0;

    if (max - min).abs() < f64::EPSILON {
        return (0, 0, (l * 100.0).round() as u8);
    }

    let d = max - min;
    let s = if l > 0.5 {
        d / (2.0 - max - min)
    } else {
        d / (max + min)
    };

    let h = if (max - rf).abs() < f64::EPSILON {
        let seg = (gf - bf) / d;
        if gf < bf {
            seg + 6.0
        } else {
            seg
        }
    } else if (max - gf).abs() < f64::EPSILON {
        (bf - rf) / d + 2.0
    } else {
        (rf - gf) / d + 4.0
    } * 60.0;

    (
        (h.round() as u16) % 360,
        (s * 100.0).round() as u8,
        (l * 100.0).round() as u8,
    )
}

pub fn format_picked_color(r: u8, g: u8, b: u8, x: i32, y: i32) -> PickedColor {
    let (h, s, l) = rgb_to_hsl(r, g, b);
    PickedColor {
        r,
        g,
        b,
        hex: format!("#{r:02X}{g:02X}{b:02X}"),
        hex_lower: format!("#{r:02x}{g:02x}{b:02x}"),
        rgb: format!("rgb({r}, {g}, {b})"),
        hsl: format!("hsl({h}, {s}%, {l}%)"),
        x,
        y,
    }
}

pub fn sample_bgra_pixel(
    pixels: &[u8],
    width: usize,
    height: usize,
    local_x: i32,
    local_y: i32,
) -> (u8, u8, u8) {
    if width == 0 || height == 0 || pixels.len() < width * height * 4 {
        return (0, 0, 0);
    }
    let cx = local_x.clamp(0, width.saturating_sub(1) as i32) as usize;
    let cy = local_y.clamp(0, height.saturating_sub(1) as i32) as usize;
    let idx = (cy * width + cx) * 4;
    // BGRA memory layout -> (R, G, B)
    (pixels[idx + 2], pixels[idx + 1], pixels[idx])
}

pub fn pick_screen_color() -> Result<Option<PickedColor>, String> {
    if PICKER_ACTIVE
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("Color picker is already active".to_string());
    }
    let _guard = PickerActiveGuard;

    #[cfg(windows)]
    {
        imp::run_overlay()
    }
    #[cfg(not(windows))]
    {
        Err("Color picker requires Windows".to_string())
    }
}

#[cfg(windows)]
mod imp {
    use std::ffi::c_void;
    use std::sync::Once;

    use windows::core::{w, PCWSTR};
    use windows::Win32::Foundation::{COLORREF, HINSTANCE, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
    use windows::Win32::Graphics::Gdi::{
        BeginPaint, BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, CreateFontW,
        CreatePen, CreateSolidBrush, DeleteDC, DeleteObject, DrawTextW, EndPaint,
        GetDC, GetDIBits, InvalidateRect, Rectangle, ReleaseDC, SelectObject, SetBkMode,
        SetStretchBltMode, SetTextColor, StretchBlt, BITMAPINFO, BITMAPINFOHEADER, BI_RGB,
        CLEARTYPE_QUALITY, CLIP_DEFAULT_PRECIS, COLORONCOLOR, DEFAULT_CHARSET, DEFAULT_PITCH,
        DIB_RGB_COLORS, DT_LEFT, DT_SINGLELINE, DT_VCENTER, FF_SWISS, FW_BOLD, FW_NORMAL, HBITMAP,
        HDC, HFONT, HGDIOBJ, OUT_DEFAULT_PRECIS, PAINTSTRUCT, PS_SOLID, SRCCOPY, TRANSPARENT,
    };
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        ReleaseCapture, SetCapture, SetFocus, VK_DOWN, VK_ESCAPE, VK_LEFT, VK_RETURN, VK_RIGHT,
        VK_SPACE, VK_UP,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GetCursorPos,
        GetMessageW, GetSystemMetrics, GetWindowLongPtrW, LoadCursorW, PostQuitMessage,
        RegisterClassW, SetCursor, SetCursorPos, SetForegroundWindow, SetWindowLongPtrW,
        TranslateMessage, CREATESTRUCTW, GWLP_USERDATA, IDC_CROSS, MSG, SM_CXVIRTUALSCREEN,
        SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN, WM_DESTROY, WM_ERASEBKGND,
        WM_KEYDOWN, WM_LBUTTONDOWN, WM_MOUSEMOVE, WM_NCCREATE, WM_PAINT, WM_RBUTTONDOWN,
        WM_SETCURSOR, WNDCLASSW, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_POPUP, WS_VISIBLE,
    };

    use super::{format_picked_color, sample_bgra_pixel};
    use crate::models::PickedColor;

    const LOUPE_GRID: i32 = 11;
    const LOUPE_HALF: i32 = 5;
    const LOUPE_ZOOM_PX: i32 = 132; // 11 * 12
    const CARD_W: i32 = 148;
    const CARD_H: i32 = 192;
    const CARD_OFFSET: i32 = 22;

    static REGISTER_CLASS: Once = Once::new();

    struct OverlayState {
        vx: i32,
        vy: i32,
        vw: i32,
        vh: i32,
        screen_mem_dc: HDC,
        back_dc: HDC,
        pixels: Vec<u8>,
        font_hex: HFONT,
        font_rgb: HFONT,
        cursor_local_x: i32,
        cursor_local_y: i32,
        prev_card_rect: Option<RECT>,
        picked: Option<PickedColor>,
    }

    impl OverlayState {
        fn current_color(&self) -> (u8, u8, u8) {
            sample_bgra_pixel(
                &self.pixels,
                self.vw.max(0) as usize,
                self.vh.max(0) as usize,
                self.cursor_local_x,
                self.cursor_local_y,
            )
        }

        fn card_rect(&self) -> RECT {
            let mut left = self.cursor_local_x + CARD_OFFSET;
            let mut top = self.cursor_local_y + CARD_OFFSET;
            if left + CARD_W > self.vw - 8 {
                left = self.cursor_local_x - CARD_OFFSET - CARD_W;
            }
            if top + CARD_H > self.vh - 8 {
                top = self.cursor_local_y - CARD_OFFSET - CARD_H;
            }
            left = left.clamp(0, (self.vw - CARD_W).max(0));
            top = top.clamp(0, (self.vh - CARD_H).max(0));
            RECT {
                left,
                top,
                right: left + CARD_W,
                bottom: top + CARD_H,
            }
        }

        fn sync_cursor_pos(&mut self) {
            let mut pt = POINT::default();
            if unsafe { GetCursorPos(&mut pt) }.is_ok() {
                self.cursor_local_x = (pt.x - self.vx).clamp(0, (self.vw - 1).max(0));
                self.cursor_local_y = (pt.y - self.vy).clamp(0, (self.vh - 1).max(0));
            }
        }

        fn commit_pick(&mut self) {
            self.sync_cursor_pos();
            let (r, g, b) = self.current_color();
            self.picked = Some(format_picked_color(
                r,
                g,
                b,
                self.vx + self.cursor_local_x,
                self.vy + self.cursor_local_y,
            ));
        }
    }

    fn class_name() -> PCWSTR {
        w!("SuperCommandColorPickerOverlay")
    }

    fn register_overlay_class(hinstance: HINSTANCE) {
        REGISTER_CLASS.call_once(|| unsafe {
            let cross = LoadCursorW(None, IDC_CROSS).unwrap_or_default();
            let wc = WNDCLASSW {
                lpfnWndProc: Some(wnd_proc),
                hInstance: hinstance,
                hCursor: cross,
                lpszClassName: class_name(),
                ..Default::default()
            };
            let _ = RegisterClassW(&wc);
        });
    }

    fn draw_loupe_card(hdc: HDC, state: &mut OverlayState) {
        let card = state.card_rect();
        state.prev_card_rect = Some(card);

        unsafe {
            let bg_brush = CreateSolidBrush(COLORREF(0x001B_1818)); // #18181B
            let border_pen = CreatePen(PS_SOLID, 1, COLORREF(0x0052_4B4B)); // #4B4B52
            let old_pen = SelectObject(hdc, HGDIOBJ(border_pen.0));
            let old_brush = SelectObject(hdc, HGDIOBJ(bg_brush.0));
            let _ = Rectangle(hdc, card.left, card.top, card.right, card.bottom);
            SelectObject(hdc, old_brush);
            SelectObject(hdc, old_pen);
            let _ = DeleteObject(HGDIOBJ(bg_brush.0));
            let _ = DeleteObject(HGDIOBJ(border_pen.0));

            let zoom_left = card.left + 8;
            let zoom_top = card.top + 8;
            let max_src_x = (state.vw - LOUPE_GRID).max(0);
            let max_src_y = (state.vh - LOUPE_GRID).max(0);
            let src_x = (state.cursor_local_x - LOUPE_HALF).clamp(0, max_src_x);
            let src_y = (state.cursor_local_y - LOUPE_HALF).clamp(0, max_src_y);
            let offset_x = state.cursor_local_x - src_x;
            let offset_y = state.cursor_local_y - src_y;

            let _ = SetStretchBltMode(hdc, COLORONCOLOR);
            let _ = StretchBlt(
                hdc,
                zoom_left,
                zoom_top,
                LOUPE_ZOOM_PX,
                LOUPE_ZOOM_PX,
                state.screen_mem_dc,
                src_x,
                src_y,
                LOUPE_GRID,
                LOUPE_GRID,
                SRCCOPY,
            );

            // Inner border around zoomed grid
            let grid_border_pen = CreatePen(PS_SOLID, 1, COLORREF(0x003A_3A40));
            let null_brush = windows::Win32::Graphics::Gdi::GetStockObject(
                windows::Win32::Graphics::Gdi::NULL_BRUSH,
            );
            let prev_p = SelectObject(hdc, HGDIOBJ(grid_border_pen.0));
            let prev_b = SelectObject(hdc, null_brush);
            let _ = Rectangle(
                hdc,
                zoom_left,
                zoom_top,
                zoom_left + LOUPE_ZOOM_PX,
                zoom_top + LOUPE_ZOOM_PX,
            );

            // High-contrast center pixel reticle
            let cell_sz = LOUPE_ZOOM_PX / LOUPE_GRID; // 12px
            let cx = zoom_left + offset_x * cell_sz;
            let cy = zoom_top + offset_y * cell_sz;
            let black_pen = CreatePen(PS_SOLID, 1, COLORREF(0x0000_0000));
            let white_pen = CreatePen(PS_SOLID, 1, COLORREF(0x00FF_FFFF));
            SelectObject(hdc, HGDIOBJ(black_pen.0));
            let _ = Rectangle(hdc, cx - 1, cy - 1, cx + cell_sz + 1, cy + cell_sz + 1);
            SelectObject(hdc, HGDIOBJ(white_pen.0));
            let _ = Rectangle(hdc, cx, cy, cx + cell_sz, cy + cell_sz);
            SelectObject(hdc, prev_p);
            SelectObject(hdc, prev_b);
            let _ = DeleteObject(HGDIOBJ(grid_border_pen.0));
            let _ = DeleteObject(HGDIOBJ(black_pen.0));
            let _ = DeleteObject(HGDIOBJ(white_pen.0));

            let (r, g, b) = state.current_color();
            let swatch_color = COLORREF((r as u32) | ((g as u32) << 8) | ((b as u32) << 16));
            let swatch_brush = CreateSolidBrush(swatch_color);
            let swatch_pen = CreatePen(PS_SOLID, 1, COLORREF(0x005C_5C66));
            let sp = SelectObject(hdc, HGDIOBJ(swatch_pen.0));
            let sb = SelectObject(hdc, HGDIOBJ(swatch_brush.0));
            let sw_left = card.left + 8;
            let sw_top = zoom_top + LOUPE_ZOOM_PX + 10;
            let _ = Rectangle(hdc, sw_left, sw_top, sw_left + 26, sw_top + 26);
            SelectObject(hdc, sp);
            SelectObject(hdc, sb);
            let _ = DeleteObject(HGDIOBJ(swatch_brush.0));
            let _ = DeleteObject(HGDIOBJ(swatch_pen.0));

            let _ = SetBkMode(hdc, TRANSPARENT);
            let _ = SetTextColor(hdc, COLORREF(0x00F4_F4F5));
            let prev_font = SelectObject(hdc, HGDIOBJ(state.font_hex.0));
            let hex_str = format!("#{r:02X}{g:02X}{b:02X}");
            let mut hex_w: Vec<u16> = hex_str.encode_utf16().collect();
            let mut hex_rect = RECT {
                left: sw_left + 34,
                top: sw_top - 2,
                right: card.right - 8,
                bottom: sw_top + 14,
            };
            let _ = DrawTextW(
                hdc,
                &mut hex_w,
                &mut hex_rect,
                DT_LEFT | DT_SINGLELINE | DT_VCENTER,
            );

            let _ = SetTextColor(hdc, COLORREF(0x00A1_A1AA));
            SelectObject(hdc, HGDIOBJ(state.font_rgb.0));
            let rgb_str = format!("{r}, {g}, {b}");
            let mut rgb_w: Vec<u16> = rgb_str.encode_utf16().collect();
            let mut rgb_rect = RECT {
                left: sw_left + 34,
                top: sw_top + 13,
                right: card.right - 8,
                bottom: sw_top + 28,
            };
            let _ = DrawTextW(
                hdc,
                &mut rgb_w,
                &mut rgb_rect,
                DT_LEFT | DT_SINGLELINE | DT_VCENTER,
            );
            SelectObject(hdc, prev_font);
        }
    }

    fn invalidate_loupe_regions(hwnd: HWND, prev: Option<RECT>, next: RECT) {
        unsafe {
            if let Some(mut r) = prev {
                r.left -= 2;
                r.top -= 2;
                r.right += 2;
                r.bottom += 2;
                let _ = InvalidateRect(hwnd, Some(&r), false);
            }
            let padded = RECT {
                left: next.left - 2,
                top: next.top - 2,
                right: next.right + 2,
                bottom: next.bottom + 2,
            };
            let _ = InvalidateRect(hwnd, Some(&padded), false);
        }
    }

    unsafe extern "system" fn wnd_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        if msg == WM_NCCREATE {
            let cs = &*(lparam.0 as *const CREATESTRUCTW);
            let _ = SetWindowLongPtrW(hwnd, GWLP_USERDATA, cs.lpCreateParams as isize);
            return DefWindowProcW(hwnd, msg, wparam, lparam);
        }

        let ptr = GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *mut OverlayState;
        if ptr.is_null() {
            return DefWindowProcW(hwnd, msg, wparam, lparam);
        }
        let state = &mut *ptr;

        match msg {
            WM_SETCURSOR => {
                if let Ok(cross) = LoadCursorW(None, IDC_CROSS) {
                    let _ = SetCursor(cross);
                    return LRESULT(1);
                }
                DefWindowProcW(hwnd, msg, wparam, lparam)
            }
            WM_ERASEBKGND => LRESULT(1),
            WM_MOUSEMOVE => {
                let prev = state.prev_card_rect;
                state.sync_cursor_pos();
                let next = state.card_rect();
                invalidate_loupe_regions(hwnd, prev, next);
                LRESULT(0)
            }
            WM_LBUTTONDOWN => {
                state.commit_pick();
                let _ = DestroyWindow(hwnd);
                LRESULT(0)
            }
            WM_RBUTTONDOWN => {
                state.picked = None;
                let _ = DestroyWindow(hwnd);
                LRESULT(0)
            }
            WM_KEYDOWN => {
                let vk = wparam.0 as u16;
                if vk == VK_ESCAPE.0 {
                    state.picked = None;
                    let _ = DestroyWindow(hwnd);
                    return LRESULT(0);
                }
                if vk == VK_RETURN.0 || vk == VK_SPACE.0 {
                    state.commit_pick();
                    let _ = DestroyWindow(hwnd);
                    return LRESULT(0);
                }
                let (dx, dy) = if vk == VK_LEFT.0 {
                    (-1, 0)
                } else if vk == VK_RIGHT.0 {
                    (1, 0)
                } else if vk == VK_UP.0 {
                    (0, -1)
                } else if vk == VK_DOWN.0 {
                    (0, 1)
                } else {
                    (0, 0)
                };
                if dx != 0 || dy != 0 {
                    let prev = state.prev_card_rect;
                    state.cursor_local_x =
                        (state.cursor_local_x + dx).clamp(0, (state.vw - 1).max(0));
                    state.cursor_local_y =
                        (state.cursor_local_y + dy).clamp(0, (state.vh - 1).max(0));
                    let _ = SetCursorPos(
                        state.vx + state.cursor_local_x,
                        state.vy + state.cursor_local_y,
                    );
                    let next = state.card_rect();
                    invalidate_loupe_regions(hwnd, prev, next);
                    return LRESULT(0);
                }
                LRESULT(0)
            }
            WM_PAINT => {
                let mut ps = PAINTSTRUCT::default();
                let hdc = BeginPaint(hwnd, &mut ps);
                let rw = (ps.rcPaint.right - ps.rcPaint.left).max(0);
                let rh = (ps.rcPaint.bottom - ps.rcPaint.top).max(0);
                if rw > 0 && rh > 0 {
                    let _ = BitBlt(
                        state.back_dc,
                        ps.rcPaint.left,
                        ps.rcPaint.top,
                        rw,
                        rh,
                        state.screen_mem_dc,
                        ps.rcPaint.left,
                        ps.rcPaint.top,
                        SRCCOPY,
                    );
                    draw_loupe_card(state.back_dc, state);
                    let _ = BitBlt(
                        hdc,
                        ps.rcPaint.left,
                        ps.rcPaint.top,
                        rw,
                        rh,
                        state.back_dc,
                        ps.rcPaint.left,
                        ps.rcPaint.top,
                        SRCCOPY,
                    );
                }
                let _ = EndPaint(hwnd, &ps);
                LRESULT(0)
            }
            WM_DESTROY => {
                let _ = ReleaseCapture();
                PostQuitMessage(0);
                LRESULT(0)
            }
            _ => DefWindowProcW(hwnd, msg, wparam, lparam),
        }
    }

    pub fn run_overlay() -> Result<Option<PickedColor>, String> {
        unsafe {
            let vx = GetSystemMetrics(SM_XVIRTUALSCREEN);
            let vy = GetSystemMetrics(SM_YVIRTUALSCREEN);
            let vw = GetSystemMetrics(SM_CXVIRTUALSCREEN);
            let vh = GetSystemMetrics(SM_CYVIRTUALSCREEN);
            if vw <= 0 || vh <= 0 {
                return Err("Invalid virtual screen bounds".to_string());
            }

            let screen_dc = GetDC(None);
            if screen_dc.is_invalid() {
                return Err("Failed to acquire screen DC".to_string());
            }

            let screen_mem_dc = CreateCompatibleDC(screen_dc);
            let screen_bmp: HBITMAP = CreateCompatibleBitmap(screen_dc, vw, vh);
            let old_screen_bmp = SelectObject(screen_mem_dc, HGDIOBJ(screen_bmp.0));
            let _ = BitBlt(screen_mem_dc, 0, 0, vw, vh, screen_dc, vx, vy, SRCCOPY);

            let back_dc = CreateCompatibleDC(screen_dc);
            let back_bmp: HBITMAP = CreateCompatibleBitmap(screen_dc, vw, vh);
            let old_back_bmp = SelectObject(back_dc, HGDIOBJ(back_bmp.0));

            let mut bmi = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: vw,
                    biHeight: -vh, // top-down BGRA
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    ..Default::default()
                },
                ..Default::default()
            };
            let mut pixels = vec![0u8; (vw as usize) * (vh as usize) * 4];
            let rows = GetDIBits(
                screen_mem_dc,
                screen_bmp,
                0,
                vh as u32,
                Some(pixels.as_mut_ptr() as *mut c_void),
                &mut bmi,
                DIB_RGB_COLORS,
            );
            let _ = ReleaseDC(None, screen_dc);

            let font_hex = CreateFontW(
                14,
                0,
                0,
                0,
                FW_BOLD.0 as i32,
                0,
                0,
                0,
                DEFAULT_CHARSET.0 as u32,
                OUT_DEFAULT_PRECIS.0 as u32,
                CLIP_DEFAULT_PRECIS.0 as u32,
                CLEARTYPE_QUALITY.0 as u32,
                (DEFAULT_PITCH.0 | FF_SWISS.0) as u32,
                w!("Segoe UI"),
            );
            let font_rgb = CreateFontW(
                12,
                0,
                0,
                0,
                FW_NORMAL.0 as i32,
                0,
                0,
                0,
                DEFAULT_CHARSET.0 as u32,
                OUT_DEFAULT_PRECIS.0 as u32,
                CLIP_DEFAULT_PRECIS.0 as u32,
                CLEARTYPE_QUALITY.0 as u32,
                (DEFAULT_PITCH.0 | FF_SWISS.0) as u32,
                w!("Segoe UI"),
            );

            let hmod = GetModuleHandleW(None).unwrap_or_default();
            let hinstance = HINSTANCE(hmod.0);
            register_overlay_class(hinstance);

            let mut pt = POINT::default();
            let _ = GetCursorPos(&mut pt);
            let mut state = Box::new(OverlayState {
                vx,
                vy,
                vw,
                vh,
                screen_mem_dc,
                back_dc,
                pixels,
                font_hex,
                font_rgb,
                cursor_local_x: (pt.x - vx).clamp(0, (vw - 1).max(0)),
                cursor_local_y: (pt.y - vy).clamp(0, (vh - 1).max(0)),
                prev_card_rect: None,
                picked: None,
            });

            let result = if rows == 0 {
                Err("Failed to read screen pixels".to_string())
            } else {
                let state_ptr: *mut OverlayState = &mut *state;
                let hwnd = CreateWindowExW(
                    WS_EX_TOPMOST | WS_EX_TOOLWINDOW,
                    class_name(),
                    w!("Super Command Color Picker"),
                    WS_POPUP | WS_VISIBLE,
                    vx,
                    vy,
                    vw,
                    vh,
                    None,
                    None,
                    hinstance,
                    Some(state_ptr as *const c_void),
                )
                .map_err(|e| format!("Failed to create color picker overlay: {e}"))?;

                let _ = SetForegroundWindow(hwnd);
                let _ = SetFocus(hwnd);
                let _ = SetCapture(hwnd);
                let _ = InvalidateRect(hwnd, None, false);

                let mut msg = MSG::default();
                while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                    let _ = TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }

                Ok(state.picked.take())
            };

            SelectObject(screen_mem_dc, old_screen_bmp);
            SelectObject(back_dc, old_back_bmp);
            let _ = DeleteObject(HGDIOBJ(screen_bmp.0));
            let _ = DeleteObject(HGDIOBJ(back_bmp.0));
            let _ = DeleteObject(HGDIOBJ(font_hex.0));
            let _ = DeleteObject(HGDIOBJ(font_rgb.0));
            let _ = DeleteDC(screen_mem_dc);
            let _ = DeleteDC(back_dc);

            result
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_hex_rgb_and_hsl_accurately() {
        let picked = format_picked_color(59, 130, 246, 320, 480);
        assert_eq!(picked.hex, "#3B82F6");
        assert_eq!(picked.hex_lower, "#3b82f6");
        assert_eq!(picked.rgb, "rgb(59, 130, 246)");
        assert_eq!(picked.hsl, "hsl(217, 91%, 60%)");
        assert_eq!((picked.x, picked.y), (320, 480));
    }

    #[test]
    fn samples_bgra_pixels_with_bounds_clamping() {
        // 2x2 top-down BGRA image:
        // (0,0)=Red, (1,0)=Green, (0,1)=Blue, (1,1)=White
        let buf = vec![
            0, 0, 255, 255, // (0,0) Red
            0, 255, 0, 255, // (1,0) Green
            255, 0, 0, 255, // (0,1) Blue
            255, 255, 255, 255, // (1,1) White
        ];
        assert_eq!(sample_bgra_pixel(&buf, 2, 2, 0, 0), (255, 0, 0));
        assert_eq!(sample_bgra_pixel(&buf, 2, 2, 1, 0), (0, 255, 0));
        assert_eq!(sample_bgra_pixel(&buf, 2, 2, -10, 10), (0, 0, 255));
        assert_eq!(sample_bgra_pixel(&buf, 2, 2, 99, 99), (255, 255, 255));
    }
}
