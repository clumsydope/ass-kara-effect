import React, { useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronDown, ChevronRight, FolderOpen, Play, Search, Trash2, Upload } from 'lucide-react';
import { ASSProject, DialogueLine, MacroMode, MacroRunResult } from '../types/ass';
import { KARA_EFFECTOR_PRESETS, KE4_API_DOCS } from '../data/karaEffectorPresets';
import testLibraryData from '../data/karaEffectorTestLibrary.json';
import { detectMacroMode, runLuaMacro } from '../lib/luaEngine';

interface TestLibraryEntry {
  id: string;
  name: string;
  folder: string;
  hint: string;
  url: string;
  lineCount: number;
}

const TEST_LIBRARY_ENTRIES = testLibraryData as TestLibraryEntry[];

function extractTemplateRowsFromAss(assText: string): string {
  const lines = assText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const out: string[] = [];
  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed.startsWith('Comment:')) continue;
    const body = trimmed.slice('Comment:'.length).trim();
    const parts: string[] = [];
    let cursor = 0;
    for (let i = 0; i < 9; i++) {
      const idx = body.indexOf(',', cursor);
      if (idx === -1) break;
      parts.push(body.slice(cursor, idx));
      cursor = idx + 1;
    }
    parts.push(body.slice(cursor));
    if (parts.length < 10) continue;
    const eff = parts[8].trim().toLowerCase();
    if (eff.startsWith('code') || eff.startsWith('template')) {
      out.push(trimmed);
    }
  }
  return out.length > 0 ? out.join('\n') : assText;
}

function encodeAssetUrl(rawUrl: string): string {
  return rawUrl
    .split('/')
    .map((seg, i) => (i === 0 ? seg : encodeURIComponent(seg)))
    .join('/');
}

interface LuaMacroPanelProps {
  project: ASSProject;
  selectedLine: DialogueLine | null;
  macroEventsCount: number;
  onMacroEventsChange: (events: DialogueLine[]) => void;
  onNotify: (msg: string) => void;
}

