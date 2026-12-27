use crate::input_bridge::default_cockpit_keybinds;
use crate::mining_ocr::RoiRect;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OverlayConfig {
    pub grimoire_url: String,
    pub voice_pack: String, // "masculina" | "femenina"
    pub voice_enabled: bool,
    pub master_volume: f32, // 0.0..=1.0
    pub disabled_events: HashSet<String>,
    pub overlay_opacity: f32, // 0.35..=1.0
    pub combat_auto_fade: bool,
    pub ghost_hud_visible: bool,
    pub telemetry_endpoint: String, // ej. http://127.0.0.1:50051
    pub telemetry_key: String,
    pub sc_folder: String, // carpeta LIVE o PTU que contiene Game.log
    pub streamer_opsec_mode: bool,
    #[serde(default)]
    pub grimoire_token: String,
    #[serde(default)]
    pub pyam_offset_secs: i64,
    #[serde(default)]
    pub mining_roi: RoiRect,
    #[serde(default)]
    pub party_room: String,
    #[serde(default)]
    pub party_callsign: String,
    #[serde(default)]
    pub party_role: String,
    #[serde(default)]
    pub auto_start_with_sc: bool,
    #[serde(default = "default_auto_start_channel")]
    pub auto_start_channel: String, // "live" | "ptu" | "both"
    #[serde(default = "default_hotkey_toggle")]
    pub hotkey_toggle_overlay: String,
    #[serde(default = "default_hotkey_ghost")]
    pub hotkey_ghost_mode: String,
    #[serde(default = "default_hotkey_ocr_poi")]
    pub hotkey_ocr_poi: String,
    #[serde(default)]
    pub cockpit_enabled: bool,
    #[serde(default)]
    pub cockpit_preview_mode: bool,
    #[serde(default)]
    pub cockpit_monitor_name: String,
    #[serde(default = "default_cockpit_brightness")]
    pub cockpit_brightness: f32, // 0.4..=1.0
    #[serde(default = "default_true")]
    pub cockpit_auto_context: bool,
    #[serde(default = "default_true")]
    pub cockpit_restore_cursor: bool,
    #[serde(default = "default_cockpit_keybinds")]
    pub cockpit_keybinds: HashMap<String, String>,
}

fn default_cockpit_brightness() -> f32 {
    0.85
}

fn default_true() -> bool {
    true
}

fn default_auto_start_channel() -> String {
    "live".to_string()
}

fn default_hotkey_toggle() -> String {
    "Alt+1".to_string()
}

fn default_hotkey_ghost() -> String {
    "Alt+0".to_string()
}

fn default_hotkey_ocr_poi() -> String {
    "Alt+F".to_string()
}

impl Default for OverlayConfig {
    fn default() -> Self {
        Self {
            grimoire_url: "https://sc.ancalagongames.com".to_string(),
            voice_pack: "eva".to_string(),
            voice_enabled: true,
            master_volume: 0.85,
            disabled_events: HashSet::new(),
            overlay_opacity: 0.88,
            combat_auto_fade: true,
            ghost_hud_visible: true,
            telemetry_endpoint: "http://127.0.0.1:2942".to_string(),
            telemetry_key: String::new(),
            sc_folder: String::new(),
            streamer_opsec_mode: false,
            grimoire_token: String::new(),
            pyam_offset_secs: 0,
            mining_roi: RoiRect::default(),
            party_room: "OBLIVION-ALPHA".to_string(),
            party_callsign: String::new(),
            party_role: "Centinela del Vacío".to_string(),
            auto_start_with_sc: false,
            auto_start_channel: "live".to_string(),
            hotkey_toggle_overlay: "Alt+1".to_string(),
            hotkey_ghost_mode: "Alt+0".to_string(),
            hotkey_ocr_poi: "Alt+F".to_string(),
            cockpit_enabled: false,
            cockpit_preview_mode: false,
            cockpit_monitor_name: String::new(),
            cockpit_brightness: 0.85,
            cockpit_auto_context: true,
            cockpit_restore_cursor: true,
            cockpit_keybinds: default_cockpit_keybinds(),
        }
    }
}

pub fn config_path() -> PathBuf {
    let base = dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("AncalagonOverlay");
    let _ = fs::create_dir_all(&base);
    base.join("config.json")
}

pub fn load_config() -> OverlayConfig {
    let path = config_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(mut parsed) = serde_json::from_str::<OverlayConfig>(&raw) {
            if parsed.telemetry_endpoint.contains(":50051") || parsed.telemetry_endpoint.trim().is_empty() {
                parsed.telemetry_endpoint = "http://127.0.0.1:2942".to_string();
                let _ = save_config(&parsed);
            }
            if parsed.voice_pack != "eva" && parsed.voice_pack != "eva_es" {
                parsed.voice_pack = "eva".to_string();
                let _ = save_config(&parsed);
            }
            return parsed;
        }
    }
    let def = OverlayConfig::default();
    let _ = save_config(&def);
    def
}

pub fn save_config(cfg: &OverlayConfig) -> Result<(), String> {
    let path = config_path();
    let json = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| e.to_string())
}
