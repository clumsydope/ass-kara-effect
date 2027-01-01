import React, { useEffect, useMemo, useRef, useState } from 'react';
import JASSUB from 'jassub';
import workerUrl from 'jassub/dist/worker/worker.js?worker&url';
import wasmUrl from 'jassub/dist/wasm/jassub-worker.wasm?url';
import wasmWorkerUrl from 'jassub/dist/wasm/jassub-worker.js?url';
import modernWasmUrl from 'jassub/dist/wasm/jassub-worker-modern.wasm?url';
import modernWasmWorkerUrl from 'jassub/dist/wasm/jassub-worker-modern.js?url';
import defaultFontUrl from 'jassub/dist/default.woff2?url';
import {
  Crosshair,
  Grid,
  Move,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Upload,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ASSProject, DialogueLine, RendererEngine } from '../types/ass';
import { formatDisplayTimecode } from '../lib/ass';
import { renderFallbackAssFrame } from '../lib/canvasFallback';
import { StoredFontRecord } from '../lib/storage';
import { SmpteCanvas } from './SmpteCanvas';

export const MIN_CANVAS_ZOOM = 0.3; // 30% of 1920x1080 = 576x324 minimum
export const MAX_CANVAS_ZOOM = 1.5;
const ZOOM_PRESETS = [0.3, 0.4, 0.5, 0.6, 0.75, 1.0];

interface PreviewStageProps {
  project: ASSProject;
  compiledAss: string;
  particleEvents: DialogueLine[];
  videoUrl: string | null;
  videoFileName: string | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  playbackRate: number;
  muted: boolean;
  showSafeGuides: boolean;
  dragPosMode: boolean;
  selectedLine: DialogueLine | null;
  customFonts: StoredFontRecord[];
  rendererEngine: RendererEngine;
  maxFitZoom: number;
  onApplyZoom: (zoom: number) => void;
  onFitMax: () => void;
  onRendererEngineChange: (engine: RendererEngine) => void;
  onTogglePlay: () => void;
  onSeek: (timeSec: number) => void;
  onStepFrame: (deltaFrames: number) => void;
  onPlaybackRateChange: (rate: number) => void;
  onToggleMute: () => void;
  onToggleSafeGuides: () => void;
  onToggleDragPosMode: () => void;
  onSelectLocalVideo: (file: File) => void;
  onClearLocalVideo: () => void;
  onUpdateLinePosition: (lineId: string, posX: number, posY: number) => void;
  onClearLinePosition: (lineId: string) => void;
  onVideoMetadata: (width: number, height: number, duration: number) => void;
}

