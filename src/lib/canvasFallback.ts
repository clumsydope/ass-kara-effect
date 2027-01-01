import { ASSProject, ASSStyle, DialogueLine } from '../types/ass';
import { assToCssColor, hexToRgba } from './color';

function drawAssPath(ctx: CanvasRenderingContext2D, pathStr: string): void {
  const tokens = pathStr.trim().split(/\s+/);
  let i = 0;
  ctx.beginPath();
  while (i < tokens.length) {
    const cmd = tokens[i];
    if (cmd === 'm' && i + 2 < tokens.length) {
      ctx.moveTo(parseFloat(tokens[i + 1]), parseFloat(tokens[i + 2]));
      i += 3;
    } else if (cmd === 'l' && i + 2 < tokens.length) {
      ctx.lineTo(parseFloat(tokens[i + 1]), parseFloat(tokens[i + 2]));
      i += 3;
    } else if (cmd === 'b' && i + 6 < tokens.length) {
      ctx.bezierCurveTo(
        parseFloat(tokens[i + 1]),
        parseFloat(tokens[i + 2]),
        parseFloat(tokens[i + 3]),
        parseFloat(tokens[i + 4]),
        parseFloat(tokens[i + 5]),
        parseFloat(tokens[i + 6])
      );
      i += 7;
    } else {
      i += 1;
    }
  }
  ctx.closePath();
}

