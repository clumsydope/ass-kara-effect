//! Domain models mirroring `src/types/ass.ts` and `src/data/presets.ts`.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum KaraokeMode {
    Kf,
    K,
    Ko,
}

impl KaraokeMode {
    pub fn as_tag(self) -> &'static str {
        match self {
            KaraokeMode::K => "\\k",
            KaraokeMode::Ko => "\\ko",
            KaraokeMode::Kf => "\\kf",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ParticleShape {
    Star,
    Diamond,
    Spark,
    Circle,
    Petal,
    Heart,
    Note,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ParticleTrigger {
    Syllable,
    Sweep,
    Line,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ParticleScope {
    All,
    Selected,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ParticleColorSource {
    Primary,
    Secondary,
    Outline,
    PaletteCycle,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum InspectorTab {
    Assets,
    Karaoke,
    Particles,
    Lua,
    Source,
    Css,
}

impl InspectorTab {
    pub const ALL: [InspectorTab; 6] = [
        InspectorTab::Assets,
        InspectorTab::Karaoke,
        InspectorTab::Particles,
        InspectorTab::Lua,
        InspectorTab::Source,
        InspectorTab::Css,
    ];

    pub fn label(self) -> &'static str {
        match self {
            InspectorTab::Assets => "Fonts & Colors",
            InspectorTab::Karaoke => "Karaoke",
            InspectorTab::Particles => "Particles",
            InspectorTab::Lua => "Lua / KE4",
            InspectorTab::Source => "ASS",
            InspectorTab::Css => "CSS",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum BottomTab {
    Dialogs,
    Audio,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptInfo {
    pub title: String,
    pub play_res_x: u32,
    pub play_res_y: u32,
    pub wrap_style: u8,
    pub scaled_border_and_shadow: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssStyle {
    pub name: String,
    pub font_name: String,
    pub font_size: f32,
    pub primary_color: String,
    pub primary_alpha: f32,
    pub secondary_color: String,
    pub secondary_alpha: f32,
    pub outline_color: String,
    pub outline_alpha: f32,
    pub back_color: String,
    pub back_alpha: f32,
    pub bold: bool,
    pub italic: bool,
    pub underline: bool,
    pub strike_out: bool,
    pub scale_x: f32,
    pub scale_y: f32,
    pub spacing: f32,
    pub angle: f32,
    pub border_style: u8, // 1 = outline + shadow, 3 = opaque box
    pub outline: f32,
    pub shadow: f32,
    pub blur: f32,
    pub skew_x: f32,
    pub alignment: u8, // numpad 1..=9
    pub margin_l: i32,
    pub margin_r: i32,
    pub margin_v: i32,
    pub encoding: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Syllable {
    pub id: String,
    pub text: String,
    pub duration_cs: u32,
    pub mode: KaraokeMode,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DialogueLine {
    pub id: String,
    pub layer: i32,
    pub start: f64,
    pub end: f64,
    pub style: String,
    pub actor: String,
    pub effect: String,
    pub margin_l: i32,
    pub margin_r: i32,
    pub margin_v: i32,
    pub pos_x: Option<f32>,
    pub pos_y: Option<f32>,
    pub syllables: Vec<Syllable>,
    pub extra_tags: Option<String>,
    pub is_particle: bool,
    pub raw_text: Option<String>,
    pub pop_scale: Option<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParticleConfig {
    pub enabled: bool,
    pub scope: ParticleScope,
    pub shape: ParticleShape,
    pub trigger: ParticleTrigger,
    pub count_per_syllable: usize,
    pub spread_x: f32,
    pub spread_y: f32,
    pub drift_x: f32,
    pub drift_y: f32,
    pub gravity: f32,
    pub duration_ms: u32,
    pub min_size: f32,
    pub max_size: f32,
    pub spin_deg: f32,
    pub fade_in_ms: u32,
    pub fade_out_ms: u32,
    pub blur: f32,
    pub layer: i32,
    pub color_source: ParticleColorSource,
    pub palette_colors: Vec<String>,
    pub outline_width: f32,
    pub seed: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssProject {
    pub script_info: ScriptInfo,
    pub styles: Vec<AssStyle>,
    pub active_style_name: String,
    pub lines: Vec<DialogueLine>,
    pub particles: ParticleConfig,
    pub duration: f64,
    pub updated_at: u64,
}

impl Default for AssStyle {
    fn default() -> Self {
        Self {
            name: "KaraokeMain".into(),
            font_name: "Liberation Sans".into(),
            font_size: 78.0,
            primary_color: "#34D399".into(),
            primary_alpha: 1.0,
            secondary_color: "#F8FAFC".into(),
            secondary_alpha: 0.94,
            outline_color: "#0F172A".into(),
            outline_alpha: 1.0,
            back_color: "#020617".into(),
            back_alpha: 0.72,
            bold: true,
            italic: false,
            underline: false,
            strike_out: false,
            scale_x: 100.0,
            scale_y: 100.0,
            spacing: 1.0,
            angle: 0.0,
            border_style: 1,
            outline: 4.5,
            shadow: 2.5,
            blur: 0.8,
            skew_x: 0.0,
            alignment: 2,
            margin_l: 64,
            margin_r: 64,
            margin_v: 118,
            encoding: 1,
        }
    }
}

impl Default for ParticleConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            scope: ParticleScope::All,
            shape: ParticleShape::Spark,
            trigger: ParticleTrigger::Sweep,
            count_per_syllable: 4,
            spread_x: 46.0,
            spread_y: 36.0,
            drift_x: 0.0,
            drift_y: -64.0,
            gravity: 22.0,
            duration_ms: 720,
            min_size: 38.0,
            max_size: 92.0,
            spin_deg: 110.0,
            fade_in_ms: 90,
            fade_out_ms: 280,
            blur: 1.0,
            layer: 2,
            color_source: ParticleColorSource::PaletteCycle,
            palette_colors: vec![
                "#34D399".into(),
                "#A7F3D0".into(),
                "#F8FAFC".into(),
                "#10B981".into(),
            ],
            outline_width: 0.0,
            seed: 42,
        }
    }
}

pub fn create_demo_project() -> AssProject {
    let default_style = AssStyle::default();
    let line = |id: &str, start: f64, end: f64, actor: &str, syls: Vec<(&str, u32, KaraokeMode)>| {
        DialogueLine {
            id: id.into(),
            layer: 1,
            start,
            end,
            style: "KaraokeMain".into(),
            actor: actor.into(),
            effect: String::new(),
            margin_l: 0,
            margin_r: 0,
            margin_v: 0,
            pos_x: None,
            pos_y: None,
            syllables: syls
                .into_iter()
                .enumerate()
                .map(|(i, (text, duration_cs, mode))| Syllable {
                    id: format!("{id}_s{i}"),
                    text: text.into(),
                    duration_cs,
                    mode,
                })
                .collect(),
            extra_tags: None,
            is_particle: false,
            raw_text: None,
            pop_scale: None,
        }
    };

    AssProject {
        script_info: ScriptInfo {
            title: "Koma Karaoke Test Reel".into(),
            play_res_x: 1920,
            play_res_y: 1080,
            wrap_style: 0,
            scaled_border_and_shadow: true,
        },
        active_style_name: default_style.name.clone(),
        styles: vec![default_style],
        particles: ParticleConfig::default(),
        duration: 18.0,
        updated_at: 0,
        lines: vec![
            line(
                "demo_line_1",
                0.6,
                4.6,
                "Vocal",
                vec![
                    ("Bright ", 60, KaraokeMode::Kf),
                    ("sig", 45, KaraokeMode::Kf),
                    ("nals ", 55, KaraokeMode::Kf),
                    ("cross ", 60, KaraokeMode::Kf),
                    ("the ", 35, KaraokeMode::Kf),
                    ("mid", 45, KaraokeMode::Kf),
                    ("night ", 50, KaraokeMode::Kf),
                    ("screen", 50, KaraokeMode::Kf),
                ],
            ),
            line(
                "demo_line_2",
                4.9,
                8.9,
                "Vocal",
                vec![
                    ("Ev", 38, KaraokeMode::Kf),
                    ("ery ", 42, KaraokeMode::Kf),
                    ("beat ", 55, KaraokeMode::Kf),
                    ("locked ", 55, KaraokeMode::Kf),
                    ("in ", 35, KaraokeMode::Kf),
                    ("time ", 65, KaraokeMode::Kf),
                    ("to", 40, KaraokeMode::Kf),
                    ("night", 70, KaraokeMode::Kf),
                ],
            ),
            line(
                "demo_line_3",
                9.2,
                13.0,
                "Chorus",
                vec![
                    ("Sparks ", 55, KaraokeMode::K),
                    ("rise ", 55, KaraokeMode::K),
                    ("on ", 40, KaraokeMode::K),
                    ("gold", 55, KaraokeMode::Kf),
                    ("en ", 40, KaraokeMode::Kf),
                    ("lines ", 65, KaraokeMode::Kf),
                    ("un", 30, KaraokeMode::Kf),
                    ("seen", 40, KaraokeMode::Kf),
                ],
            ),
            line(
                "demo_line_4",
                13.3,
                17.1,
                "Outro",
                vec![
                    ("Craft ", 50, KaraokeMode::Ko),
                    ("your ", 40, KaraokeMode::Ko),
                    ("voice ", 60, KaraokeMode::Ko),
                    ("in ", 35, KaraokeMode::Kf),
                    ("per", 45, KaraokeMode::Kf),
                    ("fect ", 55, KaraokeMode::Kf),
                    ("light", 95, KaraokeMode::Kf),
                ],
            ),
        ],
    }
}
