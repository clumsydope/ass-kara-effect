//! Rust-GPUI Timeline & Dialog Lines panel mirrored from `src/components/TimelinePanel.tsx`.
//!
//! Preserves all refined behaviors:
//! - `Dialog Lines` tab positioned to the LEFT of `Audio & Timeline` tab
//! - Audio timeline focuses ONLY on previous, selected, and next line duration when a line is selected
//! - Full timeline shown when no line is selected
//! - Clicking empty area deselects any active dialog line
//! - Fixed `42px` height for the `Syllables` lane
//! - No FX column
//! - `Dialog Lines` table with single-click inline edit flag, style selector, layer arrows, narrow `Dur` column

use gpui::{
    canvas, div, fill, point, prelude::*, px, size, Bounds, Context, Pixels, SharedString,
};

use crate::core::ass_io::{format_ass_time, get_plain_text};
use crate::models::{BottomTab, DialogueLine};
use crate::theme;
use crate::ui::app::KomaApp;

#[derive(Debug, Clone)]
pub enum TimelineDrag {
    Scrub,
    Move {
        line_id: String,
        origin_x: f32,
        orig_start: f64,
        orig_end: f64,
    },
    ResizeLeft {
        line_id: String,
        origin_x: f32,
        orig_start: f64,
        orig_end: f64,
    },
    ResizeRight {
        line_id: String,
        origin_x: f32,
        orig_start: f64,
        orig_end: f64,
    },
    SylSplit {
        line_id: String,
        left_index: usize,
        origin_x: f32,
        accum_delta_cs: i32,
    },
}

pub struct TimelineViewState {
    pub snap_enabled: bool,
    pub zoom_px_per_sec: f32,
    pub drag: Option<TimelineDrag>,
    pub editing_line_id: Option<String>,
}

impl Default for TimelineViewState {
    fn default() -> Self {
        Self {
            snap_enabled: true,
            zoom_px_per_sec: 120.0,
            drag: None,
            editing_line_id: None,
        }
    }
}

struct FocusedWindow<'a> {
    window_start: f64,
    window_end: f64,
    visible_lines: Vec<&'a DialogueLine>,
    selected_line: Option<&'a DialogueLine>,
}

fn compute_focused_window<'a>(
    lines: &'a [DialogueLine],
    selected_line_id: Option<&str>,
    safe_duration: f64,
) -> FocusedWindow<'a> {
    let selected_idx = selected_line_id.and_then(|id| lines.iter().position(|l| l.id == id));
    let Some(idx) = selected_idx else {
        return FocusedWindow {
            window_start: 0.0,
            window_end: safe_duration,
            visible_lines: lines.iter().collect(),
            selected_line: None,
        };
    };

    let selected = &lines[idx];
    let mut subset: Vec<&DialogueLine> = Vec::with_capacity(3);
    if idx > 0 {
        subset.push(&lines[idx - 1]);
    }
    subset.push(selected);
    if idx + 1 < lines.len() {
        subset.push(&lines[idx + 1]);
    }

    let min_s = subset.iter().fold(f64::INFINITY, |m, l| m.min(l.start));
    let max_e = subset.iter().fold(0.0_f64, |m, l| m.max(l.end));
    let pad = 0.25;
    let ws = (min_s - pad).max(0.0);
    let we = (max_e + pad).max(ws + 1.0).min(safe_duration);

    FocusedWindow {
        window_start: ws,
        window_end: we,
        visible_lines: subset,
        selected_line: Some(selected),
    }
}