export function PreviewStage({
  project,
  compiledAss,
  particleEvents,
  videoUrl,
  videoFileName,
  videoRef,
  currentTime,
  duration,
  isPlaying,
  playbackRate,
  muted,
  showSafeGuides,
  dragPosMode,
  selectedLine,
  customFonts,
  rendererEngine,
  maxFitZoom,
  onApplyZoom,
  onFitMax,
  onRendererEngineChange,
  onTogglePlay,
  onSeek,
  onStepFrame,
  onPlaybackRateChange,
  onToggleMute,
  onToggleSafeGuides,
  onToggleDragPosMode,
  onSelectLocalVideo,
  onClearLocalVideo,
  onUpdateLinePosition,
  onClearLinePosition,
  onVideoMetadata,
}: PreviewStageProps) {
  const matRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const jassubCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const jassubRef = useRef<JASSUB | null>(null);
  const jassubReadyRef = useRef(false);
  const lastTrackRef = useRef<string>('');
  const loadedFontIdsRef = useRef<Set<string>>(new Set());

  const [matSize, setMatSize] = useState({ width: 920, height: 520 });
  const [isDragOver, setIsDragOver] = useState(false);
  const [draggingPos, setDraggingPos] = useState(false);

  // Measure the scrollable drafting mat container
  useEffect(() => {
    const el = matRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(120, Math.round(entry.contentRect.width));
        const h = Math.max(120, Math.round(entry.contentRect.height));
        setMatSize({ width: w, height: h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Lock 16:9 default resolution 1920x1080 when no local video overrides it
  const baseWidth = videoUrl ? project.scriptInfo.playResX || 1920 : 1920;
  const baseHeight = videoUrl ? project.scriptInfo.playResY || 1080 : 1080;

  // Live zoom derived directly from the actual fitted canvas container dimensions
  const effectiveZoom = useMemo(() => {
    const fitScale = Math.min(matSize.width / baseWidth, matSize.height / baseHeight);
    return Math.max(0.15, Math.min(MAX_CANVAS_ZOOM, fitScale));
  }, [matSize.width, matSize.height, baseWidth, baseHeight]);

  const zoomPct = Math.round(effectiveZoom * 100);
  const maxFitPct = Math.round(maxFitZoom * 100);

  // Render resolution scaled cleanly for crisp libass outlines at exact video aspect ratio
  const renderDims = useMemo(() => {
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    const targetW = Math.round(baseWidth * effectiveZoom * dpr);
    const rw = Math.min(baseWidth, Math.max(320, targetW));
    const rh = Math.min(baseHeight, Math.max(180, Math.round((rw * baseHeight) / baseWidth)));
    return { width: rw, height: rh };
  }, [effectiveZoom, baseWidth, baseHeight]);

  // Initialize JASSUB (libass-wasm) once on dedicated overlay canvas,
  // with clean fallback to Canvas 2D ASS renderer if WASM workers are blocked.
  useEffect(() => {
    const canvas = jassubCanvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    let instance: JASSUB | null = null;
    let timeoutId: number | null = null;

    const init = async () => {
      if (typeof Worker === 'undefined' || typeof canvas.transferControlToOffscreen !== 'function') {
        if (!cancelled) onRendererEngineChange('canvas');
        return;
      }

      try {
        canvas.width = renderDims.width;
        canvas.height = renderDims.height;

        instance = new JASSUB({
          canvas,
          subContent: compiledAss,
          workerUrl,
          wasmUrl,
          wasmWorkerUrl,
          modernWasmUrl,
          modernWasmWorkerUrl,
          defaultFont: 'liberation sans',
          availableFonts: {
            'liberation sans': defaultFontUrl,
          },
          queryFonts: false,
          libassMemoryLimit: 64,
        });

        const failTimer = new Promise<never>((_, reject) => {
          timeoutId = window.setTimeout(() => reject(new Error('JASSUB init timeout')), 4500);
        });

        await Promise.race([instance.ready, failTimer]);
        if (timeoutId) window.clearTimeout(timeoutId);

        if (cancelled) {
          await instance.destroy().catch(() => {});
          return;
        }

        jassubRef.current = instance;
        jassubReadyRef.current = true;
        lastTrackRef.current = compiledAss;

        const fontBuffers = customFonts.map((f) => new Uint8Array(f.buffer.slice(0)));
        if (fontBuffers.length > 0) {
          await instance.renderer.addFonts(fontBuffers).catch(() => {});
          customFonts.forEach((f) => loadedFontIdsRef.current.add(f.id));
        }

        await instance.resize(true, canvas.width, canvas.height).catch(() => {});
        await instance
          .manualRender(
            {
              expectedDisplayTime: performance.now(),
              width: canvas.width,
              height: canvas.height,
              mediaTime: currentTime,
            },
            true
          )
          .catch(() => {});

        onRendererEngineChange('jassub');
      } catch {
        if (timeoutId) window.clearTimeout(timeoutId);
        if (instance) {
          instance.destroy().catch(() => {});
        }
        jassubRef.current = null;
        jassubReadyRef.current = false;
        if (!cancelled) onRendererEngineChange('canvas');
      }
    };

    init();

    return () => {
      cancelled = true;
      if (timeoutId) window.clearTimeout(timeoutId);
      jassubReadyRef.current = false;
      if (jassubRef.current) {
        jassubRef.current.destroy().catch(() => {});
        jassubRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push newly uploaded custom fonts into JASSUB dynamically
  useEffect(() => {
    const inst = jassubRef.current;
    if (!inst || !jassubReadyRef.current || rendererEngine !== 'jassub') return;
    const newFonts = customFonts.filter((f) => !loadedFontIdsRef.current.has(f.id));
    if (newFonts.length === 0) return;

    const buffers = newFonts.map((f) => new Uint8Array(f.buffer.slice(0)));
    inst.renderer
      .addFonts(buffers)
      .then(() => {
        newFonts.forEach((f) => loadedFontIdsRef.current.add(f.id));
        return inst.manualRender(
          {
            expectedDisplayTime: performance.now(),
            width: renderDims.width,
            height: renderDims.height,
            mediaTime: currentTime,
          },
          true
        );
      })
      .catch(() => {});
  }, [customFonts, rendererEngine, renderDims, currentTime]);

  // Sync compiled ASS track to JASSUB
  useEffect(() => {
    const inst = jassubRef.current;
    if (!inst || !jassubReadyRef.current || rendererEngine !== 'jassub') return;
    if (lastTrackRef.current === compiledAss) return;
    lastTrackRef.current = compiledAss;

    inst.renderer
      .setTrack(compiledAss)
      .then(() =>
        inst.manualRender(
          {
            expectedDisplayTime: performance.now(),
            width: renderDims.width,
            height: renderDims.height,
            mediaTime: currentTime,
          },
          true
        )
      )
      .catch(() => {});
  }, [compiledAss, rendererEngine, renderDims, currentTime]);

  // Resize JASSUB offscreen buffer when canvas size changes
  useEffect(() => {
    const inst = jassubRef.current;
    if (!inst || !jassubReadyRef.current || rendererEngine !== 'jassub') return;
    inst.resize(true, renderDims.width, renderDims.height).catch(() => {});
  }, [renderDims, rendererEngine]);

  // Render active frame on every tick
  useEffect(() => {
    if (rendererEngine === 'jassub' && jassubRef.current && jassubReadyRef.current) {
      jassubRef.current
        .manualRender(
          {
            expectedDisplayTime: performance.now(),
            width: renderDims.width,
            height: renderDims.height,
            mediaTime: currentTime,
          },
          false
        )
        .catch(() => {});
    } else if (rendererEngine === 'canvas') {
      const fb = fallbackCanvasRef.current;
      if (!fb) return;
      if (fb.width !== renderDims.width || fb.height !== renderDims.height) {
        fb.width = renderDims.width;
        fb.height = renderDims.height;
      }
      const ctx = fb.getContext('2d');
      if (!ctx) return;
      renderFallbackAssFrame(ctx, renderDims.width, renderDims.height, project, particleEvents, currentTime);
    }
  }, [currentTime, renderDims, rendererEngine, project, particleEvents]);

  // Sync playbackRate and mute on local <video>
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.playbackRate = playbackRate;
    v.muted = muted;
  }, [playbackRate, muted, videoUrl, videoRef]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && (file.type.startsWith('video/') || /\.(mp4|webm|mkv|mov|ogg)$/i.test(file.name))) {
      onSelectLocalVideo(file);
    }
  };

  const mapPointerToPlayRes = (clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    return {
      x: Math.round(nx * project.scriptInfo.playResX),
      y: Math.round(ny * project.scriptInfo.playResY),
    };
  };

  const handleStagePointerDown = (e: React.PointerEvent) => {
    if (!dragPosMode || !selectedLine) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingPos(true);
    const pt = mapPointerToPlayRes(e.clientX, e.clientY);
    if (pt) onUpdateLinePosition(selectedLine.id, pt.x, pt.y);
  };

  const handleStagePointerMove = (e: React.PointerEvent) => {
    if (!draggingPos || !dragPosMode || !selectedLine) return;
    const pt = mapPointerToPlayRes(e.clientX, e.clientY);
    if (pt) onUpdateLinePosition(selectedLine.id, pt.x, pt.y);
  };

  const handleStagePointerUp = () => setDraggingPos(false);

  const nudgeZoom = (delta: number) => {
    const next = Math.max(MIN_CANVAS_ZOOM, Math.min(maxFitZoom, Math.round((effectiveZoom + delta) * 100) / 100));
    onApplyZoom(next);
  };

  const presetOptions = ZOOM_PRESETS.filter((z) => z <= maxFitZoom + 0.005);
  const currentMatchesPreset = presetOptions.some((z) => Math.abs(Math.round(z * 100) - zoomPct) <= 1);
  const fitScaleRaw = Math.min(matSize.width / Math.max(1, baseWidth), matSize.height / Math.max(1, baseHeight));
  const fittedW = Math.max(1, Math.round(baseWidth * fitScaleRaw));
  const fittedH = Math.max(1, Math.round(baseHeight * fitScaleRaw));

  return (
    <div className="@container flex flex-col h-full min-h-0">
      {/* Canvas Area (crisp 2px ink border frame, centered aspect ratio, never scrollable) */}
      <div
        ref={matRef}
        className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden border-2 border-[#141413] bauhaus-mat"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
      >
        <div
          ref={stageRef}
          style={{ width: `${fittedW}px`, height: `${fittedH}px` }}
          className={`relative flex-none bg-black overflow-hidden shadow-[0_0_0_2px_#141413] ${
            isDragOver
              ? 'ring-4 ring-inset ring-[#1D4ED8]'
              : dragPosMode
              ? 'ring-2 ring-inset ring-[#D62828] cursor-crosshair'
              : ''
          }`}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          onPointerCancel={handleStagePointerUp}
        >
          {/* Layer 0: SMPTE 16:9 color bars OR local HTML5 <video> */}
          {videoUrl ? (
            <video
              ref={videoRef}
              src={videoUrl}
              className="absolute inset-0 h-full w-full object-contain bg-black"
              playsInline
              muted={muted}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (v.duration && Number.isFinite(v.duration)) {
                  onVideoMetadata(v.videoWidth || 1920, v.videoHeight || 1080, v.duration);
                }
              }}
              onClick={() => {
                if (!dragPosMode) onTogglePlay();
              }}
            />
          ) : (
            <SmpteCanvas
              width={renderDims.width}
              height={renderDims.height}
              currentTime={currentTime}
              duration={duration}
              isPlaying={isPlaying}
            />
          )}

          {/* Layer 1: JASSUB libass-wasm overlay canvas */}
          <canvas
            ref={jassubCanvasRef}
            className={`absolute inset-0 h-full w-full pointer-events-none ${
              rendererEngine === 'canvas' ? 'hidden' : 'block'
            }`}
          />

          {/* Layer 1b: Automatic Canvas ASS fallback */}
          {rendererEngine === 'canvas' && (
            <canvas
              ref={fallbackCanvasRef}
              className="absolute inset-0 h-full w-full pointer-events-none block"
            />
          )}

          {/* Layer 2: Broadcast Title & Action Safe Guides */}
          {showSafeGuides && (
            <div className="absolute inset-0 pointer-events-none">
              <div className="absolute inset-[5%] border border-dashed border-white/70" />
              <div className="absolute inset-[10%] border-2 border-[#EAB308]/85" />
              <div className="absolute left-1/2 top-0 bottom-0 w-px bg-white/30" />
              <div className="absolute top-1/2 left-0 right-0 h-px bg-white/30" />
              <span className="absolute top-[5.5%] left-[5.5%] bg-[#141413]/85 px-1 text-[10px] font-mono text-white">
                Action Safe 90%
              </span>
              <span className="absolute top-[10.5%] left-[10.5%] bg-[#EAB308] px-1 text-[10px] font-mono font-semibold text-[#141413]">
                Title Safe 80%
              </span>
            </div>
          )}

          {/* Position Crosshair Indicator when dragging \pos */}
          {dragPosMode && selectedLine && selectedLine.posX !== undefined && selectedLine.posY !== undefined && (
            <div
              className="absolute pointer-events-none -translate-x-1/2 -translate-y-1/2"
              style={{
                left: `${(selectedLine.posX / project.scriptInfo.playResX) * 100}%`,
                top: `${(selectedLine.posY / project.scriptInfo.playResY) * 100}%`,
              }}
            >
              <Crosshair className="w-6 h-6 text-[#D62828] drop-shadow" />
            </div>
          )}

          {/* Drag-and-drop overlay */}
          {isDragOver && (
            <div className="absolute inset-0 bg-[#FFFFFF]/92 flex flex-col items-center justify-center gap-2 pointer-events-none border-4 border-[#1D4ED8]">
              <Upload className="w-8 h-8 text-[#1D4ED8]" />
              <span className="text-sm font-bold text-[#141413]">
                Drop local video to preview with libass
              </span>
              <span className="text-xs text-[#52504A]">
                Video stays strictly in your browser memory
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Video Toolbar pulled outside canvas area, attached flush to bottom edge, exact 34px height, 12px icons */}
      <div className="shrink-0 h-[34px] flex items-center justify-between gap-1.5 px-2 bg-white border-x-2 border-b-2 border-[#141413] overflow-hidden">
        {/* Left: Playback transport */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onStepFrame(-1)}
            className="w-6 h-6 flex items-center justify-center text-[#141413] hover:bg-[#EAE5DA] border border-transparent hover:border-[#141413] transition-colors cursor-pointer"
            title="Step back 1 frame (Left Arrow)"
          >
            <SkipBack className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            className="h-6 flex items-center gap-1 px-1.5 @[680px]:px-2 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white border border-[#141413] font-bold text-[11px] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Play / Pause (Space)"
          >
            {isPlaying ? <Pause className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
            <span className="hidden @[680px]:inline">{isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={() => onStepFrame(1)}
            className="w-6 h-6 flex items-center justify-center text-[#141413] hover:bg-[#EAE5DA] border border-transparent hover:border-[#141413] transition-colors cursor-pointer"
            title="Step forward 1 frame (Right Arrow)"
          >
            <SkipForward className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={() => onSeek(0)}
            className="w-6 h-6 flex items-center justify-center text-[#141413] hover:bg-[#EAE5DA] border border-transparent hover:border-[#141413] transition-colors cursor-pointer"
            title="Jump to start"
          >
            <RotateCcw className="w-3 h-3" />
          </button>

          <div className="ml-1 font-mono tabular-nums text-[11px] font-semibold text-[#141413] whitespace-nowrap shrink-0">
            <span>{formatDisplayTimecode(currentTime)}</span>
            <span className="text-[#52504A] mx-0.5">/</span>
            <span className="text-[#52504A]">{formatDisplayTimecode(duration)}</span>
          </div>
        </div>

        {/* Center: Unboxed resolution & engine metadata (shown only when panel is wide enough) */}
        <div className="hidden @[860px]:flex items-center gap-1.5 text-[11px] text-[#52504A] min-w-0 truncate">
          <span className="truncate max-w-[140px] font-semibold text-[#141413]">
            {videoFileName ? videoFileName : 'SMPTE 16:9'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
            {baseWidth}×{baseHeight}
          </span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap shrink-0">
            {rendererEngine === 'jassub'
              ? 'libass-wasm'
              : rendererEngine === 'canvas'
              ? 'Canvas ASS'
              : 'Loading'}
          </span>
        </div>

        {/* Right: Panel-Resizing Zoom Controls (30% min floor up to max fit) + Utility buttons (12px icons) */}
        <div className="flex items-center gap-1 shrink-0">
          <div className="flex items-center h-6 border border-[#141413] bg-[#F4F1EA]">
            <button
              type="button"
              onClick={onFitMax}
              className={`h-full px-1.5 text-[10px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer border-r border-[#141413] ${
                Math.abs(zoomPct - maxFitPct) <= 1
                  ? 'bg-[#EAB308] text-[#141413]'
                  : 'text-[#141413] hover:bg-[#EAE5DA]'
              }`}
              title={`Resize panel to maximum fit (${maxFitPct}%)`}
            >
              Max
            </button>
            <button
              type="button"
              onClick={() => nudgeZoom(-0.05)}
              disabled={effectiveZoom <= MIN_CANVAS_ZOOM + 0.005}
              className="w-5 h-full flex items-center justify-center text-[#141413] hover:bg-[#EAE5DA] disabled:opacity-35 cursor-pointer"
              title="Shrink canvas panel (-5%)"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <select
              aria-label="Canvas zoom level"
              value={String(zoomPct)}
              onChange={(e) => {
                const pct = parseInt(e.target.value, 10);
                if (!Number.isNaN(pct)) {
                  onApplyZoom(pct / 100);
                }
              }}
              className="h-full bg-transparent px-0.5 text-[10px] font-mono tabular-nums font-bold text-[#141413] cursor-pointer outline-none"
            >
              {!currentMatchesPreset && (
                <option value={String(zoomPct)}>{zoomPct}%</option>
              )}
              {presetOptions.map((z) => {
                const pct = Math.round(z * 100);
                return (
                  <option key={z} value={String(pct)}>
                    {pct}%
                  </option>
                );
              })}
              {maxFitPct > 30 && !presetOptions.some((z) => Math.abs(Math.round(z * 100) - maxFitPct) <= 1) && (
                <option value={String(maxFitPct)}>{maxFitPct}%</option>
              )}
            </select>
            <button
              type="button"
              onClick={() => nudgeZoom(0.05)}
              disabled={effectiveZoom >= maxFitZoom - 0.005}
              className="w-5 h-full flex items-center justify-center text-[#141413] hover:bg-[#EAE5DA] disabled:opacity-35 cursor-pointer border-l border-[#141413]"
              title="Enlarge canvas panel (+5%)"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          </div>

          {videoUrl && (
            <button
              type="button"
              onClick={onToggleMute}
              className="w-6 h-6 flex items-center justify-center border border-[#141413]/30 text-[#141413] hover:border-[#141413] hover:bg-[#EAE5DA] transition-colors cursor-pointer"
              title={muted ? 'Unmute video' : 'Mute video'}
            >
              {muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleSafeGuides}
            className={`w-6 h-6 flex items-center justify-center border transition-colors cursor-pointer ${
              showSafeGuides
                ? 'bg-[#EAB308] border-[#141413] text-[#141413]'
                : 'border-[#141413]/30 text-[#52504A] hover:border-[#141413] hover:text-[#141413]'
            }`}
            title="Toggle Title/Action safe guides"
          >
            <Grid className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={onToggleDragPosMode}
            className={`h-6 flex items-center gap-1 px-1.5 border text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              dragPosMode
                ? 'bg-[#D62828] border-[#141413] text-white'
                : 'border-[#141413]/30 text-[#141413] hover:border-[#141413] hover:bg-[#EAE5DA]'
            }`}
            title="Drag directly on canvas to set \\pos(x,y) for selected line"
          >
            <Move className="w-3 h-3" />
            <span className="hidden @[680px]:inline">Pos</span>
          </button>

          {selectedLine && selectedLine.posX !== undefined && (
            <button
              type="button"
              onClick={() => onClearLinePosition(selectedLine.id)}
              className="h-6 px-1.5 border border-[#141413] text-[10px] font-semibold text-[#141413] hover:bg-[#EAE5DA] whitespace-nowrap shrink-0 cursor-pointer"
              title="Reset line position to style alignment"
            >
              Reset
            </button>
          )}

          {videoUrl && (
            <button
              type="button"
              onClick={onClearLocalVideo}
              className="h-6 px-1.5 border border-[#141413] text-[10px] font-bold text-[#D62828] hover:bg-[#D62828] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Return to SMPTE bars"
            >
              SMPTE
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
