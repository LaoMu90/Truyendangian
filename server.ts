import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import { execFile, spawn } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { Type } from '@google/genai';
import {
  applyStoredApiConfigToEnv,
  getApiConfigPublicView,
  resetApiConfig,
  sanitizeProtocol,
  saveApiConfig,
  type ApiProtocol,
} from './server/apiConfig.ts';
import {
  OFFICIAL_GEMINI_BASE_URL,
  cleanOptionalEnvValue,
  createGeminiClient,
  fetchAvailableModels,
  geminiKeyPool,
  geminiTtsKeyPool,
  generateTextSingleCall,
  isDailyQuotaExhausted,
  isInvalidKeyError,
  isNotFoundError,
  isRateLimitOrQuotaError,
  isTransientServerError,
  loadGeminiApiKeys,
  loadGeminiBaseUrl,
  loadTtsApiKeys,
  loadTtsBaseUrl,
  normalizeBaseUrl,
  resolveModelConfig,
  resolveOpenAiBaseUrl,
  shouldUseThinkingConfig,
} from './server/geminiKeyPool.ts';
import {
  deleteSavedBackground,
  findMatchingSavedBackground,
  listSavedBackgrounds,
  resolveBackgroundFilePath,
  saveBackgroundToLibrary,
} from './server/backgroundLibrary.ts';
import {
  deleteSavedCharacter,
  findMatchingSavedCharacter,
  listSavedCharacters,
  resolveCharacterFilePath,
  saveCharacterToLibrary,
} from './server/characterLibrary.ts';
import {
  deleteSavedProject,
  duplicateSavedProject,
  getSavedProject,
  listSavedProjects,
  saveProjectToLibrary,
} from './server/projectLibrary.ts';
import {
  completeYouTubeOAuthCallback,
  createYouTubeAuthUrl,
  disconnectYouTubeAccount,
  fetchYouTubeChannelDashboard,
  getLatestExportInfo,
  getYouTubePublicStatus,
  resolveExportedMp4Path,
  saveExportedMp4Copy,
  saveYouTubeCredentials,
  uploadShortToYouTube,
  type YouTubePrivacyStatus,
} from './server/youtubeClient.ts';

// Load any UI-saved API configuration before handling requests
applyStoredApiConfigToEnv();

const execFileAsync = promisify(execFile);
const __dirname =
  typeof import.meta?.url === 'string' && import.meta.url
    ? path.dirname(fileURLToPath(import.meta.url))
    : process.cwd();

interface WavInfo {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  pcmData: Buffer;
  durationSec: number;
}

function parseWavBuffer(buf: Buffer): WavInfo {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF') {
    // Fallback assuming 24kHz mono 16-bit raw PCM
    const durationSec = buf.length / (24000 * 2);
    return {
      sampleRate: 24000,
      channels: 1,
      bitsPerSample: 16,
      pcmData: buf,
      durationSec,
    };
  }

  const channels = buf.readUInt16LE(22) || 1;
  const sampleRate = buf.readUInt32LE(24) || 24000;
  const bitsPerSample = buf.readUInt16LE(34) || 16;

  let offset = 12;
  let pcmData = buf.subarray(44);
  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString('ascii', offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    if (chunkId === 'data') {
      pcmData = buf.subarray(offset + 8, Math.min(buf.length, offset + 8 + chunkSize));
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  const bytesPerSec = sampleRate * channels * (bitsPerSample / 8);
  const durationSec = bytesPerSec > 0 ? pcmData.length / bytesPerSec : 2.5;
  return { sampleRate, channels, bitsPerSample, pcmData, durationSec };
}

function buildWavFromPcm(pcmData: Buffer, sampleRate = 24000, channels = 1, bitsPerSample = 16): Buffer {
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmData.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmData.length, 40);
  return Buffer.concat([header, pcmData]);
}

function synthesizeVietnamesePentatonicPcm(durationSec: number, sampleRate = 24000): Buffer {
  const totalSamples = Math.max(sampleRate, Math.ceil(durationSec * sampleRate));
  const out = Buffer.alloc(totalSamples * 2);
  // Ngũ cung Bắc Bộ (C4, D4, E4, G4, A4, C5, D5, E5)
  const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];
  const pattern = [0, 2, 3, 4, 5, 4, 3, 2, 1, 3, 2, 0, 4, 5, 7, 5];
  const beatSamples = Math.floor(sampleRate * 0.38);

  for (let i = 0; i < totalSamples; i++) {
    const noteIdx = Math.floor(i / beatSamples);
    const localSample = i % beatSamples;
    const tLocal = localSample / sampleRate;
    const freq = scale[pattern[noteIdx % pattern.length]];

    // Plucked Dan Tranh envelope + gentle harmonic
    const env = Math.exp(-tLocal * 5.2) * Math.min(1, tLocal / 0.012);
    const fundamental = Math.sin(2 * Math.PI * freq * tLocal);
    const overtone = 0.32 * Math.sin(2 * Math.PI * freq * 2 * tLocal) * Math.exp(-tLocal * 7);
    const softFlute = 0.14 * Math.sin(2 * Math.PI * (scale[pattern[Math.floor(noteIdx / 4) % pattern.length]] * 0.5) * (i / sampleRate));

    // Global fade in / fade out
    const tGlobal = i / sampleRate;
    const fadeIn = Math.min(1, tGlobal / 0.8);
    const fadeOut = Math.min(1, Math.max(0, (durationSec - tGlobal) / 1.0));
    const sampleVal = (fundamental + overtone) * env * 0.13 + softFlute * 0.12;
    const clamped = Math.max(-0.95, Math.min(0.95, sampleVal * fadeIn * fadeOut));
    out.writeInt16LE(Math.round(clamped * 32767), i * 2);
  }
  return out;
}

function mixVoiceAndMusicPcm(voicePcm: Buffer, musicPcm: Buffer, musicVolume: number): Buffer {
  const len = Math.min(voicePcm.length, musicPcm.length);
  const out = Buffer.alloc(voicePcm.length);
  const vol = Math.max(0, Math.min(0.6, musicVolume));

  for (let i = 0; i + 1 < voicePcm.length; i += 2) {
    const v = voicePcm.readInt16LE(i);
    const m = i + 1 < len ? musicPcm.readInt16LE(i) : 0;
    const mixed = Math.max(-32768, Math.min(32767, Math.round(v + m * vol)));
    out.writeInt16LE(mixed, i);
  }
  return out;
}

function shouldFallbackModel(err: unknown): boolean {
  return (
    isDailyQuotaExhausted(err) ||
    isRateLimitOrQuotaError(err) ||
    isTransientServerError(err)
  );
}

function isUnsupportedSchemaOrThinkingError(err: unknown): boolean {
  const anyErr = err as { status?: number; code?: number } | null;
  const raw = err instanceof Error ? err.message : String(err);
  const is400 = anyErr?.status === 400 || anyErr?.code === 400 || raw.includes('400') || raw.includes('INVALID_ARGUMENT');
  return (
    is400 &&
    (raw.includes('responseSchema') ||
      raw.includes('response_schema') ||
      raw.includes('thinkingConfig') ||
      raw.includes('thinking_config') ||
      raw.includes('thinkingLevel') ||
      raw.includes('responseMimeType') ||
      raw.includes('response_mime_type') ||
      raw.includes('JSON mode') ||
      raw.includes('Invalid JSON payload'))
  );
}

function parseModelJson(raw: string): any {
  const trimmed = raw.trim();
  const unfenced = trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return JSON.parse(unfenced);
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(unfenced.slice(start, end + 1));
    }
    throw new Error(`Model trả về dữ liệu không phải JSON hợp lệ: ${trimmed.slice(0, 200)}`);
  }
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function cleanSpokenLineText(raw: unknown, speakerName?: string): string {
  if (typeof raw !== 'string') return '';
  let text = raw
    .replace(
      /^\s*(?:người kể (?:chuyện|truyện)|người dẫn chuyện|dẫn chuyện|dẫn truyện|người kể|narrator|nguoikechuyen|nhanvat_[a-z0-9_]+|char_[a-z0-9_]+|speaker[_\s]?[a-z0-9]*|alex|sam)\s*[:\-–]\s*/i,
      ''
    )
    .replace(/\b(?:người kể (?:chuyện|truyện)|người dẫn chuyện|alex|sam)\s*:\s*/gi, '');

  if (typeof speakerName === 'string' && speakerName.trim()) {
    const escaped = escapeRegExp(speakerName.trim());
    text = text.replace(new RegExp(`^\\s*${escaped}\\s*[:\\-–]\\s*`, 'i'), '');
  }

  return text.replace(/\s{2,}/g, ' ').trim();
}

function extractGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const { totalKeys } = geminiKeyPool.getPoolStats();
  if (isInvalidKeyError(err)) {
    return {
      status: 403,
      message: `API Key chưa hợp lệ hoặc bị từ chối quyền truy cập (401/403). Vui lòng kiểm tra lại API Key, Base URL và Giao thức API. Chi tiết: ${raw}`,
    };
  }
  if (isNotFoundError(err)) {
    return {
      status: 404,
      message: `Không tìm thấy model hoặc endpoint AI (404). Hãy thử chuyển Giao thức sang "OpenAI-compatible" hoặc bấm "Tải danh sách model" để chọn đúng tên model. Chi tiết: ${raw}`,
    };
  }
  if (isDailyQuotaExhausted(err) || isRateLimitOrQuotaError(err)) {
    const keyInfo =
      totalKeys > 1
        ? `Hệ thống đã tự động xoay vòng qua tất cả ${totalKeys} API Key dự phòng nhưng đều đang chạm giới hạn (429).`
        : 'Hiện đang cấu hình 1 API Key và đã chạm giới hạn miễn phí (429). Bạn có thể thêm khóa dự phòng trong mục Cài đặt nâng cao để tự động xoay vòng.';
    return {
      status: 429,
      message: `${keyInfo} Vui lòng đợi chu kỳ mới hoặc dùng API Key trả phí để tiếp tục.`,
    };
  }
  if (raw.includes('model_temporarily_unavailable')) {
    return {
      status: 503,
      message: `Model bạn chọn hiện đang tạm ngưng trên máy chủ bên thứ 3 (503). Hãy bấm "Tải danh sách model" trong phần Cấu hình API Key để chọn model đang hoạt động (ví dụ: gemini-4-hydrogen, gemini-3.8-flash, gpt-6.3-astra). Chi tiết: ${raw}`,
    };
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    return {
      status: 503,
      message: `Máy chủ AI hiện đang quá tải hoặc model tạm thời không sẵn sàng (503). Chi tiết: ${raw}`,
    };
  }
  return {
    status: 500,
    message: `Lỗi xử lý AI: ${raw}`,
  };
}

