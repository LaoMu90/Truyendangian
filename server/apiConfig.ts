import fs from 'fs';
import path from 'path';

export type ApiProtocol = 'auto' | 'gemini' | 'openai';

export interface StoredApiConfig {
  apiProtocol?: ApiProtocol;
  geminiApiKey?: string;
  geminiApiKeys?: string;
  baseUrl?: string;
  model?: string;
  fallbackModel?: string;
  ttsApiKey?: string;
  ttsBaseUrl?: string;
  ttsModel?: string;
  ttsFallbackModel?: string;
  disableThinking?: boolean;
  updatedAt?: string;
}

export interface ApiConfigUpdatePayload {
  apiProtocol?: ApiProtocol;
  geminiApiKey?: string;
  clearApiKey?: boolean;
  geminiApiKeys?: string;
  clearBackupKeys?: boolean;
  baseUrl?: string;
  model?: string;
  fallbackModel?: string;
  ttsApiKey?: string;
  clearTtsApiKey?: boolean;
  ttsBaseUrl?: string;
  ttsModel?: string;
  ttsFallbackModel?: string;
  disableThinking?: boolean;
}

export interface ApiConfigPublicView {
  configured: boolean;
  source: 'ui' | 'env' | 'none';
  apiProtocol: ApiProtocol;
  hasApiKey: boolean;
  maskedApiKey: string;
  backupKeyCount: number;
  hasTtsApiKey: boolean;
  maskedTtsApiKey: string;
  baseUrl: string;
  model: string;
  fallbackModel: string;
  ttsBaseUrl: string;
  ttsModel: string;
  ttsFallbackModel: string;
  disableThinking: boolean;
  updatedAt: string | null;
  configPath: string;
}

const MANAGED_ENV_KEYS = [
  'GEMINI_API_PROTOCOL',
  'GEMINI_API_KEY',
  'GEMINI_API_KEYS',
  'GOOGLE_GEMINI_BASE_URL',
  'GEMINI_BASE_URL',
  'GEMINI_MODEL',
  'GEMINI_FALLBACK_MODEL',
  'GEMINI_TTS_API_KEY',
  'GOOGLE_GEMINI_TTS_BASE_URL',
  'GEMINI_TTS_BASE_URL',
  'GEMINI_TTS_MODEL',
  'GEMINI_TTS_FALLBACK_MODEL',
  'GEMINI_DISABLE_THINKING',
] as const;

const initialEnvSnapshot: Record<string, string | undefined> = {};
for (const key of MANAGED_ENV_KEYS) {
  initialEnvSnapshot[key] = process.env[key];
}

export function getApiConfigFilePath(): string {
  const dataDir = process.env.APP_DATA_DIR?.trim();
  if (dataDir) {
    return path.join(dataDir, 'api-config.json');
  }
  return path.resolve(process.cwd(), '.lang-cuoi-api-config.json');
}

function cleanValue(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/^['"]+|['"]+$/g, '').trim();
}

function isUsableSecret(val: string | undefined): boolean {
  if (!val) return false;
  const cleaned = cleanValue(val);
  return Boolean(cleaned) && !cleaned.startsWith('MY_');
}

function maskSecret(raw: string | undefined): string {
  const cleaned = cleanValue(raw);
  if (!isUsableSecret(cleaned)) return '';
  if (cleaned.length <= 8) return `${cleaned.slice(0, 2)}••••`;
  return `${cleaned.slice(0, 5)}••••${cleaned.slice(-4)}`;
}

function countBackupKeys(raw: string | undefined): number {
  const cleaned = cleanValue(raw);
  if (!cleaned) return 0;
  return cleaned
    .split(/[\n,;]+/)
    .map((item) => cleanValue(item))
    .filter((item) => isUsableSecret(item)).length;
}

export function sanitizeProtocol(raw: unknown): ApiProtocol {
  const val = cleanValue(raw).toLowerCase();
  if (val === 'openai' || val === 'gemini' || val === 'auto') {
    return val;
  }
  return 'auto';
}

export function readStoredApiConfig(): StoredApiConfig | null {
  const filePath = getApiConfigFilePath();
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as StoredApiConfig;
  } catch (err) {
    console.warn('[ApiConfig] Could not read stored config:', err);
    return null;
  }
}

function setOrDeleteEnv(key: string, value: string | undefined): void {
  const cleaned = cleanValue(value);
  if (cleaned) {
    process.env[key] = cleaned;
  } else {
    delete process.env[key];
  }
}

export function applyStoredApiConfigToEnv(configOverride?: StoredApiConfig | null): void {
  const stored = configOverride === undefined ? readStoredApiConfig() : configOverride;

  for (const key of MANAGED_ENV_KEYS) {
    if (initialEnvSnapshot[key] !== undefined) {
      process.env[key] = initialEnvSnapshot[key];
    } else {
      delete process.env[key];
    }
  }

  if (!stored) return;

  if (stored.apiProtocol !== undefined) {
    process.env.GEMINI_API_PROTOCOL = sanitizeProtocol(stored.apiProtocol);
  }
  if (stored.geminiApiKey !== undefined) {
    setOrDeleteEnv('GEMINI_API_KEY', stored.geminiApiKey);
  }
  if (stored.geminiApiKeys !== undefined) {
    setOrDeleteEnv('GEMINI_API_KEYS', stored.geminiApiKeys);
  }
  if (stored.baseUrl !== undefined) {
    const normalized = cleanValue(stored.baseUrl).replace(/\/+$/, '');
    setOrDeleteEnv('GOOGLE_GEMINI_BASE_URL', normalized);
    delete process.env.GEMINI_BASE_URL;
  }
  if (stored.model !== undefined) {
    setOrDeleteEnv('GEMINI_MODEL', stored.model);
  }
  if (stored.fallbackModel !== undefined) {
    setOrDeleteEnv('GEMINI_FALLBACK_MODEL', stored.fallbackModel);
  }
  if (stored.ttsApiKey !== undefined) {
    setOrDeleteEnv('GEMINI_TTS_API_KEY', stored.ttsApiKey);
  }
  if (stored.ttsBaseUrl !== undefined) {
    const normalized = cleanValue(stored.ttsBaseUrl).replace(/\/+$/, '');
    setOrDeleteEnv('GOOGLE_GEMINI_TTS_BASE_URL', normalized);
    delete process.env.GEMINI_TTS_BASE_URL;
  }
  if (stored.ttsModel !== undefined) {
    setOrDeleteEnv('GEMINI_TTS_MODEL', stored.ttsModel);
  }
  if (stored.ttsFallbackModel !== undefined) {
    setOrDeleteEnv('GEMINI_TTS_FALLBACK_MODEL', stored.ttsFallbackModel);
  }
  if (stored.disableThinking !== undefined) {
    if (stored.disableThinking) {
      process.env.GEMINI_DISABLE_THINKING = 'true';
    } else {
      delete process.env.GEMINI_DISABLE_THINKING;
    }
  }
}

