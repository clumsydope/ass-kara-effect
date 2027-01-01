/**
 * Color conversion helpers between CSS (#RRGGBB + opacity 0..1)
 * and ASS (&HAABBGGRR where AA=00 is opaque and AA=FF is transparent).
 */

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function normalizeHex(hex: string): string {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = clean[0] + clean[0];
    const g = clean[1] + clean[1];
    const b = clean[2] + clean[2];
    return `#${r}${g}${b}`.toUpperCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean}`.toUpperCase();
  }
  return '#FFFFFF';
}

export function cssToAssColor(hex: string, alpha = 1): string {
  const norm = normalizeHex(hex).slice(1);
  const r = norm.slice(0, 2);
  const g = norm.slice(2, 4);
  const b = norm.slice(4, 6);
  const assAlpha = Math.round((1 - clamp(alpha, 0, 1)) * 255)
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();
  return `&H${assAlpha}${b}${g}${r}`;
}

export function cssToAssInlineColor(hex: string): string {
  const norm = normalizeHex(hex).slice(1);
  const r = norm.slice(0, 2);
  const g = norm.slice(2, 4);
  const b = norm.slice(4, 6);
  return `&H${b}${g}${r}&`;
}

export function cssAlphaToAssInline(alpha: number): string {
  const assAlpha = Math.round((1 - clamp(alpha, 0, 1)) * 255)
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();
  return `&H${assAlpha}&`;
}

export function assToCssColor(assColor: string): { hex: string; alpha: number } {
  const clean = assColor.trim().replace(/^&H/i, '').replace(/&$/, '');
  const padded = clean.padStart(8, '0').slice(-8);
  const aByte = parseInt(padded.slice(0, 2), 16);
  const b = padded.slice(2, 4);
  const g = padded.slice(4, 6);
  const r = padded.slice(6, 8);
  const safeA = Number.isNaN(aByte) ? 0 : aByte;
  return {
    hex: `#${r}${g}${b}`.toUpperCase(),
    alpha: clamp(1 - safeA / 255, 0, 1),
  };
}

export function hexToRgba(hex: string, alpha = 1): string {
  const norm = normalizeHex(hex).slice(1);
  const r = parseInt(norm.slice(0, 2), 16);
  const g = parseInt(norm.slice(2, 4), 16);
  const b = parseInt(norm.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

export function rgbLuminance(hex: string): number {
  const norm = normalizeHex(hex).slice(1);
  const r = parseInt(norm.slice(0, 2), 16) / 255;
  const g = parseInt(norm.slice(2, 4), 16) / 255;
  const b = parseInt(norm.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
