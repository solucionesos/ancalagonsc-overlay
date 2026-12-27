use serde::{Deserialize, Serialize};

#[cfg(target_os = "windows")]
use windows::core::Interface;
#[cfg(target_os = "windows")]
use windows::Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap};
#[cfg(target_os = "windows")]
use windows::Media::Ocr::OcrEngine;
#[cfg(target_os = "windows")]
use windows::Security::Cryptography::CryptographicBuffer;
#[cfg(target_os = "windows")]
use windows::Win32::Foundation::{HMODULE, HWND};
#[cfg(target_os = "windows")]
use windows::Win32::Graphics::Direct3D::D3D_DRIVER_TYPE_HARDWARE;
#[cfg(target_os = "windows")]
use windows::Win32::Graphics::Direct3D11::{
    D3D11CreateDevice, ID3D11Device, ID3D11DeviceContext, ID3D11Texture2D, D3D11_BOX,
    D3D11_CPU_ACCESS_READ, D3D11_CREATE_DEVICE_BGRA_SUPPORT, D3D11_MAPPED_SUBRESOURCE,
    D3D11_MAP_READ, D3D11_SDK_VERSION, D3D11_TEXTURE2D_DESC, D3D11_USAGE_STAGING,
};
#[cfg(target_os = "windows")]
use windows::Win32::Graphics::Dxgi::Common::DXGI_SAMPLE_DESC;
#[cfg(target_os = "windows")]
use windows::Win32::Graphics::Dxgi::{
    IDXGIDevice, IDXGIOutput1, DXGI_OUTDUPL_FRAME_INFO,
};
#[cfg(target_os = "windows")]
use windows::Win32::Graphics::Gdi::{
    BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC, GetDIBits,
    ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, SRCCOPY,
};
#[cfg(target_os = "windows")]
use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_CXSCREEN, SM_CYSCREEN};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoiRect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

