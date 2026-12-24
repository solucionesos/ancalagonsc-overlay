use regex::Regex;
use serde::{Deserialize, Serialize};
use std::f64::consts::PI;
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};

/// Epoch de rotación planetaria estándar de Star Citizen (2020-01-01T00:00:00Z en ms).
const SC_ZERO_TIME_MS: f64 = 1_577_836_800_000.0;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BodyDef {
    pub system: String,
    pub code: String,
    pub name: String,
    pub body_type: String, // "planet" | "moon"
    /// Centro del cuerpo en coordenadas del sistema (metros).
    pub bx: f64,
    pub by: f64,
    pub bz: f64,
    /// Radio superficial en km.
    pub radius_km: f64,
    /// Distancia de los Orbital Markers al centro en km.
    pub om_km: f64,
    /// Duración del día en horas (0.0 si está acoplado por marea).
    pub day_hours: f64,
    /// Corrección angular de rotación en grados.
    pub rotation_offset_deg: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RawCoords {
    pub x: f64,
    pub y: f64,
    pub z: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SolarInfo {
    pub known: bool,
    pub is_day: bool,
    pub polar: Option<String>, // "day" | "night"
    pub elev_deg: f64,
    pub sunrise_in_s: Option<i64>,
    pub sunset_in_s: Option<i64>,
    pub day_length_s: Option<i64>,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocationFix {
    pub timestamp_ms: i64,
    pub source: String, // "clipboard" | "manual"
    pub raw_text: String,
    pub raw: RawCoords,
    pub in_space: bool,
    pub system: String,
    pub body_code: String,
    pub body_name: String,
    pub body_type: String,
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub alt_m: f64,
    pub distance_km: f64,
    pub scar: String,
    pub om_km: Option<f64>,
    pub sun: SolarInfo,
}

/// Catálogo abierto comunitario de cuerpos celestes (Stanton y Pyro).
/// Si el usuario coloca un `bodies.json` personalizado en `%APPDATA%/AncalagonOverlay/bodies.json`,
/// se carga automáticamente con prioridad.
fn builtin_bodies() -> Vec<BodyDef> {
    let b = |sys: &str,
             code: &str,
             name: &str,
             btype: &str,
             bx: f64,
             by: f64,
             bz: f64,
             r: f64,
             om: f64,
             day_h: f64,
             rot_off: f64| BodyDef {
        system: sys.to_string(),
        code: code.to_string(),
        name: name.to_string(),
        body_type: btype.to_string(),
        bx,
        by,
        bz,
        radius_km: r,
        om_km: om,
        day_hours: day_h,
        rotation_offset_deg: rot_off,
    };

    vec![
        // ── STANTON ──
        b("STANTON", "1", "Hurston", "planet", 12_850_457_093.0, 0.0, 0.0, 1000.0, 1437.0, 2.47, 0.0),
        b("STANTON", "1A", "Arial", "moon", 12_892_688_630.0, -30_495_425.0, 0.0, 344.5, 495.0, 5.51, 0.0),
        b("STANTON", "1B", "Aberdeen", "moon", 12_905_691_941.0, 40_949_525.0, 0.0, 274.0, 394.0, 2.50, 0.0),
        b("STANTON", "1C", "Magda", "moon", 12_792_688_630.0, -74_521_265.0, 0.0, 340.8, 490.0, 1.85, 0.0),
        b("STANTON", "1D", "Ita", "moon", 12_830_211_325.0, 114_920_632.0, 0.0, 325.0, 467.0, 4.18, 0.0),
        b("STANTON", "2", "Crusader", "planet", -18_962_176_000.0, -2_664_960_000.0, 0.0, 7450.0, 10700.0, 7.21, 0.0),
        b("STANTON", "2A", "Cellin", "moon", -18_987_611_000.0, -2_709_009_000.0, 0.0, 260.0, 374.0, 4.35, 0.0),
        b("STANTON", "2B", "Daymar", "moon", -18_930_539_000.0, -2_610_158_000.0, 0.0, 295.0, 424.0, 2.47, 0.0),
        b("STANTON", "2C", "Yela", "moon", -19_022_916_000.0, -2_613_996_000.0, 0.0, 313.0, 450.0, 1.83, 0.0),
        b("STANTON", "3", "ArcCorp", "planet", 18_587_664_740.0, -22_151_916_920.0, 0.0, 800.0, 1150.0, 3.11, 0.0),
        b("STANTON", "3A", "Lyria", "moon", 18_644_885_000.0, -22_112_910_000.0, 0.0, 223.0, 321.0, 6.22, 0.0),
        b("STANTON", "3B", "Wala", "moon", 18_537_115_000.0, -22_234_640_000.0, 0.0, 283.0, 407.0, 6.45, 0.0),
        b("STANTON", "4", "microTech", "planet", 22_462_016_306.0, 37_185_625_646.0, 0.0, 1000.0, 1437.0, 4.10, 0.0),
        b("STANTON", "4A", "Calliope", "moon", 22_398_260_000.0, 37_168_835_000.0, 0.0, 240.0, 345.0, 4.65, 0.0),
        b("STANTON", "4B", "Clio", "moon", 22_476_750_000.0, 37_091_010_000.0, 0.0, 337.2, 485.0, 2.86, 0.0),
        b("STANTON", "4C", "Euterpe", "moon", 22_488_100_000.0, 37_081_120_000.0, 0.0, 213.0, 306.0, 3.30, 0.0),
        // ── PYRO ──
        b("PYRO", "1", "Pyro I", "planet", -23_312_000_000.0, 13_459_000_000.0, 0.0, 650.0, 935.0, 3.50, 0.0),
        b("PYRO", "2", "Monox", "planet", -29_156_000_000.0, -25_134_000_000.0, 0.0, 800.0, 1150.0, 4.20, 0.0),
        b("PYRO", "3", "Bloom", "planet", 46_200_000_000.0, 18_900_000_000.0, 0.0, 1000.0, 1437.0, 3.80, 0.0),
        b("PYRO", "4", "Pyro IV", "planet", -48_500_000_000.0, 52_100_000_000.0, 0.0, 650.0, 935.0, 4.50, 0.0),
        b("PYRO", "5", "Pyro V", "planet", -49_000_000_000.0, 53_000_000_000.0, 0.0, 6500.0, 9350.0, 6.00, 0.0),
        b("PYRO", "6", "Terminus", "planet", 61_500_000_000.0, -78_400_000_000.0, 0.0, 1000.0, 1437.0, 5.10, 0.0),
        // ── NYX (Alpha 5.0 LIVE) ──
        b("NYX", "1", "Nyx I", "planet", 6_468_492_860.0, -3_793_892_632.0, 0.0, 1000.0, 1437.0, 3.50, 0.0),
        b("NYX", "DL", "Delamar (Levski)", "moon", -11_800_000_000.0, 16_200_000_000.0, 0.0, 75.0, 150.0, 4.00, 0.0),
    ]
}

pub fn load_bodies() -> &'static Vec<BodyDef> {
    static BODIES: OnceLock<Vec<BodyDef>> = OnceLock::new();
    BODIES.get_or_init(|| {
        if let Some(cfg_dir) = dirs::config_dir() {
            let custom = cfg_dir.join("AncalagonOverlay").join("bodies.json");
            if let Ok(raw) = std::fs::read_to_string(custom) {
                if let Ok(parsed) = serde_json::from_str::<Vec<BodyDef>>(&raw) {
                    if !parsed.is_empty() {
                        return parsed;
                    }
                }
            }
        }
        builtin_bodies()
    })
}

pub fn find_body_by_name(name: &str) -> Option<&'static BodyDef> {
    let clean = name.trim().to_lowercase();
    if clean.is_empty() {
        return None;
    }
    let bodies = load_bodies();
    if let Some(exact) = bodies.iter().find(|b| b.name.to_lowercase() == clean) {
        return Some(exact);
    }
    // Aliases frecuentes en Game.log (ej. "nyx1", "stanton2b", "delamar")
    let compact = clean.replace([' ', '_', '-', '(', ')'], "");
    bodies.iter().find(|b| {
        let bn = b.name.to_lowercase().replace([' ', '_', '-', '(', ')'], "");
        let sys_code = format!("{}{}", b.system.to_lowercase(), b.code.to_lowercase());
        bn == compact
            || bn.contains(&compact)
            || compact.contains(&bn)
            || compact.contains(&sys_code)
    })
}

pub fn find_body_by_radius_and_hint(radius_km: f64, hint: &str) -> Option<&'static BodyDef> {
    let bodies = load_bodies();
    if !hint.trim().is_empty() {
        if let Some(by_hint) = find_body_by_name(hint) {
            if (by_hint.radius_km - radius_km).abs() <= 120.0 {
                return Some(by_hint);
            }
        }
    }
    // Si no coincide el hint, buscar el cuerpo con radio más cercano (tolerancia 80 km)
    bodies
        .iter()
        .min_by(|a, b| {
            let da = (a.radius_km - radius_km).abs();
            let db = (b.radius_km - radius_km).abs();
            da.partial_cmp(&db).unwrap_or(std::cmp::Ordering::Equal)
        })
        .filter(|b| (b.radius_km - radius_km).abs() <= 80.0)
}

