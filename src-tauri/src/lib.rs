mod audio;
mod autostart;
mod clipboard;
mod cockpit_window;
mod config;
mod db;
mod gamelog;
mod input_bridge;
mod mining_ocr;
mod poi;
mod showlocation;
mod telemetry;

use audio::CabinAudioEngine;
use autostart::{start_sc_process_watcher, sync_windows_autostart};
use cockpit_window::{hide_cockpit_window, list_monitors, sync_cockpit_window, MonitorInfo};
use config::{load_config, save_config, OverlayConfig};
use db::{LocalDb, SessionRecord};
use gamelog::GameLogState;
use input_bridge::{
    cockpit_action_to_sc_action, default_cockpit_keybinds, import_sc_actionmaps, send_key_chord,
};
use mining_ocr::{capture_and_ocr_rs, capture_game_viewport_ocr, RoiRect, RsScanResult};
use poi::{
    custom_pois_path, import_scunpacked_starmap_json, match_pois_from_ocr_text, merged_poi_catalog,
    CatalogPoi, PoiOcrScanResult,
};
use showlocation::{compute_target_solar, decode_showlocation, LocationFix, SolarInfo};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{Emitter, Manager, PhysicalPosition, PhysicalSize, State};

#[cfg(target_os = "windows")]
extern "system" {
    fn GetAsyncKeyState(v_key: i32) -> i16;
}

struct AppState {
    config: Arc<Mutex<OverlayConfig>>,
    audio: Arc<CabinAudioEngine>,
    db: Arc<LocalDb>,
    session_id: i64,
    dock_visible: Mutex<bool>,
    last_fix: Arc<Mutex<Option<LocationFix>>>,
    discovered_pois: Arc<Mutex<Vec<CatalogPoi>>>,
    gamelog_state: Arc<Mutex<GameLogState>>,
}

#[tauri::command]
fn get_config(state: State<'_, AppState>) -> Result<OverlayConfig, String> {
    state.config.lock().map(|c| c.clone()).map_err(|e| e.to_string())
}

#[tauri::command]
async fn update_config(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    next: OverlayConfig,
) -> Result<OverlayConfig, String> {
    save_config(&next)?;
    let _ = sync_windows_autostart(next.auto_start_with_sc);
    {
        let mut guard = state.config.lock().map_err(|e| e.to_string())?;
        *guard = next.clone();
    }
    let _ = app.emit("config:updated", next.clone());
    let app_clone = app.clone();
    let cfg_clone = next.clone();
    let _ = app.run_on_main_thread(move || {
        let _ = sync_cockpit_window(&app_clone, &cfg_clone);
    });
    Ok(next)
}

#[tauri::command]
fn list_cockpit_monitors(app: tauri::AppHandle) -> Vec<MonitorInfo> {
    list_monitors(&app)
}

#[tauri::command]
async fn sync_cockpit(app: tauri::AppHandle, state: State<'_, AppState>) -> Result<bool, String> {
    let cfg = state.config.lock().map_err(|e| e.to_string())?.clone();
    let app_clone = app.clone();
    let _ = app.run_on_main_thread(move || {
        let _ = sync_cockpit_window(&app_clone, &cfg);
    });
    Ok(true)
}