function drawParticleEvent(
  ctx: CanvasRenderingContext2D,
  ev: DialogueLine,
  currentTime: number
): void {
  const raw = ev.rawText;
  if (!raw) return;

  const dur = Math.max(0.01, ev.end - ev.start);
  const elapsed = currentTime - ev.start;
  const p = Math.max(0, Math.min(1, elapsed / dur));

  const moveMatch = raw.match(/\\move\(([^)]+)\)/i);
  const posMatch = raw.match(/\\pos\(([^)]+)\)/i);
  let x = 0;
  let y = 0;

  if (moveMatch) {
    const nums = moveMatch[1].split(',').map((v) => parseFloat(v.trim()));
    if (nums.length >= 4) {
      x = nums[0] + (nums[2] - nums[0]) * p;
      y = nums[1] + (nums[3] - nums[1]) * p;
    }
  } else if (posMatch) {
    const nums = posMatch[1].split(',').map((v) => parseFloat(v.trim()));
    if (nums.length >= 2) {
      x = nums[0];
      y = nums[1];
    }
  }

  let alpha = 1;
  const fadMatch = raw.match(/\\fad\((\d+),(\d+)\)/i);
  if (fadMatch) {
    const fadeIn = parseInt(fadMatch[1], 10) / 1000;
    const fadeOut = parseInt(fadMatch[2], 10) / 1000;
    if (fadeIn > 0 && elapsed < fadeIn) alpha *= elapsed / fadeIn;
    const rem = ev.end - currentTime;
    if (fadeOut > 0 && rem < fadeOut) alpha *= Math.max(0, rem / fadeOut);
  }

  let scale = 1;
  const fscxMatch = raw.match(/\\fscx([\d.]+)/i);
  if (fscxMatch) scale = parseFloat(fscxMatch[1]) / 100;

  let frz = 0;
  const frzMatch = raw.match(/\\frz(-?[\d.]+)/i);
  if (frzMatch) frz = parseFloat(frzMatch[1]);

  // Animate simple \t transforms for fallback parity
  const tMatches = [...raw.matchAll(/\\t\((?:(\d+),(\d+),)?([^)]+)\)/gi)];
  for (const tm of tMatches) {
    const t0 = tm[1] ? parseInt(tm[1], 10) / 1000 : 0;
    const t1 = tm[2] ? parseInt(tm[2], 10) / 1000 : dur;
    const tp = Math.max(0, Math.min(1, (elapsed - t0) / Math.max(0.001, t1 - t0)));
    const inner = tm[3];
    const targetScaleM = inner.match(/\\fscx([\d.]+)/i);
    if (targetScaleM) {
      const targetScale = parseFloat(targetScaleM[1]) / 100;
      scale = scale + (targetScale - scale) * tp;
    }
    const targetFrzM = inner.match(/\\frz(-?[\d.]+)/i);
    if (targetFrzM) {
      const targetFrz = parseFloat(targetFrzM[1]);
      frz = frz + (targetFrz - frz) * tp;
    }
  }

  const colorMatch = raw.match(/\\1c(&H[0-9A-Fa-f]+&)/i);
  const fillColor = colorMatch ? assToCssColor(colorMatch[1]).hex : '#34D399';
  const blurMatch = raw.match(/\\blur([\d.]+)/i);
  const blur = blurMatch ? parseFloat(blurMatch[1]) : 0;
  const bordMatch = raw.match(/\\bord([\d.]+)/i);
  const bord = bordMatch ? parseFloat(bordMatch[1]) : 0;

  const pathMatch = raw.match(/\\p1\}([^\{]+)/);
  if (!pathMatch) return;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((frz * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  if (blur > 0.1) {
    ctx.shadowColor = fillColor;
    ctx.shadowBlur = blur * 4;
  }
  drawAssPath(ctx, pathMatch[1]);
  ctx.fillStyle = fillColor;
  ctx.fill();
  if (bord > 0) {
    ctx.lineWidth = bord;
    ctx.strokeStyle = fillColor;
    ctx.stroke();
  }
  ctx.restore();
}

function drawKaraokeLine(
  ctx: CanvasRenderingContext2D,
  line: DialogueLine,
  style: ASSStyle,
  project: ASSProject,
  currentTime: number
): void {
  const fontWeight = style.bold ? '700' : '400';
  const fontStyle = style.italic ? 'italic' : 'normal';
  ctx.font = `${fontStyle} ${fontWeight} ${style.fontSize}px "${style.fontName}", sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const widths = line.syllables.map((s) => {
    const base = ctx.measureText(s.text).width + Math.max(0, s.text.length - 1) * style.spacing;
    return base;
  });
  const totalWidth = widths.reduce((a, b) => a + b, 0);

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
      ? project.scriptInfo.playResX - (style.marginR || 64)
      : project.scriptInfo.playResX / 2;

  const anchorY =
    line.posY !== undefined
      ? line.posY
      : isTop
      ? (style.marginV || 60) + style.fontSize * 0.55
      : isMiddle
      ? project.scriptInfo.playResY / 2
      : project.scriptInfo.playResY - (style.marginV || 60) - style.fontSize * 0.45;

  const primary = hexToRgba(style.primaryColor, style.primaryAlpha);
  const secondary = hexToRgba(style.secondaryColor, style.secondaryAlpha);
  const outline = hexToRgba(style.outlineColor, style.outlineAlpha);
  const back = hexToRgba(style.backColor, style.backAlpha);

  ctx.save();
  ctx.translate(anchorX, anchorY);
  if (style.angle !== 0) {
    ctx.rotate((-style.angle * Math.PI) / 180);
  }
  ctx.transform(style.scaleX / 100, 0, Math.tan((-style.skewX * Math.PI) / 180), style.scaleY / 100, 0, 0);

  const startX = isLeft ? 0 : isRight ? -totalWidth : -totalWidth / 2;

  // Opaque box mode (BorderStyle === 3)
  if (style.borderStyle === 3) {
    const padX = Math.max(10, style.outline * 2.2);
    const padY = Math.max(8, style.outline * 1.6);
    ctx.fillStyle = back;
    ctx.fillRect(
      startX - padX,
      -style.fontSize * 0.55 - padY,
      totalWidth + padX * 2,
      style.fontSize * 1.1 + padY * 2
    );
  }

  let cursorX = startX;
  let sylCursor = line.start;

  for (let i = 0; i < line.syllables.length; i++) {
    const syl = line.syllables[i];
    const w = widths[i];
    const durSec = Math.max(0.01, syl.durationCs / 100);
    const progress =
      currentTime <= sylCursor ? 0 : currentTime >= sylCursor + durSec ? 1 : (currentTime - sylCursor) / durSec;

    // Shadow pass
    if (style.shadow > 0 && style.borderStyle !== 3) {
      ctx.save();
      ctx.fillStyle = back;
      if (style.blur > 0) {
        ctx.shadowColor = back;
        ctx.shadowBlur = style.blur * 2.2;
      }
      ctx.fillText(syl.text, cursorX + style.shadow, style.shadow);
      ctx.restore();
    }

    // Outline pass
    if (style.outline > 0 && style.borderStyle !== 3) {
      ctx.save();
      ctx.lineWidth = style.outline * 2;
      ctx.strokeStyle = syl.mode === 'ko' && progress > 0 && progress < 1 ? primary : outline;
      if (style.blur > 0) {
        ctx.shadowColor = outline;
        ctx.shadowBlur = style.blur * 2.4;
      }
      ctx.strokeText(syl.text, cursorX, 0);
      ctx.restore();
    }

    // Unsung secondary base pass
    ctx.fillStyle = syl.mode === 'k' && progress >= 1 ? primary : secondary;
    ctx.fillText(syl.text, cursorX, 0);

    // Active karaoke fill sweep (\kf) or instant cut (\k / \ko)
    if (syl.mode === 'kf' && progress > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(cursorX - 2, -style.fontSize * 0.85, w * progress + 2, style.fontSize * 1.7);
      ctx.clip();
      ctx.fillStyle = primary;
      ctx.fillText(syl.text, cursorX, 0);
      ctx.restore();
    } else if (syl.mode === 'ko' && progress >= 1) {
      ctx.fillStyle = primary;
      ctx.fillText(syl.text, cursorX, 0);
    }

    cursorX += w;
    sylCursor += durSec;
  }

  ctx.restore();
}

export function renderFallbackAssFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  project: ASSProject,
  particleEvents: DialogueLine[],
  currentTime: number
): void {
  ctx.clearRect(0, 0, width, height);
  const scaleX = width / project.scriptInfo.playResX;
  const scaleY = height / project.scriptInfo.playResY;

  ctx.save();
  ctx.scale(scaleX, scaleY);

  const styleMap = new Map(project.styles.map((s) => [s.name, s]));
  const defaultStyle = project.styles[0];
  if (!defaultStyle) {
    ctx.restore();
    return;
  }

  const activeParticles = particleEvents.filter(
    (p) => currentTime >= p.start && currentTime <= p.end
  );
  const activeLines = project.lines.filter(
    (l) => !l.isParticle && currentTime >= l.start && currentTime <= l.end
  );

  // Respect layer ordering: lower layers first
  const combined = [...activeParticles, ...activeLines].sort((a, b) => a.layer - b.layer);

  for (const ev of combined) {
    if (ev.isParticle) {
      drawParticleEvent(ctx, ev, currentTime);
    } else {
      const style = styleMap.get(ev.style) ?? defaultStyle;
      drawKaraokeLine(ctx, ev, style, project, currentTime);
    }
  }

  ctx.restore();
}