pub fn parse_raw_coordinates(text: &str) -> Option<RawCoords> {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| {
        Regex::new(r"(?i)Coordinates:\s*x:\s*(-?\d+(?:\.\d+)?)\s+y:\s*(-?\d+(?:\.\d+)?)\s+z:\s*(-?\d+(?:\.\d+)?)")
            .expect("regex /showlocation inválida")
    });
    let caps = re.captures(text)?;
    let x = caps.get(1)?.as_str().parse::<f64>().ok()?;
    let y = caps.get(2)?.as_str().parse::<f64>().ok()?;
    let z = caps.get(3)?.as_str().parse::<f64>().ok()?;
    if !(x.is_finite() && y.is_finite() && z.is_finite()) {
        return None;
    }
    Some(RawCoords { x, y, z })
}

fn mod_pos(n: f64, d: f64) -> f64 {
    ((n % d) + d) % d
}

fn body_hour_angle_deg(b: &BodyDef, t_ms: f64) -> f64 {
    if b.day_hours <= 0.0 {
        return mod_pos(b.rotation_offset_deg, 360.0);
    }
    let cycles = (t_ms - SC_ZERO_TIME_MS) / 3_600_000.0 / b.day_hours;
    mod_pos(mod_pos(cycles, 1.0) * 360.0 + b.rotation_offset_deg, 360.0)
}

