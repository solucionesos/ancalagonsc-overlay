use regex::Regex;
use serde::Serialize;
use std::fs::File;
use std::io::{BufRead, BufReader, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

use crate::audio::CabinAudioEngine;
use crate::config::OverlayConfig;
use crate::poi::{normalize_text, parse_surrogate_line, CatalogPoi};
use crate::showlocation::LocationFix;

#[derive(Debug, Clone, Serialize, Default)]
pub struct GameLogState {
    pub log_found: bool,
    pub log_path: String,
    pub shard: String,
    pub location: String,
    pub in_armistice: bool,
    pub in_monitored_space: bool,
    pub last_event: String,
}

const DEFAULT_SC_PATHS: &[&str] = &[
    r"C:\Program Files\Roberts Space Industries\StarCitizen\LIVE",
    r"D:\Program Files\Roberts Space Industries\StarCitizen\LIVE",
    r"E:\Program Files\Roberts Space Industries\StarCitizen\LIVE",
    r"E:\Games\StarCitizen\StarCitizen\LIVE",
    r"D:\Games\StarCitizen\StarCitizen\LIVE",
    r"C:\Games\StarCitizen\StarCitizen\LIVE",
    r"D:\Games\StarCitizen\LIVE",
    r"E:\Games\StarCitizen\LIVE",
    r"C:\Games\StarCitizen\LIVE",
    r"D:\StarCitizen\LIVE",
    r"E:\StarCitizen\LIVE",
];

const DEFAULT_SC_PTU_PATHS: &[&str] = &[
    r"C:\Program Files\Roberts Space Industries\StarCitizen\PTU",
    r"D:\Program Files\Roberts Space Industries\StarCitizen\PTU",
    r"E:\Program Files\Roberts Space Industries\StarCitizen\PTU",
    r"E:\Games\StarCitizen\StarCitizen\PTU",
    r"D:\Games\StarCitizen\StarCitizen\PTU",
    r"C:\Games\StarCitizen\StarCitizen\PTU",
    r"D:\Games\StarCitizen\PTU",
    r"E:\Games\StarCitizen\PTU",
    r"C:\StarCitizen\PTU",
    r"D:\StarCitizen\PTU",
    r"E:\StarCitizen\PTU",
    r"E:\Games\StarCitizen\StarCitizen\EPTU",
    r"C:\Program Files\Roberts Space Industries\StarCitizen\EPTU",
];

pub fn locate_live_folder_for_channel(custom_folder: &str, channel: &str) -> Option<PathBuf> {
    if !custom_folder.trim().is_empty() {
        let candidate = Path::new(custom_folder.trim());
        if candidate.join("Game.log").is_file() {
            return Some(candidate.to_path_buf());
        }
    }

    let mut candidates: Vec<PathBuf> = Vec::new();
    if channel == "live" || channel == "both" || channel.is_empty() {
        for base in DEFAULT_SC_PATHS {
            let p = Path::new(base);
            if p.join("Game.log").is_file() {
                candidates.push(p.to_path_buf());
            }
        }
    }
    if channel == "ptu" || channel == "both" {
        for base in DEFAULT_SC_PTU_PATHS {
            let p = Path::new(base);
            if p.join("Game.log").is_file() {
                candidates.push(p.to_path_buf());
            }
        }
    }

    candidates.sort_by_key(|dir| {
        std::fs::metadata(dir.join("Game.log"))
            .and_then(|m| m.modified())
            .ok()
    });
    candidates.pop()
}

pub fn locate_live_folder(custom_folder: &str) -> Option<PathBuf> {
    locate_live_folder_for_channel(custom_folder, "both")
}

pub fn locate_game_log_for_channel(custom_folder: &str, channel: &str) -> Option<PathBuf> {
    locate_live_folder_for_channel(custom_folder, channel).map(|dir| dir.join("Game.log"))
}

pub fn read_telemetry_passphrase(custom_folder: &str) -> Option<String> {
    let live_dir = locate_live_folder(custom_folder)?;
    let attr_path = live_dir
        .join("user")
        .join("client")
        .join("0")
        .join("Profiles")
        .join("default")
        .join("attributes.xml");
    let raw = std::fs::read_to_string(attr_path).ok()?;
    let re = Regex::new(r#"name="GameTelemetryPassphrase"\s+value="([^"]+)""#).ok()?;
    let cap = re.captures(&raw)?;
    let val = cap.get(1)?.as_str().trim();
    if val.is_empty() {
        None
    } else {
        Some(val.to_string())
    }
}

fn record_discovered_poi(
    app: &AppHandle,
    discovered_pois: &Arc<Mutex<Vec<CatalogPoi>>>,
    poi: CatalogPoi,
) {
    let mut changed = false;
    if let Ok(mut list) = discovered_pois.lock() {
        let key_name = normalize_text(&poi.name);
        if let Some(existing) = list
            .iter_mut()
            .find(|p| normalize_text(&p.name) == key_name)
        {
            if (existing.lat_deg - poi.lat_deg).abs() > 0.01
                || (existing.lon_deg - poi.lon_deg).abs() > 0.01
                || existing.body_name != poi.body_name
            {
                *existing = poi.clone();
                changed = true;
            }
        } else {
            list.insert(0, poi.clone());
            if list.len() > 80 {
                list.truncate(80);
            }
            changed = true;
        }
    }
    if changed {
        let _ = app.emit("poi:discovered", &poi);
    }
}

fn extract_shard_from_line(line: &str, re_pub_shard: &Regex, re_shard: &Regex) -> Option<String> {
    if let Some(cap) = re_pub_shard.captures(line) {
        return Some(cap[1].to_string());
    }
    if let Some(cap) = re_shard.captures(line) {
        let candidate = cap[1].trim();
        if candidate.len() >= 5 && !candidate.eq_ignore_ascii_case("unknown") && !candidate.eq_ignore_ascii_case("none") {
            return Some(candidate.to_string());
        }
    }
    None
}

fn scan_initial_log_context(
    app: &AppHandle,
    log_path: &Path,
    discovered_pois: &Arc<Mutex<Vec<CatalogPoi>>>,
    body_hint: &str,
    state: &mut GameLogState,
    re_pub_shard: &Regex,
    re_shard: &Regex,
    re_location: &Regex,
) {
    let Ok(meta) = std::fs::metadata(log_path) else {
        return;
    };
    let len = meta.len();
    let start = len.saturating_sub(16 * 1024 * 1024);
    let Ok(mut file) = File::open(log_path) else {
        return;
    };
    if file.seek(SeekFrom::Start(start)).is_err() {
        return;
    }
    let mut reader = BufReader::new(file);
    let mut line = String::new();
    while let Ok(bytes) = reader.read_line(&mut line) {
        if bytes == 0 {
            break;
        }
        if let Some(sh) = extract_shard_from_line(&line, re_pub_shard, re_shard) {
            state.shard = sh;
        }
        if let Some(cap) = re_location.captures(&line) {
            state.location = cap[1].to_string();
        }
        if let Some(poi) = parse_surrogate_line(&line, body_hint) {
            record_discovered_poi(app, discovered_pois, poi);
        }
        line.clear();
    }
}

pub fn start_gamelog_watcher(
    app: AppHandle,
    config: Arc<Mutex<OverlayConfig>>,
    audio: Arc<CabinAudioEngine>,
    discovered_pois: Arc<Mutex<Vec<CatalogPoi>>>,
    last_fix: Arc<Mutex<Option<LocationFix>>>,
    shared_state: Arc<Mutex<GameLogState>>,
) {
    tauri::async_runtime::spawn(async move {
        let re_pub_shard = Regex::new(r"(?i)\b((?:pub|ptu|eptu)_[a-z0-9]{3,8}_[0-9]{4,}_[0-9]{1,5})\b").unwrap();
        let re_shard = Regex::new(r#"(?i)shard(?:_?id)?[\s:=\["]+([a-z0-9_-]{5,})"#).unwrap();
        let re_location = Regex::new(r"(?i)Location\[([^\]]+)\]").unwrap();
        let re_arm_in = Regex::new(r"(?i)\barmistice\b.*\b(enter|entered|entering)\b|\b(enter|entered|entering)\b.*\barmistice\b").unwrap();
        let re_arm_out = Regex::new(r"(?i)\barmistice\b.*\b(exit|exited|leave|leaving|left)\b|\b(exit|exited|leave|leaving|left)\b.*\barmistice\b").unwrap();
        let re_mon_in = Regex::new(r"(?i)\bmonitored\s+space\b.*\b(enter|entered|entering)\b|\b(enter|entered|entering)\b.*\bmonitored\s+space\b").unwrap();
        let re_mon_out = Regex::new(r"(?i)\bmonitored\s+space\b.*\b(exit|exited|leave|leaving|left)\b|\b(exit|exited|leave|leaving|left)\b.*\bmonitored\s+space\b").unwrap();
        let re_atc_req = Regex::new(r"(?i)(<[^>]*\batc\b[^>]*>.*\brequest\b|\b(atc|landing)\b.*\b(landing\s*request|request\s*landing|docking\s*request|requesting\s*landing)\b)").unwrap();
        let re_atc_ok = Regex::new(r"(?i)(<[^>]*\batc\b[^>]*>.*\b(granted|assigned|approved)\b|\b(landing\s*pad|hangar\s*bay)\b.*\b(granted|assigned)\b)").unwrap();
        let re_hangar_q = Regex::new(r"(?i)(<[^>]*\batc\b[^>]*>.*\bqueue\b|\bhangar\b.*\bqueue\s*(position|entered|added)\b)").unwrap();
        let re_actor_death = Regex::new(r"(?i)<actor death>").unwrap();

        let mut state = GameLogState::default();
        let mut offset: u64 = 0;
        let mut current_path: Option<PathBuf> = None;
        let mut in_menu = false;

        loop {
            let (custom_folder, channel) = {
                config
                    .lock()
                    .map(|c| (c.sc_folder.clone(), c.auto_start_channel.clone()))
                    .unwrap_or_else(|_| (String::new(), "both".to_string()))
            };

            let detected = locate_game_log_for_channel(&custom_folder, &channel);
            if detected != current_path {
                current_path = detected.clone();
                if let Some(ref p) = current_path {
                    state.log_found = true;
                    state.log_path = p.to_string_lossy().to_string();
                    offset = std::fs::metadata(p).map(|m| m.len()).unwrap_or(0);
                    let init_hint = last_fix
                        .lock()
                        .ok()
                        .and_then(|g| g.as_ref().filter(|f| !f.in_space).map(|f| f.body_name.clone()))
                        .unwrap_or_default();
                    scan_initial_log_context(
                        &app,
                        p,
                        &discovered_pois,
                        &init_hint,
                        &mut state,
                        &re_pub_shard,
                        &re_shard,
                        &re_location,
                    );
                    if let Ok(mut g) = shared_state.lock() {
                        *g = state.clone();
                    }
                    let _ = app.emit("gamelog:state", &state);
                } else {
                    state.log_found = false;
                    state.log_path.clear();
                    if let Ok(mut g) = shared_state.lock() {
                        *g = state.clone();
                    }
                    let _ = app.emit("gamelog:state", &state);
                }
            }

            if let Some(ref p) = current_path {
                if let Ok(meta) = std::fs::metadata(p) {
                    if meta.len() < offset {
                        offset = 0; // Game.log rotado en nueva sesión
                    }
                    if meta.len() > offset {
                        if let Ok(mut file) = File::open(p) {
                            if file.seek(SeekFrom::Start(offset)).is_ok() {
                                let mut reader = BufReader::new(file);
                                let mut line = String::new();
                                while let Ok(bytes) = reader.read_line(&mut line) {
                                    if bytes == 0 {
                                        break;
                                    }
                                    offset += bytes as u64;
                                    let lower = line.to_lowercase();

                                    if let Some(sh) = extract_shard_from_line(&line, &re_pub_shard, &re_shard) {
                                        if state.shard != sh {
                                            state.shard = sh;
                                            if let Ok(mut g) = shared_state.lock() {
                                                *g = state.clone();
                                            }
                                            let _ = app.emit("gamelog:state", &state);
                                        }
                                    }
                                    if let Some(cap) = re_location.captures(&line) {
                                        state.location = cap[1].to_string();
                                        if let Ok(mut g) = shared_state.lock() {
                                            *g = state.clone();
                                        }
                                    }

                                    // Detección automática de POIs planetarios (SURROGATE en Alpha 5.0+)
                                    if line.contains("SURROGATE") {
                                        let body_hint = last_fix
                                            .lock()
                                            .ok()
                                            .and_then(|g| {
                                                g.as_ref()
                                                    .filter(|f| !f.in_space)
                                                    .map(|f| f.body_name.clone())
                                            })
                                            .unwrap_or_else(|| state.location.clone());
                                        if let Some(poi) = parse_surrogate_line(&line, &body_hint) {
                                            record_discovered_poi(&app, &discovered_pois, poi);
                                        }
                                    }

                                    // Detectar transición Menú Principal <-> Juego para evitar alertas en menú
                                    if lower.contains("cfrontendcontroller")
                                        || lower.contains("entering main menu")
                                        || lower.contains("return to main menu")
                                    {
                                        in_menu = true;
                                    } else if lower.contains("loading screen for") && lower.contains("closed") {
                                        in_menu = false;
                                    }

                                    // Ignorar estadísticas de motor y líneas en menú principal
                                    if in_menu || lower.contains("<population manager stats>") {
                                        line.clear();
                                        continue;
                                    }

                                    let mut event_to_fire: Option<&str> = None;

                                    if re_arm_in.is_match(&line) {
                                        state.in_armistice = true;
                                        event_to_fire = Some("armisticio_entrada");
                                    } else if re_arm_out.is_match(&line) {
                                        state.in_armistice = false;
                                        event_to_fire = Some("armisticio_salida");
                                    } else if re_mon_in.is_match(&line) {
                                        state.in_monitored_space = true;
                                        event_to_fire = Some("monitorizado_entrada");
                                    } else if re_mon_out.is_match(&line) {
                                        state.in_monitored_space = false;
                                        event_to_fire = Some("monitorizado_salida");
                                    } else if re_atc_req.is_match(&line) {
                                        event_to_fire = Some("solicitud_hangar_enviada");
                                    } else if re_atc_ok.is_match(&line) {
                                        event_to_fire = Some("solicitud_hangar_completada");
                                    } else if re_hangar_q.is_match(&line) {
                                        event_to_fire = Some("cola_hangar");
                                    } else if re_actor_death.is_match(&line) {
                                        event_to_fire = Some("muerte_pj");
                                    }

                                    if let Some(ev) = event_to_fire {
                                        state.last_event = ev.to_string();
                                        if let Ok(mut g) = shared_state.lock() {
                                            *g = state.clone();
                                        }
                                        let _ = app.emit("gamelog:state", &state);
                                        let _ = app.emit("cabin:event", ev);
                                        trigger_audio(&config, &audio, ev);
                                    }

                                    line.clear();
                                }
                            }
                        }
                    }
                }
            }

            tokio::time::sleep(Duration::from_millis(800)).await;
        }
    });
}

fn trigger_audio(
    config: &Arc<Mutex<OverlayConfig>>,
    audio: &Arc<CabinAudioEngine>,
    event_id: &str,
) {
    if let Ok(cfg) = config.lock() {
        if cfg.voice_enabled && !cfg.disabled_events.contains(event_id) {
            let _ = audio.play_event(&cfg.voice_pack, event_id, cfg.master_volume, 4);
        }
    }
}
