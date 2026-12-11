import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { ThinkingLevel, Type } from '@google/genai';
import {
  geminiKeyPool,
  isDailyQuotaExhausted,
  isRateLimitOrQuotaError,
  isTransientServerError,
} from './server/geminiKeyPool.ts';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

function cleanSpokenLineText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(
      /^\s*(?:người kể (?:chuyện|truyện)|người dẫn chuyện|dẫn chuyện|người kể|narrator|nguoikechuyen|nhanvat_[a-z0-9_]+|speaker[_\s]?[a-z0-9]*)\s*[:\-–]\s*/i,
      ''
    )
    .replace(/\b(?:người kể (?:chuyện|truyện)|người dẫn chuyện)\s*[:\-–]\s*/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function extractGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const { totalKeys } = geminiKeyPool.getPoolStats();
  if (raw.includes('PERMISSION_DENIED') || raw.includes('403') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'API Key chưa hợp lệ hoặc chưa được cấp quyền. Vui lòng kiểm tra GEMINI_API_KEY trong Settings > Secrets.',
    };
  }
  if (isDailyQuotaExhausted(err) || isRateLimitOrQuotaError(err)) {
    const keyInfo =
      totalKeys > 1
        ? `Hệ thống đã tự động xoay vòng qua tất cả ${totalKeys} API Key dự phòng nhưng đều đang chạm giới hạn (429).`
        : 'Hiện đang cấu hình 1 API Key và đã chạm giới hạn miễn phí (429). Bạn có thể thêm khóa dự phòng qua GEMINI_API_KEYS hoặc GEMINI_API_KEY_2 trong Settings > Secrets để tự động xoay vòng.';
    return {
      status: 429,
      message: `${keyInfo} Vui lòng đợi chu kỳ mới hoặc dùng API Key trả phí để tiếp tục không giới hạn.`,
    };
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    return {
      status: 503,
      message: 'Máy chủ AI hiện đang có lưu lượng truy cập cao tạm thời (503). Vui lòng đợi vài giây rồi nhấn thử lại.',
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
    res.json({ ok: true, ...geminiKeyPool.getPoolStats() });
  });

  function buildFallbackFolkSvg(kind: 'character' | 'prop'): string {
    if (kind === 'prop') {
      return `<svg viewBox="0 0 240 260" xmlns="http://www.w3.org/2000/svg"><ellipse cx="120" cy="215" rx="70" ry="16" fill="#00000022"/><rect x="52" y="75" width="136" height="118" rx="22" fill="#D97706" stroke="#1E1B18" stroke-width="4"/><path d="M52 108 H188" stroke="#1E1B18" stroke-width="4"/><circle cx="120" cy="142" r="22" fill="#FDE68A" stroke="#1E1B18" stroke-width="4"/></svg>`;
    }
    return `<svg viewBox="0 0 240 320" xmlns="http://www.w3.org/2000/svg"><ellipse cx="120" cy="296" rx="54" ry="12" fill="#00000022"/><path d="M74 286 L84 185 Q120 172 156 185 L166 286 Z" fill="#B45309" stroke="#1E1B18" stroke-width="4" stroke-linejoin="round"/><circle cx="120" cy="126" r="56" fill="#F0C29C" stroke="#1E1B18" stroke-width="4"/><circle cx="101" cy="120" r="7" fill="#1E1B18"/><circle cx="139" cy="120" r="7" fill="#1E1B18"/><path d="M98 145 Q120 163 142 145" fill="none" stroke="#1E1B18" stroke-width="4" stroke-linecap="round"/><path d="M62 96 Q120 50 178 96 Z" fill="#92400E" stroke="#1E1B18" stroke-width="4" stroke-linejoin="round"/></svg>`;
  }

  async function generateFolkSvgMarkup(
    name: string,
    description: string,
    kind: 'character' | 'prop',
    fallbackOnError = false
  ): Promise<string> {
    const prompt =
      kind === 'character'
        ? `Create a clean, expressive 2D Vietnamese folk cartoon vector illustration of the character "${name}" (${description}).
Requirements:
- Return ONLY raw valid <svg viewBox="0 0 240 320" xmlns="http://www.w3.org/2000/svg">...</svg> markup (no markdown fences, no commentary).
- Center the full-body character cleanly inside x=20..220, y=15..305 with feet/base near y=300.
- Use bold dark ink outlines (stroke="#1E1B18" stroke-width="4" stroke-linejoin="round" stroke-linecap="round") and warm vibrant folk cartoon fills (like Dong Ho folk art).
- Give the character expressive cartoon eyes and personality matching Vietnamese folklore.`
        : `Create a clean 2D Vietnamese folk cartoon vector illustration of the prop/object "${name}" (${description}).
Requirements:
- Return ONLY raw valid <svg viewBox="0 0 240 260" xmlns="http://www.w3.org/2000/svg">...</svg> markup (no markdown fences, no commentary).
- Center the object cleanly inside x=20..220, y=20..240.
- Use bold dark ink outlines (stroke="#1E1B18" stroke-width="4" stroke-linejoin="round" stroke-linecap="round") and warm traditional folk colors.`;

    let svgRes;
    try {
      if (geminiKeyPool.hasReadyKey('gemini-4-hydrogen')) {
        try {
          svgRes = await geminiKeyPool.executeWithRotation(
            'gemini-4-hydrogen',
            ({ ai }) =>
              ai.models.generateContent({
                model: 'gemini-4-hydrogen',
                contents: prompt,
                config: {
                  thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                },
              }),
            { maxTransientRetriesPerKey: 1 }
          );
        } catch (err) {
          if (shouldFallbackModel(err)) {
            svgRes = await geminiKeyPool.executeWithRotation(
              'gemini-3.5-flash-lite',
              ({ ai }) =>
                ai.models.generateContent({
                  model: 'gemini-3.5-flash-lite',
                  contents: prompt,
                }),
              { maxTransientRetriesPerKey: 1 }
            );
          } else {
            throw err;
          }
        }
      } else {
        svgRes = await geminiKeyPool.executeWithRotation(
          'gemini-3.5-flash-lite',
          ({ ai }) =>
            ai.models.generateContent({
              model: 'gemini-3.5-flash-lite',
              contents: prompt,
            }),
          { maxTransientRetriesPerKey: 1 }
        );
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
   - ĐA DẠNG BỐI CẢNH THEO TỪNG CẢNH (12 bối cảnh — KHÔNG LẶP LẠI NHÀM CHÁN):
     Hãy đổi "settingId" linh hoạt theo đúng diễn biến từng phân đoạn:
     * "banyan_yard": Sân đình, cây đa đầu làng
     * "country_road": Đường làng lũy tre quanh co
     * "thatched_house": Nhà tranh vách đất, sân gạch, sinh hoạt gia đình
     * "village_market": Chợ quê, quán nước chè, hàng quán
     * "mandarin_hall": Nhà gỗ phú ông, phủ chúa, công đường
     * "garden_well": Vườn nhà, bụi chuối & bờ giếng (rất hợp cảnh Tấm nuôi cá bống, sau vườn nhà)
     * "rice_paddy": Cánh đồng lúa, bờ đê (hợp cảnh chăn trâu, chăn bò, Sọ Dưa, đi cày)
     * "river_dock": Bến sông, cầu tre & con đò (hợp cảnh đi đò, bắt cá tép, nhìn ra biển)
     * "bamboo_forest": Rừng trúc, lối mòn núi đá (hợp cảnh đốn củi, gặp thú rừng, Cây Tre Trăm Đốt)
     * "royal_palace": Hoàng cung, điện rồng (hợp cảnh gặp vua, thử hài, triều đình)
     * "heaven_clouds": Thiên đình & mây trời ngũ sắc (hợp cảnh Cóc kiện trời, Ngọc Hoàng, Ông Bụt/Cô Tiên giáng trần)
     * "village_festival": Hội làng, cờ ngũ sắc, trống hội ngày xuân (hợp cảnh lễ hội, rước kiệu, trẩy hội)
   - Chọn đạo cụ sân khấu ("sceneProp") từ kho có sẵn: "none", "elephant", "pig", "rooster", "cat", "coconut_shell", "royal_feast", "bamboo_flute", "magic_carambola", "ox_cart", "painting_scroll", "wooden_sign", "tea_set", "gold_bowl", "stone_well", "well_goby_fish", hoặc "custom_svg" (nếu cần vật thể đặc biệt chưa có trong kho thì điền "customPropName" và "customPropDescription").
     * LƯU Ý ĐẶC BIỆT: Cảnh Tấm nuôi/gọi cá bống bên giếng nước PHẢI dùng "well_goby_fish" (vẽ giếng đá rêu phong sống động cùng chú cá bống tung tăng) kết hợp bối cảnh "garden_well"! Cảnh giếng nước không có cá dùng "stone_well".
   - Đếm ĐÚNG SỐ LƯỢNG NHÂN VẬT của truyện (tối đa 6 nhân vật chính):
     * Nếu tên hoặc nội dung truyện có nhóm nhân vật cụ thể (ví dụ "Thầy bói xem voi" có 5 ông thầy bói: Thầy sờ vòi, Thầy sờ ngà, Thầy sờ tai, Thầy sờ chân, Thầy sờ đuôi; "Tấm Cám" có Tấm, Cám, Dì Ghẻ, Ông Bụt, Hoàng Tử...), BẮT BUỘC tạo đủ số lượng nhân vật đó trong "characters", KHÔNG được gộp bớt hay bỏ sót!
   - PHÂN TÍCH SỐ LƯỢNG NHÂN VẬT TRÊN MỖI BỐI CẢNH / KHUNG HÌNH ("characterIdsOnScreen", hỗ trợ 1–5 nhân vật):
     * Cảnh tụ họp mở màn hoặc cảnh cao trào hội tụ: đưa ĐỦ nhóm nhân vật liên quan (tối đa 5 nhân vật trên cùng khung hình, hệ thống sẽ tự xếp 2 hàng so le rõ mặt).
     * Cảnh đối đáp tay đôi, độc thoại hoặc hành động cận cảnh (như Tấm gọi cá bống một mình, hay 2 thầy tranh cãi từng phần): chỉ đưa 1–2 nhân vật đang trực tiếp tương tác lên khung hình cho bố cục thoáng, dễ nhìn.
4. PHỤ ĐỀ & LỜI THOẠI:
   - Mỗi phân đoạn (segment) gồm ${durationPlan.linesPerSeg} (lines).
   - "text": lời đọc tự nhiên cho AI lồng tiếng (có thể thêm "<laugh>" ở câu cười nếu hợp lý).
   - TUYỆT ĐỐI KHÔNG viết các từ/cụm như "Người kể chuyện:", "Người kể truyện:", "Người dẫn chuyện:", "Dẫn chuyện:" hay tự xưng "người kể chuyện / người kể truyện" vào trong nội dung "text" và "subtitleText". Lời dẫn phải kể thẳng vào câu chuyện ngay lập tức.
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
                    timeOfDay: { type: Type.STRING, description: 'Một trong: morning, noon, sunset, evening' },
                    sceneProp: {
                      type: Type.STRING,
                      description: 'Một trong: none, elephant, pig, rooster, cat, coconut_shell, royal_feast, bamboo_flute, magic_carambola, ox_cart, painting_scroll, wooden_sign, tea_set, gold_bowl, stone_well, well_goby_fish, custom_svg',
                    },
                    customPropName: { type: Type.STRING, description: 'Tên đạo cụ nếu sceneProp là custom_svg' },
                    customPropDescription: { type: Type.STRING, description: 'Mô tả đạo cụ bằng tiếng Anh nếu sceneProp là custom_svg' },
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

      const storyPrompt = `Hãy xây dựng trọn bộ hồ sơ nhân vật, bối cảnh đồng nhất, kịch bản phân đoạn (${durationPlan.segRange}, mục tiêu thời lượng đọc ~${clampedDuration} giây với ${durationPlan.minWords}–${durationPlan.maxWords} từ), lời lồng tiếng giọng miền Bắc và metadata YouTube Shorts cho câu chuyện sau:\n\n${titleOrText.trim()}`;

      let response;
      if (geminiKeyPool.hasReadyKey('gemini-4-hydrogen')) {
        try {
          response = await geminiKeyPool.executeWithRotation(
            'gemini-4-hydrogen',
            ({ ai }) =>
              ai.models.generateContent({
                model: 'gemini-4-hydrogen',
                contents: storyPrompt,
                config: {
                  ...storyConfig,
                  thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                },
              }),
            { maxTransientRetriesPerKey: 2 }
          );
        } catch (primaryErr) {
          if (shouldFallbackModel(primaryErr)) {
            console.log('Primary story model unavailable, falling back to gemini-3.5-flash-lite');
            response = await geminiKeyPool.executeWithRotation(
              'gemini-3.5-flash-lite',
              ({ ai }) =>
                ai.models.generateContent({
                  model: 'gemini-3.5-flash-lite',
                  contents: storyPrompt,
                  config: storyConfig,
                }),
              { maxTransientRetriesPerKey: 2 }
            );
          } else {
            throw primaryErr;
          }
        }
      } else {
        response = await geminiKeyPool.executeWithRotation(
          'gemini-3.5-flash-lite',
          ({ ai }) =>
            ai.models.generateContent({
              model: 'gemini-3.5-flash-lite',
              contents: storyPrompt,
              config: storyConfig,
            }),
          { maxTransientRetriesPerKey: 2 }
        );
      }

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);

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
        'bamboo_flute', 'magic_carambola', 'ox_cart', 'painting_scroll',
        'wooden_sign', 'tea_set', 'gold_bowl', 'stone_well', 'well_goby_fish', 'custom_svg',
      ]);
      const validVoices = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
      const validCameras = new Set(['zoom-in', 'pan-left', 'pan-right', 'static-shake']);
      const validEmotions = new Set(['funny', 'proud', 'shocked', 'angry', 'whisper', 'laugh']);
      const validActions = new Set(['talking', 'pointing', 'walking', 'laughing', 'thinking', 'bowing']);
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

          return {
            id: c.id || `char_${idx + 1}`,
            name: c.name || `Nhân vật ${idx + 1}`,
            role: c.role || 'Nhân vật dân gian',
            characterForm: form,
            customSvgMarkup,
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

          if (propId === 'custom_svg') {
            const propKey = String(customPropName || s.customPropDescription || 'custom_prop').toLowerCase().trim();
            const fromSaved = savedAssetMap.get(`prop:${propKey}`);
            if (fromSaved) {
              customPropSvg = fromSaved;
            } else {
              let pending = customPropPromiseCache.get(propKey);
              if (!pending) {
                pending = generateFolkSvgMarkup(
                  customPropName || 'Đạo cụ dân gian',
                  s.customPropDescription || customPropName || 'Traditional Vietnamese folk prop',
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

          return {
            id: s.id || `seg_${idx + 1}`,
            index: idx + 1,
            beatLabel: s.beatLabel || `Phân đoạn ${idx + 1}`,
            settingId: resolvedSetting,
            timeOfDay: validTimes.has(s.timeOfDay) ? s.timeOfDay : 'morning',
            sceneProp: finalPropId,
            customPropName: finalPropId === 'custom_svg' ? customPropName : undefined,
            customPropSvg: finalPropId === 'custom_svg' ? customPropSvg : undefined,
            cameraMotion: validCameras.has(s.cameraMotion) ? s.cameraMotion : 'zoom-in',
            ttsStatus: 'idle',
            lines: (s.lines ?? []).map((l: any, lIdx: number) => {
              const cleanedText = cleanSpokenLineText(l.text || '');
              const cleanedSub = cleanSpokenLineText((l.subtitleText || cleanedText).replace(/<[^>]+>/g, ''));
              const sid = l.speakerId || 'narrator';
              return {
                id: l.id || `line_${idx + 1}_${lIdx + 1}`,
                speakerId: sid,
                speakerName: sid === 'narrator' ? 'Dẫn truyện' : l.speakerName || 'Nhân vật',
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
        const combinedText = lines.map((l: any) => cleanSpokenLineText(l.text)).filter(Boolean).join(' ');
        const stylePrompt = resolveStyle(sid, lines[0]?.emotion);

        return geminiKeyPool.executeWithRotation(
          modelName,
          ({ ttsAi }) =>
            ttsAi.models.generateContent({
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
            }),
          { maxTransientRetriesPerKey: 2 }
        );
      };

      let response;

      if (speakerIds.length <= 1) {
        if (geminiKeyPool.hasReadyKey('gemini-3.8-flash-tts')) {
          try {
            response = await runSingleSpeakerTts('gemini-3.8-flash-tts');
          } catch (primaryTtsErr) {
            if (shouldFallbackModel(primaryTtsErr) && geminiKeyPool.hasReadyKey('gemini-3.8-flash-lite-tts')) {
              console.log('gemini-3.8-flash-tts unavailable, falling back to gemini-3.8-flash-lite-tts');
              response = await runSingleSpeakerTts('gemini-3.8-flash-lite-tts');
            } else {
              throw primaryTtsErr;
            }
          }
        } else {
          response = await runSingleSpeakerTts('gemini-3.8-flash-lite-tts');
        }
      } else {
        // Multi-speaker mode: use neutral speaker tags ('Alex'/'Sam') so TTS never reads 'NguoiKeChuyen' out loud
        const primarySid = speakerIds[0];
        const secondarySid = speakerIds[1];
        const primaryLabel = 'Alex';
        const secondaryLabel = 'Sam';

        const primaryVoice = resolveVoice(primarySid);
        let secondaryVoice = resolveVoice(secondarySid);
        if (secondaryVoice === primaryVoice) {
          secondaryVoice = primaryVoice === 'Charon' ? 'Puck' : 'Charon';
        }

        const parts = lines.map((l: any) => {
          const sid = l.speakerId || 'narrator';
          const usePrimary = sid === primarySid || (sid !== secondarySid && sid === 'narrator');
          const speakerLabel = usePrimary ? primaryLabel : secondaryLabel;
          const cleanText = cleanSpokenLineText(l.text);
          return {
            text: `${speakerLabel}: ${cleanText}`,
            speechMetadata: {
              speaker: speakerLabel,
              style: resolveStyle(sid, l.emotion),
            },
          };
        });

        if (geminiKeyPool.hasReadyKey('gemini-3.8-flash-tts')) {
          try {
            response = await geminiKeyPool.executeWithRotation(
              'gemini-3.8-flash-tts',
              ({ ttsAi }) =>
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
              { maxTransientRetriesPerKey: 2 }
            );
          } catch (multiErr) {
            if (shouldFallbackModel(multiErr)) {
              console.log('Multi-speaker TTS unavailable, falling back to single-speaker gemini-3.8-flash-lite-tts');
              response = await runSingleSpeakerTts('gemini-3.8-flash-lite-tts');
            } else {
              throw multiErr;
            }
          }
        } else {
          response = await runSingleSpeakerTts('gemini-3.8-flash-lite-tts');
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