/// Designación SCAR (Murphy Exploration Group) compacta a partir de lat/lon (-90..90, -180..180).
pub fn compute_scar(lat_deg: f64, lon_deg: f64) -> String {
    if lat_deg >= 80.0 {
        let sector = ((mod_pos(lon_deg, 360.0) / 90.0).floor() as i32) + 1;
        return format!("NP-{}", sector.clamp(1, 4));
    }
    if lat_deg <= -80.0 {
        let sector = ((mod_pos(lon_deg, 360.0) / 90.0).floor() as i32) + 1;
        return format!("SP-{}", sector.clamp(1, 4));
    }
    // Bandas de latitud de 20° entre -80° y +80° -> A..H (Norte a Sur)
    let bands = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    let band_idx = (((80.0 - lat_deg) / 20.0).floor() as usize).min(7);
    let band = bands[band_idx];

    // 18 sectores de longitud de 20° (01..18) comenzando en -180°
    let lon_norm = mod_pos(lon_deg + 180.0, 360.0);
    let sector = ((lon_norm / 20.0).floor() as usize).min(17) + 1;

    // Sub-cuadrante (1..4) dentro de la celda 20°x20°
    let lat_in_cell = mod_pos(80.0 - lat_deg, 20.0);
    let lon_in_cell = mod_pos(lon_norm, 20.0);
    let sub = match (lat_in_cell < 10.0, lon_in_cell < 10.0) {
        (true, true) => 1,
        (true, false) => 2,
        (false, true) => 3,
        (false, false) => 4,
    };
    format!("{band}{sector:02}-{sub}")
}

fn format_duration_short(secs: i64) -> String {
    let s = secs.max(0);
    let h = s / 3600;
    let m = (s % 3600) / 60;
    if h > 0 {
        format!("{h}h {m:02}m")
    } else if m > 0 {
        format!("{m}m")
    } else {
        format!("{s}s")
    }
}