function buildConfigResponsePayload() {
  const view = getApiConfigPublicView();
  const models = resolveModelConfig();
  return {
    ...view,
    effectivePrimaryModel: models.primaryModel,
    effectiveFallbackModel: models.fallbackModel ?? '',
    effectiveTtsModel: models.primaryTtsModel,
    effectiveTtsFallbackModel: models.fallbackTtsModel ?? '',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '150mb' }));

  app.get('/api/health', (_req, res) => {
    const mainStats = geminiKeyPool.getPoolStats();
    const ttsStats = geminiTtsKeyPool.getPoolStats();
    res.json({
      ok: true,
      ...mainStats,
      ttsTotalKeys: ttsStats.totalKeys,
      ttsBaseUrl: ttsStats.baseUrl,
    });
  });

  app.get('/api/settings/api-config', (_req, res) => {
    res.json(buildConfigResponsePayload());
  });

  app.post('/api/settings/api-config', (req, res) => {
    try {
      const body = req.body ?? {};
      saveApiConfig({
        apiProtocol: typeof body.apiProtocol === 'string' ? sanitizeProtocol(body.apiProtocol) : undefined,
        geminiApiKey: typeof body.geminiApiKey === 'string' ? body.geminiApiKey : undefined,
        clearApiKey: Boolean(body.clearApiKey),
        geminiApiKeys: typeof body.geminiApiKeys === 'string' ? body.geminiApiKeys : undefined,
        clearBackupKeys: Boolean(body.clearBackupKeys),
        baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : undefined,
        model: typeof body.model === 'string' ? body.model : undefined,
        fallbackModel: typeof body.fallbackModel === 'string' ? body.fallbackModel : undefined,
        ttsApiKey: typeof body.ttsApiKey === 'string' ? body.ttsApiKey : undefined,
        clearTtsApiKey: Boolean(body.clearTtsApiKey),
        ttsBaseUrl: typeof body.ttsBaseUrl === 'string' ? body.ttsBaseUrl : undefined,
        ttsModel: typeof body.ttsModel === 'string' ? body.ttsModel : undefined,
        ttsFallbackModel: typeof body.ttsFallbackModel === 'string' ? body.ttsFallbackModel : undefined,
        disableThinking: typeof body.disableThinking === 'boolean' ? body.disableThinking : undefined,
      });
      geminiKeyPool.resetClientsAndCooldowns();
      geminiTtsKeyPool.resetClientsAndCooldowns();
      res.json({ ok: true, ...buildConfigResponsePayload() });
    } catch (err) {
      console.error('Error saving API config:', err);
      res.status(500).json({ error: 'Không thể lưu cấu hình API.' });
    }
  });

  app.delete('/api/settings/api-config', (_req, res) => {
    try {
      resetApiConfig();
      geminiKeyPool.resetClientsAndCooldowns();
      geminiTtsKeyPool.resetClientsAndCooldowns();
      res.json({ ok: true, ...buildConfigResponsePayload() });
    } catch (err) {
      console.error('Error resetting API config:', err);
      res.status(500).json({ error: 'Không thể đặt lại cấu hình API.' });
    }
  });

  app.post('/api/settings/models', async (req, res) => {
    try {
      const body = req.body ?? {};
      const inputKey = cleanOptionalEnvValue(typeof body.geminiApiKey === 'string' ? body.geminiApiKey : undefined);
      const savedKeys = loadGeminiApiKeys();
      const apiKey = inputKey || savedKeys[0];
      if (!apiKey) {
        res.status(400).json({ ok: false, error: 'Vui lòng nhập API Key trước khi tải danh sách model.' });
        return;
      }

      const baseUrl = typeof body.baseUrl === 'string' ? normalizeBaseUrl(body.baseUrl) : loadGeminiBaseUrl();
      const apiProtocol: ApiProtocol =
        typeof body.apiProtocol === 'string'
          ? sanitizeProtocol(body.apiProtocol)
          : sanitizeProtocol(process.env.GEMINI_API_PROTOCOL);

      const result = await fetchAvailableModels({ apiKey, baseUrl, apiProtocol });
      res.json({
        ok: true,
        models: result.models,
        protocolUsed: result.protocolUsed,
        endpointUsed: result.endpointUsed,
      });
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      res.status(status).json({ ok: false, error: message });
    }
  });

  app.post('/api/settings/test-connection', async (req, res) => {
    const startedAt = Date.now();
    try {
      const body = req.body ?? {};
      const mode = body.mode === 'tts' ? 'tts' : 'text';
      const models = resolveModelConfig();

      if (mode === 'tts') {
        const inputTtsKey = cleanOptionalEnvValue(typeof body.ttsApiKey === 'string' ? body.ttsApiKey : undefined);
        const inputMainKey = cleanOptionalEnvValue(typeof body.geminiApiKey === 'string' ? body.geminiApiKey : undefined);
        const savedTtsKeys = loadTtsApiKeys();
        const savedMainKeys = loadGeminiApiKeys();
        const key = inputTtsKey || savedTtsKeys[0] || inputMainKey || savedMainKeys[0];
        if (!key) {
          res.status(400).json({ ok: false, error: 'Chưa có API Key để kiểm tra TTS.' });
          return;
        }

        const inputTtsBase = typeof body.ttsBaseUrl === 'string' ? normalizeBaseUrl(body.ttsBaseUrl) : undefined;
        const inputMainBase = typeof body.baseUrl === 'string' ? normalizeBaseUrl(body.baseUrl) : undefined;
        const hasDedicatedTtsKey = Boolean(inputTtsKey || savedTtsKeys.length > 0);
        // When using a dedicated Google AI Studio TTS key with blank ttsBaseUrl, connect directly to official Google
        const resolvedTtsBase =
          inputTtsBase ?? (hasDedicatedTtsKey ? undefined : inputMainBase ?? loadTtsBaseUrl());

        const ttsModel =
          cleanOptionalEnvValue(typeof body.ttsModel === 'string' ? body.ttsModel : undefined) ||
          models.primaryTtsModel;

        const ttsClient = createGeminiClient(key, resolvedTtsBase, true);
        const ttsRes = await ttsClient.models.generateContent({
          model: ttsModel,
          contents: [{ role: 'user', parts: [{ text: 'Xin chào bà con làng cười.' }] }],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: 'Charon' },
              },
            },
          },
        });

        const hasAudio = Boolean(ttsRes.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data));
        if (!hasAudio) {
          res.status(502).json({
            ok: false,
            error: `Model ${ttsModel} phản hồi nhưng không trả về dữ liệu âm thanh AUDIO.`,
          });
          return;
        }

        res.json({
          ok: true,
          mode: 'tts',
          model: ttsModel,
          protocolUsed: 'gemini',
          baseUrl: resolvedTtsBase ?? `${OFFICIAL_GEMINI_BASE_URL} (Mặc định Google)`,
          latencyMs: Date.now() - startedAt,
          replyPreview: 'Tạo mẫu âm thanh TTS thành công!',
        });
        return;
      }

      const inputKey = cleanOptionalEnvValue(typeof body.geminiApiKey === 'string' ? body.geminiApiKey : undefined);
      const savedKeys = loadGeminiApiKeys();
      const apiKey = inputKey || savedKeys[0];
      if (!apiKey) {
        res.status(400).json({ ok: false, error: 'Vui lòng nhập API Key trước khi kiểm tra kết nối.' });
        return;
      }

      const baseUrl = typeof body.baseUrl === 'string' ? normalizeBaseUrl(body.baseUrl) : loadGeminiBaseUrl();
      const model =
        cleanOptionalEnvValue(typeof body.model === 'string' ? body.model : undefined) || models.primaryModel;
      const apiProtocol: ApiProtocol =
        typeof body.apiProtocol === 'string'
          ? sanitizeProtocol(body.apiProtocol)
          : sanitizeProtocol(process.env.GEMINI_API_PROTOCOL);

      const testResult = await generateTextSingleCall({
        apiKey,
        baseUrl,
        apiProtocol,
        model,
        prompt: 'Chỉ trả lời đúng 1 từ: OK',
        maxTokens: 32,
        timeoutMs: 25_000,
      });

      res.json({
        ok: true,
        mode: 'text',
        model,
        protocolUsed: testResult.protocolUsed,
        baseUrl: testResult.endpointUsed,
        latencyMs: Date.now() - startedAt,
        replyPreview: (testResult.text || 'OK').slice(0, 120),
      });
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      res.status(status).json({
        ok: false,
        latencyMs: Date.now() - startedAt,
        error: message,
      });
    }
  });

  app.get('/api/backgrounds', (_req, res) => {
    res.json({ items: listSavedBackgrounds() });
  });

  app.get('/api/backgrounds/file/:fileName', (req, res) => {
    const filePath = resolveBackgroundFilePath(req.params.fileName);
    if (!filePath) {
      res.status(404).json({ error: 'Không tìm thấy ảnh bối cảnh.' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(filePath);
  });

  app.post('/api/backgrounds/upload', (req, res) => {
    try {
      const { name, description, tags, settingId, timeOfDay, dataUrl } = req.body ?? {};
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
        res.status(400).json({ error: 'File tải lên phải là hình ảnh hợp lệ (JPG, PNG, WebP, SVG).' });
        return;
      }
      const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (!match) {
        res.status(400).json({ error: 'Dữ liệu ảnh base64 không hợp lệ.' });
        return;
      }
      const mimeType = match[1];
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length === 0 || buffer.length > 15 * 1024 * 1024) {
        res.status(400).json({ error: 'Kích thước ảnh không hợp lệ (tối đa 15MB).' });
        return;
      }
      const item = saveBackgroundToLibrary({
        name: typeof name === 'string' && name.trim() ? name.trim() : 'Bối cảnh tải lên',
        description: typeof description === 'string' ? description : '',
        prompt: '',
        tags: Array.isArray(tags) ? tags : [],
        settingId: typeof settingId === 'string' ? settingId : 'banyan_yard',
        timeOfDay: typeof timeOfDay === 'string' ? timeOfDay : 'morning',
        source: 'upload',
        mimeType,
        buffer,
      });
      res.json({ ok: true, item });
    } catch (err) {
      console.error('Error uploading background:', err);
      res.status(500).json({ error: 'Không thể lưu ảnh bối cảnh tải lên.' });
    }
  });

  app.delete('/api/backgrounds/:id', (req, res) => {
    const removed = deleteSavedBackground(req.params.id);
    if (!removed) {
      res.status(404).json({ error: 'Không tìm thấy bối cảnh cần xóa.' });
      return;
    }
    res.json({ ok: true });
  });

  async function generateSceneBackgroundMedia(options: {
    name: string;
    description: string;
    prompt: string;
    timeOfDay: string;
  }): Promise<{ buffer: Buffer; mimeType: string; source: 'ai-image' | 'ai-svg' }> {
    const timeLabel =
      options.timeOfDay === 'evening'
        ? 'warm lantern-lit evening / twilight night sky'
        : options.timeOfDay === 'sunset'
        ? 'golden-orange sunset sky'
        : options.timeOfDay === 'noon'
        ? 'bright sunny midday light'
        : 'soft warm morning sunlight';

    const imagePrompt = `Vertical 9:16 (1080x1920) 2D hand-painted Vietnamese folk cartoon background illustration (inspired by Dong Ho folk paintings and Studio Ghibli warmth).
Scene title: ${options.name}
Scene details: ${options.prompt || options.description}
Lighting & atmosphere: ${timeLabel}.
STRICT COMPOSITION RULES:
- NO people, NO humans, NO cartoon characters, NO animals in the foreground (empty stage background only).
- NO text, NO captions, NO letters, NO watermarks.
- Keep the lower third (bottom 35%) as an open, clear ground/floor/path/yard area where 2D animated characters will stand.
- Place rich architectural landmarks, foliage, props, and atmospheric details in the upper & middle two-thirds to clearly tell the story location.
- Warm traditional Northern Vietnamese folk color palette with crisp dark ink outlines and painterly shading.`;

    // Tier 1: Google Gemini Native Image generation (uses Google AI Studio key if available)
    const ttsKeys = loadTtsApiKeys();
    const ttsBase = loadTtsBaseUrl();
    const mainKeys = loadGeminiApiKeys();
    const mainBase = loadGeminiBaseUrl();

    const googleImageKey =
      (ttsKeys.length > 0 && (!ttsBase || /generativelanguage\.googleapis\.com/i.test(ttsBase))
        ? ttsKeys[0]
        : undefined) ||
      (mainKeys.length > 0 && (!mainBase || /generativelanguage\.googleapis\.com/i.test(mainBase))
        ? mainKeys[0]
        : undefined);

    if (googleImageKey) {
      const imageModels = ['gemini-2.5-flash-image', 'gemini-2.0-flash-exp-image-generation'];
      const client = createGeminiClient(googleImageKey, undefined, true);
      for (const imgModel of imageModels) {
        try {
          const imgRes = await client.models.generateContent({
            model: imgModel,
            contents: imagePrompt,
            config: {
              responseModalities: ['IMAGE', 'TEXT'],
            },
          });
          const part = imgRes.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data);
          if (part?.inlineData?.data) {
            return {
              buffer: Buffer.from(part.inlineData.data, 'base64'),
              mimeType: part.inlineData.mimeType || 'image/png',
              source: 'ai-image',
            };
          }
        } catch (err) {
          console.log(`[BgGen] Google image model ${imgModel} skipped:`, err instanceof Error ? err.message : err);
        }
      }
    }

    // Tier 2: OpenAI-compatible /v1/images/generations if a third-party baseUrl is configured
    if (mainKeys.length > 0 && mainBase && !/generativelanguage\.googleapis\.com/i.test(mainBase)) {
      const openAiBase = resolveOpenAiBaseUrl(mainBase);
      if (openAiBase) {
        try {
          const imgEndpoint = `${openAiBase}/images/generations`;
          const r = await fetch(imgEndpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${mainKeys[0]}`,
            },
            body: JSON.stringify({
              model: 'gpt-image-1',
              prompt: imagePrompt,
              size: '1024x1792',
              n: 1,
              response_format: 'b64_json',
            }),
            signal: AbortSignal.timeout(25_000),
          });
          if (r.ok) {
            const j: any = await r.json();
            const b64 = j?.data?.[0]?.b64_json;
            if (typeof b64 === 'string' && b64.length > 100) {
              return {
                buffer: Buffer.from(b64, 'base64'),
                mimeType: 'image/png',
                source: 'ai-image',
              };
            }
            const imgUrl = j?.data?.[0]?.url;
            if (typeof imgUrl === 'string' && imgUrl.startsWith('http')) {
              const dl = await fetch(imgUrl, { signal: AbortSignal.timeout(15_000) });
              if (dl.ok) {
                const arr = Buffer.from(await dl.arrayBuffer());
                return {
                  buffer: arr,
                  mimeType: dl.headers.get('content-type') || 'image/png',
                  source: 'ai-image',
                };
              }
            }
          }
        } catch (err) {
          console.log('[BgGen] Third-party /images/generations skipped:', err instanceof Error ? err.message : err);
        }
      }
    }

    // Tier 3: Rich multi-layer 9:16 Dong Ho folk vector illustration via the configured text model (works with any provider including starimg)
    const svgPrompt = `Create a richly detailed, atmospheric 2D Vietnamese folk cartoon scenic background illustration in vertical 9:16 format.
Scene title: "${options.name}"
Scene description: "${options.prompt || options.description}"
Lighting / time of day: ${timeLabel}.

STRICT REQUIREMENTS:
- Return ONLY raw valid <svg viewBox="0 0 1080 1920" width="1080" height="1920" xmlns="http://www.w3.org/2000/svg">...</svg> (no markdown fences, no explanation).
- NO people, NO characters, NO text labels anywhere.
- Use <defs> with lush <linearGradient> and <radialGradient> for sky, sun/moon glow, water reflections, and ground depth.
- Layer depth clearly:
  1) Sky & atmospheric sun/moon/clouds/lantern glow (y=0..820)
  2) Distant misty mountains, village roofs, bamboo groves, sea horizon, or palace silhouettes matching "${options.name}" (y=480..1080)
  3) Midground story-specific landmarks & detailed architecture/trees/boats/caves/bridges/markets with warm Dong Ho folk colors and clean dark ink outlines (#1E1B18, stroke-width 4-6) (y=620..1240)
  4) Clear, open foreground yard/road/floor/beach/shoreline stage (y=1120..1920) with subtle paving stones, grass tufts, or shadows so 2D characters can stand prominently on top.
- Make the artwork rich (at least 35-60 meaningful SVG shapes/paths/groups) so the scene unmistakably matches "${options.name}".`;

    const { primaryModel, fallbackModel } = resolveModelConfig();
    const runBgSvg = (modelName: string) =>
      geminiKeyPool.executeWithRotation(
        modelName,
        ({ apiKey }) =>
          generateTextSingleCall({
            apiKey,
            baseUrl: loadGeminiBaseUrl(),
            model: modelName,
            prompt: svgPrompt,
            useThinking: shouldUseThinkingConfig(modelName),
            timeoutMs: 90_000,
          }),
        { maxTransientRetriesPerKey: 1 }
      );

    let svgRes;
    if (geminiKeyPool.hasReadyKey(primaryModel) || !fallbackModel) {
      try {
        svgRes = await runBgSvg(primaryModel);
      } catch (err) {
        if (fallbackModel && fallbackModel !== primaryModel && shouldFallbackModel(err)) {
          svgRes = await runBgSvg(fallbackModel);
        } else {
          throw err;
        }
      }
    } else {
      svgRes = await runBgSvg(fallbackModel);
    }

    const raw = (svgRes.text ?? '').trim();
    const match = raw.match(/<svg[\s\S]*?<\/svg>/i);
    if (!match) {
      throw new Error('Model AI không trả về dữ liệu hình ảnh bối cảnh hợp lệ.');
    }

    let svgMarkup = match[0]
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/\son\w+="[^"]*"/gi, '');
    if (!svgMarkup.includes('xmlns=')) {
      svgMarkup = svgMarkup.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    if (!svgMarkup.includes('viewBox=')) {
      svgMarkup = svgMarkup.replace('<svg', '<svg viewBox="0 0 1080 1920"');
    }

    return {
      buffer: Buffer.from(svgMarkup, 'utf8'),
      mimeType: 'image/svg+xml',
      source: 'ai-svg',
    };
  }

  app.post('/api/backgrounds/generate', async (req, res) => {
    try {
      const {
        backgroundId,
        name,
        description = '',
        prompt = '',
        settingId = 'banyan_yard',
        timeOfDay = 'morning',
        tags = [],
        forceNew = false,
      } = req.body ?? {};

      const cleanName = typeof name === 'string' && name.trim() ? name.trim() : 'Bối cảnh dân gian';

      if (!forceNew) {
        const matched = findMatchingSavedBackground({
          id: typeof backgroundId === 'string' ? backgroundId : undefined,
          name: cleanName,
        });
        if (matched) {
          res.json({ ok: true, item: matched, reused: true });
          return;
        }
      }

      const generated = await generateSceneBackgroundMedia({
        name: cleanName,
        description: typeof description === 'string' ? description : cleanName,
        prompt: typeof prompt === 'string' ? prompt : '',
        timeOfDay: typeof timeOfDay === 'string' ? timeOfDay : 'morning',
      });

      const item = saveBackgroundToLibrary({
        name: cleanName,
        description: typeof description === 'string' && description.trim() ? description.trim() : cleanName,
        prompt: typeof prompt === 'string' ? prompt.trim() : '',
        tags: Array.isArray(tags) ? tags : [],
        settingId: typeof settingId === 'string' ? settingId : 'banyan_yard',
        timeOfDay: typeof timeOfDay === 'string' ? timeOfDay : 'morning',
        source: generated.source,
        mimeType: generated.mimeType,
        buffer: generated.buffer,
      });

      res.json({ ok: true, item, reused: false });
    } catch (err) {
      console.error('Error generating background:', err);
      const { status, message } = extractGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // =========================================================================
  // Reusable AI Character Sprite Library (Mẫu 2: Chibi Dân Gian Hài Hước)
  // =========================================================================
  app.get('/api/characters/library', (_req, res) => {
    res.json({ items: listSavedCharacters() });
  });

  app.get('/api/characters/file/:fileName', (req, res) => {
    const filePath = resolveCharacterFilePath(req.params.fileName);
    if (!filePath) {
      res.status(404).json({ error: 'Không tìm thấy ảnh nhân vật.' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(filePath);
  });

  app.post('/api/characters/upload', (req, res) => {
    try {
      const { name, role = '', gender = 'male', ageGroup = 'adult', dataUrl } = req.body ?? {};
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
        res.status(400).json({ error: 'File tải lên phải là hình ảnh hợp lệ (PNG, JPG, WebP, SVG).' });
        return;
      }
      const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (!match) {
        res.status(400).json({ error: 'Dữ liệu ảnh base64 không hợp lệ.' });
        return;
      }
      const mimeType = match[1];
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length === 0 || buffer.length > 15 * 1024 * 1024) {
        res.status(400).json({ error: 'Kích thước ảnh nhân vật không hợp lệ (tối đa 15MB).' });
        return;
      }
      const item = saveCharacterToLibrary({
        name: typeof name === 'string' && name.trim() ? name.trim() : 'Nhân vật tải lên',
        role: typeof role === 'string' ? role : '',
        prompt: '',
        gender: gender === 'female' ? 'female' : 'male',
        ageGroup: ['child', 'young', 'adult', 'elder'].includes(ageGroup) ? ageGroup : 'adult',
        source: 'upload',
        mimeType,
        buffer,
      });
      res.json({ ok: true, item });
    } catch (err) {
      console.error('Error uploading character sprite:', err);
      res.status(500).json({ error: 'Không thể lưu ảnh nhân vật tải lên.' });
    }
  });

  app.delete('/api/characters/library/:id', (req, res) => {
    const removed = deleteSavedCharacter(req.params.id);
    if (!removed) {
      res.status(404).json({ error: 'Không tìm thấy nhân vật cần xóa.' });
      return;
    }
    res.json({ ok: true });
  });

  async function generateChibiCharacterSpriteMedia(options: {
    name: string;
    role: string;
    prompt: string;
    gender: string;
    ageGroup: string;
  }): Promise<{ buffer: Buffer; mimeType: string; source: 'ai-image' | 'ai-svg' }> {
    const imagePrompt = `Single full-body standing character sprite of Vietnamese folk comedy character "${options.name}" (${options.role}).
Visual description: ${options.prompt || options.role || options.name}.
Gender: ${options.gender}, Age group: ${options.ageGroup}.
ART STYLE (STRICT — Mẫu 2 Chibi Dân Gian):
- Adorable 2-head-tall CHIBI Vietnamese folk comedy cartoon illustration for viral YouTube Shorts.
- Big expressive sparkling anime-cartoon eyes, rosy blushed cheeks with subtle blush lines, crisp warm dark-brown ink outlines (#2A1B16), smooth vibrant cel-shading, authentic traditional Vietnamese folk costume details (chữ Thọ brocade motifs, yếm đào / áo tứ thân / áo dài ngũ thân / khăn xếp / nón lá).
- Full body front-facing standing pose centered in frame with feet clearly visible.
COMPOSITION FOR AUTOMATIC CUTOUT (CRITICAL):
- Solid pure flat #FFFFFF white background ONLY (NO scenery, NO background props, NO ground shadow, NO border, NO text, NO watermark).
- Only ONE single character in the image.`;

    const ttsKeys = loadTtsApiKeys();
    const ttsBase = loadTtsBaseUrl();
    const mainKeys = loadGeminiApiKeys();
    const mainBase = loadGeminiBaseUrl();

    const googleImageKey =
      (ttsKeys.length > 0 && (!ttsBase || /generativelanguage\.googleapis\.com/i.test(ttsBase))
        ? ttsKeys[0]
        : undefined) ||
      (mainKeys.length > 0 && (!mainBase || /generativelanguage\.googleapis\.com/i.test(mainBase))
        ? mainKeys[0]
        : undefined);

    // Tier 1: Google Gemini Native Image generation
    if (googleImageKey) {
      const imageModels = ['gemini-2.5-flash-image', 'gemini-2.0-flash-exp-image-generation'];
      const client = createGeminiClient(googleImageKey, undefined, true);
      for (const imgModel of imageModels) {
        try {
          const imgRes = await client.models.generateContent({
            model: imgModel,
            contents: imagePrompt,
            config: {
              responseModalities: ['IMAGE', 'TEXT'],
            },
          });
          const part = imgRes.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data);
          if (part?.inlineData?.data) {
            return {
              buffer: Buffer.from(part.inlineData.data, 'base64'),
              mimeType: part.inlineData.mimeType || 'image/png',
              source: 'ai-image',
            };
          }
        } catch (err) {
          console.log(`[CharGen] Google image model ${imgModel} skipped:`, err instanceof Error ? err.message : err);
        }
      }
    }

    // Tier 2: OpenAI-compatible /v1/images/generations
    if (mainKeys.length > 0 && mainBase && !/generativelanguage\.googleapis\.com/i.test(mainBase)) {
      const openAiBase = resolveOpenAiBaseUrl(mainBase);
      if (openAiBase) {
        try {
          const r = await fetch(`${openAiBase}/images/generations`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${mainKeys[0]}`,
            },
            body: JSON.stringify({
              model: 'gpt-image-1',
              prompt: imagePrompt,
              size: '1024x1024',
              response_format: 'b64_json',
            }),
          });
          if (r.ok) {
            const j: any = await r.json();
            const b64 = j?.data?.[0]?.b64_json;
            const imgUrl = j?.data?.[0]?.url;
            if (b64) {
              return { buffer: Buffer.from(b64, 'base64'), mimeType: 'image/png', source: 'ai-image' };
            }
            if (imgUrl) {
              const dl = await fetch(imgUrl);
              if (dl.ok) {
                return {
                  buffer: Buffer.from(await dl.arrayBuffer()),
                  mimeType: dl.headers.get('content-type') || 'image/png',
                  source: 'ai-image',
                };
              }
            }
          }
        } catch (err) {
          console.log('[CharGen] OpenAI image endpoint skipped:', err instanceof Error ? err.message : err);
        }
      }
    }

    // Tier 3: Rich transparent Chibi Dân Gian (Mẫu 2) SVG via configured text model (works with starimg!)
    const svgMarkup = await generateFolkSvgMarkup(
      options.name,
      `${options.role}. ${options.prompt}. Gender: ${options.gender}, Age: ${options.ageGroup}`,
      'character',
      false
    );
    let cleaned = svgMarkup
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/\son\w+="[^"]*"/gi, '');
    if (!cleaned.includes('xmlns=')) {
      cleaned = cleaned.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    return {
      buffer: Buffer.from(cleaned, 'utf8'),
      mimeType: 'image/svg+xml',
      source: 'ai-svg',
    };
  }

  app.post('/api/characters/generate', async (req, res) => {
    try {
      const {
        spriteId,
        name,
        role = '',
        prompt = '',
        gender = 'male',
        ageGroup = 'adult',
        forceNew = false,
      } = req.body ?? {};
      const cleanName = typeof name === 'string' && name.trim() ? name.trim() : 'Nhân vật dân gian';

      if (!forceNew) {
        const matched = findMatchingSavedCharacter({
          id: typeof spriteId === 'string' ? spriteId : undefined,
          name: cleanName,
        });
        if (matched) {
          res.json({ ok: true, item: matched, reused: true });
          return;
        }
      }

      const generated = await generateChibiCharacterSpriteMedia({
        name: cleanName,
        role: typeof role === 'string' ? role : '',
        prompt: typeof prompt === 'string' ? prompt : '',
        gender: gender === 'female' ? 'female' : 'male',
        ageGroup: ['child', 'young', 'adult', 'elder'].includes(ageGroup) ? ageGroup : 'adult',
      });

      const item = saveCharacterToLibrary({
        name: cleanName,
        role: typeof role === 'string' ? role : '',
        prompt: typeof prompt === 'string' ? prompt : '',
        gender: gender === 'female' ? 'female' : 'male',
        ageGroup: ['child', 'young', 'adult', 'elder'].includes(ageGroup) ? ageGroup : 'adult',
        source: generated.source,
        mimeType: generated.mimeType,
        buffer: generated.buffer,
      });

      res.json({ ok: true, item, reused: false });
    } catch (err) {
      console.error('Error generating character sprite:', err);
      const { status, message } = extractGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // =========================================================================
  // Disk-Backed Multi-Project Manager API (/api/projects)
  // =========================================================================
  app.get('/api/projects', (_req, res) => {
    res.json({ items: listSavedProjects() });
  });

  app.get('/api/projects/:id', (req, res) => {
    const project = getSavedProject(req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Không tìm thấy dự án trên ổ cứng.' });
      return;
    }
    res.json({ ok: true, project });
  });

  app.post('/api/projects', (req, res) => {
    try {
      const { project } = req.body ?? {};
      if (!project || typeof project !== 'object' || !Array.isArray(project.segments)) {
        res.status(400).json({ error: 'Dữ liệu dự án không hợp lệ.' });
        return;
      }
      const summary = saveProjectToLibrary(project);
      res.json({ ok: true, item: summary });
    } catch (err) {
      console.error('Error saving project:', err);
      res.status(500).json({ error: 'Không thể lưu dự án lên ổ cứng.' });
    }
  });

  app.post('/api/projects/:id/duplicate', (req, res) => {
    try {
      const cloned = duplicateSavedProject(req.params.id);
      if (!cloned) {
        res.status(404).json({ error: 'Không tìm thấy dự án cần nhân bản.' });
        return;
      }
      res.json({ ok: true, item: cloned.summary, project: cloned.project });
    } catch (err) {
      console.error('Error duplicating project:', err);
      res.status(500).json({ error: 'Không thể nhân bản dự án.' });
    }
  });

  app.delete('/api/projects/:id', (req, res) => {
    const removed = deleteSavedProject(req.params.id);
    if (!removed) {
      res.status(404).json({ error: 'Không tìm thấy dự án cần xóa.' });
      return;
    }
    res.json({ ok: true });
  });

  // =========================================================================
  // YouTube Data API v3 — OAuth 2.0, Resumable Shorts Upload & Scheduling
  // =========================================================================
  const buildYouTubeRedirectUri = (req: express.Request): string => {
    const proto = req.headers['x-forwarded-proto']?.toString().split(',')[0] || req.protocol || 'http';
    const host = req.headers.host || `localhost:${process.env.PORT || 3000}`;
    return `${proto}://${host}/api/youtube/oauth/callback`;
  };

  app.get('/api/exports/latest', (_req, res) => {
    res.json({ latestExport: getLatestExportInfo() });
  });

  app.get('/api/youtube/status', (req, res) => {
    res.json(getYouTubePublicStatus(buildYouTubeRedirectUri(req)));
  });

  app.post('/api/youtube/credentials', (req, res) => {
    try {
      const { clientId, clientSecret, rawJson } = req.body ?? {};
      saveYouTubeCredentials({ clientId, clientSecret, rawJson });
      res.json({ ok: true, ...getYouTubePublicStatus(buildYouTubeRedirectUri(req)) });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Không thể lưu Google OAuth Credentials.',
      });
    }
  });

  app.get('/api/youtube/auth-url', (req, res) => {
    try {
      const redirectUri = buildYouTubeRedirectUri(req);
      const authUrl = createYouTubeAuthUrl(redirectUri);
      res.json({ ok: true, authUrl, redirectUri });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Không thể tạo liên kết đăng nhập Google.',
      });
    }
  });

  app.get('/api/youtube/oauth/callback', async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const oauthErr = typeof req.query.error === 'string' ? req.query.error : '';

    const renderCallbackHtml = (ok: boolean, message: string) => {
      const safeMsg = message.replace(/[<>&"]/g, (c) =>
        ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c] || c)
      );
      return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>Kết nối YouTube — Làng Cười Shorts</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;background:#FFFDF7;color:#1E293B;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px}
.card{max-width:440px;background:#fff;border:1px solid #E2E8F0;border-radius:16px;padding:28px;text-align:center;box-shadow:0 8px 30px rgba(0,0,0,0.06)}
h1{font-size:18px;margin:0 0 10px;color:${ok ? '#047857' : '#B91C1C'}}p{font-size:13px;line-height:1.6;color:#475569;margin:0 0 18px}
button{background:#0F172A;color:#fff;border:none;border-radius:8px;padding:9px 18px;font-size:13px;font-weight:600;cursor:pointer}</style></head>
<body><div class="card"><h1>${ok ? 'Kết nối kênh YouTube thành công!' : 'Chưa thể kết nối YouTube'}</h1>
<p>${safeMsg}</p><button onclick="window.close()">Đóng cửa sổ này</button></div>
<script>try{if(window.opener){window.opener.postMessage({type:'langcuoi:youtube-oauth',ok:${ok ? 'true' : 'false'},message:${JSON.stringify(message)}},'*');}}catch(e){}
${ok ? 'setTimeout(function(){window.close();},1400);' : ''}</script></body></html>`;
    };

    if (oauthErr) {
      res.status(400).send(renderCallbackHtml(false, `Google trả về lỗi: ${oauthErr}`));
      return;
    }
    if (!code || !state) {
      res.status(400).send(renderCallbackHtml(false, 'Thiếu mã xác thực (code/state) từ Google.'));
      return;
    }

    try {
      const channel = await completeYouTubeOAuthCallback(code, state);
      const label = channel ? `Đã kết nối thành công với kênh "${channel.title}". Cửa sổ sẽ tự đóng...` : 'Đã xác thực thành công. Cửa sổ sẽ tự đóng...';
      res.status(200).send(renderCallbackHtml(true, label));
    } catch (err) {
      res
        .status(400)
        .send(
          renderCallbackHtml(
            false,
            err instanceof Error ? err.message : 'Lỗi xác thực OAuth YouTube.'
          )
        );
    }
  });

  app.post('/api/youtube/disconnect', (req, res) => {
    const clearCredentials = Boolean(req.body?.clearCredentials);
    disconnectYouTubeAccount(clearCredentials);
    res.json({ ok: true, ...getYouTubePublicStatus(buildYouTubeRedirectUri(req)) });
  });

  app.get('/api/youtube/channel-videos', async (_req, res) => {
    try {
      const data = await fetchYouTubeChannelDashboard();
      res.json({ ok: true, ...data });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Không thể tải dữ liệu kênh YouTube.',
      });
    }
  });

  app.post('/api/youtube/upload', async (req, res) => {
    try {
      const {
        exportId,
        videoBase64,
        title,
        description = '',
        tags = [],
        privacyStatus = 'private',
        publishAt = '',
        madeForKids = false,
        postFirstComment = false,
        firstCommentText = '',
      } = req.body ?? {};

      let videoBuffer: Buffer | null = null;
      if (typeof exportId === 'string' && exportId.trim()) {
        const mp4Path = resolveExportedMp4Path(exportId.trim());
        if (!mp4Path) {
          res.status(404).json({
            error: 'Không tìm thấy file MP4 vừa xuất trên máy chủ. Hãy bấm "Xuất MP4 & Đăng ngay" hoặc chọn file MP4 từ máy.',
          });
          return;
        }
        videoBuffer = fs.readFileSync(mp4Path);
      } else if (typeof videoBase64 === 'string' && videoBase64.trim()) {
        const raw = videoBase64.includes(',') ? videoBase64.split(',')[1] : videoBase64;
        videoBuffer = Buffer.from(raw, 'base64');
      }

      if (!videoBuffer || videoBuffer.length < 100) {
        res.status(400).json({
          error: 'Chưa có file video MP4 để tải lên YouTube. Hãy xuất MP4 trước hoặc chọn file .mp4 từ máy tính.',
        });
        return;
      }

      const validPriv: YouTubePrivacyStatus =
        privacyStatus === 'public' || privacyStatus === 'unlisted' ? privacyStatus : 'private';

      const record = await uploadShortToYouTube({
        videoBuffer,
        title: typeof title === 'string' && title.trim() ? title.trim() : 'Truyện Dân Gian #Shorts',
        description: typeof description === 'string' ? description : '',
        tags: Array.isArray(tags) ? tags.map(String) : [],
        privacyStatus: validPriv,
        publishAt: typeof publishAt === 'string' && publishAt.trim() ? publishAt.trim() : undefined,
        madeForKids: Boolean(madeForKids),
        postFirstComment: Boolean(postFirstComment),
        firstCommentText: typeof firstCommentText === 'string' ? firstCommentText : '',
      });

      res.json({ ok: true, record, status: getYouTubePublicStatus(buildYouTubeRedirectUri(req)) });
    } catch (err) {
      console.error('YouTube upload error:', err);
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Lỗi tải video lên YouTube.',
      });
    }
  });

  function buildFallbackFolkSvg(kind: 'character' | 'prop'): string {
    if (kind === 'prop') {
      return `<svg viewBox="0 0 260 260" xmlns="http://www.w3.org/2000/svg"><ellipse cx="130" cy="222" rx="76" ry="18" fill="#00000028"/><rect x="52" y="72" width="156" height="130" rx="22" fill="#D97706" stroke="#2A1B16" stroke-width="5"/><path d="M52 108 H208" stroke="#2A1B16" stroke-width="5"/><rect x="108" y="96" width="44" height="36" rx="8" fill="#FDE68A" stroke="#2A1B16" stroke-width="4.5"/><circle cx="130" cy="114" r="6" fill="#2A1B16"/></svg>`;
    }
    return `<svg viewBox="0 0 260 340" xmlns="http://www.w3.org/2000/svg"><ellipse cx="130" cy="316" rx="56" ry="13" fill="#00000022"/><path d="M76 306 L88 192 Q130 176 172 192 L184 306 Z" fill="#B45309" stroke="#2A1B16" stroke-width="4.5" stroke-linejoin="round"/><circle cx="130" cy="122" r="62" fill="#F9D5B5" stroke="#2A1B16" stroke-width="4.5"/><circle cx="106" cy="120" r="10" fill="#2A1B16"/><circle cx="102" cy="116" r="3" fill="#FFFFFF"/><circle cx="154" cy="120" r="10" fill="#2A1B16"/><circle cx="150" cy="116" r="3" fill="#FFFFFF"/><ellipse cx="92" cy="138" rx="11" ry="7" fill="#F472B6" fill-opacity="0.4"/><ellipse cx="168" cy="138" rx="11" ry="7" fill="#F472B6" fill-opacity="0.4"/><path d="M114 148 Q130 162 146 148" fill="none" stroke="#2A1B16" stroke-width="4" stroke-linecap="round"/><path d="M64 96 Q130 40 196 96 Z" fill="#92400E" stroke="#2A1B16" stroke-width="4.5" stroke-linejoin="round"/></svg>`;
  }

  async function generateFolkSvgMarkup(
    name: string,
    description: string,
    kind: 'character' | 'prop',
    fallbackOnError = false
  ): Promise<string> {
    const prompt =
      kind === 'character'
        ? `Create an adorable, high-craft 2D CHIBI Vietnamese folk comedy vector character illustration of "${name}" (${description}) in modern cel-shaded Vietnamese Dong Ho cartoon style.
Requirements:
- Return ONLY raw valid <svg viewBox="0 0 260 340" xmlns="http://www.w3.org/2000/svg">...</svg> markup with TRANSPARENT background (NO background rectangle, NO markdown fences, NO text).
- Use adorable 2.2-head-tall CHIBI proportions: big cute rounded head (centered near x=130, y=118, radius ~62), compact expressive body with traditional Vietnamese folk outfit & held prop, cute upturned folk shoes near y=316.
- Include <defs> linear/radial gradients for soft cel-shading on skin, glossy hair highlight arc, rosy blushed cheeks, big sparkling dark-brown eyes with white catchlights, crisp warm espresso ink outlines (stroke="#2A1B16" stroke-width="4.2" stroke-linejoin="round" stroke-linecap="round"), and authentic Vietnamese folk patterns (chữ Thọ brocade, yếm đào, khăn xếp, nón lá).
- Use 25-55 clean detailed SVG shapes so the character looks studio-quality and charming.`
        : `Create a super clear, iconic, high-contrast 2D Vietnamese folk cartoon vector illustration of the story prop/object "${name}" (${description}).
Requirements:
- Return ONLY raw valid <svg viewBox="0 0 260 260" xmlns="http://www.w3.org/2000/svg">...</svg> markup (no markdown fences, no commentary, NO text labels).
- Make the object large, unmistakable, and centered cleanly inside x=22..238, y=22..225 (filling ~78% of the canvas so viewers instantly recognize it on a mobile YouTube Shorts screen).
- Add a soft ground shadow ellipse near y=230, crisp bold dark ink outlines (stroke="#2A1B16" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"), warm vibrant traditional Dong Ho folk colors, and subtle highlight/shading layers (<defs> gradients or layered inner highlights).
- Use rich distinctive visual details (at least 12-25 clean SVG paths/shapes) so the prop looks handcrafted and vivid, never a plain box or blob.`;

    const { primaryModel, fallbackModel } = resolveModelConfig();
    const runSvgCall = (modelName: string) =>
      geminiKeyPool.executeWithRotation(
        modelName,
        ({ apiKey }) =>
          generateTextSingleCall({
            apiKey,
            baseUrl: loadGeminiBaseUrl(),
            model: modelName,
            prompt,
            useThinking: shouldUseThinkingConfig(modelName),
          }),
        { maxTransientRetriesPerKey: 1 }
      );

    let svgRes;
    try {
      if (geminiKeyPool.hasReadyKey(primaryModel) || !fallbackModel) {
        try {
          svgRes = await runSvgCall(primaryModel);
        } catch (err) {
          if (fallbackModel && fallbackModel !== primaryModel && shouldFallbackModel(err)) {
            svgRes = await runSvgCall(fallbackModel);
          } else {
            throw err;
          }
        }
      } else {
        svgRes = await runSvgCall(fallbackModel);
      }

      const raw = (svgRes.text ?? '').trim();
      const match = raw.match(/<svg[\s\S]*?<\/svg>/i);
      if (match) {
        return match[0];
      }
      return buildFallbackFolkSvg(kind);
    } catch (err) {
      if (fallbackOnError) {
        console.log(`SVG generation fallback for "${name}":`, err instanceof Error ? err.message : err);
        return buildFallbackFolkSvg(kind);
      }
      throw err;
    }
  }

  app.post('/api/assets/generate-custom', async (req, res) => {
    try {
      const { name, description, kind = 'character' } = req.body ?? {};
      if (!name || typeof name !== 'string') {
        res.status(400).json({ error: 'Thiếu tên tài nguyên cần tạo.' });
        return;
      }
      const svgMarkup = await generateFolkSvgMarkup(
        name.trim(),
        typeof description === 'string' && description.trim() ? description.trim() : name.trim(),
        kind === 'prop' ? 'prop' : 'character'
      );
      res.json({ svgMarkup });
    } catch (err) {
      const { status, message } = extractGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Stage 1: Generate Character Bible, Consistent Setting & Shorts Storyboard via gemini-4-hydrogen
  app.post('/api/story/generate', async (req, res) => {
    try {
      const {
        titleOrText,
        narratorVoiceName = 'Charon',
        pacingMode = 'fast_shorts',
        targetDurationSec,
        savedAssets = [],
      } = req.body ?? {};
      if (!titleOrText || typeof titleOrText !== 'string' || !titleOrText.trim()) {
        res.status(400).json({ error: 'Vui lòng nhập tên truyện hoặc nội dung truyện dân gian.' });
        return;
      }

      const fallbackDurationByMode: Record<string, number> = {
        fast_shorts: 35,
        classic_folk: 55,
        extended_shorts: 90,
        long_story: 120,
        full_3min: 180,
      };
      const rawDuration = Number(targetDurationSec);
      const clampedDuration = Math.max(
        25,
        Math.min(
          180,
          Number.isFinite(rawDuration) && rawDuration > 0
            ? Math.round(rawDuration)
            : fallbackDurationByMode[String(pacingMode)] ?? 35
        )
      );

      const durationPlan =
        clampedDuration <= 42
          ? { segRange: '4–5 phân đoạn', linesPerSeg: '1–2 câu ngắn', minWords: 80, maxWords: 115 }
          : clampedDuration <= 65
          ? { segRange: '5–7 phân đoạn', linesPerSeg: '2 câu vừa', minWords: 125, maxWords: 175 }
          : clampedDuration <= 100
          ? { segRange: '7–10 phân đoạn', linesPerSeg: '2–3 câu', minWords: 195, maxWords: 270 }
          : clampedDuration <= 140
          ? { segRange: '9–12 phân đoạn', linesPerSeg: '2–3 câu giàu thoại', minWords: 275, maxWords: 365 }
          : { segRange: '12–15 phân đoạn', linesPerSeg: '2–4 câu đầy đủ diễn biến', minWords: 375, maxWords: 470 };

      const savedNamesList = Array.isArray(savedAssets) && savedAssets.length > 0
        ? `\nKho tài nguyên tùy chỉnh đã có sẵn của người dùng: ${savedAssets.map((a: any) => `${a.name} (${a.kind})`).join(', ')}.`
        : '';

      const savedBackgroundItems = listSavedBackgrounds();
      const savedBgListPrompt =
        savedBackgroundItems.length > 0
          ? `\nKHO ẢNH BỐI CẢNH AI ĐÃ LƯU TRONG THƯ VIỆN (ƯU TIÊN TÁI SỬ DỤNG nếu khớp tình tiết cảnh quay — điền đúng ID vào "backgroundId"):\n${savedBackgroundItems
              .slice(0, 40)
              .map((b) => `      * id="${b.id}" | Tên: "${b.name}" | Mô tả: ${b.description}`)
              .join('\n')}`
          : '';

      const systemInstruction = `Bạn là Đạo diễn & Biên kịch chuyên sản xuất video hoạt hình YouTube Shorts (dọc 9:16, hỗ trợ linh hoạt từ 25 đến tối đa 180 giây / 3 phút) chuyển thể từ TRUYỆN DÂN GIAN & CỔ TÍCH VIỆT NAM.

NHIỆM VỤ BẮT BUỘC:
1. Nếu người dùng chỉ nhập TÊN TRUYỆN (ví dụ: "Thầy bói xem voi", "Tấm Cám", "Sọ Dưa", "Trạng Quỳnh lấy mèo", "Lợn cưới áo mới", "Treo biển", "Ăn khế trả vàng"...), hãy tái hiện đúng cốt truyện dân gian kinh điển của Việt Nam một cách sinh động, trọn vẹn, giữ trọn cao trào và cái kết đắt giá. Nếu người dùng dán NỘI DUNG TRUYỆN DÀI, hãy giữ đầy đủ các tình tiết và đối đáp đắt giá tương ứng với thời lượng mục tiêu.
2. GIỌNG ĐIỆU MIỀN BẮC & THỜI LƯỢNG MỤC TIÊU (~${clampedDuration} GIÂY):
   - Toàn bộ lời thoại và lời dẫn chuyện PHẢI dùng từ ngữ, ngữ điệu, khẩu khí đặc trưng miền Bắc (Hà Nội / đồng bằng Bắc Bộ): ví dụ "thưa các bác", "ấy thế mà", "chả là", "cơ mà", "rõ khổ", "gớm thật", "nhá", "đấy", "chứ lị", "bẩm cụ", "ối giời ơi".
   - TUYỆT ĐỐI KHÔNG dùng từ ngữ miền Nam/Trung ("hông", "nha", "dzậy", "mắc cười quá trời", "răng rứa").
   - BẮT BUỘC phân bổ đúng độ dài để khi đọc thành tiếng đạt khoảng **${clampedDuration} giây**:
     * Chia thành **${durationPlan.segRange}**.
     * Mỗi phân đoạn có **${durationPlan.linesPerSeg}**.
     * Tổng số từ toàn bộ lời đọc ("text") nằm trong khoảng **${durationPlan.minWords}–${durationPlan.maxWords} từ** (tốc độ kể chuyện tự nhiên ~2.6 từ/giây). Với truyện dài hoặc thời lượng >= 90 giây, KHÔNG tóm tắt quá cụt lủn mà phải khai thác đầy đủ diễn biến, lời đối đáp tung hứng giữa các nhân vật.
3. ĐỒNG NHẤT NHÂN VẬT, GIỚI TÍNH, TẦM VÓC & MỞ RỘNG KHO TÀI NGUYÊN:
   - Chọn hình thái nhân vật ("characterForm") ĐÚNG VỚI TRUYỆN:
     * "human": người dân gian bình thường — phân tách rõ giới tính & độ tuổi:
       - Nam ("gender": "male"): dùng trang phục nam (ao_dai_khan_dong, ao_nau_nong_dan, quan_ao_phu_ong, thay_boi_kinh_den, trang_nguyen_ao_mao, linh_le_trai).
       - Nữ ("gender": "female"): ưu tiên ao_tu_than_yem, co_tam_ao_yem, hoặc ao_dai_khan_dong để hệ thống vẽ tóc dài nữ, hàng mi cong, yếm đào/váy xòe phân biệt rõ.
       - Trẻ em ("ageGroup": "child", "heightScale": 0.68): BẮT BUỘC dùng cho nhân vật "cậu bé", "cô bé", "chú bé", "em bé" để tạo hình nhỏ nhắn hơn hẳn người lớn!
     * "ong_but": CHUYÊN DÙNG cho **Ông Bụt / Tiên ông** (cưỡi mây, hào quang, râu tóc bạc phơ, áo đạo bào, cầm phất trần).
     * "co_tien": CHUYÊN DÙNG cho **Cô Tiên / Bà Tiên / Tiên nữ** (bay trên mây lấp lánh, dải lụa đào, tóc cài trâm hoa, cầm cành sen phép).
     * "coconut_shell": nhân vật Sọ Dưa (quả dừa tròn biết lăn và nói chuyện)
     * "animal_cat": Con Mèo (ví dụ mèo trong truyện Trạng Quỳnh nuôi mèo)
     * "animal_dog": Con Chó vàng làng quê
     * "animal_frog": Cóc / Ếch dân gian (ví dụ Cóc kiện trời)
     * "custom_svg": CHỈ DÙNG khi truyện xuất hiện nhân vật đặc biệt CHƯA CÓ trong 7 mẫu trên (ví dụ: Con Cọp, Con Gấu, Con Quạ, Chú Cuội, Thần Gió, Chim Thần...). Khi dùng "custom_svg", bắt buộc điền rõ "customVisualDescription" để hệ thống tự động vẽ thêm nhân vật đó vào kho!${savedNamesList}
   - BỐI CẢNH AI ĐỒNG NHẤT & TÁI SỬ DỤNG THEO TỪNG PHÂN ĐOẠN:
     * Chọn "settingId" nền tảng gần nhất trong 12 nhóm: banyan_yard, country_road, thatched_house, village_market, mandarin_hall, garden_well, rice_paddy, river_dock, bamboo_forest, royal_palace, heaven_clouds, village_festival.
     * BẮT BUỘC điền cho MỖI phân đoạn:
       - "backgroundId": nếu KHO ẢNH BỐI CẢNH AI bên dưới đã có bối cảnh phù hợp với phân đoạn này thì điền đúng ID đó để tái sử dụng; nếu chưa có thì để chuỗi rỗng "".
       - "backgroundName": tên tiếng Việt ngắn gọn, rõ ràng của bối cảnh cảnh này (ví dụ: "Sân đình xem voi buổi sáng", "Đảo vàng giữa biển khơi", "Bờ giếng sau vườn nhà Tấm"). Nếu 2 cảnh cùng ở 1 địa điểm thì đặt CÙNG "backgroundName" để hệ thống dùng chung 1 ảnh!
       - "backgroundPrompt": mô tả chi tiết bằng tiếng Anh (1–2 câu) để AI vẽ nền 9:16 đúng hệt tình tiết cảnh quay (địa điểm, kiến trúc làng quê/cung đình/rừng núi/biển đảo, ánh sáng, thời tiết, vật cảnh nền — TUYỆT ĐỐI KHÔNG mô tả người hay nhân vật trong nền).${savedBgListPrompt}
   - ĐẠO CỤ SÂN KHẤU RÕ RÀNG & GẮN CHẶT CỐT TRUYỆN ("sceneProp"):
     * Luôn chọn đạo cụ nổi bật nhất của phân đoạn từ kho có sẵn: "none", "elephant", "pig", "rooster", "cat", "coconut_shell", "royal_feast", "bamboo_flute", "magic_carambola" (cây khế), "gold_bag" (túi ba gang vàng), "magic_axe" (rìu vàng rìu bạc), "bamboo_tree" (cây tre trăm đốt), "rice_mortar" (cối giã gạo/thúng thóc), "royal_shoe" (chiếc hài gấm), "fishing_basket" (giỏ bắt cua cá), "ox_cart", "painting_scroll", "wooden_sign", "tea_set", "gold_bowl", "stone_well", "well_goby_fish", hoặc "custom_svg" (khi truyện nhắc tới vật thể quan trọng chưa có trong kho — điền rõ "customPropName" tiếng Việt và "customPropDescription" chi tiết bằng tiếng Anh để AI vẽ cực kỳ sắc nét!).
     * LƯU Ý ĐẶC BIỆT: Cảnh Tấm nuôi/gọi cá bống bên giếng nước PHẢI dùng "well_goby_fish" kết hợp bối cảnh "garden_well"! Cảnh giếng nước không có cá dùng "stone_well".
   - HÀNH ĐỘNG NHÂN VẬT TƯƠNG TÁC ĐẠO CỤ ("action" trên từng câu thoại):
     * BẮT BUỘC chọn hành động khớp với đạo cụ nhân vật cầm ("prop") và diễn biến cảnh quay:
       - "reaching_prop": vươn tay sờ / chạm / cho ăn / nhặt đạo cụ sân khấu (vd: thầy bói sờ voi, Tấm thả cơm cho cá bống, anh em nhặt vàng/hài gấm).
       - "using_prop": tự động diễn hoạt đúng đạo cụ nhân vật đang cầm trên tay.
       - "fanning": phẩy quạt giấy khoan thai / vênh váo.
       - "swinging_cane": vung gậy trúc dò đường / chỉ trỏ / phang nhau hỗn chiến.
       - "reading_scroll": giơ 2 tay mở chiếu chỉ / cuộn sách đọc oang oang.
       - "smoking_pipe": rít điếu cày phả khói trắng.
       - "counting_coins": tung hứng / đếm túi tiền vàng lấp lánh.
       - "carrying_load": gánh đòn gánh quang gánh đi trên đường.
       - "painting": múa bút lông viết chữ / vẽ tranh.
       - "cheering": giơ 2 tay reo hò mừng rỡ.
       - "kneeling": quỳ lạy / bẩm báo kính cẩn trước vua, quan, Ông Bụt.
       - "running": chạy hớt hải / bỏ chạy.
       - Và các hành động cơ bản: "talking", "pointing", "walking", "laughing", "thinking", "bowing".
   - Đếm ĐÚNG SỐ LƯỢNG NHÂN VẬT của truyện (tối đa 6 nhân vật chính):
     * Nếu tên hoặc nội dung truyện có nhóm nhân vật cụ thể (ví dụ "Thầy bói xem voi" có 5 ông thầy bói; "Tấm Cám" có Tấm, Cám, Dì Ghẻ, Ông Bụt, Hoàng Tử...), BẮT BUỘC tạo đủ số lượng nhân vật đó trong "characters", KHÔNG được gộp bớt hay bỏ sót!
   - PHÂN TÍCH SỐ LƯỢNG NHÂN VẬT TRÊN MỖI BỐI CẢNH / KHUNG HÌNH ("characterIdsOnScreen", hỗ trợ 1–5 nhân vật):
     * Cảnh tụ họp mở màn hoặc cảnh cao trào hội tụ: đưa ĐỦ nhóm nhân vật liên quan (tối đa 5 nhân vật trên cùng khung hình).
     * Cảnh đối đáp tay đôi, độc thoại hoặc hành động cận cảnh: chỉ đưa 1–2 nhân vật đang trực tiếp tương tác lên khung hình cho bố cục thoáng, rõ đạo cụ.
4. PHỤ ĐỀ & LỜI THOẠI:
   - Mỗi phân đoạn (segment) gồm ${durationPlan.linesPerSeg} (lines).
   - "text": lời đọc tự nhiên cho AI lồng tiếng (có thể thêm "<laugh>" ở câu cười nếu hợp lý).
   - TUYỆT ĐỐI KHÔNG viết các từ/cụm như "Người kể chuyện:", "Người kể truyện:", "Người dẫn chuyện:", "Dẫn chuyện:", "Alex:", "Sam:" hay tên nhân vật kèm dấu hai chấm vào trong nội dung "text" và "subtitleText". Lời dẫn phải kể thẳng vào câu chuyện ngay lập tức.
   - "subtitleText": văn bản phụ đề sạch (KHÔNG chứa thẻ <laugh> hay <breath>, KHÔNG chứa nhãn vai), ngắt vừa đẹp để hiển thị rõ trên màn hình dọc YouTube Shorts.
   - "speakerId": dùng "narrator" cho lời dẫn truyện, hoặc id nhân vật (như "char_1", "char_2") khi nhân vật nói trực tiếp.`;

      const storyConfig = {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
            type: Type.OBJECT,
            properties: {
              storyTitle: { type: Type.STRING, description: 'Tên truyện chuẩn tiếng Việt, ngắn gọn hấp dẫn.' },
              hookBanner: { type: Type.STRING, description: 'Tiêu đề Hook 4-7 chữ hiện ở phần đầu video Shorts (ví dụ: THẦY BÓI XEM VOI!).' },
              visualThemeName: { type: Type.STRING, description: 'Phong cách mỹ thuật (ví dụ: Hoạt hình Dân Gian Đông Hồ).' },
              narratorStyle: { type: Type.STRING, description: 'Mô tả sắc thái giọng kể chuyện miền Bắc cho truyện này.' },
              primarySettingId: {
                type: Type.STRING,
                description: 'Một trong: banyan_yard, country_road, thatched_house, village_market, mandarin_hall, garden_well, rice_paddy, river_dock, bamboo_forest, royal_palace, heaven_clouds, village_festival',
              },
              characters: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING, description: 'ID duy nhất như char_1, char_2' },
                    name: { type: Type.STRING, description: 'Tên nhân vật (ví dụ: Sọ Dưa, Mèo Trạng Quỳnh, Thầy Bói Cả...)' },
                    role: { type: Type.STRING, description: 'Vai trò ngắn gọn' },
                    characterForm: {
                      type: Type.STRING,
                      description: 'Một trong: human, ong_but, co_tien, coconut_shell, animal_cat, animal_dog, animal_frog, custom_svg',
                    },
                    customVisualDescription: {
                      type: Type.STRING,
                      description: 'Mô tả ngoại hình chi tiết bằng tiếng Anh nếu characterForm là custom_svg',
                    },
                    gender: { type: Type.STRING, description: 'male hoặc female' },
                    ageGroup: { type: Type.STRING, description: 'child (nếu là cậu bé/cô bé/trẻ em), young, adult, hoặc elder' },
                    skinTone: { type: Type.STRING, description: 'Mã màu da hex ấm tự nhiên như #F2C6A0 hoặc #E4B287' },
                    outfitStyle: {
                      type: Type.STRING,
                      description: 'Một trong: ao_dai_khan_dong, ao_nau_nong_dan, ao_tu_than_yem, quan_ao_phu_ong, thay_boi_kinh_den, trang_nguyen_ao_mao, co_tam_ao_yem, linh_le_trai',
                    },
                    outfitColor: { type: Type.STRING, description: 'Mã màu hex trang phục hoặc màu lông chính' },
                    accentColor: { type: Type.STRING, description: 'Mã màu hex khăn/thắt lưng/vòng cổ tạo điểm nhấn' },
                    hatStyle: {
                      type: Type.STRING,
                      description: 'Một trong: khan_xep, non_la, mu_canh_chuon, khan_mo_qua, none',
                    },
                    beardStyle: {
                      type: Type.STRING,
                      description: 'Một trong: none, goatee, long_elder, mustache',
                    },
                    hasDarkGlasses: { type: Type.BOOLEAN },
                    prop: {
                      type: Type.STRING,
                      description: 'Một trong: none, bamboo_cane, paper_fan, scroll, water_pipe, coin_pouch, paint_brush, carrying_pole',
                    },
                    heightScale: { type: Type.NUMBER, description: 'Từ 0.65–0.72 cho trẻ em (cậu bé/cô bé), 0.90–1.08 cho người lớn' },
                    personality: { type: Type.STRING, description: 'Tính cách tóm tắt bằng tiếng Việt' },
                    northernTrait: { type: Type.STRING, description: 'Câu cửa miệng / nét nói giọng Bắc đặc trưng' },
                    voiceName: {
                      type: Type.STRING,
                      description: 'Một trong: Puck, Charon, Kore, Fenrir, Zephyr (nữ dùng Kore/Zephyr, nam dùng Puck/Charon/Fenrir)',
                    },
                    voiceStylePrompt: {
                      type: Type.STRING,
                      description: 'Chỉ dẫn giọng đọc tiếng Anh ngắn gọn cho TTS',
                    },
                  },
                  required: [
                    'id', 'name', 'role', 'characterForm', 'gender', 'ageGroup', 'skinTone',
                    'outfitStyle', 'outfitColor', 'accentColor', 'hatStyle',
                    'beardStyle', 'hasDarkGlasses', 'prop', 'heightScale',
                    'personality', 'northernTrait', 'voiceName', 'voiceStylePrompt',
                  ],
                },
              },
              segments: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    index: { type: Type.INTEGER },
                    beatLabel: { type: Type.STRING, description: 'Nhịp truyện (Mở màn, Gặp gỡ, Cao trào, Chốt hạ...)' },
                    settingId: {
                      type: Type.STRING,
                      description: 'Thay đổi phù hợp hoàn cảnh từng phân đoạn: banyan_yard, country_road, thatched_house, village_market, mandarin_hall, garden_well, rice_paddy, river_dock, bamboo_forest, royal_palace, heaven_clouds, village_festival',
                    },
                    backgroundId: {
                      type: Type.STRING,
                      description: 'ID bối cảnh từ kho đã lưu nếu khớp để tái sử dụng, hoặc "" nếu cần vẽ bối cảnh mới',
                    },
                    backgroundName: {
                      type: Type.STRING,
                      description: 'Tên tiếng Việt ngắn gọn mô tả bối cảnh cụ thể của cảnh này (dùng để lưu thư viện tái sử dụng)',
                    },
                    backgroundPrompt: {
                      type: Type.STRING,
                      description: 'Mô tả chi tiết bằng tiếng Anh cho ảnh bối cảnh 9:16 khớp đúng tình tiết cảnh (KHÔNG có người/nhân vật)',
                    },
                    timeOfDay: { type: Type.STRING, description: 'Một trong: morning, noon, sunset, evening' },
                    sceneProp: {
                      type: Type.STRING,
                      description: 'Một trong: none, elephant, pig, rooster, cat, coconut_shell, royal_feast, bamboo_flute, magic_carambola, gold_bag, magic_axe, bamboo_tree, rice_mortar, royal_shoe, fishing_basket, ox_cart, painting_scroll, wooden_sign, tea_set, gold_bowl, stone_well, well_goby_fish, custom_svg',
                    },
                    customPropName: { type: Type.STRING, description: 'Tên đạo cụ tiếng Việt nếu sceneProp là custom_svg' },
                    customPropDescription: { type: Type.STRING, description: 'Mô tả đạo cụ chi tiết bằng tiếng Anh nếu sceneProp là custom_svg' },
                    cameraMotion: {
                      type: Type.STRING,
                      description: 'Một trong: zoom-in, pan-left, pan-right, static-shake',
                    },
                    lines: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          id: { type: Type.STRING },
                          speakerId: { type: Type.STRING, description: 'narrator hoặc id của nhân vật trong characters' },
                          speakerName: { type: Type.STRING },
                          text: { type: Type.STRING, description: 'Lời đọc giọng miền Bắc tự nhiên' },
                          subtitleText: { type: Type.STRING, description: 'Phụ đề sạch hiển thị trên màn hình (không có thẻ <laugh>)' },
                          emotion: { type: Type.STRING, description: 'Một trong: funny, proud, shocked, angry, whisper, laugh' },
                          action: {
                            type: Type.STRING,
                            description:
                              'Một trong: talking, pointing, walking, running, laughing, thinking, bowing, kneeling, cheering, using_prop, reaching_prop, fanning, swinging_cane, reading_scroll, smoking_pipe, counting_coins, carrying_load, painting',
                          },
                          characterIdsOnScreen: {
                            type: Type.ARRAY,
                            items: { type: Type.STRING },
                            description: '1-5 ID nhân vật xuất hiện phù hợp bối cảnh (cảnh tụ họp/hỗn chiến đưa đủ nhóm nhân vật, cảnh đối đáp riêng đưa 1-2 nhân vật)',
                          },
                        },
                        required: [
                          'id', 'speakerId', 'speakerName', 'text',
                          'subtitleText', 'emotion', 'action', 'characterIdsOnScreen',
                        ],
                      },
                    },
                  },
                  required: ['id', 'index', 'beatLabel', 'settingId', 'backgroundName', 'backgroundPrompt', 'timeOfDay', 'sceneProp', 'cameraMotion', 'lines'],
                },
              },
              youtubeMeta: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING, description: 'Tiêu đề YouTube Shorts thu hút (< 70 ký tự)' },
                  description: { type: Type.STRING, description: 'Mô tả ngắn kèm lời kêu gọi tương tác' },
                  hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
                  pinnedComment: { type: Type.STRING, description: 'Câu hỏi bình luận ghim tăng tương tác' },
                },
                required: ['title', 'description', 'hashtags', 'pinnedComment'],
              },
            },
              required: [
                'storyTitle', 'hookBanner', 'visualThemeName', 'narratorStyle',
                'primarySettingId', 'characters', 'segments', 'youtubeMeta',
              ],
            },
      };

      const storyPrompt = `Hãy xây dựng trọn bộ hồ sơ nhân vật, bối cảnh đồng nhất, kịch bản phân đoạn (${durationPlan.segRange}, mục tiêu thời lượng đọc ~${clampedDuration} giây với ${durationPlan.minWords}–${durationPlan.maxWords} từ), lời lồng tiếng giọng miền Bắc và metadata YouTube Shorts cho câu chuyện sau:\n\n${titleOrText.trim()}`;

      const { primaryModel, fallbackModel } = resolveModelConfig();
      const runStoryCall = async (modelName: string) => {
        const useThinking = shouldUseThinkingConfig(modelName);
        try {
          return await geminiKeyPool.executeWithRotation(
            modelName,
            ({ apiKey }) =>
              generateTextSingleCall({
                apiKey,
                baseUrl: loadGeminiBaseUrl(),
                model: modelName,
                systemInstruction,
                prompt: storyPrompt,
                geminiConfig: storyConfig,
                expectJson: true,
                jsonSchemaForPrompt: storyConfig.responseSchema,
                useThinking,
                timeoutMs: 120_000,
              }),
            { maxTransientRetriesPerKey: 2 }
          );
        } catch (err) {
          if (!isUnsupportedSchemaOrThinkingError(err)) {
            throw err;
          }
          const plainJsonPrompt = `${storyPrompt}\n\nCHỈ TRẢ VỀ DUY NHẤT 1 JSON OBJECT HỢP LỆ (không thêm markdown \`\`\` hay lời giải thích), tuân thủ cấu trúc schema sau:\n${JSON.stringify(storyConfig.responseSchema)}`;
          return await geminiKeyPool.executeWithRotation(
            modelName,
            ({ apiKey }) =>
              generateTextSingleCall({
                apiKey,
                baseUrl: loadGeminiBaseUrl(),
                model: modelName,
                systemInstruction,
                prompt: plainJsonPrompt,
                geminiConfig: { systemInstruction },
                expectJson: false,
                useThinking: false,
                timeoutMs: 120_000,
              }),
            { maxTransientRetriesPerKey: 2 }
          );
        }
      };

      let response;
      if (geminiKeyPool.hasReadyKey(primaryModel) || !fallbackModel) {
        try {
          response = await runStoryCall(primaryModel);
        } catch (primaryErr) {
          if (fallbackModel && fallbackModel !== primaryModel && shouldFallbackModel(primaryErr)) {
            console.log(`Primary story model (${primaryModel}) unavailable, falling back to ${fallbackModel}`);
            response = await runStoryCall(fallbackModel);
          } else {
            throw primaryErr;
          }
        }
      } else {
        response = await runStoryCall(fallbackModel);
      }

      const rawText = (response.text ?? '{}').trim();
      const parsed = parseModelJson(rawText);

      // Sanitize enum values safely
      const validSettings = new Set([
        'banyan_yard', 'country_road', 'thatched_house', 'village_market', 'mandarin_hall',
        'garden_well', 'rice_paddy', 'river_dock', 'bamboo_forest', 'royal_palace',
        'heaven_clouds', 'village_festival',
      ]);
      const validForms = new Set([
        'human', 'ong_but', 'co_tien', 'coconut_shell',
        'animal_cat', 'animal_dog', 'animal_frog', 'custom_svg',
      ]);
      const validOutfits = new Set([
        'ao_dai_khan_dong', 'ao_nau_nong_dan', 'ao_tu_than_yem', 'quan_ao_phu_ong',
        'thay_boi_kinh_den', 'trang_nguyen_ao_mao', 'co_tam_ao_yem', 'linh_le_trai',
      ]);
      const validHats = new Set(['khan_xep', 'non_la', 'mu_canh_chuon', 'khan_mo_qua', 'none']);
      const validBeards = new Set(['none', 'goatee', 'long_elder', 'mustache']);
      const validProps = new Set(['none', 'bamboo_cane', 'paper_fan', 'scroll', 'water_pipe', 'coin_pouch', 'paint_brush', 'carrying_pole']);
      const validSceneProps = new Set([
        'none', 'elephant', 'pig', 'rooster', 'cat', 'coconut_shell', 'royal_feast',
        'bamboo_flute', 'magic_carambola', 'gold_bag', 'magic_axe', 'bamboo_tree',
        'rice_mortar', 'royal_shoe', 'fishing_basket', 'ox_cart', 'painting_scroll',
        'wooden_sign', 'tea_set', 'gold_bowl', 'stone_well', 'well_goby_fish', 'custom_svg',
      ]);
      const validVoices = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
      const validCameras = new Set(['zoom-in', 'pan-left', 'pan-right', 'static-shake']);
      const validEmotions = new Set(['funny', 'proud', 'shocked', 'angry', 'whisper', 'laugh']);
      const validActions = new Set([
        'talking', 'pointing', 'walking', 'running', 'laughing', 'thinking', 'bowing',
        'kneeling', 'cheering', 'using_prop', 'reaching_prop', 'fanning', 'swinging_cane',
        'reading_scroll', 'smoking_pipe', 'counting_coins', 'carrying_load', 'painting',
      ]);
      const validTimes = new Set(['morning', 'noon', 'sunset', 'evening']);

      const primarySettingId = validSettings.has(parsed.primarySettingId) ? parsed.primarySettingId : 'banyan_yard';
      const savedAssetMap = new Map<string, any>();
      if (Array.isArray(savedAssets)) {
        for (const a of savedAssets) {
          if (a?.name && a?.svgMarkup) {
            savedAssetMap.set(`${a.kind}:${String(a.name).toLowerCase().trim()}`, a.svgMarkup);
          }
        }
      }

      const characters = await Promise.all(
        (parsed.characters ?? [])
          .filter((c: any) => String(c.id || '').toLowerCase() !== 'narrator')
          .map(async (c: any, idx: number) => {
          const nameAndRole = `${c.name || ''} ${c.role || ''}`.toLowerCase();
          let form = validForms.has(c.characterForm) ? c.characterForm : 'human';
          if (/\b(ông bụt|bụt|tiên ông)\b/.test(nameAndRole)) {
            form = 'ong_but';
          } else if (/\b(cô tiên|bà tiên|tiên nữ|nàng tiên)\b/.test(nameAndRole)) {
            form = 'co_tien';
          }

          const isChildName = /(\bcậu bé\b|\bcô bé\b|\bchú bé\b|\bthằng bé\b|\bcon bé\b|\bem bé\b|\bnhóc\b)/.test(nameAndRole);
          const ageGroup = isChildName
            ? 'child'
            : ['child', 'young', 'adult', 'elder'].includes(c.ageGroup)
            ? c.ageGroup
            : 'adult';

          const isFemaleHint =
            form === 'co_tien' ||
            c.gender === 'female' ||
            c.outfitStyle === 'ao_tu_than_yem' ||
            c.outfitStyle === 'co_tam_ao_yem' ||
            /(\bcô bé\b|\bcô gái\b|\bcô út\b|\bcon bé\b|\bthiếu nữ\b|\bbà \b|\bmẹ \b|\bnàng \b|\bcông chúa\b|\bchị \b|\bcô tấm\b)/.test(nameAndRole);
          const gender: 'male' | 'female' = form === 'ong_but' ? 'male' : isFemaleHint ? 'female' : 'male';

          let rawHeight = typeof c.heightScale === 'number' ? c.heightScale : ageGroup === 'child' ? 0.68 : 1.0;
          if (ageGroup === 'child') {
            rawHeight = Math.max(0.62, Math.min(0.72, rawHeight > 0.78 ? 0.68 : rawHeight));
          } else {
            rawHeight = Math.max(0.86, Math.min(1.1, rawHeight));
          }

          let customSvgMarkup: string | undefined;
          let isAutoCreated = false;

          if (form === 'custom_svg') {
            const existingSvg = savedAssetMap.get(`character:${String(c.name || '').toLowerCase().trim()}`);
            if (existingSvg) {
              customSvgMarkup = existingSvg;
            } else {
              customSvgMarkup = await generateFolkSvgMarkup(
                c.name || `Nhân vật ${idx + 1}`,
                c.customVisualDescription || c.role || c.personality || c.name,
                'character',
                true
              );
              isAutoCreated = true;
            }
          }

          const charName = c.name || `Nhân vật ${idx + 1}`;
          const matchedSavedSprite = findMatchingSavedCharacter({ name: charName });

          return {
            id: c.id || `char_${idx + 1}`,
            name: charName,
            role: c.role || 'Nhân vật dân gian',
            characterForm: form,
            customSvgMarkup,
            customSpriteId: matchedSavedSprite?.id,
            customSpriteUrl: matchedSavedSprite?.imageUrl,
            spriteStatus: matchedSavedSprite ? 'ready' : 'idle',
            isAutoCreated,
            gender,
            ageGroup,
            skinTone: typeof c.skinTone === 'string' && c.skinTone.startsWith('#') ? c.skinTone : '#F0C29C',
            outfitStyle: validOutfits.has(c.outfitStyle)
              ? c.outfitStyle
              : gender === 'female'
              ? 'ao_tu_than_yem'
              : 'ao_nau_nong_dan',
            outfitColor: typeof c.outfitColor === 'string' && c.outfitColor.startsWith('#') ? c.outfitColor : '#6B4226',
            accentColor: typeof c.accentColor === 'string' && c.accentColor.startsWith('#') ? c.accentColor : '#C81E1E',
            hatStyle: validHats.has(c.hatStyle) ? c.hatStyle : 'none',
            beardStyle: gender === 'female' || ageGroup === 'child' ? 'none' : validBeards.has(c.beardStyle) ? c.beardStyle : 'none',
            hasDarkGlasses: Boolean(c.hasDarkGlasses),
            prop: validProps.has(c.prop) ? c.prop : 'none',
            heightScale: rawHeight,
            personality: c.personality || 'Hài hước, chân chất',
            northernTrait: c.northernTrait || 'Ấy thế mà...',
            voiceName: validVoices.has(c.voiceName) ? c.voiceName : gender === 'female' ? 'Kore' : 'Puck',
            voiceStylePrompt: c.voiceStylePrompt || 'Expressive Northern Vietnamese folk character voice, comedic timing',
          };
        })
      );

      const charIds = characters.map((c: any) => c.id);
      const customPropPromiseCache = new Map<string, Promise<string>>();

      const segments = await Promise.all(
        (parsed.segments ?? []).map(async (s: any, idx: number) => {
          const propId = validSceneProps.has(s.sceneProp) ? s.sceneProp : 'none';
          let customPropSvg: string | undefined;
          const customPropName = s.customPropName || undefined;
          const customPropDescription = s.customPropDescription || undefined;

          if (propId === 'custom_svg') {
            const propKey = String(customPropName || customPropDescription || 'custom_prop').toLowerCase().trim();
            const fromSaved = savedAssetMap.get(`prop:${propKey}`);
            if (fromSaved) {
              customPropSvg = fromSaved;
            } else {
              let pending = customPropPromiseCache.get(propKey);
              if (!pending) {
                pending = generateFolkSvgMarkup(
                  customPropName || 'Đạo cụ dân gian',
                  customPropDescription || customPropName || 'Traditional Vietnamese folk prop',
                  'prop',
                  true
                );
                customPropPromiseCache.set(propKey, pending);
              }
              customPropSvg = await pending;
            }
          }

          const segTextAll = `${s.beatLabel || ''} ${(s.lines ?? []).map((l: any) => l.text || '').join(' ')}`.toLowerCase();
          const finalPropId =
            (propId === 'stone_well' || propId === 'none' || propId === 'custom_svg') &&
            /\bcá bống\b/.test(segTextAll) &&
            /\bgiếng\b/.test(segTextAll)
              ? 'well_goby_fish'
              : propId;

          const resolvedSetting = validSettings.has(s.settingId)
            ? s.settingId
            : finalPropId === 'well_goby_fish'
            ? 'garden_well'
            : primarySettingId;

          const requestedBgName =
            typeof s.backgroundName === 'string' && s.backgroundName.trim()
              ? s.backgroundName.trim()
              : s.beatLabel || `Bối cảnh cảnh ${idx + 1}`;
          const matchedSavedBg = findMatchingSavedBackground({
            id: typeof s.backgroundId === 'string' && s.backgroundId.trim() ? s.backgroundId.trim() : undefined,
            name: requestedBgName,
          });

          return {
            id: s.id || `seg_${idx + 1}`,
            index: idx + 1,
            beatLabel: s.beatLabel || `Phân đoạn ${idx + 1}`,
            settingId: resolvedSetting,
            customBackgroundId: matchedSavedBg?.id,
            customBackgroundUrl: matchedSavedBg?.imageUrl,
            customBackgroundName: matchedSavedBg?.name || requestedBgName,
            backgroundPrompt:
              typeof s.backgroundPrompt === 'string' && s.backgroundPrompt.trim()
                ? s.backgroundPrompt.trim()
                : `${requestedBgName}, traditional Northern Vietnamese folk village scenery`,
            bgStatus: matchedSavedBg ? 'ready' : 'idle',
            timeOfDay: validTimes.has(s.timeOfDay) ? s.timeOfDay : 'morning',
            sceneProp: finalPropId,
            customPropName: finalPropId === 'custom_svg' ? customPropName : undefined,
            customPropDescription: finalPropId === 'custom_svg' ? customPropDescription : undefined,
            customPropSvg: finalPropId === 'custom_svg' ? customPropSvg : undefined,
            cameraMotion: validCameras.has(s.cameraMotion) ? s.cameraMotion : 'zoom-in',
            ttsStatus: 'idle',
            lines: (s.lines ?? []).map((l: any, lIdx: number) => {
              const sid = l.speakerId || 'narrator';
              const resolvedSpeakerName = sid === 'narrator' ? 'Dẫn truyện' : l.speakerName || 'Nhân vật';
              const cleanedText = cleanSpokenLineText(l.text || '', resolvedSpeakerName);
              const cleanedSub = cleanSpokenLineText(
                (l.subtitleText || cleanedText).replace(/<[^>]+>/g, ''),
                resolvedSpeakerName
              );
              return {
                id: l.id || `line_${idx + 1}_${lIdx + 1}`,
                speakerId: sid,
                speakerName: resolvedSpeakerName,
                text: cleanedText,
                subtitleText: cleanedSub,
                emotion: validEmotions.has(l.emotion) ? l.emotion : 'funny',
                action: validActions.has(l.action) ? l.action : 'talking',
                characterIdsOnScreen:
                  Array.isArray(l.characterIdsOnScreen) && l.characterIdsOnScreen.length > 0
                    ? l.characterIdsOnScreen.filter((cid: string) => charIds.includes(cid))
                    : charIds.slice(0, 5),
              };
            }),
          };
        })
      );

      const project = {
        id: crypto.randomUUID(),
        sourceTitle: titleOrText.trim().slice(0, 80),
        sourceInput: titleOrText.trim(),
        storyTitle: parsed.storyTitle || titleOrText.trim(),
        hookBanner: parsed.hookBanner || parsed.storyTitle || 'TRUYỆN DÂN GIAN',
        visualThemeName: parsed.visualThemeName || 'Hoạt Hình Dân Gian Bắc Bộ',
        narratorVoiceName: validVoices.has(narratorVoiceName) ? narratorVoiceName : 'Charon',
        narratorStyle: parsed.narratorStyle || 'Giọng kể chuyện miền Bắc ấm áp, dí dỏm, nhấn nhá duyên dáng',
        targetDurationSec: clampedDuration,
        includeFolkMusic: true,
        folkMusicVolume: 0.22,
        transitionStyle: 'page_flip',
        primarySettingId,
        characters,
        segments,
        youtubeMeta: parsed.youtubeMeta ?? {
          title: `${parsed.storyTitle || 'Truyện Dân Gian'} 😂 #Shorts`,
          description: 'Câu chuyện dân gian Việt Nam kinh điển với giọng kể miền Bắc.',
          hashtags: ['#TruyenDanGian', '#HoatHinhVietNam', '#Shorts', '#GiongMienBac'],
          pinnedComment: 'Bác thấy chi tiết nào thú vị nhất trong truyện này?',
        },
        createdAt: new Date().toISOString(),
      };

      try {
        saveProjectToLibrary(project);
      } catch (saveErr) {
        console.warn('Could not auto-save generated project:', saveErr);
      }

      res.json({ project });
    } catch (err) {
      console.error('Error generating story:', err);
      const { status, message } = extractGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Stage 2: Generate Northern Vietnamese Voiceover WAV per segment via gemini-3.8-flash-tts
  app.post('/api/tts/segment', async (req, res) => {
    try {
      const { lines, narratorVoiceName = 'Charon', narratorStyle = '', characters = [] } = req.body ?? {};
      if (!Array.isArray(lines) || lines.length === 0) {
        res.status(400).json({ error: 'Thiếu lời thoại để tạo lồng tiếng.' });
        return;
      }

      const charMap = new Map<string, any>();
      for (const c of characters) {
        charMap.set(c.id, c);
      }

      const validVoices = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'];
      const resolveVoice = (sid: string): string => {
        if (sid === 'narrator') {
          return validVoices.includes(narratorVoiceName) ? narratorVoiceName : 'Charon';
        }
        const ch = charMap.get(sid);
        if (ch && validVoices.includes(ch.voiceName)) return ch.voiceName;
        return 'Puck';
      };

      const resolveStyle = (sid: string, emotion?: string): string => {
        const emotionHint =
          emotion === 'laugh'
            ? 'laughing heartily with comedic delight'
            : emotion === 'shocked'
            ? 'surprised and dramatic'
            : emotion === 'angry'
            ? 'playfully grumpy and animated'
            : emotion === 'proud'
            ? 'boastful and proud'
            : emotion === 'whisper'
            ? 'conspiratorial whisper'
            : 'lively and humorous';

        if (sid === 'narrator') {
          return `Authentic Northern Vietnamese (Hanoi accent) folk storyteller, ${emotionHint}, crisp Northern Vietnamese pronunciation and tones, engaging YouTube Shorts pacing. ${narratorStyle}`;
        }
        const ch = charMap.get(sid);
        return `Authentic Northern Vietnamese (Hanoi accent) character voice for ${ch?.name || 'villager'}, ${emotionHint}, ${ch?.voiceStylePrompt || 'warm humorous folk tone'}.`;
      };

      const { primaryTtsModel, fallbackTtsModel } = resolveModelConfig();

      // Group consecutive lines by speaker so each turn is synthesized with pure single-speaker voiceConfig
      // (zero "Alex:" / "Sam:" speaker prefixes in text, preventing TTS from ever reading speaker labels aloud).
      interface SpeakerTurn {
        speakerId: string;
        voiceName: string;
        text: string;
        stylePrompt: string;
      }

      const turns: SpeakerTurn[] = [];
      let prevSpeakerId: string | null = null;
      let prevVoiceName: string | null = null;

      for (const line of lines) {
        const sid = line.speakerId || 'narrator';
        const ch = charMap.get(sid);
        const cleaned = cleanSpokenLineText(line.text, line.speakerName || ch?.name);
        if (!cleaned) continue;

        if (turns.length > 0 && turns[turns.length - 1].speakerId === sid) {
          turns[turns.length - 1].text = `${turns[turns.length - 1].text} ${cleaned}`;
          continue;
        }

        let voiceName = resolveVoice(sid);
        if (prevSpeakerId && prevSpeakerId !== sid && voiceName === prevVoiceName) {
          voiceName = prevVoiceName === 'Charon' ? 'Puck' : 'Charon';
        }

        turns.push({
          speakerId: sid,
          voiceName,
          text: cleaned,
          stylePrompt: resolveStyle(sid, line.emotion),
        });
        prevSpeakerId = sid;
        prevVoiceName = voiceName;
      }

      if (turns.length === 0) {
        res.status(400).json({ error: 'Lời thoại trống sau khi làm sạch văn bản.' });
        return;
      }

      const synthesizeSingleTurn = async (modelName: string, turn: SpeakerTurn) => {
        return geminiTtsKeyPool.executeWithRotation(
          modelName,
          ({ ttsAi }) =>
            ttsAi.models.generateContent({
              model: modelName,
              contents: [
                {
                  role: 'user',
                  parts: [
                    {
                      text: turn.text,
                      speechMetadata: {
                        style: turn.stylePrompt,
                      },
                    },
                  ],
                },
              ],
              config: {
                responseModalities: ['AUDIO'],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: turn.voiceName },
                  },
                },
              },
            }),
          { maxTransientRetriesPerKey: 2 }
        );
      };

      const resamplePcm16Mono = (pcm: Buffer, fromRate: number, toRate: number): Buffer => {
        if (fromRate === toRate || fromRate <= 0 || toRate <= 0) return pcm;
        const inSamples = Math.floor(pcm.length / 2);
        if (inSamples === 0) return pcm;
        const outSamples = Math.max(1, Math.round((inSamples * toRate) / fromRate));
        const out = Buffer.alloc(outSamples * 2);
        const ratio = fromRate / toRate;
        for (let i = 0; i < outSamples; i++) {
          const srcPos = i * ratio;
          const idx0 = Math.min(inSamples - 1, Math.floor(srcPos));
          const idx1 = Math.min(inSamples - 1, idx0 + 1);
          const frac = srcPos - idx0;
          const s0 = pcm.readInt16LE(idx0 * 2);
          const s1 = pcm.readInt16LE(idx1 * 2);
          const sample = Math.max(-32768, Math.min(32767, Math.round(s0 + (s1 - s0) * frac)));
          out.writeInt16LE(sample, i * 2);
        }
        return out;
      };

      let targetSampleRate = 24000;
      let targetChannels = 1;
      let targetBitsPerSample = 16;
      const stitchedPcmChunks: Buffer[] = [];

      for (let tIdx = 0; tIdx < turns.length; tIdx++) {
        const turn = turns[tIdx];
        let turnResponse;

        if (geminiTtsKeyPool.hasReadyKey(primaryTtsModel) || !fallbackTtsModel) {
          try {
            turnResponse = await synthesizeSingleTurn(primaryTtsModel, turn);
          } catch (primaryTtsErr) {
            if (
              fallbackTtsModel &&
              fallbackTtsModel !== primaryTtsModel &&
              shouldFallbackModel(primaryTtsErr) &&
              geminiTtsKeyPool.hasReadyKey(fallbackTtsModel)
            ) {
              console.log(`${primaryTtsModel} unavailable, falling back to ${fallbackTtsModel}`);
              turnResponse = await synthesizeSingleTurn(fallbackTtsModel, turn);
            } else {
              throw primaryTtsErr;
            }
          }
        } else {
          turnResponse = await synthesizeSingleTurn(fallbackTtsModel, turn);
        }

        const audioPart = turnResponse.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data);
        const base64Audio = audioPart?.inlineData?.data;
        if (!base64Audio) {
          res.status(502).json({ error: 'Không nhận được dữ liệu âm thanh từ mô hình TTS.' });
          return;
        }

        const wavBuf = Buffer.from(base64Audio, 'base64');
        const wavInfo = parseWavBuffer(wavBuf);

        if (tIdx === 0) {
          targetSampleRate = wavInfo.sampleRate;
          targetChannels = wavInfo.channels;
          targetBitsPerSample = wavInfo.bitsPerSample;
          stitchedPcmChunks.push(wavInfo.pcmData);
        } else {
          const pauseSamples = Math.floor(targetSampleRate * 0.15);
          const pauseBytes = pauseSamples * targetChannels * (targetBitsPerSample / 8);
          stitchedPcmChunks.push(Buffer.alloc(pauseBytes));

          const chunkPcm =
            wavInfo.sampleRate !== targetSampleRate && wavInfo.channels === 1 && wavInfo.bitsPerSample === 16
              ? resamplePcm16Mono(wavInfo.pcmData, wavInfo.sampleRate, targetSampleRate)
              : wavInfo.pcmData;
          stitchedPcmChunks.push(chunkPcm);
        }
      }

      const finalPcm = Buffer.concat(stitchedPcmChunks);
      const bytesPerSec = targetSampleRate * targetChannels * (targetBitsPerSample / 8);
      const totalDurationSec = bytesPerSec > 0 ? finalPcm.length / bytesPerSec : 2.5;

      // Re-wrap clean WAV so client playback & export concatenation are 100% consistent
      const cleanWav = buildWavFromPcm(finalPcm, targetSampleRate, targetChannels, targetBitsPerSample);
      res.json({
        audioBase64: cleanWav.toString('base64'),
        audioMimeType: 'audio/wav',
        durationSec: Number(totalDurationSec.toFixed(3)),
      });
    } catch (err) {
      console.error('Error generating TTS:', err);
      const hasCustomMainBase = Boolean(loadGeminiBaseUrl());
      const hasDedicatedTtsKey = loadTtsApiKeys().length > 0;
      if (hasCustomMainBase && !hasDedicatedTtsKey && isNotFoundError(err)) {
        res.status(404).json({
          error:
            'Proxy bên thứ 3 hiện tại không hỗ trợ giọng đọc Gemini TTS. Hãy mở "Cấu hình API Key" → "Cài đặt nâng cao" và dán thêm 1 Google AI Studio API Key miễn phí vào ô "TTS API Key riêng".',
        });
        return;
      }
      const { status, message } = extractGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Stage 3: MP4 Export Pipeline (Start -> Upload Frame Chunks -> FFmpeg H.264/AAC Finalize)
  const exportJobs = new Map<
    string,
    { dir: string; fps: number; totalFrames: number; mixedWavPath: string; fileName: string }
  >();

  app.post('/api/export/start', async (req, res) => {
    try {
      const {
        fps = 24,
        segments = [],
        includeFolkMusic = true,
        folkMusicVolume = 0.22,
        fileName = 'truyen_cuoi_shorts.mp4',
      } = req.body ?? {};

      const jobId = crypto.randomUUID();
      const jobDir = path.join(os.tmpdir(), `lang-cuoi-${jobId}`);
      fs.mkdirSync(jobDir, { recursive: true });

      const sampleRate = 24000;
      const pauseBytes = Math.floor(sampleRate * 0.22) * 2; // 0.22s pause between segments
      const silencePause = Buffer.alloc(pauseBytes);
      const pcmParts: Buffer[] = [];

      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        if (seg.audioBase64) {
          const buf = Buffer.from(seg.audioBase64, 'base64');
          const info = parseWavBuffer(buf);
          pcmParts.push(info.pcmData);
        } else {
          const fallbackSec = Math.max(2.5, Number(seg.fallbackDurationSec || 3.5));
          pcmParts.push(Buffer.alloc(Math.floor(fallbackSec * sampleRate) * 2));
        }
        if (i < segments.length - 1) {
          pcmParts.push(silencePause);
        }
      }

      const fullVoicePcm = Buffer.concat(pcmParts);
      const totalDurationSec = fullVoicePcm.length / (sampleRate * 2);

      let finalPcm: Buffer = fullVoicePcm;
      if (includeFolkMusic) {
        const musicPcm = synthesizeVietnamesePentatonicPcm(totalDurationSec, sampleRate);
        finalPcm = mixVoiceAndMusicPcm(fullVoicePcm, musicPcm, folkMusicVolume);
      }

      const mixedWavPath = path.join(jobDir, 'mixed_audio.wav');
      fs.writeFileSync(mixedWavPath, buildWavFromPcm(finalPcm, sampleRate, 1, 16));

      const totalFrames = Math.max(1, Math.ceil(totalDurationSec * fps));
      exportJobs.set(jobId, {
        dir: jobDir,
        fps,
        totalFrames,
        mixedWavPath,
        fileName: fileName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'truyen_cuoi_shorts.mp4',
      });

      res.json({ jobId, totalFrames, totalDurationSec });
    } catch (err) {
      console.error('Export start error:', err);
      res.status(500).json({ error: 'Không thể khởi tạo tiến trình xuất video.' });
    }
  });

  app.post('/api/export/chunk', async (req, res) => {
    try {
      const { jobId, startIndex = 0, frames = [] } = req.body ?? {};
      const job = exportJobs.get(jobId);
      if (!job) {
        res.status(404).json({ error: 'Không tìm thấy phiên xuất video.' });
        return;
      }

      for (let i = 0; i < frames.length; i++) {
        const raw = frames[i];
        const base64Data = raw.includes(',') ? raw.split(',')[1] : raw;
        const frameNum = String(startIndex + i).padStart(5, '0');
        const framePath = path.join(job.dir, `frame_${frameNum}.jpg`);
        fs.writeFileSync(framePath, Buffer.from(base64Data, 'base64'));
      }

      res.json({ ok: true, written: frames.length });
    } catch (err) {
      console.error('Export chunk error:', err);
      res.status(500).json({ error: 'Lỗi ghi khung hình lên máy chủ.' });
    }
  });

  app.post('/api/export/finalize', async (req, res) => {
    const { jobId } = req.body ?? {};
    const job = exportJobs.get(jobId);
    if (!job) {
      res.status(404).json({ error: 'Không tìm thấy phiên xuất video.' });
      return;
    }

    const appRoot = process.env.APP_ROOT ? path.resolve(process.env.APP_ROOT) : __dirname;
    const resolveFfmpegBin = (): string => {
      const envPath = process.env.FFMPEG_PATH?.trim();
      if (envPath && fs.existsSync(envPath)) return envPath;
      const winLocal = path.join(appRoot, 'bin', 'ffmpeg.exe');
      if (fs.existsSync(winLocal)) return winLocal;
      const unixLocal = path.join(appRoot, 'bin', 'ffmpeg');
      if (fs.existsSync(unixLocal)) return unixLocal;
      return 'ffmpeg';
    };

    const outputPath = path.join(job.dir, 'output.mp4');
    try {
      await execFileAsync(resolveFfmpegBin(), [
        '-y',
        '-framerate',
        String(job.fps),
        '-i',
        path.join(job.dir, 'frame_%05d.jpg'),
        '-i',
        job.mixedWavPath,
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '20',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-ar',
        '48000',
        '-shortest',
        '-movflags',
        '+faststart',
        outputPath,
      ]);

      let exportId = '';
      try {
        const saved = saveExportedMp4Copy(outputPath, job.fileName);
        exportId = saved.exportId;
      } catch (copyErr) {
        console.warn('Could not cache exported MP4 copy for YouTube upload:', copyErr);
      }

      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Disposition', `attachment; filename="${job.fileName}"`);
      if (exportId) {
        res.setHeader('X-Export-Id', exportId);
        res.setHeader('Access-Control-Expose-Headers', 'X-Export-Id');
      }
      const stream = fs.createReadStream(outputPath);
      stream.pipe(res);
      stream.on('close', () => {
        exportJobs.delete(jobId);
        fs.rmSync(job.dir, { recursive: true, force: true });
      });
    } catch (err) {
      console.error('FFmpeg finalize error:', err);
      exportJobs.delete(jobId);
      fs.rmSync(job.dir, { recursive: true, force: true });
      res.status(500).json({ error: 'Lỗi nén video MP4 bằng FFmpeg.' });
    }
  });

  // Ensure /api/* routes never fall through to Vite HTML fallback or Express HTML errors
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Không tìm thấy API endpoint.' });
  });

  app.use('/api', (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('API middleware error:', err);
    const status = err?.status || err?.statusCode || 500;
    res.status(status).json({ error: err?.message || 'Lỗi xử lý yêu cầu API.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const appRoot = process.env.APP_ROOT ? path.resolve(process.env.APP_ROOT) : __dirname;
    const distDir = path.resolve(appRoot, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const openBrowserUrl = (url: string) => {
    try {
      if (process.platform === 'win32') {
        spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
      } else if (process.platform === 'darwin') {
        spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
      } else {
        spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
      }
    } catch {
      // Ignore browser launch errors
    }
  };

  const basePort = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '0.0.0.0';

  const listenWithRetry = (port: number, retriesLeft: number) => {
    const server = app.listen(port, host, () => {
      const localUrl = `http://localhost:${port}`;
      console.log(`Server listening on http://${host}:${port}`);
      console.log(`Mo trinh duyet tai: ${localUrl}`);
      if (process.env.OPEN_BROWSER === 'true') {
        openBrowserUrl(localUrl);
      }
    });
    server.on('error', (err: any) => {
      if (err?.code === 'EADDRINUSE' && retriesLeft > 0) {
        console.log(`Port ${port} is busy, trying port ${port + 1}...`);
        listenWithRetry(port + 1, retriesLeft - 1);
      } else {
        throw err;
      }
    });
  };

  listenWithRetry(basePort, 20);
}

startServer();
