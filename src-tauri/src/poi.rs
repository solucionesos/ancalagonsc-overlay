use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::OnceLock;

use crate::showlocation::{
    compute_scar, find_body_by_name, find_body_by_radius_and_hint, load_bodies,
};

const BUNDLED_SCUNPACKED_POIS_JSON: &str = include_str!("scunpacked_pois.json");

fn default_source() -> String {
    "custom".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CatalogPoi {
    pub id: String,
    pub name: String,
    pub body_name: String,
    pub system: String,
    pub category: String,
    pub lat_deg: f64,
    pub lon_deg: f64,
    #[serde(default)]
    pub alt_m: f64,
    #[serde(default)]
    pub scar: String,
    #[serde(default)]
    pub om_km: Option<f64>,
    #[serde(default = "default_source")]
    pub source: String, // "builtin" | "custom" | "gamelog" | "saved"
}

#[derive(Debug, Clone, Serialize)]
pub struct PoiOcrMatch {
    pub poi: CatalogPoi,
    pub score: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct PoiOcrScanResult {
    pub raw_text: String,
    pub matches: Vec<PoiOcrMatch>,
}

/// Ruta del catálogo personalizado de POIs de la flota (`%APPDATA%\AncalagonOverlay\pois.json`).
pub fn custom_pois_path() -> String {
    dirs::config_dir()
        .map(|d| d.join("AncalagonOverlay").join("pois.json"))
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_else(|| "pois.json".to_string())
}

fn make_poi(
    id: &str,
    name: &str,
    body_name: &str,
    system: &str,
    category: &str,
    lat_deg: f64,
    lon_deg: f64,
    alt_m: f64,
) -> CatalogPoi {
    let om_km = find_body_by_name(body_name).map(|b| b.om_km);
    CatalogPoi {
        id: id.to_string(),
        name: name.to_string(),
        body_name: body_name.to_string(),
        system: system.to_string(),
        category: category.to_string(),
        lat_deg,
        lon_deg,
        alt_m,
        scar: compute_scar(lat_deg, lon_deg),
        om_km,
        source: "builtin".to_string(),
    }
}

/// Catálogo abierto comunitario de POIs clave (Stanton, Pyro y Nyx).
/// Se combina automáticamente con `%APPDATA%\AncalagonOverlay\pois.json` y con los POIs
/// detectados en tiempo real desde `Game.log`.
pub fn builtin_pois() -> Vec<CatalogPoi> {
    vec![
        // ── NYX I (Alpha 5.0) ──
        make_poi("nyx1-nams-hub", "Nam's Hub", "Nyx I", "NYX", "settlement", 53.949, 111.041, 0.0),
        make_poi("nyx1-last-junction", "Last Junction", "Nyx I", "NYX", "settlement", 32.35, -3.99, 0.0),
        make_poi("nyx1-rocky-hold", "Rocky Hold", "Nyx I", "NYX", "settlement", 37.53, 46.15, 0.0),
        make_poi("nyx1-liars-ford", "Liar's Ford", "Nyx I", "NYX", "settlement", 28.40, 62.10, 0.0),
        make_poi("nyx1-blackburn-range", "Blackburn Range", "Nyx I", "NYX", "outpost", 41.20, -24.50, 0.0),
        make_poi("delamar-levski", "Levski", "Delamar (Levski)", "NYX", "city", 12.10, 44.20, 0.0),
        // ── STANTON: CRUSADER / DAYMAR / YELA / CELLIN ──
        make_poi("daymar-brio", "Brio's Breaker Yard", "Daymar", "STANTON", "outpost", -18.54, 159.95, 0.0),
        make_poi("daymar-shubin-scd1", "Shubin Mining Facility SCD-1", "Daymar", "STANTON", "outpost", 41.73, 51.31, 0.0),
        make_poi("daymar-arc-141", "ArcCorp Mining Area 141", "Daymar", "STANTON", "outpost", -24.47, 15.86, 0.0),
        make_poi("daymar-kudre-ore", "Kudre Ore", "Daymar", "STANTON", "outpost", -36.50, -72.81, 0.0),
        make_poi("daymar-kudre-cave", "Kudre Ore Mine (Closed)", "Daymar", "STANTON", "cave", -36.12, -72.52, 0.0),
        make_poi("daymar-nt999xx", "Nuen Waste / NT-999-XX", "Daymar", "STANTON", "outpost", 18.88, -124.20, 0.0),
        make_poi("daymar-whistlers", "Whistler's Crypt", "Daymar", "STANTON", "wreck", -33.42, 43.18, 0.0),
        make_poi("daymar-javelin", "UEES Flyssa (Javelin Wreck)", "Daymar", "STANTON", "wreck", -12.35, 114.60, 0.0),
        make_poi("yela-jumptown", "Jumptown", "Yela", "STANTON", "outpost", -46.02, -137.45, 0.0),
        make_poi("yela-bennyhenge", "Benny Henge", "Yela", "STANTON", "wreck", 0.0, 0.0, 620000.0),
        make_poi("yela-deakins", "Deakins Research Outpost", "Yela", "STANTON", "outpost", 31.14, 29.88, 0.0),
        make_poi("yela-arc-157", "ArcCorp Mining Area 157", "Yela", "STANTON", "outpost", -19.22, 108.35, 0.0),
        make_poi("cellin-kareah-ref", "Tram & Myers Mining", "Cellin", "STANTON", "outpost", 48.20, -112.10, 0.0),
        make_poi("cellin-gallete", "Gallete Family Farms", "Cellin", "STANTON", "outpost", -14.80, 38.60, 0.0),
        make_poi("crusader-orison", "Orison", "Crusader", "STANTON", "city", 0.0, 0.0, 82000.0),
        // ── STANTON: HURSTON & LUNAS ──
        make_poi("hurston-lorville", "Lorville", "Hurston", "STANTON", "city", 0.0, 0.0, 0.0),
        make_poi("hurston-reclamation", "Reclamation & Disposal Orinth", "Hurston", "STANTON", "outpost", -26.51, 86.12, 0.0),
        make_poi("hurston-picker", "Picker's Field", "Hurston", "STANTON", "settlement", 22.15, -43.80, 0.0),
        make_poi("hurston-rappel", "Rappel", "Hurston", "STANTON", "settlement", -11.40, 142.30, 0.0),
        make_poi("hurston-zephyr", "Zephyr", "Hurston", "STANTON", "settlement", 34.80, 66.20, 0.0),
        make_poi("hurston-makers-point", "Maker's Point", "Hurston", "STANTON", "settlement", -39.10, -21.40, 0.0),
        make_poi("aberdeen-klescher", "Klescher Rehabilitation Facility", "Aberdeen", "STANTON", "outpost", -42.10, 118.40, 0.0),
        make_poi("aberdeen-hdms-norgaard", "HDMS-Norgaard", "Aberdeen", "STANTON", "outpost", 21.30, -64.20, 0.0),
        make_poi("arial-bezdek", "HDMS-Bezdek", "Arial", "STANTON", "outpost", -15.40, 41.90, 0.0),
        make_poi("arial-lathan", "HDMS-Lathan", "Arial", "STANTON", "outpost", 38.20, -110.50, 0.0),
        // ── STANTON: ARCCORP & LUNAS ──
        make_poi("arccorp-area18", "Area18", "ArcCorp", "STANTON", "city", 0.0, 0.0, 0.0),
        make_poi("lyria-shubin-sal2", "Shubin Mining Facility SAL-2", "Lyria", "STANTON", "outpost", 29.40, 74.10, 0.0),
        make_poi("lyria-shubin-sal5", "Shubin Mining Facility SAL-5", "Lyria", "STANTON", "outpost", -31.80, -88.20, 0.0),
        make_poi("lyria-paradise-cove", "Paradise Cove", "Lyria", "STANTON", "outpost", -17.60, 134.50, 0.0),
        make_poi("wala-samson", "Samson & Son's Salvage Center", "Wala", "STANTON", "outpost", 14.30, -142.80, 0.0),
        // ── STANTON: MICROTECH & LUNAS ──
        make_poi("mt-new-babbage", "New Babbage", "microTech", "STANTON", "city", 0.0, 0.0, 0.0),
        make_poi("mt-ghost-hollow", "Ghost Hollow", "microTech", "STANTON", "wreck", 48.92, -162.35, 0.0),
        make_poi("mt-astors-clearing", "Astor's Clearing", "microTech", "STANTON", "settlement", -21.40, 58.20, 0.0),
        make_poi("mt-bloodshot-ridge", "Bloodshot Ridge", "microTech", "STANTON", "settlement", 19.80, 112.40, 0.0),
        make_poi("mt-dunboro", "Dunboro", "microTech", "STANTON", "settlement", -35.60, -77.10, 0.0),
        make_poi("mt-harper", "Harper's Point", "microTech", "STANTON", "settlement", 31.20, -14.90, 0.0),
        make_poi("calliope-rayari-kaltag", "Rayari Kaltag Research Outpost", "Calliope", "STANTON", "outpost", 24.50, 88.10, 0.0),
        make_poi("clio-rayari-cantwell", "Rayari Cantwell Research Outpost", "Clio", "STANTON", "outpost", -28.90, -52.40, 0.0),
        make_poi("euterpe-buds-growery", "Bud's Growery", "Euterpe", "STANTON", "outpost", 18.70, 121.30, 0.0),
        // ── PYRO ──
        make_poi("pyro1-gray-gardens", "Gray Gardens Depot", "Pyro I", "PYRO", "outpost", 22.10, 45.80, 0.0),
        make_poi("pyro1-rustville", "Rustville", "Pyro I", "PYRO", "settlement", -14.20, -82.40, 0.0),
        make_poi("monox-jacksons-swap", "Jackson's Swap", "Monox", "PYRO", "settlement", 18.40, 110.20, 0.0),
        make_poi("monox-sunset-mesa", "Sunset Mesa", "Monox", "PYRO", "settlement", -31.50, -44.60, 0.0),
        make_poi("bloom-shepherds-rest", "Shepherd's Rest", "Bloom", "PYRO", "settlement", 34.10, 72.30, 0.0),
        make_poi("bloom-bueno-ravine", "Bueno Ravine", "Bloom", "PYRO", "settlement", -22.80, 134.10, 0.0),
        make_poi("bloom-golden-riviera", "Golden Riviera", "Bloom", "PYRO", "settlement", 12.60, -68.90, 0.0),
        make_poi("pyro4-chawlas-beach", "Chawla's Beach", "Pyro IV", "PYRO", "settlement", -19.40, 51.20, 0.0),
        make_poi("pyro4-sacren-plot", "Sacren's Plot", "Pyro IV", "PYRO", "settlement", 27.30, -119.50, 0.0),
        make_poi("terminus-ruin-ref", "Last Landings", "Terminus", "PYRO", "settlement", 41.80, 29.40, 0.0),
        make_poi("terminus-bullocks-reach", "Bullock's Reach", "Terminus", "PYRO", "settlement", -33.20, -96.70, 0.0),
    ]
}

#[derive(Debug, Deserialize)]
struct CustomPoiInput {
    #[serde(default)]
    id: Option<String>,
    name: String,
    body_name: String,
    #[serde(default)]
    system: Option<String>,
    #[serde(default)]
    category: Option<String>,
    lat_deg: f64,
    lon_deg: f64,
    #[serde(default)]
    alt_m: f64,
}

/// Carga POIs personalizados del usuario desde `%APPDATA%\AncalagonOverlay\pois.json` si existe.
pub fn load_custom_pois() -> Vec<CatalogPoi> {
    let path = custom_pois_path();
    let Ok(raw) = std::fs::read_to_string(&path) else {
        return Vec::new();
    };
    let Ok(parsed) = serde_json::from_str::<Vec<CustomPoiInput>>(&raw) else {
        return Vec::new();
    };
    parsed
        .into_iter()
        .filter(|p| !p.name.trim().is_empty() && p.lat_deg.is_finite() && p.lon_deg.is_finite())
        .enumerate()
        .map(|(idx, p)| {
            let body = find_body_by_name(&p.body_name);
            let sys = p
                .system
                .filter(|s| !s.trim().is_empty())
                .or_else(|| body.map(|b| b.system.clone()))
                .unwrap_or_else(|| "STANTON".to_string());
            let body_name = body
                .map(|b| b.name.clone())
                .unwrap_or_else(|| p.body_name.trim().to_string());
            CatalogPoi {
                id: p
                    .id
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or_else(|| format!("custom-{idx}")),
                name: p.name.trim().to_string(),
                body_name,
                system: sys,
                category: p.category.unwrap_or_else(|| "custom".to_string()),
                lat_deg: p.lat_deg,
                lon_deg: p.lon_deg,
                alt_m: p.alt_m,
                scar: compute_scar(p.lat_deg, p.lon_deg),
                om_km: body.map(|b| b.om_km),
                source: "custom".to_string(),
            }
        })
        .collect()
}

/// Ruta del catálogo sincronizado de `StarCitizenWiki/scunpacked-data`.
fn scunpacked_cache_path() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("AncalagonOverlay")
        .join("scunpacked_pois.json")
}

fn hydrate_pois(mut list: Vec<CatalogPoi>, source_tag: &str) -> Vec<CatalogPoi> {
    for p in &mut list {
        if p.scar.is_empty() {
            p.scar = compute_scar(p.lat_deg, p.lon_deg);
        }
        if p.om_km.is_none() {
            p.om_km = find_body_by_name(&p.body_name).map(|b| b.om_km);
        }
        if p.source.is_empty() {
            p.source = source_tag.to_string();
        }
    }
    list
}

/// Carga los POIs abiertos de `scunpacked-data` (desde caché local si se sincronizó, o del bundle incluido).
pub fn load_scunpacked_pois() -> Vec<CatalogPoi> {
    let cache_path = scunpacked_cache_path();
    if let Ok(raw) = std::fs::read_to_string(&cache_path) {
        if let Ok(parsed) = serde_json::from_str::<Vec<CatalogPoi>>(&raw) {
            if !parsed.is_empty() {
                return hydrate_pois(parsed, "scunpacked");
            }
        }
    }
    serde_json::from_str::<Vec<CatalogPoi>>(BUNDLED_SCUNPACKED_POIS_JSON)
        .map(|v| hydrate_pois(v, "scunpacked"))
        .unwrap_or_default()
}

#[derive(Debug, Deserialize)]
struct ScUnpackedEntity {
    #[serde(default)]
    uuid: String,
    #[serde(default)]
    name: String,
    #[serde(rename = "type", default)]
    kind: String,
    #[serde(default)]
    system: String,
    #[serde(default)]
    parent_uuid: Option<String>,
    #[serde(default)]
    x: f64,
    #[serde(default)]
    y: f64,
    #[serde(default)]
    z: f64,
}

#[derive(Debug, Deserialize)]
struct ScUnpackedStarmapFile {
    #[serde(default)]
    entities: Vec<ScUnpackedEntity>,
}

/// Convierte un `starmap_positions.json` de `StarCitizenWiki/scunpacked-data` a `CatalogPoi`
/// y lo guarda en `%APPDATA%\AncalagonOverlay\scunpacked_pois.json`.
pub fn import_scunpacked_starmap_json(raw_json: &str) -> Result<usize, String> {
    let parsed: ScUnpackedStarmapFile = serde_json::from_str(raw_json)
        .map_err(|e| format!("JSON de scunpacked-data inválido: {}", e))?;

    let mut by_id: HashMap<&str, &ScUnpackedEntity> = HashMap::new();
    for e in &parsed.entities {
        if !e.uuid.is_empty() {
            by_id.insert(e.uuid.as_str(), e);
        }
    }

    let mut out: Vec<CatalogPoi> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    for e in &parsed.entities {
        let name = e.name.trim();
        if name.is_empty() {
            continue;
        }
        let allowed_type = matches!(
            e.kind.as_str(),
            "Outpost"
                | "Outpost_InvalidQT"
                | "LandingZone"
                | "PointOfInterest"
                | "Manmade"
                | "Manmade_VisibleOnInteraction"
        );
        if !allowed_type {
            continue;
        }
        let lower_name = name.to_lowercase();
        if lower_name.contains("asteroid")
            || lower_name.contains("mission location")
            || lower_name.contains("jumppoint")
            || lower_name.contains("orbital marker")
            || lower_name.starts_with("om-")
        {
            continue;
        }

        let Some(parent_id) = e.parent_uuid.as_deref() else {
            continue;
        };
        let Some(parent) = by_id.get(parent_id) else {
            continue;
        };
        if parent.kind != "Planet" && parent.kind != "Moon" {
            continue;
        }

        let dx = e.x - parent.x;
        let dy = e.y - parent.y;
        let dz = e.z - parent.z;
        let r = (dx * dx + dy * dy + dz * dz).sqrt();
        if !r.is_finite() || r < 10_000.0 || r > 15_000_000.0 {
            continue;
        }

        let lat_deg = (dz / r).clamp(-1.0, 1.0).asin().to_degrees();
        let lon_deg = dy.atan2(dx).to_degrees();
        let body_name = parent.name.trim().to_string();
        let key = format!("{}::{}", normalize_text(name), normalize_text(&body_name));
        if !seen.insert(key) {
            continue;
        }

        let category = if e.kind == "LandingZone" {
            "city"
        } else if lower_name.contains("cave") {
            "cave"
        } else if lower_name.contains("wreck")
            || lower_name.contains("derelict")
            || lower_name.contains("javelin")
            || lower_name.contains("crypt")
            || lower_name.contains("hollow")
        {
            "wreck"
        } else if lower_name.contains("bunker")
            || lower_name.contains("facility")
            || lower_name.contains("security")
            || lower_name.contains("depot")
        {
            "bunker"
        } else if e.kind == "PointOfInterest" {
            "settlement"
        } else {
            "outpost"
        };

        let body_def = find_body_by_name(&body_name);
        let alt_m = body_def
            .map(|b| (r - b.radius_km * 1000.0).max(0.0))
            .unwrap_or(0.0);

        let short_id = if e.uuid.len() >= 12 {
            &e.uuid[..12]
        } else {
            e.uuid.as_str()
        };

        out.push(CatalogPoi {
            id: format!("scu-{short_id}"),
            name: name.to_string(),
            body_name,
            system: e.system.trim().to_uppercase(),
            category: category.to_string(),
            lat_deg: (lat_deg * 10_000.0).round() / 10_000.0,
            lon_deg: (lon_deg * 10_000.0).round() / 10_000.0,
            alt_m,
            scar: compute_scar(lat_deg, lon_deg),
            om_km: body_def.map(|b| b.om_km),
            source: "scunpacked".to_string(),
        });
    }

    if out.is_empty() {
        return Err("No se encontraron POIs planetarios válidos en el JSON.".to_string());
    }

    let cache_path = scunpacked_cache_path();
    if let Some(parent_dir) = cache_path.parent() {
        let _ = std::fs::create_dir_all(parent_dir);
    }
    let serialized = serde_json::to_string(&out).map_err(|e| e.to_string())?;
    std::fs::write(&cache_path, serialized).map_err(|e| e.to_string())?;
    Ok(out.len())
}

/// Combina POIs detectados en `Game.log` (mayor prioridad) + personalizados + `scunpacked-data` + catálogo base.
pub fn merged_poi_catalog(discovered: &[CatalogPoi]) -> Vec<CatalogPoi> {
    let mut out: Vec<CatalogPoi> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    let mut push_unique = |poi: CatalogPoi| {
        let key = format!(
            "{}::{}",
            normalize_text(&poi.name),
            normalize_text(&poi.body_name)
        );
        if seen.insert(key) {
            out.push(poi);
        }
    };

    // 1. POIs exactos recién detectados en Game.log
    for p in discovered {
        push_unique(p.clone());
    }
    // 2. POIs personalizados en %APPDATA%\AncalagonOverlay\pois.json
    for p in load_custom_pois() {
        push_unique(p);
    }
    // 3. Biblioteca abierta scunpacked-data (517+ POIs de Stanton/Pyro/Nyx)
    for p in load_scunpacked_pois() {
        push_unique(p);
    }
    // 4. Catálogo comunitario base (Nyx I Alpha 5.0 y especiales)
    for p in builtin_pois() {
        push_unique(p);
    }
    out
}

/// Parsea una línea `SURROGATE enabling grid surrogate tracking for ... (Nombre) (x y z) in grid of <planeta>`
/// de `Game.log` y devuelve un `CatalogPoi` con coordenadas planetarias exactas.
pub fn parse_surrogate_line(line: &str, body_hint: &str) -> Option<CatalogPoi> {
    if !line.contains("SURROGATE") || !line.contains("surrogate tracking") {
        return None;
    }
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| {
        Regex::new(
            r"(?i)SURROGATE\s+enabling\s+grid\s+surrogate\s+tracking\s+for\s+([^\s(]+)\s+\(([^)]+)\)\s+\((-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)\)(?:\s+in\s+grid\s+of\s+([^\s]+))?",
        )
        .expect("regex SURROGATE inválida")
    });
    let caps = re.captures(line)?;
    let cluster_id = caps.get(1)?.as_str().trim();
    let raw_name = caps.get(2)?.as_str().trim();
    if raw_name.is_empty() || raw_name.eq_ignore_ascii_case("unknown") {
        return None;
    }
    let x = caps.get(3)?.as_str().parse::<f64>().ok()?;
    let y = caps.get(4)?.as_str().parse::<f64>().ok()?;
    let z = caps.get(5)?.as_str().parse::<f64>().ok()?;
    if !(x.is_finite() && y.is_finite() && z.is_finite()) {
        return None;
    }

    let r_len = (x * x + y * y + z * z).sqrt();
    if r_len < 10_000.0 {
        return None;
    }

    let grid_hint = caps.get(6).map(|m| m.as_str().trim()).unwrap_or("");
    let effective_hint = if !grid_hint.is_empty() {
        grid_hint
    } else {
        body_hint
    };

    let r_km = r_len / 1000.0;
    let body = find_body_by_radius_and_hint(r_km, effective_hint);
    let (body_name, system, radius_km, om_km) = if let Some(b) = body {
        (b.name.clone(), b.system.clone(), b.radius_km, Some(b.om_km))
    } else if !effective_hint.trim().is_empty() {
        (effective_hint.trim().to_string(), "DESCONOCIDO".to_string(), r_km, None)
    } else {
        ("Planeta actual".to_string(), "DESCONOCIDO".to_string(), r_km, None)
    };

    let lat_deg = (z / r_len).clamp(-1.0, 1.0).asin().to_degrees();
    let lon_deg = y.atan2(x).to_degrees();
    let alt_m = (r_len - radius_km * 1000.0).max(0.0);

    let lower_cluster = cluster_id.to_lowercase();
    let category = if lower_cluster.starts_with("sector_") {
        "region"
    } else if lower_cluster.contains("cave") {
        "cave"
    } else if lower_cluster.contains("wreck") || lower_cluster.contains("derelict") {
        "wreck"
    } else if lower_cluster.contains("bunker") || lower_cluster.contains("ugf") {
        "bunker"
    } else if lower_cluster.contains("outpost") || lower_cluster.contains("mining") || lower_cluster.contains("extraction") {
        "outpost"
    } else {
        "settlement"
    };

    Some(CatalogPoi {
        id: format!("gamelog-{}", normalize_text(raw_name).replace(' ', "-")),
        name: raw_name.to_string(),
        body_name,
        system,
        category: category.to_string(),
        lat_deg,
        lon_deg,
        alt_m,
        scar: compute_scar(lat_deg, lon_deg),
        om_km,
        source: "gamelog".to_string(),
    })
}