/// Calcula el estado solar (día/noche, elevación solar y cuenta atrás a amanecer/atardecer).
fn compute_solar(b: &BodyDef, lat_deg: f64, lon_deg: f64, alt_m: f64, t_ms: f64) -> SolarInfo {
    // La estrella está en el origen (0, 0, 0) del sistema
    let sx = -b.bx;
    let sy = -b.by;
    let sz = -b.bz;
    let snorm = (sx * sx + sy * sy + sz * sz).sqrt();
    if snorm < 1.0 {
        return SolarInfo {
            known: false,
            is_day: true,
            polar: None,
            elev_deg: 0.0,
            sunrise_in_s: None,
            sunset_in_s: None,
            day_length_s: None,
            summary: "Ciclo solar no disponible".to_string(),
        };
    }

    // Vector unitario hacia la estrella en el marco del sistema
    let ux = sx / snorm;
    let uy = sy / snorm;
    let uz = sz / snorm;

    // Rotar el vector solar al marco local giratorio del cuerpo
    let a = body_hour_angle_deg(b, t_ms).to_radians();
    let slx = ux * a.cos() + uy * a.sin();
    let sly = -ux * a.sin() + uy * a.cos();
    let slz = uz;

    let sun_lat = slz.clamp(-1.0, 1.0).asin();
    let sun_lon = sly.atan2(slx);

    let lat = lat_deg.to_radians();
    let lon = lon_deg.to_radians();
    let hour_angle = lon - sun_lon;

    let sin_elev = (lat.sin() * sun_lat.sin() + lat.cos() * sun_lat.cos() * hour_angle.cos())
        .clamp(-1.0, 1.0);
    let elev_deg = sin_elev.asin().to_degrees();

    // Depresión del horizonte por altitud
    let r_m = (b.radius_km * 1000.0).max(1000.0);
    let dip_deg = if alt_m > 0.0 {
        (r_m / (r_m + alt_m)).clamp(-1.0, 1.0).acos().to_degrees()
    } else {
        0.0
    };
    let horizon_deg = -dip_deg;
    let is_day = elev_deg >= horizon_deg;

    if b.day_hours <= 0.0 {
        return SolarInfo {
            known: true,
            is_day,
            polar: Some(if is_day { "day".to_string() } else { "night".to_string() }),
            elev_deg,
            sunrise_in_s: None,
            sunset_in_s: None,
            day_length_s: None,
            summary: if is_day {
                "Día perpetuo".to_string()
            } else {
                "Noche perpetua".to_string()
            },
        };
    }

    let day_len_s = (b.day_hours * 3600.0).round() as i64;
    let cos_h0 = (horizon_deg.to_radians().sin() - lat.sin() * sun_lat.sin())
        / (lat.cos() * sun_lat.cos()).max(1e-9);

    if cos_h0 <= -1.0 {
        return SolarInfo {
            known: true,
            is_day: true,
            polar: Some("day".to_string()),
            elev_deg,
            sunrise_in_s: None,
            sunset_in_s: None,
            day_length_s: Some(day_len_s),
            summary: "Día polar".to_string(),
        };
    }
    if cos_h0 >= 1.0 {
        return SolarInfo {
            known: true,
            is_day: false,
            polar: Some("night".to_string()),
            elev_deg,
            sunrise_in_s: None,
            sunset_in_s: None,
            day_length_s: Some(day_len_s),
            summary: "Noche polar".to_string(),
        };
    }

    let h0 = cos_h0.acos(); // radianes desde el mediodía al atardecer (0..PI)
    // Ángulo horario actual normalizado a [0, 2*PI): 0 = mediodía, +h0 = atardecer, 2*PI - h0 = amanecer
    let ha = mod_pos(hour_angle, 2.0 * PI);
    let sunset_ha = h0;
    let sunrise_ha = 2.0 * PI - h0;

    let delta_to_sunset = mod_pos(sunset_ha - ha, 2.0 * PI);
    let delta_to_sunrise = mod_pos(sunrise_ha - ha, 2.0 * PI);

    let sunset_in_s = ((delta_to_sunset / (2.0 * PI)) * day_len_s as f64).round() as i64;
    let sunrise_in_s = ((delta_to_sunrise / (2.0 * PI)) * day_len_s as f64).round() as i64;

    let summary = if is_day {
        format!("Día · Atardecer en {}", format_duration_short(sunset_in_s))
    } else {
        format!("Noche · Amanecer en {}", format_duration_short(sunrise_in_s))
    };

    SolarInfo {
        known: true,
        is_day,
        polar: None,
        elev_deg,
        sunrise_in_s: Some(sunrise_in_s),
        sunset_in_s: Some(sunset_in_s),
        day_length_s: Some(day_len_s),
        summary,
    }
}

