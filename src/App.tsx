import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ASSProject,
  ASSStyle,
  ColorPalette,
  DialogueLine,
  InspectorTab,
  KaraokeMode,
  ParticleConfig,
  RendererEngine,
  WaveformData,
} from './types/ass';
import { BUILTIN_PALETTES, createDemoProject, DEFAULT_STYLE } from './data/presets';
import {
  buildSyllablesFromText,
  compileAssScript,
  distributeSyllablesEvenly,
  getPlainTextFromLine,
  makeId,
  normalizeSyllablesToLineDuration,
  parseAssScript,
} from './lib/ass';
import { generateParticleEvents } from './lib/particles';
import {
  cleanFontFamilyName,
  deleteFontRecord,
  getAllFontRecords,
  loadCustomPalettes,
  loadSavedProject,
  registerFontFace,
  saveCustomPalettes,
  saveFontRecord,
  saveProjectToStorage,
  StoredFontRecord,
} from './lib/storage';
import { buildDemoWaveform, extractLocalWaveform } from './lib/waveform';
import { MAX_CANVAS_ZOOM, MIN_CANVAS_ZOOM, PreviewStage } from './components/PreviewStage';
import { InspectorPanel } from './components/InspectorPanel';
import { TimelinePanel } from './components/TimelinePanel';
import { TestLibraryMenu } from './components/TestLibraryMenu';
import { LoadedLibraryPreset } from './components/LuaMacroPanel';
import { detectMacroMode } from './lib/luaEngine';
import {
  encodeAssetUrl,
  extractTemplateRowsFromAss,
  TestLibraryEntry,
} from './lib/testLibrary';

const FPS = 30;
const LAYOUT_KEY = 'koma_ass_layout_v1';

interface LayoutPrefs {
  leftPanePct: number;
  topRowPct: number;
  canvasZoomMode: 'fit' | 'manual';
  canvasZoom: number;
}

const DEFAULT_LAYOUT: LayoutPrefs = {
  leftPanePct: 68,
  topRowPct: 56,
  canvasZoomMode: 'fit',
  canvasZoom: 0.5,
};

function loadLayoutPrefs(): LayoutPrefs {
  try {
    const raw = localStorage.getItem(LAYOUT_KEY);
    if (!raw) return DEFAULT_LAYOUT;
    const p = JSON.parse(raw) as Partial<LayoutPrefs>;
    return {
      leftPanePct: typeof p.leftPanePct === 'number' ? Math.max(15, Math.min(85, p.leftPanePct)) : DEFAULT_LAYOUT.leftPanePct,
      topRowPct: typeof p.topRowPct === 'number' ? Math.max(20, Math.min(82, p.topRowPct)) : DEFAULT_LAYOUT.topRowPct,
      canvasZoomMode: p.canvasZoomMode === 'manual' ? 'manual' : 'fit',
      canvasZoom: typeof p.canvasZoom === 'number' ? Math.max(MIN_CANVAS_ZOOM, Math.min(MAX_CANVAS_ZOOM, p.canvasZoom)) : DEFAULT_LAYOUT.canvasZoom,
    };
  } catch {
    return DEFAULT_LAYOUT;
  }
}

