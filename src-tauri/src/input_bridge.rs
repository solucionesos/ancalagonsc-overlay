use regex::Regex;
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::time::Duration;

#[cfg(target_os = "windows")]
use windows::Win32::Foundation::POINT;
#[cfg(target_os = "windows")]
use windows::Win32::UI::Input::KeyboardAndMouse::{
    MapVirtualKeyW, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYBD_EVENT_FLAGS,
    KEYEVENTF_EXTENDEDKEY, KEYEVENTF_KEYUP, KEYEVENTF_SCANCODE, MAPVK_VK_TO_VSC, VIRTUAL_KEY,
};
#[cfg(target_os = "windows")]
use windows::Win32::UI::WindowsAndMessaging::{
    GetCursorPos, GetSystemMetrics, SetCursorPos, SM_CXSCREEN, SM_CYSCREEN,
};

/// Traduce un botón del Cockpit MFD al identificador oficial `action_name` de Star Citizen
/// para la RPC gRPC `TriggerGameAction` (Alpha 5.0).
pub fn cockpit_action_to_sc_action(action_id: &str) -> Option<&'static str> {
    match action_id {
        "power" => Some("v_power_toggle"),
        "engines" => Some("v_power_toggle_thrusters"),
        "toggle_shields" => Some("v_power_toggle_shields"),
        "toggle_weapons" => Some("v_power_toggle_weapons"),
        "flight_ready" => Some("v_flightready"),
        "gear" => Some("v_toggle_landing_system"),
        "atc" => Some("v_atc_request"),
        "coupled" => Some("v_ifcs_vector_decoupling_toggle"),
        "vtol" => Some("v_vtol_toggle"),
        "lights" => Some("v_lights"),
        "doors" => Some("v_doors_toggle_all"),
        "lock_doors" => Some("v_doors_lock_all"),
        "master_mode" => Some("v_master_mode_cycle"),
        "cruise" => Some("v_ifcs_toggle_cruise_control"),
        "self_destruct" => Some("v_self_destruct"),
        // Ingeniería y distribución de energía (gRPC nativo Alpha 5.0)
        "pwr_weapons" => Some("v_engineering_assignment_weapons_max"),
        "pwr_weapons_inc" => Some("v_engineering_assignment_weapons_increase"),
        "pwr_weapons_dec" => Some("v_engineering_assignment_weapons_decrease"),
        "pwr_engines" => Some("v_engineering_assignment_engine_max"),
        "pwr_engines_inc" => Some("v_engineering_assignment_engine_increase"),
        "pwr_engines_dec" => Some("v_engineering_assignment_engine_decrease"),
        "pwr_shields" => Some("v_engineering_assignment_shields_max"),
        "pwr_shields_inc" => Some("v_engineering_assignment_shields_increase"),
        "pwr_shields_dec" => Some("v_engineering_assignment_shields_decrease"),
        "pwr_reset" => Some("v_engineering_assignment_reset"),
        // Asistencias IFCS y Armamento (gRPC nativo Alpha 5.0)
        "gsafe_on" => Some("v_ifcs_gsafe_on"),
        "gsafe_off" => Some("v_ifcs_gsafe_off"),
        "esp_toggle" => Some("v_ifcs_toggle_esp"),
        "grav_comp" => Some("v_ifcs_gravity_compensation_toggle"),
        "prox_assist" => Some("v_ifcs_proximity_assist_toggle"),
        "speed_limiter" => Some("v_ifcs_speed_limiter_toggle"),
        "precision_mode" => Some("v_auto_precision_mode_toggle"),
        "night_vision" => Some("v_light_amplification_toggle"),
        "adv_hud" => Some("v_flight_advanced_hud_toggle"),
        "gimbal_mode" => Some("v_weapon_gimbals_state_toggle"),
        "staggered_fire" => Some("v_weapon_staggered_fire_toggle"),
        "pip_lead_lag" => Some("v_weapon_pip_toggle_lead_lag"),
        "starmap" => Some("v_starmap"),
        "mobiglas" => Some("mobiglas"),
        // Combate / Minería
        "decoy" => Some("v_weapon_countermeasure_decoy_launch"),
        "noise" => Some("v_weapon_countermeasure_noise_launch"),
        "lock_target" => Some("v_target_lock_selected"),
        "cycle_hostile" => Some("v_target_cycle_hostile_fwd"),
        "scan_ping" => Some("v_scanning_trigger_scan"),
        "mining_mode" => Some("v_mining_toggle_mode"),
        "eject" => Some("v_eject"),
        _ => None,
    }
}