pub fn normalize_text(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut prev_space = true;
    for ch in s.chars() {
        if ch.is_alphanumeric() {
            for lc in ch.to_lowercase() {
                out.push(lc);
            }
            prev_space = false;
        } else if !prev_space {
            out.push(' ');
            prev_space = true;
        }
    }
    out.trim().to_string()
}

/// Extrae coordenadas directas `LAT° LON°` del Starmap de Star Citizen (barra inferior izquierda:
/// `NYX > NYX I > 0.00° -30.39° 7.50GM`) cuando el POI seleccionado no está todavía en el catálogo.
fn extract_starmap_coords_poi(raw_text: &str, current_body_hint: Option<&str>) -> Option<CatalogPoi> {
    static RE_DEG: OnceLock<Regex> = OnceLock::new();
    static RE_STARMAP_PAIR: OnceLock<Regex> = OnceLock::new();
    let re_deg = RE_DEG.get_or_init(|| {
        Regex::new(r"(-?\d{1,2}\.\d{1,3})\s*[°º]\s*(-?\d{1,3}\.\d{1,3})\s*[°º]")
            .expect("regex starmap coords inválida")
    });
    // Tolerante cuando WinRT OCR omite o deforma el símbolo `°` antes de `7.50GM` / `1.86MM` / `450KM`
    let re_pair = RE_STARMAP_PAIR.get_or_init(|| {
        Regex::new(r"(?i)(-?\d{1,2}\.\d{2})\s*[°ºo*]?\s+(-?\d{1,3}\.\d{2})\s*[°ºo*]?\s+\d+(?:\.\d+)?\s*(?:GM|MM|KM)\b")
            .expect("regex starmap pair inválida")
    });

    let caps = re_deg.captures(raw_text).or_else(|| re_pair.captures(raw_text))?;
    let lat_deg = caps.get(1)?.as_str().parse::<f64>().ok()?;
    let lon_deg = caps.get(2)?.as_str().parse::<f64>().ok()?;
    if !lat_deg.is_finite() || !lon_deg.is_finite() || lat_deg.abs() > 90.0 || lon_deg.abs() > 180.0 {
        return None;
    }

    // Detectar qué planeta/luna aparece mencionado en el texto OCR del Starmap
    let norm_ocr = normalize_text(raw_text);
    let detected_body = load_bodies()
        .iter()
        .find(|b| {
            let bn = normalize_text(&b.name);
            bn.len() >= 3 && norm_ocr.contains(&bn)
        })
        .or_else(|| current_body_hint.and_then(find_body_by_name));

    let (body_name, system, om_km) = if let Some(b) = detected_body {
        (b.name.clone(), b.system.clone(), Some(b.om_km))
    } else {
        (
            current_body_hint.unwrap_or("Planeta actual").to_string(),
            "STANTON".to_string(),
            None,
        )
    };

    // Intentar leer un nombre de POI visible en el panel del Starmap (ej. BALTZ'S MAIN SITE)
    static RE_POI_NAME: OnceLock<Regex> = OnceLock::new();
    let re_name = RE_POI_NAME.get_or_init(|| {
        Regex::new(r"(?i)([A-Z0-9][A-Z0-9' -]{2,34}?(?:MAIN\s*SITE|OUTPOST|HUB|STATION|DEPOT|MINE|CAVE|RIDGE|HOLD|FORD|JUNCTION|PARK|RANGE|POINT|FIELD|LANDINGS|REST|CLEARING|COVE|FARM|FARMS|YARD|CENTER))\b")
            .expect("regex poi name inválida")
    });
    let label = re_name
        .captures(raw_text)
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().trim().to_string())
        .filter(|s| s.len() >= 4 && !s.to_uppercase().contains("SEARCH LOCATIONS"))
        .unwrap_or_else(|| format!("Starmap {} ({:.2}°, {:.2}°)", body_name, lat_deg, lon_deg));

    Some(CatalogPoi {
        id: format!("starmap-{:.2}-{:.2}", lat_deg, lon_deg),
        name: label,
        body_name,
        system,
        category: "starmap".to_string(),
        lat_deg,
        lon_deg,
        alt_m: 0.0,
        scar: compute_scar(lat_deg, lon_deg),
        om_km,
        source: "starmap_ocr".to_string(),
    })
}

