//! ASS v4+ script compiler and parser mirrored from `src/lib/ass.ts`.

use crate::core::color::{ass_to_css_color, css_to_ass_color};
use crate::models::{AssProject, AssStyle, DialogueLine, KaraokeMode, ScriptInfo, Syllable};
use uuid::Uuid;

pub fn make_id(prefix: &str) -> String {
    let short = &Uuid::new_v4().simple().to_string()[..7];
    format!("{prefix}_{short}")
}

pub fn format_ass_time(sec: f64) -> String {
    let safe = sec.max(0.0);
    let total_cs = (safe * 100.0).round() as u64;
    let cs = total_cs % 100;
    let total_sec = total_cs / 100;
    let s = total_sec % 60;
    let total_min = total_sec / 60;
    let m = total_min % 60;
    let h = total_min / 60;
    format!("{h}:{m:02}:{s:02}.{cs:02}")
}

pub fn format_display_timecode(sec: f64) -> String {
    let safe = sec.max(0.0);
    let total_cs = (safe * 100.0).floor() as u64;
    let cs = total_cs % 100;
    let total_sec = total_cs / 100;
    let s = total_sec % 60;
    let total_min = total_sec / 60;
    let m = total_min % 60;
    let h = total_min / 60;
    format!("{h:02}:{m:02}:{s:02}.{cs:02}")
}

pub fn parse_ass_time(raw: &str) -> f64 {
    let parts: Vec<&str> = raw.trim().split(':').collect();
    if parts.len() != 3 {
        return 0.0;
    }
    let h: f64 = parts[0].parse().unwrap_or(0.0);
    let m: f64 = parts[1].parse().unwrap_or(0.0);
    let mut sec_iter = parts[2].split('.');
    let s: f64 = sec_iter.next().unwrap_or("0").parse().unwrap_or(0.0);
    let frac_raw = sec_iter.next().unwrap_or("0");
    let padded = format!("{frac_raw:0<2}");
    let cs: f64 = padded[..2].parse().unwrap_or(0.0);
    h * 3600.0 + m * 60.0 + s + cs / 100.0
}

pub fn get_plain_text(line: &DialogueLine) -> String {
    if !line.syllables.is_empty() {
        return line.syllables.iter().map(|s| s.text.as_str()).collect();
    }
    strip_ass_tags(line.raw_text.as_deref().unwrap_or(""))
}

fn strip_ass_tags(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut in_brace = false;
    for ch in input.chars() {
        match ch {
            '{' => in_brace = true,
            '}' => in_brace = false,
            _ if !in_brace => out.push(ch),
            _ => {}
        }
    }
    out
}

pub fn build_syllables_from_text(text: &str, duration_sec: f64, mode: KaraokeMode) -> Vec<Syllable> {
    let total_cs = ((duration_sec * 100.0).round() as i64).max(10) as u32;
    let raw = if text.is_empty() { "Line" } else { text };

    let chunks: Vec<String> = if raw.contains('/') {
        raw.split('/')
            .filter(|c| !c.is_empty())
            .map(|c| c.to_string())
            .collect()
    } else {
        let mut words = Vec::new();
        let mut current = String::new();
        let mut seen_non_ws = false;
        for ch in raw.chars() {
            if ch.is_whitespace() {
                current.push(ch);
                seen_non_ws = false;
            } else {
                if !seen_non_ws && !current.is_empty() {
                    words.push(std::mem::take(&mut current));
                }
                current.push(ch);
                seen_non_ws = true;
            }
        }
        if !current.is_empty() {
            words.push(current);
        }
        if words.is_empty() {
            vec![raw.to_string()]
        } else {
            words
        }
    };

    let weights: Vec<u32> = chunks
        .iter()
        .map(|c| c.trim().chars().count().max(1) as u32)
        .collect();
    let total_weight: u32 = weights.iter().sum::<u32>().max(1);
    let mut assigned: u32 = 0;

    chunks
        .into_iter()
        .enumerate()
        .map(|(idx, chunk)| {
            let cs = if idx + 1 == weights.len() {
                total_cs.saturating_sub(assigned).max(5)
            } else {
                ((weights[idx] as f64 / total_weight as f64) * total_cs as f64)
                    .round()
                    .max(5.0) as u32
            };
            assigned = assigned.saturating_add(cs);
            Syllable {
                id: make_id("syl"),
                text: chunk,
                duration_cs: cs,
                mode,
            }
        })
        .collect()
}