export function LuaMacroPanel({
  project,
  selectedLine,
  macroEventsCount,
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
  const [showApiRef, setShowApiRef] = useState(false);
  const [showLibraryBrowser, setShowLibraryBrowser] = useState(false);
  const [librarySearch, setLibrarySearch] = useState('');
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [apiSearch, setApiSearch] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);

  const selectedBuiltinPreset = useMemo(
    () => KARA_EFFECTOR_PRESETS.find((p) => p.id === selectedPresetId) ?? null,
    [selectedPresetId]
  );

  const selectedLibraryEntry = useMemo(
    () => TEST_LIBRARY_ENTRIES.find((p) => p.id === selectedPresetId) ?? null,
    [selectedPresetId]
  );

  const libraryFolders = useMemo(() => {
    const map = new Map<string, TestLibraryEntry[]>();
    for (const entry of TEST_LIBRARY_ENTRIES) {
      const list = map.get(entry.folder) ?? [];
      list.push(entry);
      map.set(entry.folder, list);
    }
    return Array.from(map.entries());
  }, []);

  const filteredLibraryFolders = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    if (!q) return libraryFolders;
    return libraryFolders
      .map(([folder, items]) => {
        const folderMatch = folder.toLowerCase().includes(q);
        const filtered = folderMatch
          ? items
          : items.filter(
              (item) =>
                item.name.toLowerCase().includes(q) ||
                item.hint.toLowerCase().includes(q)
            );
        return [folder, filtered] as [string, TestLibraryEntry[]];
      })
      .filter(([, items]) => items.length > 0);
  }, [libraryFolders, librarySearch]);

  const filteredDocs = useMemo(() => {
    const q = apiSearch.trim().toLowerCase();
    if (!q) return KE4_API_DOCS;
    return KE4_API_DOCS.filter(
      (d) =>
        d.category.toLowerCase().includes(q) ||
        d.sig.toLowerCase().includes(q) ||
        d.desc.toLowerCase().includes(q)
    );
  }, [apiSearch]);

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

  const toggleFolder = (folder: string) => {
    setExpandedFolders((prev) => ({ ...prev, [folder]: !prev[folder] }));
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

  const handleInsertSnippet = (snippet: string) => {
    const el = editorRef.current;
    if (!el) {
      setSource((prev) => `${prev}\n${snippet}`);
      return;
    }
    const start = el.selectionStart ?? source.length;
    const end = el.selectionEnd ?? source.length;
    const next = source.slice(0, start) + snippet + source.slice(end);
    setSource(next);
    window.requestAnimationFrame(() => {
      el.focus();
      el.selectionStart = el.selectionEnd = start + snippet.length;
    });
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

      {/* Collapsible Grouped Test Library Browser */}
      <div className="border-2 border-[#141413] bg-[#F4F1EA]">
        <button
          type="button"
          onClick={() => setShowLibraryBrowser((v) => !v)}
          className="w-full flex items-center justify-between px-2.5 py-1.5 text-[11px] font-bold text-[#141413] hover:bg-[#EAE5DA] cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            <FolderOpen className="w-3.5 h-3.5" />
            <span>Ass Test Library ({TEST_LIBRARY_ENTRIES.length} · {libraryFolders.length} folders)</span>
          </span>
          {showLibraryBrowser ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        </button>

        {showLibraryBrowser && (
          <div className="border-t-2 border-[#141413] bg-white p-2 flex flex-col gap-1.5">
            <div className="relative">
              <Search className="w-3 h-3 text-[#52504A] absolute left-2 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={librarySearch}
                onChange={(e) => setLibrarySearch(e.target.value)}
                placeholder="Search presets or folder..."
                className="w-full pl-6 pr-2 py-1 text-[11px] bg-[#F4F1EA] border border-[#141413] text-[#141413]"
              />
            </div>
            <div className="max-h-[190px] overflow-y-auto studio-scroll divide-y divide-[#141413]/15">
              {filteredLibraryFolders.map(([folder, items]) => {
                const isOpen = librarySearch.trim().length > 0 || !!expandedFolders[folder];
                return (
                  <div key={folder}>
                    <button
                      type="button"
                      onClick={() => toggleFolder(folder)}
                      className="w-full flex items-center justify-between px-1.5 py-1 bg-[#EAE5DA]/60 hover:bg-[#EAE5DA] text-[10px] font-bold text-[#141413] cursor-pointer"
                    >
                      <span className="flex items-center gap-1 truncate">
                        {isOpen ? (
                          <ChevronDown className="w-3 h-3 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3 h-3 shrink-0" />
                        )}
                        <span className="truncate font-mono">{folder}</span>
                      </span>
                      <span className="font-mono text-[#52504A] shrink-0 ml-1">{items.length}</span>
                    </button>
                    {isOpen && (
                      <div className="divide-y divide-[#141413]/10">
                        {items.map((item) => {
                          const active = item.id === selectedPresetId;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => handleSelectPreset(item.id)}
                              className={`w-full text-left pl-5 pr-2 py-1 text-[11px] transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#EAB308]/40 font-bold text-[#141413]'
                                  : 'hover:bg-[#F4F1EA] text-[#141413]'
                              }`}
                              title={item.hint || item.name}
                            >
                              <div className="truncate font-mono text-[10px]">{item.name}</div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
              {filteredLibraryFolders.length === 0 && (
                <div className="py-2 text-center text-[11px] text-[#52504A]">No matching presets.</div>
              )}
            </div>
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

      {/* Collapsible KE4 & Yutils API Quick Reference */}
      <div className="border-2 border-[#141413] bg-[#F4F1EA]">
        <button
          type="button"
          onClick={() => setShowApiRef((v) => !v)}
          className="w-full flex items-center justify-between px-2.5 py-1.5 text-[11px] font-bold text-[#141413] hover:bg-[#EAE5DA] cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5" />
            <span>KE4 &amp; Yutils API Reference ({KE4_API_DOCS.length})</span>
          </span>
          {showApiRef ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        </button>

        {showApiRef && (
          <div className="border-t-2 border-[#141413] bg-white p-2 flex flex-col gap-1.5">
            <div className="relative">
              <Search className="w-3 h-3 text-[#52504A] absolute left-2 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={apiSearch}
                onChange={(e) => setApiSearch(e.target.value)}
                placeholder="Filter functions (e.g. polar, color, shape)..."
                className="w-full pl-6 pr-2 py-1 text-[11px] bg-[#F4F1EA] border border-[#141413] text-[#141413]"
              />
            </div>
            <div className="max-h-[160px] overflow-y-auto studio-scroll divide-y divide-[#141413]/15">
              {filteredDocs.map((entry) => (
                <button
                  key={entry.sig}
                  type="button"
                  onClick={() => handleInsertSnippet(entry.snippet)}
                  className="w-full text-left py-1.5 px-1 hover:bg-[#EAB308]/25 transition-colors cursor-pointer"
                  title={`Click to insert: ${entry.snippet}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold text-[#1D4ED8] truncate">
                      {entry.sig}
                    </span>
                    <span className="text-[9px] uppercase font-bold text-[#52504A] shrink-0">
                      {entry.category}
                    </span>
                  </div>
                  <div className="text-[10px] text-[#52504A]">{entry.desc}</div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