/// Mapeo por defecto de acciones MFD de Star Citizen (Alpha 4.x / 5.0)
pub fn default_cockpit_keybinds() -> HashMap<String, String> {
    let pairs = [
        ("power", "U"),
        ("engines", "I"),
        ("gear", "N"),
        ("atc", "Alt+N"),
        ("coupled", "C"),
        ("vtol", "K"),
        ("lights", "L"),
        ("doors", "Alt+K"),
        ("lock_doors", "Alt+L"),
        ("master_mode", "B"),
        ("cruise", "Alt+C"),
        ("self_destruct", "Backspace"),
        ("pwr_weapons", "F5"),
        ("pwr_engines", "F6"),
        ("pwr_shields", "F7"),
        ("pwr_reset", "F8"),
        ("decoy", "H"),
        ("noise", "J"),
        ("lock_target", "T"),
        ("cycle_hostile", "5"),
        ("missile_spacing", "G"),
        ("scan_ping", "Tab"),
        ("mining_mode", "M"),
        ("mining_mod_1", "Alt+1"),
        ("mining_mod_2", "Alt+2"),
        ("mining_mod_3", "Alt+3"),
        ("jettison", "Alt+J"),
        ("eject", "Alt+Y"),
    ];
    pairs
        .into_iter()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect()
}

#[cfg(target_os = "windows")]
fn token_to_vk(token: &str) -> Option<(u16, bool)> {
    let up = token.trim().to_uppercase();
    if up.len() == 1 {
        let b = up.as_bytes()[0];
        if (b'0'..=b'9').contains(&b) || (b'A'..=b'Z').contains(&b) {
            return Some((b as u16, false));
        }
    }
    match up.as_str() {
        "F1" => Some((0x70, false)),
        "F2" => Some((0x71, false)),
        "F3" => Some((0x72, false)),
        "F4" => Some((0x73, false)),
        "F5" => Some((0x74, false)),
        "F6" => Some((0x75, false)),
        "F7" => Some((0x76, false)),
        "F8" => Some((0x77, false)),
        "F9" => Some((0x78, false)),
        "F10" => Some((0x79, false)),
        "F11" => Some((0x7A, false)),
        "F12" => Some((0x7B, false)),
        "TAB" => Some((0x09, false)),
        "SPACE" => Some((0x20, false)),
        "ENTER" | "RETURN" => Some((0x0D, false)),
        "BACKSPACE" | "BACK" => Some((0x08, false)),
        "ESC" | "ESCAPE" => Some((0x1B, false)),
        "INSERT" | "INS" => Some((0x2D, true)),
        "DELETE" | "DEL" => Some((0x2E, true)),
        "HOME" => Some((0x24, true)),
        "END" => Some((0x23, true)),
        "PAGEUP" | "PGUP" => Some((0x21, true)),
        "PAGEDOWN" | "PGDN" => Some((0x22, true)),
        "UP" => Some((0x26, true)),
        "DOWN" => Some((0x28, true)),
        "LEFT" => Some((0x25, true)),
        "RIGHT" => Some((0x27, true)),
        "MINUS" | "-" => Some((0xBD, false)),
        "EQUAL" | "=" => Some((0xBB, false)),
        "BRACKETLEFT" | "[" => Some((0xDB, false)),
        "BRACKETRIGHT" | "]" => Some((0xDD, false)),
        "GRAVE" | "`" | "BACKQUOTE" => Some((0xC0, false)),
        "ALT" | "LALT" => Some((0xA4, false)),
        "RALT" => Some((0xA5, true)),
        "CTRL" | "CONTROL" | "LCTRL" => Some((0xA2, false)),
        "RCTRL" => Some((0xA3, true)),
        "SHIFT" | "LSHIFT" => Some((0xA0, false)),
        "RSHIFT" => Some((0xA1, false)),
        _ => None,
    }
}

#[cfg(target_os = "windows")]
fn make_scancode_input(vk: u16, extended: bool, key_up: bool) -> INPUT {
    let scan = unsafe { MapVirtualKeyW(vk as u32, MAPVK_VK_TO_VSC) as u16 };
    let mut flags = KEYEVENTF_SCANCODE;
    if extended {
        flags |= KEYEVENTF_EXTENDEDKEY;
    }
    if key_up {
        flags |= KEYEVENTF_KEYUP;
    }
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: VIRTUAL_KEY(0),
                wScan: scan,
                dwFlags: KEYBD_EVENT_FLAGS(flags.0),
                time: 0,
                dwExtraInfo: 0,
            },
        },
    }
}

