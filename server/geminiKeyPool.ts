import { GoogleGenAI } from '@google/genai';

export interface GeminiClientPair {
  ai: GoogleGenAI;
  ttsAi: GoogleGenAI;
  keySlot: number;
}

export function isDailyQuotaExhausted(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('GenerateRequestsPerDay') ||
    raw.includes('PerDay') ||
    raw.includes('exceeded your current quota') ||
    raw.includes('Quota exceeded for metric')
  );
}

export function isRateLimitOrQuotaError(err: unknown): boolean {
  const anyErr = err as { status?: number; code?: number } | null;
  if (anyErr?.status === 429 || anyErr?.code === 429) return true;
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('429') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.includes('quota') ||
    raw.includes('rate limit')
  );
}

export function isInvalidKeyError(err: unknown): boolean {
  const anyErr = err as { status?: number; code?: number } | null;
  if (anyErr?.status === 403 || anyErr?.code === 403) return true;
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('API_KEY_INVALID') ||
    raw.includes('403')
  );
}

export function isTransientServerError(err: unknown): boolean {
  if (isRateLimitOrQuotaError(err) || isInvalidKeyError(err)) {
    return false;
  }
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand') ||
    raw.includes('500') ||
    raw.includes('INTERNAL') ||
    raw.includes('ECONNRESET') ||
    raw.includes('ETIMEDOUT')
  );
}