/// Calcula el ciclo solar actual en un destino planetario cualquiera (planeta/luna + lat/lon/alt).
pub fn compute_target_solar(body_name: &str, lat_deg: f64, lon_deg: f64, alt_m: f64) -> SolarInfo {
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as f64)
        .unwrap_or(0.0);
    if let Some(b) = find_body_by_name(body_name) {
        compute_solar(b, lat_deg, lon_deg, alt_m, now_ms)
    } else {
        SolarInfo {
            known: false,
            is_day: true,
            polar: None,
            elev_deg: 0.0,
            sunrise_in_s: None,
            sunset_in_s: None,
            day_length_s: None,
            summary: "Ciclo solar no disponible".to_string(),
        }
    }
}

pub fn decode_showlocation(text: &str, source: &str) -> Option<LocationFix> {
    let raw = parse_raw_coordinates(text)?;
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);

    let bodies = load_bodies();
    let mut best: Option<(&BodyDef, f64, f64)> = None;
    let mut nearest_any: Option<(&BodyDef, f64)> = None;

    for b in bodies {
        let dx = raw.x - b.bx;
        let dy = raw.y - b.by;
        let dz = raw.z - b.bz;
        let dist_km = (dx * dx + dy * dy + dz * dz).sqrt() / 1000.0;

        if nearest_any.map(|(_, d)| dist_km < d).unwrap_or(true) {
            nearest_any = Some((b, dist_km));
        }

        let reach_km = (2.0 * b.om_km).max(3.0 * b.radius_km);
        if dist_km <= reach_km {
            let score = dist_km / reach_km;
            if best.map(|(_, _, s)| score < s).unwrap_or(true) {
                best = Some((b, dist_km, score));
            }
        }
    }

    if let Some((b, dist_km, _)) = best {
        let rel_x = raw.x - b.bx;
        let rel_y = raw.y - b.by;
        let rel_z = raw.z - b.bz;

        let a = body_hour_angle_deg(b, now_ms as f64).to_radians();
        let lx = rel_x * a.cos() + rel_y * a.sin();
        let ly = -rel_x * a.sin() + rel_y * a.cos();
        let lz = rel_z;

        let r_len = (lx * lx + ly * ly + lz * lz).sqrt().max(1.0);
        let lat_deg = (lz / r_len).clamp(-1.0, 1.0).asin().to_degrees();
        let lon_deg = ly.atan2(lx).to_degrees();
        let alt_m = r_len - b.radius_km * 1000.0;
        let scar = compute_scar(lat_deg, lon_deg);
        let sun = compute_solar(b, lat_deg, lon_deg, alt_m, now_ms as f64);

        Some(LocationFix {
            timestamp_ms: now_ms,
            source: source.to_string(),
            raw_text: text.trim().to_string(),
            raw,
            in_space: false,
            system: b.system.clone(),
            body_code: b.code.clone(),
            body_name: b.name.clone(),
            body_type: b.body_type.clone(),
            lat_deg,
            lon_deg,
            alt_m,
            distance_km: dist_km,
            scar,
            om_km: Some(b.om_km),
            sun,
        })
    } else {
        let (sys, near_name, near_km) = nearest_any
            .map(|(b, d)| (b.system.clone(), format!("Espacio profundo (cerca de {})", b.name), d))
            .unwrap_or_else(|| ("DESCONOCIDO".to_string(), "Espacio profundo".to_string(), 0.0));

        Some(LocationFix {
            timestamp_ms: now_ms,
            source: source.to_string(),
            raw_text: text.trim().to_string(),
            raw,
            in_space: true,
            system: sys,
            body_code: "SPACE".to_string(),
            body_name: near_name,
            body_type: "space".to_string(),
            lat_deg: 0.0,
            lon_deg: 0.0,
            alt_m: near_km * 1000.0,
            distance_km: near_km,
            scar: "SPACE".to_string(),
            om_km: None,
            sun: SolarInfo {
                known: false,
                is_day: true,
                polar: None,
                elev_deg: 0.0,
                sunrise_in_s: None,
                sunset_in_s: None,
                day_length_s: None,
                summary: "En el Vacío".to_string(),
            },
        })
    }
}
