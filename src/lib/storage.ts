import { ASSProject, ColorPalette, CustomFontMeta } from '../types/ass';

const PROJECT_KEY = 'koma_ass_project_v1';
const PALETTES_KEY = 'koma_ass_palettes_v1';
const DB_NAME = 'koma_ass_fonts_db';
const STORE_NAME = 'fonts';

export interface StoredFontRecord extends CustomFontMeta {
  buffer: ArrayBuffer;
}

export function loadSavedProject(): ASSProject | null {
  try {
    const raw = localStorage.getItem(PROJECT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ASSProject;
    if (!parsed || !Array.isArray(parsed.styles) || !Array.isArray(parsed.lines)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveProjectToStorage(project: ASSProject): void {
  try {
    localStorage.setItem(PROJECT_KEY, JSON.stringify(project));
  } catch {
    // Ignore storage quota errors silently
  }
}

export function loadCustomPalettes(): ColorPalette[] {
  try {
    const raw = localStorage.getItem(PALETTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomPalettes(palettes: ColorPalette[]): void {
  try {
    localStorage.setItem(PALETTES_KEY, JSON.stringify(palettes));
  } catch {
    // Ignore storage errors
  }
}

function openFontDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveFontRecord(record: StoredFontRecord): Promise<void> {
  const db = await openFontDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllFontRecords(): Promise<StoredFontRecord[]> {
  try {
    const db = await openFontDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result ?? []) as StoredFontRecord[]);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function deleteFontRecord(id: string): Promise<void> {
  const db = await openFontDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function registerFontFace(familyName: string, buffer: ArrayBuffer): Promise<void> {
  if (typeof FontFace === 'undefined' || !document.fonts) return;
  const clone = buffer.slice(0);
  const face = new FontFace(familyName, clone);
  await face.load();
  document.fonts.add(face);
}

export function cleanFontFamilyName(fileName: string): string {
  const base = fileName.replace(/\.(ttf|otf|woff2?|ttc)$/i, '');
  return base
    .replace(/[-_]+/g, ' ')
    .replace(/\b(regular|bold|italic|medium|semibold|light|variable)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim() || base;
}
