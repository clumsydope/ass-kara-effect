//! Deterministic ASS `\p1` vector particle generator mirrored from `src/lib/particles.ts`.

use crate::core::color::css_to_ass_inline_color;
use crate::models::{
    AssStyle, DialogueLine, ParticleColorSource, ParticleConfig, ParticleScope, ParticleShape,
    ParticleTrigger, ScriptInfo,
};

struct Mulberry32 {
    state: u32,
}

impl Mulberry32 {
    fn new(seed: u32) -> Self {
        Self { state: seed }
    }

    fn next_f64(&mut self) -> f64 {
        self.state = self.state.wrapping_add(0x6d2b_79f5);
        let mut t = self.state;
        t = (t ^ (t >> 15)).wrapping_mul(1 | t);
        t = (t.wrapping_add((t ^ (t >> 7)).wrapping_mul(61 | t))) ^ t;
        ((t ^ (t >> 14)) as f64) / 4_294_967_296.0
    }
}

pub fn shape_path(shape: ParticleShape) -> String {
    match shape {
        ParticleShape::Star => {
            let mut pts = Vec::with_capacity(10);
            for i in 0..10 {
                let r = if i % 2 == 0 { 18.0_f64 } else { 7.2_f64 };
                let angle = -std::f64::consts::FRAC_PI_2 + (i as f64) * std::f64::consts::PI / 5.0;
                let x = angle.cos() * r;
                let y = angle.sin() * r;
                pts.push(if i == 0 {
                    format!("m {x:.1} {y:.1}")
                } else {
                    format!("l {x:.1} {y:.1}")
                });
            }
            pts.join(" ")
        }
        ParticleShape::Spark => {
            "m 0 -20 b 1.5 -5.5 5.5 -1.5 20 0 b 5.5 1.5 1.5 5.5 0 20 b -1.5 5.5 -5.5 1.5 -20 0 b -5.5 -1.5 -1.5 -5.5 0 -20"
                .into()
        }
        ParticleShape::Diamond => "m 0 -18 l 11 0 l 0 18 l -11 0".into(),
        ParticleShape::Circle => {
            "m 0 -12 b 6.6 -12 12 -6.6 12 0 b 12 6.6 6.6 12 0 12 b -6.6 12 -12 6.6 -12 0 b -12 -6.6 -6.6 -12 0 -12"
                .into()
        }
        ParticleShape::Petal => "m 0 -18 b 11 -10 12 6 0 18 b -12 6 -11 -10 0 -18".into(),
        ParticleShape::Heart => {
            "m 0 -5 b -7 -17 -20 -9 -17 3 b -15 12 -6 17 0 23 b 6 17 15 12 17 3 b 20 -9 7 -17 0 -5"
                .into()
        }
        ParticleShape::Note => {
            "m -4 14 b -10 14 -14 17 -12 20 b -10 23 -3 22 -1 18 l -1 -14 l 14 -5 l 1 13 b -4 12 -7 15 -5 18 b -3 20 2 19 4 16 l 4 -20 l -8 3"
                .into()
        }
    }
}

fn pick_color(config: &ParticleConfig, style: &AssStyle, index: usize) -> String {
    match config.color_source {
        ParticleColorSource::Primary => style.primary_color.clone(),
        ParticleColorSource::Secondary => style.secondary_color.clone(),
        ParticleColorSource::Outline => style.outline_color.clone(),
        ParticleColorSource::PaletteCycle => {
            if config.palette_colors.is_empty() {
                style.primary_color.clone()
            } else {
                config.palette_colors[index % config.palette_colors.len()].clone()
            }
        }
    }
}

