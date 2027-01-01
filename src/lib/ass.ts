import {
  Alignment,
  ASSProject,
  ASSStyle,
  DialogueLine,
  KaraokeMode,
  ScriptInfo,
  Syllable,
} from '../types/ass';
import { assToCssColor, clamp, cssToAssColor } from './color';

export function formatAssTime(sec: number): string {
  const safe = Math.max(0, sec);
  const totalCs = Math.round(safe * 100);
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function formatDisplayTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const totalCs = Math.floor(safe * 100);
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function parseAssTime(str: string): number {
  const m = str.trim().match(/^(\d+):(\d{2}):(\d{2})(?:\.(\d{1,3}))?$/);
  if (!m) return 0;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const s = parseInt(m[3], 10);
  const fracRaw = m[4] ?? '0';
  const frac = parseInt(fracRaw.padEnd(2, '0').slice(0, 2), 10) / 100;
  return h * 3600 + min * 60 + s + frac;
}

export function makeId(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function getPlainTextFromLine(line: DialogueLine): string {
  if (line.syllables.length > 0) {
    return line.syllables.map((s) => s.text).join('');
  }
  return (line.rawText ?? '').replace(/\{[^}]*\}/g, '');
}

/**
 * Splits text into syllables using explicit `/` delimiter or spaces as word chunks,
 * distributing total centiseconds proportionally by visible character length.
 */
export function buildSyllablesFromText(
  text: string,
  durationSec: number,
  mode: KaraokeMode = 'kf'
): Syllable[] {
  const totalCs = Math.max(10, Math.round(durationSec * 100));
  const raw = text.length > 0 ? text : 'Line';

  let chunks: string[] = [];
  if (raw.includes('/')) {
    chunks = raw.split('/').filter((c) => c.length > 0);
  } else {
    // Keep trailing spaces attached to each word so spacing renders identically in libass
    const matched = raw.match(/\S+\s*|\s+/g);
    chunks = matched && matched.length > 0 ? matched : [raw];
  }

  const weights = chunks.map((c) => Math.max(1, c.trim().length || 1));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  let assigned = 0;

  return chunks.map((chunk, idx) => {
    let cs = Math.max(5, Math.round((weights[idx] / totalWeight) * totalCs));
    if (idx === chunks.length - 1) {
      cs = Math.max(5, totalCs - assigned);
    }
    assigned += cs;
    return {
      id: makeId('syl'),
      text: chunk,
      durationCs: cs,
      mode,
    };
  });
}

export function normalizeSyllablesToLineDuration(line: DialogueLine): DialogueLine {
  const targetCs = Math.max(10, Math.round((line.end - line.start) * 100));
  if (line.syllables.length === 0) return line;
  const currentTotal = line.syllables.reduce((acc, s) => acc + Math.max(1, s.durationCs), 0);
  if (currentTotal === targetCs) return line;
  let running = 0;
  const scaled = line.syllables.map((s, idx) => {
    let nextCs = Math.max(1, Math.round((Math.max(1, s.durationCs) / currentTotal) * targetCs));
    if (idx === line.syllables.length - 1) {
      nextCs = Math.max(1, targetCs - running);
    }
    running += nextCs;
    return { ...s, durationCs: nextCs };
  });
  return { ...line, syllables: scaled };
}

export function distributeSyllablesEvenly(syllables: Syllable[], durationSec: number): Syllable[] {
  const totalCs = Math.max(syllables.length, Math.round(durationSec * 100));
  const base = Math.floor(totalCs / syllables.length);
  const rem = totalCs - base * syllables.length;
  return syllables.map((s, i) => ({
    ...s,
    durationCs: Math.max(1, base + (i < rem ? 1 : 0)),
  }));
}

export function compileLineText(line: DialogueLine, style?: ASSStyle): string {
  if (line.isParticle && line.rawText) {
    return line.rawText;
  }

  const tags: string[] = [];
  if (line.posX !== undefined && line.posY !== undefined) {
    tags.push(`\\pos(${Math.round(line.posX)},${Math.round(line.posY)})`);
  }
  if (style) {
    if (style.blur > 0) {
      tags.push(`\\blur${style.blur.toFixed(1)}`);
    }
    if (style.skewX !== 0) {
      tags.push(`\\fax${(style.skewX / 45).toFixed(2)}`);
    }
  }
  if (line.extraTags) {
    tags.push(line.extraTags);
  }

  const prefix = tags.length > 0 ? `{${tags.join('')}}` : '';
  if (line.syllables.length === 0) {
    return `${prefix}${line.rawText ?? ''}`;
  }

  const body = line.syllables
    .map((s) => {
      const kTag = s.mode === 'k' ? '\\k' : s.mode === 'ko' ? '\\ko' : '\\kf';
      const cs = Math.max(1, Math.round(s.durationCs));
      return `{${kTag}${cs}}${s.text}`;
    })
    .join('');

  return `${prefix}${body}`;
}

export function compileAssScript(
  scriptInfo: ScriptInfo,
  styles: ASSStyle[],
  dialogueLines: DialogueLine[],
  particleLines: DialogueLine[] = []
): string {
  const styleMap = new Map(styles.map((s) => [s.name, s]));

  const headerLines = [
    '[Script Info]',
    `; Script generated by Koma ASS Studio`,
    `Title: ${scriptInfo.title || 'Untitled Karaoke'}`,
    'ScriptType: v4.00+',
    `WrapStyle: ${scriptInfo.wrapStyle}`,
    `ScaledBorderAndShadow: ${scriptInfo.scaledBorderAndShadow ? 'yes' : 'no'}`,
    'YCbCr Matrix: TV.709',
    `PlayResX: ${Math.round(scriptInfo.playResX)}`,
    `PlayResY: ${Math.round(scriptInfo.playResY)}`,
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
  ];

  for (const s of styles) {
    headerLines.push(
      `Style: ${s.name.replace(/,/g, '_')},${s.fontName},${Math.round(s.fontSize)},` +
        `${cssToAssColor(s.primaryColor, s.primaryAlpha)},` +
        `${cssToAssColor(s.secondaryColor, s.secondaryAlpha)},` +
        `${cssToAssColor(s.outlineColor, s.outlineAlpha)},` +
        `${cssToAssColor(s.backColor, s.backAlpha)},` +
        `${s.bold ? -1 : 0},${s.italic ? -1 : 0},${s.underline ? -1 : 0},${s.strikeOut ? -1 : 0},` +
        `${s.scaleX},${s.scaleY},${s.spacing},${s.angle},${s.borderStyle},` +
        `${s.outline.toFixed(1)},${s.shadow.toFixed(1)},${s.alignment},` +
        `${Math.round(s.marginL)},${Math.round(s.marginR)},${Math.round(s.marginV)},${s.encoding}`
    );
  }

  headerLines.push(
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'
  );

  const allEvents = [...particleLines, ...dialogueLines].sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    return a.layer - b.layer;
  });

  for (const ev of allEvents) {
    const style = styleMap.get(ev.style);
    const compiledText = compileLineText(ev, style);
    headerLines.push(
      `Dialogue: ${ev.layer},${formatAssTime(ev.start)},${formatAssTime(ev.end)},` +
        `${ev.style},${ev.actor || ''},${ev.marginL},${ev.marginR},${ev.marginV},` +
        `${ev.effect || ''},${compiledText}`
    );
  }

  return headerLines.join('\n') + '\n';
}

