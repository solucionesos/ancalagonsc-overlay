mod audio;
mod autostart;
mod config;
mod db;
mod gamelog;
mod mining_ocr;
mod telemetry;

use audio::CabinAudioEngine;
use autostart::{start_sc_process_watcher, sync_windows_autostart};
use config::{load_config, save_config, OverlayConfig};
use db::{LocalDb, SessionRecord};
use mining_ocr::{capture_and_ocr_rs, RoiRect, RsScanResult};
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
}

#[tauri::command]
fn get_config(state: State<'_, AppState>) -> Result<OverlayConfig, String> {
    state.config.lock().map(|c| c.clone()).map_err(|e| e.to_string())
}

#[tauri::command]
fn update_config(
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
    Ok(next)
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

#[tauri::command]
fn record_session_progress(
    state: State<'_, AppState>,
    ship_name: Option<String>,
    location: Option<String>,
    add_seconds: i64,
    add_dissolutions: i64,
) -> Result<(), String> {
    state.db.record_session_tick(
        state.session_id,
        ship_name.as_deref(),
        location.as_deref(),
        add_seconds,
        add_dissolutions,
    )
}

fn apply_dock_visibility(
    app: &tauri::AppHandle,
    state: &AppState,
    visible: bool,
) -> Result<bool, String> {
    if let Ok(mut guard) = state.dock_visible.lock() {
        *guard = visible;
    }
    if let Some(dock) = app.get_webview_window("dock") {
        if visible {
            let _ = dock.show();
            let _ = dock.set_always_on_top(true);
            let _ = dock.set_focus();
        } else {
            let _ = dock.hide();
        }
    }
    let _ = app.emit("overlay:interactive", visible);
    Ok(visible)
}

fn position_windows(app: &tauri::AppHandle, start_hidden: bool) {
    let Some(hud) = app.get_webview_window("hud") else {
        return;
    };
    if let Ok(Some(monitor)) = hud.primary_monitor() {
        let m_pos = monitor.position();
        let m_size = monitor.size();

        // HUD pasivo: tira pequeña centrada en borde superior, 100% click-through siempre
        let hud_w = 780u32.min(m_size.width.saturating_sub(40));
        let hud_h = 115u32;
        let hud_x = m_pos.x + ((m_size.width as i32 - hud_w as i32) / 2);
        let hud_y = m_pos.y + 6;
        let _ = hud.set_size(PhysicalSize::new(hud_w, hud_h));
        let _ = hud.set_position(PhysicalPosition::new(hud_x, hud_y));
        let _ = hud.set_always_on_top(true);
        let _ = hud.set_ignore_cursor_events(true);
        if start_hidden {
            let _ = hud.hide();
        } else {
            let _ = hud.show();
        }

        // Dock lateral derecho: SOLO cubre 440px a la derecha; el 75%+ izquierdo va directo al juego
        if let Some(dock) = app.get_webview_window("dock") {
            let dock_w = 440u32.min(m_size.width.saturating_sub(40));
            let dock_h = ((m_size.height as f32) * 0.86) as u32;
            let dock_x = m_pos.x + (m_size.width as i32 - dock_w as i32 - 14);
            let dock_y = m_pos.y + 52;
            let _ = dock.set_size(PhysicalSize::new(dock_w, dock_h));
            let _ = dock.set_position(PhysicalPosition::new(dock_x, dock_y));
            let _ = dock.set_always_on_top(true);
            if start_hidden {
                let _ = dock.hide();
            } else {
                let _ = dock.show();
            }
        }
    }
}

#[cfg(target_os = "windows")]
fn start_win32_hotkey_poller(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        const VK_LMENU: i32 = 0xA4; // Alt Izquierdo
        const VK_RMENU: i32 = 0xA5; // Alt Derecho
        const VK_1: i32 = 0x31;
        const VK_2: i32 = 0x32;
        const VK_3: i32 = 0x33;
        const VK_0: i32 = 0x30;
        const VK_M: i32 = 0x4D;

        let mut prev_alt1 = false;
        let mut prev_alt2 = false;
        let mut prev_alt3 = false;
        let mut prev_alt0 = false;
        let mut prev_altm = false;

        loop {
            unsafe {
                let alt = (GetAsyncKeyState(VK_LMENU) as u16 & 0x8000) != 0
                    || (GetAsyncKeyState(VK_RMENU) as u16 & 0x8000) != 0;
                let k1 = (GetAsyncKeyState(VK_1) as u16 & 0x8000) != 0;
                let k2 = (GetAsyncKeyState(VK_2) as u16 & 0x8000) != 0;
                let k3 = (GetAsyncKeyState(VK_3) as u16 & 0x8000) != 0;
                let k0 = (GetAsyncKeyState(VK_0) as u16 & 0x8000) != 0;
                let km = (GetAsyncKeyState(VK_M) as u16 & 0x8000) != 0;

                let alt1 = alt && k1;
                let alt2 = alt && k2;
                let alt3 = alt && k3;
                let alt0 = alt && k0;
                let altm = alt && km;

                if alt1 && !prev_alt1 {
                    let st = app.state::<AppState>();
                    let next = !st.dock_visible.lock().map(|g| *g).unwrap_or(false);
                    let _ = apply_dock_visibility(&app, &st, next);
                }

                if alt2 && !prev_alt2 {
                    let st = app.state::<AppState>();
                    let _ = apply_dock_visibility(&app, &st, true);
                    let _ = app.emit("overlay:switch_tab", "campo");
                }

                if alt3 && !prev_alt3 {
                    let st = app.state::<AppState>();
                    let _ = apply_dock_visibility(&app, &st, true);
                    let _ = app.emit("overlay:switch_tab", "escuadra");
                }

                if alt0 && !prev_alt0 {
                    let st = app.state::<AppState>();
                    let _ = apply_dock_visibility(&app, &st, false);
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

                prev_alt1 = alt1;
                prev_alt2 = alt2;
                prev_alt3 = alt3;
                prev_alt0 = alt0;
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

            let app_state = AppState {
                config: Arc::clone(&initial_cfg),
                audio: Arc::clone(&audio_engine),
                db: Arc::clone(&local_db),
                session_id,
                dock_visible: Mutex::new(!watch_sc_mode),
            };
            app.manage(app_state);

            position_windows(&handle, watch_sc_mode);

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
            start_win32_hotkey_poller(handle.clone());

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
                handle,
                Arc::clone(&initial_cfg),
                Arc::clone(&audio_engine),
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
            emit_party_hud_state
        ])
        .run(tauri::generate_context!())
        .expect("Error ejecutando Ancalagon Overlay");
}
