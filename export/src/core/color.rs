//! Color conversion helpers mirrored from `src/lib/color.ts`.
//! Converts between CSS (`#RRGGBB` + opacity 0..=1) and ASS (`&HAABBGGRR` where 00=opaque, FF=transparent).

pub fn clamp_f32(val: f32, min: f32, max: f32) -> f32 {
    val.max(min).min(max)
}

pub fn normalize_hex(hex: &str) -> String {
    let clean = hex.trim().trim_start_matches('#');
    if clean.len() == 3 && clean.chars().all(|c| c.is_ascii_hexdigit()) {
        let mut out = String::with_capacity(7);
        out.push('#');
        for ch in clean.chars() {
            let up = ch.to_ascii_uppercase();
            out.push(up);
            out.push(up);
        }
        return out;
    }
    if clean.len() == 6 && clean.chars().all(|c| c.is_ascii_hexdigit()) {
        return format!("#{}", clean.to_ascii_uppercase());
    }
    "#FFFFFF".to_string()
}

pub fn css_to_ass_color(hex: &str, alpha: f32) -> String {
    let norm = normalize_hex(hex);
    let r = &norm[1..3];
    let g = &norm[3..5];
    let b = &norm[5..7];
    let ass_alpha = ((1.0 - clamp_f32(alpha, 0.0, 1.0)) * 255.0).round() as u8;
    format!("&H{ass_alpha:02X}{b}{g}{r}")
}

pub fn css_to_ass_inline_color(hex: &str) -> String {
    let norm = normalize_hex(hex);
    let r = &norm[1..3];
    let g = &norm[3..5];
    let b = &norm[5..7];
    format!("&H{b}{g}{r}&")
}

pub fn ass_to_css_color(ass_color: &str) -> (String, f32) {
    let clean = ass_color
        .trim()
        .trim_start_matches("&H")
        .trim_start_matches("&h")
        .trim_end_matches('&');
    let padded = format!("{clean:0>8}");
    let slice = &padded[padded.len().saturating_sub(8)..];
    let a_byte = u8::from_str_radix(&slice[0..2], 16).unwrap_or(0);
    let b = &slice[2..4];
    let g = &slice[4..6];
    let r = &slice[6..8];
    let hex = format!("#{r}{g}{b}").to_ascii_uppercase();
    let alpha = clamp_f32(1.0 - (a_byte as f32 / 255.0), 0.0, 1.0);
    (hex, alpha)
}

pub fn hex_to_css_rgba(hex: &str, alpha: f32) -> String {
    let norm = normalize_hex(hex);
    let r = u8::from_str_radix(&norm[1..3], 16).unwrap_or(255);
    let g = u8::from_str_radix(&norm[3..5], 16).unwrap_or(255);
    let b = u8::from_str_radix(&norm[5..7], 16).unwrap_or(255);
    format!("rgba({r}, {g}, {b}, {:.3})", clamp_f32(alpha, 0.0, 1.0))
}
