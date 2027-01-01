import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Trash2, Upload } from 'lucide-react';
import { ASSProject, DialogueLine, MacroMode, MacroRunResult } from '../types/ass';
import { KARA_EFFECTOR_PRESETS } from '../data/karaEffectorPresets';
import {
  encodeAssetUrl,
  extractTemplateRowsFromAss,
  getTestLibraryFolders,
  TEST_LIBRARY_ENTRIES,
} from '../lib/testLibrary';
import { detectMacroMode, runLuaMacro } from '../lib/luaEngine';

export interface LoadedLibraryPreset {
  id: string;
  source: string;
  mode: MacroMode;
  seq: number;
}



interface LuaMacroPanelProps {
  project: ASSProject;
  selectedLine: DialogueLine | null;
  macroEventsCount: number;
  loadedLibraryPreset?: LoadedLibraryPreset | null;
  onMacroEventsChange: (events: DialogueLine[]) => void;
  onNotify: (msg: string) => void;
}

export function LuaMacroPanel({
  project,
  selectedLine,
  macroEventsCount,
  loadedLibraryPreset,
  onMacroEventsChange,
  onNotify,
}: LuaMacroPanelProps) {
  const [selectedPresetId, setSelectedPresetId] = useState<string>(KARA_EFFECTOR_PRESETS[0].id);
  const [source, setSource] = useState<string>(KARA_EFFECTOR_PRESETS[0].source);
  const [mode, setMode] = useState<MacroMode>(KARA_EFFECTOR_PRESETS[0].mode);
  const [scope, setScope] = useState<'selected' | 'all'>('all');
  const [isRunning, setIsRunning] = useState(false);
  const [isLoadingPreset, setIsLoadingPreset] = useState(false);
  const [lastResult, setLastResult] = useState<MacroRunResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const lastAppliedSeqRef = useRef<number>(-1);

  useEffect(() => {
    if (!loadedLibraryPreset) return;
    if (loadedLibraryPreset.seq === lastAppliedSeqRef.current) return;
    lastAppliedSeqRef.current = loadedLibraryPreset.seq;
    setSelectedPresetId(loadedLibraryPreset.id);
    setSource(loadedLibraryPreset.source);
    setMode(loadedLibraryPreset.mode);
  }, [loadedLibraryPreset]);

  const selectedBuiltinPreset = useMemo(
    () => KARA_EFFECTOR_PRESETS.find((p) => p.id === selectedPresetId) ?? null,
    [selectedPresetId]
  );

  const selectedLibraryEntry = useMemo(
    () => TEST_LIBRARY_ENTRIES.find((p) => p.id === selectedPresetId) ?? null,
    [selectedPresetId]
  );

  const libraryFolders = useMemo(() => getTestLibraryFolders(), []);

  const handleSelectPreset = async (id: string) => {
    const builtin = KARA_EFFECTOR_PRESETS.find((p) => p.id === id);
    if (builtin) {
      setSelectedPresetId(builtin.id);
      setSource(builtin.source);
      setMode(builtin.mode);
      return;
    }

    const libEntry = TEST_LIBRARY_ENTRIES.find((p) => p.id === id);
    if (!libEntry) return;

    setSelectedPresetId(libEntry.id);
    setIsLoadingPreset(true);
    try {
      const res = await fetch(encodeAssetUrl(libEntry.url));
      if (!res.ok) {
        throw new Error(`Failed to fetch ${libEntry.name}.ass`);
      }
      const raw = await res.text();
      const extracted = extractTemplateRowsFromAss(raw);
      setSource(extracted);
      setMode(detectMacroMode(extracted));
      onNotify(`Loaded preset: ${libEntry.folder} / ${libEntry.name}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : `Could not load ${libEntry.name}`);
    } finally {
      setIsLoadingPreset(false);
    }
  };



  const handleImportFile = async (file: File) => {
    const text = await file.text();
    const detected = detectMacroMode(text);
    setSelectedPresetId('custom-file');
    setSource(text);
    setMode(detected);
    onNotify(`Loaded ${file.name} (${detected === 'templater' ? 'KE4 Templater' : 'Lua macro'})`);
  };

  const handleRun = async () => {
    const targets = scope === 'selected' && selectedLine ? [selectedLine] : project.lines;
    if (targets.length === 0) {
      onNotify('No dialog lines available to process');
      return;
    }
    setIsRunning(true);
    try {
      const result = await runLuaMacro({
        source,
        mode,
        project,
        targetLines: targets,
      });
      setLastResult(result);
      if (result.ok) {
        onMacroEventsChange(result.events);
        onNotify(`Lua/KE4 generated ${result.events.length} FX event(s) in ${result.durationMs}ms`);
      } else {
        onNotify(`Lua error: ${result.error?.slice(0, 72) || 'execution failed'}`);
      }
    } finally {
      setIsRunning(false);
    }
  };

  const handleClearFx = () => {
    onMacroEventsChange([]);
    setLastResult(null);
    onNotify('Cleared Kara Effector / Lua FX layer');
  };

  const ke4Demos = KARA_EFFECTOR_PRESETS.filter((p) => p.group === 'Kara Effector Demos');
  const luaMacros = KARA_EFFECTOR_PRESETS.filter((p) => p.group === 'Lua / KE4 Macros');
  const activePresetDesc = selectedBuiltinPreset?.description ?? selectedLibraryEntry?.hint ?? '';

  return (
    <div className="flex flex-col gap-2.5 h-full min-h-[360px]">
      <input
        ref={fileInputRef}
        type="file"
        accept=".lua,.ass,.ssa,.txt"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImportFile(f);
          e.currentTarget.value = '';
        }}
      />

      {/* Header metadata bar */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b-2 border-[#141413]/15">
        <div className="min-w-0">
          <div className="text-xs font-bold text-[#141413]">Lua 5.4 · Kara Effector 4 · Yutils</div>
          <div className="text-[11px] text-[#52504A] truncate">
            {macroEventsCount > 0 ? `${macroEventsCount} active FX event(s) in preview` : `${TEST_LIBRARY_ENTRIES.length} test library presets ready`}
          </div>
        </div>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="shrink-0 flex items-center gap-1 px-2 py-1 bg-[#EAE5DA] hover:bg-[#EAB308] border-2 border-[#141413] text-[11px] font-bold text-[#141413] cursor-pointer"
          title="Import .lua macro or .ass Kara Effector template"
        >
          <Upload className="w-3 h-3" />
          <span>Load</span>
        </button>
      </div>

      {/* Preset selector + mode */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-1.5">
          <select
            aria-label="Kara Effector or Lua preset"
            value={selectedPresetId}
            onChange={(e) => handleSelectPreset(e.target.value)}
            disabled={isLoadingPreset}
            className="flex-1 min-w-0 bg-[#F4F1EA] border-2 border-[#141413] px-2 py-1 text-xs font-semibold text-[#141413]"
          >
            <optgroup label="Kara Effector 4 Official Demos">
              {ke4Demos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Lua / Yutils Macros">
              {luaMacros.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </optgroup>
            {libraryFolders.map(([folder, items]) => (
              <optgroup key={folder} label={`Test Library / ${folder} (${items.length})`}>
                {items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </optgroup>
            ))}
            {selectedPresetId === 'custom-file' && (
              <option value="custom-file">Imported File</option>
            )}
          </select>

          <div className="flex shrink-0 border-2 border-[#141413] bg-[#F4F1EA]">
            <button
              type="button"
              onClick={() => setMode('templater')}
              className={`px-2 py-1 text-[10px] font-bold cursor-pointer border-r border-[#141413] ${
                mode === 'templater' ? 'bg-[#EAB308] text-[#141413]' : 'text-[#52504A] hover:text-[#141413]'
              }`}
              title="Run Aegisub Karaoke Templater Comment: rows"
            >
              KE4
            </button>
            <button
              type="button"
              onClick={() => setMode('lua')}
              className={`px-2 py-1 text-[10px] font-bold cursor-pointer ${
                mode === 'lua' ? 'bg-[#EAB308] text-[#141413]' : 'text-[#52504A] hover:text-[#141413]'
              }`}
              title="Run direct Lua 5.4 script with emit()"
            >
              Lua
            </button>
          </div>
        </div>

        {(selectedLibraryEntry || activePresetDesc) && (
          <div className="text-[11px] leading-snug text-[#52504A]">
            {selectedLibraryEntry && (
              <span className="font-mono text-[10px] font-bold text-[#1D4ED8] mr-1.5">
                [{selectedLibraryEntry.folder}]
              </span>
            )}
            {isLoadingPreset ? 'Loading preset...' : activePresetDesc || 'Kara Effector 4 test library preset.'}
          </div>
        )}
      </div>



      {/* Editor */}
      <textarea
        ref={editorRef}
        value={source}
        onChange={(e) => setSource(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Tab') {
            e.preventDefault();
            const el = e.currentTarget;
            const s = el.selectionStart;
            const end = el.selectionEnd;
            setSource(source.slice(0, s) + '  ' + source.slice(end));
            window.requestAnimationFrame(() => {
              el.selectionStart = el.selectionEnd = s + 2;
            });
          } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            handleRun();
          }
        }}
        spellCheck={false}
        aria-label="Lua macro and Kara Effector template editor"
        className="flex-1 min-h-[160px] w-full bg-[#F4F1EA] border-2 border-[#141413] p-2 text-[11px] leading-relaxed font-mono text-[#141413] resize-y studio-scroll"
      />

      {/* Run / Scope / Clear controls */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <div className="flex border-2 border-[#141413] bg-[#F4F1EA]">
          <button
            type="button"
            onClick={() => setScope('all')}
            className={`px-2 py-1 text-[10px] font-bold cursor-pointer border-r border-[#141413] ${
              scope === 'all' ? 'bg-[#141413] text-white' : 'text-[#52504A] hover:text-[#141413]'
            }`}
          >
            All Lines
          </button>
          <button
            type="button"
            onClick={() => setScope('selected')}
            disabled={!selectedLine}
            className={`px-2 py-1 text-[10px] font-bold cursor-pointer disabled:opacity-40 ${
              scope === 'selected' ? 'bg-[#141413] text-white' : 'text-[#52504A] hover:text-[#141413]'
            }`}
          >
            Selected
          </button>
        </div>

        <button
          type="button"
          onClick={handleRun}
          disabled={isRunning}
          className="ml-auto flex items-center gap-1.5 px-3 py-1 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white border-2 border-[#141413] text-xs font-bold disabled:opacity-50 cursor-pointer"
          title="Execute macro (Ctrl+Enter)"
        >
          <Play className="w-3 h-3 fill-current" />
          <span>{isRunning ? 'Running...' : 'Run & Preview'}</span>
        </button>

        {macroEventsCount > 0 && (
          <button
            type="button"
            onClick={handleClearFx}
            className="flex items-center gap-1 px-2 py-1 bg-white hover:bg-[#D62828] hover:text-white text-[#D62828] border-2 border-[#141413] text-xs font-bold cursor-pointer"
            title="Clear generated Lua / KE4 FX events"
          >
            <Trash2 className="w-3 h-3" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {/* Console output */}
      <div className="border-2 border-[#141413] bg-[#141413] text-[#F4F1EA] font-mono text-[10px] leading-relaxed p-2 max-h-[115px] overflow-y-auto studio-scroll">
        {!lastResult ? (
          <div className="text-[#A8A49A]">
            Ready. Click Run &amp; Preview (or Ctrl+Enter) to execute in browser Lua 5.4 WASM with full ke4 &amp; Yutils libraries.
          </div>
        ) : lastResult.ok ? (
          <>
            <div className="text-[#EAB308] font-bold">
              OK · {lastResult.events.length} FX line(s) · {lastResult.durationMs}ms
            </div>
            {lastResult.logs.map((line, i) => (
              <div key={i} className="whitespace-pre-wrap break-all text-[#EAE5DA]">
                {line}
              </div>
            ))}
          </>
        ) : (
          <>
            <div className="text-[#F87171] font-bold">ERROR · {lastResult.error}</div>
            {lastResult.logs.map((line, i) => (
              <div key={i} className="whitespace-pre-wrap break-all text-[#EAE5DA]">
                {line}
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
