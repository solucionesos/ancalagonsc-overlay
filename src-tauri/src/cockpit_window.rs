use crate::config::OverlayConfig;
use serde::Serialize;
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};

#[derive(Debug, Clone, Serialize)]
pub struct MonitorInfo {
    pub id: String,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub x: i32,
    pub y: i32,
    pub scale_factor: f64,
    pub is_primary: bool,
    pub is_bar_display: bool,
}

/// Lista todos los monitores conectados e identifica automáticamente pantallas barra
/// como la LESOWN 8.8" (1920x480, relación >= 3.0).
pub fn list_monitors(app: &AppHandle) -> Vec<MonitorInfo> {
    let primary_pos = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| (m.position().x, m.position().y));

    let Ok(monitors) = app.available_monitors() else {
        return Vec::new();
    };

    monitors
        .into_iter()
        .enumerate()
        .map(|(idx, m)| {
            let pos = m.position();
            let size = m.size();
            let raw_name = m
                .name()
                .cloned()
                .unwrap_or_else(|| format!("Monitor {}", idx + 1));
            let is_primary = primary_pos
                .map(|(px, py)| px == pos.x && py == pos.y)
                .unwrap_or(idx == 0);
            let aspect = if size.height > 0 {
                (size.width as f64) / (size.height as f64)
            } else {
                1.0
            };
            let is_bar_display = aspect >= 3.0 && size.height <= 720;
            let id = format!("{}@{}x{}+{}+{}", raw_name, size.width, size.height, pos.x, pos.y);
            MonitorInfo {
                id,
                name: raw_name,
                width: size.width,
                height: size.height,
                x: pos.x,
                y: pos.y,
                scale_factor: m.scale_factor(),
                is_primary,
                is_bar_display,
            }
        })
        .collect()
}

/// Sincroniza la ventana `cockpit` (3ª ventana nativa de Ancalagon Overlay):
/// - Si `cockpit_preview_mode` está activo: la abre en modo Vista Previa 4:1 (`1152x288`) en el monitor principal.
/// - Si `cockpit_enabled` está activo: detecta el monitor elegido o el primer monitor barra (`1920x480` LESOWN)
///   y lo despliega en borderless fullscreen con `WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW`.
/// - Si ambos están desactivados: oculta la ventana `cockpit`.
pub fn sync_cockpit_window(app: &AppHandle, cfg: &OverlayConfig) -> Result<bool, String> {
    let should_show = cfg.cockpit_enabled || cfg.cockpit_preview_mode;

    if !should_show {
        if let Some(win) = app.get_webview_window("cockpit") {
            let _ = win.hide();
        }
        return Ok(false);
    }

    let win = if let Some(existing) = app.get_webview_window("cockpit") {
        existing
    } else {
        WebviewWindowBuilder::new(
            app,
            "cockpit",
            WebviewUrl::App("index.html?view=cockpit".into()),
        )
        .title("Ancalagon Cockpit MFD")
        .inner_size(1152.0, 288.0)
        .decorations(false)
        .transparent(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .focused(false)
        .build()
        .map_err(|e| format!("Error creando ventana Cockpit MFD: {}", e))?
    };

    let monitors = list_monitors(app);

    if cfg.cockpit_preview_mode {
        // Modo Vista Previa 4:1 en el borde inferior del monitor principal (para probar sin LESOWN conectada)
        let primary = monitors
            .iter()
            .find(|m| m.is_primary)
            .or_else(|| monitors.first());
        if let Some(pm) = primary {
            let w = 1152u32.min(pm.width.saturating_sub(60));
            let h = ((w as f32) / 4.0).round() as u32;
            let x = pm.x + ((pm.width as i32 - w as i32) / 2);
            let y = pm.y + (pm.height as i32 - h as i32 - 58);
            let _ = win.set_size(PhysicalSize::new(w, h));
            let _ = win.set_position(PhysicalPosition::new(x, y));
        }
        crate::show_window_no_activate(&win, false);
        return Ok(true);
    }

    // Modo pantalla física LESOWN: buscar monitor seleccionado, o auto-detectar barra 4:1 (1920x480), o secundario
    let target = monitors
        .iter()
        .find(|m| !cfg.cockpit_monitor_name.is_empty() && m.id == cfg.cockpit_monitor_name)
        .or_else(|| monitors.iter().find(|m| m.is_bar_display))
        .or_else(|| monitors.iter().find(|m| !m.is_primary))
        .or_else(|| monitors.first());

    if let Some(m) = target {
        let _ = win.set_position(PhysicalPosition::new(m.x, m.y));
        let _ = win.set_size(PhysicalSize::new(m.width, m.height));
        crate::show_window_no_activate(&win, false);
        Ok(true)
    } else {
        Err("No se detectó ningún monitor disponible para Ancalagon Cockpit.".to_string())
    }
}
