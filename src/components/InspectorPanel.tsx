import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Palette,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import {
  Alignment,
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
import { hexToRgba } from '../lib/color';
import { StoredFontRecord } from '../lib/storage';
import { ColorRow, SectionHeading, SliderRow } from './StyleControls';
import { LuaMacroPanel } from './LuaMacroPanel';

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
  onMacroEventsChange: (events: DialogueLine[]) => void;
  onNotify: (msg: string) => void;
}

const TABS: Array<{ id: InspectorTab; label: string }> = [
  { id: 'style', label: 'Style' },
  { id: 'karaoke', label: 'Karaoke' },
  { id: 'particles', label: 'Particles' },
  { id: 'lua', label: 'Lua / KE4' },
  { id: 'assets', label: 'Fonts & Colors' },
  { id: 'source', label: 'ASS' },
];

const ALIGNMENT_GRID: Alignment[] = [7, 8, 9, 4, 5, 6, 1, 2, 3];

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
  onMacroEventsChange,
  onNotify,
}: InspectorPanelProps) {
  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const [newPaletteName, setNewPaletteName] = useState('');
  const [newStyleName, setNewStyleName] = useState('');
  const [showNewStyle, setShowNewStyle] = useState(false);
  const [rawDraft, setRawDraft] = useState(compiledAss);
  const [rawDirty, setRawDirty] = useState(false);
  const [copiedCss, setCopiedCss] = useState(false);
  const [copiedAss, setCopiedAss] = useState(false);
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

  const cssEquivalent = useMemo(() => {
    const stroke = activeStyle.borderStyle === 1 && activeStyle.outline > 0
      ? `${activeStyle.outline.toFixed(1)}px ${hexToRgba(activeStyle.outlineColor, activeStyle.outlineAlpha)}`
      : '0px transparent';
    const shadow = activeStyle.borderStyle === 1 && activeStyle.shadow > 0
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

  const handleCopy = async (text: string, type: 'css' | 'ass') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'css') {
        setCopiedCss(true);
        window.setTimeout(() => setCopiedCss(false), 1500);
      } else {
        setCopiedAss(true);
        window.setTimeout(() => setCopiedAss(false), 1500);
      }
      onNotify(type === 'css' ? 'Copied CSS properties' : 'Copied ASS script');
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
        {/* STYLE TAB */}
        {activeTab === 'style' && (
          <div className="flex flex-col">
            <div className="flex items-center gap-2 pb-3 border-b-2 border-[#141413]/15">
              <select
                aria-label="Active ASS style"
                value={activeStyle.name}
                onChange={(e) => onSelectStyle(e.target.value)}
                className="flex-1 bg-[#F4F1EA] border-2 border-[#141413] px-2.5 py-1.5 text-xs font-semibold text-[#141413]"
              >
                {project.styles.map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setShowNewStyle((v) => !v)}
                className="p-1.5 bg-[#EAE5DA] hover:bg-[#EAB308] border-2 border-[#141413] text-[#141413] cursor-pointer"
                title="Create new style"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {showNewStyle && (
              <form
                className="flex items-center gap-2 py-2.5 border-b border-[#141413]/20"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (newStyleName.trim()) {
                    onCreateStyle(newStyleName.trim());
                    setNewStyleName('');
                    setShowNewStyle(false);
                  }
                }}
              >
                <input
                  type="text"
                  placeholder="New style name"
                  value={newStyleName}
                  onChange={(e) => setNewStyleName(e.target.value)}
                  className="flex-1 bg-white border-2 border-[#141413] px-2 py-1 text-xs text-[#141413]"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1 bg-[#1D4ED8] text-white border-2 border-[#141413] font-bold text-xs cursor-pointer"
                >
                  Add
                </button>
              </form>
            )}

            <SectionHeading title="Typography" />
            <div className="flex flex-col gap-3 pb-3 border-b-2 border-[#141413]/15">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-[#52504A]">Font Family</label>
                <select
                  value={activeStyle.fontName}
                  onChange={(e) => onUpdateStyle({ fontName: e.target.value })}
                  className="bg-[#F4F1EA] border-2 border-[#141413] px-2.5 py-1.5 text-xs font-medium text-[#141413]"
                >
                  {customFonts.length > 0 && (
                    <optgroup label="Uploaded Fonts">
                      {customFonts.map((f) => (
                        <option key={f.id} value={f.familyName}>
                          {f.familyName}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="Built-in & System">
                    {allFontFamilies
                      .filter((name) => !customFonts.some((f) => f.familyName === name))
                      .map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                  </optgroup>
                </select>
              </div>

              <SliderRow
                label="Font Size"
                value={activeStyle.fontSize}
                min={18}
                max={160}
                unit="px"
                onChange={(v) => onUpdateStyle({ fontSize: v })}
              />

              <SliderRow
                label="Letter Spacing"
                value={activeStyle.spacing}
                min={-4}
                max={24}
                step={0.5}
                unit="px"
                onChange={(v) => onUpdateStyle({ spacing: v })}
              />

              <div className="grid grid-cols-4 border-2 border-[#141413] bg-[#F4F1EA] divide-x-2 divide-[#141413]">
                {[
                  { key: 'bold', label: 'B', cls: 'font-bold', active: activeStyle.bold },
                  { key: 'italic', label: 'I', cls: 'italic', active: activeStyle.italic },
                  { key: 'underline', label: 'U', cls: 'underline', active: activeStyle.underline },
                  { key: 'strikeOut', label: 'S', cls: 'line-through', active: activeStyle.strikeOut },
                ].map((btn) => (
                  <button
                    key={btn.key}
                    type="button"
                    onClick={() =>
                      onUpdateStyle({ [btn.key]: !btn.active } as Partial<ASSStyle>)
                    }
                    className={`py-1.5 text-xs transition-colors cursor-pointer ${btn.cls} ${
                      btn.active
                        ? 'bg-[#EAB308] text-[#141413]'
                        : 'text-[#52504A] hover:bg-[#EAE5DA] hover:text-[#141413]'
                    }`}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            </div>

            <SectionHeading title="Colors & Opacity" />
            <div className="pb-2 border-b-2 border-[#141413]/15">
              <ColorRow
                label="Primary Fill (Sung)"
                hex={activeStyle.primaryColor}
                alpha={activeStyle.primaryAlpha}
                onChange={(hex, alpha) => onUpdateStyle({ primaryColor: hex, primaryAlpha: alpha })}
              />
              <ColorRow
                label="Secondary Fill (Unsung)"
                hex={activeStyle.secondaryColor}
                alpha={activeStyle.secondaryAlpha}
                onChange={(hex, alpha) => onUpdateStyle({ secondaryColor: hex, secondaryAlpha: alpha })}
              />
              <ColorRow
                label="Outline / Stroke"
                hex={activeStyle.outlineColor}
                alpha={activeStyle.outlineAlpha}
                onChange={(hex, alpha) => onUpdateStyle({ outlineColor: hex, outlineAlpha: alpha })}
              />
              <ColorRow
                label="Shadow / Box Back"
                hex={activeStyle.backColor}
                alpha={activeStyle.backAlpha}
                onChange={(hex, alpha) => onUpdateStyle({ backColor: hex, backAlpha: alpha })}
              />
            </div>

            <SectionHeading title="Stroke, Shadow & Filter" />
            <div className="flex flex-col gap-3 pb-3 border-b-2 border-[#141413]/15">
              <div className="grid grid-cols-2 border-2 border-[#141413] bg-[#F4F1EA] divide-x-2 divide-[#141413]">
                <button
                  type="button"
                  onClick={() => onUpdateStyle({ borderStyle: 1 })}
                  className={`py-1.5 text-xs font-bold cursor-pointer ${
                    activeStyle.borderStyle === 1
                      ? 'bg-[#1D4ED8] text-white'
                      : 'text-[#141413] hover:bg-[#EAE5DA]'
                  }`}
                >
                  Outline
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateStyle({ borderStyle: 3 })}
                  className={`py-1.5 text-xs font-bold cursor-pointer ${
                    activeStyle.borderStyle === 3
                      ? 'bg-[#1D4ED8] text-white'
                      : 'text-[#141413] hover:bg-[#EAE5DA]'
                  }`}
                >
                  Opaque Box
                </button>
              </div>
              <SliderRow
                label={activeStyle.borderStyle === 3 ? 'Box Padding' : 'Outline Width'}
                value={activeStyle.outline}
                min={0}
                max={20}
                step={0.5}
                unit="px"
                onChange={(v) => onUpdateStyle({ outline: v })}
              />
              <SliderRow
                label="Drop Shadow"
                value={activeStyle.shadow}
                min={0}
                max={16}
                step={0.5}
                unit="px"
                onChange={(v) => onUpdateStyle({ shadow: v })}
              />
              <SliderRow
                label="Edge Blur (\blur)"
                value={activeStyle.blur}
                min={0}
                max={12}
                step={0.2}
                unit="px"
                onChange={(v) => onUpdateStyle({ blur: v })}
              />
            </div>

            <SectionHeading title="Transform & Alignment" />
            <div className="flex flex-col gap-3 pb-3 border-b-2 border-[#141413]/15">
              <div className="flex gap-3 items-start">
                <div className="grid grid-cols-3 shrink-0 bg-[#F4F1EA] border-2 border-[#141413]">
                  {ALIGNMENT_GRID.map((an) => (
                    <button
                      key={an}
                      type="button"
                      onClick={() => onUpdateStyle({ alignment: an })}
                      className={`w-7 h-7 text-[11px] font-mono tabular-nums cursor-pointer transition-colors border border-[#141413]/20 ${
                        activeStyle.alignment === an
                          ? 'bg-[#1D4ED8] text-white font-bold'
                          : 'text-[#141413] hover:bg-[#EAB308]/40'
                      }`}
                      title={`Alignment \\an${an}`}
                    >
                      {an}
                    </button>
                  ))}
                </div>

                <div className="flex-1 grid grid-cols-3 gap-1.5">
                  {[
                    { label: 'Margin L', key: 'marginL', val: activeStyle.marginL },
                    { label: 'Margin R', key: 'marginR', val: activeStyle.marginR },
                    { label: 'Margin V', key: 'marginV', val: activeStyle.marginV },
                  ].map((m) => (
                    <div key={m.key} className="flex flex-col gap-1">
                      <span className="text-[10px] font-semibold text-[#52504A]">{m.label}</span>
                      <input
                        type="number"
                        value={m.val}
                        onChange={(e) =>
                          onUpdateStyle({ [m.key]: Math.max(0, parseInt(e.target.value, 10) || 0) } as Partial<ASSStyle>)
                        }
                        className="no-spin bg-[#F4F1EA] border-2 border-[#141413] px-1.5 py-1 text-xs font-mono tabular-nums text-[#141413] font-medium w-full"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <SliderRow
                  label="Scale X"
                  value={activeStyle.scaleX}
                  min={50}
                  max={200}
                  unit="%"
                  onChange={(v) => onUpdateStyle({ scaleX: v })}
                />
                <SliderRow
                  label="Scale Y"
                  value={activeStyle.scaleY}
                  min={50}
                  max={200}
                  unit="%"
                  onChange={(v) => onUpdateStyle({ scaleY: v })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <SliderRow
                  label="Rotate"
                  value={activeStyle.angle}
                  min={-45}
                  max={45}
                  unit="°"
                  onChange={(v) => onUpdateStyle({ angle: v })}
                />
                <SliderRow
                  label="Skew (\fax)"
                  value={activeStyle.skewX}
                  min={-30}
                  max={30}
                  unit="°"
                  onChange={(v) => onUpdateStyle({ skewX: v })}
                />
              </div>
            </div>

            <SectionHeading
              title="CSS Equivalent"
              action={
                <button
                  type="button"
                  onClick={() => handleCopy(cssEquivalent, 'css')}
                  className="flex items-center gap-1 text-[11px] font-bold text-[#1D4ED8] hover:underline cursor-pointer"
                >
                  {copiedCss ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedCss ? 'Copied' : 'Copy'}</span>
                </button>
              }
            />
            <pre className="bg-[#F4F1EA] border-2 border-[#141413] p-2.5 text-[11px] leading-relaxed font-mono text-[#141413] overflow-x-auto select-all">
              {cssEquivalent}
            </pre>
          </div>
        )}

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
                  onClick={() => handleCopy(rawDraft, 'ass')}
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
      </div>
    </aside>
  );
}
