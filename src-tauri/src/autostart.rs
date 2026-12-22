use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

use crate::config::OverlayConfig;

#[cfg(target_os = "windows")]
use windows::core::{PCWSTR, PWSTR};
#[cfg(target_os = "windows")]
use windows::Win32::Foundation::{CloseHandle, MAX_PATH};
#[cfg(target_os = "windows")]
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
#[cfg(target_os = "windows")]
use windows::Win32::System::Registry::{
    RegCloseKey, RegDeleteValueW, RegOpenKeyExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER,
    KEY_SET_VALUE, REG_SZ,
};
#[cfg(target_os = "windows")]
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};

const RUN_SUBKEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const RUN_VALUE_NAME: &str = "AncalagonOverlay";

#[derive(Debug, Clone, serde::Serialize)]
pub struct ScProcessStatus {
    pub running: bool,
    pub channel: String, // "live" | "ptu" | ""
    pub folder: String,
}

#[cfg(target_os = "windows")]
fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// Registra o elimina Ancalagon Overlay del arranque silencioso de Windows (`--watch-sc`)
/// usando directamente la API Win32 de Registro (sin invocar reg.exe ni PowerShell).
#[cfg(target_os = "windows")]
pub fn sync_windows_autostart(enabled: bool) -> Result<(), String> {
    unsafe {
        let subkey = to_wide_null(RUN_SUBKEY);
        let value_name = to_wide_null(RUN_VALUE_NAME);
        let mut hkey = HKEY::default();

        let status = RegOpenKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey.as_ptr()),
            0,
            KEY_SET_VALUE,
            &mut hkey,
        );
        if status.is_err() {
            return Err(format!("No se pudo abrir clave Run de Windows: {:?}", status));
        }

        let result = if enabled {
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            let cmd_val = format!("\"{}\" --watch-sc", exe.to_string_lossy());
            let wide_val = to_wide_null(&cmd_val);
            let bytes = std::slice::from_raw_parts(
                wide_val.as_ptr() as *const u8,
                wide_val.len() * std::mem::size_of::<u16>(),
            );
            let set_res = RegSetValueExW(
                hkey,
                PCWSTR(value_name.as_ptr()),
                0,
                REG_SZ,
                Some(bytes),
            );
            if set_res.is_err() {
                Err(format!("Error escribiendo clave Run: {:?}", set_res))
            } else {
                Ok(())
            }
        } else {
            let _ = RegDeleteValueW(hkey, PCWSTR(value_name.as_ptr()));
            Ok(())
        };

        let _ = RegCloseKey(hkey);
        result
    }
}

#[cfg(not(target_os = "windows"))]
pub fn sync_windows_autostart(_enabled: bool) -> Result<(), String> {
    Ok(())
}

/// Detecta si `StarCitizen.exe` está en ejecución usando Win32 ToolHelp + QueryFullProcessImageNameW
/// (100% nativo en Rust, < 2 ms, sin PowerShell ni subprocesos).
#[cfg(target_os = "windows")]
pub fn detect_running_sc(channel_filter: &str) -> ScProcessStatus {
    unsafe {
        let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return ScProcessStatus {
                running: false,
                channel: String::new(),
                folder: String::new(),
            };
        };

        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };

        let mut found = ScProcessStatus {
            running: false,
            channel: String::new(),
            folder: String::new(),
        };

        if Process32FirstW(snapshot, &mut entry).is_ok() {
            loop {
                let len = entry
                    .szExeFile
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.szExeFile.len());
                let exe_name = String::from_utf16_lossy(&entry.szExeFile[..len]);

                if exe_name.eq_ignore_ascii_case("StarCitizen.exe") {
                    if let Ok(proc_handle) =
                        OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, entry.th32ProcessID)
                    {
                        let mut buf = vec![0u16; (MAX_PATH as usize) * 4];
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
                            let full_path = String::from_utf16_lossy(&buf[..size as usize]);
                            let upper = full_path.to_uppercase();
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
                                _ => true,
                            };

                            if allowed {
                                let folder = PathBuf::from(&full_path)
                                    .parent()
                                    .and_then(|p| p.parent())
                                    .map(|p| p.to_string_lossy().to_string())
                                    .unwrap_or_default();
                                found = ScProcessStatus {
                                    running: true,
                                    channel: detected_channel.to_string(),
                                    folder,
                                };
                                break;
                            }
                        }
                    }
                }

                if Process32NextW(snapshot, &mut entry).is_err() {
                    break;
                }
            }
        }

        let _ = CloseHandle(snapshot);
        found
    }
}

#[cfg(not(target_os = "windows"))]
pub fn detect_running_sc(_channel_filter: &str) -> ScProcessStatus {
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