/// Envía una combinación de teclas (ej. `"Alt+N"`, `"I"`, `"Backspace"`) usando
/// Win32 `SendInput` con Hardware Scan Codes para compatibilidad directa con Star Citizen.
/// Opcionalmente restaura la posición del cursor en el monitor principal tras un toque en LESOWN.
#[cfg(target_os = "windows")]
pub fn send_key_chord(
    chord: &str,
    hold_ms: u64,
    restore_cursor: bool,
) -> Result<(), String> {
    let mut mods: Vec<(u16, bool)> = Vec::new();
    let mut main_key: Option<(u16, bool)> = None;

    for raw in chord.split('+') {
        let tok = raw.trim();
        if tok.is_empty() {
            continue;
        }
        match tok.to_uppercase().as_str() {
            "ALT" | "LALT" => mods.push((0xA4, false)),
            "RALT" => mods.push((0xA5, true)),
            "CTRL" | "CONTROL" | "LCTRL" => mods.push((0xA2, false)),
            "RCTRL" => mods.push((0xA3, true)),
            "SHIFT" | "LSHIFT" => mods.push((0xA0, false)),
            "RSHIFT" => mods.push((0xA1, false)),
            _ => {
                main_key = token_to_vk(tok);
            }
        }
    }

    let (main_vk, main_ext) =
        main_key.ok_or_else(|| format!("Tecla no reconocida en keybind: '{}'", chord))?;

    // Guardar cursor actual (si estaba fuera del monitor principal por el toque en LESOWN, volver al centro principal)
    let mut prev_cursor = POINT::default();
    let had_cursor = unsafe { GetCursorPos(&mut prev_cursor).is_ok() };

    // Asegurar que Star Citizen tenga el foco para recibir el Scan Code
    crate::focus_starcitizen_window();
    std::thread::sleep(Duration::from_millis(12));

    unsafe {
        // 1. Presionar modificadores
        for &(mvk, mext) in &mods {
            let inp = [make_scancode_input(mvk, mext, false)];
            SendInput(&inp, std::mem::size_of::<INPUT>() as i32);
        }
        if !mods.is_empty() {
            std::thread::sleep(Duration::from_millis(14));
        }

        // 2. Presionar tecla principal
        let down = [make_scancode_input(main_vk, main_ext, false)];
        SendInput(&down, std::mem::size_of::<INPUT>() as i32);

        std::thread::sleep(Duration::from_millis(hold_ms.clamp(35, 3000)));

        // 3. Soltar tecla principal
        let up = [make_scancode_input(main_vk, main_ext, true)];
        SendInput(&up, std::mem::size_of::<INPUT>() as i32);

        if !mods.is_empty() {
            std::thread::sleep(Duration::from_millis(14));
        }

        // 4. Soltar modificadores en orden inverso
        for &(mvk, mext) in mods.iter().rev() {
            let inp = [make_scancode_input(mvk, mext, true)];
            SendInput(&inp, std::mem::size_of::<INPUT>() as i32);
        }

        // 5. Restaurar cursor al centro del monitor principal si el toque vino de un monitor secundario
        if restore_cursor && had_cursor {
            let prim_w = GetSystemMetrics(SM_CXSCREEN).max(800);
            let prim_h = GetSystemMetrics(SM_CYSCREEN).max(600);
            let outside_primary = prev_cursor.x < 0
                || prev_cursor.x >= prim_w
                || prev_cursor.y < 0
                || prev_cursor.y >= prim_h;
            if outside_primary {
                let _ = SetCursorPos(prim_w / 2, prim_h / 2);
            }
        }
    }

    Ok(())
}

#[cfg(not(target_os = "windows"))]
pub fn send_key_chord(_chord: &str, _hold_ms: u64, _restore_cursor: bool) -> Result<(), String> {
    Ok(())
}

