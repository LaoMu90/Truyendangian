import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface SavedBackgroundItem {
  id: string;
  name: string;
  description: string;
  prompt: string;
  tags: string[];
  settingId: string;
  timeOfDay: string;
  source: 'ai-image' | 'ai-svg' | 'upload';
  mimeType: string;
  fileName: string;
  imageUrl: string;
  createdAt: string;
}

export function getBackgroundLibraryDir(): string {
  const dataDir = process.env.APP_DATA_DIR?.trim();
  const baseDir = dataDir ? path.resolve(dataDir) : path.resolve(process.cwd(), '.lang-cuoi-data');
  return path.join(baseDir, 'backgrounds');
}

function getIndexPath(): string {
  return path.join(getBackgroundLibraryDir(), 'index.json');
}

function normalizeLookupText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function slugifyFileName(raw: string): string {
  const norm = normalizeLookupText(raw).replace(/\s+/g, '_').slice(0, 36);
  return norm || 'boicanh';
}

function extensionForMime(mimeType: string): string {
  const m = mimeType.toLowerCase();
  if (m.includes('svg')) return 'svg';
  if (m.includes('png')) return 'png';
  if (m.includes('webp')) return 'webp';
  return 'jpg';
}

export function listSavedBackgrounds(): SavedBackgroundItem[] {
  const dir = getBackgroundLibraryDir();
  const indexPath = getIndexPath();
  if (!fs.existsSync(indexPath)) return [];
  try {
    const raw = fs.readFileSync(indexPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item: any) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.fileName === 'string' &&
        fs.existsSync(path.join(dir, path.basename(item.fileName)))
    );
  } catch (err) {
    console.warn('[BackgroundLibrary] Could not read index:', err);
    return [];
  }
}

function writeIndex(items: SavedBackgroundItem[]): void {
  const dir = getBackgroundLibraryDir();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(getIndexPath(), JSON.stringify(items, null, 2), 'utf8');
}

export function findMatchingSavedBackground(query: {
  id?: string;
  name?: string;
}): SavedBackgroundItem | null {
  const items = listSavedBackgrounds();
  if (query.id) {
    const byId = items.find((i) => i.id === query.id);
    if (byId) return byId;
  }
  if (query.name && query.name.trim()) {
    const target = normalizeLookupText(query.name);
    if (!target) return null;
    const exact = items.find((i) => normalizeLookupText(i.name) === target);
    if (exact) return exact;
  }
  return null;
}

export function saveBackgroundToLibrary(input: {
  name: string;
  description?: string;
  prompt?: string;
  tags?: string[];
  settingId?: string;
  timeOfDay?: string;
  source: 'ai-image' | 'ai-svg' | 'upload';
  mimeType: string;
  buffer: Buffer;
}): SavedBackgroundItem {
  const dir = getBackgroundLibraryDir();
  fs.mkdirSync(dir, { recursive: true });

  const id = `bg_${crypto.randomBytes(6).toString('hex')}`;
  const slug = slugifyFileName(input.name);
  const ext = extensionForMime(input.mimeType);
  const fileName = `${slug}_${id}.${ext}`;
  const fullPath = path.join(dir, fileName);

  fs.writeFileSync(fullPath, input.buffer);

  const cleanTags = Array.from(
    new Set(
      (input.tags ?? [])
        .map((t) => String(t || '').trim())
        .filter(Boolean)
        .slice(0, 12)
    )
  );

  const item: SavedBackgroundItem = {
    id,
    name: input.name.trim() || 'Bối cảnh dân gian',
    description: (input.description || input.name).trim(),
    prompt: (input.prompt || '').trim(),
    tags: cleanTags,
    settingId: input.settingId || 'banyan_yard',
    timeOfDay: input.timeOfDay || 'morning',
    source: input.source,
    mimeType: input.mimeType,
    fileName,
    imageUrl: `/api/backgrounds/file/${encodeURIComponent(fileName)}`,
    createdAt: new Date().toISOString(),
  };

  const existing = listSavedBackgrounds();
  writeIndex([item, ...existing]);
  return item;
}

export function deleteSavedBackground(id: string): boolean {
  const dir = getBackgroundLibraryDir();
  const existing = listSavedBackgrounds();
  const target = existing.find((item) => item.id === id);
  if (!target) return false;

  const fullPath = path.join(dir, path.basename(target.fileName));
  if (fs.existsSync(fullPath)) {
    fs.rmSync(fullPath, { force: true });
  }
  writeIndex(existing.filter((item) => item.id !== id));
  return true;
}

export function resolveBackgroundFilePath(fileName: string): string | null {
  const safeName = path.basename(fileName);
  if (!safeName || safeName !== fileName || safeName.includes('..')) {
    return null;
  }
  const fullPath = path.join(getBackgroundLibraryDir(), safeName);
  if (!fs.existsSync(fullPath)) return null;
  return fullPath;
}
