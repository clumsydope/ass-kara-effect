import { useEffect, useRef } from 'react';
import { formatDisplayTimecode } from '../lib/ass';

interface SmpteCanvasProps {
  width: number;
  height: number;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
}

/**
 * Renders authentic broadcast SMPTE RP 219 color bars directly on an HTML5 canvas.
 * Includes subtle moving phase bar so playback timing is unmistakable before a video is loaded.
 */
export function SmpteCanvas({
  width,
  height,
  currentTime,
  duration,
  isPlaying,
}: SmpteCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = Math.max(320, width);
    const h = Math.max(180, height);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    // Row heights following classic SMPTE ratio (67% / 8% / 25%)
    const row1H = Math.floor(h * 0.67);
    const row2H = Math.floor(h * 0.08);
    const row3Y = row1H + row2H;
    const row3H = h - row3Y;

    // 7 primary 75% intensity bars
    const topBars = [
      '#C0C0C0', // 75% White (Gray)
      '#C0C000', // Yellow
      '#00C0C0', // Cyan
      '#00C000', // Green
      '#C000C0', // Magenta
      '#C00000', // Red
      '#0000C0', // Blue
    ];

    const barW = w / 7;
    topBars.forEach((color, idx) => {
      ctx.fillStyle = color;
      ctx.fillRect(Math.floor(idx * barW), 0, Math.ceil(barW) + 1, row1H);
    });

    // Middle castellations (reverse chroma / black / gray / white)
    const midBars = [
      '#0000C0', // Blue
      '#131313', // Black
      '#C000C0', // Magenta
      '#131313', // Black
      '#00C0C0', // Cyan
      '#131313', // Black
      '#C0C0C0', // Gray
    ];
    midBars.forEach((color, idx) => {
      ctx.fillStyle = color;
      ctx.fillRect(Math.floor(idx * barW), row1H, Math.ceil(barW) + 1, row2H);
    });

    // Bottom PLUGE section
    const segW = w / 6;
    ctx.fillStyle = '#00214C'; // -I
    ctx.fillRect(0, row3Y, Math.ceil(segW) + 1, row3H);

    ctx.fillStyle = '#FFFFFF'; // 100% White
    ctx.fillRect(Math.floor(segW), row3Y, Math.ceil(segW) + 1, row3H);

    ctx.fillStyle = '#32006A'; // +Q
    ctx.fillRect(Math.floor(segW * 2), row3Y, Math.ceil(segW) + 1, row3H);

    ctx.fillStyle = '#131313'; // Black
    ctx.fillRect(Math.floor(segW * 3), row3Y, Math.ceil(segW * 2) + 1, row3H);

    // PLUGE sub-bars inside 5th slot
    const plugeX = w * (4 / 6);
    const plugeW = (w / 6) / 3;
    ctx.fillStyle = '#090909'; // super-black
    ctx.fillRect(Math.floor(plugeX), row3Y, Math.ceil(plugeW) + 1, row3H);
    ctx.fillStyle = '#131313'; // normal black
    ctx.fillRect(Math.floor(plugeX + plugeW), row3Y, Math.ceil(plugeW) + 1, row3H);
    ctx.fillStyle = '#1D1D1D'; // slightly lighter gray
    ctx.fillRect(Math.floor(plugeX + plugeW * 2), row3Y, Math.ceil(plugeW) + 1, row3H);

    // Final black bar
    ctx.fillStyle = '#131313';
    ctx.fillRect(Math.floor(segW * 5), row3Y, w - Math.floor(segW * 5), row3H);

    // Subtle broadcast dimming vignette so karaoke text & particles stand out clearly
    const scrim = ctx.createLinearGradient(0, row1H * 0.65, 0, h);
    scrim.addColorStop(0, 'rgba(9, 13, 22, 0.08)');
    scrim.addColorStop(0.55, 'rgba(9, 13, 22, 0.25)');
    scrim.addColorStop(1, 'rgba(9, 13, 22, 0.42)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, w, h);

    // Moving vertical phase sweep line synced to currentTime
    const progress = duration > 0 ? (currentTime % duration) / duration : 0;
    const sweepX = Math.floor(progress * w);
    ctx.fillStyle = isPlaying ? 'rgba(234, 179, 8, 0.85)' : 'rgba(255, 255, 255, 0.28)';
    ctx.fillRect(sweepX, 0, Math.max(2, Math.round(w / 480)), h);

    // Center broadcast slate badge with live timecode
    const boxW = Math.min(340, w * 0.36);
    const boxH = Math.max(46, Math.min(72, h * 0.13));
    const boxX = (w - boxW) / 2;
    const boxY = Math.round(h * 0.14);

    ctx.fillStyle = '#141413';
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.strokeStyle = '#EAB308';
    ctx.lineWidth = Math.max(2, Math.round(w / 640));
    ctx.strokeRect(boxX, boxY, boxW, boxH);

    ctx.fillStyle = '#EAE5DA';
    ctx.font = `600 ${Math.max(9, Math.round(boxH * 0.18))}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SMPTE 16:9  ·  1920×1080 TEST BAR', w / 2, boxY + boxH * 0.32);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `600 ${Math.max(13, Math.round(boxH * 0.34))}px "JetBrains Mono", monospace`;
    ctx.fillText(formatDisplayTimecode(currentTime), w / 2, boxY + boxH * 0.69);
  }, [width, height, currentTime, duration, isPlaying]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 h-full w-full block select-none pointer-events-none"
      aria-label="SMPTE broadcast color bars test pattern"
    />
  );
}
