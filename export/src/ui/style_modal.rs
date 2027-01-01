//! Style Editor overlay popup modal mirrored from `src/components/StyleEditorModal.tsx`.
//! Two-column layout with half-width preview placed in the right column above Stroke, Shadow & Filter.

use gpui::{div, prelude::*, px, rgba, Context, SharedString};

use crate::theme;
use crate::ui::app::KomaApp;

pub fn render_style_editor_modal(app: &KomaApp, cx: &mut Context<KomaApp>) -> impl IntoElement {
    let active_style = app
        .project
        .styles
        .iter()
        .find(|s| s.name == app.project.active_style_name)
        .or_else(|| app.project.styles.first());

    let style_name = active_style
        .map(|s| s.name.clone())
        .unwrap_or_else(|| "Default".into());
    let font_desc = active_style
        .map(|s| format!("{} · {:.0}px", s.font_name, s.font_size))
        .unwrap_or_default();
    let stroke_desc = active_style
        .map(|s| {
            format!(
                "Outline {:.1}px · Shadow {:.1}px · Blur {:.1}px",
                s.outline, s.shadow, s.blur
            )
        })
        .unwrap_or_default();
    let primary_hsla = active_style
        .map(|s| theme::hex_to_hsla(&s.primary_color, s.primary_alpha))
        .unwrap_or_else(|| theme::cobalt().into());

    div()
        .id("style-modal-backdrop")
        .absolute()
        .inset_0()
        .bg(rgba(0x14141380))
        .flex()
        .items_center()
        .justify_center()
        .on_click(cx.listener(|this, _, _, cx| {
            this.style_modal_open = false;
            cx.notify();
        }))
        .child(
            div()
                .id("style-modal-card")
                .w(px(760.0))
                .max_w(px(780.0))
                .bg(theme::surface())
                .border_2()
                .border_color(theme::ink())
                .flex()
                .flex_col()
                .on_click(cx.listener(|_, _, _, cx| {
                    cx.stop_propagation();
                }))
                // Header
                .child(
                    div()
                        .px_4()
                        .py_2p5()
                        .bg(theme::surface_muted())
                        .border_b_2()
                        .border_color(theme::ink())
                        .flex()
                        .items_center()
                        .justify_between()
                        .child(
                            div()
                                .text_sm()
                                .font_bold()
                                .text_color(theme::ink())
                                .child(SharedString::from(format!(
                                    "Style Manager — {style_name}"
                                ))),
                        )
                        .child(
                            div()
                                .id("close-style-modal")
                                .px_2()
                                .py_1()
                                .bg(theme::surface())
                                .hover(|s| s.bg(theme::bauhaus_red()))
                                .border_2()
                                .border_color(theme::ink())
                                .text_xs()
                                .font_bold()
                                .cursor_pointer()
                                .on_click(cx.listener(|this, _, _, cx| {
                                    this.style_modal_open = false;
                                    cx.notify();
                                }))
                                .child("Close"),
                        ),
                )
                // Two-column Body
                .child(
                    div()
                        .p_4()
                        .flex()
                        .gap_4()
                        // Left Column: Typography & Colors
                        .child(
                            div()
                                .flex_1()
                                .flex()
                                .flex_col()
                                .gap_2()
                                .child(
                                    div()
                                        .text_xs()
                                        .font_bold()
                                        .text_color(theme::ink_muted())
                                        .child("TYPOGRAPHY & COLORS"),
                                )
                                .child(
                                    div()
                                        .p_2p5()
                                        .bg(theme::background())
                                        .border_2()
                                        .border_color(theme::ink())
                                        .text_xs()
                                        .child(SharedString::from(font_desc)),
                                ),
                        )
                        // Right Column: Half-width Preview Canvas ABOVE Stroke, Shadow & Filter
                        .child(
                            div()
                                .flex_1()
                                .flex()
                                .flex_col()
                                .gap_3()
                                .child(
                                    div()
                                        .flex()
                                        .flex_col()
                                        .gap_1()
                                        .child(
                                            div()
                                                .text_xs()
                                                .font_bold()
                                                .text_color(theme::ink_muted())
                                                .child("PREVIEW"),
                                        )
                                        .child(
                                            div()
                                                .h(px(96.0))
                                                .w_full()
                                                .bg(gpui::rgb(0x14161b))
                                                .border_2()
                                                .border_color(theme::ink())
                                                .flex()
                                                .items_center()
                                                .justify_center()
                                                .text_lg()
                                                .font_bold()
                                                .text_color(primary_hsla)
                                                .child("Koma Sample"),
                                        ),
                                )
                                .child(
                                    div()
                                        .flex()
                                        .flex_col()
                                        .gap_1()
                                        .child(
                                            div()
                                                .text_xs()
                                                .font_bold()
                                                .text_color(theme::ink_muted())
                                                .child("STROKE, SHADOW & FILTER"),
                                        )
                                        .child(
                                            div()
                                                .p_2p5()
                                                .bg(theme::background())
                                                .border_2()
                                                .border_color(theme::ink())
                                                .text_xs()
                                                .child(SharedString::from(stroke_desc)),
                                        ),
                                ),
                        ),
                ),
        )
}