pub fn render_timeline_panel(app: &KomaApp, cx: &mut Context<KomaApp>) -> impl IntoElement {
    let safe_duration = app.project.duration.max(10.0);
    let focused = compute_focused_window(
        &app.project.lines,
        app.selected_line_id.as_deref(),
        safe_duration,
    );
    let window_dur = (focused.window_end - focused.window_start).max(1.0);
    let zoom = app.timeline_state.zoom_px_per_sec;
    let has_selection = focused.selected_line.is_some();
    let can_delete = has_selection && app.project.lines.len() > 1;

    div()
        .size_full()
        .flex()
        .flex_col()
        .bg(theme::surface())
        // Bottom Panel Tab Bar & Controls
        .child(
            div()
                .h(px(38.0))
                .w_full()
                .shrink_0()
                .flex()
                .items_center()
                .justify_between()
                .px_2p5()
                .bg(theme::surface_muted())
                .border_b_2()
                .border_color(theme::ink())
                .child(
                    div()
                        .flex()
                        .items_center()
                        .gap_1p5()
                        // Tabs: Dialog Lines on the LEFT, Audio & Timeline on the RIGHT
                        .child(
                            div()
                                .flex()
                                .border_2()
                                .border_color(theme::ink())
                                .bg(theme::surface())
                                .mr_1()
                                .child(
                                    div()
                                        .id("tab-dialogs")
                                        .flex()
                                        .items_center()
                                        .gap_1p5()
                                        .px_2p5()
                                        .py_1()
                                        .text_xs()
                                        .font_bold()
                                        .border_r_2()
                                        .border_color(theme::ink())
                                        .cursor_pointer()
                                        .bg(if app.bottom_tab == BottomTab::Dialogs {
                                            theme::cobalt()
                                        } else {
                                            theme::surface()
                                        })
                                        .text_color(if app.bottom_tab == BottomTab::Dialogs {
                                            theme::surface()
                                        } else {
                                            theme::ink()
                                        })
                                        .on_click(cx.listener(|this, _, _, cx| {
                                            this.bottom_tab = BottomTab::Dialogs;
                                            cx.notify();
                                        }))
                                        .child(SharedString::from(format!(
                                            "Dialog Lines ({})",
                                            app.project.lines.len()
                                        ))),
                                )
                                .child(
                                    div()
                                        .id("tab-audio")
                                        .flex()
                                        .items_center()
                                        .gap_1p5()
                                        .px_2p5()
                                        .py_1()
                                        .text_xs()
                                        .font_bold()
                                        .cursor_pointer()
                                        .bg(if app.bottom_tab == BottomTab::Audio {
                                            theme::cobalt()
                                        } else {
                                            theme::surface()
                                        })
                                        .text_color(if app.bottom_tab == BottomTab::Audio {
                                            theme::surface()
                                        } else {
                                            theme::ink()
                                        })
                                        .on_click(cx.listener(|this, _, _, cx| {
                                            this.bottom_tab = BottomTab::Audio;
                                            cx.notify();
                                        }))
                                        .child("Audio & Timeline"),
                                ),
                        )
                        // Cue CRUD Buttons
                        .child(
                            div()
                                .id("tl-add-cue")
                                .px_2p5()
                                .py_1()
                                .bg(theme::cobalt())
                                .hover(|s| s.bg(theme::cobalt_hover()))
                                .border_2()
                                .border_color(theme::ink())
                                .text_xs()
                                .font_bold()
                                .text_color(theme::surface())
                                .cursor_pointer()
                                .on_click(cx.listener(|this, _, _, cx| {
                                    this.add_line(this.current_time, cx);
                                }))
                                .child("+ Add Cue"),
                        )
                        .child(
                            div()
                                .id("tl-split")
                                .px_2()
                                .py_1()
                                .bg(theme::surface())
                                .hover(|s| s.bg(theme::bauhaus_yellow()))
                                .border_2()
                                .border_color(theme::ink())
                                .text_xs()
                                .font_bold()
                                .text_color(theme::ink())
                                .opacity(if has_selection { 1.0 } else { 0.4 })
                                .cursor_pointer()
                                .on_click(cx.listener(|this, _, _, cx| {
                                    this.split_selected_line_at_playhead(cx);
                                }))
                                .child("Split"),
                        )
                        .child(
                            div()
                                .id("tl-dup")
                                .px_2()
                                .py_1()
                                .bg(theme::surface())
                                .hover(|s| s.bg(theme::bauhaus_yellow()))
                                .border_2()
                                .border_color(theme::ink())
                                .text_xs()
                                .font_bold()
                                .text_color(theme::ink())
                                .opacity(if has_selection { 1.0 } else { 0.4 })
                                .cursor_pointer()
                                .on_click(cx.listener(|this, _, _, cx| {
                                    this.duplicate_selected_line(cx);
                                }))
                                .child("Dup"),
                        )
                        .child(
                            div()
                                .id("tl-del")
                                .px_2()
                                .py_1()
                                .bg(theme::surface())
                                .hover(|s| s.bg(theme::bauhaus_red()))
                                .border_2()
                                .border_color(theme::ink())
                                .text_xs()
                                .font_bold()
                                .text_color(theme::bauhaus_red())
                                .opacity(if can_delete { 1.0 } else { 0.4 })
                                .cursor_pointer()
                                .on_click(cx.listener(|this, _, _, cx| {
                                    this.delete_selected_line(cx);
                                }))
                                .child("Del"),
                        ),
                )
                .child(
                    div()
                        .flex()
                        .items_center()
                        .gap_2()
                        .when(app.bottom_tab == BottomTab::Audio, |el| {
                            el.child(
                                div()
                                    .id("tl-snap")
                                    .px_2()
                                    .py_1()
                                    .border_2()
                                    .border_color(theme::ink())
                                    .text_xs()
                                    .font_bold()
                                    .cursor_pointer()
                                    .bg(if app.timeline_state.snap_enabled {
                                        theme::bauhaus_yellow()
                                    } else {
                                        theme::surface()
                                    })
                                    .text_color(theme::ink())
                                    .on_click(cx.listener(|this, _, _, cx| {
                                        this.timeline_state.snap_enabled =
                                            !this.timeline_state.snap_enabled;
                                        cx.notify();
                                    }))
                                    .child("Snap"),
                            )
                            .child(
                                div()
                                    .id("tl-zoom-out")
                                    .px_1p5()
                                    .py_0p5()
                                    .border_1()
                                    .border_color(theme::ink())
                                    .bg(theme::surface())
                                    .text_xs()
                                    .font_bold()
                                    .cursor_pointer()
                                    .on_click(cx.listener(|this, _, _, cx| {
                                        this.timeline_state.zoom_px_per_sec =
                                            (this.timeline_state.zoom_px_per_sec - 25.0).max(40.0);
                                        cx.notify();
                                    }))
                                    .child("-"),
                            )
                            .child(
                                div()
                                    .text_xs()
                                    .font_bold()
                                    .text_color(theme::ink())
                                    .child(SharedString::from(format!("{}px/s", zoom as i32))),
                            )
                            .child(
                                div()
                                    .id("tl-zoom-in")
                                    .px_1p5()
                                    .py_0p5()
                                    .border_1()
                                    .border_color(theme::ink())
                                    .bg(theme::surface())
                                    .text_xs()
                                    .font_bold()
                                    .cursor_pointer()
                                    .on_click(cx.listener(|this, _, _, cx| {
                                        this.timeline_state.zoom_px_per_sec =
                                            (this.timeline_state.zoom_px_per_sec + 25.0).min(320.0);
                                        cx.notify();
                                    }))
                                    .child("+"),
                            )
                        })
                        .when(app.bottom_tab == BottomTab::Dialogs, |el| {
                            el.child(
                                div()
                                    .text_xs()
                                    .text_color(theme::ink_muted())
                                    .child("Click dialog text to edit"),
                            )
                        }),
                ),
        )
        // Active Tab Body
        .child(match app.bottom_tab {
            BottomTab::Audio => render_audio_timeline_lanes(app, &focused, window_dur, zoom, cx)
                .into_any_element(),
            BottomTab::Dialogs => render_dialog_lines_table(app, cx).into_any_element(),
        })
}