function cleanKeyToken(token: string): string {
  return token.trim().replace(/^['"]+|['"]+$/g, '').trim();
}

function isUsableApiKey(key: string): boolean {
  if (!key) return false;
  if (key.startsWith('MY_')) return false;
  return true;
}

export function loadGeminiApiKeys(env: NodeJS.ProcessEnv = process.env): string[] {
  const rawSources: Array<string | undefined> = [
    env.GEMINI_API_KEY,
    env.GEMINI_API_KEYS,
    env.GEMINI_BACKUP_API_KEY,
    env.GEMINI_BACKUP_API_KEYS,
  ];

  for (let i = 1; i <= 10; i++) {
    rawSources.push(env[`GEMINI_API_KEY_${i}`]);
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const src of rawSources) {
    if (!src) continue;
    const parts = src.split(/[\n,;]+/);
    for (const part of parts) {
      const cleaned = cleanKeyToken(part);
      if (isUsableApiKey(cleaned) && !seen.has(cleaned)) {
        seen.add(cleaned);
        result.push(cleaned);
      }
    }
  }

  return result;
}

export class GeminiKeyPool {
  private clientCache = new Map<string, { ai: GoogleGenAI; ttsAi: GoogleGenAI }>();
  private keyModelCooldownUntil = new Map<string, number>();
  private lastModelError = new Map<string, unknown>();
  private activeKeyIndex = 0;

  private getClientsForKey(apiKey: string, keySlot: number): GeminiClientPair {
    let cached = this.clientCache.get(apiKey);
    if (!cached) {
      cached = {
        ai: new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        }),
        ttsAi: new GoogleGenAI({
          apiKey,
          apiVersion: 'v1beta',
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        }),
      };
      this.clientCache.set(apiKey, cached);
    }
    return { ...cached, keySlot };
  }

  private cooldownKey(keyIndex: number, model: string): string {
    return `${keyIndex}:${model}`;
  }

  public isKeyCoolingDown(keyIndex: number, model: string): boolean {
    const id = this.cooldownKey(keyIndex, model);
    const until = this.keyModelCooldownUntil.get(id);
    if (!until) return false;
    if (Date.now() > until) {
      this.keyModelCooldownUntil.delete(id);
      return false;
    }
    return true;
  }

  public markKeyCooldown(keyIndex: number, model: string, durationMs: number, err?: unknown): void {
    this.keyModelCooldownUntil.set(this.cooldownKey(keyIndex, model), Date.now() + durationMs);
    if (err !== undefined) {
      this.lastModelError.set(model, err);
    }
  }

  public hasReadyKey(model: string): boolean {
    const keys = loadGeminiApiKeys();
    if (keys.length === 0) return false;
    return keys.some((_, idx) => !this.isKeyCoolingDown(idx, model));
  }

  public getPoolStats(): { totalKeys: number; activeKeySlot: number } {
    const keys = loadGeminiApiKeys();
    const totalKeys = keys.length;
    const safeSlot = totalKeys > 0 ? (this.activeKeyIndex % totalKeys) + 1 : 0;
    return { totalKeys, activeKeySlot: safeSlot };
  }

  public resetCooldownsForTests(): void {
    this.keyModelCooldownUntil.clear();
    this.lastModelError.clear();
    this.activeKeyIndex = 0;
  }

  public async executeWithRotation<T>(
    model: string,
    task: (clients: GeminiClientPair) => Promise<T>,
    options?: {
      maxTransientRetriesPerKey?: number;
      keysOverride?: string[];
      customClientFactory?: (apiKey: string, slot: number) => GeminiClientPair;
    }
  ): Promise<T> {
    const keys = options?.keysOverride ?? loadGeminiApiKeys();
    if (keys.length === 0) {
      throw new Error(
        'API Key chưa hợp lệ hoặc chưa được cấu hình (403). Vui lòng kiểm tra GEMINI_API_KEY trong Settings > Secrets.'
      );
    }

    const startIdx = this.activeKeyIndex % keys.length;
    const orderedIndices: number[] = [];
    for (let offset = 0; offset < keys.length; offset++) {
      const idx = (startIdx + offset) % keys.length;
      if (!this.isKeyCoolingDown(idx, model)) {
        orderedIndices.push(idx);
      }
    }

    if (orderedIndices.length === 0) {
      const cachedErr = this.lastModelError.get(model);
      if (cachedErr) {
        throw cachedErr;
      }
      throw new Error(
        `429 RESOURCE_EXHAUSTED: Tất cả ${keys.length} API Key đều đang tạm hết hạn mức cho ${model}.`
      );
    }

    const maxTransient = Math.max(1, options?.maxTransientRetriesPerKey ?? 2);
    const delays = [500, 1100];
    let lastErr: unknown;

    for (const keyIndex of orderedIndices) {
      const apiKey = keys[keyIndex];
      const clients = options?.customClientFactory
        ? options.customClientFactory(apiKey, keyIndex + 1)
        : this.getClientsForKey(apiKey, keyIndex + 1);

      let attemptErr: unknown;
      for (let attempt = 0; attempt < maxTransient; attempt++) {
        try {
          const result = await task(clients);
          this.activeKeyIndex = keyIndex;
          return result;
        } catch (err) {
          attemptErr = err;
          if (!isTransientServerError(err) || attempt === maxTransient - 1) {
            break;
          }
          const jitter = Math.floor(Math.random() * 200);
          await new Promise((r) => setTimeout(r, (delays[attempt] ?? 900) + jitter));
        }
      }

      lastErr = attemptErr;

      if (isRateLimitOrQuotaError(attemptErr)) {
        const cooldownMs = isDailyQuotaExhausted(attemptErr) ? 15 * 60 * 1000 : 65 * 1000;
        this.markKeyCooldown(keyIndex, model, cooldownMs, attemptErr);
        const nextIdx = (keyIndex + 1) % keys.length;
        this.activeKeyIndex = nextIdx;
        console.log(
          `[KeyRotation] Key #${keyIndex + 1}/${keys.length} reached 429 limit on ${model}; switching to Key #${nextIdx + 1}.`
        );
        continue;
      }

      if (isInvalidKeyError(attemptErr) && orderedIndices.length > 1) {
        this.markKeyCooldown(keyIndex, model, 30 * 60 * 1000, attemptErr);
        const nextIdx = (keyIndex + 1) % keys.length;
        this.activeKeyIndex = nextIdx;
        console.log(
          `[KeyRotation] Key #${keyIndex + 1}/${keys.length} returned 403 on ${model}; switching to Key #${nextIdx + 1}.`
        );
        continue;
      }

      // 503/500 transient capacity issues apply to the model itself rather than a specific key;
      // throw immediately after active-key retries so the caller can fall back to the backup model.
      throw attemptErr;
    }

    throw lastErr;
  }
}

export const geminiKeyPool = new GeminiKeyPool();
