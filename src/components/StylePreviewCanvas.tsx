import React, { useEffect, useRef, useState } from 'react';
import { ASSStyle } from '../types/ass';
import { hexToRgba } from '../lib/color';

interface StylePreviewCanvasProps {
  style: ASSStyle;
  sampleText?: string;
  height?: number;
}

export function StylePreviewCanvas({
  style,
  sampleText = 'Karaoke Style Aa',
  height = 112,
}: StylePreviewCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [width, setWidth] = useState(420);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setWidth(Math.max(180, Math.round(entry.contentRect.width)));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Subtle dark drafting backdrop so light & dark subtitle colors/outlines both read clearly
    ctx.fillStyle = '#1D1D1B';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = 'rgba(244, 241, 234, 0.08)';
    for (let gx = 12; gx < width; gx += 16) {
      for (let gy = 12; gy < height; gy += 16) {
        ctx.fillRect(gx, gy, 1.5, 1.5);
      }
    }

    const text = (sampleText || 'Karaoke Style Aa').trim() || 'Karaoke Style Aa';
    // Scale ASS 1080p-relative font size down cleanly to fit preview canvas height
    const scaleFactor = Math.min(0.62, (height * 0.56) / Math.max(24, style.fontSize));
    const drawFontSize = Math.max(16, Math.min(Math.round(height * 0.62), style.fontSize * 0.52));
    const fontWeight = style.bold ? 700 : 400;
    const fontStyle = style.italic ? 'italic' : 'normal';
    const fontSpec = `${fontStyle} ${fontWeight} ${drawFontSize}px "${style.fontName}", sans-serif`;

    ctx.font = fontSpec;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    const spacingPx = style.spacing * 0.52;
    const chars = Array.from(text);
    const charWidths = chars.map((ch) => ctx.measureText(ch).width);
    const rawTextWidth =
      charWidths.reduce((sum, w) => sum + w, 0) + Math.max(0, chars.length - 1) * spacingPx;

    // Auto-shrink slightly if the line is wider than the canvas container
    const fitScale = Math.min(1, (width - 36) / Math.max(1, rawTextWidth * (style.scaleX / 100)));
    const sx = (style.scaleX / 100) * fitScale;
    const sy = (style.scaleY / 100) * fitScale;

    const drawTextRun = (method: 'fill' | 'stroke') => {
      let cursorX = -rawTextWidth / 2;
      for (let i = 0; i < chars.length; i++) {
        if (method === 'stroke') {
          ctx.strokeText(chars[i], cursorX, 0);
        } else {
          ctx.fillText(chars[i], cursorX, 0);
        }
        cursorX += charWidths[i] + spacingPx;
      }
    };

    const drawDecorations = (color: string) => {
      if (!style.underline && !style.strikeOut) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.5, drawFontSize * 0.065);
      if (style.underline) {
        const uy = drawFontSize * 0.42;
        ctx.beginPath();
        ctx.moveTo(-rawTextWidth / 2, uy);
        ctx.lineTo(rawTextWidth / 2, uy);
        ctx.stroke();
      }
      if (style.strikeOut) {
        ctx.beginPath();
        ctx.moveTo(-rawTextWidth / 2, 0);
        ctx.lineTo(rawTextWidth / 2, 0);
        ctx.stroke();
      }
      ctx.restore();
    };

    ctx.save();
    ctx.translate(width / 2, height / 2);
    if (style.angle !== 0) {
      ctx.rotate((-style.angle * Math.PI) / 180);
    }
    if (style.skewX !== 0) {
      ctx.transform(1, 0, Math.tan((style.skewX * Math.PI) / 180), 1, 0, 0);
    }
    ctx.scale(sx, sy);

    const outlinePx = Math.max(0, style.outline * scaleFactor * 1.4);
    const shadowPx = Math.max(0, style.shadow * scaleFactor * 1.4);
    const blurPx = Math.max(0, style.blur * 0.8);

    // BorderStyle 3 = Opaque box
    if (style.borderStyle === 3) {
      const padX = Math.max(8, outlinePx + 6);
      const padY = Math.max(6, outlinePx + 3);
      ctx.save();
      if (blurPx > 0) ctx.filter = `blur(${blurPx.toFixed(1)}px)`;
      if (shadowPx > 0) {
        ctx.fillStyle = hexToRgba(style.backColor, style.backAlpha);
        ctx.fillRect(
          -rawTextWidth / 2 - padX + shadowPx,
          -drawFontSize / 2 - padY + shadowPx,
          rawTextWidth + padX * 2,
          drawFontSize + padY * 2
        );
      }
      ctx.fillStyle = hexToRgba(style.outlineColor, style.outlineAlpha);
      ctx.fillRect(
        -rawTextWidth / 2 - padX,
        -drawFontSize / 2 - padY,
        rawTextWidth + padX * 2,
        drawFontSize + padY * 2
      );
      ctx.restore();
    } else {
      // BorderStyle 1 = Drop shadow + Stroke outline
      if (shadowPx > 0) {
        ctx.save();
        ctx.translate(shadowPx, shadowPx);
        if (blurPx > 0) ctx.filter = `blur(${blurPx.toFixed(1)}px)`;
        ctx.fillStyle = hexToRgba(style.backColor, style.backAlpha);
        ctx.strokeStyle = hexToRgba(style.backColor, style.backAlpha);
        ctx.lineJoin = 'round';
        ctx.lineWidth = outlinePx * 2;
        if (outlinePx > 0) drawTextRun('stroke');
        drawTextRun('fill');
        ctx.restore();
      }
      if (outlinePx > 0) {
        ctx.save();
        if (blurPx > 0) ctx.filter = `blur(${blurPx.toFixed(1)}px)`;
        ctx.strokeStyle = hexToRgba(style.outlineColor, style.outlineAlpha);
        ctx.lineJoin = 'round';
        ctx.lineWidth = outlinePx * 2;
        drawTextRun('stroke');
        ctx.restore();
      }
    }

    // Karaoke split fill: left half Primary (sung), right half Secondary (unsung)
    const primaryRgba = hexToRgba(style.primaryColor, style.primaryAlpha);
    const secondaryRgba = hexToRgba(style.secondaryColor, style.secondaryAlpha);

    ctx.save();
    ctx.beginPath();
    ctx.rect(-rawTextWidth / 2 - 20, -drawFontSize - 20, rawTextWidth / 2 + 20, drawFontSize * 2 + 40);
    ctx.clip();
    ctx.fillStyle = primaryRgba;
    drawTextRun('fill');
    drawDecorations(primaryRgba);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, -drawFontSize - 20, rawTextWidth / 2 + 20, drawFontSize * 2 + 40);
    ctx.clip();
    ctx.fillStyle = secondaryRgba;
    drawTextRun('fill');
    drawDecorations(secondaryRgba);
    ctx.restore();

    ctx.restore();
  }, [style, sampleText, width, height]);

  return (
    <div
      ref={containerRef}
      className="relative w-full border-2 border-[#141413] overflow-hidden bg-[#1D1D1B]"
      style={{ height: `${height}px` }}
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
      <div className="pointer-events-none absolute bottom-1.5 right-2 flex items-center gap-2 text-[9px] font-mono uppercase tracking-wider text-[#F4F1EA]/70">
        <span>Sung</span>
        <span aria-hidden="true">/</span>
        <span>Unsung</span>
      </div>
    </div>
  );
}
