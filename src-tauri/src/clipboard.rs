use crate::audio::CabinAudioEngine;
use crate::config::OverlayConfig;
use crate::db::LocalDb;
use crate::showlocation::{decode_showlocation, parse_raw_coordinates, LocationFix};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};

#[cfg(target_os = "windows")]
use std::sync::OnceLock;

#[cfg(target_os = "windows")]
struct ClipboardCtx {
    app: AppHandle,
    config: Arc<Mutex<OverlayConfig>>,
    audio: Arc<CabinAudioEngine>,
    db: Arc<LocalDb>,
    last_fix: Arc<Mutex<Option<LocationFix>>>,
    last_raw: Mutex<String>,
}

#[cfg(target_os = "windows")]
static CLIP_CTX: OnceLock<ClipboardCtx> = OnceLock::new();

#[cfg(target_os = "windows")]
pub fn start_clipboard_listener(
    app: AppHandle,
    config: Arc<Mutex<OverlayConfig>>,
    audio: Arc<CabinAudioEngine>,
    db: Arc<LocalDb>,
    last_fix: Arc<Mutex<Option<LocationFix>>>,
) {
    let _ = CLIP_CTX.set(ClipboardCtx {
        app,
        config,
        audio,
        db,
        last_fix,
        last_raw: Mutex::new(String::new()),
    });

    std::thread::spawn(|| {
        use windows::core::w;
        use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
        use windows::Win32::System::DataExchange::AddClipboardFormatListener;
        use windows::Win32::System::LibraryLoader::GetModuleHandleW;
        use windows::Win32::UI::WindowsAndMessaging::{
            CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, RegisterClassW,
            TranslateMessage, HWND_MESSAGE, MSG, WINDOW_EX_STYLE, WINDOW_STYLE, WNDCLASSW,
        };

        const WM_CLIPBOARDUPDATE: u32 = 0x031D;

        unsafe extern "system" fn wnd_proc(
            hwnd: HWND,
            msg: u32,
            wparam: WPARAM,
            lparam: LPARAM,
        ) -> LRESULT {
            if msg == WM_CLIPBOARDUPDATE {
                handle_clipboard_update(hwnd);
                return LRESULT(0);
            }
            DefWindowProcW(hwnd, msg, wparam, lparam)
        }

        unsafe {
            let hinst = GetModuleHandleW(None).unwrap_or_default();
            let class_name = w!("AncalagonShowLocationClipListener");
            let wc = WNDCLASSW {
                lpfnWndProc: Some(wnd_proc),
                hInstance: hinst.into(),
                lpszClassName: class_name,
                ..Default::default()
            };
            RegisterClassW(&wc);

            let Ok(hwnd) = CreateWindowExW(
                WINDOW_EX_STYLE(0),
                class_name,
                w!(""),
                WINDOW_STYLE(0),
                0,
                0,
                0,
                0,
                HWND_MESSAGE,
                None,
                hinst,
                None,
            ) else {
                return;
            };

            if AddClipboardFormatListener(hwnd).is_err() {
                return;
            }

            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
    });
}

#[cfg(target_os = "windows")]
fn process_exe_name(hwnd: windows::Win32::Foundation::HWND) -> String {
    use windows::core::PWSTR;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId;

    if hwnd.0.is_null() {
        return String::new();
    }
    unsafe {
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == 0 {
            return String::new();
        }
        let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
            return String::new();
        };
        let mut buf = [0u16; 520];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_WIN32,
            PWSTR(buf.as_mut_ptr()),
            &mut len,
        )
        .is_ok();
        let _ = CloseHandle(handle);
        if !ok {
            return String::new();
        }
        let full = String::from_utf16_lossy(&buf[..len as usize]);
        full.rsplit('\\')
            .next()
            .unwrap_or(&full)
            .to_ascii_lowercase()
    }
}

#[cfg(target_os = "windows")]
unsafe fn read_clipboard_unicode(hwnd: windows::Win32::Foundation::HWND) -> Option<String> {
    use windows::Win32::Foundation::HGLOBAL;
    use windows::Win32::System::DataExchange::{
        CloseClipboard, GetClipboardData, OpenClipboard,
    };
    use windows::Win32::System::Memory::{GlobalLock, GlobalUnlock};

    const CF_UNICODETEXT: u32 = 13;

    for _ in 0..5 {
        if OpenClipboard(hwnd).is_ok() {
            let mut result = None;
            if let Ok(h) = GetClipboardData(CF_UNICODETEXT) {
                let g = HGLOBAL(h.0);
                let ptr = GlobalLock(g) as *const u16;
                if !ptr.is_null() {
                    let mut n = 0usize;
                    while *ptr.add(n) != 0 && n < 2048 {
                        n += 1;
                    }
                    result = Some(String::from_utf16_lossy(std::slice::from_raw_parts(ptr, n)));
                    let _ = GlobalUnlock(g);
                }
            }
            let _ = CloseClipboard();
            return result;
        }
        std::thread::sleep(std::time::Duration::from_millis(20));
    }
    None
}

#[cfg(target_os = "windows")]
unsafe fn handle_clipboard_update(hwnd: windows::Win32::Foundation::HWND) {
    use windows::Win32::System::DataExchange::GetClipboardOwner;
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;

    let Some(ctx) = CLIP_CTX.get() else {
        return;
    };

    // Filtro estricto de privacidad: solo leer si StarCitizen.exe es el dueño o la ventana en foco
    let owner_exe = GetClipboardOwner().map(process_exe_name).unwrap_or_default();
    let fg_exe = process_exe_name(GetForegroundWindow());
    if owner_exe != "starcitizen.exe" && fg_exe != "starcitizen.exe" {
        return;
    }

    let Some(text) = read_clipboard_unicode(hwnd) else {
        return;
    };
    let trimmed = text.trim();
    if parse_raw_coordinates(trimmed).is_none() {
        return;
    }

    // Evitar duplicado consecutivo inmediato
    if let Ok(mut last) = ctx.last_raw.lock() {
        if *last == trimmed {
            return;
        }
        *last = trimmed.to_string();
    }

    if let Some(fix) = decode_showlocation(trimmed, "clipboard") {
        if let Ok(mut guard) = ctx.last_fix.lock() {
            *guard = Some(fix.clone());
        }
        let _ = ctx.db.save_location_fix(&fix);
        let _ = ctx.app.emit("location:fix", &fix);
        let _ = ctx.app.emit("cabin:event", "ubicacion_registrada");
        if let Ok(cfg) = ctx.config.lock() {
            if cfg.voice_enabled && !cfg.disabled_events.contains("ubicacion_registrada") {
                let _ = ctx.audio.play_event(
                    &cfg.voice_pack,
                    "ubicacion_registrada",
                    cfg.master_volume,
                    2,
                );
            }
        }
    }
}

#[cfg(not(target_os = "windows"))]
pub fn start_clipboard_listener(
    _app: AppHandle,
    _config: Arc<Mutex<OverlayConfig>>,
    _audio: Arc<CabinAudioEngine>,
    _db: Arc<LocalDb>,
    _last_fix: Arc<Mutex<Option<LocationFix>>>,
) {
}
