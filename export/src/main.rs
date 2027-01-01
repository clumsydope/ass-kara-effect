mod core;
mod models;
mod theme;
mod ui;

use gpui::{
    px, size, App, AppContext, Application, Bounds, TitlebarOptions, WindowBounds, WindowOptions,
};
use ui::KomaApp;

fn main() {
    Application::new().run(|cx: &mut App| {
        let bounds = Bounds::centered(None, size(px(1440.0), px(900.0)), cx);

        cx.open_window(
            WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(bounds)),
                window_min_size: Some(size(px(980.0), px(620.0))),
                titlebar: Some(TitlebarOptions {
                    title: Some("Koma ASS Studio".into()),
                    appears_transparent: false,
                    ..Default::default()
                }),
                focus: true,
                show: true,
                ..Default::default()
            },
            |window, cx| {
                let app = cx.new(|cx| KomaApp::new(window, cx));
                app
            },
        )
        .expect("Failed to open Koma ASS Studio window");
    });
}
