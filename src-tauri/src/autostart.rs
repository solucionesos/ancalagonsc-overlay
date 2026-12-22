use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

use crate::config::OverlayConfig;

const CREATE_NO_WINDOW: u32 = 0x08000000;
const RUN_REG_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
const RUN_VALUE_NAME: &str = "AncalagonOverlay";

#[derive(Debug, Clone, serde::Serialize)]
pub struct ScProcessStatus {
    pub running: bool,
    pub channel: String, // "live" | "ptu" | ""
    pub folder: String,
}

/// Registra o elimina Ancalagon Overlay del arranque silencioso de Windows (`--watch-sc`).
pub fn sync_windows_autostart(enabled: bool) -> Result<(), String> {
    if enabled {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let cmd_val = format!("\"{}\" --watch-sc", exe.to_string_lossy());
        let out = Command::new("reg")
            .args([
                "add",
                RUN_REG_KEY,
                "/v",
                RUN_VALUE_NAME,
                "/t",
                "REG_SZ",
                "/d",
                &cmd_val,
                "/f",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("No se pudo actualizar registro de Windows: {}", e))?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
        }
    } else {
        let _ = Command::new("reg")
            .args(["delete", RUN_REG_KEY, "/v", RUN_VALUE_NAME, "/f"])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
    }
    Ok(())
}

/// Consulta si StarCitizen.exe está en ejecución y devuelve su canal (`live` / `ptu`) y carpeta raíz.
pub fn detect_running_sc(channel_filter: &str) -> ScProcessStatus {
    let ps = r#"Get-CimInstance Win32_Process -Filter "Name='StarCitizen.exe'" | Select-Object -ExpandProperty ExecutablePath"#;
    let out = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", ps])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    let Ok(output) = out else {
        return ScProcessStatus {
            running: false,
            channel: String::new(),
            folder: String::new(),
        };
    };

    let stdout = String::from_utf8_lossy(&output.stdout);
    for line in stdout.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let upper = trimmed.to_uppercase();
        let detected_channel = if upper.contains(r"\PTU\")
            || upper.contains(r"\EPTU\")
            || upper.contains(r"\TECH-PREVIEW\")
        {
            "ptu"
        } else {
            "live"
        };

        let allowed = match channel_filter {
            "live" => detected_channel == "live",
            "ptu" => detected_channel == "ptu",
            _ => true, // "both"
        };

        if allowed {
            // ...\StarCitizen\LIVE\Bin64\StarCitizen.exe -> ...\StarCitizen\LIVE
            let folder = PathBuf::from(trimmed)
                .parent()
                .and_then(|p| p.parent())
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_default();

            return ScProcessStatus {
                running: true,
                channel: detected_channel.to_string(),
                folder,
            };
        }
    }

    ScProcessStatus {
        running: false,
        channel: String::new(),
        folder: String::new(),
    }
}

/// Vigía en segundo plano: cuando `auto_start_with_sc` está activo y el overlay
/// arrancó en modo `--watch-sc`, muestra automáticamente el HUD al abrir Star Citizen
/// en el canal configurado (LIVE / PTU / Ambas) y lo repliega al cerrar el juego.
pub fn start_sc_process_watcher(
    app: AppHandle,
    config: Arc<Mutex<OverlayConfig>>,
    started_in_watch_mode: bool,
) {
    tauri::async_runtime::spawn(async move {
        let mut prev_running = false;

        loop {
            let (auto_enabled, channel_filter) = {
                config
                    .lock()
                    .map(|c| (c.auto_start_with_sc, c.auto_start_channel.clone()))
                    .unwrap_or((false, "live".to_string()))
            };

            let status = tauri::async_runtime::spawn_blocking(move || {
                detect_running_sc(&channel_filter)
            })
            .await
            .unwrap_or(ScProcessStatus {
                running: false,
                channel: String::new(),
                folder: String::new(),
            });

            if status.running != prev_running {
                prev_running = status.running;
                let _ = app.emit("sc:process_status", &status);

                if auto_enabled {
                    if let Some(hud) = app.get_webview_window("hud") {
                        if status.running {
                            let _ = hud.show();
                            let _ = hud.set_always_on_top(true);
                            let _ = hud.set_ignore_cursor_events(true);
                        } else if started_in_watch_mode {
                            let _ = hud.hide();
                        }
                    }
                }
            }

            tokio::time::sleep(Duration::from_secs(4)).await;
        }
    });
}
