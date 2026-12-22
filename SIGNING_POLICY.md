# Code Signing Policy — Ancalagon Overlay

Free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

## Project Purpose
**Ancalagon Overlay** (`https://github.com/solucionesos/ancalagonsc-overlay`) is an open-source, non-invasive Windows companion overlay built with Tauri v2 (Rust + React/TypeScript) for the Star Citizen community (**Ancalagon Oblivion Fleet**).

- **No DLL injection or memory reading:** Only reads Star Citizen's official local gRPC telemetry API (`127.0.0.1:2942`) and the local `Game.log` text file.
- **No external shell execution:** Uses native Win32/WinRT Rust APIs for process detection, autostart registry entry (opt-in only), and Windows OCR.
- **No ads, telemetry tracking, or monetization.**

## Team Roles
- **Authors / Maintainers:** Soluciones Open Source (`@solucionesos`)
- **Committers & Approvers:** Repository maintainers with write access to `solucionesos/ancalagonsc-overlay`.

## Build & Signing Process
1. All signed releases are built exclusively on GitHub-hosted runners (`windows-latest`) from tagged commits (`v*`) on the `main` branch via [`.github/workflows/release.yml`](.github/workflows/release.yml).
2. Unsigned Windows installers (`.exe` NSIS and `.msi`) are packaged as a GitHub Actions artifact and submitted to **SignPath** via `signpath/github-action-submit-signing-request@v1`.
3. Only the signed installers returned by SignPath are attached to the official GitHub Release.

## Privacy Policy
This program does not transfer any personal data to third-party analytics or ad networks. Optional connections to `https://sc.ancalagongames.com` are initiated solely for game catalog sync, crafting checklists, UEX trade quotes, and opt-in live squad status.
