use serde::{Deserialize, Serialize};
use std::os::windows::process::CommandExt;
use std::process::Command;

const CREATE_NO_WINDOW: u32 = 0x08000000;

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

/// Captura una región rectangular de la pantalla y ejecuta Windows.Media.Ocr
/// de forma nativa sin dependencias externas ni ventanas visibles.
pub fn capture_and_ocr_rs(roi: &RoiRect) -> Result<RsScanResult, String> {
    let x = roi.x.max(0);
    let y = roi.y.max(0);
    let w = roi.width.clamp(40, 1600);
    let h = roi.height.clamp(30, 1200);

    let ps_script = format!(
        r#"
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Runtime.WindowsRuntime

$bmp = New-Object System.Drawing.Bitmap({w}, {h})
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen({x}, {y}, 0, 0, $bmp.Size)
$g.Dispose()

$tmp = Join-Path $env:TEMP ('ancalagon_rs_' + [guid]::NewGuid().ToString('N') + '.png')
$bmp.Save($tmp, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()

try {{
  $null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime]
  $null = [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]
  $null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType=WindowsRuntime]
  $null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Foundation, ContentType=WindowsRuntime]
  $null = [Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime]

  $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {{
    $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  }} | Select-Object -First 1

  function AwaitWinRT($op, $type) {{
    $asTask.MakeGenericMethod($type).Invoke($null, @($op)).GetAwaiter().GetResult()
  }}

  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
  if ($null -eq $engine) {{ throw 'OCR de Windows no disponible.' }}

  $file = AwaitWinRT ([Windows.Storage.StorageFile]::GetFileFromPathAsync($tmp)) ([Windows.Storage.StorageFile])
  $stream = AwaitWinRT ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  $decoder = AwaitWinRT ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $sbmp = AwaitWinRT ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $res = AwaitWinRT ($engine.RecognizeAsync($sbmp)) ([Windows.Media.Ocr.OcrResult])
  Write-Output $res.Text
}} finally {{
  if (Test-Path $tmp) {{ Remove-Item -Force $tmp -ErrorAction SilentlyContinue }}
}}
"#,
        x = x,
        y = y,
        w = w,
        h = h
    );

    let out = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", &ps_script])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("No se pudo iniciar OCR de Windows: {}", e))?;

    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!("Error OCR: {}", err.trim()));
    }

    let raw_text = String::from_utf8_lossy(&out.stdout).trim().to_string();
    let numbers = extract_rs_candidates(&raw_text);
    // Las firmas mineras válidas de naves en SC están en [3100..65000] (múltiplos de 3170..4300)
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

fn extract_rs_candidates(text: &str) -> Vec<u32> {
    let mut nums = Vec::new();
    let mut current = String::new();
    for ch in text.chars() {
        if ch.is_ascii_digit() {
            current.push(ch);
        } else if ch == ',' || ch == '.' {
            // Ignora separadores de miles como "6,340"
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
