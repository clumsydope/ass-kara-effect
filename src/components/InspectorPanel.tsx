import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Palette,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import {
  ASSProject,
  ASSStyle,
  ColorPalette,
  DialogueLine,
  InspectorTab,
  KaraokeMode,
  ParticleConfig,
  ParticleShape,
  ParticleTrigger,
} from '../types/ass';
import { BUILTIN_FONTS } from '../data/presets';
import { getPlainTextFromLine } from '../lib/ass';
import { hexToRgba } from '../lib/color';
import { StoredFontRecord } from '../lib/storage';
import { SectionHeading, SliderRow } from './StyleControls';
import { LoadedLibraryPreset, LuaMacroPanel } from './LuaMacroPanel';
import { StyleEditorModal } from './StyleEditorModal';

interface InspectorPanelProps {
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  project: ASSProject;
  activeStyle: ASSStyle;
  selectedLine: DialogueLine | null;
  particleCount: number;
  compiledAss: string;
  palettes: ColorPalette[];
  customFonts: StoredFontRecord[];
  currentTime: number;
  isPlaying: boolean;
  onUpdateStyle: (patch: Partial<ASSStyle>) => void;
  onSelectStyle: (styleName: string) => void;
  onCreateStyle: (name: string) => void;
  onUpdateParticles: (patch: Partial<ParticleConfig>) => void;
  onUpdateLine: (lineId: string, patch: Partial<DialogueLine>) => void;
  onSetLineKaraokeMode: (lineId: string, mode: KaraokeMode) => void;
  onDistributeSyllables: (lineId: string) => void;
  onResplitLineText: (lineId: string, text: string) => void;
  onUpdateSyllable: (lineId: string, sylId: string, patch: { text?: string; durationCs?: number; mode?: KaraokeMode }) => void;
  onUploadFont: (file: File) => void;
  onDeleteFont: (fontId: string) => void;
  onApplyPalette: (palette: ColorPalette) => void;
  onSavePalette: (name: string) => void;
  onDeletePalette: (paletteId: string) => void;
  onApplyRawAss: (raw: string) => void;
  onExportAss: () => void;
  onTapTimeSyllable: (lineId: string, sylIndex: number, tapTimeSec: number) => void;
  macroEventsCount: number;
  loadedLibraryPreset?: LoadedLibraryPreset | null;
  onMacroEventsChange: (events: DialogueLine[]) => void;
  onNotify: (msg: string) => void;
}

const TABS: Array<{ id: InspectorTab; label: string }> = [
  { id: 'assets', label: 'Fonts & Colors' },
  { id: 'karaoke', label: 'Karaoke' },
  { id: 'particles', label: 'Particles' },
  { id: 'lua', label: 'Lua / KE4' },
  { id: 'source', label: 'ASS' },
  { id: 'css', label: 'CSS' },
];

const SHAPE_OPTIONS: Array<{ id: ParticleShape; label: string; viewBox: string; svg: string }> = [
  { id: 'spark', label: 'Spark', viewBox: '-22 -22 44 44', svg: 'M0,-20 C1.5,-5.5 5.5,-1.5 20,0 C5.5,1.5 1.5,5.5 0,20 C-1.5,5.5 -5.5,1.5 -20,0 C-5.5,-1.5 -1.5,-5.5 0,-20Z' },
  { id: 'star', label: 'Star', viewBox: '-22 -22 44 44', svg: 'M0,-18 L4.2,-5.8 L17.1,-5.6 L6.8,2.2 L10.6,14.6 L0,7.2 L-10.6,14.6 L-6.8,2.2 L-17.1,-5.6 L-4.2,-5.8Z' },
  { id: 'diamond', label: 'Diamond', viewBox: '-20 -22 40 44', svg: 'M0,-18 L11,0 L0,18 L-11,0Z' },
  { id: 'circle', label: 'Orb', viewBox: '-20 -20 40 40', svg: 'M0,-12 A12,12 0 1,0 0,12 A12,12 0 1,0 0,-12Z' },
  { id: 'petal', label: 'Petal', viewBox: '-20 -22 40 44', svg: 'M0,-18 C11,-10 12,6 0,18 C-12,6 -11,-10 0,-18Z' },
  { id: 'heart', label: 'Heart', viewBox: '-22 -20 44 44', svg: 'M0,-5 C-7,-17 -20,-9 -17,3 C-15,12 -6,17 0,23 C6,17 15,12 17,3 C20,-9 7,-17 0,-5Z' },
  { id: 'note', label: 'Note', viewBox: '-18 -24 38 48', svg: 'M-4,14 C-10,14 -14,17 -12,20 C-10,23 -3,22 -1,18 L-1,-14 L14,-5 L1,13 C-4,12 -7,15 -5,18 C-3,20 2,19 4,16 L4,-20 L-8,-15 L-8,14Z' },
];

