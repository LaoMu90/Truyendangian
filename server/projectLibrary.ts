import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface SavedProjectSummary {
  id: string;
  storyTitle: string;
  hookBanner: string;
  segmentCount: number;
  characterCount: number;
  primarySettingId: string;
  previewBgUrl?: string;
  transitionStyle?: string;
  createdAt: string;
  updatedAt: string;
}

export function getProjectLibraryDir(): string {
  const dataDir = process.env.APP_DATA_DIR?.trim();
  const baseDir = dataDir ? path.resolve(dataDir) : path.resolve(process.cwd(), '.lang-cuoi-data');
  return path.join(baseDir, 'projects');
}

function getIndexPath(): string {
  return path.join(getProjectLibraryDir(), 'index.json');
}

function safeProjectId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || `proj_${Date.now()}`;
}

function getProjectFilePath(id: string): string {
  return path.join(getProjectLibraryDir(), `${safeProjectId(id)}.json`);
}

function ensureDir() {
  const dir = getProjectLibraryDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function readIndex(): SavedProjectSummary[] {
  const indexPath = getIndexPath();
  if (!fs.existsSync(indexPath)) return [];
  try {
    const raw = fs.readFileSync(indexPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedProjectSummary =>
        Boolean(item && typeof item.id === 'string' && fs.existsSync(getProjectFilePath(item.id)))
    );
  } catch {
    return [];
  }
}

function writeIndex(items: SavedProjectSummary[]) {
  ensureDir();
  fs.writeFileSync(getIndexPath(), JSON.stringify(items, null, 2), 'utf8');
}

function stripTransientFields(project: any): any {
  const segments = Array.isArray(project.segments)
    ? project.segments.map((s: any) => ({
        ...s,
        audioBase64: undefined,
        ttsStatus: s.audioBase64 ? 'idle' : s.ttsStatus === 'generating' ? 'idle' : s.ttsStatus || 'idle',
        bgStatus: s.bgStatus === 'generating' ? 'idle' : s.bgStatus || (s.customBackgroundUrl ? 'ready' : 'idle'),
      }))
    : [];
  const characters = Array.isArray(project.characters)
    ? project.characters.map((c: any) => ({
        ...c,
        spriteStatus: c.spriteStatus === 'generating' ? 'idle' : c.spriteStatus || (c.customSpriteUrl ? 'ready' : 'idle'),
      }))
    : [];
  return {
    ...project,
    characters,
    segments,
  };
}

function summarizeProject(project: any, updatedAt: string): SavedProjectSummary {
  const segs = Array.isArray(project.segments) ? project.segments : [];
  const firstCustomBg = segs.find((s: any) => typeof s?.customBackgroundUrl === 'string' && s.customBackgroundUrl)
    ?.customBackgroundUrl;
  return {
    id: safeProjectId(String(project.id || crypto.randomUUID())),
    storyTitle: String(project.storyTitle || project.sourceTitle || 'Truyện dân gian'),
    hookBanner: String(project.hookBanner || project.storyTitle || 'TRUYỆN DÂN GIAN'),
    segmentCount: segs.length,
    characterCount: Array.isArray(project.characters) ? project.characters.length : 0,
    primarySettingId: String(project.primarySettingId || 'banyan_yard'),
    previewBgUrl: firstCustomBg,
    transitionStyle: typeof project.transitionStyle === 'string' ? project.transitionStyle : 'page_flip',
    createdAt: String(project.createdAt || updatedAt),
    updatedAt,
  };
}

export function listSavedProjects(): SavedProjectSummary[] {
  return readIndex().sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export function getSavedProject(id: string): any | null {
  const fp = getProjectFilePath(id);
  if (!fs.existsSync(fp)) return null;
  try {
    return JSON.parse(fs.readFileSync(fp, 'utf8'));
  } catch {
    return null;
  }
}

export function saveProjectToLibrary(project: any): SavedProjectSummary {
  ensureDir();
  const id = safeProjectId(String(project?.id || crypto.randomUUID()));
  const now = new Date().toISOString();
  const cleaned = stripTransientFields({
    ...project,
    id,
    createdAt: project?.createdAt || now,
    updatedAt: now,
  });

  fs.writeFileSync(getProjectFilePath(id), JSON.stringify(cleaned, null, 2), 'utf8');
  const summary = summarizeProject(cleaned, now);
  const items = readIndex().filter((i) => i.id !== id);
  items.unshift(summary);
  writeIndex(items);
  return summary;
}

export function duplicateSavedProject(id: string): { summary: SavedProjectSummary; project: any } | null {
  const original = getSavedProject(id);
  if (!original) return null;
  const now = new Date().toISOString();
  const newId = `proj_${crypto.randomBytes(6).toString('hex')}`;
  const baseTitle = String(original.storyTitle || 'Truyện dân gian').replace(/\s*\(Bản sao(?:\s*\d+)?\)\s*$/i, '');
  const cloned = stripTransientFields({
    ...original,
    id: newId,
    storyTitle: `${baseTitle} (Bản sao)`,
    createdAt: now,
    updatedAt: now,
  });
  const summary = saveProjectToLibrary(cloned);
  return { summary, project: cloned };
}

export function deleteSavedProject(id: string): boolean {
  const safeId = safeProjectId(id);
  const items = readIndex();
  const existed = items.some((i) => i.id === safeId) || fs.existsSync(getProjectFilePath(safeId));
  if (!existed) return false;
  writeIndex(items.filter((i) => i.id !== safeId));
  try {
    const fp = getProjectFilePath(safeId);
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
  } catch {
    // Ignore file unlink error
  }
  return true;
}