pub fn normalize_syllables_to_duration(line: &mut DialogueLine) {
    let target_cs = (((line.end - line.start) * 100.0).round() as i64).max(10) as u32;
    if line.syllables.is_empty() {
        return;
    }
    let current_total: u32 = line
        .syllables
        .iter()
        .map(|s| s.duration_cs.max(1))
        .sum::<u32>()
        .max(1);
    if current_total == target_cs {
        return;
    }
    let len = line.syllables.len();
    let mut running: u32 = 0;
    for (idx, syl) in line.syllables.iter_mut().enumerate() {
        let next_cs = if idx + 1 == len {
            target_cs.saturating_sub(running).max(1)
        } else {
            ((syl.duration_cs.max(1) as f64 / current_total as f64) * target_cs as f64)
                .round()
                .max(1.0) as u32
        };
        syl.duration_cs = next_cs;
        running = running.saturating_add(next_cs);
    }
}

pub fn compile_line_text(line: &DialogueLine, style: Option<&AssStyle>) -> String {
    if line.is_particle {
        if let Some(raw) = &line.raw_text {
            return raw.clone();
        }
    }

    let mut tags = Vec::new();
    if let (Some(x), Some(y)) = (line.pos_x, line.pos_y) {
        tags.push(format!("\\pos({},{})", x.round() as i32, y.round() as i32));
    }
    if let Some(s) = style {
        if s.blur > 0.0 {
            tags.push(format!("\\blur{:.1}", s.blur));
        }
        if s.skew_x.abs() > f32::EPSILON {
            tags.push(format!("\\fax{:.2}", s.skew_x / 45.0));
        }
    }
    if let Some(extra) = &line.extra_tags {
        if !extra.is_empty() {
            tags.push(extra.clone());
        }
    }

    let prefix = if tags.is_empty() {
        String::new()
    } else {
        format!("{{{}}}", tags.join(""))
    };

    if line.syllables.is_empty() {
        return format!("{prefix}{}", line.raw_text.as_deref().unwrap_or(""));
    }

    let body: String = line
        .syllables
        .iter()
        .map(|s| format!("{{{}{}}}{}", s.mode.as_tag(), s.duration_cs.max(1), s.text))
        .collect();
    format!("{prefix}{body}")
}

pub fn compile_ass_script(
    script_info: &ScriptInfo,
    styles: &[AssStyle],
    dialogue_lines: &[DialogueLine],
    particle_lines: &[DialogueLine],
) -> String {
    let mut out = Vec::new();
    out.push("[Script Info]".to_string());
    out.push("; Script generated by Koma ASS Studio (Rust/GPUI Desktop)".to_string());
    out.push(format!(
        "Title: {}",
        if script_info.title.is_empty() {
            "Untitled Karaoke"
        } else {
            &script_info.title
        }
    ));
    out.push("ScriptType: v4.00+".to_string());
    out.push(format!("WrapStyle: {}", script_info.wrap_style));
    out.push(format!(
        "ScaledBorderAndShadow: {}",
        if script_info.scaled_border_and_shadow {
            "yes"
        } else {
            "no"
        }
    ));
    out.push("YCbCr Matrix: TV.709".to_string());
    out.push(format!("PlayResX: {}", script_info.play_res_x));
    out.push(format!("PlayResY: {}", script_info.play_res_y));
    out.push(String::new());
    out.push("[V4+ Styles]".to_string());
    out.push("Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding".to_string());

    for s in styles {
        out.push(format!(
            "Style: {},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{:.1},{:.1},{},{},{},{},{}",
            s.name.replace(',', "_"),
            s.font_name,
            s.font_size.round() as i32,
            css_to_ass_color(&s.primary_color, s.primary_alpha),
            css_to_ass_color(&s.secondary_color, s.secondary_alpha),
            css_to_ass_color(&s.outline_color, s.outline_alpha),
            css_to_ass_color(&s.back_color, s.back_alpha),
            if s.bold { -1 } else { 0 },
            if s.italic { -1 } else { 0 },
            if s.underline { -1 } else { 0 },
            if s.strike_out { -1 } else { 0 },
            s.scale_x,
            s.scale_y,
            s.spacing,
            s.angle,
            s.border_style,
            s.outline,
            s.shadow,
            s.alignment,
            s.margin_l,
            s.margin_r,
            s.margin_v,
            s.encoding,
        ));
    }

    out.push(String::new());
    out.push("[Events]".to_string());
    out.push(
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"
            .to_string(),
    );

    let mut all_events: Vec<&DialogueLine> =
        particle_lines.iter().chain(dialogue_lines.iter()).collect();
    all_events.sort_by(|a, b| {
        a.start
            .partial_cmp(&b.start)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.layer.cmp(&b.layer))
    });

    for ev in all_events {
        let style = styles.iter().find(|s| s.name == ev.style);
        let text = compile_line_text(ev, style);
        out.push(format!(
            "Dialogue: {},{},{},{},{},{},{},{},{},{}",
            ev.layer,
            format_ass_time(ev.start),
            format_ass_time(ev.end),
            ev.style,
            ev.actor,
            ev.margin_l,
            ev.margin_r,
            ev.margin_v,
            ev.effect,
            text,
        ));
    }

    format!("{}\n", out.join("\n"))
}