export default function App() {
  const [project, setProject] = useState<ASSProject>(() => loadSavedProject() ?? createDemoProject());
  const [history, setHistory] = useState<{ past: ASSProject[]; future: ASSProject[] }>({
    past: [],
    future: [],
  });
  const [customPalettes, setCustomPalettes] = useState<ColorPalette[]>(() => loadCustomPalettes());
  const [customFonts, setCustomFonts] = useState<StoredFontRecord[]>([]);

  const [selectedLineId, setSelectedLineId] = useState<string | null>(
    () => (loadSavedProject() ?? createDemoProject()).lines[0]?.id ?? null
  );
  const [activeTab, setActiveTab] = useState<InspectorTab>('assets');
  const [rendererEngine, setRendererEngine] = useState<RendererEngine>('initializing');
  const [macroEvents, setMacroEvents] = useState<DialogueLine[]>([]);
  const [loadedLibraryPreset, setLoadedLibraryPreset] = useState<LoadedLibraryPreset | null>(null);
  const librarySeqRef = useRef(0);

  // Resizable 3-panel layout & canvas zoom state
  const [layout, setLayout] = useState<LayoutPrefs>(() => loadLayoutPrefs());
  const [resizingAxis, setResizingAxis] = useState<'col' | 'row' | null>(null);
  const [topRowSize, setTopRowSize] = useState({ width: 1200, height: 480 });
  const [workspaceSize, setWorkspaceSize] = useState({ width: 1216, height: 760 });
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const topRowRef = useRef<HTMLDivElement | null>(null);

  // Local media state (never uploaded)
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoFileName, setVideoFileName] = useState<string | null>(null);
  const [videoDuration, setVideoDuration] = useState<number | null>(null);
  const [waveform, setWaveform] = useState<WaveformData | null>(null);
  const [waveformNote, setWaveformNote] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const assInputRef = useRef<HTMLInputElement | null>(null);
  const topVideoInputRef = useRef<HTMLInputElement | null>(null);

  // Playback & timeline state
  const [currentTime, setCurrentTime] = useState<number>(1.35);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [muted, setMuted] = useState<boolean>(false);
  const [showSafeGuides, setShowSafeGuides] = useState<boolean>(false);
  const [dragPosMode, setDragPosMode] = useState<boolean>(false);
  const [snapEnabled, setSnapEnabled] = useState<boolean>(true);
  const [zoomPxPerSec, setZoomPxPerSec] = useState<number>(115);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Persist layout prefs
  useEffect(() => {
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
    } catch {
      // Ignore storage errors
    }
  }, [layout]);

  // Track workspace & topRow sizes so Panel 1 stays locked to exact video aspect ratio without scrollbars or empty space
  useEffect(() => {
    const topEl = topRowRef.current;
    const wsEl = workspaceRef.current;
    if (!topEl && !wsEl) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(400, Math.round(entry.contentRect.width));
        const h = Math.max(200, Math.round(entry.contentRect.height));
        if (entry.target === topEl) {
          setTopRowSize({ width: w, height: h });
        } else if (entry.target === wsEl) {
          setWorkspaceSize({ width: w, height: h });
        }
      }
    });
    if (topEl) ro.observe(topEl);
    if (wsEl) ro.observe(wsEl);
    return () => ro.disconnect();
  }, []);

  const baseWidth = videoUrl ? project.scriptInfo.playResX || 1920 : 1920;
  const baseHeight = videoUrl ? project.scriptInfo.playResY || 1080 : 1080;

  const VIDEO_TOOLBAR_H = 34;
  const CANVAS_BORDER = 4;
  const MIN_INSPECTOR_W = 240;
  const MIN_BOTTOM_H = 140;
  const SPLITTER_SIZE = 10;

  const maxAllowedLeftW = Math.max(180, topRowSize.width - MIN_INSPECTOR_W - SPLITTER_SIZE);
  const maxAllowedTopH = Math.max(140, workspaceSize.height - MIN_BOTTOM_H - SPLITTER_SIZE);
  const maxBottomH = Math.max(MIN_BOTTOM_H, Math.floor((typeof window !== 'undefined' ? window.innerHeight : 900) * 0.5));
  const minAllowedTopH = Math.max(140, workspaceSize.height - maxBottomH - SPLITTER_SIZE);
  const minTopRowPct = workspaceSize.height > 0 ? Math.min(82, (minAllowedTopH / workspaceSize.height) * 100) : 20;
  const effectiveTopRowPct = Math.max(minTopRowPct, layout.topRowPct);

  // Maximum zoom scale that fits cleanly inside the current workspace
  const maxFitZoom = useMemo(() => {
    const byW = (maxAllowedLeftW - CANVAS_BORDER) / Math.max(1, baseWidth);
    const byH = (maxAllowedTopH - CANVAS_BORDER - VIDEO_TOOLBAR_H) / Math.max(1, baseHeight);
    return Math.max(0.15, Math.min(MAX_CANVAS_ZOOM, byW, byH));
  }, [maxAllowedLeftW, maxAllowedTopH, baseWidth, baseHeight]);

  // Resize Panel 1 and Top Row directly when user picks a zoom preset
  const applyZoomToPanels = useCallback(
    (targetZoom: number) => {
      const topRect = topRowRef.current?.getBoundingClientRect();
      const wsRect = workspaceRef.current?.getBoundingClientRect();
      if (!topRect || !wsRect || topRect.width <= 0 || wsRect.height <= 0) return;

      const maxLeftW = Math.max(180, topRect.width - MIN_INSPECTOR_W - SPLITTER_SIZE);
      const maxTopH = Math.max(140, wsRect.height - MIN_BOTTOM_H - SPLITTER_SIZE);
      const fitZ = Math.max(
        0.15,
        Math.min(
          MAX_CANVAS_ZOOM,
          (maxLeftW - CANVAS_BORDER) / Math.max(1, baseWidth),
          (maxTopH - CANVAS_BORDER - VIDEO_TOOLBAR_H) / Math.max(1, baseHeight)
        )
      );
      const clampedZ = Math.max(0.15, Math.min(fitZ, targetZoom));

      const panelW = Math.min(maxLeftW, Math.round(baseWidth * clampedZ) + CANVAS_BORDER);
      const rowH = Math.min(maxTopH, Math.round(baseHeight * clampedZ) + CANVAS_BORDER + VIDEO_TOOLBAR_H);

      setLayout((prev) => ({
        ...prev,
        canvasZoomMode: 'fit',
        canvasZoom: Math.round(clampedZ * 1000) / 1000,
        leftPanePct: Math.round((panelW / topRect.width) * 1000) / 10,
        topRowPct: Math.round((rowH / wsRect.height) * 1000) / 10,
      }));
    },
    [baseWidth, baseHeight]
  );

  // Pointer-capture drag logic for free, unclamped vertical & horizontal splitters
  useEffect(() => {
    if (!resizingAxis) return;

    const onMove = (e: PointerEvent) => {
      const topRect = topRowRef.current?.getBoundingClientRect();
      const wsRect = workspaceRef.current?.getBoundingClientRect();
      if (!topRect || !wsRect || topRect.width <= 0 || wsRect.height <= 0) return;

      if (resizingAxis === 'col') {
        const minLeftW = 180;
        const maxLeftW = Math.max(minLeftW, topRect.width - MIN_INSPECTOR_W - SPLITTER_SIZE);
        const clampedW = Math.max(minLeftW, Math.min(maxLeftW, e.clientX - topRect.left));
        setLayout((prev) => ({
          ...prev,
          leftPanePct: Math.round((clampedW / topRect.width) * 1000) / 10,
        }));
      } else if (resizingAxis === 'row') {
        const capBottomH = Math.max(MIN_BOTTOM_H, Math.floor(window.innerHeight * 0.5));
        const minTopH = Math.max(140, wsRect.height - capBottomH - SPLITTER_SIZE);
        const maxTopH = Math.max(minTopH, wsRect.height - MIN_BOTTOM_H - SPLITTER_SIZE);
        const clampedH = Math.max(minTopH, Math.min(maxTopH, e.clientY - wsRect.top));
        setLayout((prev) => ({
          ...prev,
          topRowPct: Math.round((clampedH / wsRect.height) * 1000) / 10,
        }));
      }
    };

    const onUp = () => setResizingAxis(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [resizingAxis]);

  // Hydrate persisted custom fonts from IndexedDB on startup
  useEffect(() => {
    let active = true;
    getAllFontRecords().then(async (records) => {
      for (const rec of records) {
        await registerFontFace(rec.familyName, rec.buffer).catch(() => {});
      }
      if (active) setCustomFonts(records);
    });
    return () => {
      active = false;
    };
  }, []);

  // Auto-save project to localStorage (debounced)
  useEffect(() => {
    const id = window.setTimeout(() => {
      saveProjectToStorage(project);
    }, 250);
    return () => window.clearTimeout(id);
  }, [project]);

  // Auto-save custom palettes
  useEffect(() => {
    saveCustomPalettes(customPalettes);
  }, [customPalettes]);

  // Clean up object URL on unmount
  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  const maxCueEnd = useMemo(
    () => project.lines.reduce((m, l) => Math.max(m, l.end), 0),
    [project.lines]
  );
  const effectiveDuration = useMemo(() => {
    if (videoDuration && videoDuration > 0) return Math.max(videoDuration, maxCueEnd + 0.5);
    return Math.max(project.duration, maxCueEnd + 1, 12);
  }, [videoDuration, maxCueEnd, project.duration]);

  useEffect(() => {
    if (videoUrl) return;
    setWaveform(buildDemoWaveform(project.lines, effectiveDuration, 32));
    setWaveformNote(null);
  }, [videoUrl, project.lines, effectiveDuration]);

  const activeStyle = useMemo<ASSStyle>(() => {
    return (
      project.styles.find((s) => s.name === project.activeStyleName) ??
      project.styles[0] ??
      DEFAULT_STYLE
    );
  }, [project.styles, project.activeStyleName]);

  const selectedLine = useMemo<DialogueLine | null>(
    () => project.lines.find((l) => l.id === selectedLineId) ?? null,
    [project.lines, selectedLineId]
  );

  const particleEvents = useMemo(
    () =>
      generateParticleEvents(
        project.lines,
        project.styles,
        project.scriptInfo,
        project.particles,
        selectedLineId
      ),
    [project.lines, project.styles, project.scriptInfo, project.particles, selectedLineId]
  );

  const allFxEvents = useMemo(
    () => [...particleEvents, ...macroEvents],
    [particleEvents, macroEvents]
  );

  const compiledAss = useMemo(
    () => compileAssScript(project.scriptInfo, project.styles, project.lines, allFxEvents),
    [project.scriptInfo, project.styles, project.lines, allFxEvents]
  );

  const allPalettes = useMemo(
    () => [...customPalettes, ...BUILTIN_PALETTES],
    [customPalettes]
  );

  const commitProject = useCallback(
    (updater: (prev: ASSProject) => ASSProject, recordHistory = true) => {
      setProject((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        if (recordHistory) {
          setHistory((h) => ({
            past: [...h.past.slice(-29), prev],
            future: [],
          }));
        }
        return { ...next, updatedAt: Date.now() };
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const previous = h.past[h.past.length - 1];
      setProject(previous);
      return {
        past: h.past.slice(0, -1),
        future: [project, ...h.future.slice(0, 29)],
      };
    });
  }, [project]);

  const handleRedo = useCallback(() => {
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0];
      setProject(next);
      return {
        past: [...h.past.slice(-29), project],
        future: h.future.slice(1),
      };
    });
  }, [project]);

  const seekTo = useCallback(
    (t: number) => {
      const clamped = Math.max(0, Math.min(effectiveDuration, t));
      setCurrentTime(clamped);
      if (videoRef.current && videoUrl) {
        videoRef.current.currentTime = clamped;
      }
    },
    [effectiveDuration, videoUrl]
  );

  useEffect(() => {
    if (!isPlaying) {
      if (videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
      }
      return;
    }

    if (videoRef.current && videoUrl) {
      videoRef.current.playbackRate = playbackRate;
      videoRef.current.play().catch(() => {});
    }

    let rafId = 0;
    let lastPerf = performance.now();

    const tick = (now: number) => {
      const v = videoRef.current;
      if (v && videoUrl && !v.paused && !v.ended) {
        const vt = v.currentTime;
        if (vt >= effectiveDuration) {
          v.pause();
          setIsPlaying(false);
          setCurrentTime(effectiveDuration);
          return;
        } else {
          setCurrentTime(vt);
        }
      } else {
        const dt = ((now - lastPerf) / 1000) * playbackRate;
        setCurrentTime((prev) => {
          const next = prev + dt;
          if (next >= effectiveDuration) {
            setIsPlaying(false);
            return effectiveDuration;
          }
          return next;
        });
      }
      lastPerf = now;
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, playbackRate, effectiveDuration, videoUrl]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (isEditing) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (isEditing) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekTo(currentTime - (e.shiftKey ? 10 : 1) / FPS);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekTo(currentTime + (e.shiftKey ? 10 : 1) / FPS);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentTime, handleRedo, handleUndo, seekTo]);

  const handleSelectLocalVideo = useCallback(
    async (file: File) => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      const nextUrl = URL.createObjectURL(file);
      setIsPlaying(false);
      setVideoUrl(nextUrl);
      setVideoFileName(file.name);
      setVideoDuration(null);
      setCurrentTime(0);
      setWaveformNote('Decoding local audio waveform...');
      notify(`Loaded local video: ${file.name}`);

      const decoded = await extractLocalWaveform(file, 32);
      if (decoded) {
        setWaveform(decoded);
        setWaveformNote(null);
      } else {
        setWaveform(null);
        setWaveformNote('Audio waveform unavailable for this codec');
      }
    },
    [videoUrl, notify]
  );

  const handleClearLocalVideo = useCallback(() => {
    setIsPlaying(false);
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoUrl(null);
    setVideoFileName(null);
    setVideoDuration(null);
    setWaveformNote(null);
    setCurrentTime(0);
    commitProject(
      (prev) => ({
        ...prev,
        scriptInfo: { ...prev.scriptInfo, playResX: 1920, playResY: 1080 },
      }),
      false
    );
    notify('Switched back to 16:9 SMPTE bars (1920×1080)');
  }, [videoUrl, commitProject, notify]);

  const handleVideoMetadata = useCallback(
    (w: number, h: number, dur: number) => {
      setVideoDuration(dur);
      commitProject(
        (prev) => ({
          ...prev,
          scriptInfo: {
            ...prev.scriptInfo,
            playResX: w || 1920,
            playResY: h || 1080,
          },
          duration: Math.max(dur, prev.duration),
        }),
        false
      );
    },
    [commitProject]
  );

  const handleImportAssFile = useCallback(
    async (file: File) => {
      const text = await file.text();
      commitProject((prev) => {
        const parsed = parseAssScript(text, prev);
        setSelectedLineId(parsed.lines[0]?.id ?? null);
        return parsed;
      });
      setCurrentTime(0);
      notify(`Imported ${file.name}`);
    },
    [commitProject, notify]
  );

  const handleExportAss = useCallback(() => {
    const blob = new Blob([compiledAss], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = (project.scriptInfo.title || 'koma-karaoke')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-');
    a.href = url;
    a.download = `${safeName}.ass`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify(`Exported ${safeName}.ass`);
  }, [compiledAss, project.scriptInfo.title, notify]);

  const handleSelectTestLibraryEntry = useCallback(
    async (entry: TestLibraryEntry) => {
      try {
        const res = await fetch(encodeAssetUrl(entry.url));
        if (!res.ok) {
          throw new Error(`Failed to fetch ${entry.name}.ass`);
        }
        const raw = await res.text();
        const extracted = extractTemplateRowsFromAss(raw);
        librarySeqRef.current += 1;
        setLoadedLibraryPreset({
          id: entry.id,
          source: extracted,
          mode: detectMacroMode(extracted),
          seq: librarySeqRef.current,
        });
        setActiveTab('lua');
        notify(`Loaded preset: ${entry.folder} / ${entry.name}`);
      } catch (err) {
        notify(err instanceof Error ? err.message : `Could not load ${entry.name}`);
      }
    },
    [notify]
  );

  const handleUpdateStyle = useCallback(
    (patch: Partial<ASSStyle>) => {
      commitProject(
        (prev) => ({
          ...prev,
          styles: prev.styles.map((s) =>
            s.name === prev.activeStyleName ? { ...s, ...patch } : s
          ),
        }),
        false
      );
    },
    [commitProject]
  );

  const handleCreateStyle = useCallback(
    (rawName: string) => {
      const name = rawName.replace(/,/g, '_').trim();
      if (!name) return;
      if (project.styles.some((s) => s.name === name)) {
        notify(`Style "${name}" already exists`);
        return;
      }
      commitProject((prev) => ({
        ...prev,
        activeStyleName: name,
        styles: [...prev.styles, { ...activeStyle, name }],
      }));
      notify(`Created style "${name}"`);
    },
    [activeStyle, project.styles, commitProject, notify]
  );

  const handleUpdateParticles = useCallback(
    (patch: Partial<ParticleConfig>) => {
      commitProject(
        (prev) => ({
          ...prev,
          particles: { ...prev.particles, ...patch },
        }),
        false
      );
    },
    [commitProject]
  );

  const handleAddLine = useCallback(
    (atTimeSec?: number) => {
      const start = Math.max(0, Math.round((atTimeSec ?? currentTime) * 100) / 100);
      const end = Math.min(effectiveDuration, start + 3.2);
      const line: DialogueLine = {
        id: makeId('line'),
        layer: 1,
        start,
        end: Math.max(start + 0.8, end),
        style: activeStyle.name,
        actor: 'Vocal',
        effect: '',
        marginL: 0,
        marginR: 0,
        marginV: 0,
        syllables: buildSyllablesFromText('New karaoke line', Math.max(0.8, end - start), 'kf'),
      };
      commitProject((prev) => ({
        ...prev,
        lines: [...prev.lines, line].sort((a, b) => a.start - b.start),
      }));
      setSelectedLineId(line.id);
      notify('Added new dialog line');
    },
    [activeStyle.name, currentTime, effectiveDuration, commitProject, notify]
  );

  const handleDuplicateLine = useCallback(
    (id: string) => {
      const src = project.lines.find((l) => l.id === id);
      if (!src) return;
      const len = src.end - src.start;
      const copy: DialogueLine = {
        ...src,
        id: makeId('line'),
        start: Math.min(effectiveDuration - 0.3, src.end + 0.2),
        end: Math.min(effectiveDuration, src.end + 0.2 + len),
        syllables: src.syllables.map((s) => ({ ...s, id: makeId('syl') })),
      };
      commitProject((prev) => ({
        ...prev,
        lines: [...prev.lines, copy].sort((a, b) => a.start - b.start),
      }));
      setSelectedLineId(copy.id);
    },
    [project.lines, effectiveDuration, commitProject]
  );

  const handleDeleteLine = useCallback(
    (id: string) => {
      if (project.lines.length <= 1) return;
      commitProject((prev) => {
        const nextLines = prev.lines.filter((l) => l.id !== id);
        if (selectedLineId === id) {
          setSelectedLineId(nextLines[0]?.id ?? null);
        }
        return { ...prev, lines: nextLines };
      });
    },
    [project.lines.length, selectedLineId, commitProject]
  );

  const handleSplitLineAtPlayhead = useCallback(() => {
    if (!selectedLine) return;
    if (currentTime <= selectedLine.start + 0.2 || currentTime >= selectedLine.end - 0.2) {
      notify('Move playhead inside the selected cue to split');
      return;
    }
    const leftDur = currentTime - selectedLine.start;
    const rightDur = selectedLine.end - currentTime;
    const mid = Math.max(1, Math.floor(selectedLine.syllables.length / 2));
    const leftText = selectedLine.syllables.slice(0, mid).map((s) => s.text).join('').trim() || 'Part 1';
    const rightText = selectedLine.syllables.slice(mid).map((s) => s.text).join('').trim() || 'Part 2';

    const leftLine: DialogueLine = {
      ...selectedLine,
      end: currentTime,
      syllables: buildSyllablesFromText(leftText, leftDur, selectedLine.syllables[0]?.mode ?? 'kf'),
    };
    const rightLine: DialogueLine = {
      ...selectedLine,
      id: makeId('line'),
      start: currentTime,
      syllables: buildSyllablesFromText(rightText, rightDur, selectedLine.syllables[0]?.mode ?? 'kf'),
    };

    commitProject((prev) => ({
      ...prev,
      lines: prev.lines
        .flatMap((l) => (l.id === selectedLine.id ? [leftLine, rightLine] : [l]))
        .sort((a, b) => a.start - b.start),
    }));
    setSelectedLineId(rightLine.id);
    notify('Split dialog line at playhead');
  }, [selectedLine, currentTime, commitProject, notify]);

  const handleUpdateLineTiming = useCallback(
    (id: string, start: number, end: number) => {
      commitProject(
        (prev) => ({
          ...prev,
          lines: prev.lines
            .map((l) => {
              if (l.id !== id) return l;
              const safeStart = Math.max(0, start);
              const safeEnd = Math.max(safeStart + 0.15, end);
              const updated = { ...l, start: safeStart, end: safeEnd };
              if (Math.abs((l.end - l.start) - (safeEnd - safeStart)) > 0.005) {
                return normalizeSyllablesToLineDuration(updated);
              }
              return updated;
            })
            .sort((a, b) => a.start - b.start),
        }),
        false
      );
    },
    [commitProject]
  );

  const handleUpdateLinePlainText = useCallback(
    (id: string, text: string) => {
      commitProject((prev) => ({
        ...prev,
        lines: prev.lines.map((l) => {
          if (l.id !== id) return l;
          const mode = l.syllables[0]?.mode ?? 'kf';
          return {
            ...l,
            syllables: buildSyllablesFromText(text.trim() || getPlainTextFromLine(l), l.end - l.start, mode),
          };
        }),
      }));
    },
    [commitProject]
  );

  const handleUpdateLine = useCallback(
    (lineId: string, patch: Partial<DialogueLine>) => {
      commitProject(
        (prev) => ({
          ...prev,
          lines: prev.lines.map((l) => (l.id === lineId ? { ...l, ...patch } : l)),
        }),
        false
      );
    },
    [commitProject]
  );

  const handleSetLineKaraokeMode = useCallback(
    (lineId: string, mode: KaraokeMode) => {
      commitProject((prev) => ({
        ...prev,
        lines: prev.lines.map((l) =>
          l.id === lineId ? { ...l, syllables: l.syllables.map((s) => ({ ...s, mode })) } : l
        ),
      }));
    },
    [commitProject]
  );

  const handleDistributeSyllables = useCallback(
    (lineId: string) => {
      commitProject((prev) => ({
        ...prev,
        lines: prev.lines.map((l) =>
          l.id === lineId
            ? { ...l, syllables: distributeSyllablesEvenly(l.syllables, l.end - l.start) }
            : l
        ),
      }));
    },
    [commitProject]
  );

  const handleResplitLineText = useCallback(
    (lineId: string, text: string) => {
      commitProject((prev) => ({
        ...prev,
        lines: prev.lines.map((l) => {
          if (l.id !== lineId) return l;
          const mode = l.syllables[0]?.mode ?? 'kf';
          return {
            ...l,
            syllables: buildSyllablesFromText(text, l.end - l.start, mode),
          };
        }),
      }));
      notify('Updated syllable splits');
    },
    [commitProject, notify]
  );

  const handleUpdateSyllable = useCallback(
    (
      lineId: string,
      sylId: string,
      patch: { text?: string; durationCs?: number; mode?: KaraokeMode }
    ) => {
      commitProject(
        (prev) => ({
          ...prev,
          lines: prev.lines.map((l) => {
            if (l.id !== lineId) return l;
            return {
              ...l,
              syllables: l.syllables.map((s) => (s.id === sylId ? { ...s, ...patch } : s)),
            };
          }),
        }),
        false
      );
    },
    [commitProject]
  );

  const handleResizeSyllableBoundary = useCallback(
    (lineId: string, leftIndex: number, deltaCs: number) => {
      commitProject(
        (prev) => ({
          ...prev,
          lines: prev.lines.map((l) => {
            if (l.id !== lineId) return l;
            const rightIndex = leftIndex + 1;
            if (!l.syllables[leftIndex] || !l.syllables[rightIndex]) return l;
            const left = l.syllables[leftIndex];
            const right = l.syllables[rightIndex];
            const maxShrinkLeft = left.durationCs - 5;
            const maxShrinkRight = right.durationCs - 5;
            const clampedDelta = Math.max(-maxShrinkLeft, Math.min(maxShrinkRight, deltaCs));
            if (clampedDelta === 0) return l;
            const nextSyls = [...l.syllables];
            nextSyls[leftIndex] = { ...left, durationCs: left.durationCs + clampedDelta };
            nextSyls[rightIndex] = { ...right, durationCs: right.durationCs - clampedDelta };
            return { ...l, syllables: nextSyls };
          }),
        }),
        false
      );
    },
    [commitProject]
  );

  const handleTapTimeSyllable = useCallback(
    (lineId: string, sylIndex: number, tapTimeSec: number) => {
      commitProject((prev) => ({
        ...prev,
        lines: prev.lines.map((l) => {
          if (l.id !== lineId || !l.syllables[sylIndex]) return l;
          const prevCs = l.syllables
            .slice(0, sylIndex)
            .reduce((sum, s) => sum + s.durationCs, 0);
          const relCs = Math.round((tapTimeSec - l.start) * 100) - prevCs;
          if (relCs < 5) return l;
          const nextSyls = [...l.syllables];
          nextSyls[sylIndex] = { ...nextSyls[sylIndex], durationCs: relCs };
          return { ...l, syllables: nextSyls };
        }),
      }));
    },
    [commitProject]
  );

  const handleUploadFont = useCallback(
    async (file: File) => {
      const extMatch = file.name.match(/\.(ttf|otf|woff2?)$/i);
      if (!extMatch) {
        notify('Supported font formats: .ttf, .otf, .woff, .woff2');
        return;
      }
      try {
        const buffer = await file.arrayBuffer();
        const familyName = cleanFontFamilyName(file.name);
        const record: StoredFontRecord = {
          id: makeId('font'),
          familyName,
          fileName: file.name,
          format: extMatch[1].toLowerCase(),
          sizeBytes: buffer.byteLength,
          addedAt: Date.now(),
          buffer,
        };
        await registerFontFace(familyName, buffer);
        await saveFontRecord(record);
        setCustomFonts((prev) => [record, ...prev]);
        handleUpdateStyle({ fontName: familyName });
        notify(`Loaded font "${familyName}"`);
      } catch {
        notify(`Could not load font ${file.name}`);
      }
    },
    [handleUpdateStyle, notify]
  );

  const handleDeleteFont = useCallback(
    async (fontId: string) => {
      await deleteFontRecord(fontId).catch(() => {});
      setCustomFonts((prev) => prev.filter((f) => f.id !== fontId));
      notify('Removed saved font');
    },
    [notify]
  );

  const handleApplyPalette = useCallback(
    (pal: ColorPalette) => {
      handleUpdateStyle({
        primaryColor: pal.primaryColor,
        primaryAlpha: pal.primaryAlpha,
        secondaryColor: pal.secondaryColor,
        secondaryAlpha: pal.secondaryAlpha,
        outlineColor: pal.outlineColor,
        outlineAlpha: pal.outlineAlpha,
        backColor: pal.backColor,
        backAlpha: pal.backAlpha,
      });
      handleUpdateParticles({
        paletteColors: [...pal.particleColors],
      });
      notify(`Applied palette "${pal.name}"`);
    },
    [handleUpdateStyle, handleUpdateParticles, notify]
  );

  const handleSavePalette = useCallback(
    (name: string) => {
      const next: ColorPalette = {
        id: makeId('pal'),
        name,
        primaryColor: activeStyle.primaryColor,
        primaryAlpha: activeStyle.primaryAlpha,
        secondaryColor: activeStyle.secondaryColor,
        secondaryAlpha: activeStyle.secondaryAlpha,
        outlineColor: activeStyle.outlineColor,
        outlineAlpha: activeStyle.outlineAlpha,
        backColor: activeStyle.backColor,
        backAlpha: activeStyle.backAlpha,
        particleColors: [...project.particles.paletteColors],
      };
      setCustomPalettes((prev) => [next, ...prev]);
      notify(`Saved palette "${name}"`);
    },
    [activeStyle, project.particles.paletteColors, notify]
  );

  const handleDeletePalette = useCallback((id: string) => {
    setCustomPalettes((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const handleApplyRawAss = useCallback(
    (raw: string) => {
      commitProject((prev) => parseAssScript(raw, prev));
      notify('Applied ASS source changes');
    },
    [commitProject, notify]
  );

  const handleResetDemo = useCallback(() => {
    const fresh = createDemoProject();
    setProject(fresh);
    setSelectedLineId(fresh.lines[0]?.id ?? null);
    setCurrentTime(1.35);
    setIsPlaying(false);
    setHistory({ past: [], future: [] });
    notify('Restored 16:9 SMPTE karaoke demo');
  }, [notify]);

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[#F4F1EA] text-[#141413]">
      {/* Hidden global file inputs */}
      <input
        ref={assInputRef}
        type="file"
        accept=".ass,.ssa"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImportAssFile(f);
          e.currentTarget.value = '';
        }}
      />
      <input
        ref={topVideoInputRef}
        type="file"
        accept="video/*,.mkv,.mp4,.webm,.mov"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleSelectLocalVideo(f);
          e.currentTarget.value = '';
        }}
      />

      {/* Compact Bauhaus Material Top Bar: 36px height | clear separator | left-aligned Material icon toolbar */}
      <header className="shrink-0 h-[36px] box-border flex items-center gap-3 px-3 bg-white border-b-2 border-[#141413] overflow-hidden">
        {/* Brand wordmark sized cleanly for 36px header */}
        <a
          href="#studio"
          onClick={(e) => e.preventDefault()}
          className="text-[15px] leading-none font-bold tracking-tight text-[#141413] whitespace-nowrap shrink-0"
        >
          Koma ASS Studio
        </a>

        {/* Clear vertical separator between app name and toolbar area */}
        <div className="w-[2px] h-5 bg-[#141413] shrink-0" aria-hidden="true" />

        {/* Left-aligned inline Material icon toolbar (no text labels) */}
        <nav className="flex items-center gap-1 shrink-0" aria-label="Studio toolbar">
          <button
            type="button"
            onClick={() => topVideoInputRef.current?.click()}
            title="Load local video"
            aria-label="Load local video"
            className="w-7 h-7 flex items-center justify-center text-[#141413] hover:bg-[#EAE5DA] transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">movie</span>
          </button>
          <button
            type="button"
            onClick={() => assInputRef.current?.click()}
            title="Import .ass file"
            aria-label="Import .ass file"
            className="w-7 h-7 flex items-center justify-center text-[#141413] hover:bg-[#EAE5DA] transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">upload_file</span>
          </button>
          <TestLibraryMenu
            activePresetId={loadedLibraryPreset?.id ?? null}
            onSelectEntry={handleSelectTestLibraryEntry}
          />
          <button
            type="button"
            onClick={() => setActiveTab('lua')}
            title="Open Lua / Kara Effector 4 macro studio"
            aria-label="Open Lua and Kara Effector macro studio"
            className={`w-7 h-7 flex items-center justify-center transition-colors cursor-pointer ${
              activeTab === 'lua'
                ? 'bg-[#EAB308] text-[#141413]'
                : 'text-[#141413] hover:bg-[#EAE5DA]'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">terminal</span>
          </button>
          <div className="w-px h-4 bg-[#141413]/25 mx-1 shrink-0" aria-hidden="true" />
          <button
            type="button"
            onClick={handleUndo}
            disabled={history.past.length === 0}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="w-7 h-7 flex items-center justify-center text-[#141413] hover:bg-[#EAE5DA] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">undo</span>
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={history.future.length === 0}
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
            className="w-7 h-7 flex items-center justify-center text-[#141413] hover:bg-[#EAE5DA] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">redo</span>
          </button>
          <button
            type="button"
            onClick={handleResetDemo}
            title="Reset SMPTE demo"
            aria-label="Reset SMPTE demo"
            className="w-7 h-7 flex items-center justify-center text-[#141413] hover:bg-[#D62828] hover:text-white transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">restart_alt</span>
          </button>
        </nav>

        {/* Primary Export icon action pushed right */}
        <button
          type="button"
          onClick={handleExportAss}
          title="Export .ass file"
          aria-label="Export .ass file"
          className="ml-auto w-8 h-7 flex items-center justify-center bg-[#1D4ED8] hover:bg-[#1E40AF] text-white border-2 border-[#141413] transition-colors shrink-0 cursor-pointer"
        >
          <span className="material-symbols-outlined text-[18px]">download</span>
        </button>
      </header>

      {/* Bauhaus Primary Accent Hairline Strip (3 subtle geometric segments: Cobalt / Yellow / Red) */}
      <div className="shrink-0 h-[3px] grid grid-cols-12" aria-hidden="true">
        <div className="col-span-6 bg-[#1D4ED8]" />
        <div className="col-span-4 bg-[#EAB308]" />
        <div className="col-span-2 bg-[#D62828]" />
      </div>

      {/* Three-Panel Resizable Workspace */}
      <div ref={workspaceRef} className="relative flex flex-col flex-1 min-h-0 overflow-hidden p-2 gap-0 bg-[#F4F1EA]">
        {/* Transparent drag shield so video/canvas never steals pointerup */}
        {resizingAxis && (
          <div
            className={`fixed inset-0 z-50 ${
              resizingAxis === 'col' ? 'cursor-col-resize' : 'cursor-row-resize'
            }`}
          />
        )}

        {/* TOP ROW (Left Video Canvas + Right Inspector Panel) */}
        <div
          ref={topRowRef}
          style={{
            flexBasis: `${effectiveTopRowPct}%`,
          }}
          className="flex min-h-0 shrink-0 grow-0 overflow-hidden"
        >
          {/* PANEL 1: Top-Left Video Canvas (freely resizable, zero clamping) */}
          <div
            style={{
              flexBasis: `${layout.leftPanePct}%`,
            }}
            className="min-w-0 min-h-0 shrink-0 grow-0 overflow-hidden"
          >
            <PreviewStage
              project={project}
              compiledAss={compiledAss}
              particleEvents={allFxEvents}
              videoUrl={videoUrl}
              videoFileName={videoFileName}
              videoRef={videoRef}
              currentTime={currentTime}
              duration={effectiveDuration}
              isPlaying={isPlaying}
              playbackRate={playbackRate}
              muted={muted}
              showSafeGuides={showSafeGuides}
              dragPosMode={dragPosMode}
              selectedLine={selectedLine}
              customFonts={customFonts}
              rendererEngine={rendererEngine}
              maxFitZoom={maxFitZoom}
              onApplyZoom={applyZoomToPanels}
              onFitMax={() => applyZoomToPanels(maxFitZoom)}
              onRendererEngineChange={setRendererEngine}
              onTogglePlay={() => setIsPlaying((p) => !p)}
              onSeek={seekTo}
              onStepFrame={(delta) => {
                setIsPlaying(false);
                seekTo(currentTime + delta / FPS);
              }}
              onPlaybackRateChange={setPlaybackRate}
              onToggleMute={() => setMuted((v) => !v)}
              onToggleSafeGuides={() => setShowSafeGuides((v) => !v)}
              onToggleDragPosMode={() => setDragPosMode((v) => !v)}
              onSelectLocalVideo={handleSelectLocalVideo}
              onClearLocalVideo={handleClearLocalVideo}
              onUpdateLinePosition={(lineId, posX, posY) =>
                handleUpdateLine(lineId, { posX, posY })
              }
              onClearLinePosition={(lineId) =>
                handleUpdateLine(lineId, { posX: undefined, posY: undefined })
              }
              onVideoMetadata={handleVideoMetadata}
            />
          </div>

          {/* VERTICAL RESIZABLE SPLITTER */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize video canvas and inspector panels"
            onPointerDown={(e) => {
              e.preventDefault();
              setResizingAxis('col');
            }}
            onDoubleClick={() => setLayout((prev) => ({ ...prev, leftPanePct: DEFAULT_LAYOUT.leftPanePct }))}
            title="Drag to resize panels (double-click to reset)"
            className="w-[10px] shrink-0 flex items-center justify-center cursor-col-resize group select-none"
          >
            <div
              className={`w-[2px] h-14 transition-colors ${
                resizingAxis === 'col'
                  ? 'bg-[#1D4ED8] h-full'
                  : 'bg-[#141413]/40 group-hover:bg-[#1D4ED8] group-hover:h-full'
              }`}
            />
          </div>

          {/* PANEL 2: Top-Right Inspector Panel */}
          <div className="flex-1 min-w-[260px] min-h-0 border-2 border-[#141413] bg-white overflow-hidden">
            <InspectorPanel
              activeTab={activeTab}
              onTabChange={setActiveTab}
              project={project}
              activeStyle={activeStyle}
              selectedLine={selectedLine}
              particleCount={particleEvents.length}
              compiledAss={compiledAss}
              palettes={allPalettes}
              customFonts={customFonts}
              currentTime={currentTime}
              isPlaying={isPlaying}
              onUpdateStyle={handleUpdateStyle}
              onSelectStyle={(name) =>
                commitProject((prev) => ({ ...prev, activeStyleName: name }), false)
              }
              onCreateStyle={handleCreateStyle}
              onUpdateParticles={handleUpdateParticles}
              onUpdateLine={handleUpdateLine}
              onSetLineKaraokeMode={handleSetLineKaraokeMode}
              onDistributeSyllables={handleDistributeSyllables}
              onResplitLineText={handleResplitLineText}
              onUpdateSyllable={handleUpdateSyllable}
              onUploadFont={handleUploadFont}
              onDeleteFont={handleDeleteFont}
              onApplyPalette={handleApplyPalette}
              onSavePalette={handleSavePalette}
              onDeletePalette={handleDeletePalette}
              onApplyRawAss={handleApplyRawAss}
              onExportAss={handleExportAss}
              onTapTimeSyllable={handleTapTimeSyllable}
              macroEventsCount={macroEvents.length}
              loadedLibraryPreset={loadedLibraryPreset}
              onMacroEventsChange={setMacroEvents}
              onNotify={notify}
            />
          </div>
        </div>

        {/* HORIZONTAL RESIZABLE SPLITTER */}
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize top workspace and bottom dialog panel"
          onPointerDown={(e) => {
            e.preventDefault();
            setResizingAxis('row');
          }}
          onDoubleClick={() => setLayout((prev) => ({ ...prev, topRowPct: DEFAULT_LAYOUT.topRowPct }))}
          title="Drag to resize bottom panel (double-click to reset)"
          className="h-[10px] shrink-0 flex items-center justify-center cursor-row-resize group select-none"
        >
          <div
            className={`h-[2px] w-20 transition-colors ${
              resizingAxis === 'row'
                ? 'bg-[#1D4ED8] w-full'
                : 'bg-[#141413]/40 group-hover:bg-[#1D4ED8] group-hover:w-full'
            }`}
          />
        </div>

        {/* PANEL 3: Bottom Resizable Panel (Switchable Audio & Timeline / Dialog Lines Tabs) */}
        <div className="flex-1 min-h-[180px] max-h-[50vh] border-2 border-[#141413] bg-white overflow-hidden">
          <TimelinePanel
            lines={project.lines}
            styles={project.styles}
            selectedLineId={selectedLineId}
            currentTime={currentTime}
            duration={effectiveDuration}
            waveform={waveform}
            waveformNote={waveformNote}
            snapEnabled={snapEnabled}
            zoomPxPerSec={zoomPxPerSec}
            isPlaying={isPlaying}
            onSelectLine={setSelectedLineId}
            onSeek={seekTo}
            onAddLine={handleAddLine}
            onDuplicateLine={handleDuplicateLine}
            onDeleteLine={handleDeleteLine}
            onSplitLineAtPlayhead={handleSplitLineAtPlayhead}
            onUpdateLine={handleUpdateLine}
            onUpdateLineTiming={handleUpdateLineTiming}
            onUpdateLinePlainText={handleUpdateLinePlainText}
            onResizeSyllableBoundary={handleResizeSyllableBoundary}
            onToggleSnap={() => setSnapEnabled((v) => !v)}
            onZoomChange={setZoomPxPerSec}
          />
        </div>
      </div>

      {/* Bauhaus transient confirmation toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 px-3.5 py-2 bg-[#141413] text-white border-2 border-[#EAB308] text-xs font-semibold pointer-events-none"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