function splitAssCsv(line: string, maxParts: number): string[] {
  const result: string[] = [];
  let cursor = 0;
  for (let i = 0; i < maxParts - 1; i++) {
    const idx = line.indexOf(',', cursor);
    if (idx === -1) break;
    result.push(line.slice(cursor, idx));
    cursor = idx + 1;
  }
  result.push(line.slice(cursor));
  return result;
}

function parseDialogueSyllables(
  text: string,
  durationSec: number
): { syllables: Syllable[]; posX?: number; posY?: number; extraTags?: string } {
  let posX: number | undefined;
  let posY: number | undefined;

  const posMatch = text.match(/\\pos\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)/i);
  if (posMatch) {
    posX = parseFloat(posMatch[1]);
    posY = parseFloat(posMatch[2]);
  }

  // Parse \k / \kf / \ko / \K karaoke segments
  const tokenRegex = /\{([^}]*)\}|([^{]+)/g;
  const syllables: Syllable[] = [];
  let currentMode: KaraokeMode = 'kf';
  let currentCs = 0;
  let hasKaraokeTag = false;
  let extraTags = '';

  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(text)) !== null) {
    if (match[1] !== undefined) {
      const tagBlock = match[1];
      const kMatch = tagBlock.match(/\\(kf|ko|k|K)(\d+)/);
      if (kMatch) {
        hasKaraokeTag = true;
        const rawTag = kMatch[1];
        currentMode = rawTag === 'k' ? 'k' : rawTag === 'ko' ? 'ko' : 'kf';
        currentCs = Math.max(1, parseInt(kMatch[2], 10));
      } else {
        const cleaned = tagBlock
          .replace(/\\pos\([^)]*\)/gi, '')
          .replace(/\\blur[\d.]+/gi, '')
          .replace(/\\fax-?[\d.]+/gi, '')
          .trim();
        if (cleaned) extraTags += cleaned;
      }
    } else if (match[2] !== undefined && match[2].length > 0) {
      const chunkText = match[2].replace(/\\N/g, ' ');
      if (hasKaraokeTag) {
        syllables.push({
          id: makeId('syl'),
          text: chunkText,
          durationCs: currentCs || 25,
          mode: currentMode,
        });
      } else {
        syllables.push({
          id: makeId('syl'),
          text: chunkText,
          durationCs: 0,
          mode: 'kf',
        });
      }
    }
  }

  if (!hasKaraokeTag) {
    const plain = text.replace(/\{[^}]*\}/g, '').replace(/\\N/g, ' ').trim();
    return {
      syllables: buildSyllablesFromText(plain || 'Line', durationSec, 'kf'),
      posX,
      posY,
      extraTags: extraTags || undefined,
    };
  }

  return {
    syllables: syllables.length > 0 ? syllables : buildSyllablesFromText('Line', durationSec, 'kf'),
    posX,
    posY,
    extraTags: extraTags || undefined,
  };
}