pub fn compile_style_css(style: &AssStyle) -> String {
    let fg = crate::core::color::hex_to_css_rgba(&style.primary_color, style.primary_alpha);
    let stroke = crate::core::color::hex_to_css_rgba(&style.outline_color, style.outline_alpha);
    let shadow = crate::core::color::hex_to_css_rgba(&style.back_color, style.back_alpha);
    format!(
        ".ass-{} {{\n  font-family: \"{}\", sans-serif;\n  font-size: {:.0}px;\n  font-weight: {};\n  font-style: {};\n  color: {};\n  letter-spacing: {:.1}px;\n  -webkit-text-stroke: {:.1}px {};\n  text-shadow: {:.1}px {:.1}px {:.1}px {};\n  transform: scale({:.2}, {:.2}) rotate({:.1}deg) skewX({:.1}deg);\n}}",
        style.name.to_lowercase().replace(' ', "-"),
        style.font_name,
        style.font_size,
        if style.bold { 700 } else { 400 },
        if style.italic { "italic" } else { "normal" },
        fg,
        style.spacing,
        style.outline,
        stroke,
        style.shadow,
        style.shadow,
        style.blur * 2.0,
        shadow,
        style.scale_x / 100.0,
        style.scale_y / 100.0,
        style.angle,
        style.skew_x,
    )
}

fn split_ass_csv(line: &str, max_parts: usize) -> Vec<&str> {
    let mut parts = Vec::with_capacity(max_parts);
    let mut cursor = 0;
    for _ in 0..max_parts.saturating_sub(1) {
        if let Some(rel) = line[cursor..].find(',') {
            parts.push(&line[cursor..cursor + rel]);
            cursor += rel + 1;
        } else {
            break;
        }
    }
    parts.push(&line[cursor..]);
    parts
}