#[tauri::command]
async fn close_cockpit(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<OverlayConfig, String> {
    let updated = {
        let mut guard = state.config.lock().map_err(|e| e.to_string())?;
        guard.cockpit_preview_mode = false;
        guard.cockpit_enabled = false;
        let _ = save_config(&guard);
        guard.clone()
    };
    let _ = app.emit("config:updated", updated.clone());
    let app_clone = app.clone();
    let _ = app.run_on_main_thread(move || {
        hide_cockpit_window(&app_clone);
    });
    Ok(updated)
}

#[tauri::command]
async fn trigger_cockpit_action(
    state: State<'_, AppState>,
    action_id: String,
    hold_ms: Option<u64>,
) -> Result<String, String> {
    let (endpoint, manual_key, sc_folder, chord, restore_cursor) = {
        let cfg = state.config.lock().map_err(|e| e.to_string())?;
        let key = cfg
            .cockpit_keybinds
            .get(&action_id)
            .cloned()
            .or_else(|| default_cockpit_keybinds().get(&action_id).cloned())
            .unwrap_or_default();
        (
            cfg.telemetry_endpoint.clone(),
            cfg.telemetry_key.clone(),
            cfg.sc_folder.clone(),
            key,
            cfg.cockpit_restore_cursor,
        )
    };

    // 1. Vía principal: API oficial gRPC `TriggerGameAction` de Star Citizen (100% telemetría, cero robo de foco)
    if let Some(sc_action) = cockpit_action_to_sc_action(&action_id) {
        let grpc_hold = hold_ms.and_then(|ms| if ms > 100 { Some(ms.min(10000) as u32) } else { None });
        if let Ok((status, _msg)) = telemetry::trigger_game_action_grpc(
            &endpoint,
            &manual_key,
            &sc_folder,
            sc_action,
            grpc_hold,
        )
        .await
        {
            // TRIGGER_GAME_ACTION_STATUS_OK = 1
            if status == 1 {
                return Ok(format!("grpc:{}", sc_action));
            }
        }
    }

    // 2. Respaldo automático: si la acción está filtrada por CIG (combate/autodestrucción) o gRPC no responde, usar ScanCode
    if chord.is_empty() {
        return Err(format!("Acción MFD sin keybind de respaldo: {}", action_id));
    }
    let hold = hold_ms.unwrap_or(55);
    let chord_send = chord.clone();
    tauri::async_runtime::spawn_blocking(move || send_key_chord(&chord_send, hold, restore_cursor))
        .await
        .map_err(|e| e.to_string())??;
    Ok(format!("scancode:{}", chord))
}

#[tauri::command]
fn import_actionmaps_keybinds(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<OverlayConfig, String> {
    let mut cfg = state.config.lock().map_err(|e| e.to_string())?.clone();
    let imported = import_sc_actionmaps(&cfg.sc_folder)?;
    cfg.cockpit_keybinds = imported;
    save_config(&cfg)?;
    {
        let mut guard = state.config.lock().map_err(|e| e.to_string())?;
        *guard = cfg.clone();
    }
    let _ = app.emit("config:updated", cfg.clone());
    Ok(cfg)
}

#[tauri::command]
fn set_interactive_mode(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    interactive: bool,
) -> Result<bool, String> {
    apply_dock_visibility(&app, &state, interactive)
}

#[tauri::command]
fn test_cabin_voice(
    state: State<'_, AppState>,
    event_id: String,
    pack_override: Option<String>,
) -> Result<bool, String> {
    let cfg = state.config.lock().map_err(|e| e.to_string())?.clone();
    let pack = pack_override.unwrap_or(cfg.voice_pack);
    state.audio.play_event(&pack, &event_id, cfg.master_volume, 0)
}

#[tauri::command]
fn db_kv_get(state: State<'_, AppState>, key: String) -> Result<Option<String>, String> {
    state.db.kv_get(&key)
}

#[tauri::command]
fn db_kv_set(state: State<'_, AppState>, key: String, value: String) -> Result<(), String> {
    state.db.kv_set(&key, &value)
}

#[tauri::command]
fn get_session_history(state: State<'_, AppState>) -> Result<Vec<SessionRecord>, String> {
    state.db.list_sessions(25)
}

#[tauri::command]
async fn scan_mining_rs(roi: RoiRect) -> Result<RsScanResult, String> {
    tauri::async_runtime::spawn_blocking(move || capture_and_ocr_rs(&roi))
        .await
        .map_err(|e| e.to_string())?
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
struct PartyHudPayload {
    connected: bool,
    room: String,
    count: usize,
    critical_count: usize,
    alert_text: Option<String>,
}

#[tauri::command]
fn emit_party_hud_state(app: tauri::AppHandle, payload: PartyHudPayload) -> Result<(), String> {
    app.emit("party:hud_state", payload).map_err(|e| e.to_string())
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
struct NavHudPayload {
    active: bool,
    target_label: String,
    target_bearing: f64,
    distance_m: f64,
    eta_seconds: Option<i64>,
    arrived: bool,
    stale_qt: bool,
    drift_m: f64,
    mode: String,
}

#[tauri::command]
fn emit_nav_hud_state(app: tauri::AppHandle, payload: NavHudPayload) -> Result<(), String> {
    app.emit("nav:hud_state", payload).map_err(|e| e.to_string())
}

#[tauri::command]
fn submit_showlocation(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    text: String,
) -> Result<LocationFix, String> {
    let fix = decode_showlocation(&text, "manual")
        .ok_or_else(|| "Formato inválido. Usa la salida de /showlocation (Coordinates: x:... y:... z:...)".to_string())?;
    if let Ok(mut guard) = state.last_fix.lock() {
        *guard = Some(fix.clone());
    }
    let _ = state.db.save_location_fix(&fix);
    let _ = app.emit("location:fix", &fix);
    let _ = app.emit("cabin:event", "ubicacion_registrada");
    if let Ok(cfg) = state.config.lock() {
        if cfg.voice_enabled && !cfg.disabled_events.contains("ubicacion_registrada") {
            let _ = state.audio.play_event(
                &cfg.voice_pack,
                "ubicacion_registrada",
                cfg.master_volume,
                2,
            );
        }
    }
    Ok(fix)
}

#[tauri::command]
fn get_last_location_fix(state: State<'_, AppState>) -> Result<Option<LocationFix>, String> {
    if let Ok(guard) = state.last_fix.lock() {
        if guard.is_some() {
            return Ok(guard.clone());
        }
    }
    let list = state.db.list_location_fixes(1)?;
    Ok(list.into_iter().next())
}

#[tauri::command]
fn get_location_history(state: State<'_, AppState>) -> Result<Vec<LocationFix>, String> {
    state.db.list_location_fixes(20)
}

#[tauri::command]
fn get_poi_catalog(state: State<'_, AppState>) -> Result<Vec<CatalogPoi>, String> {
    let discovered = state
        .discovered_pois
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();
    Ok(merged_poi_catalog(&discovered))
}

#[tauri::command]
fn get_discovered_pois(state: State<'_, AppState>) -> Result<Vec<CatalogPoi>, String> {
    state
        .discovered_pois
        .lock()
        .map(|g| g.clone())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_gamelog_state(state: State<'_, AppState>) -> Result<GameLogState, String> {
    state
        .gamelog_state
        .lock()
        .map(|g| g.clone())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_custom_pois_path() -> String {
    custom_pois_path()
}

#[tauri::command]
fn import_scunpacked_starmap(raw_json: String) -> Result<usize, String> {
    import_scunpacked_starmap_json(&raw_json)
}

#[tauri::command]
fn get_target_solar(body_name: String, lat_deg: f64, lon_deg: f64, alt_m: f64) -> SolarInfo {
    compute_target_solar(&body_name, lat_deg, lon_deg, alt_m)
}

#[tauri::command]
async fn scan_poi_from_screen(
    state: State<'_, AppState>,
    extra_pois: Option<Vec<CatalogPoi>>,
    current_body_hint: Option<String>,
) -> Result<PoiOcrScanResult, String> {
    let discovered = state
        .discovered_pois
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();
    let mut candidates = merged_poi_catalog(&discovered);
    if let Some(saved) = extra_pois {
        for p in saved {
            candidates.push(p);
        }
    }

    tauri::async_runtime::spawn_blocking(move || {
        let raw_text = capture_game_viewport_ocr()?;
        let matches =
            match_pois_from_ocr_text(&raw_text, &candidates, current_body_hint.as_deref());
        Ok(PoiOcrScanResult { raw_text, matches })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn record_session_progress(
    state: State<'_, AppState>,
    ship_name: Option<String>,
    location: Option<String>,
    shard: Option<String>,
    uec_balance: Option<i64>,
    add_seconds: i64,
    add_dissolutions: i64,
) -> Result<(), String> {
    state.db.record_session_tick(
        state.session_id,
        ship_name.as_deref(),
        location.as_deref(),
        shard.as_deref(),
        uec_balance,
        add_seconds,
        add_dissolutions,
    )
}

#[cfg(target_os = "windows")]
pub(crate) fn apply_no_activate_style(
    win: &tauri::WebviewWindow,
    click_through: bool,
    no_activate: bool,
) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongPtrW, SetWindowLongPtrW, SetWindowPos, GWL_EXSTYLE, HWND_TOPMOST,
        SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, WS_EX_LAYERED, WS_EX_NOACTIVATE,
        WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT,
    };

    if let Ok(raw) = win.hwnd() {
        let hwnd = HWND(raw.0 as *mut _);
        unsafe {
            let mut ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
            ex |= WS_EX_TOOLWINDOW.0;
            if no_activate {
                ex |= WS_EX_NOACTIVATE.0;
            } else {
                ex &= !WS_EX_NOACTIVATE.0;
            }
            if click_through {
                ex |= WS_EX_TRANSPARENT.0 | WS_EX_LAYERED.0;
            }
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex as isize);
            let _ = SetWindowPos(
                hwnd,
                HWND_TOPMOST,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            );
        }
    }
}

#[cfg(not(target_os = "windows"))]
pub(crate) fn apply_no_activate_style(
    _win: &tauri::WebviewWindow,
    _click_through: bool,
    _no_activate: bool,
) {
}

#[cfg(target_os = "windows")]
pub(crate) fn show_window_no_activate(win: &tauri::WebviewWindow, click_through: bool) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        SetWindowPos, ShowWindow, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
        SWP_SHOWWINDOW, SW_SHOWNOACTIVATE,
    };

    apply_no_activate_style(win, click_through, true);
    if click_through {
        let _ = win.set_ignore_cursor_events(true);
    }
    if let Ok(raw) = win.hwnd() {
        let hwnd = HWND(raw.0 as *mut _);
        unsafe {
            let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
            let _ = SetWindowPos(
                hwnd,
                HWND_TOPMOST,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW,
            );
        }
    } else {
        let _ = win.show();
    }
}

#[cfg(not(target_os = "windows"))]
pub(crate) fn show_window_no_activate(win: &tauri::WebviewWindow, click_through: bool) {
    let _ = win.show();
    let _ = win.set_always_on_top(true);
    if click_through {
        let _ = win.set_ignore_cursor_events(true);
    }
}

/// Devuelve el foco del sistema a la ventana principal de `StarCitizen.exe`
/// (si está ejecutándose y visible) para que el juego nunca pierda prioridad ni audio.
#[cfg(target_os = "windows")]
pub(crate) fn focus_starcitizen_window() {
    use windows::core::PWSTR;
    use windows::Win32::Foundation::{BOOL, CloseHandle, HWND, LPARAM, MAX_PATH};
    use windows::Win32::System::Threading::{
        AttachThreadInput, GetCurrentThreadId, OpenProcess, QueryFullProcessImageNameW,
        PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        BringWindowToTop, EnumWindows, GetForegroundWindow, GetWindowThreadProcessId, IsIconic,
        IsWindowVisible, SetForegroundWindow,
    };

    unsafe extern "system" fn enum_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
        if !IsWindowVisible(hwnd).as_bool() || IsIconic(hwnd).as_bool() {
            return BOOL(1);
        }
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == 0 {
            return BOOL(1);
        }
        if let Ok(proc_handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
            let mut buf = vec![0u16; (MAX_PATH as usize) * 2];
            let mut size = buf.len() as u32;
            let ok = QueryFullProcessImageNameW(
                proc_handle,
                PROCESS_NAME_WIN32,
                PWSTR(buf.as_mut_ptr()),
                &mut size,
            )
            .is_ok();
            let _ = CloseHandle(proc_handle);
            if ok && size > 0 {
                let path = String::from_utf16_lossy(&buf[..size as usize]);
                if path.to_lowercase().ends_with("starcitizen.exe") {
                    let target_ptr = lparam.0 as *mut isize;
                    *target_ptr = hwnd.0 as isize;
                    return BOOL(0); // encontrado
                }
            }
        }
        BOOL(1)
    }

    unsafe {
        let mut found_raw: isize = 0;
        let _ = EnumWindows(Some(enum_proc), LPARAM(&mut found_raw as *mut isize as isize));
        if found_raw != 0 {
            let sc_hwnd = HWND(found_raw as *mut _);
            let fg_hwnd = GetForegroundWindow();
            let cur_tid = GetCurrentThreadId();
            let fg_tid = if !fg_hwnd.0.is_null() {
                GetWindowThreadProcessId(fg_hwnd, None)
            } else {
                0
            };
            let sc_tid = GetWindowThreadProcessId(sc_hwnd, None);
            if fg_tid != 0 && fg_tid != cur_tid {
                let _ = AttachThreadInput(cur_tid, fg_tid, true);
            }
            if sc_tid != 0 && sc_tid != cur_tid {
                let _ = AttachThreadInput(cur_tid, sc_tid, true);
            }
            let _ = SetForegroundWindow(sc_hwnd);
            let _ = BringWindowToTop(sc_hwnd);
            if sc_tid != 0 && sc_tid != cur_tid {
                let _ = AttachThreadInput(cur_tid, sc_tid, false);
            }
            if fg_tid != 0 && fg_tid != cur_tid {
                let _ = AttachThreadInput(cur_tid, fg_tid, false);
            }
        }
    }
}

#[cfg(not(target_os = "windows"))]
pub(crate) fn focus_starcitizen_window() {}

#[cfg(target_os = "windows")]
fn force_foreground_window(win: &tauri::WebviewWindow) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Threading::{AttachThreadInput, GetCurrentThreadId};
    use windows::Win32::UI::WindowsAndMessaging::{
        BringWindowToTop, GetForegroundWindow, GetWindowThreadProcessId, SetForegroundWindow,
        SetWindowPos, ShowWindow, HWND_TOPMOST, SWP_NOMOVE, SWP_NOSIZE, SWP_SHOWWINDOW, SW_SHOW,
    };

    apply_no_activate_style(win, false, false);
    if let Ok(raw) = win.hwnd() {
        let hwnd = HWND(raw.0 as *mut _);
        unsafe {
            let fg_hwnd = GetForegroundWindow();
            let cur_tid = GetCurrentThreadId();
            let fg_tid = if !fg_hwnd.0.is_null() {
                GetWindowThreadProcessId(fg_hwnd, None)
            } else {
                0
            };
            let win_tid = GetWindowThreadProcessId(hwnd, None);
            if fg_tid != 0 && fg_tid != cur_tid {
                let _ = AttachThreadInput(cur_tid, fg_tid, true);
            }
            if win_tid != 0 && win_tid != cur_tid {
                let _ = AttachThreadInput(cur_tid, win_tid, true);
            }
            let _ = ShowWindow(hwnd, SW_SHOW);
            let _ = SetWindowPos(
                hwnd,
                HWND_TOPMOST,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW,
            );
            let _ = SetForegroundWindow(hwnd);
            let _ = BringWindowToTop(hwnd);
            if win_tid != 0 && win_tid != cur_tid {
                let _ = AttachThreadInput(cur_tid, win_tid, false);
            }
            if fg_tid != 0 && fg_tid != cur_tid {
                let _ = AttachThreadInput(cur_tid, fg_tid, false);
            }
        }
    }
    let _ = win.set_focus();
}

#[cfg(not(target_os = "windows"))]
fn force_foreground_window(win: &tauri::WebviewWindow) {
    let _ = win.show();
    let _ = win.set_always_on_top(true);
    let _ = win.set_focus();
}

#[tauri::command]
fn focus_dock_window(app: tauri::AppHandle) {
    if let Some(dock) = app.get_webview_window("dock") {
        force_foreground_window(&dock);
    }
}

#[tauri::command]
fn return_focus_to_game(app: tauri::AppHandle) {
    if let Some(dock) = app.get_webview_window("dock") {
        apply_no_activate_style(&dock, false, true);
    }
    focus_starcitizen_window();
}

fn apply_dock_visibility_on_main(app: &tauri::AppHandle, visible: bool) {
    if let Some(st) = app.try_state::<AppState>() {
        if let Ok(mut guard) = st.dock_visible.lock() {
            *guard = visible;
        }
    }
    if let Some(dock) = app.get_webview_window("dock") {
        if visible {
            force_foreground_window(&dock);
        } else {
            #[cfg(target_os = "windows")]
            if let Ok(raw) = dock.hwnd() {
                use windows::Win32::Foundation::HWND;
                use windows::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_HIDE};
                unsafe {
                    let _ = ShowWindow(HWND(raw.0 as *mut _), SW_HIDE);
                }
            }
            let _ = dock.hide();
            focus_starcitizen_window();
        }
    }
    let _ = app.emit("overlay:interactive", visible);
}

fn apply_dock_visibility(
    app: &tauri::AppHandle,
    state: &AppState,
    visible: bool,
) -> Result<bool, String> {
    if let Ok(mut guard) = state.dock_visible.lock() {
        *guard = visible;
    }
    let app_clone = app.clone();
    let _ = app.run_on_main_thread(move || {
        apply_dock_visibility_on_main(&app_clone, visible);
    });
    Ok(visible)
}

fn toggle_dock_on_main(app: &tauri::AppHandle, switch_tab_if_opening: Option<&'static str>) {
    let app_clone = app.clone();
    let _ = app.run_on_main_thread(move || {
        let currently_visible = app_clone
            .get_webview_window("dock")
            .and_then(|d| d.is_visible().ok())
            .unwrap_or_else(|| {
                app_clone
                    .try_state::<AppState>()
                    .and_then(|st| st.dock_visible.lock().ok().map(|g| *g))
                    .unwrap_or(false)
            });
        let next = !currently_visible;
        apply_dock_visibility_on_main(&app_clone, next);
        if next {
            if let Some(tab) = switch_tab_if_opening {
                let _ = app_clone.emit("overlay:switch_tab", tab);
            }
        }
    });
}

fn position_windows(app: &tauri::AppHandle, start_hidden: bool) {
    let Some(hud) = app.get_webview_window("hud") else {
        return;
    };
    if let Ok(Some(monitor)) = hud.primary_monitor() {
        let m_pos = monitor.position();
        let m_size = monitor.size();

        // HUD pasivo: tira pequeña centrada en borde superior + cinta de brújula, 100% click-through y WS_EX_NOACTIVATE siempre
        let hud_w = 780u32.min(m_size.width.saturating_sub(40));
        let hud_h = 152u32;
        let hud_x = m_pos.x + ((m_size.width as i32 - hud_w as i32) / 2);
        let hud_y = m_pos.y + 6;
        let _ = hud.set_size(PhysicalSize::new(hud_w, hud_h));
        let _ = hud.set_position(PhysicalPosition::new(hud_x, hud_y));
        apply_no_activate_style(&hud, true, true);
        let _ = hud.set_ignore_cursor_events(true);
        if start_hidden {
            let _ = hud.hide();
        } else {
            show_window_no_activate(&hud, true);
        }

        // Dock lateral derecho: SOLO cubre 440px a la derecha; interactivo cuando está visible
        if let Some(dock) = app.get_webview_window("dock") {
            let dock_w = 440u32.min(m_size.width.saturating_sub(40));
            let dock_h = ((m_size.height as f32) * 0.86) as u32;
            let dock_x = m_pos.x + (m_size.width as i32 - dock_w as i32 - 14);
            let dock_y = m_pos.y + 52;
            let _ = dock.set_size(PhysicalSize::new(dock_w, dock_h));
            let _ = dock.set_position(PhysicalPosition::new(dock_x, dock_y));
            if start_hidden {
                apply_no_activate_style(&dock, false, true);
                let _ = dock.hide();
            } else {
                apply_no_activate_style(&dock, false, false);
                let _ = dock.show();
                let _ = dock.set_always_on_top(true);
            }
        }
    }
}

#[cfg(target_os = "windows")]
#[derive(Debug, Clone, Copy)]
struct ParsedHotkey {
    alt: bool,
    ctrl: bool,
    shift: bool,
    vk: i32,
}

#[cfg(target_os = "windows")]
fn key_token_to_vk(token: &str) -> Option<i32> {
    let up = token.trim().to_uppercase();
    if up.len() == 1 {
        let b = up.as_bytes()[0];
        if (b'0'..=b'9').contains(&b) || (b'A'..=b'Z').contains(&b) {
            return Some(b as i32);
        }
    }
    match up.as_str() {
        "F1" => Some(0x70),
        "F2" => Some(0x71),
        "F3" => Some(0x72),
        "F4" => Some(0x73),
        "F5" => Some(0x74),
        "F6" => Some(0x75),
        "F7" => Some(0x76),
        "F8" => Some(0x77),
        "F9" => Some(0x78),
        "F10" => Some(0x79),
        "F11" => Some(0x7A),
        "F12" => Some(0x7B),
        "TAB" => Some(0x09),
        "SPACE" => Some(0x20),
        "INSERT" | "INS" => Some(0x2D),
        "DELETE" | "DEL" => Some(0x2E),
        "HOME" => Some(0x24),
        "END" => Some(0x23),
        "PAGEUP" | "PGUP" => Some(0x21),
        "PAGEDOWN" | "PGDN" => Some(0x22),
        "BACKQUOTE" | "`" | "GRAVE" => Some(0xC0),
        "MINUS" | "-" => Some(0xBD),
        "EQUAL" | "=" => Some(0xBB),
        "BRACKETLEFT" | "[" => Some(0xDB),
        "BRACKETRIGHT" | "]" => Some(0xDD),
        _ => None,
    }
}

#[cfg(target_os = "windows")]
fn parse_hotkey(spec: &str) -> Option<ParsedHotkey> {
    let mut alt = false;
    let mut ctrl = false;
    let mut shift = false;
    let mut vk: Option<i32> = None;

    for raw in spec.split('+') {
        let tok = raw.trim();
        if tok.is_empty() {
            continue;
        }
        match tok.to_uppercase().as_str() {
            "ALT" => alt = true,
            "CTRL" | "CONTROL" => ctrl = true,
            "SHIFT" => shift = true,
            _ => vk = key_token_to_vk(tok),
        }
    }

    vk.map(|code| ParsedHotkey {
        alt,
        ctrl,
        shift,
        vk: code,
    })
}

#[cfg(target_os = "windows")]
unsafe fn is_hotkey_pressed(hk: ParsedHotkey, alt: bool, ctrl: bool, shift: bool) -> bool {
    if hk.alt != alt || hk.ctrl != ctrl || hk.shift != shift {
        return false;
    }
    (GetAsyncKeyState(hk.vk) as u16 & 0x8000) != 0
}

#[cfg(target_os = "windows")]
fn start_win32_hotkey_poller(app: tauri::AppHandle, config: Arc<Mutex<OverlayConfig>>) {
    std::thread::spawn(move || {
        const VK_LMENU: i32 = 0xA4;
        const VK_RMENU: i32 = 0xA5;
        const VK_LCONTROL: i32 = 0xA2;
        const VK_RCONTROL: i32 = 0xA3;
        const VK_LSHIFT: i32 = 0xA0;
        const VK_RSHIFT: i32 = 0xA1;
        const VK_2: i32 = 0x32;
        const VK_3: i32 = 0x33;
        const VK_M: i32 = 0x4D;

        let default_toggle = parse_hotkey("Alt+1").unwrap();
        let default_ghost = parse_hotkey("Alt+0").unwrap();
        let default_ocr_poi = parse_hotkey("Alt+F").unwrap();

        let mut prev_toggle = false;
        let mut prev_ghost = false;
        let mut prev_ocr_poi = false;
        let mut prev_alt2 = false;
        let mut prev_alt3 = false;
        let mut prev_altm = false;

        loop {
            let (hk_toggle, hk_ghost, hk_ocr_poi) = {
                config
                    .lock()
                    .map(|c| {
                        (
                            parse_hotkey(&c.hotkey_toggle_overlay).unwrap_or(default_toggle),
                            parse_hotkey(&c.hotkey_ghost_mode).unwrap_or(default_ghost),
                            parse_hotkey(&c.hotkey_ocr_poi).unwrap_or(default_ocr_poi),
                        )
                    })
                    .unwrap_or((default_toggle, default_ghost, default_ocr_poi))
            };

            unsafe {
                let alt = (GetAsyncKeyState(VK_LMENU) as u16 & 0x8000) != 0
                    || (GetAsyncKeyState(VK_RMENU) as u16 & 0x8000) != 0;
                let ctrl = (GetAsyncKeyState(VK_LCONTROL) as u16 & 0x8000) != 0
                    || (GetAsyncKeyState(VK_RCONTROL) as u16 & 0x8000) != 0;
                let shift = (GetAsyncKeyState(VK_LSHIFT) as u16 & 0x8000) != 0
                    || (GetAsyncKeyState(VK_RSHIFT) as u16 & 0x8000) != 0;

                let toggle_now = is_hotkey_pressed(hk_toggle, alt, ctrl, shift);
                let ghost_now = is_hotkey_pressed(hk_ghost, alt, ctrl, shift);
                let ocr_poi_now = is_hotkey_pressed(hk_ocr_poi, alt, ctrl, shift);
                let alt2 = alt && !ctrl && !shift && (GetAsyncKeyState(VK_2) as u16 & 0x8000) != 0;
                let alt3 = alt && !ctrl && !shift && (GetAsyncKeyState(VK_3) as u16 & 0x8000) != 0;
                let altm = alt && !ctrl && !shift && (GetAsyncKeyState(VK_M) as u16 & 0x8000) != 0;

                if toggle_now && !prev_toggle {
                    toggle_dock_on_main(&app, None);
                }

                if ghost_now && !prev_ghost {
                    let app_clone = app.clone();
                    let _ = app.run_on_main_thread(move || {
                        apply_dock_visibility_on_main(&app_clone, false);
                    });
                }

                if ocr_poi_now && !prev_ocr_poi {
                    let _ = app.emit("overlay:trigger_ocr_poi", true);
                }

                if alt2 && !prev_alt2 && !toggle_now && !ghost_now {
                    toggle_dock_on_main(&app, Some("campo"));
                }

                if alt3 && !prev_alt3 && !toggle_now && !ghost_now {
                    toggle_dock_on_main(&app, Some("escuadra"));
                }

                if altm && !prev_altm {
                    let st = app.state::<AppState>();
                    let updated = {
                        if let Ok(mut cfg) = st.config.lock() {
                            cfg.voice_enabled = !cfg.voice_enabled;
                            let _ = save_config(&cfg);
                            Some(cfg.clone())
                        } else {
                            None
                        }
                    };
                    if let Some(cfg) = updated {
                        let _ = app.emit("config:updated", cfg);
                    }
                }

                prev_toggle = toggle_now;
                prev_ghost = ghost_now;
                prev_ocr_poi = ocr_poi_now;
                prev_alt2 = alt2;
                prev_alt3 = alt3;
                prev_altm = altm;
            }
            std::thread::sleep(Duration::from_millis(40));
        }
    });
}

fn resolve_voices_root(app: &tauri::AppHandle) -> PathBuf {
    if let Ok(res_dir) = app.path().resource_dir() {
        let bundled = res_dir.join("resources").join("voices");
        if bundled.is_dir() {
            return bundled;
        }
    }
    PathBuf::from("src-tauri/resources/voices")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial_cfg = Arc::new(Mutex::new(load_config()));

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(move |app| {
            let handle = app.handle().clone();
            let voices_root = resolve_voices_root(&handle);
            let audio_engine = Arc::new(CabinAudioEngine::new(voices_root));
            let local_db = Arc::new(LocalDb::open().expect("No se pudo abrir grimoire.sqlite3"));
            let session_id = local_db.start_session().unwrap_or(1);

            let watch_sc_mode = std::env::args().any(|a| a == "--watch-sc");
            if let Ok(cfg) = initial_cfg.lock() {
                let _ = sync_windows_autostart(cfg.auto_start_with_sc);
            }

            let initial_last_fix = local_db
                .list_location_fixes(1)
                .ok()
                .and_then(|mut v| v.pop());
            let last_fix_arc = Arc::new(Mutex::new(initial_last_fix));
            let discovered_pois_arc = Arc::new(Mutex::new(Vec::<CatalogPoi>::new()));
            let gamelog_state_arc = Arc::new(Mutex::new(GameLogState::default()));

            let app_state = AppState {
                config: Arc::clone(&initial_cfg),
                audio: Arc::clone(&audio_engine),
                db: Arc::clone(&local_db),
                session_id,
                dock_visible: Mutex::new(!watch_sc_mode),
                last_fix: Arc::clone(&last_fix_arc),
                discovered_pois: Arc::clone(&discovered_pois_arc),
                gamelog_state: Arc::clone(&gamelog_state_arc),
            };
            app.manage(app_state);

            position_windows(&handle, watch_sc_mode);

            if let Ok(cfg) = initial_cfg.lock() {
                if cfg.cockpit_enabled || cfg.cockpit_preview_mode {
                    let _ = sync_cockpit_window(&handle, &cfg);
                }
            }

            // Icono en Bandeja del Sistema con emblema de Ancalagon
            let toggle_item =
                MenuItem::with_id(app, "toggle", "Abrir / Ocultar Concilio (Alt+1)", true, None::<&str>)?;
            let ghost_item =
                MenuItem::with_id(app, "ghost", "Ocultar Dock — Modo Fantasma (Alt+0)", true, None::<&str>)?;
            let quit_item =
                MenuItem::with_id(app, "quit", "Salir de Ancalagon Overlay", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&toggle_item, &ghost_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("Ancalagon Overlay — Star Grimoire HUD");
            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _tray = tray_builder
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "toggle" => {
                        let st = app.state::<AppState>();
                        let next = !st.dock_visible.lock().map(|g| *g).unwrap_or(false);
                        let _ = apply_dock_visibility(app, &st, next);
                    }
                    "ghost" => {
                        let st = app.state::<AppState>();
                        let _ = apply_dock_visibility(app, &st, false);
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .build(app)?;

            // Atajos globales nativos Win32 (funcionan siempre con Star Citizen en foco)
            #[cfg(target_os = "windows")]
            start_win32_hotkey_poller(handle.clone(), Arc::clone(&initial_cfg));

            // Iniciar Telemetría gRPC (127.0.0.1:2942 + auto-passphrase) + Tailer de Game.log + Vigía SC
            start_sc_process_watcher(
                handle.clone(),
                Arc::clone(&initial_cfg),
                watch_sc_mode,
            );
            telemetry::start_telemetry_worker(
                handle.clone(),
                Arc::clone(&initial_cfg),
                Arc::clone(&audio_engine),
            );
            gamelog::start_gamelog_watcher(
                handle.clone(),
                Arc::clone(&initial_cfg),
                Arc::clone(&audio_engine),
                Arc::clone(&discovered_pois_arc),
                Arc::clone(&last_fix_arc),
                Arc::clone(&gamelog_state_arc),
            );
            clipboard::start_clipboard_listener(
                handle,
                Arc::clone(&initial_cfg),
                Arc::clone(&audio_engine),
                Arc::clone(&local_db),
                Arc::clone(&last_fix_arc),
            );

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_config,
            update_config,
            set_interactive_mode,
            test_cabin_voice,
            db_kv_get,
            db_kv_set,
            get_session_history,
            record_session_progress,
            scan_mining_rs,
            emit_party_hud_state,
            emit_nav_hud_state,
            submit_showlocation,
            get_last_location_fix,
            get_location_history,
            get_poi_catalog,
            get_discovered_pois,
            get_gamelog_state,
            get_custom_pois_path,
            import_scunpacked_starmap,
            get_target_solar,
            scan_poi_from_screen,
            focus_dock_window,
            return_focus_to_game,
            list_cockpit_monitors,
            sync_cockpit,
            close_cockpit,
            trigger_cockpit_action,
            import_actionmaps_keybinds
        ])
        .run(tauri::generate_context!())
        .expect("Error ejecutando Ancalagon Overlay");
}