fn render_audio_timeline_lanes(
    app: &KomaApp,
    focused: &FocusedWindow<'_>,
    window_dur: f64,
    zoom: f32,
    cx: &mut Context<KomaApp>,
) -> impl IntoElement {
    let peaks = app.waveform.peaks.clone();
    let wave_dur = app.waveform.duration.max(0.001);
    let win_start = focused.window_start;
    let win_end = focused.window_end;
    let track_w = (window_dur as f32 * zoom).max(320.0);
    let playhead_frac = ((app.current_time - win_start) / window_dur) as f32;

    div()
        .flex_1()
        .min_h_0()
        .w_full()
        .flex()
        .overflow_hidden()
        // Fixed Left Lane Headers (no FX row)
        .child(
            div()
                .w(px(74.0))
                .shrink_0()
                .flex()
                .flex_col()
                .bg(theme::surface_muted())
                .border_r_2()
                .border_color(theme::ink())
                .text_xs()
                .font_bold()
                .text_color(theme::ink())
                .child(lane_label("Time", 24.0))
                .child(lane_label("Audio", 46.0))
                .child(lane_label("Cues", 42.0))
                .child(lane_label("Syllables", 42.0)),
        )
        // Scrollable Multi-Lane Track Area (clicking empty space deselects line)
        .child(
            div()
                .id("tl-empty-deselect")
                .flex_1()
                .min_w_0()
                .h_full()
                .bg(theme::background())
                .relative()
                .overflow_hidden()
                .on_click(cx.listener(|this, _, _, cx| {
                    this.select_line(None, cx);
                }))
                .child(
                    div()
                        .w(px(track_w))
                        .h_full()
                        .flex()
                        .flex_col()
                        .relative()
                        // Lane 1: Time Ruler
                        .child(
                            div()
                                .h(px(24.0))
                                .w_full()
                                .shrink_0()
                                .bg(theme::surface())
                                .border_b_1()
                                .border_color(theme::hairline())
                                .flex()
                                .items_center()
                                .px_2()
                                .text_xs()
                                .text_color(theme::ink_muted())
                                .child(SharedString::from(format!(
                                    "{} — {}",
                                    format_ass_time(win_start),
                                    format_ass_time(win_end)
                                ))),
                        )
                        // Lane 2: GPU-accelerated Waveform Canvas (Bauhaus Cobalt)
                        .child(
                            div()
                                .h(px(46.0))
                                .w_full()
                                .shrink_0()
                                .border_b_1()
                                .border_color(theme::hairline())
                                .child(
                                    canvas(
                                        move |bounds: Bounds<Pixels>, _, _| bounds,
                                        move |bounds, _, window, _| {
                                            let w: f32 = bounds.size.width.into();
                                            let h: f32 = bounds.size.height.into();
                                            let mid_y = bounds.origin.y + px(h * 0.5);

                                            // Baseline
                                            window.paint_quad(fill(
                                                Bounds::new(
                                                    point(bounds.origin.x, mid_y),
                                                    size(px(w), px(1.0)),
                                                ),
                                                theme::hairline(),
                                            ));

                                            let step = 3.0_f32;
                                            let mut x = 0.0_f32;
                                            while x < w {
                                                let t = win_start + (x / zoom) as f64;
                                                if t > wave_dur {
                                                    break;
                                                }
                                                let idx = ((t / wave_dur) * peaks.len() as f64)
                                                    .floor()
                                                    .clamp(0.0, (peaks.len().saturating_sub(1)) as f64)
                                                    as usize;
                                                let amp = peaks.get(idx).copied().unwrap_or(0.0);
                                                let bar_h = (amp * (h - 6.0)).max(2.0);
                                                window.paint_quad(fill(
                                                    Bounds::new(
                                                        point(
                                                            bounds.origin.x + px(x),
                                                            mid_y - px(bar_h * 0.5),
                                                        ),
                                                        size(px(1.8), px(bar_h)),
                                                    ),
                                                    theme::waveform_bar(),
                                                ));
                                                x += step;
                                            }
                                        },
                                    )
                                    .size_full(),
                                ),
                        )
                        // Lane 3: Dialogue Cue Blocks (prev, selected, next)
                        .child(
                            div()
                                .h(px(42.0))
                                .w_full()
                                .shrink_0()
                                .relative()
                                .bg(theme::surface())
                                .border_b_1()
                                .border_color(theme::hairline())
                                .children(focused.visible_lines.iter().map(|line| {
                                    let left = ((line.start - win_start) as f32 * zoom).max(0.0);
                                    let width = (((line.end - line.start) as f32) * zoom).max(20.0);
                                    let is_selected = app.selected_line_id.as_deref()
                                        == Some(line.id.as_str());
                                    let plain = get_plain_text(line);
                                    let line_id = line.id.clone();

                                    div()
                                        .id(SharedString::from(format!("cue-{}", line.id)))
                                        .absolute()
                                        .left(px(left))
                                        .top(px(4.0))
                                        .bottom(px(4.0))
                                        .w(px(width))
                                        .px_2()
                                        .flex()
                                        .items_center()
                                        .overflow_hidden()
                                        .border_2()
                                        .border_color(theme::ink())
                                        .cursor_pointer()
                                        .bg(if is_selected {
                                            theme::cobalt()
                                        } else {
                                            theme::surface()
                                        })
                                        .text_color(if is_selected {
                                            theme::surface()
                                        } else {
                                            theme::ink()
                                        })
                                        .text_xs()
                                        .font_bold()
                                        .on_click(cx.listener(move |this, _, _, cx| {
                                            cx.stop_propagation();
                                            this.select_line(Some(line_id.clone()), cx);
                                        }))
                                        .child(SharedString::from(plain))
                                })),
                        )
                        // Lane 4: Fixed-height Syllables Lane (42px)
                        .child(
                            div()
                                .h(px(42.0))
                                .w_full()
                                .shrink_0()
                                .relative()
                                .bg(theme::lane_syllables_bg())
                                .border_b_1()
                                .border_color(theme::hairline())
                                .flex()
                                .items_center()
                                .when_none(&focused.selected_line, |el| {
                                    el.px_3().text_xs().text_color(theme::ink_muted()).child(
                                        "Select a cue to sculpt syllable boundaries",
                                    )
                                })
                                .when_some(focused.selected_line, |el, sel| {
                                    let mut cursor = sel.start;
                                    el.children(sel.syllables.iter().map(|syl| {
                                        let dur = (syl.duration_cs as f64 / 100.0).max(0.01);
                                        let left = ((cursor - win_start) as f32 * zoom).max(0.0);
                                        let width = ((dur as f32) * zoom).max(10.0);
                                        let is_singing = app.current_time >= cursor
                                            && app.current_time < cursor + dur;
                                        let is_sung = app.current_time >= cursor + dur;
                                        let seek_t = cursor;
                                        cursor += dur;

                                        div()
                                            .id(SharedString::from(format!("syl-{}", syl.id)))
                                            .absolute()
                                            .left(px(left))
                                            .top(px(4.0))
                                            .bottom(px(4.0))
                                            .w(px(width))
                                            .px_1()
                                            .flex()
                                            .items_center()
                                            .justify_between()
                                            .overflow_hidden()
                                            .border_1()
                                            .border_color(theme::ink())
                                            .cursor_pointer()
                                            .text_xs()
                                            .bg(if is_singing {
                                                theme::bauhaus_yellow()
                                            } else if is_sung {
                                                theme::cobalt_tint()
                                            } else {
                                                theme::surface()
                                            })
                                            .text_color(theme::ink())
                                            .on_click(cx.listener(move |this, _, _, cx| {
                                                cx.stop_propagation();
                                                this.seek(seek_t, cx);
                                            }))
                                            .child(SharedString::from(
                                                syl.text.trim().to_string(),
                                            ))
                                    }))
                                }),
                        )
                        // Playhead Marker
                        .when(
                            playhead_frac >= -0.01 && playhead_frac <= 1.01,
                            |el| {
                                el.child(
                                    div()
                                        .absolute()
                                        .top(px(0.0))
                                        .bottom(px(0.0))
                                        .left(px((playhead_frac * track_w).max(0.0)))
                                        .w(px(2.0))
                                        .bg(theme::bauhaus_red()),
                                )
                            },
                        ),
                ),
        )
}