export function InspectorPanel({
  activeTab,
  onTabChange,
  project,
  activeStyle,
  selectedLine,
  particleCount,
  compiledAss,
  palettes,
  customFonts,
  currentTime,
  onUpdateStyle,
  onSelectStyle,
  onCreateStyle,
  onUpdateParticles,
  onUpdateLine,
  onSetLineKaraokeMode,
  onDistributeSyllables,
  onResplitLineText,
  onUpdateSyllable,
  onUploadFont,
  onDeleteFont,
  onApplyPalette,
  onSavePalette,
  onDeletePalette,
  onApplyRawAss,
  onExportAss,
  onTapTimeSyllable,
  macroEventsCount,
  loadedLibraryPreset,
  onMacroEventsChange,
  onNotify,
}: InspectorPanelProps) {
  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const [newPaletteName, setNewPaletteName] = useState('');
  const [showStyleModal, setShowStyleModal] = useState(false);
  const [rawDraft, setRawDraft] = useState(compiledAss);
  const [rawDirty, setRawDirty] = useState(false);
  const [copiedAss, setCopiedAss] = useState(false);
  const [copiedCss, setCopiedCss] = useState(false);
  const [splitInput, setSplitInput] = useState('');
  const [tapIndex, setTapIndex] = useState<number>(0);

  useEffect(() => {
    if (!rawDirty) {
      setRawDraft(compiledAss);
    }
  }, [compiledAss, rawDirty]);

  useEffect(() => {
    if (selectedLine) {
      setSplitInput(selectedLine.syllables.map((s) => s.text).join('/'));
      setTapIndex(0);
    }
  }, [selectedLine?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const previewSampleText = useMemo(() => {
    const plain = selectedLine ? getPlainTextFromLine(selectedLine).trim() : '';
    return plain || 'Karaoke Style Aa';
  }, [selectedLine]);

  const cssEquivalent = useMemo(() => {
    const stroke =
      activeStyle.borderStyle === 1 && activeStyle.outline > 0
        ? `${activeStyle.outline.toFixed(1)}px ${hexToRgba(activeStyle.outlineColor, activeStyle.outlineAlpha)}`
        : '0px transparent';
    const shadow =
      activeStyle.borderStyle === 1 && activeStyle.shadow > 0
        ? `${activeStyle.shadow.toFixed(1)}px ${activeStyle.shadow.toFixed(1)}px ${(activeStyle.blur * 2).toFixed(1)}px ${hexToRgba(activeStyle.backColor, activeStyle.backAlpha)}`
        : 'none';
    const transforms: string[] = [];
    if (activeStyle.scaleX !== 100 || activeStyle.scaleY !== 100) {
      transforms.push(`scale(${(activeStyle.scaleX / 100).toFixed(2)}, ${(activeStyle.scaleY / 100).toFixed(2)})`);
    }
    if (activeStyle.angle !== 0) transforms.push(`rotate(${-activeStyle.angle}deg)`);
    if (activeStyle.skewX !== 0) transforms.push(`skewX(${activeStyle.skewX}deg)`);
    return [
      `font-family: "${activeStyle.fontName}", sans-serif;`,
      `font-size: ${Math.round(activeStyle.fontSize)}px;`,
      `font-weight: ${activeStyle.bold ? 700 : 400};`,
      activeStyle.italic ? `font-style: italic;` : null,
      `letter-spacing: ${activeStyle.spacing}px;`,
      `color: ${hexToRgba(activeStyle.primaryColor, activeStyle.primaryAlpha)};`,
      `-webkit-text-stroke: ${stroke};`,
      `text-shadow: ${shadow};`,
      activeStyle.blur > 0 ? `filter: blur(${activeStyle.blur.toFixed(1)}px);` : null,
      transforms.length > 0 ? `transform: ${transforms.join(' ')};` : null,
    ]
      .filter(Boolean)
      .join('\n');
  }, [activeStyle]);

  const allFontFamilies = useMemo(() => {
    const customNames = customFonts.map((f) => f.familyName);
    const set = new Set<string>([...customNames, ...BUILTIN_FONTS, activeStyle.fontName]);
    return Array.from(set);
  }, [customFonts, activeStyle.fontName]);

  const handleCopy = async (text: string, type: 'ass' | 'css' = 'ass') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'css') {
        setCopiedCss(true);
        window.setTimeout(() => setCopiedCss(false), 1500);
        onNotify('Copied CSS properties');
      } else {
        setCopiedAss(true);
        window.setTimeout(() => setCopiedAss(false), 1500);
        onNotify('Copied ASS script');
      }
    } catch {
      onNotify('Clipboard unavailable in this frame');
    }
  };

  return (
    <aside className="flex flex-col h-full min-h-0 bg-white select-none">
      {/* Bauhaus Tab Strip */}
      <div className="shrink-0 flex items-center border-b-2 border-[#141413] bg-[#EAE5DA] overflow-x-auto">
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`px-3 py-2.5 text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer border-r border-[#141413]/25 ${
                active
                  ? 'bg-[#1D4ED8] text-white'
                  : 'text-[#141413] hover:bg-[#FFFFFF]/70'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="flex-1 min-h-0 overflow-y-auto studio-scroll px-4 py-3 select-text bg-white">


        {/* KARAOKE TAB */}
        {activeTab === 'karaoke' && (
          <div className="flex flex-col">
            {!selectedLine ? (
              <div className="py-8 text-center text-xs text-[#52504A]">
                Select a dialog line below to edit karaoke syllable timing.
              </div>
            ) : (
              <>
                <div className="pb-3 border-b-2 border-[#141413]/15">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-[#141413]">Syllable Splitter</span>
                    <span className="text-[11px] font-mono tabular-nums text-[#52504A] font-semibold">
                      {Math.round((selectedLine.end - selectedLine.start) * 100)}cs total
                    </span>
                  </div>
                  <p className="text-[11px] text-[#52504A] mb-2">
                    Insert <span className="font-mono font-bold text-[#D62828]">/</span> between syllables, then apply.
                  </p>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={splitInput}
                      onChange={(e) => setSplitInput(e.target.value)}
                      className="flex-1 bg-[#F4F1EA] border-2 border-[#141413] px-2 py-1.5 text-xs text-[#141413]"
                    />
                    <button
                      type="button"
                      onClick={() => onResplitLineText(selectedLine.id, splitInput)}
                      className="px-2.5 py-1.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white border-2 border-[#141413] text-xs font-bold whitespace-nowrap cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                </div>

                <SectionHeading title="Line Karaoke Mode" />
                <div className="grid grid-cols-3 border-2 border-[#141413] bg-[#F4F1EA] divide-x-2 divide-[#141413] mb-3">
                  {[
                    { id: 'kf' as KaraokeMode, label: '\\kf Sweep' },
                    { id: 'k' as KaraokeMode, label: '\\k Cut' },
                    { id: 'ko' as KaraokeMode, label: '\\ko Outline' },
                  ].map((m) => {
                    const active = selectedLine.syllables.every((s) => s.mode === m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onSetLineKaraokeMode(selectedLine.id, m.id)}
                        className={`py-1.5 text-xs font-mono font-bold transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#EAB308] text-[#141413]'
                            : 'text-[#52504A] hover:bg-[#EAE5DA] hover:text-[#141413]'
                        }`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 pb-3 border-b-2 border-[#141413]/15">
                  <button
                    type="button"
                    onClick={() => onDistributeSyllables(selectedLine.id)}
                    className="flex-1 py-1.5 px-2 bg-[#EAE5DA] hover:bg-[#EAB308] border-2 border-[#141413] text-xs text-[#141413] font-bold cursor-pointer"
                  >
                    Distribute Evenly
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const safeIdx = Math.min(tapIndex, selectedLine.syllables.length - 1);
                      onTapTimeSyllable(selectedLine.id, safeIdx, currentTime);
                      setTapIndex((prev) => (prev + 1) % selectedLine.syllables.length);
                    }}
                    className="flex-1 py-1.5 px-2 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white border-2 border-[#141413] text-xs font-bold cursor-pointer"
                    title="Sets end of highlighted syllable to current playhead time"
                  >
                    Tap #{Math.min(tapIndex + 1, selectedLine.syllables.length)}
                  </button>
                </div>

                <SectionHeading
                  title={`Syllables (${selectedLine.syllables.length})`}
                  action={
                    <span className="text-[11px] font-mono tabular-nums text-[#52504A]">
                      {selectedLine.actor || 'Dialogue'}
                    </span>
                  }
                />
                <div className="flex flex-col divide-y divide-[#141413]/20 border-2 border-[#141413] bg-white">
                  {selectedLine.syllables.map((syl, idx) => (
                    <div
                      key={syl.id}
                      onClick={() => setTapIndex(idx)}
                      className={`flex items-center gap-2 px-2 py-1.5 text-xs ${
                        tapIndex === idx ? 'bg-[#EAB308]/35' : 'hover:bg-[#F4F1EA]'
                      }`}
                    >
                      <span className="w-5 text-[10px] font-mono tabular-nums text-[#52504A] font-semibold">
                        {idx + 1}
                      </span>
                      <input
                        type="text"
                        value={syl.text}
                        onChange={(e) =>
                          onUpdateSyllable(selectedLine.id, syl.id, { text: e.target.value })
                        }
                        className="flex-1 min-w-0 bg-transparent border-b border-transparent focus:border-[#1D4ED8] outline-none text-[#141413] font-medium"
                      />
                      <select
                        value={syl.mode}
                        onChange={(e) =>
                          onUpdateSyllable(selectedLine.id, syl.id, {
                            mode: e.target.value as KaraokeMode,
                          })
                        }
                        className="bg-[#F4F1EA] border border-[#141413] px-1 py-0.5 text-[11px] font-mono text-[#141413]"
                      >
                        <option value="kf">\kf</option>
                        <option value="k">\k</option>
                        <option value="ko">\ko</option>
                      </select>
                      <div className="flex items-center gap-1 shrink-0">
                        <input
                          type="number"
                          min={1}
                          value={Math.round(syl.durationCs)}
                          onChange={(e) =>
                            onUpdateSyllable(selectedLine.id, syl.id, {
                              durationCs: Math.max(1, parseInt(e.target.value, 10) || 1),
                            })
                          }
                          className="no-spin w-12 bg-[#F4F1EA] border border-[#141413] px-1.5 py-0.5 text-right text-[11px] font-mono tabular-nums text-[#141413]"
                        />
                        <span className="text-[10px] font-mono text-[#52504A]">cs</span>
                      </div>
                    </div>
                  ))}
                </div>

                <SectionHeading title="Layer & Actor" />
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-[#52504A]">Actor / Speaker</span>
                    <input
                      type="text"
                      value={selectedLine.actor}
                      onChange={(e) => onUpdateLine(selectedLine.id, { actor: e.target.value })}
                      className="bg-[#F4F1EA] border-2 border-[#141413] px-2 py-1 text-xs text-[#141413]"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-[#52504A]">ASS Layer</span>
                    <input
                      type="number"
                      min={0}
                      value={selectedLine.layer}
                      onChange={(e) =>
                        onUpdateLine(selectedLine.id, {
                          layer: Math.max(0, parseInt(e.target.value, 10) || 0),
                        })
                      }
                      className="no-spin bg-[#F4F1EA] border-2 border-[#141413] px-2 py-1 text-xs font-mono tabular-nums text-[#141413]"
                    />
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* PARTICLES TAB */}
        {activeTab === 'particles' && (
          <div className="flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b-2 border-[#141413]/15">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#D62828]" />
                <div>
                  <div className="text-xs font-bold text-[#141413]">Vector Particle Generator</div>
                  <div className="text-[11px] text-[#52504A] tabular-nums">
                    {project.particles.enabled
                      ? `${particleCount} ASS \\p1 events compiled`
                      : 'Disabled'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onUpdateParticles({ enabled: !project.particles.enabled })}
                className={`px-3 py-1 border-2 border-[#141413] text-xs font-bold transition-colors cursor-pointer ${
                  project.particles.enabled
                    ? 'bg-[#D62828] text-white'
                    : 'bg-[#EAE5DA] text-[#141413]'
                }`}
              >
                {project.particles.enabled ? 'On' : 'Off'}
              </button>
            </div>

            <SectionHeading title="Shape (\p1 Vector)" />
            <div className="grid grid-cols-4 gap-1.5 pb-3 border-b-2 border-[#141413]/15">
              {SHAPE_OPTIONS.map((opt) => {
                const active = project.particles.shape === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateParticles({ shape: opt.id })}
                    className={`flex flex-col items-center gap-1 py-2 px-1 border-2 text-[11px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#EAB308] border-[#141413] text-[#141413]'
                        : 'bg-[#F4F1EA] border-[#141413]/30 text-[#52504A] hover:border-[#141413] hover:text-[#141413]'
                    }`}
                  >
                    <svg viewBox={opt.viewBox} className="w-4 h-4 fill-current">
                      <path d={opt.svg} />
                    </svg>
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            <SectionHeading title="Emission" />
            <div className="flex flex-col gap-3 pb-3 border-b-2 border-[#141413]/15">
              <div className="grid grid-cols-3 border-2 border-[#141413] bg-[#F4F1EA] divide-x-2 divide-[#141413]">
                {[
                  { id: 'sweep' as ParticleTrigger, label: 'Sweep' },
                  { id: 'syllable' as ParticleTrigger, label: 'Syllable' },
                  { id: 'line' as ParticleTrigger, label: 'Burst' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onUpdateParticles({ trigger: t.id })}
                    className={`py-1.5 text-xs font-bold cursor-pointer ${
                      project.particles.trigger === t.id
                        ? 'bg-[#1D4ED8] text-white'
                        : 'text-[#141413] hover:bg-[#EAE5DA]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 border-2 border-[#141413] bg-[#F4F1EA] divide-x-2 divide-[#141413]">
                <button
                  type="button"
                  onClick={() => onUpdateParticles({ scope: 'all' })}
                  className={`py-1.5 text-xs font-bold cursor-pointer ${
                    project.particles.scope === 'all'
                      ? 'bg-[#1D4ED8] text-white'
                      : 'text-[#141413] hover:bg-[#EAE5DA]'
                  }`}
                >
                  All Lines
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateParticles({ scope: 'selected' })}
                  className={`py-1.5 text-xs font-bold cursor-pointer ${
                    project.particles.scope === 'selected'
                      ? 'bg-[#1D4ED8] text-white'
                      : 'text-[#141413] hover:bg-[#EAE5DA]'
                  }`}
                >
                  Selected Line
                </button>
              </div>

              <SliderRow
                label="Count per Syllable"
                value={project.particles.countPerSyllable}
                min={1}
                max={12}
                onChange={(v) => onUpdateParticles({ countPerSyllable: v })}
              />
              <SliderRow
                label="Lifetime"
                value={project.particles.durationMs}
                min={250}
                max={2000}
                step={50}
                unit="ms"
                onChange={(v) => onUpdateParticles({ durationMs: v })}
              />
            </div>

            <SectionHeading title="Motion & Scale" />
            <div className="flex flex-col gap-3 pb-3 border-b-2 border-[#141413]/15">
              <div className="grid grid-cols-2 gap-3">
                <SliderRow
                  label="Spread X"
                  value={project.particles.spreadX}
                  min={0}
                  max={180}
                  unit="px"
                  onChange={(v) => onUpdateParticles({ spreadX: v })}
                />
                <SliderRow
                  label="Spread Y"
                  value={project.particles.spreadY}
                  min={0}
                  max={140}
                  unit="px"
                  onChange={(v) => onUpdateParticles({ spreadY: v })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <SliderRow
                  label="Drift X"
                  value={project.particles.driftX}
                  min={-160}
                  max={160}
                  unit="px"
                  onChange={(v) => onUpdateParticles({ driftX: v })}
                />
                <SliderRow
                  label="Drift Y"
                  value={project.particles.driftY}
                  min={-200}
                  max={200}
                  unit="px"
                  onChange={(v) => onUpdateParticles({ driftY: v })}
                />
              </div>
              <SliderRow
                label="Gravity"
                value={project.particles.gravity}
                min={-120}
                max={240}
                unit="px"
                onChange={(v) => onUpdateParticles({ gravity: v })}
              />
              <div className="grid grid-cols-2 gap-3">
                <SliderRow
                  label="Min Size"
                  value={project.particles.minSize}
                  min={15}
                  max={150}
                  unit="%"
                  onChange={(v) =>
                    onUpdateParticles({
                      minSize: Math.min(v, project.particles.maxSize),
                    })
                  }
                />
                <SliderRow
                  label="Max Size"
                  value={project.particles.maxSize}
                  min={20}
                  max={220}
                  unit="%"
                  onChange={(v) =>
                    onUpdateParticles({
                      maxSize: Math.max(v, project.particles.minSize),
                    })
                  }
                />
              </div>
              <SliderRow
                label="Rotation Spin"
                value={project.particles.spinDeg}
                min={0}
                max={360}
                unit="°"
                onChange={(v) => onUpdateParticles({ spinDeg: v })}
              />
              <SliderRow
                label="Glow Blur"
                value={project.particles.blur}
                min={0}
                max={8}
                step={0.2}
                unit="px"
                onChange={(v) => onUpdateParticles({ blur: v })}
              />
            </div>

            <SectionHeading title="Color & Seed" />
            <div className="flex flex-col gap-2.5">
              <select
                value={project.particles.colorSource}
                onChange={(e) =>
                  onUpdateParticles({
                    colorSource: e.target.value as ParticleConfig['colorSource'],
                  })
                }
                className="bg-[#F4F1EA] border-2 border-[#141413] px-2.5 py-1.5 text-xs font-medium text-[#141413]"
              >
                <option value="paletteCycle">Cycle Palette Colors</option>
                <option value="primary">Match Style Primary</option>
                <option value="secondary">Match Style Secondary</option>
                <option value="outline">Match Style Outline</option>
              </select>

              <div className="flex items-center gap-1.5">
                {project.particles.paletteColors.map((c, idx) => (
                  <label
                    key={`${c}_${idx}`}
                    className="w-7 h-7 border-2 border-[#141413] cursor-pointer overflow-hidden"
                    style={{ backgroundColor: c }}
                    title={`Particle swatch ${idx + 1}: ${c}`}
                  >
                    <input
                      type="color"
                      value={c}
                      onChange={(e) => {
                        const next = [...project.particles.paletteColors];
                        next[idx] = e.target.value.toUpperCase();
                        onUpdateParticles({ paletteColors: next });
                      }}
                      className="sr-only"
                    />
                  </label>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    onUpdateParticles({ seed: Math.floor(Math.random() * 99999) + 1 })
                  }
                  className="ml-auto flex items-center gap-1 px-2.5 py-1.5 bg-[#EAE5DA] hover:bg-[#EAB308] border-2 border-[#141413] text-xs font-bold text-[#141413] cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Reseed</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* FONTS & COLOR PALETTES TAB */}
        {activeTab === 'assets' && (
          <div className="flex flex-col">
            {/* Style Config Trigger */}
            <div className="pb-4 border-b-2 border-[#141413]/15">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#141413]">
                  Active Style
                </span>
                <span className="text-[11px] font-mono tabular-nums text-[#52504A]">
                  {project.styles.length} total
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowStyleModal(true)}
                className="w-full flex items-center justify-between gap-3 px-3 py-2.5 bg-[#F4F1EA] hover:bg-[#EAB308]/35 border-2 border-[#141413] transition-colors cursor-pointer text-left"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#141413] truncate">
                    {activeStyle.name}
                  </div>
                  <div className="flex items-center gap-1.5 mt-1">
                    <span className="text-[10px] font-mono text-[#52504A] truncate">
                      {activeStyle.fontName} · {Math.round(activeStyle.fontSize)}px
                    </span>
                    <span className="flex items-center gap-0.5 shrink-0">
                      {[
                        activeStyle.primaryColor,
                        activeStyle.secondaryColor,
                        activeStyle.outlineColor,
                        activeStyle.backColor,
                      ].map((hex, i) => (
                        <span
                          key={i}
                          className="w-2.5 h-2.5 border border-[#141413]"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </span>
                  </div>
                </div>
                <span className="shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 bg-[#1D4ED8] text-white border-2 border-[#141413] text-[11px] font-bold">
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Style</span>
                </span>
              </button>
            </div>

            <SectionHeading
              title="Custom Fonts"
              action={
                <span className="text-[11px] font-mono tabular-nums text-[#52504A]">
                  {customFonts.length} saved
                </span>
              }
            />
            <div className="pb-4 border-b-2 border-[#141413]/15">
              <input
                ref={fontInputRef}
                type="file"
                accept=".ttf,.otf,.woff,.woff2"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  files.forEach((file) => onUploadFont(file));
                  e.currentTarget.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fontInputRef.current?.click()}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-3 border-2 border-dashed border-[#141413] hover:bg-[#EAB308]/25 bg-[#F4F1EA] text-xs font-bold text-[#141413] transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Add local font (.ttf, .otf, .woff2)</span>
              </button>

              {customFonts.length > 0 ? (
                <div className="flex flex-col divide-y divide-[#141413]/20 mt-3 border-2 border-[#141413] bg-white">
                  {customFonts.map((font) => (
                    <div key={font.id} className="flex items-center justify-between gap-2 px-2.5 py-2">
                      <div className="min-w-0">
                        <div
                          className="text-sm text-[#141413] font-semibold truncate"
                          style={{ fontFamily: `"${font.familyName}", sans-serif` }}
                        >
                          {font.familyName}
                        </div>
                        <div className="text-[10px] font-mono tabular-nums text-[#52504A] truncate">
                          {font.format.toUpperCase()} · {Math.round(font.sizeBytes / 1024)} KB
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onUpdateStyle({ fontName: font.familyName })}
                          className="px-2 py-1 bg-[#EAE5DA] hover:bg-[#1D4ED8] hover:text-white border-2 border-[#141413] text-[11px] font-bold text-[#141413] cursor-pointer"
                        >
                          Use
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteFont(font.id)}
                          className="p-1 text-[#52504A] hover:text-[#D62828] cursor-pointer"
                          title="Delete saved font"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-2 mt-2.5 text-[11px] text-[#52504A]">
                  <Type className="w-3.5 h-3.5 shrink-0" />
                  <span>Stored in IndexedDB and injected directly into libass-wasm.</span>
                </div>
              )}
            </div>

            <SectionHeading title="Color Palettes" />
            <form
              className="flex gap-1.5 mb-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (newPaletteName.trim()) {
                  onSavePalette(newPaletteName.trim());
                  setNewPaletteName('');
                }
              }}
            >
              <input
                type="text"
                placeholder="Save current colors as..."
                value={newPaletteName}
                onChange={(e) => setNewPaletteName(e.target.value)}
                className="flex-1 bg-[#F4F1EA] border-2 border-[#141413] px-2 py-1.5 text-xs text-[#141413]"
              />
              <button
                type="submit"
                className="flex items-center gap-1 px-2.5 py-1.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white border-2 border-[#141413] font-bold text-xs whitespace-nowrap cursor-pointer"
              >
                <Palette className="w-3.5 h-3.5" />
                <span>Save</span>
              </button>
            </form>

            <div className="flex flex-col divide-y divide-[#141413]/20 border-2 border-[#141413] bg-white">
              {palettes.map((pal) => (
                <div key={pal.id} className="flex items-center justify-between gap-2 px-2.5 py-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#141413] truncate">{pal.name}</div>
                    <div className="flex items-center gap-1 mt-1">
                      {[pal.primaryColor, pal.secondaryColor, pal.outlineColor, pal.backColor].map(
                        (hex, i) => (
                          <span
                            key={i}
                            className="w-4 h-3 border border-[#141413]"
                            style={{ backgroundColor: hex }}
                          />
                        )
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onApplyPalette(pal)}
                      className="px-2 py-1 bg-[#EAE5DA] hover:bg-[#EAB308] border-2 border-[#141413] text-[11px] font-bold text-[#141413] cursor-pointer"
                    >
                      Apply
                    </button>
                    {!pal.builtIn && (
                      <button
                        type="button"
                        onClick={() => onDeletePalette(pal.id)}
                        className="p-1 text-[#52504A] hover:text-[#D62828] cursor-pointer"
                        title="Delete custom palette"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* LUA / KARA EFFECTOR TAB */}
        {activeTab === 'lua' && (
          <LuaMacroPanel
            project={project}
            selectedLine={selectedLine}
            macroEventsCount={macroEventsCount}
            loadedLibraryPreset={loadedLibraryPreset}
            onMacroEventsChange={onMacroEventsChange}
            onNotify={onNotify}
          />
        )}

        {/* ASS SOURCE TAB */}
        {activeTab === 'source' && (
          <div className="flex flex-col h-full min-h-[300px]">
            <div className="flex items-center justify-between gap-2 pb-2">
              <span className="text-xs font-semibold text-[#52504A]">
                {rawDirty ? 'Unsaved source edits' : 'Live compiled script'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleCopy(rawDraft)}
                  className="flex items-center gap-1 px-2 py-1 bg-[#EAE5DA] hover:bg-[#EAB308] border-2 border-[#141413] text-[11px] font-bold text-[#141413] cursor-pointer"
                >
                  {copiedAss ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedAss ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={onExportAss}
                  className="flex items-center gap-1 px-2 py-1 bg-[#1D4ED8] text-white border-2 border-[#141413] text-[11px] font-bold cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>Save</span>
                </button>
              </div>
            </div>

            <textarea
              value={rawDraft}
              onChange={(e) => {
                setRawDraft(e.target.value);
                setRawDirty(true);
              }}
              spellCheck={false}
              className="flex-1 min-h-[240px] w-full bg-[#F4F1EA] border-2 border-[#141413] p-2.5 text-[11px] leading-relaxed font-mono text-[#141413] resize-none studio-scroll"
            />

            {rawDirty && (
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setRawDraft(compiledAss);
                    setRawDirty(false);
                  }}
                  className="px-2.5 py-1 text-xs font-semibold text-[#52504A] hover:text-[#141413] cursor-pointer"
                >
                  Revert
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onApplyRawAss(rawDraft);
                    setRawDirty(false);
                  }}
                  className="px-3 py-1 bg-[#1D4ED8] text-white border-2 border-[#141413] text-xs font-bold cursor-pointer"
                >
                  Apply Edits
                </button>
              </div>
            )}
          </div>
        )}

        {/* CSS EQUIVALENT TAB */}
        {activeTab === 'css' && (
          <div className="flex flex-col">
            <SectionHeading
              title="CSS Equivalent"
              action={
                <button
                  type="button"
                  onClick={() => handleCopy(cssEquivalent, 'css')}
                  className="flex items-center gap-1 px-2 py-0.5 bg-[#EAE5DA] hover:bg-[#EAB308] border border-[#141413] text-[11px] font-bold text-[#141413] cursor-pointer"
                >
                  {copiedCss ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedCss ? 'Copied' : 'Copy'}</span>
                </button>
              }
            />
            <pre className="bg-[#F4F1EA] border-2 border-[#141413] p-2.5 text-[11px] leading-relaxed font-mono text-[#141413] overflow-x-auto select-all studio-scroll">
              {cssEquivalent}
            </pre>
          </div>
        )}
      </div>

      <StyleEditorModal
        open={showStyleModal}
        onClose={() => setShowStyleModal(false)}
        styles={project.styles}
        activeStyle={activeStyle}
        customFonts={customFonts}
        allFontFamilies={allFontFamilies}
        onSelectStyle={onSelectStyle}
        onCreateStyle={onCreateStyle}
        onUpdateStyle={onUpdateStyle}
        sampleText={previewSampleText}
      />
    </aside>
  );
}
