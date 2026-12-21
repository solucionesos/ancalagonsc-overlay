# ☩ Ancalagon Overlay (`ancalagon-overlay`) ☩

Overlay táctico no invasivo para **Star Citizen** (Windows x64) construido con **Tauri v2 (Rust + React/TypeScript)**, conectado directamente al catálogo de **`https://sc.ancalagongames.com`**, impulsado por la **Telemetría gRPC oficial de Star Citizen** y `Game.log`, y equipado con **voces de cabina en español (Masculina y Femenina)** generadas con **ElevenLabs** bajo el tono del *Codex Oblivionis*.

## Atajos de Teclado
- `Alt Izq + 1` — Abrir / Plegar el Dock del Concilio (Buscador Universal, Voces, Ajustes)
- `Alt Izq + 0` o `Esc` — Volver instantáneamente a **Modo Fantasma** (*click-through* total al juego)
- `Alt Izq + M` — Silenciar / Reactivar Voces de Cabina al vuelo

## Generar Packs de Voces con ElevenLabs
```powershell
$env:ELEVENLABS_API_KEY="tu_api_key"
npm run voices:catalog   # Lista voces en español disponibles en tu cuenta/biblioteca
npm run voices:generate  # Genera los packs masculina y femenina con caché SHA-256
```

## Desarrollo Local
```powershell
npm install
npm run dev        # Vista previa rápida de la UI en navegador (http://localhost:1420)
npm run tauri dev  # Ejecución completa con Rust + Telemetría gRPC (requiere Rust + VS C++ Build Tools + protoc)
```

> **Build automático en la nube:** Al subir un tag `v0.1.0` a GitHub (o ejecutar el workflow manualmente), `.github/workflows/release.yml` compila el instalador Windows (`.msi` / `.exe`) automáticamente en `windows-latest`.

*IN NOMINI OBLIVIONIS 🐉*
