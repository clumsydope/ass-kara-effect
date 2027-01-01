import React, { useEffect, useState } from 'react';
import { Plus, SlidersHorizontal, X } from 'lucide-react';
import { Alignment, ASSStyle } from '../types/ass';
import { StoredFontRecord } from '../lib/storage';
import { ColorRow, SectionHeading, SliderRow } from './StyleControls';
import { StylePreviewCanvas } from './StylePreviewCanvas';

const ALIGNMENT_GRID: Alignment[] = [7, 8, 9, 4, 5, 6, 1, 2, 3];

interface StyleEditorModalProps {
  open: boolean;
  onClose: () => void;
  styles: ASSStyle[];
  activeStyle: ASSStyle;
  customFonts: StoredFontRecord[];
  allFontFamilies: string[];
  onSelectStyle: (styleName: string) => void;
  onCreateStyle: (name: string) => void;
  onUpdateStyle: (patch: Partial<ASSStyle>) => void;
  sampleText?: string;
}

export function StyleEditorModal({
  open,
  onClose,
  styles,
  activeStyle,
  customFonts,
  allFontFamilies,
  onSelectStyle,
  onCreateStyle,
  onUpdateStyle,
  sampleText,
}: StyleEditorModalProps) {
  const [showNewStyle, setShowNewStyle] = useState(false);
  const [newStyleName, setNewStyleName] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);



  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#141413]/45"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Style Management & Editor"
        className="w-full max-w-[780px] max-h-[88vh] flex flex-col bg-white border-2 border-[#141413] shadow-[6px_6px_0_0_#141413] overflow-hidden"
      >
        {/* Bauhaus Modal Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-2.5 bg-[#EAE5DA] border-b-2 border-[#141413]">
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-4 h-4 shrink-0 text-[#141413]" />
            <h2 className="text-sm font-bold text-[#141413] truncate">
              Style Management &amp; Editor
            </h2>
            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 bg-[#EAB308] border border-[#141413] text-[#141413] shrink-0">
              {activeStyle.name}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close style editor"
            className="w-7 h-7 flex items-center justify-center border-2 border-[#141413] bg-white hover:bg-[#D62828] hover:text-white text-[#141413] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Style Selector Bar */}
        <div className="shrink-0 px-4 py-3 bg-[#F4F1EA] border-b-2 border-[#141413]">
          <div className="flex items-center gap-2">
            <label className="text-xs font-bold text-[#141413] shrink-0">Active Style</label>
            <select
              aria-label="Active ASS style"
              value={activeStyle.name}
              onChange={(e) => onSelectStyle(e.target.value)}
              className="flex-1 bg-white border-2 border-[#141413] px-2.5 py-1.5 text-xs font-semibold text-[#141413]"
            >
              {styles.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setShowNewStyle((v) => !v)}
              className="flex items-center gap-1 px-2.5 py-1.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white border-2 border-[#141413] text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
              title="Create new style"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Style</span>
            </button>
          </div>

          {showNewStyle && (
            <form
              className="flex items-center gap-2 mt-2.5 pt-2.5 border-t border-[#141413]/20"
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
                autoFocus
                placeholder="New style name"
                value={newStyleName}
                onChange={(e) => setNewStyleName(e.target.value)}
                className="flex-1 bg-white border-2 border-[#141413] px-2.5 py-1 text-xs text-[#141413]"
              />
              <button
                type="submit"
                className="px-3 py-1 bg-[#EAB308] hover:bg-[#EAB308]/85 text-[#141413] border-2 border-[#141413] font-bold text-xs cursor-pointer"
              >
                Create
              </button>
            </form>
          )}
        </div>

        {/* Scrollable 2-Column Style Editor Body */}
        <div className="flex-1 min-h-0 overflow-y-auto studio-scroll px-4 py-3 bg-white">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2">
            {/* Left Column: Typography + Colors */}
            <div className="flex flex-col">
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
              <div className="pb-2">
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
            </div>

            {/* Right Column: Preview + Stroke/Shadow/Filter + Transform/Alignment */}
            <div className="flex flex-col">
              <SectionHeading title="Preview" />
              <div className="pb-3 border-b-2 border-[#141413]/15">
                <StylePreviewCanvas style={activeStyle} sampleText={sampleText} height={96} />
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
                            onUpdateStyle({
                              [m.key]: Math.max(0, parseInt(e.target.value, 10) || 0),
                            } as Partial<ASSStyle>)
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
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="shrink-0 flex items-center justify-end px-4 py-2 bg-[#EAE5DA] border-t-2 border-[#141413]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white border-2 border-[#141413] text-xs font-bold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
