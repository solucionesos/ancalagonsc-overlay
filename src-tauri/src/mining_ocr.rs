use serde::{Deserialize, Serialize};

#[cfg(target_os = "windows")]
use windows::Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap};
#[cfg(target_os = "windows")]
use windows::Media::Ocr::OcrEngine;
#[cfg(target_os = "windows")]
use windows::Security::Cryptography::CryptographicBuffer;
#[cfg(target_os = "windows")]
use windows::Win32::Foundation::HWND;
#[cfg(target_os = "windows")]
use windows::Win32::Graphics::Gdi::{
    BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC, GetDIBits,
    ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, SRCCOPY,
};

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

/// Captura una región rectangular de pantalla con Win32 GDI y ejecuta WinRT `Windows.Media.Ocr`
/// 100% en memoria en Rust (sin PowerShell, sin archivos temporales en disco).
#[cfg(target_os = "windows")]
pub fn capture_and_ocr_rs(roi: &RoiRect) -> Result<RsScanResult, String> {
    let x = roi.x.max(0);
    let y = roi.y.max(0);
    let w = roi.width.clamp(40, 1600);
    let h = roi.height.clamp(30, 1200);

    let bgra_pixels = capture_screen_bgra(x, y, w, h)?;

    let ibuf = CryptographicBuffer::CreateFromByteArray(&bgra_pixels)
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

    let raw_text = ocr_res
        .Text()
        .map(|hstr| hstr.to_string())
        .unwrap_or_default()
        .trim()
        .to_string();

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

#[cfg(target_os = "windows")]
fn capture_screen_bgra(x: i32, y: i32, w: i32, h: i32) -> Result<Vec<u8>, String> {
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
