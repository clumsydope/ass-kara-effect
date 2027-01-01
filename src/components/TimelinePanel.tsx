import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  ChevronDown,
  ChevronUp,
  Copy,
  List,
  Magnet,
  Plus,
  Scissors,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ASSStyle, DialogueLine, WaveformData } from '../types/ass';
import { formatAssTime, getPlainTextFromLine } from '../lib/ass';

type BottomTab = 'audio' | 'dialogs';

interface TimelinePanelProps {
  lines: DialogueLine[];
  styles: ASSStyle[];
  selectedLineId: string | null;
  currentTime: number;
  duration: number;
  waveform: WaveformData | null;
  waveformNote: string | null;
  snapEnabled: boolean;
  zoomPxPerSec: number;
  isPlaying: boolean;
  onSelectLine: (id: string | null) => void;
  onSeek: (timeSec: number) => void;
  onAddLine: (atTimeSec?: number) => void;
  onDuplicateLine: (id: string) => void;
  onDeleteLine: (id: string) => void;
  onSplitLineAtPlayhead: () => void;
  onUpdateLine: (id: string, patch: Partial<DialogueLine>) => void;
  onUpdateLineTiming: (id: string, start: number, end: number) => void;
  onUpdateLinePlainText: (id: string, text: string) => void;
  onResizeSyllableBoundary: (lineId: string, leftIndex: number, deltaCs: number) => void;
  onToggleSnap: () => void;
  onZoomChange: (pxPerSec: number) => void;
}

type DragState =
  | { kind: 'scrub' }
  | { kind: 'move'; lineId: string; originX: number; origStart: number; origEnd: number }
  | { kind: 'resize-left'; lineId: string; originX: number; origStart: number; origEnd: number }
  | { kind: 'resize-right'; lineId: string; originX: number; origStart: number; origEnd: number }
  | { kind: 'syl-split'; lineId: string; leftIndex: number; originX: number; accumDeltaCs: number };

