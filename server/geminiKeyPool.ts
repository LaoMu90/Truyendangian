import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { sanitizeProtocol, type ApiProtocol } from './apiConfig.ts';

export const OFFICIAL_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com';

export interface GeminiClientPair {
  ai: GoogleGenAI;
  ttsAi: GoogleGenAI;
  apiKey: string;
  keySlot: number;
}

export interface ResolvedModelConfig {
  primaryModel: string;
  fallbackModel?: string;
  primaryTtsModel: string;
  fallbackTtsModel?: string;
}

export interface ProviderModelInfo {
  id: string;
  name?: string;
  ownedBy?: string;
  outputModalities?: string[];
}

export class ProviderHttpError extends Error {
  status: number;
  code?: number;
  endpoint?: string;
  rawBody?: string;

  constructor(message: string, status: number, endpoint?: string, rawBody?: string) {
    super(message);
    this.name = 'ProviderHttpError';
    this.status = status;
    this.code = status;
    this.endpoint = endpoint;
    this.rawBody = rawBody;
  }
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
  if (anyErr?.status === 401 || anyErr?.code === 401 || anyErr?.status === 403 || anyErr?.code === 403) {
    return true;
  }
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('UNAUTHENTICATED') ||
    raw.includes('Unauthorized') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('API_KEY_INVALID') ||
    raw.includes('invalid_api_key') ||
    raw.includes('401') ||
    raw.includes('403')
  );
}

export function isNotFoundError(err: unknown): boolean {
  const anyErr = err as { status?: number; code?: number } | null;
  if (anyErr?.status === 404 || anyErr?.code === 404) return true;
  const raw = err instanceof Error ? err.message : String(err);
  return raw.includes('404') || raw.includes('NOT_FOUND') || raw.includes('"detail":"Not Found"');
}

export function isTransientServerError(err: unknown): boolean {
  if (isRateLimitOrQuotaError(err) || isInvalidKeyError(err) || isNotFoundError(err)) {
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

export function cleanOptionalEnvValue(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const cleaned = cleanKeyToken(raw);
  if (!cleaned || cleaned.startsWith('MY_')) return undefined;
  return cleaned;
}

export function normalizeBaseUrl(raw: string | undefined): string | undefined {
  const cleaned = cleanOptionalEnvValue(raw);
  if (!cleaned) return undefined;
  return cleaned.replace(/\/+$/, '');
}

export function normalizeGeminiSdkBaseUrl(raw: string | undefined): string | undefined {
  const normalized = normalizeBaseUrl(raw);
  if (!normalized) return undefined;
  // @google/genai appends "/v1beta/models/..." automatically; strip trailing version suffix to prevent /v1beta/v1beta
  return normalized.replace(/\/v1beta$/i, '').replace(/\/v1$/i, '').replace(/\/+$/, '') || normalized;
}

export function resolveOpenAiBaseUrl(raw: string | undefined): string | undefined {
  const normalized = normalizeBaseUrl(raw);
  if (!normalized) return undefined;
  if (/\/chat\/completions$/i.test(normalized)) {
    return normalized.replace(/\/chat\/completions$/i, '');
  }
  if (/\/models$/i.test(normalized)) {
    return normalized.replace(/\/models$/i, '');
  }
  if (/\/v1$/i.test(normalized)) {
    return normalized;
  }
  // If user pasted a Gemini-style third-party URL like https://ai.starimg.ru/gemini or .../v1beta,
  // map it cleanly to {origin}/v1 for OpenAI-compatible fallback.
  if (/\/(?:gemini|v1beta)$/i.test(normalized)) {
    return `${normalized.replace(/\/(?:gemini|v1beta)$/i, '')}/v1`;
  }
  return `${normalized}/v1`;
}

export function resolveOpenAiChatCompletionsUrl(raw: string | undefined): string | undefined {
  const base = resolveOpenAiBaseUrl(raw);
  if (!base) return undefined;
  return `${base.replace(/\/+$/, '')}/chat/completions`;
}

export function resolveOpenAiModelsUrl(raw: string | undefined): string | undefined {
  const base = resolveOpenAiBaseUrl(raw);
  if (!base) return undefined;
  return `${base.replace(/\/+$/, '')}/models`;
}

export function detectPreferredProtocol(
  baseUrl: string | undefined,
  configuredProtocol?: ApiProtocol
): 'gemini' | 'openai' {
  const proto = sanitizeProtocol(configuredProtocol ?? process.env.GEMINI_API_PROTOCOL);
  if (proto === 'openai') return 'openai';
  if (proto === 'gemini') return 'gemini';

  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) return 'gemini';
  if (/generativelanguage\.googleapis\.com/i.test(normalized)) return 'gemini';
  if (
    /\/v1(?:\/chat\/completions)?$/i.test(normalized) ||
    /openai|openrouter|deepseek|groq|together|fireworks|siliconflow|perplexity|x\.ai/i.test(normalized)
  ) {
    return 'openai';
  }
  return 'gemini';
}

function parseKeyList(sources: Array<string | undefined>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const src of sources) {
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

  return parseKeyList(rawSources);
}

export function loadTtsApiKeys(env: NodeJS.ProcessEnv = process.env): string[] {
  const rawSources: Array<string | undefined> = [
    env.GEMINI_TTS_API_KEY,
    env.GEMINI_TTS_API_KEYS,
  ];
  for (let i = 1; i <= 5; i++) {
    rawSources.push(env[`GEMINI_TTS_API_KEY_${i}`]);
  }
  return parseKeyList(rawSources);
}

export function loadGeminiBaseUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
  return normalizeBaseUrl(env.GOOGLE_GEMINI_BASE_URL || env.GEMINI_BASE_URL);
}

