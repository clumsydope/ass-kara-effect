# Porting Map: Web (`src/`) → Rust + GPUI (`export/src/`)

| Web Source | Rust / GPUI Target | Status | Notes |
| --- | --- | --- | --- |
| `src/index.css` | `export/src/theme.rs` | Ported | Exact Bauhaus color constants (`#F4F1EA`, `#E6E1D6`, `#141413`, `#1D4ED8`, `#D62828`, `#EAB308`). |
| `src/types/ass.ts` | `export/src/models/ass.rs` | Ported | Full `serde` structs and enums (`KaraokeMode`, `AssStyle`, `DialogueLine`, `ParticleConfig`, `AssProject`). |
| `src/data/presets.ts` | `export/src/models/ass.rs` | Ported | `AssStyle::default()`, `ParticleConfig::default()`, and `create_demo_project()`. |
| `src/lib/color.ts` | `export/src/core/color.rs` | Ported | Hex normalization and `#RRGGBB` ↔ `&HAABBGGRR` conversion. |
| `src/lib/ass.ts` | `export/src/core/ass_io.rs` | Ported | Time formatting/parsing, syllable distribution, ASS compiler, CSS formatter, and `.ass` parser. |
| `src/lib/particles.ts` | `export/src/core/particles.rs` | Ported | Deterministic `mulberry32` PRNG and `\p1` vector particle generator. |
| `src/lib/waveform.ts` | `export/src/core/waveform.rs` | Ready | Demo waveform + feature-gated `symphonia` decoder (`--features audio-decode`). |
| `src/App.tsx` | `export/src/ui/app.rs` | Scaffolded | Root GPUI layout, header Open/Export `.ass` native dialogs, 50vh-capped bottom panel, transport bar. |
| `src/components/TimelinePanel.tsx` | `export/src/ui/timeline.rs` | Scaffolded | `Dialog Lines` tab on left, focused prev/selected/next audio window, empty-area deselect, fixed `42px` Syllables lane, GPU `canvas()` waveform, layer arrows, style cycler, narrow `Dur` column. |
| `src/components/InspectorPanel.tsx` | `export/src/ui/inspector.rs` | Scaffolded | 6 tabs (`Fonts & Colors`, `Karaoke`, `Particles`, `Lua / KE4`, `ASS`, `CSS`), Style Manager trigger. |
| `src/components/StyleEditorModal.tsx` | `export/src/ui/style_modal.rs` | Scaffolded | Two-column overlay modal with right-column preview above Stroke, Shadow & Filter. |
| `src/components/PreviewStage.tsx` | `ui/app.rs::render_preview_stage` | Next step | Replace dark stage box with native `libass` + `mpv`/`ffmpeg` RGBA frame surface (`gpui::RenderImage`). |
| `src/lib/luaEngine.ts` | `--features lua-macros` | Next step | Wire `mlua` Lua 5.4 VM to load `public/kara_effector/*.lua` scripts. |
| `src/components/TestLibraryMenu.tsx` | `assets/kara_effector/` | Next step | Add GPUI popover menu reading bundled `.ass` test files copied by `-CopyAssets`. |

## Remaining Native Wiring Checklist

1. **Inline Text Input (`Dialog Lines`)**: Swap `editing_line_id` highlight in `ui/timeline.rs` with a GPUI text input entity (e.g., `gpui-component` input or Zed's `Editor` widget) bound to `build_syllables_from_text`.
2. **Pointer Drag State (`Audio & Timeline`)**: Connect `on_mouse_down` / `on_mouse_move` / `on_mouse_up` to `TimelineViewState::drag` (`Scrub`, `Move`, `ResizeLeft`, `ResizeRight`, `SylSplit`).
3. **Style Dropdown Menu**: Replace `cycle_line_style` on click with a GPUI anchored popover listing all `project.styles`.
4. **Native Playback Clock**: Drive `current_time` on a background frame ticker or audio thread (`cpal` / `rodio`) while `is_playing == true`.
5. **Native Video + ASS Rendering**: Decode video frames (`ffmpeg-next` or `libmpv`) and composite `libass` RGBA bitmaps directly onto the GPUI 16:9 stage.
6. **Application Icon**: Add `export/assets/koma.ico` and uncomment `res.set_icon("assets/koma.ico");` in `export/build.rs`.