pub fn generate_particle_events(
    lines: &[DialogueLine],
    styles: &[AssStyle],
    script_info: &ScriptInfo,
    config: &ParticleConfig,
    selected_line_id: Option<&str>,
) -> Vec<DialogueLine> {
    if !config.enabled || config.count_per_syllable == 0 || styles.is_empty() {
        return Vec::new();
    }

    let path = shape_path(config.shape);
    let default_style = &styles[0];
    let duration_sec = (config.duration_ms as f64 / 1000.0).max(0.15);
    const MAX_PARTICLES: usize = 600;
    let mut out = Vec::new();

    for (line_idx, line) in lines.iter().enumerate() {
        if line.is_particle {
            continue;
        }
        if config.scope == ParticleScope::Selected {
            if let Some(sel_id) = selected_line_id {
                if line.id != sel_id {
                    continue;
                }
            }
        }

        let style = styles.iter().find(|s| s.name == line.style).unwrap_or(default_style);
        let seed = config
            .seed
            .wrapping_add((line_idx as u32).wrapping_mul(7919))
            .wrapping_add((line.syllables.len() as u32).wrapping_mul(131));
        let mut rng = Mulberry32::new(seed);

        let anchor_y = line.pos_y.unwrap_or_else(|| {
            script_info.play_res_y as f32 - style.margin_v.max(60) as f32 - style.font_size * 0.45
        }) as f64;
        let center_x = line
            .pos_x
            .unwrap_or(script_info.play_res_x as f32 / 2.0) as f64;

        let is_sweep = config.trigger == ParticleTrigger::Sweep;
        let emit_count = config.count_per_syllable.min(16);

        let mut cursor_t = line.start;
        for (s_idx, syl) in line.syllables.iter().enumerate() {
            let syl_dur = (syl.duration_cs as f64 / 100.0).max(0.01);
            if syl.text.trim().is_empty() {
                cursor_t += syl_dur;
                continue;
            }
            let spread_span = (line.syllables.len().max(1) as f64) * style.font_size as f64 * 1.4;
            let frac_line = (s_idx as f64 + 0.5) / line.syllables.len().max(1) as f64;
            let syl_x = center_x + (frac_line - 0.5) * spread_span;

            for i in 0..emit_count {
                if out.len() >= MAX_PARTICLES {
                    return out;
                }
                let frac = if emit_count > 1 {
                    i as f64 / emit_count as f64
                } else {
                    0.5
                };
                let start_x = syl_x + (rng.next_f64() - 0.5) * config.spread_x as f64;
                let start_y = anchor_y + (rng.next_f64() - 0.5) * config.spread_y as f64;
                let end_x = start_x + config.drift_x as f64 + (rng.next_f64() - 0.5) * config.spread_x as f64;
                let end_y = start_y + config.drift_y as f64 + config.gravity as f64 * 0.55;
                let start = cursor_t + if is_sweep { syl_dur * frac } else { 0.0 };
                let end = start + duration_sec * (0.7 + rng.next_f64() * 0.55);
                let scale = config.min_size as f64
                    + (config.max_size - config.min_size) as f64 * rng.next_f64();
                let rot_start = ((rng.next_f64() - 0.5) * 180.0).round() as i32;
                let dir = if rng.next_f64() > 0.5 { 1.0 } else { -1.0 };
                let rot_end = rot_start + (config.spin_deg as f64 * dir).round() as i32;
                let hex = pick_color(config, style, s_idx + i);
                let color_tag = css_to_ass_inline_color(&hex);
                let dur_ms = (((end - start) * 1000.0).round() as u32).max(100);
                let mid_ms = dur_ms / 4;

                let raw_text = format!(
                    "{{\\an5\\move({start_x:.1},{start_y:.1},{end_x:.1},{end_y:.1})\\bord{:.1}\\shad0\\blur{:.1}\\1c{color_tag}\\3c{color_tag}\\fad({},{})\\fscx{:.0}\\fscy{:.0}\\frz{rot_start}\\t(0,{mid_ms},\\fscx{:.0}\\fscy{:.0})\\t({mid_ms},{dur_ms},\\fscx{:.0}\\fscy{:.0}\\frz{rot_end})\\p1}}{path}{{\\p0}}",
                    config.outline_width,
                    config.blur,
                    config.fade_in_ms,
                    config.fade_out_ms,
                    scale * 0.55,
                    scale * 0.55,
                    scale * 1.18,
                    scale * 1.18,
                    scale * 0.28,
                    scale * 0.28,
                );

                out.push(DialogueLine {
                    id: format!("fx_{}_{}_{}", line.id, s_idx, i),
                    layer: config.layer,
                    start,
                    end,
                    style: style.name.clone(),
                    actor: "FX".into(),
                    effect: "koma-fx".into(),
                    margin_l: 0,
                    margin_r: 0,
                    margin_v: 0,
                    pos_x: None,
                    pos_y: None,
                    syllables: Vec::new(),
                    extra_tags: None,
                    is_particle: true,
                    raw_text: Some(raw_text),
                    pop_scale: None,
                });
            }
            cursor_t += syl_dur;
        }
    }

    out
}
