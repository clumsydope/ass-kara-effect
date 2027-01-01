export type KaraokeMode = 'kf' | 'k' | 'ko';

export type Alignment = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export type ParticleShape =
  | 'star'
  | 'diamond'
  | 'spark'
  | 'circle'
  | 'petal'
  | 'heart'
  | 'note';

export type ParticleTrigger = 'syllable' | 'sweep' | 'line';

export type InspectorTab = 'style' | 'karaoke' | 'particles' | 'lua' | 'assets' | 'source';

export type RendererEngine = 'initializing' | 'jassub' | 'canvas';

export type MacroMode = 'templater' | 'lua';

export interface MacroPreset {
  id: string;
  name: string;
  group: 'Kara Effector Demos' | 'Lua / KE4 Macros';
  mode: MacroMode;
  description: string;
  source: string;
  sourceUrl?: string;
}

export interface MacroRunResult {
  ok: boolean;
  mode: MacroMode;
  events: DialogueLine[];
  logs: string[];
  durationMs: number;
  error?: string;
}

export interface ScriptInfo {
  title: string;
  playResX: number;
  playResY: number;
  wrapStyle: 0 | 1 | 2 | 3;
  scaledBorderAndShadow: boolean;
}

export interface ASSStyle {
  name: string;
  fontName: string;
  fontSize: number;
  primaryColor: string; // #RRGGBB
  primaryAlpha: number; // 0 (transparent) .. 1 (opaque)
  secondaryColor: string;
  secondaryAlpha: number;
  outlineColor: string;
  outlineAlpha: number;
  backColor: string;
  backAlpha: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikeOut: boolean;
  scaleX: number; // %
  scaleY: number; // %
  spacing: number; // px
  angle: number; // deg
  borderStyle: 1 | 3; // 1 = outline + shadow, 3 = opaque box
  outline: number; // px
  shadow: number; // px
  blur: number; // px (via \blur override tag at compile time)
  skewX: number; // \fax CSS-like shear
  alignment: Alignment;
  marginL: number;
  marginR: number;
  marginV: number;
  encoding: number;
}

export interface Syllable {
  id: string;
  text: string;
  durationCs: number; // centiseconds (1/100s)
  mode: KaraokeMode;
}

export interface DialogueLine {
  id: string;
  layer: number;
  start: number; // seconds
  end: number; // seconds
  style: string;
  actor: string;
  effect: string;
  marginL: number;
  marginR: number;
  marginV: number;
  posX?: number; // optional \pos(x,y) override in PlayRes space
  posY?: number;
  syllables: Syllable[];
  extraTags?: string; // preserved raw override tags when importing external .ass
  isParticle?: boolean;
  rawText?: string; // raw ASS payload used for compiled particle events or unparsed lines
  popScale?: number; // optional karaoke active emphasis scale (e.g., 108%)
}

export interface ParticleConfig {
  enabled: boolean;
  scope: 'all' | 'selected';
  shape: ParticleShape;
  trigger: ParticleTrigger;
  countPerSyllable: number;
  spreadX: number;
  spreadY: number;
  driftX: number;
  driftY: number; // negative rises up, positive falls down
  gravity: number;
  durationMs: number;
  minSize: number; // % scale
  maxSize: number; // % scale
  spinDeg: number;
  fadeInMs: number;
  fadeOutMs: number;
  blur: number;
  layer: number;
  colorSource: 'primary' | 'secondary' | 'outline' | 'paletteCycle';
  paletteColors: string[];
  outlineWidth: number;
  seed: number;
}

export interface ColorPalette {
  id: string;
  name: string;
  primaryColor: string;
  primaryAlpha: number;
  secondaryColor: string;
  secondaryAlpha: number;
  outlineColor: string;
  outlineAlpha: number;
  backColor: string;
  backAlpha: number;
  particleColors: string[];
  builtIn?: boolean;
}

export interface CustomFontMeta {
  id: string;
  familyName: string;
  fileName: string;
  format: string;
  sizeBytes: number;
  addedAt: number;
}

export interface ASSProject {
  scriptInfo: ScriptInfo;
  styles: ASSStyle[];
  activeStyleName: string;
  lines: DialogueLine[];
  particles: ParticleConfig;
  duration: number; // fallback timeline duration (SMPTE demo mode or max cue end)
  updatedAt: number;
}

export interface WaveformData {
  peaks: Float32Array;
  duration: number;
  sampleRate: number;
}
