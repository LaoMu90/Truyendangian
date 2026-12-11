import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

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

function isTransientError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand') ||
    raw.includes('500') ||
    raw.includes('INTERNAL') ||
    raw.includes('ECONNRESET') ||
    raw.includes('ETIMEDOUT') ||
    raw.includes('429') ||
    raw.includes('RESOURCE_EXHAUSTED')
  );
}

async function callWithRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  const delays = [1200, 2600, 4500];
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isTransientError(err) || attempt === maxAttempts - 1) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 400);
      await new Promise((r) => setTimeout(r, (delays[attempt] ?? 3000) + jitter));
    }
  }
  throw lastErr;
}

function extractGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('PERMISSION_DENIED') || raw.includes('403') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'API Key chưa hợp lệ hoặc chưa được cấp quyền. Vui lòng kiểm tra GEMINI_API_KEY trong Settings > Secrets.',
    };
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    return {
      status: 503,
      message: 'Máy chủ AI hiện đang có lưu lượng truy cập cao tạm thời (503). Hệ thống đã thử lại tự động nhưng chưa thành công — vui lòng đợi vài giây rồi nhấn lại.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Đã chạm giới hạn lượt gọi API miễn phí (429). Vui lòng đợi vài giây rồi thử lại.',
    };
  }
  return {
    status: 500,
    message: `Lỗi xử lý AI: ${raw}`,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '50mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Stage 1: Generate Character Bible, Consistent Setting & Shorts Storyboard via gemini-4-hydrogen
  app.post('/api/story/generate', async (req, res) => {
    try {
      const { titleOrText, narratorVoiceName = 'Charon', pacingMode = 'fast_shorts' } = req.body ?? {};
      if (!titleOrText || typeof titleOrText !== 'string' || !titleOrText.trim()) {
        res.status(400).json({ error: 'Vui lòng nhập tên truyện hoặc nội dung truyện cười dân gian.' });
        return;
      }

      const systemInstruction = `Bạn là Đạo diễn & Biên kịch chuyên sản xuất video hoạt hình YouTube Shorts (dọc 9:16, thời lượng ~35-55 giây) chuyển thể từ TRUYỆN CƯỜI DÂN GIAN VIỆT NAM.

NHIỆM VỤ BẮT BUỘC:
1. Nếu người dùng chỉ nhập TÊN TRUYỆN (ví dụ: "Thầy bói xem voi", "Lợn cưới áo mới", "Tam đại con gà", "Treo biển"...), hãy tái hiện đúng cốt truyện dân gian kinh điển của Việt Nam một cách dí dỏm, gọn gàng, giữ trọn cú twist gây cười cuối truyện. Nếu người dùng dán NỘI DUNG TRUYỆN, hãy chuyển thể sát nội dung đó thành kịch bản phân cảnh Shorts.
2. GIỌNG ĐIỆU MIỀN BẮC CHUẨN MỰC:
   - Toàn bộ lời thoại và lời dẫn chuyện PHẢI dùng từ ngữ, ngữ điệu, khẩu khí đặc trưng miền Bắc (Hà Nội / đồng bằng Bắc Bộ): ví dụ "thưa các bác", "ấy thế mà", "chả là", "cơ mà", "rõ khổ", "gớm thật", "nhá", "đấy", "chứ lị", "bẩm cụ", "ối giời ơi".
   - TUYỆT ĐỐI KHÔNG dùng từ ngữ miền Nam/Trung ("hông", "nha", "dzậy", "mắc cười quá trời", "răng rứa").
   - Lời thoại ngắn gọn, giàu nhịp điệu hài hước, hợp lồng tiếng tốc độ cuốn hút cho YouTube Shorts (${pacingMode === 'fast_shorts' ? 'nhịp nhanh gọn 4-5 phân đoạn' : 'nhịp kể chuyện dân gian vừa phải 5-6 phân đoạn'}).
3. ĐỒNG NHẤT NHÂN VẬT & BỐI CẢNH:
   - Xây dựng danh sách nhân vật cố định (1-4 nhân vật chính) với ngoại hình, trang phục truyền thống Bắc Bộ nhất quán từ đầu đến cuối (áo dài khăn đóng, áo nâu nông dân, áo tứ thân yếm, phú ông áo gấm, thầy bói kính đen...).
   - Chọn bối cảnh phù hợp nhất trong 5 bối cảnh làng quê Bắc Bộ có sẵn:
     * "banyan_yard": Sân đình, cây đa, giếng nước đầu làng
     * "country_road": Đường làng lũy tre, cánh đồng lúa
     * "thatched_house": Nhà tranh vách đất, sân gạch, chum nước
     * "village_market": Chợ quê, quán nước chè đầu làng
     * "mandarin_hall": Nhà gỗ phú ông, công đường, sập gụ đèn lồng
   - Chọn đạo cụ sân khấu ("sceneProp") nếu phù hợp cốt truyện: "elephant", "pig", "rooster", "wooden_sign", "tea_set", "gold_bowl", "stone_well", hoặc "none".
4. PHỤ ĐỀ & LỜI THOẠI:
   - Mỗi phân đoạn (segment) gồm 1-2 câu ngắn (lines).
   - "text": lời đọc cho AI lồng tiếng (có thể thêm tự nhiên nhịp cảm xúc như "<laugh>" ở câu cười chốt hạ nếu hợp lý).
   - "subtitleText": văn bản phụ đề sạch (KHÔNG chứa thẻ <laugh> hay <breath>), ngắt vừa đẹp để hiển thị rõ trên màn hình dọc YouTube Shorts.
   - "speakerId": dùng "narrator" cho Người kể chuyện, hoặc id nhân vật (như "char_1", "char_2") khi nhân vật đối thoại trực tiếp.`;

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
                description: 'Một trong: banyan_yard, country_road, thatched_house, village_market, mandarin_hall',
              },
              characters: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING, description: 'ID duy nhất như char_1, char_2' },
                    name: { type: Type.STRING, description: 'Tên nhân vật (ví dụ: Thầy Bói Cả, Anh Lợn Cưới, Cụ Lý...)' },
                    role: { type: Type.STRING, description: 'Vai trò ngắn gọn' },
                    gender: { type: Type.STRING, description: 'male hoặc female' },
                    ageGroup: { type: Type.STRING, description: 'young, adult, hoặc elder' },
                    skinTone: { type: Type.STRING, description: 'Mã màu da hex ấm tự nhiên như #F2C6A0 hoặc #E4B287' },
                    outfitStyle: {
                      type: Type.STRING,
                      description: 'Một trong: ao_dai_khan_dong, ao_nau_nong_dan, ao_tu_than_yem, quan_ao_phu_ong, thay_boi_kinh_den',
                    },
                    outfitColor: { type: Type.STRING, description: 'Mã màu hex trang phục chính đậm chất dân gian' },
                    accentColor: { type: Type.STRING, description: 'Mã màu hex khăn/thắt lưng tạo điểm nhấn' },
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
                      description: 'Một trong: none, bamboo_cane, paper_fan, scroll, water_pipe, coin_pouch',
                    },
                    heightScale: { type: Type.NUMBER, description: 'Từ 0.88 đến 1.08' },
                    personality: { type: Type.STRING, description: 'Tính cách tóm tắt bằng tiếng Việt' },
                    northernTrait: { type: Type.STRING, description: 'Câu cửa miệng / nét nói giọng Bắc đặc trưng' },
                    voiceName: {
                      type: Type.STRING,
                      description: 'Một trong: Puck, Charon, Kore, Fenrir, Zephyr (nữ dùng Kore/Zephyr, nam dùng Puck/Charon/Fenrir)',
                    },
                    voiceStylePrompt: {
                      type: Type.STRING,
                      description: 'Chỉ dẫn giọng đọc tiếng Anh ngắn gọn cho TTS (ví dụ: Mischievous Northern Vietnamese peasant voice, lively comedic tone)',
                    },
                  },
                  required: [
                    'id', 'name', 'role', 'gender', 'ageGroup', 'skinTone',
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
                      description: 'Một trong: banyan_yard, country_road, thatched_house, village_market, mandarin_hall',
                    },
                    timeOfDay: { type: Type.STRING, description: 'Một trong: morning, noon, sunset, evening' },
                    sceneProp: {
                      type: Type.STRING,
                      description: 'Một trong: none, elephant, pig, rooster, wooden_sign, tea_set, gold_bowl, stone_well',
                    },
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
                          action: { type: Type.STRING, description: 'Một trong: talking, pointing, walking, laughing, thinking, bowing' },
                          characterIdsOnScreen: {
                            type: Type.ARRAY,
                            items: { type: Type.STRING },
                            description: '1-3 ID nhân vật xuất hiện trên khung hình phân đoạn này',
                          },
                        },
                        required: [
                          'id', 'speakerId', 'speakerName', 'text',
                          'subtitleText', 'emotion', 'action', 'characterIdsOnScreen',
                        ],
                      },
                    },
                  },
                  required: ['id', 'index', 'beatLabel', 'settingId', 'timeOfDay', 'sceneProp', 'cameraMotion', 'lines'],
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

      const storyPrompt = `Hãy xây dựng trọn bộ hồ sơ nhân vật, bối cảnh đồng nhất, kịch bản phân đoạn, lời lồng tiếng giọng miền Bắc và metadata YouTube Shorts cho câu chuyện sau:\n\n${titleOrText.trim()}`;

      let response;
      try {
        response = await callWithRetry(
          () =>
            ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: storyPrompt,
              config: storyConfig,
            }),
          3
        );
      } catch (primaryErr) {
        if (isTransientError(primaryErr)) {
          console.warn('Primary story model busy, falling back to gemini-3.5-flash-lite');
          response = await callWithRetry(
            () =>
              ai.models.generateContent({
                model: 'gemini-3.5-flash-lite',
                contents: storyPrompt,
                config: storyConfig,
              }),
            2
          );
        } else {
          throw primaryErr;
        }
      }

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);

      // Sanitize enum values safely
      const validSettings = new Set(['banyan_yard', 'country_road', 'thatched_house', 'village_market', 'mandarin_hall']);
      const validOutfits = new Set(['ao_dai_khan_dong', 'ao_nau_nong_dan', 'ao_tu_than_yem', 'quan_ao_phu_ong', 'thay_boi_kinh_den']);
      const validHats = new Set(['khan_xep', 'non_la', 'mu_canh_chuon', 'khan_mo_qua', 'none']);
      const validBeards = new Set(['none', 'goatee', 'long_elder', 'mustache']);
      const validProps = new Set(['none', 'bamboo_cane', 'paper_fan', 'scroll', 'water_pipe', 'coin_pouch']);
      const validSceneProps = new Set(['none', 'elephant', 'pig', 'rooster', 'wooden_sign', 'tea_set', 'gold_bowl', 'stone_well']);
      const validVoices = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
      const validCameras = new Set(['zoom-in', 'pan-left', 'pan-right', 'static-shake']);
      const validEmotions = new Set(['funny', 'proud', 'shocked', 'angry', 'whisper', 'laugh']);
      const validActions = new Set(['talking', 'pointing', 'walking', 'laughing', 'thinking', 'bowing']);
      const validTimes = new Set(['morning', 'noon', 'sunset', 'evening']);

      const primarySettingId = validSettings.has(parsed.primarySettingId) ? parsed.primarySettingId : 'banyan_yard';

      const characters = (parsed.characters ?? []).map((c: any, idx: number) => ({
        id: c.id || `char_${idx + 1}`,
        name: c.name || `Nhân vật ${idx + 1}`,
        role: c.role || 'Nhân vật dân gian',
        gender: c.gender === 'female' ? 'female' : 'male',
        ageGroup: ['young', 'adult', 'elder'].includes(c.ageGroup) ? c.ageGroup : 'adult',
        skinTone: typeof c.skinTone === 'string' && c.skinTone.startsWith('#') ? c.skinTone : '#F0C29C',
        outfitStyle: validOutfits.has(c.outfitStyle) ? c.outfitStyle : 'ao_nau_nong_dan',
        outfitColor: typeof c.outfitColor === 'string' && c.outfitColor.startsWith('#') ? c.outfitColor : '#6B4226',
        accentColor: typeof c.accentColor === 'string' && c.accentColor.startsWith('#') ? c.accentColor : '#C81E1E',
        hatStyle: validHats.has(c.hatStyle) ? c.hatStyle : 'none',
        beardStyle: validBeards.has(c.beardStyle) ? c.beardStyle : 'none',
        hasDarkGlasses: Boolean(c.hasDarkGlasses),
        prop: validProps.has(c.prop) ? c.prop : 'none',
        heightScale: typeof c.heightScale === 'number' ? Math.max(0.85, Math.min(1.1, c.heightScale)) : 1.0,
        personality: c.personality || 'Hài hước, chân chất',
        northernTrait: c.northernTrait || 'Ấy thế mà...',
        voiceName: validVoices.has(c.voiceName) ? c.voiceName : (c.gender === 'female' ? 'Kore' : 'Puck'),
        voiceStylePrompt: c.voiceStylePrompt || 'Expressive Northern Vietnamese folk character voice, comedic timing',
      }));

      const charIds = characters.map((c: any) => c.id);

      const segments = (parsed.segments ?? []).map((s: any, idx: number) => ({
        id: s.id || `seg_${idx + 1}`,
        index: idx + 1,
        beatLabel: s.beatLabel || `Phân đoạn ${idx + 1}`,
        settingId: validSettings.has(s.settingId) ? s.settingId : primarySettingId,
        timeOfDay: validTimes.has(s.timeOfDay) ? s.timeOfDay : 'morning',
        sceneProp: validSceneProps.has(s.sceneProp) ? s.sceneProp : 'none',
        cameraMotion: validCameras.has(s.cameraMotion) ? s.cameraMotion : 'zoom-in',
        ttsStatus: 'idle',
        lines: (s.lines ?? []).map((l: any, lIdx: number) => ({
          id: l.id || `line_${idx + 1}_${lIdx + 1}`,
          speakerId: l.speakerId || 'narrator',
          speakerName: l.speakerName || 'Người Kể Chuyện',
          text: l.text || '',
          subtitleText: (l.subtitleText || l.text || '').replace(/<[^>]+>/g, '').trim(),
          emotion: validEmotions.has(l.emotion) ? l.emotion : 'funny',
          action: validActions.has(l.action) ? l.action : 'talking',
          characterIdsOnScreen: Array.isArray(l.characterIdsOnScreen) && l.characterIdsOnScreen.length > 0
            ? l.characterIdsOnScreen.filter((cid: string) => charIds.includes(cid))
            : charIds.slice(0, 2),
        })),
      }));

      const project = {
        id: crypto.randomUUID(),
        sourceTitle: titleOrText.trim().slice(0, 80),
        sourceInput: titleOrText.trim(),
        storyTitle: parsed.storyTitle || titleOrText.trim(),
        hookBanner: parsed.hookBanner || parsed.storyTitle || 'TRUYỆN CƯỜI DÂN GIAN',
        visualThemeName: parsed.visualThemeName || 'Hoạt Hình Dân Gian Bắc Bộ',
        narratorVoiceName: validVoices.has(narratorVoiceName) ? narratorVoiceName : 'Charon',
        narratorStyle: parsed.narratorStyle || 'Giọng kể chuyện miền Bắc ấm áp, dí dỏm, nhấn nhá duyên dáng',
        includeFolkMusic: true,
        folkMusicVolume: 0.22,
        primarySettingId,
        characters,
        segments,
        youtubeMeta: parsed.youtubeMeta ?? {
          title: `${parsed.storyTitle || 'Truyện Cười Dân Gian'} 😂 #Shorts`,
          description: 'Câu chuyện cười dân gian Việt Nam kinh điển với giọng kể miền Bắc.',
          hashtags: ['#TruyenCuoiDanGian', '#HoatHinhVietNam', '#Shorts', '#GiongMienBac'],
          pinnedComment: 'Bác thấy nhân vật nào hài nhất trong truyện này?',
        },
        createdAt: new Date().toISOString(),
      };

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

      // Determine unique speakers in this segment
      const speakerIds: string[] = [];
      for (const line of lines) {
        const sid = line.speakerId || 'narrator';
        if (!speakerIds.includes(sid)) {
          speakerIds.push(sid);
        }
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

      const runSingleSpeakerTts = async (modelName: string) => {
        const sid = speakerIds[0] || 'narrator';
        const voiceName = resolveVoice(sid);
        const combinedText = lines.map((l: any) => l.text).join(' ');
        const stylePrompt = resolveStyle(sid, lines[0]?.emotion);

        return ttsAi.models.generateContent({
          model: modelName,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: combinedText,
                  speechMetadata: {
                    style: stylePrompt,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        });
      };

      let response;

      if (speakerIds.length <= 1) {
        try {
          response = await callWithRetry(() => runSingleSpeakerTts('gemini-3.8-flash-tts'), 3);
        } catch (primaryTtsErr) {
          if (isTransientError(primaryTtsErr)) {
            console.warn('gemini-3.8-flash-tts busy, falling back to gemini-3.8-flash-lite-tts');
            response = await callWithRetry(() => runSingleSpeakerTts('gemini-3.8-flash-lite-tts'), 2);
          } else {
            throw primaryTtsErr;
          }
        }
      } else {
        // Multi-speaker mode: gemini-3.8-flash-tts requires speakerVoiceConfigs.length === 2
        const primarySid = speakerIds[0];
        const secondarySid = speakerIds[1];
        const primaryLabel = primarySid === 'narrator' ? 'NguoiKeChuyen' : `NhanVat_${primarySid}`;
        const secondaryLabel = secondarySid === 'narrator' ? 'NguoiKeChuyen' : `NhanVat_${secondarySid}`;

        const primaryVoice = resolveVoice(primarySid);
        let secondaryVoice = resolveVoice(secondarySid);
        if (secondaryVoice === primaryVoice) {
          secondaryVoice = primaryVoice === 'Charon' ? 'Puck' : 'Charon';
        }

        const parts = lines.map((l: any) => {
          const sid = l.speakerId || 'narrator';
          const usePrimary = sid === primarySid || (sid !== secondarySid && sid === 'narrator');
          const speakerLabel = usePrimary ? primaryLabel : secondaryLabel;
          return {
            text: `${speakerLabel}: ${l.text}`,
            speechMetadata: {
              speaker: speakerLabel,
              style: resolveStyle(sid, l.emotion),
            },
          };
        });

        try {
          response = await callWithRetry(
            () =>
              ttsAi.models.generateContent({
                model: 'gemini-3.8-flash-tts',
                contents: [
                  {
                    role: 'user',
                    parts,
                  },
                ],
                config: {
                  responseModalities: ['AUDIO'],
                  speechConfig: {
                    multiSpeakerVoiceConfig: {
                      speakerVoiceConfigs: [
                        {
                          speaker: primaryLabel,
                          voiceConfig: {
                            prebuiltVoiceConfig: { voiceName: primaryVoice },
                          },
                        },
                        {
                          speaker: secondaryLabel,
                          voiceConfig: {
                            prebuiltVoiceConfig: { voiceName: secondaryVoice },
                          },
                        },
                      ],
                    },
                  },
                },
              }),
            3
          );
        } catch (multiErr) {
          if (isTransientError(multiErr)) {
            console.warn('Multi-speaker TTS busy, falling back to single-speaker gemini-3.8-flash-lite-tts');
            response = await callWithRetry(() => runSingleSpeakerTts('gemini-3.8-flash-lite-tts'), 2);
          } else {
            throw multiErr;
          }
        }
      }

      const audioPart = response.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data);
      const base64Audio = audioPart?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'Không nhận được dữ liệu âm thanh từ mô hình TTS.' });
        return;
      }

      const wavBuf = Buffer.from(base64Audio, 'base64');
      const wavInfo = parseWavBuffer(wavBuf);

      // Re-wrap clean 24kHz WAV so client playback & export concatenation are 100% consistent
      const cleanWav = buildWavFromPcm(wavInfo.pcmData, wavInfo.sampleRate, wavInfo.channels, wavInfo.bitsPerSample);
      res.json({
        audioBase64: cleanWav.toString('base64'),
        audioMimeType: 'audio/wav',
        durationSec: Number(wavInfo.durationSec.toFixed(3)),
      });
    } catch (err) {
      console.error('Error generating TTS:', err);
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

    const outputPath = path.join(job.dir, 'output.mp4');
    try {
      await execFileAsync('ffmpeg', [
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

      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Disposition', `attachment; filename="${job.fileName}"`);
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

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