export function loadTtsBaseUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const explicit = normalizeBaseUrl(env.GOOGLE_GEMINI_TTS_BASE_URL || env.GEMINI_TTS_BASE_URL);
  if (explicit) return explicit;
  // If a dedicated TTS key (typically Google AI Studio) is provided, default to official Google unless ttsBaseUrl is set
  if (loadTtsApiKeys(env).length > 0) return undefined;
  return loadGeminiBaseUrl(env);
}

export function resolveModelConfig(env: NodeJS.ProcessEnv = process.env): ResolvedModelConfig {
  const customPrimary = cleanOptionalEnvValue(env.GEMINI_MODEL);
  const customFallback = cleanOptionalEnvValue(env.GEMINI_FALLBACK_MODEL);
  const customTtsPrimary = cleanOptionalEnvValue(env.GEMINI_TTS_MODEL);
  const customTtsFallback = cleanOptionalEnvValue(env.GEMINI_TTS_FALLBACK_MODEL);

  return {
    primaryModel: customPrimary || 'gemini-4-hydrogen',
    fallbackModel: customFallback || (customPrimary ? undefined : 'gemini-3.5-flash-lite'),
    primaryTtsModel: customTtsPrimary || 'gemini-3.8-flash-tts',
    fallbackTtsModel: customTtsFallback || (customTtsPrimary ? undefined : 'gemini-3.8-flash-lite-tts'),
  };
}

export function shouldUseThinkingConfig(model: string, env: NodeJS.ProcessEnv = process.env): boolean {
  if (cleanOptionalEnvValue(env.GEMINI_DISABLE_THINKING)?.toLowerCase() === 'true') {
    return false;
  }
  return /^gemini-(?:2\.5|3|4)/i.test(model);
}

