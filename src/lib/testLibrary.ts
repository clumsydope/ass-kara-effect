import testLibraryData from '../data/karaEffectorTestLibrary.json';

export interface TestLibraryEntry {
  id: string;
  name: string;
  folder: string;
  hint: string;
  url: string;
  lineCount: number;
}

export const TEST_LIBRARY_ENTRIES = testLibraryData as TestLibraryEntry[];

export function getTestLibraryFolders(): Array<[string, TestLibraryEntry[]]> {
  const map = new Map<string, TestLibraryEntry[]>();
  for (const entry of TEST_LIBRARY_ENTRIES) {
    const list = map.get(entry.folder) ?? [];
    list.push(entry);
    map.set(entry.folder, list);
  }
  return Array.from(map.entries());
}

export function extractTemplateRowsFromAss(assText: string): string {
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

export function encodeAssetUrl(rawUrl: string): string {
  return rawUrl
    .split('/')
    .map((seg, i) => (i === 0 ? seg : encodeURIComponent(seg)))
    .join('/');
}
