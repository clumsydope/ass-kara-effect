import {
  ASSStyle,
  DialogueLine,
  ParticleConfig,
  ParticleShape,
  ScriptInfo,
} from '../types/ass';
import { cssToAssInlineColor } from './color';

/**
 * Vector drawings in ASS \p1 coordinate space (centered roughly around origin 0,0
 * with nominal radius ~16-20 px so scale % maps intuitively to screen size).
 */
const STAR_PATH = (() => {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 18 : 7.2;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = (Math.cos(angle) * r).toFixed(1);
    const y = (Math.sin(angle) * r).toFixed(1);
    pts.push(i === 0 ? `m ${x} ${y}` : `l ${x} ${y}`);
  }
  return pts.join(' ');
})();

export const PARTICLE_SHAPES: Record<ParticleShape, { label: string; path: string }> = {
  star: {
    label: 'Star',
    path: STAR_PATH,
  },
  spark: {
    label: 'Spark',
    path: 'm 0 -20 b 1.5 -5.5 5.5 -1.5 20 0 b 5.5 1.5 1.5 5.5 0 20 b -1.5 5.5 -5.5 1.5 -20 0 b -5.5 -1.5 -1.5 -5.5 0 -20',
  },
  diamond: {
    label: 'Diamond',
    path: 'm 0 -18 l 11 0 l 0 18 l -11 0',
  },
  circle: {
    label: 'Orb',
    path: 'm 0 -12 b 6.6 -12 12 -6.6 12 0 b 12 6.6 6.6 12 0 12 b -6.6 12 -12 6.6 -12 0 b -12 -6.6 -6.6 -12 0 -12',
  },
  petal: {
    label: 'Petal',
    path: 'm 0 -18 b 11 -10 12 6 0 18 b -12 6 -11 -10 0 -18',
  },
  heart: {
    label: 'Heart',
    path: 'm 0 -5 b -7 -17 -20 -9 -17 3 b -15 12 -6 17 0 23 b 6 17 15 12 17 3 b 20 -9 7 -17 0 -5',
  },
  note: {
    label: 'Note',
    path: 'm -4 14 b -10 14 -14 17 -12 20 b -10 23 -3 22 -1 18 l -1 -14 l 14 -5 l 1 13 b -4 12 -7 15 -5 18 b -3 20 2 19 4 16 l 4 -20 l -8 3',
  },
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getAssShapePath(shape: ParticleShape): string {
  return PARTICLE_SHAPES[shape].path;
}

let measureCanvas: HTMLCanvasElement | null = null;

function measureLineSyllablePositions(
  line: DialogueLine,
  style: ASSStyle,
  scriptInfo: ScriptInfo
): Array<{ x: number; y: number; width: number; start: number; end: number }> {
  const plainText = line.syllables.map((s) => s.text).join('');
  let totalWidth = plainText.length * style.fontSize * 0.56;
  let widths = line.syllables.map((s) => Math.max(8, s.text.length * style.fontSize * 0.56));

  if (typeof document !== 'undefined') {
    if (!measureCanvas) {
      measureCanvas = document.createElement('canvas');
    }
    const ctx = measureCanvas.getContext('2d');
    if (ctx) {
      const fontWeight = style.bold ? '700' : '400';
      const fontStyle = style.italic ? 'italic' : 'normal';
      ctx.font = `${fontStyle} ${fontWeight} ${style.fontSize}px "${style.fontName}", sans-serif`;
      widths = line.syllables.map((s) => {
        const w = ctx.measureText(s.text).width + Math.max(0, s.text.length - 1) * style.spacing;
        return Math.max(6, w * (style.scaleX / 100));
      });
      totalWidth = widths.reduce((sum, w) => sum + w, 0);
    }
  }

  const align = style.alignment;
  const isLeft = align === 1 || align === 4 || align === 7;
  const isRight = align === 3 || align === 6 || align === 9;
  const isTop = align >= 7;
  const isMiddle = align >= 4 && align <= 6;

  const anchorX =
    line.posX !== undefined
      ? line.posX
      : isLeft
      ? style.marginL || 64
      : isRight
      ? scriptInfo.playResX - (style.marginR || 64)
      : scriptInfo.playResX / 2;

  const anchorY =
    line.posY !== undefined
      ? line.posY
      : isTop
      ? (style.marginV || 60) + style.fontSize * 0.55
      : isMiddle
      ? scriptInfo.playResY / 2
      : scriptInfo.playResY - (style.marginV || 60) - style.fontSize * 0.45;

  let cursorX = isLeft ? anchorX : isRight ? anchorX - totalWidth : anchorX - totalWidth / 2;
  let cursorTime = line.start;

  return line.syllables.map((syl, idx) => {
    const w = widths[idx];
    const durSec = Math.max(0.01, syl.durationCs / 100);
    const centerX = cursorX + w / 2;
    const item = {
      x: centerX,
      y: anchorY,
      width: w,
      start: cursorTime,
      end: Math.min(line.end, cursorTime + durSec),
    };
    cursorX += w;
    cursorTime += durSec;
    return item;
  });
}

function pickParticleColor(
  config: ParticleConfig,
  style: ASSStyle,
  index: number
): string {
  switch (config.colorSource) {
    case 'primary':
      return style.primaryColor;
    case 'secondary':
      return style.secondaryColor;
    case 'outline':
      return style.outlineColor;
    case 'paletteCycle':
    default: {
      const list = config.paletteColors.length > 0 ? config.paletteColors : [style.primaryColor];
      return list[index % list.length];
    }
  }
}

export function generateParticleEvents(
  lines: DialogueLine[],
  styles: ASSStyle[],
  scriptInfo: ScriptInfo,
  config: ParticleConfig,
  selectedLineId?: string | null
): DialogueLine[] {
  if (!config.enabled || config.countPerSyllable <= 0) {
    return [];
  }

  const shapePath = getAssShapePath(config.shape);
  const styleMap = new Map(styles.map((s) => [s.name, s]));
  const defaultStyle = styles[0];
  if (!defaultStyle) return [];

  const targetLines = lines.filter((line) => {
    if (line.isParticle) return false;
    if (config.scope === 'selected' && selectedLineId) {
      return line.id === selectedLineId;
    }
    return true;
  });

  const particles: DialogueLine[] = [];
  const durationSec = Math.max(0.15, config.durationMs / 1000);
  const MAX_PARTICLES = 600;

  for (let lineIdx = 0; lineIdx < targetLines.length; lineIdx++) {
    const line = targetLines[lineIdx];
    const style = styleMap.get(line.style) ?? defaultStyle;
    const positions = measureLineSyllablePositions(line, style, scriptInfo);
    const rng = mulberry32(config.seed + lineIdx * 7919 + line.syllables.length * 131);

    if (config.trigger === 'line') {
      const totalParticles = Math.min(config.countPerSyllable * 4, 48);
      const minX = positions[0]?.x ?? scriptInfo.playResX / 2;
      const maxX = positions[positions.length - 1]?.x ?? minX;
      const centerY = positions[0]?.y ?? scriptInfo.playResY - 90;

      for (let i = 0; i < totalParticles && particles.length < MAX_PARTICLES; i++) {
        const startX = minX + (maxX - minX) * rng() + (rng() - 0.5) * config.spreadX;
        const startY = centerY + (rng() - 0.5) * config.spreadY;
        const endX = startX + config.driftX + (rng() - 0.5) * config.spreadX * 1.4;
        const endY = startY + config.driftY + config.gravity * 0.45 + (rng() - 0.5) * config.spreadY * 1.2;
        const start = line.start + rng() * Math.min(0.45, Math.max(0.05, line.end - line.start));
        const end = start + durationSec * (0.75 + rng() * 0.5);
        const scale = config.minSize + (config.maxSize - config.minSize) * rng();
        const rotStart = Math.round((rng() - 0.5) * 360);
        const rotEnd = Math.round(rotStart + config.spinDeg * (rng() > 0.5 ? 1 : -1));
        const hex = pickParticleColor(config, style, i + lineIdx);
        const colorTag = cssToAssInlineColor(hex);
        const rawText = `{\\an5\\move(${startX.toFixed(1)},${startY.toFixed(1)},${endX.toFixed(1)},${endY.toFixed(1)})\\bord${config.outlineWidth.toFixed(1)}\\shad0\\blur${config.blur.toFixed(1)}\\1c${colorTag}\\3c${colorTag}\\fad(${config.fadeInMs},${config.fadeOutMs})\\fscx${scale.toFixed(0)}\\fscy${scale.toFixed(0)}\\frz${rotStart}\\t(\\frz${rotEnd}\\fscx${(scale * 0.35).toFixed(0)}\\fscy${(scale * 0.35).toFixed(0)})\\p1}${shapePath}{\\p0}`;

        particles.push({
          id: `fx_${line.id}_l_${i}`,
          layer: config.layer,
          start,
          end,
          style: style.name,
          actor: 'FX',
          effect: 'koma-fx',
          marginL: 0,
          marginR: 0,
          marginV: 0,
          syllables: [],
          isParticle: true,
          rawText,
        });
      }
      continue;
    }

    // Per-syllable or sweep-edge emission
    for (let sIdx = 0; sIdx < positions.length; sIdx++) {
      const pos = positions[sIdx];
      const sylText = line.syllables[sIdx]?.text ?? '';
      if (!sylText.trim()) continue;

      const emitCount = Math.min(config.countPerSyllable, 16);
      for (let i = 0; i < emitCount && particles.length < MAX_PARTICLES; i++) {
        const isSweep = config.trigger === 'sweep';
        const frac = emitCount > 1 ? i / emitCount : 0.5;
        const startX = isSweep
          ? pos.x - pos.width / 2 + pos.width * frac + (rng() - 0.5) * (config.spreadX * 0.35)
          : pos.x + (rng() - 0.5) * Math.max(pos.width * 0.7, config.spreadX * 0.6);
        const startY = pos.y + (rng() - 0.5) * config.spreadY;

        const angle = rng() * Math.PI * 2;
        const radial = (0.35 + rng() * 0.65);
        const endX = startX + config.driftX + Math.cos(angle) * config.spreadX * radial;
        const endY = startY + config.driftY + config.gravity * 0.55 + Math.sin(angle) * config.spreadY * radial;

        const jitterStart = isSweep
          ? (pos.end - pos.start) * frac
          : rng() * Math.min(0.08, Math.max(0, pos.end - pos.start));
        const start = pos.start + jitterStart;
        const end = start + durationSec * (0.7 + rng() * 0.55);

        const scale = config.minSize + (config.maxSize - config.minSize) * rng();
        const peakScale = scale * 1.18;
        const endScale = scale * 0.28;
        const rotStart = Math.round((rng() - 0.5) * 180);
        const rotEnd = Math.round(rotStart + config.spinDeg * (rng() > 0.5 ? 1 : -1));
        const hex = pickParticleColor(config, style, sIdx + i);
        const colorTag = cssToAssInlineColor(hex);
        const durMs = Math.max(100, Math.round((end - start) * 1000));
        const midMs = Math.round(durMs * 0.25);

        const rawText = `{\\an5\\move(${startX.toFixed(1)},${startY.toFixed(1)},${endX.toFixed(1)},${endY.toFixed(1)})\\bord${config.outlineWidth.toFixed(1)}\\shad0\\blur${config.blur.toFixed(1)}\\1c${colorTag}\\3c${colorTag}\\fad(${config.fadeInMs},${config.fadeOutMs})\\fscx${(scale * 0.55).toFixed(0)}\\fscy${(scale * 0.55).toFixed(0)}\\frz${rotStart}\\t(0,${midMs},\\fscx${peakScale.toFixed(0)}\\fscy${peakScale.toFixed(0)})\\t(${midMs},${durMs},\\fscx${endScale.toFixed(0)}\\fscy${endScale.toFixed(0)}\\frz${rotEnd})\\p1}${shapePath}{\\p0}`;

        particles.push({
          id: `fx_${line.id}_${sIdx}_${i}`,
          layer: config.layer,
          start,
          end,
          style: style.name,
          actor: 'FX',
          effect: 'koma-fx',
          marginL: 0,
          marginR: 0,
          marginV: 0,
          syllables: [],
          isParticle: true,
          rawText,
        });
      }
    }
  }

  return particles;
}