export function createGeminiClient(apiKey: string, baseUrl?: string, forceV1Beta = false): GoogleGenAI {
  // Always pass an explicit baseUrl so @google/genai NEVER silently falls back to process.env.GOOGLE_GEMINI_BASE_URL
  // when we intentionally want official Google (e.g., dedicated Google TTS key or testing Google direct).
  const sdkBaseUrl = normalizeGeminiSdkBaseUrl(baseUrl) || OFFICIAL_GEMINI_BASE_URL;
  const isCustom = sdkBaseUrl !== OFFICIAL_GEMINI_BASE_URL;
  return new GoogleGenAI({
    apiKey,
    ...(forceV1Beta || isCustom ? { apiVersion: 'v1beta' } : {}),
    httpOptions: {
      baseUrl: sdkBaseUrl,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractOpenAiErrorMessage(status: number, rawBody: string): string {
  try {
    const parsed = JSON.parse(rawBody);
    const msg =
      parsed?.error?.message ||
      parsed?.message ||
      parsed?.detail ||
      (typeof parsed?.error === 'string' ? parsed.error : undefined);
    if (msg) return `HTTP ${status}: ${msg}`;
  } catch {
    // plain text fallback
  }
  const snippet = rawBody.trim().slice(0, 260);
  return snippet ? `HTTP ${status}: ${snippet}` : `HTTP ${status}`;
}

function extractOpenAiMessageText(payload: any): string {
  const choice = payload?.choices?.[0];
  const content = choice?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part: any) => (typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : ''))
      .join('');
  }
  if (typeof payload?.output_text === 'string') return payload.output_text;
  return '';
}

export async function callOpenAiChatCompletion(options: {
  apiKey: string;
  baseUrl: string;
  model: string;
  systemInstruction?: string;
  prompt: string;
  expectJson?: boolean;
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<{ text: string; endpoint: string }> {
  const endpoint = resolveOpenAiChatCompletionsUrl(options.baseUrl);
  if (!endpoint) {
    throw new Error('Thiếu Base URL hợp lệ cho giao thức OpenAI-compatible.');
  }

  const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
  if (options.systemInstruction) {
    messages.push({ role: 'system', content: options.systemInstruction });
  }
  messages.push({ role: 'user', content: options.prompt });

  const sendRequest = async (withJsonFormat: boolean) => {
    const body: Record<string, unknown> = {
      model: options.model,
      messages,
      temperature: 0.7,
    };
    if (options.maxTokens) {
      body.max_tokens = options.maxTokens;
    }
    if (withJsonFormat) {
      body.response_format = { type: 'json_object' };
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${options.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(options.timeoutMs ?? 90_000),
    });

    const rawText = await res.text();
    if (!res.ok) {
      throw new ProviderHttpError(extractOpenAiErrorMessage(res.status, rawText), res.status, endpoint, rawText);
    }

    let json: any;
    try {
      json = JSON.parse(rawText);
    } catch {
      throw new ProviderHttpError(`Máy chủ trả về dữ liệu không phải JSON: ${rawText.slice(0, 180)}`, 502, endpoint, rawText);
    }

    const text = extractOpenAiMessageText(json).trim();
    if (!text) {
      throw new ProviderHttpError(
        `Model ${options.model} phản hồi rỗng (finish_reason: ${json?.choices?.[0]?.finish_reason ?? 'unknown'}).`,
        502,
        endpoint,
        rawText
      );
    }
    return { text, endpoint };
  };

  if (options.expectJson) {
    try {
      return await sendRequest(true);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 400 || status === 422) {
        return await sendRequest(false);
      }
      throw err;
    }
  }

  return await sendRequest(false);
}

export async function generateTextSingleCall(options: {
  apiKey: string;
  baseUrl?: string;
  apiProtocol?: ApiProtocol;
  model: string;
  systemInstruction?: string;
  prompt: string;
  geminiConfig?: Record<string, unknown>;
  expectJson?: boolean;
  jsonSchemaForPrompt?: unknown;
  useThinking?: boolean;
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<{ text: string; protocolUsed: 'gemini' | 'openai'; endpointUsed: string }> {
  const normalizedBase = normalizeBaseUrl(options.baseUrl);
  const configuredProto = sanitizeProtocol(options.apiProtocol ?? process.env.GEMINI_API_PROTOCOL);
  const preferred = detectPreferredProtocol(normalizedBase, configuredProto);

  const runOpenAi = async () => {
    const targetBase = normalizedBase || OFFICIAL_GEMINI_BASE_URL;
    const effectivePrompt =
      options.expectJson && options.jsonSchemaForPrompt
        ? `${options.prompt}\n\nCHỈ TRẢ VỀ DUY NHẤT 1 JSON OBJECT HỢP LỆ (không thêm markdown \`\`\` hay lời giải thích), tuân thủ cấu trúc schema sau:\n${JSON.stringify(options.jsonSchemaForPrompt)}`
        : options.prompt;
    const out = await callOpenAiChatCompletion({
      apiKey: options.apiKey,
      baseUrl: targetBase,
      model: options.model,
      systemInstruction: options.systemInstruction,
      prompt: effectivePrompt,
      expectJson: options.expectJson,
      maxTokens: options.maxTokens,
      timeoutMs: options.timeoutMs,
    });
    return {
      text: out.text,
      protocolUsed: 'openai' as const,
      endpointUsed: out.endpoint,
    };
  };

  const runGemini = async () => {
    const ai = createGeminiClient(options.apiKey, normalizedBase, false);
    const sdkBase = normalizeGeminiSdkBaseUrl(normalizedBase) || OFFICIAL_GEMINI_BASE_URL;
    const config: Record<string, unknown> = { ...(options.geminiConfig ?? {}) };
    if (options.systemInstruction && !config.systemInstruction) {
      config.systemInstruction = options.systemInstruction;
    }
    if (options.useThinking) {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    }
    const res = await ai.models.generateContent({
      model: options.model,
      contents: options.prompt,
      ...(Object.keys(config).length > 0 ? { config } : {}),
    });
    return {
      text: (res.text ?? '').trim(),
      protocolUsed: 'gemini' as const,
      endpointUsed: sdkBase,
    };
  };

  if (preferred === 'openai') {
    return await runOpenAi();
  }

  try {
    return await runGemini();
  } catch (err) {
    // In 'auto' mode with a custom 3rd-party URL (e.g. https://ai.starimg.ru/gemini),
    // if Gemini native endpoint returns 404 Not Found, automatically try OpenAI-compatible /v1/chat/completions.
    if (
      configuredProto === 'auto' &&
      normalizedBase &&
      !/generativelanguage\.googleapis\.com/i.test(normalizedBase) &&
      isNotFoundError(err)
    ) {
      console.log(
        `[ProviderAutoFallback] Gemini native returned 404 on ${normalizedBase}; switching to OpenAI-compatible ${resolveOpenAiChatCompletionsUrl(normalizedBase)}`
      );
      return await runOpenAi();
    }
    throw err;
  }
}

export async function fetchAvailableModels(options: {
  apiKey: string;
  baseUrl?: string;
  apiProtocol?: ApiProtocol;
}): Promise<{ models: ProviderModelInfo[]; protocolUsed: 'gemini' | 'openai'; endpointUsed: string }> {
  const normalizedBase = normalizeBaseUrl(options.baseUrl);
  const configuredProto = sanitizeProtocol(options.apiProtocol ?? process.env.GEMINI_API_PROTOCOL);
  const preferred = detectPreferredProtocol(normalizedBase, configuredProto);

  const tryOpenAiModels = async () => {
    const url = resolveOpenAiModelsUrl(normalizedBase);
    if (!url) throw new Error('Thiếu Base URL để tải danh sách model OpenAI-compatible.');
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${options.apiKey}` },
      signal: AbortSignal.timeout(15_000),
    });
    const rawText = await res.text();
    if (!res.ok) {
      throw new ProviderHttpError(extractOpenAiErrorMessage(res.status, rawText), res.status, url, rawText);
    }
    const parsed = JSON.parse(rawText);
    const list: any[] = Array.isArray(parsed?.data) ? parsed.data : Array.isArray(parsed) ? parsed : [];
    const models: ProviderModelInfo[] = list
      .filter((m) => typeof m?.id === 'string' && m.id.trim())
      .map((m) => ({
        id: String(m.id).trim(),
        name: typeof m.display_name === 'string' ? m.display_name : typeof m.name === 'string' ? m.name : undefined,
        ownedBy: typeof m.owned_by === 'string' ? m.owned_by : undefined,
        outputModalities: Array.isArray(m.output_modalities) ? m.output_modalities : undefined,
      }));
    return { models, protocolUsed: 'openai' as const, endpointUsed: url };
  };

  const tryGeminiModels = async () => {
    const sdkBase = normalizeGeminiSdkBaseUrl(normalizedBase) || OFFICIAL_GEMINI_BASE_URL;
    const url = `${sdkBase}/v1beta/models?pageSize=100`;
    const res = await fetch(url, {
      method: 'GET',
      headers: { 'x-goog-api-key': options.apiKey },
      signal: AbortSignal.timeout(15_000),
    });
    const rawText = await res.text();
    if (!res.ok) {
      throw new ProviderHttpError(extractOpenAiErrorMessage(res.status, rawText), res.status, url, rawText);
    }
    const parsed = JSON.parse(rawText);
    const list: any[] = Array.isArray(parsed?.models) ? parsed.models : [];
    const models: ProviderModelInfo[] = list
      .filter((m) => typeof m?.name === 'string')
      .map((m) => ({
        id: String(m.name).replace(/^models\//, ''),
        name: typeof m.displayName === 'string' ? m.displayName : undefined,
      }));
    return { models, protocolUsed: 'gemini' as const, endpointUsed: url };
  };

  if (preferred === 'openai') {
    return await tryOpenAiModels();
  }

  try {
    return await tryGeminiModels();
  } catch (err) {
    if (
      configuredProto === 'auto' &&
      normalizedBase &&
      !/generativelanguage\.googleapis\.com/i.test(normalizedBase) &&
      isNotFoundError(err)
    ) {
      return await tryOpenAiModels();
    }
    throw err;
  }
}

export class GeminiKeyPool {
  private clientCache = new Map<string, { ai: GoogleGenAI; ttsAi: GoogleGenAI }>();
  private keyModelCooldownUntil = new Map<string, number>();
  private lastModelError = new Map<string, unknown>();
  private activeKeyIndex = 0;
  private scope: 'default' | 'tts';

  constructor(scope: 'default' | 'tts' = 'default') {
    this.scope = scope;
  }

  public resolveKeys(): string[] {
    if (this.scope === 'tts') {
      const ttsKeys = loadTtsApiKeys();
      if (ttsKeys.length > 0) return ttsKeys;
    }
    return loadGeminiApiKeys();
  }

  public resolveBaseUrl(): string | undefined {
    return this.scope === 'tts' ? loadTtsBaseUrl() : loadGeminiBaseUrl();
  }

  private getClientsForKey(apiKey: string, keySlot: number): GeminiClientPair {
    const baseUrl = this.resolveBaseUrl();
    const cacheKey = `${baseUrl ?? 'default'}::${apiKey}`;
    let cached = this.clientCache.get(cacheKey);
    if (!cached) {
      cached = {
        ai: createGeminiClient(apiKey, baseUrl, false),
        ttsAi: createGeminiClient(apiKey, baseUrl, true),
      };
      this.clientCache.set(cacheKey, cached);
    }
    return { ...cached, apiKey, keySlot };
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
    const keys = this.resolveKeys();
    if (keys.length === 0) return false;
    return keys.some((_, idx) => !this.isKeyCoolingDown(idx, model));
  }

  public getPoolStats(): {
    totalKeys: number;
    activeKeySlot: number;
    baseUrl: string | null;
    apiProtocol: ApiProtocol;
    primaryModel: string;
    primaryTtsModel: string;
  } {
    const keys = this.resolveKeys();
    const totalKeys = keys.length;
    const safeSlot = totalKeys > 0 ? (this.activeKeyIndex % totalKeys) + 1 : 0;
    const models = resolveModelConfig();
    return {
      totalKeys,
      activeKeySlot: safeSlot,
      baseUrl: this.resolveBaseUrl() ?? null,
      apiProtocol: sanitizeProtocol(process.env.GEMINI_API_PROTOCOL),
      primaryModel: models.primaryModel,
      primaryTtsModel: models.primaryTtsModel,
    };
  }

  public resetCooldownsForTests(): void {
    this.keyModelCooldownUntil.clear();
    this.lastModelError.clear();
    this.activeKeyIndex = 0;
  }

  public resetClientsAndCooldowns(): void {
    this.clientCache.clear();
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
    const keys = options?.keysOverride ?? this.resolveKeys();
    if (keys.length === 0) {
      throw new Error(
        'API Key chưa hợp lệ hoặc chưa được cấu hình (403). Vui lòng nhấn "Nhập API Key" ở góc trên bên phải để cấu hình.'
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
          `[KeyRotation] Key #${keyIndex + 1}/${keys.length} returned auth error on ${model}; switching to Key #${nextIdx + 1}.`
        );
        continue;
      }

      throw attemptErr;
    }

    throw lastErr;
  }
}

export const geminiKeyPool = new GeminiKeyPool('default');
export const geminiTtsKeyPool = new GeminiKeyPool('tts');
