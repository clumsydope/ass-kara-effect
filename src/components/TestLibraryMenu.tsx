import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, FolderOpen, Search, X } from 'lucide-react';
import {
  getTestLibraryFolders,
  TEST_LIBRARY_ENTRIES,
  TestLibraryEntry,
} from '../lib/testLibrary';

interface TestLibraryMenuProps {
  activePresetId: string | null;
  onSelectEntry: (entry: TestLibraryEntry) => void;
}

export function TestLibraryMenu({ activePresetId, onSelectEntry }: TestLibraryMenuProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number }>({ top: 40, left: 120 });

  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const libraryFolders = useMemo(() => getTestLibraryFolders(), []);

  const filteredFolders = useMemo(() => {
    const q = search.trim().toLowerCase();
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
  }, [libraryFolders, search]);

  useEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      const popoverW = 300;
      const maxLeft = Math.max(8, window.innerWidth - popoverW - 8);
      setPopoverPos({
        top: Math.round(rect.bottom + 6),
        left: Math.min(Math.round(rect.left), maxLeft),
      });
    };

    updatePosition();
    window.requestAnimationFrame(() => searchInputRef.current?.focus());

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current?.contains(target) ||
        buttonRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    window.addEventListener('resize', updatePosition);
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const toggleFolder = (folder: string) => {
    setExpandedFolders((prev) => ({ ...prev, [folder]: !prev[folder] }));
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={`ASS Test Library (${TEST_LIBRARY_ENTRIES.length} presets · ${libraryFolders.length} folders)`}
        aria-label="Open ASS Test Library"
        className={`w-7 h-7 flex items-center justify-center transition-colors cursor-pointer ${
          open
            ? 'bg-[#EAB308] text-[#141413]'
            : 'text-[#141413] hover:bg-[#EAE5DA]'
        }`}
      >
        <span className="material-symbols-outlined text-[18px]">
          {open ? 'folder_open' : 'folder'}
        </span>
      </button>

      {open && (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label="ASS Test Library"
          style={{ top: `${popoverPos.top}px`, left: `${popoverPos.left}px` }}
          className="fixed z-50 w-[300px] max-w-[calc(100vw-16px)] bg-white border-2 border-[#141413] shadow-[4px_4px_0_0_#141413] flex flex-col"
        >
          {/* Bauhaus popover header */}
          <div className="flex items-center justify-between gap-2 px-2.5 py-2 bg-[#EAE5DA] border-b-2 border-[#141413]">
            <div className="flex items-center gap-1.5 min-w-0">
              <FolderOpen className="w-3.5 h-3.5 shrink-0 text-[#141413]" />
              <span className="text-[11px] font-bold text-[#141413] truncate">
                ASS Test Library
              </span>
              <span className="text-[10px] font-mono tabular-nums text-[#52504A] shrink-0">
                {TEST_LIBRARY_ENTRIES.length} · {libraryFolders.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close ASS Test Library"
              className="w-5 h-5 flex items-center justify-center text-[#141413] hover:bg-[#D62828] hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Search */}
          <div className="p-2 border-b-2 border-[#141413] bg-[#F4F1EA]">
            <div className="relative">
              <Search className="w-3 h-3 text-[#52504A] absolute left-2 top-1/2 -translate-y-1/2" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search presets or folder..."
                className="w-full pl-6 pr-2 py-1 text-[11px] bg-white border border-[#141413] text-[#141413]"
              />
            </div>
          </div>

          {/* Grouped folder list */}
          <div className="max-h-[360px] overflow-y-auto studio-scroll divide-y divide-[#141413]/15 bg-white">
            {filteredFolders.map(([folder, items]) => {
              const isOpen = search.trim().length > 0 || !!expandedFolders[folder];
              return (
                <div key={folder}>
                  <button
                    type="button"
                    onClick={() => toggleFolder(folder)}
                    className="w-full flex items-center justify-between px-2 py-1.5 bg-[#EAE5DA]/60 hover:bg-[#EAE5DA] text-[10px] font-bold text-[#141413] cursor-pointer"
                  >
                    <span className="flex items-center gap-1 truncate">
                      {isOpen ? (
                        <ChevronDown className="w-3 h-3 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3 h-3 shrink-0" />
                      )}
                      <span className="truncate font-mono">{folder}</span>
                    </span>
                    <span className="font-mono tabular-nums text-[#52504A] shrink-0 ml-1">
                      {items.length}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="divide-y divide-[#141413]/10">
                      {items.map((item) => {
                        const active = item.id === activePresetId;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              onSelectEntry(item);
                              setOpen(false);
                            }}
                            className={`w-full text-left pl-6 pr-2.5 py-1.5 text-[11px] transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#EAB308]/45 font-bold text-[#141413]'
                                : 'hover:bg-[#F4F1EA] text-[#141413]'
                            }`}
                            title={item.hint || item.name}
                          >
                            <div className="truncate font-mono text-[10px]">{item.name}</div>
                            {item.hint && (
                              <div className="truncate text-[10px] text-[#52504A] mt-0.5">
                                {item.hint}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
            {filteredFolders.length === 0 && (
              <div className="py-4 text-center text-[11px] text-[#52504A]">
                No matching presets.
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
