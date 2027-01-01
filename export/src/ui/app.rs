//! Root Koma ASS Studio GPUI application shell.
//! Mirrors `src/App.tsx`: Bauhaus heading toolbar, 16:9 preview mat + right inspector,
//! and bottom timeline capped at 50vh.

use gpui::{
    div, prelude::*, px, rgb, relative, Context, Render, SharedString, Window,
};

use crate::core::ass_io::{
    build_syllables_from_text, compile_ass_script, format_display_timecode, get_plain_text,
    make_id, normalize_syllables_to_duration, parse_ass_script,
};
use crate::core::particles::generate_particle_events;
use crate::core::waveform::WaveformData;
use crate::models::{
    create_demo_project, AssProject, BottomTab, DialogueLine, InspectorTab, KaraokeMode,
};
use crate::theme;
use crate::ui::inspector::render_inspector_panel;
use crate::ui::style_modal::render_style_editor_modal;
use crate::ui::timeline::{render_timeline_panel, TimelineViewState};

pub struct KomaApp {
    pub project: AssProject,
    pub selected_line_id: Option<String>,
    pub current_time: f64,
    pub is_playing: bool,
    pub active_inspector_tab: InspectorTab,
    pub bottom_tab: BottomTab,
    pub style_modal_open: bool,
    pub waveform: WaveformData,
    pub timeline_state: TimelineViewState,
    pub status_message: Option<String>,
}

impl KomaApp {
    pub fn new(_window: &mut Window, _cx: &mut Context<Self>) -> Self {
        let project = create_demo_project();
        let selected_line_id = project.lines.first().map(|l| l.id.clone());
        let waveform = WaveformData::demo_preview(project.duration);

        Self {
            project,
            selected_line_id,
            current_time: 1.2,
            is_playing: false,
            active_inspector_tab: InspectorTab::Assets,
            bottom_tab: BottomTab::Audio,
            style_modal_open: false,
            waveform,
            timeline_state: TimelineViewState::default(),
            status_message: None,
        }
    }

    pub fn select_line(&mut self, id: Option<String>, cx: &mut Context<Self>) {
        self.selected_line_id = id;
        if self.selected_line_id.is_none() {
            self.timeline_state.editing_line_id = None;
        }
        cx.notify();
    }

    pub fn seek(&mut self, time_sec: f64, cx: &mut Context<Self>) {
        self.current_time = time_sec.clamp(0.0, self.project.duration.max(10.0));
        cx.notify();
    }

    pub fn toggle_play(&mut self, cx: &mut Context<Self>) {
        self.is_playing = !self.is_playing;
        cx.notify();
    }

