//! Right-hand Inspector panel mirrored from `src/components/InspectorPanel.tsx`.
//! Tabs: Fonts & Colors, Karaoke, Particles, Lua / KE4, ASS, CSS.

use gpui::{div, prelude::*, px, Context, SharedString};

use crate::core::ass_io::compile_style_css;
use crate::models::InspectorTab;
use crate::theme;
use crate::ui::app::KomaApp;

pub fn render_inspector_panel(app: &KomaApp, cx: &mut Context<KomaApp>) -> impl IntoElement {
    let active_style = app
        .project
        .styles
        .iter()
        .find(|s| s.name == app.project.active_style_name)
        .or_else(|| app.project.styles.first());

    div()
        .size_full()
        .flex()
        .flex_col()
        .bg(theme::surface())
        // Tab strip
        .child(
            div()
                .w_full()
                .flex()
                .flex_wrap()
                .bg(theme::surface_muted())
                .border_b_2()
                .border_color(theme::ink())
                .children(InspectorTab::ALL.iter().copied().map(|tab| {
                    let active = app.active_inspector_tab == tab;
                    div()
                        .id(SharedString::from(format!("insp-tab-{tab:?}")))
                        .px_2()
                        .py_1p5()
                        .text_xs()
                        .font_bold()
                        .border_r_1()
                        .border_b_1()
                        .border_color(theme::hairline())
                        .cursor_pointer()
                        .bg(if active {
                            theme::cobalt()
                        } else {
                            theme::surface_muted()
                        })
                        .text_color(if active {
                            theme::surface()
                        } else {
                            theme::ink()
                        })
                        .on_click(cx.listener(move |this, _, _, cx| {
                            this.active_inspector_tab = tab;
                            cx.notify();
                        }))
                        .child(tab.label())
                })),
        )
        // Active Tab Body
        .child(
            div()
                .flex_1()
                .min_h_0()
                .p_3()
                .flex()
                .flex_col()
                .gap_3()
                .overflow_hidden()
                .child(match app.active_inspector_tab {
                    InspectorTab::Assets => {
                        let name = active_style
                            .map(|s| s.name.clone())
                            .unwrap_or_else(|| "Default".into());
                        let meta = active_style
                            .map(|s| format!("{} · {:.0}px", s.font_name, s.font_size))
                            .unwrap_or_default();

                        div()
                            .flex()
                            .flex_col()
                            .gap_2()
                            .child(
                                div()
                                    .text_xs()
                                    .font_bold()
                                    .text_color(theme::ink_muted())
                                    .child("ACTIVE STYLE"),
                            )
                            // Button opening StyleEditorModal popup
                            .child(
                                div()
                                    .id("open-style-modal-btn")
                                    .p_2p5()
                                    .bg(theme::background())
                                    .hover(|s| s.bg(theme::bauhaus_yellow()))
                                    .border_2()
                                    .border_color(theme::ink())
                                    .flex()
                                    .items_center()
                                    .justify_between()
                                    .cursor_pointer()
                                    .on_click(cx.listener(|this, _, _, cx| {
                                        this.style_modal_open = true;
                                        cx.notify();
                                    }))
                                    .child(
                                        div()
                                            .flex()
                                            .flex_col()
                                            .gap_0p5()
                                            .child(
                                                div()
                                                    .text_sm()
                                                    .font_bold()
                                                    .text_color(theme::ink())
                                                    .child(SharedString::from(name)),
                                            )
                                            .child(
                                                div()
                                                    .text_xs()
                                                    .text_color(theme::ink_muted())
                                                    .child(SharedString::from(meta)),
                                            ),
                                    )
                                    .child(
                                        div()
                                            .px_2()
                                            .py_1()
                                            .bg(theme::cobalt())
                                            .text_color(theme::surface())
                                            .text_xs()
                                            .font_bold()
                                            .child("Configure"),
                                    ),
                            )
                            .into_any_element()
                    }
                    InspectorTab::Source => div()
                        .flex()
                        .flex_col()
                        .gap_1p5()
                        .child(
                            div()
                                .text_xs()
                                .font_bold()
                                .text_color(theme::ink_muted())
                                .child("COMPILED ASS SCRIPT"),
                        )
                        .child(
                            div()
                                .p_2()
                                .bg(theme::background())
                                .border_2()
                                .border_color(theme::ink())
                                .text_xs()
                                .child(SharedString::from(
                                    app.compiled_ass()
                                        .lines()
                                        .take(22)
                                        .collect::<Vec<_>>()
                                        .join("\n"),
                                )),
                        )
                        .into_any_element(),
                    InspectorTab::Css => {
                        let css = active_style
                            .map(compile_style_css)
                            .unwrap_or_else(|| "/* No active style */".into());
                        // CSS tab contains only CSS Equivalent (no canvas preview)
                        div()
                            .flex()
                            .flex_col()
                            .gap_1p5()
                            .child(
                                div()
                                    .text_xs()
                                    .font_bold()
                                    .text_color(theme::ink_muted())
                                    .child("CSS EQUIVALENT"),
                            )
                            .child(
                                div()
                                    .p_2()
                                    .bg(theme::background())
                                    .border_2()
                                    .border_color(theme::ink())
                                    .text_xs()
                                    .child(SharedString::from(css)),
                            )
                            .into_any_element()
                    }
                    InspectorTab::Karaoke => div()
                        .text_xs()
                        .text_color(theme::ink_muted())
                        .child("Karaoke sweep modes (\\kf, \\k, \\ko) and syllable split controls.")
                        .into_any_element(),
                    InspectorTab::Particles => div()
                        .text_xs()
                        .text_color(theme::ink_muted())
                        .child(SharedString::from(format!(
                            "Particles enabled: {} · Shape: {:?} · Trigger: {:?} · Count/syl: {}",
                            app.project.particles.enabled,
                            app.project.particles.shape,
                            app.project.particles.trigger,
                            app.project.particles.count_per_syllable
                        )))
                        .into_any_element(),
                    InspectorTab::Lua => div()
                        .text_xs()
                        .text_color(theme::ink_muted())
                        .child("Lua 5.4 / KE4 macros run natively when built with `--features lua-macros`.")
                        .into_any_element(),
                }),
        )
}
