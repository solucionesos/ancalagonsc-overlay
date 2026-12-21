mod audio;
mod config;
mod gamelog;
mod telemetry;

use audio::CabinAudioEngine;
use config::{load_config, save_config, OverlayConfig};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{Emitter, Manager, State};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

struct AppState {
    config: Arc<Mutex<OverlayConfig>>,
    audio: Arc<CabinAudioEngine>,
    interactive: Mutex<bool>,
}

#[tauri::command]
fn get_config(state: State<'_, AppState>) -> Result<OverlayConfig, String> {
    state.config.lock().map(|c| c.clone()).map_err(|e| e.to_string())
}

#[tauri::command]
fn update_config(state: State<'_, AppState>, next: OverlayConfig) -> Result<OverlayConfig, String> {
    save_config(&next)?;
    let mut guard = state.config.lock().map_err(|e| e.to_string())?;
    *guard = next.clone();
    Ok(next)
}

#[tauri::command]
fn set_interactive_mode(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    interactive: bool,
) -> Result<bool, String> {
    apply_interactive_mode(&app, &state, interactive)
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

fn apply_interactive_mode(
    app: &tauri::AppHandle,
    state: &AppState,
    interactive: bool,
) -> Result<bool, String> {
    if let Ok(mut guard) = state.interactive.lock() {
        *guard = interactive;
    }
    if let Some(win) = app.get_webview_window("main") {
        // Modo Fantasma: ignore_cursor_events = true cuando NO está interactivo
        win.set_ignore_cursor_events(!interactive)
            .map_err(|e| e.to_string())?;
        if interactive {
            let _ = win.set_focus();
        }
    }
    let _ = app.emit("overlay:interactive", interactive);
    Ok(interactive)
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
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(move |app| {
            let handle = app.handle().clone();
            let voices_root = resolve_voices_root(&handle);
            let audio_engine = Arc::new(CabinAudioEngine::new(voices_root));

            let app_state = AppState {
                config: Arc::clone(&initial_cfg),
                audio: Arc::clone(&audio_engine),
                interactive: Mutex::new(true),
            };
            app.manage(app_state);

            // Ajustar ventana transparente al tamaño exacto del monitor principal y mostrarla visible al abrir
            if let Some(win) = app.get_webview_window("main") {
                if let Ok(Some(monitor)) = win.primary_monitor() {
                    let _ = win.set_position(*monitor.position());
                    let _ = win.set_size(*monitor.size());
                }
                let _ = win.set_always_on_top(true);
                let _ = win.set_ignore_cursor_events(false);
                let _ = win.show();
                let _ = win.set_focus();
            }

            // Icono en Bandeja del Sistema con emblema de Ancalagon
            let toggle_item = MenuItem::with_id(app, "toggle", "Abrir / Plegar Concilio (Alt+1)", true, None::<&str>)?;
            let ghost_item = MenuItem::with_id(app, "ghost", "Modo Fantasma (Alt+0)", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Salir de Ancalagon Overlay", true, None::<&str>)?;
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
                        let next = !st.interactive.lock().map(|g| *g).unwrap_or(false);
                        let _ = apply_interactive_mode(app, &st, next);
                    }
                    "ghost" => {
                        let st = app.state::<AppState>();
                        let _ = apply_interactive_mode(app, &st, false);
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .build(app)?;

            // Atajos globales: Alt+1 (Menú), Alt+0 (Modo Fantasma), Alt+M (Silenciar Voces)
            let sc_menu = Shortcut::new(Some(Modifiers::ALT), Code::Digit1);
            let sc_ghost = Shortcut::new(Some(Modifiers::ALT), Code::Digit0);
            let sc_mute = Shortcut::new(Some(Modifiers::ALT), Code::KeyM);

            let h1 = handle.clone();
            let _ = handle.global_shortcut().on_shortcut(sc_menu, move |_app, _sc, ev| {
                if ev.state() == ShortcutState::Pressed {
                    let st = h1.state::<AppState>();
                    let next = !st.interactive.lock().map(|g| *g).unwrap_or(false);
                    let _ = apply_interactive_mode(&h1, &st, next);
                }
            });

            let h0 = handle.clone();
            let _ = handle.global_shortcut().on_shortcut(sc_ghost, move |_app, _sc, ev| {
                if ev.state() == ShortcutState::Pressed {
                    let st = h0.state::<AppState>();
                    let _ = apply_interactive_mode(&h0, &st, false);
                }
            });

            let hm = handle.clone();
            let _ = handle.global_shortcut().on_shortcut(sc_mute, move |_app, _sc, ev| {
                if ev.state() == ShortcutState::Pressed {
                    let st = hm.state::<AppState>();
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
                        let _ = hm.emit("config:updated", cfg);
                    }
                }
            });

            // Iniciar Telemetría gRPC + Tailer de Game.log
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
            test_cabin_voice
        ])
        .run(tauri::generate_context!())
        .expect("Error ejecutando Ancalagon Overlay");
}
