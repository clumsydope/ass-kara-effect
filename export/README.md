# Koma ASS Studio — Windows Desktop Port (Rust + GPUI)

This folder (`export/`) contains the starter Rust + GPUI workspace to port **Koma ASS Studio** into a native Windows 10/11 desktop application with a GPU-accelerated timeline.

> The web application in the project root (`src/`, `package.json`, `vite.config.ts`) is untouched and continues to run normally.

## What Is Included

- `Cargo.toml` — Windows MSVC package manifest with `gpui`, `serde`, `serde_json`, `uuid`, `rfd`, optional `symphonia` (`audio-decode`), optional `mlua` (`lua-macros`), and `winres` metadata.
- `.cargo/config.toml` — Defaults builds to `x86_64-pc-windows-msvc`.
- `rust-toolchain.toml` — Pinned stable toolchain with Windows target.
- `koma-desktop.manifest` — Windows Common Controls v6 + Per-Monitor DPI Awareness v2 manifest.
- `build.rs` — Embeds the manifest (and optional `assets/koma.ico`) on Windows.
- `scripts/build-windows.ps1` — PowerShell build script supporting `-Release`, `-WithAudio`, `-WithLua`, and `-CopyAssets`.
- `PORTING_MAP.md` — Module-by-module mapping from the React/Vite app to Rust/GPUI.
- `src/` — Compilable architecture & ported core logic:
  - `theme.rs` — Exact Bauhaus palette tokens (`#F4F1EA`, `#E6E1D6`, `#141413`, `#1D4ED8`, `#D62828`, `#EAB308`).
  - `models/ass.rs` — Serde models mirroring `src/types/ass.ts` and `create_demo_project()`.
  - `core/color.rs` — `#RRGGBB` ↔ `&HAABBGGRR` color conversion.
  - `core/ass_io.rs` — ASS v4+ compiler, CSS equivalent formatter, and script parser.
  - `core/particles.rs` — Deterministic `\p1` vector particle generator (`mulberry32`).
  - `core/waveform.rs` — Peak model + feature-gated `symphonia` decoder.
  - `ui/app.rs` — Root `KomaApp` window with header toolbar, 16:9 stage + inspector, and 50vh-capped bottom panel.
  - `ui/timeline.rs` — GPUI timeline preserving all current behaviors:
    - `Dialog Lines` tab on the left of `Audio & Timeline`
    - Focused audio window showing only previous, selected, and next line duration (full timeline when deselected)
    - Empty-area click deselects any active line
    - Fixed `42px` `Syllables` row
    - No FX column
    - GPU `canvas()` waveform renderer (Bauhaus Cobalt)
    - Layer up/down buttons, style dropdown/cycler, narrow `Dur` column, single-click inline edit hook
  - `ui/inspector.rs` — Six-tab inspector (`Fonts & Colors`, `Karaoke`, `Particles`, `Lua / KE4`, `ASS`, `CSS`) with Style Manager modal trigger.
  - `ui/style_modal.rs` — Two-column style editor modal with preview box in the right column above Stroke, Shadow & Filter.

## Windows Prerequisites

1. **Visual Studio Build Tools 2022** with the **Desktop development with C++** workload and Windows 11 SDK.
2. **Rust toolchain** via [rustup.rs](https://rustup.rs) (`x86_64-pc-windows-msvc`).
3. **Optional native media/runtime dependencies**:
   - `LLVM` (for `libclang` if you add `libass` bindings or `lld-link.exe`).
   - `libass` + `mpv` or `ffmpeg` (for native video frame + real-time ASS rendering inside the 16:9 preview stage).
   - `cpal` or `rodio` (for real-time audio playback synced to the playhead).

## Build on Windows

From inside `export/`:

```powershell
# Fast debug build
.\scripts\build-windows.ps1

# Optimized release build with native audio waveform decoding & Kara Effector assets copied
.\scripts\build-windows.ps1 -Release -WithAudio -CopyAssets

# Full features (audio waveform decoding + Lua 5.4 / KE4 macros)
.\scripts\build-windows.ps1 -Release -WithAudio -WithLua -CopyAssets
```

Output executable:

```text
export/target/x86_64-pc-windows-msvc/release/koma-ass-studio.exe
```

## Notes on Pinning GPUI

`Cargo.toml` currently points `gpui` at `https://github.com/zed-industries/zed`. Before shipping, pin a specific `rev = "..."` in `Cargo.toml` (and commit `Cargo.lock`) to lock down the exact GPUI API snapshot your Windows build uses.