pub fn parse_ass_script(raw: &str, fallback: &AssProject) -> AssProject {
    let mut section = String::new();
    let mut script_info = fallback.script_info.clone();
    let mut styles: Vec<AssStyle> = Vec::new();
    let mut lines: Vec<DialogueLine> = Vec::new();

    for raw_line in raw.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with(';') {
            continue;
        }
        if line.starts_with('[') && line.ends_with(']') {
            section = line.to_ascii_lowercase();
            continue;
        }
        match section.as_str() {
            "[script info]" => {
                if let Some((k, v)) = line.split_once(':') {
                    let key = k.trim().to_ascii_lowercase();
                    let val = v.trim();
                    match key.as_str() {
                        "title" => script_info.title = val.to_string(),
                        "playresx" => {
                            script_info.play_res_x = val.parse().unwrap_or(1920).max(320);
                        }
                        "playresy" => {
                            script_info.play_res_y = val.parse().unwrap_or(1080).max(240);
                        }
                        "wrapstyle" => {
                            script_info.wrap_style = val.parse::<u8>().unwrap_or(0).min(3);
                        }
                        "scaledborderandshadow" => {
                            script_info.scaled_border_and_shadow = val.eq_ignore_ascii_case("yes");
                        }
                        _ => {}
                    }
                }
            }
            "[v4+ styles]" if line.starts_with("Style:") => {
                let parts = split_ass_csv(line[6..].trim(), 23);
                if parts.len() < 23 {
                    continue;
                }
                let (p_hex, p_alpha) = ass_to_css_color(parts[3]);
                let (s_hex, s_alpha) = ass_to_css_color(parts[4]);
                let (o_hex, o_alpha) = ass_to_css_color(parts[5]);
                let (b_hex, b_alpha) = ass_to_css_color(parts[6]);
                styles.push(AssStyle {
                    name: parts[0].trim().to_string(),
                    font_name: parts[1].trim().to_string(),
                    font_size: parts[2].trim().parse::<f32>().unwrap_or(64.0).max(8.0),
                    primary_color: p_hex,
                    primary_alpha: p_alpha,
                    secondary_color: s_hex,
                    secondary_alpha: s_alpha,
                    outline_color: o_hex,
                    outline_alpha: o_alpha,
                    back_color: b_hex,
                    back_alpha: b_alpha,
                    bold: parts[7].trim() != "0",
                    italic: parts[8].trim() != "0",
                    underline: parts[9].trim() != "0",
                    strike_out: parts[10].trim() != "0",
                    scale_x: parts[11].trim().parse().unwrap_or(100.0),
                    scale_y: parts[12].trim().parse().unwrap_or(100.0),
                    spacing: parts[13].trim().parse().unwrap_or(0.0),
                    angle: parts[14].trim().parse().unwrap_or(0.0),
                    border_style: if parts[15].trim() == "3" { 3 } else { 1 },
                    outline: parts[16].trim().parse::<f32>().unwrap_or(0.0).max(0.0),
                    shadow: parts[17].trim().parse::<f32>().unwrap_or(0.0).max(0.0),
                    blur: 0.0,
                    skew_x: 0.0,
                    alignment: parts[18].trim().parse::<u8>().unwrap_or(2).clamp(1, 9),
                    margin_l: parts[19].trim().parse().unwrap_or(0),
                    margin_r: parts[20].trim().parse().unwrap_or(0),
                    margin_v: parts[21].trim().parse().unwrap_or(0),
                    encoding: parts[22].trim().parse().unwrap_or(1),
                });
            }
            "[events]" if line.starts_with("Dialogue:") => {
                let parts = split_ass_csv(line[9..].trim(), 10);
                if parts.len() < 10 {
                    continue;
                }
                let effect = parts[8].trim();
                if effect == "koma-fx" {
                    continue;
                }
                let start = parse_ass_time(parts[1]);
                let end = parse_ass_time(parts[2]).max(start + 0.1);
                let plain = strip_ass_tags(parts[9]).replace("\\N", " ");
                lines.push(DialogueLine {
                    id: make_id("line"),
                    layer: parts[0].trim().parse().unwrap_or(0),
                    start,
                    end,
                    style: parts[3].trim().to_string(),
                    actor: parts[4].trim().to_string(),
                    margin_l: parts[5].trim().parse().unwrap_or(0),
                    margin_r: parts[6].trim().parse().unwrap_or(0),
                    margin_v: parts[7].trim().parse().unwrap_or(0),
                    effect: effect.to_string(),
                    pos_x: None,
                    pos_y: None,
                    syllables: build_syllables_from_text(&plain, end - start, KaraokeMode::Kf),
                    extra_tags: None,
                    is_particle: false,
                    raw_text: None,
                    pop_scale: None,
                });
            }
            _ => {}
        }
    }

    let final_styles = if styles.is_empty() {
        fallback.styles.clone()
    } else {
        styles
    };
    let final_lines = if lines.is_empty() {
        fallback.lines.clone()
    } else {
        lines
    };
    let max_end = final_lines.iter().fold(0.0_f64, |acc, l| acc.max(l.end));

    AssProject {
        script_info,
        active_style_name: final_styles[0].name.clone(),
        styles: final_styles,
        lines: final_lines,
        particles: fallback.particles.clone(),
        duration: (max_end + 2.0).ceil().max(16.0),
        updated_at: fallback.updated_at,
    }
}