/// Convierte un binding de Star Citizen `actionmaps.xml` (ej. `kb1_lalt+n`, `kb1_u`, `kb1_tab`)
/// al formato legible del Cockpit (`Alt+N`, `U`, `Tab`).
fn normalize_sc_kb_binding(raw: &str) -> Option<String> {
    let trimmed = raw.trim().to_lowercase();
    let stripped = trimmed.strip_prefix("kb1_")?;
    if stripped.is_empty() || stripped == " " {
        return None;
    }

    let mut out: Vec<String> = Vec::new();
    for part in stripped.split('+') {
        let p = part.trim();
        let mapped = match p {
            "lalt" | "ralt" => "Alt".to_string(),
            "lctrl" | "rctrl" => "Ctrl".to_string(),
            "lshift" | "rshift" => "Shift".to_string(),
            "backspace" => "Backspace".to_string(),
            "tab" => "Tab".to_string(),
            "space" => "Space".to_string(),
            "enter" | "return" => "Enter".to_string(),
            "insert" => "Insert".to_string(),
            "delete" => "Delete".to_string(),
            "home" => "Home".to_string(),
            "end" => "End".to_string(),
            "pgup" => "PageUp".to_string(),
            "pgdn" => "PageDown".to_string(),
            other if other.len() == 1 => other.to_uppercase(),
            other if other.starts_with('f') && other.len() <= 3 => other.to_uppercase(),
            _ => return None,
        };
        out.push(mapped);
    }

    if out.is_empty() {
        None
    } else {
        Some(out.join("+"))
    }
}

/// Busca `actionmaps.xml` en la carpeta de Star Citizen configurada (o rutas estándar)
/// e importa los keybinds personalizados para las acciones del Cockpit MFD.
pub fn import_sc_actionmaps(sc_folder: &str) -> Result<HashMap<String, String>, String> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if !sc_folder.trim().is_empty() {
        candidates.push(
            PathBuf::from(sc_folder)
                .join("USER")
                .join("Client")
                .join("0")
                .join("Profiles")
                .join("default")
                .join("actionmaps.xml"),
        );
    }
    for drive in ["C:", "D:", "E:", "F:"] {
        for sub in [
            r"Program Files\Roberts Space Industries\StarCitizen\LIVE",
            r"Games\StarCitizen\StarCitizen\LIVE",
            r"StarCitizen\LIVE",
        ] {
            candidates.push(
                PathBuf::from(format!(r"{}\{}", drive, sub))
                    .join("USER")
                    .join("Client")
                    .join("0")
                    .join("Profiles")
                    .join("default")
                    .join("actionmaps.xml"),
            );
        }
    }

    let xml_path = candidates
        .into_iter()
        .find(|p| p.is_file())
        .ok_or_else(|| {
            "No se encontró actionmaps.xml. Indica tu carpeta LIVE/PTU en Sys o guarda una configuración personalizada en Star Citizen.".to_string()
        })?;

    let content = fs::read_to_string(&xml_path)
        .map_err(|e| format!("Error leyendo {}: {}", xml_path.display(), e))?;

    let sc_to_cockpit: &[(&str, &str)] = &[
        ("v_power_toggle", "power"),
        ("v_power_toggle_thrusters", "engines"),
        ("v_toggle_landing_system", "gear"),
        ("v_atc_request", "atc"),
        ("v_ifcs_toggle_vector_decoupling", "coupled"),
        ("v_toggle_vtol", "vtol"),
        ("v_lights", "lights"),
        ("v_doors_toggle_all", "doors"),
        ("v_doors_lock_all", "lock_doors"),
        ("v_master_mode_cycle", "master_mode"),
        ("v_ifcs_toggle_cruise_control", "cruise"),
        ("v_self_destruct", "self_destruct"),
        ("v_power_preset_weapons", "pwr_weapons"),
        ("v_power_preset_thrusters", "pwr_engines"),
        ("v_power_preset_shields", "pwr_shields"),
        ("v_power_preset_reset", "pwr_reset"),
        ("v_weapon_countermeasure_decoy_launch", "decoy"),
        ("v_weapon_countermeasure_noise_launch", "noise"),
        ("v_target_lock_selected", "lock_target"),
        ("v_target_cycle_hostile_fwd", "cycle_hostile"),
        ("v_scanning_trigger_scan", "scan_ping"),
        ("v_mining_toggle_mode", "mining_mode"),
        ("v_eject", "eject"),
    ];

    let mut imported = default_cockpit_keybinds();
    let re = Regex::new(
        r#"(?s)<action\s+name="([^"]+)"[^>]*>.*?<rebind\s+[^>]*input="(kb1_[^"]+)"[^>]*/>"#,
    )
    .map_err(|e| e.to_string())?;

    for caps in re.captures_iter(&content) {
        let sc_action = &caps[1];
        let kb_input = &caps[2];
        if let Some((_, cockpit_id)) = sc_to_cockpit.iter().find(|(sc, _)| *sc == sc_action) {
            if let Some(norm) = normalize_sc_kb_binding(kb_input) {
                imported.insert((*cockpit_id).to_string(), norm);
            }
        }
    }

    Ok(imported)
}