export function TimelinePanel({
  lines,
  styles,
  selectedLineId,
  currentTime,
  duration,
  waveform,
  waveformNote,
  snapEnabled,
  zoomPxPerSec,
  isPlaying,
  onSelectLine,
  onSeek,
  onAddLine,
  onDuplicateLine,
  onDeleteLine,
  onSplitLineAtPlayhead,
  onUpdateLine,
  onUpdateLineTiming,
  onUpdateLinePlainText,
  onResizeSyllableBoundary,
  onToggleSnap,
  onZoomChange,
}: TimelinePanelProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [activeTab, setActiveTab] = useState<BottomTab>('audio');
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [editingLineId, setEditingLineId] = useState<string | null>(null);

  const safeDuration = Math.max(duration, 10);

  const selectedIndex = useMemo(
    () => (selectedLineId ? lines.findIndex((l) => l.id === selectedLineId) : -1),
    [lines, selectedLineId]
  );

  const selectedLine = selectedIndex >= 0 ? lines[selectedIndex] : null;
  const prevLine = selectedIndex > 0 ? lines[selectedIndex - 1] : null;
  const nextLine =
    selectedIndex >= 0 && selectedIndex < lines.length - 1 ? lines[selectedIndex + 1] : null;

  // Focus audio timeline to only previous, selected, and next line duration when a line is selected
  const { windowStart, windowEnd, visibleLines } = useMemo(() => {
    if (!selectedLine) {
      return { windowStart: 0, windowEnd: safeDuration, visibleLines: lines };
    }
    const subset = [prevLine, selectedLine, nextLine].filter(Boolean) as DialogueLine[];
    const minS = Math.min(...subset.map((l) => l.start));
    const maxE = Math.max(...subset.map((l) => l.end));
    const pad = 0.25;
    const ws = Math.max(0, minS - pad);
    const we = Math.min(safeDuration, Math.max(ws + 1, maxE + pad));
    return { windowStart: ws, windowEnd: we, visibleLines: subset };
  }, [selectedLine, prevLine, nextLine, lines, safeDuration]);

  const windowDuration = Math.max(1, windowEnd - windowStart);
  const timelineWidth = Math.max(320, Math.ceil(windowDuration * zoomPxPerSec));

  const styleNames = useMemo(() => styles.map((s) => s.name), [styles]);

  // Subtle auto-scroll during playback
  useEffect(() => {
    if (!isPlaying) return;
    const scroller = scrollRef.current;
    if (!scroller) return;
    const playheadX = (currentTime - windowStart) * zoomPxPerSec;
    const viewLeft = scroller.scrollLeft;
    const viewRight = viewLeft + scroller.clientWidth;
    if (playheadX > viewRight - 80 || playheadX < viewLeft) {
      scroller.scrollLeft = Math.max(0, playheadX - scroller.clientWidth * 0.25);
    }
  }, [currentTime, isPlaying, zoomPxPerSec, windowStart]);

  // Draw Bauhaus Cobalt waveform bars sliced to the active timeline window
  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas) return;
    const height = 38;
    const width = timelineWidth;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, width, height);
    const midY = height / 2;

    ctx.fillStyle = 'rgba(20, 20, 19, 0.2)';
    ctx.fillRect(0, midY, width, 1);

    if (!waveform || waveform.peaks.length === 0) return;

    const peaks = waveform.peaks;
    const waveDur = Math.max(0.001, waveform.duration);
    const barStep = 3;
    ctx.fillStyle = 'rgba(29, 78, 216, 0.55)';

    for (let x = 0; x < width; x += barStep) {
      const t = windowStart + x / zoomPxPerSec;
      if (t > waveDur) break;
      if (t < 0) continue;
      const idx = Math.floor((t / waveDur) * peaks.length);
      const amp = peaks[Math.min(peaks.length - 1, Math.max(0, idx))] ?? 0;
      const barH = Math.max(2, amp * (height - 6));
      ctx.fillRect(x, midY - barH / 2, 1.8, barH);
    }
  }, [waveform, timelineWidth, zoomPxPerSec, windowStart]);

  const snapTime = (t: number) => {
    const clamped = Math.max(0, Math.min(safeDuration, t));
    if (!snapEnabled) return clamped;
    return Math.round(clamped * 20) / 20;
  };

  const clientXToTime = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    return Math.max(0, Math.min(safeDuration, windowStart + (clientX - rect.left) / zoomPxPerSec));
  };

  useEffect(() => {
    if (!dragState) return;

    const onMove = (e: PointerEvent) => {
      if (dragState.kind === 'scrub') {
        onSeek(snapTime(clientXToTime(e.clientX)));
        return;
      }
      if (dragState.kind === 'move') {
        const dt = (e.clientX - dragState.originX) / zoomPxPerSec;
        const len = dragState.origEnd - dragState.origStart;
        const nextStart = snapTime(Math.max(0, dragState.origStart + dt));
        onUpdateLineTiming(dragState.lineId, nextStart, Math.min(safeDuration, nextStart + len));
        return;
      }
      if (dragState.kind === 'resize-left') {
        const dt = (e.clientX - dragState.originX) / zoomPxPerSec;
        const nextStart = snapTime(Math.min(dragState.origEnd - 0.15, Math.max(0, dragState.origStart + dt)));
        onUpdateLineTiming(dragState.lineId, nextStart, dragState.origEnd);
        return;
      }
      if (dragState.kind === 'resize-right') {
        const dt = (e.clientX - dragState.originX) / zoomPxPerSec;
        const nextEnd = snapTime(Math.max(dragState.origStart + 0.15, Math.min(safeDuration, dragState.origEnd + dt)));
        onUpdateLineTiming(dragState.lineId, dragState.origStart, nextEnd);
        return;
      }
      if (dragState.kind === 'syl-split') {
        const dtSec = (e.clientX - dragState.originX) / zoomPxPerSec;
        const totalDeltaCs = Math.round(dtSec * 100);
        const incremental = totalDeltaCs - dragState.accumDeltaCs;
        if (incremental !== 0) {
          onResizeSyllableBoundary(dragState.lineId, dragState.leftIndex, incremental);
          dragState.accumDeltaCs = totalDeltaCs;
        }
      }
    };

    const onUp = () => setDragState(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [dragState, zoomPxPerSec, safeDuration, snapEnabled, windowStart]); // eslint-disable-line react-hooks/exhaustive-deps

  const majorTickSec = zoomPxPerSec >= 180 ? 1 : zoomPxPerSec >= 85 ? 2 : 5;
  const firstTick = Math.ceil(windowStart / majorTickSec) * majorTickSec;
  const ticks: number[] = [];
  for (let t = firstTick; t <= windowEnd + 0.001; t += majorTickSec) {
    ticks.push(t);
  }
  const playheadX = (currentTime - windowStart) * zoomPxPerSec;
  const showPlayhead = currentTime >= windowStart - 0.05 && currentTime <= windowEnd + 0.05;

  const selectedSyllableBlocks = useMemo(() => {
    if (!selectedLine || selectedLine.syllables.length === 0) return [];
    let cursor = selectedLine.start;
    return selectedLine.syllables.map((s, idx) => {
      const durSec = Math.max(0.01, s.durationCs / 100);
      const block = { ...s, index: idx, start: cursor, end: cursor + durSec };
      cursor += durSec;
      return block;
    });
  }, [selectedLine]);



  return (
    <section className="flex flex-col h-full min-h-0 bg-white select-none">
      {/* Shared Bottom Panel Tab Bar & Controls */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#EAE5DA] border-b-2 border-[#141413] overflow-x-auto">
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Switchable View Tabs */}
          <div
            role="tablist"
            aria-label="Bottom panel views"
            className="flex border-2 border-[#141413] bg-white shrink-0 mr-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'dialogs'}
              onClick={() => setActiveTab('dialogs')}
              className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold whitespace-nowrap cursor-pointer border-r-2 border-[#141413] transition-colors ${
                activeTab === 'dialogs'
                  ? 'bg-[#1D4ED8] text-white'
                  : 'bg-white text-[#141413] hover:bg-[#F4F1EA]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Dialog Lines</span>
              <span
                className={`font-mono tabular-nums text-[10px] px-1 ${
                  activeTab === 'dialogs'
                    ? 'bg-white/20 text-white'
                    : 'bg-[#EAE5DA] text-[#141413]'
                }`}
              >
                {lines.length}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'audio'}
              onClick={() => setActiveTab('audio')}
              className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === 'audio'
                  ? 'bg-[#1D4ED8] text-white'
                  : 'bg-white text-[#141413] hover:bg-[#F4F1EA]'
              }`}
            >
              <AudioLines className="w-3.5 h-3.5" />
              <span>Audio &amp; Timeline</span>
            </button>
          </div>

          <div className="w-[2px] h-5 bg-[#141413]/25 mx-0.5 shrink-0" aria-hidden="true" />

          <button
            type="button"
            onClick={() => onAddLine(currentTime)}
            className="flex items-center gap-1 px-2.5 py-1 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white border-2 border-[#141413] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Cue</span>
          </button>

          <button
            type="button"
            onClick={onSplitLineAtPlayhead}
            disabled={!selectedLine}
            className="flex items-center gap-1 px-2 py-1 bg-white hover:bg-[#EAB308] border-2 border-[#141413] text-xs font-bold text-[#141413] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            title="Split selected cue at playhead"
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>Split</span>
          </button>

          <button
            type="button"
            onClick={() => selectedLine && onDuplicateLine(selectedLine.id)}
            disabled={!selectedLine}
            className="p-1.5 bg-white hover:bg-[#EAB308] border-2 border-[#141413] text-[#141413] disabled:opacity-40 cursor-pointer"
            title="Duplicate selected cue"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => selectedLine && onDeleteLine(selectedLine.id)}
            disabled={!selectedLine || lines.length <= 1}
            className="p-1.5 bg-white hover:bg-[#D62828] hover:text-white border-2 border-[#141413] text-[#D62828] disabled:opacity-40 cursor-pointer"
            title="Delete selected cue"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {waveformNote && activeTab === 'audio' && (
            <span className="text-[11px] font-semibold text-[#D62828] hidden md:inline whitespace-nowrap">
              {waveformNote}
            </span>
          )}

          {activeTab === 'audio' ? (
            <>
              <button
                type="button"
                onClick={onToggleSnap}
                className={`flex items-center gap-1 px-2 py-1 border-2 border-[#141413] text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  snapEnabled
                    ? 'bg-[#EAB308] text-[#141413]'
                    : 'bg-white text-[#52504A] hover:text-[#141413]'
                }`}
                title="Snap drags to 50ms grid"
              >
                <Magnet className="w-3.5 h-3.5" />
                <span>Snap</span>
              </button>



              <div className="flex items-center gap-1 pl-1">
                <button
                  type="button"
                  onClick={() => onZoomChange(Math.max(40, zoomPxPerSec - 25))}
                  className="p-1 text-[#141413] hover:bg-white cursor-pointer"
                  title="Zoom out timeline"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <input
                  type="range"
                  min={40}
                  max={320}
                  step={5}
                  value={zoomPxPerSec}
                  onChange={(e) => onZoomChange(parseInt(e.target.value, 10))}
                  className="studio-slider w-20"
                  aria-label="Timeline zoom"
                />
                <button
                  type="button"
                  onClick={() => onZoomChange(Math.min(320, zoomPxPerSec + 25))}
                  className="p-1 text-[#141413] hover:bg-white cursor-pointer"
                  title="Zoom in timeline"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <span className="w-12 text-right text-[10px] font-mono tabular-nums font-bold text-[#141413]">
                  {zoomPxPerSec}px/s
                </span>
              </div>
            </>
          ) : (
            <span className="text-[11px] font-mono tabular-nums text-[#52504A] whitespace-nowrap">
              Click dialog text to edit
            </span>
          )}
        </div>
      </div>

      {/* TAB 1: FULL-HEIGHT AUDIO & VISUAL TIMELINE */}
      {activeTab === 'audio' && (
        <div role="tabpanel" className="flex-1 min-h-0 flex overflow-hidden">
          {/* Lane Labels */}
          <div className="w-[74px] shrink-0 flex flex-col border-r-2 border-[#141413] bg-[#EAE5DA] text-[10px] text-[#141413] font-bold">
            <div className="h-[24px] border-b border-[#141413]/25 flex items-center px-2 shrink-0">Time</div>
            <div className="h-[46px] border-b border-[#141413]/25 flex items-center px-2 shrink-0">Audio</div>
            <div className="h-[42px] border-b border-[#141413]/25 flex items-center px-2 shrink-0">Cues</div>
            <div className="h-[42px] border-b border-[#141413]/25 flex items-center px-2 shrink-0">Syllables</div>
          </div>

          {/* Scrollable Multi-lane Tracks */}
          <div
            ref={scrollRef}
            onClick={(e) => {
              if (e.target === e.currentTarget) onSelectLine(null);
            }}
            className="flex-1 min-w-0 overflow-x-auto overflow-y-hidden studio-scroll bg-[#F4F1EA] relative"
          >
            <div
              ref={trackRef}
              style={{ width: `${timelineWidth}px` }}
              onClick={(e) => {
                if (e.target === e.currentTarget) onSelectLine(null);
              }}
              className="relative h-full flex flex-col"
            >
              {/* Lane 1: Time Ruler */}
              <div
                className="relative h-[24px] border-b border-[#141413]/30 bg-white cursor-pointer shrink-0"
                onPointerDown={(e) => {
                  onSeek(snapTime(clientXToTime(e.clientX)));
                  setDragState({ kind: 'scrub' });
                }}
              >
                {ticks.map((t) => (
                  <div
                    key={t}
                    className="absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none"
                    style={{ left: `${(t - windowStart) * zoomPxPerSec}px` }}
                  >
                    <span className="pl-1 pt-0.5 text-[10px] font-mono tabular-nums font-semibold text-[#141413]">
                      {formatAssTime(t).slice(2, 7)}
                    </span>
                    <span className="w-[2px] h-2 bg-[#141413]" />
                  </div>
                ))}
              </div>

              {/* Lane 2: Audio Waveform */}
              <div
                className="relative h-[46px] border-b border-[#141413]/25 shrink-0 cursor-pointer"
                onPointerDown={(e) => {
                  onSeek(snapTime(clientXToTime(e.clientX)));
                  setDragState({ kind: 'scrub' });
                }}
              >
                <canvas ref={waveCanvasRef} className="block h-full w-full pointer-events-none" />
              </div>

              {/* Lane 3: Dialogue Cue Blocks (prev, selected, next) */}
              <div
                className="relative h-[42px] border-b border-[#141413]/25 shrink-0 bg-white/60"
                onClick={(e) => {
                  if (e.target === e.currentTarget) onSelectLine(null);
                }}
                onDoubleClick={(e) => {
                  if (e.target === e.currentTarget) {
                    onAddLine(snapTime(clientXToTime(e.clientX)));
                  }
                }}
              >
                {visibleLines.map((line) => {
                  const left = (line.start - windowStart) * zoomPxPerSec;
                  const width = Math.max(18, (line.end - line.start) * zoomPxPerSec);
                  const selected = line.id === selectedLineId;
                  const plain = getPlainTextFromLine(line);
                  return (
                    <div
                      key={line.id}
                      style={{ left: `${left}px`, width: `${width}px` }}
                      onClick={(e) => e.stopPropagation()}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectLine(line.id);
                        setDragState({
                          kind: 'move',
                          lineId: line.id,
                          originX: e.clientX,
                          origStart: line.start,
                          origEnd: line.end,
                        });
                      }}
                      className={`absolute top-1 bottom-1 flex items-center px-2 overflow-hidden cursor-grab active:cursor-grabbing border-2 transition-colors ${
                        selected
                          ? 'bg-[#1D4ED8] border-[#141413] text-white z-10'
                          : 'bg-white border-[#141413] text-[#141413] hover:bg-[#EAE5DA]'
                      }`}
                      title={`${plain} (${formatAssTime(line.start)} → ${formatAssTime(line.end)})`}
                    >
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onSelectLine(line.id);
                          setDragState({
                            kind: 'resize-left',
                            lineId: line.id,
                            originX: e.clientX,
                            origStart: line.start,
                            origEnd: line.end,
                          });
                        }}
                        className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-[#EAB308]"
                      />
                      <span className="truncate text-[11px] font-bold pointer-events-none select-none">
                        {plain}
                      </span>
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onSelectLine(line.id);
                          setDragState({
                            kind: 'resize-right',
                            lineId: line.id,
                            originX: e.clientX,
                            origStart: line.start,
                            origEnd: line.end,
                          });
                        }}
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-[#EAB308]"
                      />
                    </div>
                  );
                })}
              </div>

              {/* Lane 4: Karaoke Syllable Cut Handles */}
              <div
                onClick={(e) => {
                  if (e.target === e.currentTarget) onSelectLine(null);
                }}
                className="relative h-[42px] border-b border-[#141413]/25 bg-[#EAE5DA]/60 shrink-0"
              >
                {selectedSyllableBlocks.length === 0 ? (
                  <div className="h-full flex items-center px-3 text-[11px] text-[#52504A] pointer-events-none">
                    Select a cue to sculpt syllable boundaries
                  </div>
                ) : (
                  selectedSyllableBlocks.map((syl, idx) => {
                    const left = (syl.start - windowStart) * zoomPxPerSec;
                    const width = Math.max(8, (syl.end - syl.start) * zoomPxPerSec);
                    const isSung = currentTime >= syl.end;
                    const isSinging = currentTime >= syl.start && currentTime < syl.end;
                    return (
                      <React.Fragment key={syl.id}>
                        <div
                          style={{ left: `${left}px`, width: `${width}px` }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSeek(syl.start);
                          }}
                          className={`absolute top-1 bottom-1 px-1.5 flex items-center justify-between overflow-hidden border border-[#141413] cursor-pointer text-[11px] font-semibold ${
                            isSinging
                              ? 'bg-[#EAB308] text-[#141413]'
                              : isSung
                              ? 'bg-[#1D4ED8]/20 text-[#141413]'
                              : 'bg-white text-[#52504A]'
                          }`}
                          title={`${syl.text} (${syl.durationCs}cs · \\${syl.mode})`}
                        >
                          <span className="truncate">{syl.text.trim() || '␣'}</span>
                          {width > 42 && (
                            <span className="text-[9px] font-mono tabular-nums opacity-80 ml-1 shrink-0">
                              {Math.round(syl.durationCs)}
                            </span>
                          )}
                        </div>
                        {idx < selectedSyllableBlocks.length - 1 && (
                          <div
                            style={{ left: `${(syl.end - windowStart) * zoomPxPerSec - 4}px` }}
                            onClick={(e) => e.stopPropagation()}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              if (!selectedLine) return;
                              setDragState({
                                kind: 'syl-split',
                                lineId: selectedLine.id,
                                leftIndex: idx,
                                originX: e.clientX,
                                accumDeltaCs: 0,
                              });
                            }}
                            className="absolute top-0 bottom-0 w-2 cursor-col-resize z-20 flex items-center justify-center group"
                            title="Drag to adjust syllable timing"
                          >
                            <div className="w-[2px] h-full bg-[#141413] group-hover:bg-[#D62828]" />
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </div>

              {/* Vertical Playhead Line */}
              {showPlayhead && (
                <div
                  style={{ transform: `translateX(${playheadX}px)` }}
                  className="absolute top-0 bottom-0 left-0 w-[2px] bg-[#D62828] pointer-events-none z-30"
                >
                  <div className="absolute -top-0 -left-[5px] w-[12px] h-[9px] bg-[#D62828] [clip-path:polygon(0_0,100%_0,50%_100%)]" />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: FULL-HEIGHT DIALOG LINES TABLE */}
      {activeTab === 'dialogs' && (
        <div
          role="tabpanel"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              onSelectLine(null);
              setEditingLineId(null);
            }
          }}
          className="flex-1 min-h-0 overflow-auto studio-scroll bg-white select-text"
        >
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-[#EAE5DA] border-b-2 border-[#141413] text-left text-[11px] font-bold text-[#141413]">
              <tr>
                <th className="py-1.5 px-2.5 w-10 border-r border-[#141413]/20">#</th>
                <th className="py-1.5 px-2 w-16 border-r border-[#141413]/20 text-center">Layer</th>
                <th className="py-1.5 px-2.5 w-24 border-r border-[#141413]/20">Start</th>
                <th className="py-1.5 px-2.5 w-24 border-r border-[#141413]/20">End</th>
                <th className="py-1.5 px-1.5 w-14 border-r border-[#141413]/20 text-right">Dur</th>
                <th className="py-1.5 px-2 w-32 border-r border-[#141413]/20">Style</th>
                <th className="py-1.5 px-2.5 w-24 border-r border-[#141413]/20">Actor</th>
                <th className="py-1.5 px-2.5">Dialog Text (click to edit)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#141413]/20">
              {lines.map((line, idx) => {
                const selected = line.id === selectedLineId;
                const activeNow = currentTime >= line.start && currentTime <= line.end;
                const plain = getPlainTextFromLine(line);
                const dur = Math.max(0, line.end - line.start);
                const styleOptions = styleNames.includes(line.style)
                  ? styleNames
                  : [line.style, ...styleNames];
                return (
                  <tr
                    key={line.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectLine(line.id);
                      onSeek(line.start);
                    }}
                    className={`cursor-pointer transition-colors ${
                      selected
                        ? 'bg-[#EAB308]/30 text-[#141413]'
                        : activeNow
                        ? 'bg-[#1D4ED8]/10 text-[#141413]'
                        : 'bg-white text-[#141413] hover:bg-[#F4F1EA]'
                    }`}
                  >
                    <td className="py-1.5 px-2.5 font-mono tabular-nums font-semibold text-[#52504A] border-r border-[#141413]/15">
                      {idx + 1}
                    </td>
                    <td
                      className="py-0.5 px-1.5 border-r border-[#141413]/15"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono tabular-nums font-medium pl-1">
                          {line.layer}
                        </span>
                        <div className="flex flex-col shrink-0">
                          <button
                            type="button"
                            onClick={() => onUpdateLine(line.id, { layer: line.layer + 1 })}
                            className="w-4 h-3 flex items-center justify-center text-[#141413] hover:bg-[#EAB308] border border-transparent hover:border-[#141413] cursor-pointer"
                            title="Increase layer"
                            aria-label={`Increase layer for cue ${idx + 1}`}
                          >
                            <ChevronUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={line.layer <= 0}
                            onClick={() =>
                              onUpdateLine(line.id, { layer: Math.max(0, line.layer - 1) })
                            }
                            className="w-4 h-3 flex items-center justify-center text-[#141413] hover:bg-[#EAB308] border border-transparent hover:border-[#141413] disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                            title="Decrease layer"
                            aria-label={`Decrease layer for cue ${idx + 1}`}
                          >
                            <ChevronDown className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </td>
                    <td className="py-1.5 px-2.5 font-mono tabular-nums font-medium border-r border-[#141413]/15">
                      {formatAssTime(line.start)}
                    </td>
                    <td className="py-1.5 px-2.5 font-mono tabular-nums font-medium border-r border-[#141413]/15">
                      {formatAssTime(line.end)}
                    </td>
                    <td className="py-1.5 px-1.5 font-mono tabular-nums text-right text-[#52504A] border-r border-[#141413]/15 whitespace-nowrap">
                      {dur.toFixed(2)}s
                    </td>
                    <td
                      className="py-1 px-1.5 border-r border-[#141413]/15"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <select
                        value={line.style}
                        onChange={(e) => onUpdateLine(line.id, { style: e.target.value })}
                        aria-label={`Style for cue ${idx + 1}`}
                        className="w-full bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-[#141413] focus:border-[#1D4ED8] px-1 py-0.5 text-xs font-medium text-[#141413] outline-none cursor-pointer"
                      >
                        {styleOptions.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-1.5 px-2.5 truncate max-w-[96px] text-[#52504A] border-r border-[#141413]/15">
                      {line.actor || '—'}
                    </td>
                    <td
                      className="py-1.5 px-2.5 cursor-text"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectLine(line.id);
                        setEditingLineId(line.id);
                      }}
                    >
                      {editingLineId === line.id ? (
                        <input
                          autoFocus
                          type="text"
                          defaultValue={plain}
                          onBlur={(e) => {
                            onUpdateLinePlainText(line.id, e.target.value);
                            setEditingLineId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              onUpdateLinePlainText(line.id, e.currentTarget.value);
                              setEditingLineId(null);
                            }
                            if (e.key === 'Escape') {
                              setEditingLineId(null);
                            }
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className="w-full bg-white border-2 border-[#1D4ED8] px-1.5 py-0.5 text-xs text-[#141413] outline-none"
                        />
                      ) : (
                        <span className={`block w-full ${selected ? 'font-bold' : 'font-medium'}`}>
                          {plain}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
