//! Bauhaus design tokens mirrored from `src/index.css`.

use gpui::{rgb, rgba, Hsla, Rgba};

/// Primary workspace canvas background (`#F4F1EA`)
pub fn background() -> Rgba {
    rgb(0xf4f1ea)
}

/// 16:9 drafting mat surround (`#E6E1D6`)
pub fn stage() -> Rgba {
    rgb(0xe6e1d6)
}

/// Crisp white panel/card surface (`#FFFFFF`)
pub fn surface() -> Rgba {
    rgb(0xffffff)
}

/// Secondary toolbar / header strip (`#EAE5DA`)
pub fn surface_muted() -> Rgba {
    rgb(0xeae5da)
}

/// Primary ink / border color (`#141413`)
pub fn ink() -> Rgba {
    rgb(0x141413)
}

/// Muted ink for hints and secondary labels (`#52504A`)
pub fn ink_muted() -> Rgba {
    rgb(0x52504a)
}

/// Bauhaus Cobalt accent (`#1D4ED8`)
pub fn cobalt() -> Rgba {
    rgb(0x1d4ed8)
}

/// Cobalt hover (`#1E40AF`)
pub fn cobalt_hover() -> Rgba {
    rgb(0x1e40af)
}

/// Bauhaus Red playhead / destructive action (`#D62828`)
pub fn bauhaus_red() -> Rgba {
    rgb(0xd62828)
}

/// Bauhaus Yellow selection / snap highlight (`#EAB308`)
pub fn bauhaus_yellow() -> Rgba {
    rgb(0xeab308)
}

/// Subtle divider (`rgba(20, 20, 19, 0.2)`)
pub fn hairline() -> Rgba {
    rgba(0x14141333)
}

/// Light row hover (`rgba(234, 229, 218, 0.6)`)
pub fn lane_syllables_bg() -> Rgba {
    rgba(0xeae5da99)
}

/// Translucent cobalt fill for waveform bars
pub fn waveform_bar() -> Rgba {
    rgba(0x1d4ed88c)
}

/// Translucent cobalt tint for sung syllable blocks / active row
pub fn cobalt_tint() -> Rgba {
    rgba(0x1d4ed826)
}

/// Translucent yellow tint for selected dialog row
pub fn yellow_tint() -> Rgba {
    rgba(0xeab3084d)
}

/// Convert `#RRGGBB` + opacity (0..=1) into a GPUI `Hsla` color.
pub fn hex_to_hsla(hex: &str, alpha: f32) -> Hsla {
    let clean = hex.trim().trim_start_matches('#');
    let parsed = u32::from_str_radix(clean, 16).unwrap_or(0xffffff);
    let r = ((parsed >> 16) & 0xff) as f32 / 255.0;
    let g = ((parsed >> 8) & 0xff) as f32 / 255.0;
    let b = (parsed & 0xff) as f32 / 255.0;
    Rgba {
        r,
        g,
        b,
        a: alpha.clamp(0.0, 1.0),
    }
    .into()
}

pub const FONT_SANS: &str = "Plus Jakarta Sans";
pub const FONT_MONO: &str = "JetBrains Mono";