export function saveApiConfig(payload: ApiConfigUpdatePayload): StoredApiConfig {
  const next: StoredApiConfig = { ...(readStoredApiConfig() ?? {}) };

  if (payload.apiProtocol !== undefined) {
    next.apiProtocol = sanitizeProtocol(payload.apiProtocol);
  }
  if (payload.clearApiKey) {
    next.geminiApiKey = '';
  } else if (typeof payload.geminiApiKey === 'string' && cleanValue(payload.geminiApiKey)) {
    next.geminiApiKey = cleanValue(payload.geminiApiKey);
  }

  if (payload.clearBackupKeys) {
    next.geminiApiKeys = '';
  } else if (typeof payload.geminiApiKeys === 'string' && cleanValue(payload.geminiApiKeys)) {
    next.geminiApiKeys = cleanValue(payload.geminiApiKeys);
  }

  if (typeof payload.baseUrl === 'string') {
    next.baseUrl = cleanValue(payload.baseUrl).replace(/\/+$/, '');
  }
  if (typeof payload.model === 'string') {
    next.model = cleanValue(payload.model);
  }
  if (typeof payload.fallbackModel === 'string') {
    next.fallbackModel = cleanValue(payload.fallbackModel);
  }

  if (payload.clearTtsApiKey) {
    next.ttsApiKey = '';
  } else if (typeof payload.ttsApiKey === 'string' && cleanValue(payload.ttsApiKey)) {
    next.ttsApiKey = cleanValue(payload.ttsApiKey);
  }

  if (typeof payload.ttsBaseUrl === 'string') {
    next.ttsBaseUrl = cleanValue(payload.ttsBaseUrl).replace(/\/+$/, '');
  }
  if (typeof payload.ttsModel === 'string') {
    next.ttsModel = cleanValue(payload.ttsModel);
  }
  if (typeof payload.ttsFallbackModel === 'string') {
    next.ttsFallbackModel = cleanValue(payload.ttsFallbackModel);
  }
  if (typeof payload.disableThinking === 'boolean') {
    next.disableThinking = payload.disableThinking;
  }

  next.updatedAt = new Date().toISOString();

  const filePath = getApiConfigFilePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(next, null, 2), { encoding: 'utf8', mode: 0o600 });

  applyStoredApiConfigToEnv(next);
  return next;
}

export function resetApiConfig(): void {
  const filePath = getApiConfigFilePath();
  if (fs.existsSync(filePath)) {
    fs.rmSync(filePath, { force: true });
  }
  applyStoredApiConfigToEnv(null);
}

export function getApiConfigPublicView(): ApiConfigPublicView {
  const stored = readStoredApiConfig();
  const primaryKey = cleanValue(process.env.GEMINI_API_KEY);
  const backupKeys = cleanValue(process.env.GEMINI_API_KEYS);
  const ttsKey = cleanValue(process.env.GEMINI_TTS_API_KEY);

  const hasApiKey = isUsableSecret(primaryKey);
  const backupKeyCount = countBackupKeys(backupKeys);
  const hasTtsApiKey = isUsableSecret(ttsKey);
  const configured = hasApiKey || backupKeyCount > 0;

  let source: 'ui' | 'env' | 'none' = 'none';
  if (stored) source = 'ui';
  else if (configured) source = 'env';

  return {
    configured,
    source,
    apiProtocol: sanitizeProtocol(process.env.GEMINI_API_PROTOCOL),
    hasApiKey,
    maskedApiKey: maskSecret(primaryKey),
    backupKeyCount,
    hasTtsApiKey,
    maskedTtsApiKey: maskSecret(ttsKey),
    baseUrl: cleanValue(process.env.GOOGLE_GEMINI_BASE_URL || process.env.GEMINI_BASE_URL).replace(/\/+$/, ''),
    model: cleanValue(process.env.GEMINI_MODEL),
    fallbackModel: cleanValue(process.env.GEMINI_FALLBACK_MODEL),
    ttsBaseUrl: cleanValue(
      process.env.GOOGLE_GEMINI_TTS_BASE_URL || process.env.GEMINI_TTS_BASE_URL
    ).replace(/\/+$/, ''),
    ttsModel: cleanValue(process.env.GEMINI_TTS_MODEL),
    ttsFallbackModel: cleanValue(process.env.GEMINI_TTS_FALLBACK_MODEL),
    disableThinking: cleanValue(process.env.GEMINI_DISABLE_THINKING).toLowerCase() === 'true',
    updatedAt: stored?.updatedAt ?? null,
    configPath: getApiConfigFilePath(),
  };
}