export function parseAssScript(raw: string, fallbackProject: ASSProject): ASSProject {
  const lines = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  let section = '';

  const scriptInfo: ScriptInfo = { ...fallbackProject.scriptInfo };
  const styles: ASSStyle[] = [];
  const dialogueLines: DialogueLine[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith(';')) continue;
    if (line.startsWith('[') && line.endsWith(']')) {
      section = line.toLowerCase();
      continue;
    }

    if (section === '[script info]') {
      const sep = line.indexOf(':');
      if (sep === -1) continue;
      const key = line.slice(0, sep).trim().toLowerCase();
      const val = line.slice(sep + 1).trim();
      if (key === 'title') scriptInfo.title = val;
      if (key === 'playresx') scriptInfo.playResX = Math.max(320, parseInt(val, 10) || 1920);
      if (key === 'playresy') scriptInfo.playResY = Math.max(240, parseInt(val, 10) || 1080);
      if (key === 'wrapstyle') {
        const ws = clamp(parseInt(val, 10) || 0, 0, 3) as 0 | 1 | 2 | 3;
        scriptInfo.wrapStyle = ws;
      }
      if (key === 'scaledborderandshadow') {
        scriptInfo.scaledBorderAndShadow = val.toLowerCase() === 'yes';
      }
    } else if (section === '[v4+ styles]' && line.startsWith('Style:')) {
      const parts = splitAssCsv(line.slice(6).trim(), 23);
      if (parts.length < 23) continue;
      const primary = assToCssColor(parts[3]);
      const secondary = assToCssColor(parts[4]);
      const outlineC = assToCssColor(parts[5]);
      const back = assToCssColor(parts[6]);
      styles.push({
        name: parts[0].trim() || 'Default',
        fontName: parts[1].trim() || 'Plus Jakarta Sans',
        fontSize: Math.max(8, parseFloat(parts[2]) || 64),
        primaryColor: primary.hex,
        primaryAlpha: primary.alpha,
        secondaryColor: secondary.hex,
        secondaryAlpha: secondary.alpha,
        outlineColor: outlineC.hex,
        outlineAlpha: outlineC.alpha,
        backColor: back.hex,
        backAlpha: back.alpha,
        bold: parts[7].trim() !== '0',
        italic: parts[8].trim() !== '0',
        underline: parts[9].trim() !== '0',
        strikeOut: parts[10].trim() !== '0',
        scaleX: parseFloat(parts[11]) || 100,
        scaleY: parseFloat(parts[12]) || 100,
        spacing: parseFloat(parts[13]) || 0,
        angle: parseFloat(parts[14]) || 0,
        borderStyle: parseInt(parts[15], 10) === 3 ? 3 : 1,
        outline: Math.max(0, parseFloat(parts[16]) || 0),
        shadow: Math.max(0, parseFloat(parts[17]) || 0),
        blur: 0,
        skewX: 0,
        alignment: clamp(parseInt(parts[18], 10) || 2, 1, 9) as Alignment,
        marginL: parseInt(parts[19], 10) || 0,
        marginR: parseInt(parts[20], 10) || 0,
        marginV: parseInt(parts[21], 10) || 0,
        encoding: parseInt(parts[22], 10) || 1,
      });
    } else if (section === '[events]' && line.startsWith('Dialogue:')) {
      const parts = splitAssCsv(line.slice(9).trim(), 10);
      if (parts.length < 10) continue;
      const effect = parts[8].trim();
      // Skip generated particle layer on import so they regenerate cleanly from config
      if (effect === 'koma-fx') continue;

      const start = parseAssTime(parts[1]);
      const end = Math.max(start + 0.1, parseAssTime(parts[2]));
      const text = parts[9];
      const parsed = parseDialogueSyllables(text, end - start);

      dialogueLines.push({
        id: makeId('line'),
        layer: parseInt(parts[0], 10) || 0,
        start,
        end,
        style: parts[3].trim() || (styles[0]?.name ?? 'Default'),
        actor: parts[4].trim(),
        marginL: parseInt(parts[5], 10) || 0,
        marginR: parseInt(parts[6], 10) || 0,
        marginV: parseInt(parts[7], 10) || 0,
        effect,
        posX: parsed.posX,
        posY: parsed.posY,
        syllables: parsed.syllables,
        extraTags: parsed.extraTags,
      });
    }
  }

  const finalStyles = styles.length > 0 ? styles : fallbackProject.styles;
  const maxEnd = dialogueLines.reduce((m, l) => Math.max(m, l.end), 0);

  return {
    ...fallbackProject,
    scriptInfo,
    styles: finalStyles,
    activeStyleName: finalStyles[0].name,
    lines: dialogueLines.length > 0 ? dialogueLines : fallbackProject.lines,
    duration: Math.max(16, Math.ceil(maxEnd + 2)),
    updatedAt: Date.now(),
  };
}