fn lane_label(text: &'static str, height_px: f32) -> impl IntoElement {
    div()
        .h(px(height_px))
        .w_full()
        .shrink_0()
        .flex()
        .items_center()
        .px_2()
        .border_b_1()
        .border_color(theme::hairline())
        .child(text)
}

fn render_dialog_lines_table(app: &KomaApp, cx: &mut Context<KomaApp>) -> impl IntoElement {
    div()
        .id("dialogs-empty-deselect")
        .flex_1()
        .min_h_0()
        .w_full()
        .flex()
        .flex_col()
        .overflow_hidden()
        .bg(theme::surface())
        .on_click(cx.listener(|this, _, _, cx| {
            this.select_line(None, cx);
        }))
        // Sticky Table Header
        .child(
            div()
                .w_full()
                .shrink_0()
                .flex()
                .items_center()
                .bg(theme::surface_muted())
                .border_b_2()
                .border_color(theme::ink())
                .text_xs()
                .font_bold()
                .text_color(theme::ink())
                .child(cell(40.0, "#"))
                .child(cell(64.0, "Layer"))
                .child(cell(92.0, "Start"))
                .child(cell(92.0, "End"))
                .child(cell(56.0, "Dur"))
                .child(cell(124.0, "Style"))
                .child(cell(92.0, "Actor"))
                .child(
                    div()
                        .flex_1()
                        .min_w_0()
                        .px_2()
                        .py_1p5()
                        .child("Dialog Text (click to edit)"),
                ),
        )
        // Rows
        .child(
            div()
                .flex_1()
                .min_h_0()
                .w_full()
                .flex()
                .flex_col()
                .overflow_hidden()
                .children(app.project.lines.iter().enumerate().map(|(idx, line)| {
                    let is_selected = app.selected_line_id.as_deref() == Some(line.id.as_str());
                    let active_now = app.current_time >= line.start && app.current_time <= line.end;
                    let is_editing =
                        app.timeline_state.editing_line_id.as_deref() == Some(line.id.as_str());
                    let dur = (line.end - line.start).max(0.0);
                    let plain = get_plain_text(line);

                    let id_select = line.id.clone();
                    let id_up = line.id.clone();
                    let id_down = line.id.clone();
                    let id_style = line.id.clone();
                    let id_edit = line.id.clone();
                    let start_t = line.start;

                    div()
                        .id(SharedString::from(format!("row-{}", line.id)))
                        .w_full()
                        .flex()
                        .items_center()
                        .border_b_1()
                        .border_color(theme::hairline())
                        .text_xs()
                        .cursor_pointer()
                        .bg(if is_selected {
                            theme::yellow_tint()
                        } else if active_now {
                            theme::cobalt_tint()
                        } else {
                            theme::surface()
                        })
                        .on_click(cx.listener(move |this, _, _, cx| {
                            cx.stop_propagation();
                            this.select_line(Some(id_select.clone()), cx);
                            this.seek(start_t, cx);
                        }))
                        .child(cell(40.0, format!("{}", idx + 1)))
                        // Layer cell with up/down arrow buttons
                        .child(
                            div()
                                .w(px(64.0))
                                .shrink_0()
                                .px_1p5()
                                .py_0p5()
                                .flex()
                                .items_center()
                                .justify_between()
                                .border_r_1()
                                .border_color(theme::hairline())
                                .child(SharedString::from(format!("{}", line.layer)))
                                .child(
                                    div()
                                        .flex()
                                        .flex_col()
                                        .child(
                                            div()
                                                .id(SharedString::from(format!(
                                                    "layer-up-{}",
                                                    line.id
                                                )))
                                                .px_1()
                                                .hover(|s| s.bg(theme::bauhaus_yellow()))
                                                .cursor_pointer()
                                                .on_click(cx.listener(move |this, _, _, cx| {
                                                    cx.stop_propagation();
                                                    this.adjust_line_layer(&id_up, 1, cx);
                                                }))
                                                .child("▲"),
                                        )
                                        .child(
                                            div()
                                                .id(SharedString::from(format!(
                                                    "layer-dn-{}",
                                                    line.id
                                                )))
                                                .px_1()
                                                .hover(|s| s.bg(theme::bauhaus_yellow()))
                                                .opacity(if line.layer > 0 { 1.0 } else { 0.3 })
                                                .cursor_pointer()
                                                .on_click(cx.listener(move |this, _, _, cx| {
                                                    cx.stop_propagation();
                                                    this.adjust_line_layer(&id_down, -1, cx);
                                                }))
                                                .child("▼"),
                                        ),
                                ),
                        )
                        .child(cell(92.0, format_ass_time(line.start)))
                        .child(cell(92.0, format_ass_time(line.end)))
                        .child(cell(56.0, format!("{dur:.2}s")))
                        // Style dropdown selector (click cycles styles; replace with gpui popover menu)
                        .child(
                            div()
                                .id(SharedString::from(format!("style-sel-{}", line.id)))
                                .w(px(124.0))
                                .shrink_0()
                                .px_1p5()
                                .py_1()
                                .flex()
                                .items_center()
                                .justify_between()
                                .border_r_1()
                                .border_color(theme::hairline())
                                .hover(|s| s.bg(theme::surface()))
                                .cursor_pointer()
                                .on_click(cx.listener(move |this, _, _, cx| {
                                    cx.stop_propagation();
                                    this.cycle_line_style(&id_style, cx);
                                }))
                                .child(SharedString::from(line.style.clone()))
                                .child("▾"),
                        )
                        .child(cell(
                            92.0,
                            if line.actor.is_empty() {
                                "—".to_string()
                            } else {
                                line.actor.clone()
                            },
                        ))
                        // Single-click inline edit trigger on Dialog Text cell
                        .child(
                            div()
                                .id(SharedString::from(format!("txt-{}", line.id)))
                                .flex_1()
                                .min_w_0()
                                .px_2()
                                .py_1p5()
                                .border_1()
                                .border_color(if is_editing {
                                    theme::cobalt().into()
                                } else {
                                    gpui::transparent_black()
                                })
                                .bg(if is_editing {
                                    theme::surface().into()
                                } else {
                                    gpui::transparent_black()
                                })
                                .cursor_pointer()
                                .on_click(cx.listener(move |this, _, _, cx| {
                                    cx.stop_propagation();
                                    this.select_line(Some(id_edit.clone()), cx);
                                    this.timeline_state.editing_line_id = Some(id_edit.clone());
                                    cx.notify();
                                }))
                                .child(SharedString::from(plain)),
                        )
                })),
        )
}

fn cell(width_px: f32, text: impl Into<SharedString>) -> impl IntoElement {
    div()
        .w(px(width_px))
        .shrink_0()
        .px_2()
        .py_1p5()
        .border_r_1()
        .border_color(theme::hairline())
        .child(text.into())
}
