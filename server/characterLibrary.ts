import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface SavedCharacterSprite {
  id: string;
  name: string;
  role: string;
  prompt: string;
  gender: 'male' | 'female';
  ageGroup: 'child' | 'young' | 'adult' | 'elder';
  source: 'ai-image' | 'ai-svg' | 'upload';
  mimeType: string;
  fileName: string;
  imageUrl: string;
  createdAt: string;
}

export function getCharacterLibraryDir(): string {
  const dataDir = process.env.APP_DATA_DIR?.trim();
  const baseDir = dataDir ? path.resolve(dataDir) : path.resolve(process.cwd(), '.lang-cuoi-data');
  return path.join(baseDir, 'characters');
}

function getIndexPath(): string {
  return path.join(getCharacterLibraryDir(), 'index.json');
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
  return norm || 'nhanvat';
}

function extensionForMime(mimeType: string): string {
  const lower = (mimeType || '').toLowerCase();
  if (lower.includes('png')) return '.png';
  if (lower.includes('webp')) return '.webp';
  if (lower.includes('svg')) return '.svg';
  return '.jpg';
}

function ensureDir() {
  const dir = getCharacterLibraryDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function readIndex(): SavedCharacterSprite[] {
  const indexPath = getIndexPath();
  if (!fs.existsSync(indexPath)) return [];
  try {
    const raw = fs.readFileSync(indexPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const dir = getCharacterLibraryDir();
    return parsed.filter(
      (item): item is SavedCharacterSprite =>
        Boolean(item && typeof item.id === 'string' && typeof item.fileName === 'string') &&
        fs.existsSync(path.join(dir, path.basename(item.fileName)))
    );
  } catch {
    return [];
  }
}

function writeIndex(items: SavedCharacterSprite[]) {
  ensureDir();
  fs.writeFileSync(getIndexPath(), JSON.stringify(items, null, 2), 'utf8');
}

export function listSavedCharacters(): SavedCharacterSprite[] {
  return readIndex();
}

export function findMatchingSavedCharacter(query: {
  id?: string;
  name?: string;
}): SavedCharacterSprite | undefined {
  const items = readIndex();
  if (query.id) {
    const byId = items.find((i) => i.id === query.id);
    if (byId) return byId;
  }
  const target = normalizeLookupText(query.name || '');
  if (!target) return undefined;

  const exact = items.find((i) => normalizeLookupText(i.name) === target);
  if (exact) return exact;

  // Match if one name cleanly contains the other (min 4 chars)
  if (target.length >= 4) {
    const partial = items.find((i) => {
      const n = normalizeLookupText(i.name);
      return n.length >= 4 && (n.includes(target) || target.includes(n));
    });
    if (partial) return partial;
  }
  return undefined;
}

export function saveCharacterToLibrary(input: {
  name: string;
  role: string;
  prompt: string;
  gender: 'male' | 'female';
  ageGroup: 'child' | 'young' | 'adult' | 'elder';
  source: 'ai-image' | 'ai-svg' | 'upload';
  mimeType: string;
  buffer: Buffer;
}): SavedCharacterSprite {
  ensureDir();
  const id = `ch_${crypto.randomBytes(6).toString('hex')}`;
  const ext = extensionForMime(input.mimeType);
  const fileName = `${slugifyFileName(input.name)}_${id}${ext}`;
  const fullPath = path.join(getCharacterLibraryDir(), fileName);
  fs.writeFileSync(fullPath, input.buffer);

  const item: SavedCharacterSprite = {
    id,
    name: input.name.trim() || 'Nhân vật dân gian',
    role: input.role.trim(),
    prompt: input.prompt.trim(),
    gender: input.gender === 'female' ? 'female' : 'male',
    ageGroup: ['child', 'young', 'adult', 'elder'].includes(input.ageGroup) ? input.ageGroup : 'adult',
    source: input.source,
    mimeType: input.mimeType,
    fileName,
    imageUrl: `/api/characters/file/${encodeURIComponent(fileName)}`,
    createdAt: new Date().toISOString(),
  };

  const items = readIndex();
  items.unshift(item);
  writeIndex(items);
  return item;
}

export function deleteSavedCharacter(id: string): boolean {
  const items = readIndex();
  const found = items.find((i) => i.id === id);
  if (!found) return false;
  const remaining = items.filter((i) => i.id !== id);
  writeIndex(remaining);
  try {
    const filePath = path.join(getCharacterLibraryDir(), path.basename(found.fileName));
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // Ignore file unlink errors
  }
  return true;
}

export function resolveCharacterFilePath(fileName: string): string | null {
  const safeName = path.basename(fileName);
  if (!safeName || safeName !== fileName) return null;
  const fullPath = path.join(getCharacterLibraryDir(), safeName);
  return fs.existsSync(fullPath) ? fullPath : null;
}