/// Busca qué POIs del catálogo (incluidos detectados y guardados) aparecen en el texto OCR del Starmap/HUD.
pub fn match_pois_from_ocr_text(
    raw_text: &str,
    candidates: &[CatalogPoi],
    current_body_hint: Option<&str>,
) -> Vec<PoiOcrMatch> {
    let norm_ocr = normalize_text(raw_text);
    if norm_ocr.len() < 3 {
        return Vec::new();
    }
    let norm_compact = norm_ocr.replace(' ', "");
    let ocr_words: Vec<&str> = norm_ocr.split_whitespace().collect();
    let ocr_tokens: HashSet<&str> = ocr_words.iter().copied().collect();
    let body_hint_norm = current_body_hint.map(normalize_text).unwrap_or_default();

    let mut scored: Vec<PoiOcrMatch> = Vec::new();

    for poi in candidates {
        let norm_name = normalize_text(&poi.name);
        if norm_name.len() < 4 {
            continue;
        }
        let compact_name = norm_name.replace(' ', "");
        let mut score: u32 = 0;

        if norm_ocr.contains(&norm_name) {
            score = 100 + (norm_name.len().min(30) as u32);
        } else if compact_name.len() >= 5 && norm_compact.contains(&compact_name) {
            score = 92 + (compact_name.len().min(25) as u32);
        } else {
            // Coincidencia por palabras significativas (>= 3 caracteres)
            let name_tokens: Vec<&str> = norm_name
                .split_whitespace()
                .filter(|t| t.len() >= 3)
                .collect();
            if name_tokens.len() >= 2 {
                let matched = name_tokens
                    .iter()
                    .filter(|t| ocr_tokens.contains(*t))
                    .count();
                if matched == name_tokens.len() {
                    score = 84 + (matched as u32 * 4);
                } else if matched * 100 / name_tokens.len() >= 66 && matched >= 2 {
                    score = 68 + (matched as u32 * 4);
                }
            }

            // Búsqueda difusa (Jaro-Winkler con strsim) para tolerar 1-2 errores de OCR
            if score == 0 && norm_name.len() >= 6 && !ocr_words.is_empty() {
                let w_count = norm_name.split_whitespace().count().clamp(1, 5);
                let mut best_sim: f64 = 0.0;
                if ocr_words.len() >= w_count {
                    for win in ocr_words.windows(w_count) {
                        let cand = win.join(" ");
                        if (cand.len() as isize - norm_name.len() as isize).abs() > 4 {
                            continue;
                        }
                        let sim = strsim::jaro_winkler(&norm_name, &cand);
                        if sim > best_sim {
                            best_sim = sim;
                        }
                    }
                }
                if best_sim >= 0.89 {
                    score = 78 + (((best_sim - 0.89) * 180.0) as u32).min(18);
                }
            }
        }

        if score > 0 {
            if !body_hint_norm.is_empty() && normalize_text(&poi.body_name) == body_hint_norm {
                score += 18;
            }
            if poi.source == "gamelog" || poi.source == "saved" {
                score += 6;
            }
            scored.push(PoiOcrMatch {
                poi: poi.clone(),
                score,
            });
        }
    }

    // Fallback inteligente: si el Starmap muestra coordenadas `Lat° Lon°`, añadirlas como destino OCR directo
    if let Some(starmap_poi) = extract_starmap_coords_poi(raw_text, current_body_hint) {
        let score = if scored.is_empty() { 90 } else { 72 };
        scored.push(PoiOcrMatch {
            poi: starmap_poi,
            score,
        });
    }

    scored.sort_by(|a, b| b.score.cmp(&a.score));
    scored.truncate(6);
    scored
}
