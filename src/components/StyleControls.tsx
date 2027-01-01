import React from 'react';
import { cssToAssColor } from '../lib/color';

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (val: number) => void;
}

export function SliderRow({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
}: SliderRowProps) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[#52504A] font-medium">{label}</span>
        <span className="font-mono tabular-nums text-[#141413] font-semibold">
          {Number.isInteger(step) ? Math.round(value) : value.toFixed(1)}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="studio-slider w-full"
      />
    </div>
  );
}

interface ColorRowProps {
  label: string;
  hex: string;
  alpha: number;
  onChange: (hex: string, alpha: number) => void;
}

export function ColorRow({ label, hex, alpha, onChange }: ColorRowProps) {
  const assCode = cssToAssColor(hex, alpha);
  return (
    <div className="flex flex-col gap-1.5 py-2 border-b border-[#141413]/20 last:border-b-0">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-[#141413] font-semibold">{label}</span>
        <span className="text-[10px] font-mono tabular-nums text-[#52504A]">{assCode}</span>
      </div>
      <div className="flex items-center gap-2">
        <label className="relative w-7 h-7 border-2 border-[#141413] overflow-hidden shrink-0 cursor-pointer alpha-checker">
          <div
            className="w-full h-full"
            style={{ backgroundColor: hex, opacity: alpha }}
          />
          <input
            type="color"
            value={hex}
            onChange={(e) => onChange(e.target.value.toUpperCase(), alpha)}
            className="sr-only"
          />
        </label>
        <input
          type="text"
          value={hex}
          maxLength={7}
          onChange={(e) => {
            const v = e.target.value.toUpperCase();
            if (/^#[0-9A-F]{0,6}$/.test(v)) {
              onChange(v, alpha);
            }
          }}
          className="w-[74px] bg-white border-2 border-[#141413] px-1.5 py-1 text-xs font-mono tabular-nums text-[#141413] font-medium uppercase"
        />
        <div className="flex-1 flex items-center gap-1.5">
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={alpha}
            onChange={(e) => onChange(hex, parseFloat(e.target.value))}
            className="studio-slider flex-1"
            aria-label={`${label} opacity`}
          />
          <span className="w-8 text-right text-[11px] font-mono tabular-nums text-[#52504A] font-medium">
            {Math.round(alpha * 100)}%
          </span>
        </div>
      </div>
    </div>
  );
}

interface SectionHeadingProps {
  title: string;
  action?: React.ReactNode;
}

export function SectionHeading({ title, action }: SectionHeadingProps) {
  return (
    <div className="flex items-center justify-between pt-3.5 pb-2">
      <h3 className="text-xs font-bold text-[#141413] tracking-tight">{title}</h3>
      {action}
    </div>
  );
}