impl Default for RoiRect {
    fn default() -> Self {
        // Zona típica derecha del HUD de escáner en 1920x1080 (ajustable en UI)
        Self {
            x: 1120,
            y: 360,
            width: 340,
            height: 220,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct RsScanResult {
    pub raw_text: String,
    pub numbers: Vec<u32>,
    pub best_rs: Option<u32>,
}

/// Reduce a la mitad (2x2 box filter) un buffer BGRA si excede el límite de WinRT OcrEngine
/// (en monitores ultrawide 3440x1440 o 4K el ancho supera MaxImageDimension=2600px).
#[cfg(target_os = "windows")]
fn downscale_bgra_if_needed(pixels: Vec<u8>, w: i32, h: i32, max_dim: i32) -> (Vec<u8>, i32, i32) {
    if w <= max_dim && h <= max_dim {
        return (pixels, w, h);
    }
    let nw = (w / 2).max(1);
    let nh = (h / 2).max(1);
    let mut out = vec![0u8; (nw as usize) * (nh as usize) * 4];
    let stride = (w as usize) * 4;
    for ny in 0..(nh as usize) {
        let sy = ny * 2;
        for nx in 0..(nw as usize) {
            let sx = nx * 2;
            let i00 = sy * stride + sx * 4;
            let i10 = sy * stride + (sx + 1).min(w as usize - 1) * 4;
            let i01 = (sy + 1).min(h as usize - 1) * stride + sx * 4;
            let i11 = (sy + 1).min(h as usize - 1) * stride + (sx + 1).min(w as usize - 1) * 4;
            let dst = (ny * (nw as usize) + nx) * 4;
            for c in 0..3 {
                let sum = pixels[i00 + c] as u32
                    + pixels[i10 + c] as u32
                    + pixels[i01 + c] as u32
                    + pixels[i11 + c] as u32;
                out[dst + c] = (sum / 4) as u8;
            }
            out[dst + 3] = 255;
        }
    }
    (out, nw, nh)
}

/// Preprocesa el buffer BGRA para fuentes holográficas claras sobre fondo oscuro (HUD/Starmap SC):
/// prioriza luminancia cian/blanca, estira contraste e invierte a texto oscuro sobre fondo claro
/// (el formato óptimo para `Windows.Media.Ocr`).
#[cfg(target_os = "windows")]
fn preprocess_hud_bgra(pixels: &[u8]) -> Vec<u8> {
    let mut out = vec![255u8; pixels.len()];
    for (src, dst) in pixels.chunks_exact(4).zip(out.chunks_exact_mut(4)) {
        // BGRA: src[0]=B, src[1]=G, src[2]=R
        let b = src[0] as f32;
        let g = src[1] as f32;
        let r = src[2] as f32;
        // Ponderación optimizada para HUD cian/blanco/ámbar de Star Citizen
        let luma = (0.28 * r + 0.44 * g + 0.28 * b).max(b.max(g) * 0.85);
        // Estirar contraste: fondo oscuro (<72) -> blanco limpio, texto brillante (>145) -> negro nítido
        let norm = ((luma - 68.0) / 110.0).clamp(0.0, 1.0);
        let inv = ((1.0 - norm) * 255.0).round() as u8;
        dst[0] = inv;
        dst[1] = inv;
        dst[2] = inv;
        dst[3] = 255;
    }
    out
}

#[cfg(target_os = "windows")]
fn recognize_bgra_buffer(bgra_pixels: &[u8], w: i32, h: i32) -> Result<String, String> {
    let ibuf = CryptographicBuffer::CreateFromByteArray(bgra_pixels)
        .map_err(|e| format!("Error creando buffer OCR: {}", e))?;
    let sbmp = SoftwareBitmap::CreateCopyFromBuffer(&ibuf, BitmapPixelFormat::Bgra8, w, h)
        .map_err(|e| format!("Error creando SoftwareBitmap: {}", e))?;

    let engine = OcrEngine::TryCreateFromUserProfileLanguages()
        .map_err(|e| format!("OCR de Windows no disponible: {}", e))?;
    let ocr_res = engine
        .RecognizeAsync(&sbmp)
        .map_err(|e| format!("Error iniciando RecognizeAsync: {}", e))?
        .get()
        .map_err(|e| format!("Error ejecutando OCR: {}", e))?;

    Ok(ocr_res
        .Text()
        .map(|hstr| hstr.to_string())
        .unwrap_or_default()
        .trim()
        .to_string())
}

#[cfg(target_os = "windows")]
fn run_ocr_on_rect(x: i32, y: i32, w: i32, h: i32) -> Result<String, String> {
    let raw_pixels = capture_screen_bgra(x, y, w, h)?;
    let (bgra_pixels, ocr_w, ocr_h) = downscale_bgra_if_needed(raw_pixels, w, h, 2200);

    // 1. Intento principal con preprocesado invertido de alto contraste para HUD/Starmap
    let pre = preprocess_hud_bgra(&bgra_pixels);
    let pre_text = recognize_bgra_buffer(&pre, ocr_w, ocr_h).unwrap_or_default();

    // 2. Si el preprocesado leyó muy poco (ej. escena muy iluminada/diurna), combinar con imagen cruda
    if pre_text.len() >= 12 {
        Ok(pre_text)
    } else {
        let raw_text = recognize_bgra_buffer(&bgra_pixels, ocr_w, ocr_h)?;
        if pre_text.is_empty() {
            Ok(raw_text)
        } else if raw_text.is_empty() {
            Ok(pre_text)
        } else {
            Ok(format!("{} {}", pre_text, raw_text))
        }
    }
}

/// Captura una región rectangular de pantalla con Win32 GDI y ejecuta WinRT `Windows.Media.Ocr`
/// 100% en memoria en Rust (sin PowerShell, sin archivos temporales en disco).
#[cfg(target_os = "windows")]
pub fn capture_and_ocr_rs(roi: &RoiRect) -> Result<RsScanResult, String> {
    let x = roi.x.max(0);
    let y = roi.y.max(0);
    let w = roi.width.clamp(40, 1600);
    let h = roi.height.clamp(30, 1200);

    let raw_text = run_ocr_on_rect(x, y, w, h)?;

    let numbers = extract_rs_candidates(&raw_text);
    let best_rs = numbers
        .iter()
        .copied()
        .find(|&n| (3100..=65000).contains(&n));

    Ok(RsScanResult {
        raw_text,
        numbers,
        best_rs,
    })
}

/// Captura el área principal del juego (excluyendo el Dock lateral derecho de 460px)
/// y extrae el texto visible del Starmap o HUD mediante WinRT OCR.
/// Además realiza un recorte nativo 1:1 sobre la barra inferior izquierda de coordenadas del Starmap
/// (`SYSTEM > PLANET > LAT° LON° DIST`) para leer los grados sin pérdida por reescalado en ultrawide.
#[cfg(target_os = "windows")]
pub fn capture_game_viewport_ocr() -> Result<String, String> {
    let (screen_w, screen_h) = unsafe {
        (
            GetSystemMetrics(SM_CXSCREEN).max(800),
            GetSystemMetrics(SM_CYSCREEN).max(600),
        )
    };
    let capture_w = if screen_w > 960 {
        (screen_w - 460).clamp(400, 3840)
    } else {
        screen_w.clamp(400, 3840)
    };
    let capture_h = screen_h.clamp(300, 2160);
    let main_text = run_ocr_on_rect(0, 0, capture_w, capture_h)?;

    // Recorte 1:1 sin reescalado en la barra inferior izquierda del Starmap (coordenadas Lat/Lon)
    let bar_x = (screen_w as f32 * 0.10) as i32;
    let bar_y = (screen_h as f32 * 0.78) as i32;
    let bar_w = ((screen_w as f32 * 0.42) as i32).clamp(200, 2000);
    let bar_h = ((screen_h as f32 * 0.14) as i32).clamp(60, 400);
    let bar_text = run_ocr_on_rect(bar_x, bar_y, bar_w, bar_h).unwrap_or_default();

    if bar_text.is_empty() {
        Ok(main_text)
    } else {
        Ok(format!("{}\nSTARMAP_BAR: {}", main_text, bar_text))
    }
}

/// Captura acelerada por GPU mediante DXGI Desktop Duplication (`IDXGIOutputDuplication`),
/// copiando únicamente el rectángulo `(x, y, w, h)` desde VRAM a RAM (< 2 ms, ideal para DX12/Vulkan/HDR).
#[cfg(target_os = "windows")]
fn capture_screen_bgra_dxgi(x: i32, y: i32, w: i32, h: i32) -> Result<Vec<u8>, String> {
    unsafe {
        let mut device: Option<ID3D11Device> = None;
        let mut context: Option<ID3D11DeviceContext> = None;
        D3D11CreateDevice(
            None,
            D3D_DRIVER_TYPE_HARDWARE,
            HMODULE::default(),
            D3D11_CREATE_DEVICE_BGRA_SUPPORT,
            None,
            D3D11_SDK_VERSION,
            Some(&mut device),
            None,
            Some(&mut context),
        )
        .map_err(|e| format!("DXGI D3D11CreateDevice: {}", e))?;

        let device = device.ok_or_else(|| "Sin ID3D11Device".to_string())?;
        let context = context.ok_or_else(|| "Sin ID3D11DeviceContext".to_string())?;

        let dxgi_device: IDXGIDevice = device
            .cast()
            .map_err(|e| format!("Cast IDXGIDevice: {}", e))?;
        let adapter = dxgi_device
            .GetAdapter()
            .map_err(|e| format!("GetAdapter: {}", e))?;
        let output = adapter
            .EnumOutputs(0)
            .map_err(|e| format!("EnumOutputs(0): {}", e))?;
        let output1: IDXGIOutput1 = output
            .cast()
            .map_err(|e| format!("Cast IDXGIOutput1: {}", e))?;
        let dupl = output1
            .DuplicateOutput(&device)
            .map_err(|e| format!("DuplicateOutput: {}", e))?;

        let mut desktop_res = None;
        for _ in 0..2 {
            let mut frame_info = DXGI_OUTDUPL_FRAME_INFO::default();
            let mut res = None;
            if dupl.AcquireNextFrame(180, &mut frame_info, &mut res).is_ok() {
                if let Some(r) = res {
                    desktop_res = Some(r);
                    break;
                }
                let _ = dupl.ReleaseFrame();
            }
        }
        let desktop_res = desktop_res.ok_or_else(|| "DXGI AcquireNextFrame sin frame".to_string())?;

        let desktop_tex: ID3D11Texture2D = desktop_res
            .cast()
            .map_err(|e| format!("Cast ID3D11Texture2D: {}", e))?;
        let mut desc = D3D11_TEXTURE2D_DESC::default();
        desktop_tex.GetDesc(&mut desc);

        let left = (x.max(0) as u32).min(desc.Width.saturating_sub(1));
        let top = (y.max(0) as u32).min(desc.Height.saturating_sub(1));
        let copy_w = (w.max(1) as u32).min(desc.Width.saturating_sub(left)).max(1);
        let copy_h = (h.max(1) as u32).min(desc.Height.saturating_sub(top)).max(1);

        let staging_desc = D3D11_TEXTURE2D_DESC {
            Width: copy_w,
            Height: copy_h,
            MipLevels: 1,
            ArraySize: 1,
            Format: desc.Format,
            SampleDesc: DXGI_SAMPLE_DESC {
                Count: 1,
                Quality: 0,
            },
            Usage: D3D11_USAGE_STAGING,
            BindFlags: 0,
            CPUAccessFlags: D3D11_CPU_ACCESS_READ.0 as u32,
            MiscFlags: 0,
        };

        let mut staging_tex: Option<ID3D11Texture2D> = None;
        device
            .CreateTexture2D(&staging_desc, None, Some(&mut staging_tex))
            .map_err(|e| format!("CreateTexture2D staging: {}", e))?;
        let staging_tex = staging_tex.ok_or_else(|| "Sin staging_tex".to_string())?;

        let src_box = D3D11_BOX {
            left,
            top,
            front: 0,
            right: left + copy_w,
            bottom: top + copy_h,
            back: 1,
        };
        context.CopySubresourceRegion(&staging_tex, 0, 0, 0, 0, &desktop_tex, 0, Some(&src_box));

        let mut mapped = D3D11_MAPPED_SUBRESOURCE::default();
        context
            .Map(&staging_tex, 0, D3D11_MAP_READ, 0, Some(&mut mapped))
            .map_err(|e| format!("Map staging: {}", e))?;

        let dst_w = w.max(1) as usize;
        let dst_h = h.max(1) as usize;
        let mut pixels = vec![0u8; dst_w * dst_h * 4];
        let row_bytes = (copy_w as usize) * 4;
        let src_ptr = mapped.pData as *const u8;

        for row in 0..(copy_h as usize).min(dst_h) {
            let src_row = std::slice::from_raw_parts(
                src_ptr.add(row * (mapped.RowPitch as usize)),
                row_bytes,
            );
            let dst_off = row * dst_w * 4;
            pixels[dst_off..dst_off + row_bytes].copy_from_slice(src_row);
        }

        context.Unmap(&staging_tex, 0);
        let _ = dupl.ReleaseFrame();

        for px in pixels.chunks_exact_mut(4) {
            px[3] = 255;
        }
        Ok(pixels)
    }
}

#[cfg(target_os = "windows")]
fn capture_screen_bgra(x: i32, y: i32, w: i32, h: i32) -> Result<Vec<u8>, String> {
    if let Ok(dxgi_pixels) = capture_screen_bgra_dxgi(x, y, w, h) {
        return Ok(dxgi_pixels);
    }
    capture_screen_bgra_gdi(x, y, w, h)
}

#[cfg(target_os = "windows")]
fn capture_screen_bgra_gdi(x: i32, y: i32, w: i32, h: i32) -> Result<Vec<u8>, String> {
    unsafe {
        let hdc_screen = GetDC(HWND(std::ptr::null_mut()));
        if hdc_screen.is_invalid() {
            return Err("No se pudo obtener DC de pantalla".to_string());
        }

        let hdc_mem = CreateCompatibleDC(hdc_screen);
        if hdc_mem.is_invalid() {
            ReleaseDC(HWND(std::ptr::null_mut()), hdc_screen);
            return Err("No se pudo crear DC compatible".to_string());
        }

        let hbitmap = CreateCompatibleBitmap(hdc_screen, w, h);
        if hbitmap.is_invalid() {
            let _ = DeleteDC(hdc_mem);
            ReleaseDC(HWND(std::ptr::null_mut()), hdc_screen);
            return Err("No se pudo crear bitmap compatible".to_string());
        }

        let old_obj = SelectObject(hdc_mem, hbitmap);
        let blt_ok = BitBlt(hdc_mem, 0, 0, w, h, hdc_screen, x, y, SRCCOPY).is_ok();

        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                biHeight: -h, // top-down DIB para coincidir con Bgra8 de WinRT
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };

        let mut pixels = vec![0u8; (w as usize) * (h as usize) * 4];
        let lines = if blt_ok {
            GetDIBits(
                hdc_mem,
                hbitmap,
                0,
                h as u32,
                Some(pixels.as_mut_ptr() as *mut _),
                &mut bmi,
                DIB_RGB_COLORS,
            )
        } else {
            0
        };

        SelectObject(hdc_mem, old_obj);
        let _ = DeleteObject(hbitmap);
        let _ = DeleteDC(hdc_mem);
        ReleaseDC(HWND(std::ptr::null_mut()), hdc_screen);

        if !blt_ok || lines == 0 {
            return Err("Falló la captura de pantalla GDI".to_string());
        }

        // Asegurar canal alpha opaco (0xFF) para máxima precisión de Windows.Media.Ocr
        for px in pixels.chunks_exact_mut(4) {
            px[3] = 255;
        }

        Ok(pixels)
    }
}

#[cfg(not(target_os = "windows"))]
pub fn capture_and_ocr_rs(_roi: &RoiRect) -> Result<RsScanResult, String> {
    Err("OCR nativo solo disponible en Windows".to_string())
}

#[cfg(not(target_os = "windows"))]
pub fn capture_game_viewport_ocr() -> Result<String, String> {
    Err("OCR nativo solo disponible en Windows".to_string())
}

fn extract_rs_candidates(text: &str) -> Vec<u32> {
    let mut nums = Vec::new();
    let mut current = String::new();
    for ch in text.chars() {
        if ch.is_ascii_digit() {
            current.push(ch);
        } else if ch == ',' || ch == '.' {
            continue;
        } else if !current.is_empty() {
            if let Ok(v) = current.parse::<u32>() {
                if v >= 1000 && !nums.contains(&v) {
                    nums.push(v);
                }
            }
            current.clear();
        }
    }
    if !current.is_empty() {
        if let Ok(v) = current.parse::<u32>() {
            if v >= 1000 && !nums.contains(&v) {
                nums.push(v);
            }
        }
    }
    nums
}