    pub fn add_line(&mut self, at_time: f64, cx: &mut Context<Self>) {
        let start = at_time.clamp(0.0, self.project.duration.max(10.0));
        let end = (start + 3.0).min(self.project.duration.max(start + 3.0));
        let style_name = self.project.active_style_name.clone();
        let id = make_id("line");
        let new_line = DialogueLine {
            id: id.clone(),
            layer: 1,
            start,
            end,
            style: style_name,
            actor: "Vocal".into(),
            effect: String::new(),
            margin_l: 0,
            margin_r: 0,
            margin_v: 0,
            pos_x: None,
            pos_y: None,
            syllables: build_syllables_from_text("New lyric line", end - start, KaraokeMode::Kf),
            extra_tags: None,
            is_particle: false,
            raw_text: None,
            pop_scale: None,
        };
        self.project.lines.push(new_line);
        self.project.lines.sort_by(|a, b| {
            a.start
                .partial_cmp(&b.start)
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        if end + 1.0 > self.project.duration {
            self.project.duration = (end + 2.0).ceil();
        }
        self.selected_line_id = Some(id);
        cx.notify();
    }

    pub fn duplicate_selected_line(&mut self, cx: &mut Context<Self>) {
        let Some(sel_id) = self.selected_line_id.clone() else {
            return;
        };
        if let Some(orig) = self.project.lines.iter().find(|l| l.id == sel_id).cloned() {
            let mut copy = orig;
            let len = (copy.end - copy.start).max(0.5);
            copy.id = make_id("line");
            copy.start = copy.end + 0.2;
            copy.end = copy.start + len;
            self.project.duration = self.project.duration.max(copy.end + 2.0);
            let next_id = copy.id.clone();
            self.project.lines.push(copy);
            self.selected_line_id = Some(next_id);
            cx.notify();
        }
    }

    pub fn delete_selected_line(&mut self, cx: &mut Context<Self>) {
        if self.project.lines.len() <= 1 {
            return;
        }
        let Some(sel_id) = self.selected_line_id.clone() else {
            return;
        };
        self.project.lines.retain(|l| l.id != sel_id);
        self.selected_line_id = self.project.lines.first().map(|l| l.id.clone());
        cx.notify();
    }

    pub fn split_selected_line_at_playhead(&mut self, cx: &mut Context<Self>) {
        let Some(sel_id) = self.selected_line_id.clone() else {
            return;
        };
        let t = self.current_time;
        let Some(idx) = self.project.lines.iter().position(|l| l.id == sel_id) else {
            return;
        };
        let line = self.project.lines[idx].clone();
        if t <= line.start + 0.25 || t >= line.end - 0.25 {
            return;
        }
        let plain = get_plain_text(&line);
        let mut left = line.clone();
        left.end = t;
        left.syllables = build_syllables_from_text(&plain, t - line.start, KaraokeMode::Kf);
        normalize_syllables_to_duration(&mut left);

        let mut right = line;
        right.id = make_id("line");
        right.start = t;
        right.syllables = build_syllables_from_text(&plain, right.end - t, KaraokeMode::Kf);
        normalize_syllables_to_duration(&mut right);

        self.project.lines[idx] = left;
        self.project.lines.insert(idx + 1, right);
        cx.notify();
    }

    pub fn adjust_line_layer(&mut self, line_id: &str, delta: i32, cx: &mut Context<Self>) {
        if let Some(line) = self.project.lines.iter_mut().find(|l| l.id == line_id) {
            line.layer = (line.layer + delta).max(0);
            cx.notify();
        }
    }

    pub fn cycle_line_style(&mut self, line_id: &str, cx: &mut Context<Self>) {
        if self.project.styles.is_empty() {
            return;
        }
        if let Some(line) = self.project.lines.iter_mut().find(|l| l.id == line_id) {
            let current_idx = self
                .project
                .styles
                .iter()
                .position(|s| s.name == line.style)
                .unwrap_or(0);
            let next_idx = (current_idx + 1) % self.project.styles.len();
            line.style = self.project.styles[next_idx].name.clone();
            cx.notify();
        }
    }

    pub fn update_line_timing(
        &mut self,
        line_id: &str,
        start: f64,
        end: f64,
        cx: &mut Context<Self>,
    ) {
        if let Some(line) = self.project.lines.iter_mut().find(|l| l.id == line_id) {
            line.start = start.max(0.0);
            line.end = end.max(line.start + 0.15);
            normalize_syllables_to_duration(line);
            cx.notify();
        }
    }

    pub fn compiled_ass(&self) -> String {
        let fx = generate_particle_events(
            &self.project.lines,
            &self.project.styles,
            &self.project.script_info,
            &self.project.particles,
            self.selected_line_id.as_deref(),
        );
        compile_ass_script(
            &self.project.script_info,
            &self.project.styles,
            &self.project.lines,
            &fx,
        )
    }

    pub fn open_ass_dialog(&mut self, cx: &mut Context<Self>) {
        if let Some(path) = rfd::FileDialog::new()
            .add_filter("ASS Subtitles", &["ass", "ssa"])
            .pick_file()
        {
            match std::fs::read_to_string(&path) {
                Ok(contents) => {
                    self.project = parse_ass_script(&contents, &self.project);
                    self.selected_line_id = self.project.lines.first().map(|l| l.id.clone());
                    self.status_message = Some(format!(
                        "Loaded {}",
                        path.file_name()
                            .and_then(|n| n.to_str())
                            .unwrap_or("script.ass")
                    ));
                }
                Err(err) => {
                    self.status_message = Some(format!("Open failed: {err}"));
                }
            }
            cx.notify();
        }
    }

    pub fn export_ass_dialog(&mut self, cx: &mut Context<Self>) {
        if let Some(path) = rfd::FileDialog::new()
            .set_file_name("koma-karaoke.ass")
            .add_filter("ASS Subtitles", &["ass"])
            .save_file()
        {
            let content = self.compiled_ass();
            match std::fs::write(&path, content) {
                Ok(_) => {
                    self.status_message = Some(format!(
                        "Exported {}",
                        path.file_name()
                            .and_then(|n| n.to_str())
                            .unwrap_or("koma-karaoke.ass")
                    ));
                }
                Err(err) => {
                    self.status_message = Some(format!("Export failed: {err}"));
                }
            }
            cx.notify();
        }
    }

    fn render_header(&self, cx: &mut Context<Self>) -> impl IntoElement {
        div()
            .h(px(46.0))
            .w_full()
            .flex()
            .items_center()
            .justify_between()
            .px_3()
            .bg(theme::surface_muted())
            .border_b_2()
            .border_color(theme::ink())
            .child(
                div()
                    .flex()
                    .items_center()
                    .gap_2()
                    .child(
                        div()
                            .w(px(24.0))
                            .h(px(24.0))
                            .bg(theme::cobalt())
                            .border_2()
                            .border_color(theme::ink())
                            .flex()
                            .items_center()
                            .justify_center()
                            .text_color(theme::surface())
                            .text_xs()
                            .font_bold()
                            .child("K"),
                    )
                    .child(
                        div()
                            .text_sm()
                            .font_bold()
                            .text_color(theme::ink())
                            .child("Koma ASS Studio"),
                    )
                    .child(
                        div()
                            .text_xs()
                            .px_1p5()
                            .py_0p5()
                            .bg(theme::bauhaus_yellow())
                            .border_1()
                            .border_color(theme::ink())
                            .text_color(theme::ink())
                            .font_bold()
                            .child("GPUI DESKTOP"),
                    ),
            )
            .child(
                div()
                    .flex()
                    .items_center()
                    .gap_2()
                    .child(
                        div()
                            .id("hdr-open-ass")
                            .px_2p5()
                            .py_1()
                            .bg(theme::surface())
                            .hover(|s| s.bg(theme::bauhaus_yellow()))
                            .border_2()
                            .border_color(theme::ink())
                            .text_xs()
                            .font_bold()
                            .text_color(theme::ink())
                            .cursor_pointer()
                            .on_click(cx.listener(|this, _, _, cx| this.open_ass_dialog(cx)))
                            .child("Open .ass"),
                    )
                    .child(
                        div()
                            .id("hdr-export-ass")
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
                            .on_click(cx.listener(|this, _, _, cx| this.export_ass_dialog(cx)))
                            .child("Export .ass"),
                    ),
            )
    }

    fn render_preview_stage(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let active_line = self
            .project
            .lines
            .iter()
            .find(|l| self.current_time >= l.start && self.current_time <= l.end)
            .or_else(|| {
                self.selected_line_id
                    .as_deref()
                    .and_then(|id| self.project.lines.iter().find(|l| l.id == id))
            });

        let preview_text = active_line
            .map(get_plain_text)
            .unwrap_or_else(|| "Koma ASS Studio — Ready".into());

        let active_style = self
            .project
            .styles
            .iter()
            .find(|s| s.name == self.project.active_style_name)
            .or_else(|| self.project.styles.first());

        let primary_color = active_style
            .map(|s| theme::hex_to_hsla(&s.primary_color, s.primary_alpha))
            .unwrap_or_else(|| theme::bauhaus_yellow().into());

        div()
            .flex_1()
            .min_w_0()
            .h_full()
            .bg(theme::stage())
            .flex()
            .flex_col()
            .items_center()
            .justify_center()
            .p_4()
            .gap_3()
            .child(
                // 16:9 Stage Frame (swap contents with native libass + mpv/ffmpeg texture)
                div()
                    .w_full()
                    .max_w(px(860.0))
                    .aspect_ratio(16.0 / 9.0)
                    .bg(rgb(0x111318))
                    .border_2()
                    .border_color(theme::ink())
                    .flex()
                    .flex_col()
                    .justify_between()
                    .p_5()
                    .child(
                        div()
                            .flex()
                            .items_center()
                            .justify_between()
                            .text_xs()
                            .text_color(rgb(0x9ca3af))
                            .child(format!(
                                "{}x{} · {}",
                                self.project.script_info.play_res_x,
                                self.project.script_info.play_res_y,
                                if self.is_playing { "PLAYING" } else { "PAUSED" }
                            ))
                            .child(SharedString::from(format_display_timecode(self.current_time))),
                    )
                    .child(
                        div()
                            .w_full()
                            .flex()
                            .items_center()
                            .justify_center()
                            .pb_4()
                            .text_2xl()
                            .font_bold()
                            .text_color(primary_color)
                            .child(SharedString::from(preview_text)),
                    ),
            )
            .child(
                // Transport Controls Strip
                div()
                    .flex()
                    .items_center()
                    .gap_2()
                    .px_3()
                    .py_1p5()
                    .bg(theme::surface())
                    .border_2()
                    .border_color(theme::ink())
                    .child(
                        div()
                            .id("transport-play")
                            .px_3()
                            .py_1()
                            .bg(theme::cobalt())
                            .hover(|s| s.bg(theme::cobalt_hover()))
                            .border_2()
                            .border_color(theme::ink())
                            .text_xs()
                            .font_bold()
                            .text_color(theme::surface())
                            .cursor_pointer()
                            .on_click(cx.listener(|this, _, _, cx| this.toggle_play(cx)))
                            .child(if self.is_playing { "Pause" } else { "Play" }),
                    )
                    .child(
                        div()
                            .text_xs()
                            .font_bold()
                            .text_color(theme::ink())
                            .child(SharedString::from(format!(
                                "{} / {}",
                                format_display_timecode(self.current_time),
                                format_display_timecode(self.project.duration)
                            ))),
                    ),
            )
    }
}

impl Render for KomaApp {
    fn render(&mut self, _window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        div()
            .size_full()
            .flex()
            .flex_col()
            .overflow_hidden()
            .bg(theme::background())
            .text_color(theme::ink())
            .relative()
            .child(self.render_header(cx))
            // Top Split Row (minimum 50% height because bottom panel is capped at 50vh)
            .child(
                div()
                    .flex_1()
                    .min_h(relative(0.5))
                    .w_full()
                    .flex()
                    .overflow_hidden()
                    .border_b_2()
                    .border_color(theme::ink())
                    .child(self.render_preview_stage(cx))
                    .child(
                        div()
                            .w(px(360.0))
                            .h_full()
                            .shrink_0()
                            .border_l_2()
                            .border_color(theme::ink())
                            .bg(theme::surface())
                            .child(render_inspector_panel(self, cx)),
                    ),
            )
            // Bottom Timeline Panel (max height 50vh)
            .child(
                div()
                    .w_full()
                    .h(px(280.0))
                    .max_h(relative(0.5))
                    .shrink_0()
                    .bg(theme::surface())
                    .child(render_timeline_panel(self, cx)),
            )
            // Style Editor Overlay Modal
            .when(self.style_modal_open, |root| {
                root.child(render_style_editor_modal(self, cx))
            })
    }
}
