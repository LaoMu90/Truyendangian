import type {
  ActionType,
  CharacterDNA,
  EmotionType,
  ScenePropId,
  SettingId,
  StoryProject,
  TimeOfDay,
} from '../types/studio';
import { SETTING_ASSETS } from './presets';
import type { TimelinePlan } from './srt';

export const SHORTS_WIDTH = 1080;
export const SHORTS_HEIGHT = 1920;

const imageCache = new Map<string, HTMLImageElement>();
const svgCache = new Map<string, HTMLImageElement>();

function sanitizeSvgToDataUrl(svgMarkup: string): string {
  const cleaned = svgMarkup
    .trim()
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son\w+="[^"]*"/gi, '');
  const withXmlns = cleaned.includes('xmlns=')
    ? cleaned
    : cleaned.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(withXmlns)}`;
}

function getSvgImage(svgMarkup?: string): HTMLImageElement | null {
  if (!svgMarkup || !svgMarkup.includes('<svg')) return null;
  const cached = svgCache.get(svgMarkup);
  if (cached) {
    return cached.complete && cached.naturalWidth > 0 ? cached : null;
  }
  const img = new Image();
  img.src = sanitizeSvgToDataUrl(svgMarkup);
  svgCache.set(svgMarkup, img);
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export function preloadSettingImages(): Promise<void> {
  const urls = Object.values(SETTING_ASSETS).map((a) => a.imageSrc);
  return Promise.all(
    urls.map(
      (url) =>
        new Promise<void>((resolve) => {
          if (imageCache.has(url) && imageCache.get(url)!.complete) {
            resolve();
            return;
          }
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            imageCache.set(url, img);
            resolve();
          };
          img.onerror = () => resolve();
          img.src = url;
        })
    )
  ).then(() => undefined);
}

const spriteProcessedCache = new Map<string, HTMLCanvasElement | HTMLImageElement>();

function buildTransparentSpriteCanvas(img: HTMLImageElement): HTMLCanvasElement | HTMLImageElement {
  // SVG sprites already have transparent backgrounds
  if (/\.svg(\?|$)/i.test(img.src)) return img;
  try {
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) return img;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return img;
    ctx.drawImage(img, 0, 0);
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;

    // Sample the 4 corners; if already transparent at corners, return as-is
    const cornerOffsets = [
      0,
      (w - 1) * 4,
      (h - 1) * w * 4,
      ((h - 1) * w + (w - 1)) * 4,
    ];
    let opaqueCorners = 0;
    let avgR = 0;
    let avgG = 0;
    let avgB = 0;
    for (const off of cornerOffsets) {
      if (data[off + 3] > 235) {
        opaqueCorners++;
        avgR += data[off];
        avgG += data[off + 1];
        avgB += data[off + 2];
      }
    }
    if (opaqueCorners < 3) return img;

    avgR /= opaqueCorners;
    avgG /= opaqueCorners;
    avgB /= opaqueCorners;

    // Only strip if backdrop is near-solid uniform studio color (white, cream, or green chroma)
    let cornerVariance = 0;
    for (const off of cornerOffsets) {
      if (data[off + 3] > 235) {
        cornerVariance +=
          Math.abs(data[off] - avgR) +
          Math.abs(data[off + 1] - avgG) +
          Math.abs(data[off + 2] - avgB);
      }
    }
    if (cornerVariance / opaqueCorners > 65) return img;

    const isChromaGreen = avgG > 170 && avgG - avgR > 45 && avgG - avgB > 45;
    const threshold = isChromaGreen ? 115 : 54;
    const softEdge = threshold + 26;

    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const colorDist = (idx4: number) => {
      const dr = data[idx4] - avgR;
      const dg = data[idx4 + 1] - avgG;
      const db = data[idx4 + 2] - avgB;
      return Math.sqrt(dr * dr + dg * dg + db * db);
    };

    const trySeed = (x: number, y: number) => {
      const p = y * w + x;
      if (visited[p]) return;
      if (colorDist(p * 4) <= softEdge) {
        visited[p] = 1;
        queue[tail++] = p;
      }
    };

    for (let x = 0; x < w; x++) {
      trySeed(x, 0);
      trySeed(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      trySeed(0, y);
      trySeed(w - 1, y);
    }

    while (head < tail) {
      const p = queue[head++];
      const idx4 = p * 4;
      const d = colorDist(idx4);
      if (d <= threshold) {
        data[idx4 + 3] = 0;
      } else {
        const alphaRatio = Math.max(0, Math.min(1, (d - threshold) / (softEdge - threshold)));
        data[idx4 + 3] = Math.round(data[idx4 + 3] * alphaRatio * alphaRatio);
        continue;
      }
      const x = p % w;
      const y = (p - x) / w;
      if (x > 0) trySeed(x - 1, y);
      if (x < w - 1) trySeed(x + 1, y);
      if (y > 0) trySeed(x, y - 1);
      if (y < h - 1) trySeed(x, y + 1);
    }

    // Despill green halo if chroma green was used
    if (isChromaGreen) {
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] > 0 && data[i + 1] > data[i] + 25 && data[i + 1] > data[i + 2] + 25) {
          data[i + 1] = Math.round((data[i] + data[i + 2]) * 0.5);
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas;
  } catch {
    return img;
  }
}

function getCharacterSpriteDrawable(url?: string): HTMLCanvasElement | HTMLImageElement | null {
  if (!url) return null;
  const processed = spriteProcessedCache.get(url);
  if (processed) return processed;

  const cached = imageCache.get(url);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    const out = buildTransparentSpriteCanvas(cached);
    spriteProcessedCache.set(url, out);
    return out;
  }
  if (!cached) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imageCache.set(url, img);
      spriteProcessedCache.set(url, buildTransparentSpriteCanvas(img));
    };
    img.src = url;
    imageCache.set(url, img);
  }
  return null;
}

export function preloadProjectCustomAssets(project: StoryProject): Promise<void> {
  const svgs: string[] = [];
  const bgUrls: string[] = [];
  const spriteUrls: string[] = [];
  for (const c of project.characters) {
    if (c.customSvgMarkup) svgs.push(c.customSvgMarkup);
    if (c.customSpriteUrl) spriteUrls.push(c.customSpriteUrl);
  }
  for (const s of project.segments) {
    if (s.customPropSvg) svgs.push(s.customPropSvg);
    if (s.customBackgroundUrl) bgUrls.push(s.customBackgroundUrl);
  }

  const svgPromises = svgs.map(
    (markup) =>
      new Promise<void>((resolve) => {
        const existing = svgCache.get(markup);
        if (existing && existing.complete) {
          resolve();
          return;
        }
        const img = new Image();
        img.onload = () => resolve();
        img.onerror = () => resolve();
        img.src = sanitizeSvgToDataUrl(markup);
        svgCache.set(markup, img);
      })
  );

  const bgPromises = bgUrls.map(
    (url) =>
      new Promise<void>((resolve) => {
        const existing = imageCache.get(url);
        if (existing && existing.complete && existing.naturalWidth > 0) {
          resolve();
          return;
        }
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          imageCache.set(url, img);
          resolve();
        };
        img.onerror = () => resolve();
        img.src = url;
        imageCache.set(url, img);
      })
  );

  const spritePromises = spriteUrls.map(
    (url) =>
      new Promise<void>((resolve) => {
        if (spriteProcessedCache.has(url)) {
          resolve();
          return;
        }
        const existing = imageCache.get(url);
        if (existing && existing.complete && existing.naturalWidth > 0) {
          spriteProcessedCache.set(url, buildTransparentSpriteCanvas(existing));
          resolve();
          return;
        }
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          imageCache.set(url, img);
          spriteProcessedCache.set(url, buildTransparentSpriteCanvas(img));
          resolve();
        };
        img.onerror = () => resolve();
        img.src = url;
        imageCache.set(url, img);
      })
  );

  return Promise.all([...svgPromises, ...bgPromises, ...spritePromises]).then(() => undefined);
}

function getSettingImage(settingId: SettingId, customBackgroundUrl?: string): HTMLImageElement | null {
  if (customBackgroundUrl) {
    const cachedCustom = imageCache.get(customBackgroundUrl);
    if (cachedCustom && cachedCustom.complete && cachedCustom.naturalWidth > 0) {
      return cachedCustom;
    }
    if (!cachedCustom) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = customBackgroundUrl;
      imageCache.set(customBackgroundUrl, img);
    }
  }

  const url = SETTING_ASSETS[settingId]?.imageSrc ?? SETTING_ASSETS.banyan_yard.imageSrc;
  const cached = imageCache.get(url);
  if (cached && cached.complete && cached.naturalWidth > 0) return cached;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  imageCache.set(url, img);
  return img.complete && img.naturalWidth > 0 ? img : null;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

const WARM_INK = '#2A1B16';

function shadeHex(hex: string, percent: number): string {
  const clean = (hex || '#999999').trim().replace(/^#/, '');
  let full = clean;
  if (full.length === 3) {
    full = full[0] + full[0] + full[1] + full[1] + full[2] + full[2];
  }
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return hex || '#999999';
  }
  const num = parseInt(full, 16);
  const delta = Math.round((percent / 100) * 255);
  const r = Math.max(0, Math.min(255, ((num >> 16) & 255) + delta));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + delta));
  const b = Math.max(0, Math.min(255, (num & 255) + delta));
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

function drawSoftGroundShadow(ctx: CanvasRenderingContext2D, rx: number, ry: number, cy = 12) {
  ctx.save();
  ctx.translate(0, cy);
  ctx.scale(1, ry / rx);
  const grad = ctx.createRadialGradient(0, 0, rx * 0.12, 0, 0, rx);
  grad.addColorStop(0, 'rgba(30, 20, 14, 0.34)');
  grad.addColorStop(0.68, 'rgba(30, 20, 14, 0.16)');
  grad.addColorStop(1, 'rgba(30, 20, 14, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFolkShoe(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dir: -1 | 1,
  isFemale: boolean,
  isRich: boolean
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);

  const upperColor = isFemale ? '#9F1239' : isRich ? '#1E293B' : '#78350F';
  const upperLight = shadeHex(upperColor, 18);
  const shoeGrad = ctx.createLinearGradient(-16, -12, 26, 12);
  shoeGrad.addColorStop(0, upperLight);
  shoeGrad.addColorStop(1, upperColor);

  // Curved traditional Vietnamese upturned folk slipper / hài
  ctx.fillStyle = shoeGrad;
  ctx.beginPath();
  ctx.moveTo(-18, -6);
  ctx.quadraticCurveTo(4, -10, 22, -4);
  ctx.quadraticCurveTo(30, -8, 28, 2);
  ctx.quadraticCurveTo(22, 11, 2, 11);
  ctx.lineTo(-16, 11);
  ctx.quadraticCurveTo(-22, 4, -18, -6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sole strip
  ctx.fillStyle = '#F5F5F4';
  ctx.beginPath();
  ctx.moveTo(-16, 8);
  ctx.quadraticCurveTo(4, 10, 22, 7);
  ctx.lineTo(18, 12);
  ctx.lineTo(-15, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Gold embroidered toe accent on rich/female slippers
  if (isRich || isFemale) {
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.arc(14, 0, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFolkHand(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  skinTone: string,
  side: -1 | 1
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(side, 1);

  const handGrad = ctx.createRadialGradient(-3, -3, 2, 0, 0, 16);
  handGrad.addColorStop(0, shadeHex(skinTone, 10));
  handGrad.addColorStop(0.75, skinTone);
  handGrad.addColorStop(1, shadeHex(skinTone, -14));

  // Rounded palm + delicate thumb silhouette
  ctx.fillStyle = handGrad;
  ctx.beginPath();
  ctx.moveTo(-9, -9);
  ctx.quadraticCurveTo(4, -13, 12, -5);
  ctx.quadraticCurveTo(16, 5, 10, 12);
  ctx.quadraticCurveTo(0, 16, -9, 11);
  ctx.quadraticCurveTo(-15, 7, -14, 1);
  // Thumb tuck on inner side
  ctx.quadraticCurveTo(-17, -4, -12, -8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Soft knuckle highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.beginPath();
  ctx.ellipse(2, -3, 5, 3, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFolkEye(
  ctx: CanvasRenderingContext2D,
  ex: number,
  ey: number,
  opts: {
    skinTone: string;
    isFemale: boolean;
    isChild: boolean;
    isElder: boolean;
    isBlinking: boolean;
    emotion: EmotionType;
    side: -1 | 1;
  }
) {
  const { skinTone, isFemale, isChild, isElder, isBlinking, emotion, side } = opts;

  ctx.save();
  if (isBlinking || emotion === 'laugh') {
    // Warm smiling crescent eye
    ctx.strokeStyle = WARM_INK;
    ctx.lineWidth = isFemale ? 4.4 : 4.0;
    ctx.beginPath();
    ctx.arc(ex, ey + 3, 10.5, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();
    if (isFemale) {
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(ex + side * 9, ey - 1);
      ctx.lineTo(ex + side * 14, ey - 5);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  const rx = isChild ? 11.2 : isFemale ? 10.6 : 9.8;
  const ry = emotion === 'shocked' ? 13.5 : isChild ? 12.2 : isFemale ? 11.4 : isElder ? 8.8 : 10.2;

  // Crisp sclera with soft top shadow
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.clip();

  // Soft cool upper-lid shadow inside sclera
  ctx.fillStyle = 'rgba(148, 163, 184, 0.24)';
  ctx.fillRect(ex - rx - 2, ey - ry - 1, rx * 2 + 4, ry * 0.55);

  // Rich warm dark-brown iris gradient
  const irisR = emotion === 'shocked' ? 3.8 : isChild ? 7.2 : isFemale ? 6.6 : 5.8;
  const irisX = ex + 1.4;
  const irisY = ey + (emotion === 'proud' ? 1.5 : 0.4);
  const irisGrad = ctx.createRadialGradient(irisX, irisY - 2, 1, irisX, irisY, irisR);
  irisGrad.addColorStop(0, '#4E2A14');
  irisGrad.addColorStop(0.65, '#29150B');
  irisGrad.addColorStop(1, '#120A07');
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(irisX, irisY, irisR, 0, Math.PI * 2);
  ctx.fill();

  // Warm lower iris rim glow
  if (emotion !== 'shocked') {
    ctx.fillStyle = 'rgba(217, 119, 6, 0.35)';
    ctx.beginPath();
    ctx.arc(irisX, irisY + irisR * 0.42, irisR * 0.52, 0, Math.PI);
    ctx.fill();
  }

  // Deep pupil
  ctx.fillStyle = '#0F0907';
  ctx.beginPath();
  ctx.arc(irisX, irisY, Math.max(2.2, irisR * 0.46), 0, Math.PI * 2);
  ctx.fill();

  // Dual animated-style specular catchlights
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(irisX - irisR * 0.34, irisY - irisR * 0.36, isChild ? 2.8 : 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(irisX + irisR * 0.36, irisY + irisR * 0.34, 1.3, 0, Math.PI * 2);
  ctx.fill();

  // Expressive eyelid cover for angry or proud
  if (emotion === 'angry') {
    ctx.fillStyle = shadeHex(skinTone, -4);
    ctx.beginPath();
    ctx.moveTo(ex - rx - 3, ey - ry - 3);
    ctx.lineTo(ex + rx + 3, ey - ry - 3);
    ctx.lineTo(ex + rx + 3, ey - ry * (side < 0 ? -0.05 : 0.45));
    ctx.lineTo(ex - rx - 3, ey - ry * (side < 0 ? 0.45 : -0.05));
    ctx.closePath();
    ctx.fill();
  } else if (emotion === 'proud') {
    ctx.fillStyle = shadeHex(skinTone, -4);
    ctx.fillRect(ex - rx - 2, ey - ry - 2, rx * 2 + 4, ry * 0.58);
  }
  ctx.restore();

  // Subtle lower eye contour
  ctx.strokeStyle = 'rgba(42, 27, 22, 0.62)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(ex, ey, rx, ry, 0, Math.PI * 0.12, Math.PI * 0.88);
  ctx.stroke();

  // Bold sculpted upper lash arch (signature 2D studio animation polish)
  ctx.strokeStyle = WARM_INK;
  ctx.lineWidth = isFemale ? 4.8 : 4.2;
  ctx.beginPath();
  if (emotion === 'angry') {
    const innerY = ey - ry * 0.15;
    const outerY = ey - ry * 0.72;
    ctx.moveTo(ex - side * rx, innerY);
    ctx.lineTo(ex + side * (rx + 1.5), outerY);
  } else if (emotion === 'proud') {
    ctx.moveTo(ex - rx - 1, ey - ry * 0.32);
    ctx.lineTo(ex + rx + 1, ey - ry * 0.32);
  } else {
    ctx.ellipse(ex, ey, rx + 0.5, ry + 0.4, 0, Math.PI * 1.04, Math.PI * 1.96);
  }
  ctx.stroke();

  // Graceful sweeping eyelashes for female / fairy characters
  if (isFemale) {
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.moveTo(ex + side * (rx - 1), ey - ry * 0.52);
    ctx.lineTo(ex + side * (rx + 6.5), ey - ry * 0.92);
    ctx.moveTo(ex + side * rx, ey - ry * 0.1);
    ctx.lineTo(ex + side * (rx + 5.5), ey - ry * 0.35);
    ctx.stroke();
  }

  // Delicate double-eyelid crease line above eye
  ctx.strokeStyle = 'rgba(120, 62, 40, 0.34)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(ex, ey - 3.5, rx * 0.82, Math.PI * 1.18, Math.PI * 1.82);
  ctx.stroke();
  ctx.restore();
}

function drawComicEmotionFx(ctx: CanvasRenderingContext2D, emotion: EmotionType, t: number) {
  ctx.save();
  if (emotion === 'angry') {
    // Classic pulsing comic anger vein mark near upper-right temple
    const pulse = 1 + Math.sin(t * 14) * 0.12;
    ctx.translate(42, -36);
    ctx.scale(pulse, pulse);
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (const [dx, dy, sx, sy] of [
      [-4, -4, -1, -1],
      [4, -4, 1, -1],
      [-4, 4, -1, 1],
      [4, 4, 1, 1],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(dx + sx * 8, dy);
      ctx.quadraticCurveTo(dx, dy, dx, dy + sy * 8);
      ctx.stroke();
    }
  } else if (emotion === 'shocked') {
    // Animated translucent blue cartoon sweat drop
    const dropY = -28 + ((t * 18) % 14);
    ctx.translate(48, dropY);
    ctx.fillStyle = '#38BDF8';
    ctx.strokeStyle = '#0369A1';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.quadraticCurveTo(10, 2, 0, 12);
    ctx.quadraticCurveTo(-10, 2, 0, -14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#E0F2FE';
    ctx.beginPath();
    ctx.arc(-2.5, 2, 2.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (emotion === 'proud' || emotion === 'laugh') {
    // Twinkling golden folk sparkles beside head
    const s1 = 8 + Math.sin(t * 7) * 3;
    const s2 = 6 + Math.cos(t * 8) * 2.5;
    drawFourPointStar(ctx, 56, -38, s1, '#FACC15');
    drawFourPointStar(ctx, -56, -24, s2, '#FEF08A');
  }
  ctx.restore();
}

function drawCatGraphic(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  t: number,
  coatColor: string,
  collarColor: string,
  isSpeaking: boolean,
  emotion: EmotionType
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.lineWidth = 4.2;
  ctx.strokeStyle = '#1E1B18';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, 10, 68, 16, 0, 0, Math.PI * 2);
  ctx.fill();

  // Swishing tail
  const tailWag = Math.sin(t * 4.5) * 16;
  ctx.beginPath();
  ctx.moveTo(42, -25);
  ctx.quadraticCurveTo(92, -55 + tailWag, 78, -110 + tailWag);
  ctx.lineWidth = 14;
  ctx.strokeStyle = '#1E1B18';
  ctx.stroke();
  ctx.lineWidth = 8;
  ctx.strokeStyle = coatColor;
  ctx.stroke();
  ctx.lineWidth = 4.2;
  ctx.strokeStyle = '#1E1B18';

  const bounce = isSpeaking ? Math.abs(Math.sin(t * 10)) * 6 : Math.sin(t * 2.4) * 2;
  ctx.translate(0, -bounce);

  // Sitting Cat Body
  ctx.fillStyle = coatColor;
  ctx.beginPath();
  ctx.ellipse(0, -52, 46, 56, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Cream Belly patch
  ctx.fillStyle = '#FEF3C7';
  ctx.beginPath();
  ctx.ellipse(0, -44, 24, 34, 0, 0, Math.PI * 2);
  ctx.fill();

  // Front paws
  ctx.fillStyle = coatColor;
  drawRoundedRect(ctx, -30, -14, 22, 18, 8);
  ctx.fill();
  ctx.stroke();
  drawRoundedRect(ctx, 8, -14, 22, 18, 8);
  ctx.fill();
  ctx.stroke();

  // Red/gold collar
  ctx.fillStyle = collarColor;
  drawRoundedRect(ctx, -34, -104, 68, 13, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#FACC15';
  ctx.beginPath();
  ctx.arc(0, -92, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Head
  ctx.save();
  ctx.translate(0, -138);
  ctx.rotate(isSpeaking ? Math.sin(t * 7) * 0.06 : 0);

  // Ears
  ctx.fillStyle = coatColor;
  ctx.beginPath();
  ctx.moveTo(-38, -22);
  ctx.lineTo(-46, -64);
  ctx.lineTo(-10, -40);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(38, -22);
  ctx.lineTo(46, -64);
  ctx.lineTo(10, -40);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner ears
  ctx.fillStyle = '#FDA4AF';
  ctx.beginPath();
  ctx.moveTo(-34, -28);
  ctx.lineTo(-40, -52);
  ctx.lineTo(-16, -38);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(34, -28);
  ctx.lineTo(40, -52);
  ctx.lineTo(16, -38);
  ctx.closePath();
  ctx.fill();

  // Face
  ctx.fillStyle = coatColor;
  ctx.beginPath();
  ctx.ellipse(0, 0, 44, 38, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Eyes
  const blink = (t % 3.2) > 3.05;
  for (const ex of [-16, 16]) {
    if (blink || emotion === 'laugh') {
      ctx.beginPath();
      ctx.arc(ex, -4, 8, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.ellipse(ex, -4, 9, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.ellipse(ex, -4, 3.5, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Pink nose & whiskers
  ctx.fillStyle = '#FB7185';
  ctx.beginPath();
  ctx.moveTo(-6, 7);
  ctx.lineTo(6, 7);
  ctx.lineTo(0, 14);
  ctx.closePath();
  ctx.fill();

  ctx.lineWidth = 2.5;
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * 20, 6);
    ctx.lineTo(dir * 52, 2);
    ctx.moveTo(dir * 20, 13);
    ctx.lineTo(dir * 52, 16);
    ctx.stroke();
  }
  ctx.lineWidth = 4.2;

  // Mouth (meowing when speaking)
  if (isSpeaking) {
    const open = 4 + Math.abs(Math.sin(t * 15)) * 8;
    ctx.fillStyle = '#991B1B';
    ctx.beginPath();
    ctx.ellipse(0, 21, 9, open, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(-5, 17, 5, 0, Math.PI);
    ctx.arc(5, 17, 5, 0, Math.PI);
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();
}

function drawCoconutCharacter(
  ctx: CanvasRenderingContext2D,
  char: CharacterDNA,
  x: number,
  y: number,
  scale: number,
  t: number,
  isSpeaking: boolean,
  emotion: EmotionType,
  action: ActionType
) {
  ctx.save();
  ctx.translate(x, y);
  const s = scale * (char.heightScale || 1);
  ctx.scale(s, s);
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#1E1B18';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
  ctx.beginPath();
  ctx.ellipse(0, 10, 74, 18, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rolling / bouncing coconut motion
  const roll = action === 'walking' ? Math.sin(t * 7) * 0.25 : Math.sin(t * 2.5) * 0.05;
  const hop = action === 'walking' ? Math.abs(Math.sin(t * 7)) * 18 : isSpeaking ? Math.abs(Math.sin(t * 10)) * 7 : 0;

  ctx.translate(0, -76 - hop);
  ctx.rotate(roll);

  // Cute sprout leaf on top of Sọ Dưa
  ctx.fillStyle = '#16A34A';
  ctx.beginPath();
  ctx.moveTo(0, -68);
  ctx.quadraticCurveTo(-24, -108, -42, -88);
  ctx.quadraticCurveTo(-18, -74, 0, -68);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -68);
  ctx.quadraticCurveTo(28, -112, 44, -84);
  ctx.quadraticCurveTo(18, -72, 0, -68);
  ctx.fill();
  ctx.stroke();

  // Round coconut shell body
  const bodyColor = char.outfitColor && char.outfitColor !== '#6B4226' ? char.outfitColor : '#78350F';
  ctx.fillStyle = bodyColor;
  ctx.beginPath();
  ctx.arc(0, 0, 72, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Coconut fibrous texture lines
  ctx.strokeStyle = 'rgba(30, 27, 24, 0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(-18, -22, 46, 0.4, 1.3);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(24, 18, 42, 2.2, 3.1);
  ctx.stroke();
  ctx.strokeStyle = '#1E1B18';
  ctx.lineWidth = 4.5;

  // Inner warm face patch so eyes/mouth pop clearly
  ctx.fillStyle = '#B45309';
  ctx.beginPath();
  ctx.ellipse(0, 6, 52, 44, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rosy cheeks
  ctx.fillStyle = 'rgba(248, 113, 113, 0.35)';
  ctx.beginPath();
  ctx.arc(-32, 14, 9, 0, Math.PI * 2);
  ctx.arc(32, 14, 9, 0, Math.PI * 2);
  ctx.fill();

  // Eyes
  const blink = (t % 3.1) > 2.95;
  for (const ex of [-20, 20]) {
    if (blink || emotion === 'laugh') {
      ctx.beginPath();
      ctx.arc(ex, -6, 10, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ex, -6, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(ex + 2, -6, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ex + 4, -8, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Mouth
  const mouthOpen = isSpeaking ? 5 + Math.abs(Math.sin(t * 16)) * 12 : emotion === 'laugh' ? 11 : 0;
  if (mouthOpen > 2) {
    ctx.fillStyle = '#991B1B';
    ctx.beginPath();
    ctx.ellipse(0, 24, 15, mouthOpen, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(-14, 22);
    ctx.quadraticCurveTo(0, 34, 14, 22);
    ctx.stroke();
  }

  ctx.restore();
}

function drawDogCharacter(
  ctx: CanvasRenderingContext2D,
  char: CharacterDNA,
  x: number,
  y: number,
  scale: number,
  t: number,
  isSpeaking: boolean,
  emotion: EmotionType
) {
  ctx.save();
  ctx.translate(x, y);
  const s = scale * (char.heightScale || 1);
  ctx.scale(s, s);
  ctx.lineWidth = 4.2;
  ctx.strokeStyle = '#1E1B18';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, 10, 72, 17, 0, 0, Math.PI * 2);
  ctx.fill();

  const fur = char.outfitColor || '#D97706';
  const bounce = isSpeaking ? Math.abs(Math.sin(t * 9)) * 7 : Math.sin(t * 2.5) * 2;

  // Wagging tail
  const wag = Math.sin(t * 10) * 18;
  ctx.beginPath();
  ctx.moveTo(46, -32);
  ctx.quadraticCurveTo(88, -68 + wag, 78, -96 + wag);
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#1E1B18';
  ctx.stroke();
  ctx.lineWidth = 7;
  ctx.strokeStyle = fur;
  ctx.stroke();
  ctx.lineWidth = 4.2;
  ctx.strokeStyle = '#1E1B18';

  ctx.translate(0, -bounce);

  // Body
  ctx.fillStyle = fur;
  ctx.beginPath();
  ctx.ellipse(0, -52, 48, 54, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Collar
  ctx.fillStyle = char.accentColor || '#DC2626';
  drawRoundedRect(ctx, -35, -102, 70, 13, 6);
  ctx.fill();
  ctx.stroke();

  // Head
  ctx.save();
  ctx.translate(0, -138);
  // Floppy ears
  ctx.fillStyle = '#78350F';
  ctx.beginPath();
  ctx.ellipse(-44, -2, 16, 32, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(44, -2, 16, 32, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = fur;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Snout
  ctx.fillStyle = '#FEF3C7';
  ctx.beginPath();
  ctx.ellipse(0, 14, 24, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.ellipse(0, 6, 9, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  for (const ex of [-16, 16]) {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex, -10, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(ex + 1, -10, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  if (isSpeaking || emotion === 'laugh') {
    const open = isSpeaking ? 4 + Math.abs(Math.sin(t * 15)) * 8 : 8;
    ctx.fillStyle = '#991B1B';
    ctx.beginPath();
    ctx.ellipse(0, 22, 9, open, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();
}

function drawFrogCharacter(
  ctx: CanvasRenderingContext2D,
  char: CharacterDNA,
  x: number,
  y: number,
  scale: number,
  t: number,
  isSpeaking: boolean,
  emotion: EmotionType
) {
  ctx.save();
  ctx.translate(x, y);
  const s = scale * (char.heightScale || 1);
  ctx.scale(s, s);
  ctx.lineWidth = 4.2;
  ctx.strokeStyle = '#1E1B18';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, 10, 68, 16, 0, 0, Math.PI * 2);
  ctx.fill();

  const green = '#16A34A';
  const hop = isSpeaking ? Math.abs(Math.sin(t * 8)) * 12 : Math.sin(t * 2.8) * 3;
  ctx.translate(0, -hop);

  // Body
  ctx.fillStyle = green;
  ctx.beginPath();
  ctx.ellipse(0, -56, 54, 48, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Cream belly
  ctx.fillStyle = '#FEF9C3';
  ctx.beginPath();
  ctx.ellipse(0, -48, 36, 32, 0, 0, Math.PI * 2);
  ctx.fill();

  // Head & bulging eyes
  ctx.fillStyle = green;
  ctx.beginPath();
  ctx.ellipse(0, -108, 48, 34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  for (const ex of [-22, 22]) {
    ctx.fillStyle = green;
    ctx.beginPath();
    ctx.arc(ex, -138, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex, -138, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(ex, -138, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wide frog mouth
  if (isSpeaking || emotion === 'laugh') {
    const open = isSpeaking ? 4 + Math.abs(Math.sin(t * 14)) * 9 : 9;
    ctx.fillStyle = '#991B1B';
    ctx.beginPath();
    ctx.ellipse(0, -96, 22, open, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(-26, -98);
    ctx.quadraticCurveTo(0, -86, 26, -98);
    ctx.stroke();
  }

  ctx.restore();
}

function drawSceneProp(
  ctx: CanvasRenderingContext2D,
  prop: ScenePropId,
  t: number,
  customPropSvg?: string,
  centerX = 540,
  isInteracting = false
) {
  if (prop === 'none') return;

  // Soft warm stage spotlight behind story props so they stand out clearly on any AI background
  ctx.save();
  const haloR = isInteracting ? 245 + Math.sin(t * 6) * 14 : 210;
  const haloGrad = ctx.createRadialGradient(centerX, 1020, 24, centerX, 1020, haloR);
  haloGrad.addColorStop(0, isInteracting ? 'rgba(254, 240, 138, 0.36)' : 'rgba(255, 251, 235, 0.24)');
  haloGrad.addColorStop(0.65, 'rgba(254, 243, 199, 0.08)');
  haloGrad.addColorStop(1, 'rgba(254, 243, 199, 0)');
  ctx.fillStyle = haloGrad;
  ctx.beginPath();
  ctx.arc(centerX, 1020, haloR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (prop === 'custom_svg' && customPropSvg) {
    const img = getSvgImage(customPropSvg);
    if (img) {
      ctx.save();
      const bounce = Math.sin(t * (isInteracting ? 5.5 : 2.4)) * (isInteracting ? 9 : 5);
      const scalePulse = isInteracting ? 1.04 + Math.sin(t * 7) * 0.03 : 1.0;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.beginPath();
      ctx.ellipse(centerX, 1142, 146, 26, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(centerX, 975 + bounce);
      ctx.scale(scalePulse, scalePulse);
      ctx.shadowColor = isInteracting ? 'rgba(250, 204, 21, 0.85)' : 'rgba(255, 251, 235, 0.72)';
      ctx.shadowBlur = isInteracting ? 24 : 14;
      ctx.drawImage(img, -185, -185, 370, 370);
      ctx.restore();
    }
    return;
  }

  ctx.save();
  // Shift legacy props that hardcode cx=540 so they cleanly honor dynamic centerX positioning
  const usesOwnCenterX =
    prop === 'stone_well' ||
    prop === 'well_goby_fish' ||
    prop === 'gold_bag' ||
    prop === 'magic_axe' ||
    prop === 'bamboo_tree' ||
    prop === 'rice_mortar' ||
    prop === 'royal_shoe' ||
    prop === 'fishing_basket';
  if (!usesOwnCenterX && centerX !== 540) {
    ctx.translate(centerX - 540, 0);
  }
  ctx.lineWidth = 4.8;
  ctx.strokeStyle = '#1E1B18';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.shadowColor = isInteracting ? 'rgba(250, 204, 21, 0.65)' : 'rgba(255, 251, 235, 0.35)';
  ctx.shadowBlur = isInteracting ? 18 : 8;

  if (prop === 'elephant') {
    const cx = 540;
    const cy = 920;
    const breathe = Math.sin(t * 2.2) * 5;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 185, 220, 36, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#7C8594';
    for (const lx of [-130, -55, 65, 130]) {
      drawRoundedRect(ctx, cx + lx - 26, cy + 60, 52, 125, 18);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#8E97A6';
    ctx.beginPath();
    ctx.ellipse(cx, cy + breathe, 195, 130, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx - 150, cy - 35 + breathe, 85, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const earFlap = Math.sin(t * 3.1) * 0.12;
    ctx.save();
    ctx.translate(cx - 105, cy - 45 + breathe);
    ctx.rotate(earFlap);
    ctx.fillStyle = '#9BA4B3';
    ctx.beginPath();
    ctx.ellipse(32, 10, 48, 72, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    const swing = Math.sin(t * 2.8) * 16;
    ctx.fillStyle = '#8E97A6';
    ctx.beginPath();
    ctx.moveTo(cx - 215, cy - 25 + breathe);
    ctx.quadraticCurveTo(cx - 275 + swing, cy + 50, cx - 235 + swing, cy + 125);
    ctx.lineTo(cx - 200 + swing, cy + 120);
    ctx.quadraticCurveTo(cx - 235 + swing, cy + 50, cx - 185, cy - 5 + breathe);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFFBEB';
    ctx.beginPath();
    ctx.moveTo(cx - 185, cy + 10 + breathe);
    ctx.quadraticCurveTo(cx - 245, cy + 45, cx - 255, cy + 15);
    ctx.quadraticCurveTo(cx - 220, cy + 20, cx - 180, cy - 5 + breathe);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#1E1B18';
    ctx.beginPath();
    ctx.arc(cx - 180, cy - 55 + breathe, 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx + 188, cy - 20 + breathe);
    ctx.quadraticCurveTo(cx + 230, cy + 30, cx + 218, cy + 80);
    ctx.stroke();
  } else if (prop === 'pig') {
    const cx = 540;
    const cy = 1045;
    const bounce = Math.abs(Math.sin(t * 4)) * 8;
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 75, 110, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#F9A8D4';
    for (const lx of [-55, -20, 25, 58]) {
      drawRoundedRect(ctx, cx + lx - 10, cy + 25 - bounce, 20, 48, 8);
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(cx, cy - bounce, 95, 62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F472B6';
    ctx.beginPath();
    ctx.ellipse(cx - 88, cy - 6 - bounce, 24, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F9A8D4';
    ctx.beginPath();
    ctx.moveTo(cx - 58, cy - 45 - bounce);
    ctx.lineTo(cx - 72, cy - 75 - bounce);
    ctx.lineTo(cx - 34, cy - 54 - bounce);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#1E1B18';
    ctx.beginPath();
    ctx.arc(cx - 60, cy - 24 - bounce, 6, 0, Math.PI * 2);
    ctx.fill();
  } else if (prop === 'rooster') {
    const cx = 540;
    const cy = 1030;
    const hop = Math.abs(Math.sin(t * 5)) * 10;
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 80, 62, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#D97706';
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy + 35 - hop);
    ctx.lineTo(cx - 14, cy + 75 - hop);
    ctx.moveTo(cx + 12, cy + 35 - hop);
    ctx.lineTo(cx + 14, cy + 75 - hop);
    ctx.stroke();
    ctx.strokeStyle = '#1E1B18';

    ctx.fillStyle = '#047857';
    ctx.beginPath();
    ctx.ellipse(cx + 55, cy - 22 - hop, 36, 16, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 5 - hop, 52, 38, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.arc(cx - 42, cy - 52 - hop, 14, 0, Math.PI * 2);
    ctx.arc(cx - 28, cy - 54 - hop, 12, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FEF3C7';
    ctx.beginPath();
    ctx.arc(cx - 38, cy - 30 - hop, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F97316';
    ctx.beginPath();
    ctx.moveTo(cx - 60, cy - 34 - hop);
    ctx.lineTo(cx - 82, cy - 26 - hop);
    ctx.lineTo(cx - 58, cy - 20 - hop);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (prop === 'cat') {
    drawCatGraphic(ctx, 540, 1085, 1.05, t, '#F59E0B', '#DC2626', false, 'funny');
  } else if (prop === 'coconut_shell') {
    const cx = 540;
    const cy = 1045;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 48, 65, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#78350F';
    ctx.beginPath();
    ctx.arc(cx, cy, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#16A34A';
    ctx.beginPath();
    ctx.ellipse(cx - 12, cy - 60, 16, 8, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (prop === 'royal_feast') {
    const cx = 540;
    const cy = 1070;
    ctx.fillStyle = '#D97706';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 130, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Bowls of feast
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.arc(cx - 48, cy - 12, 30, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.arc(cx + 38, cy - 14, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (prop === 'bamboo_flute') {
    const cx = 540;
    const cy = 920;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.2);
    ctx.fillStyle = '#EAB308';
    drawRoundedRect(ctx, -120, -14, 240, 28, 12);
    ctx.fill();
    ctx.stroke();
    for (const fx of [-60, -25, 10, 45, 80]) {
      ctx.fillStyle = '#1E1B18';
      ctx.beginPath();
      ctx.arc(fx, 0, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (prop === 'magic_carambola') {
    const cx = 540;
    const cy = 950;
    ctx.fillStyle = '#78350F';
    drawRoundedRect(ctx, cx - 22, cy - 60, 44, 180, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#16A34A';
    ctx.beginPath();
    ctx.arc(cx, cy - 110, 108, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FACC15';
    for (const [fx, fy] of [[-42, -130], [34, -145], [0, -80], [52, -92]]) {
      ctx.beginPath();
      ctx.arc(cx + fx, cy + fy, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (prop === 'ox_cart') {
    const cx = 540;
    const cy = 990;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 100, 150, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#374151';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 130, 82, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx - 118, cy - 28, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Curved buffalo horns
    ctx.strokeStyle = '#FEF3C7';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(cx - 125, cy - 70, 48, Math.PI * 0.1, Math.PI * 0.9, true);
    ctx.stroke();
  } else if (prop === 'painting_scroll') {
    const cx = 540;
    const cy = 740;
    ctx.fillStyle = '#FEF3C7';
    drawRoundedRect(ctx, cx - 130, cy - 140, 260, 280, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#78350F';
    drawRoundedRect(ctx, cx - 150, cy - 152, 300, 24, 10);
    ctx.fill();
    ctx.stroke();
    drawRoundedRect(ctx, cx - 150, cy + 128, 300, 24, 10);
    ctx.fill();
    ctx.stroke();
    // Squiggle worm drawing
    ctx.beginPath();
    ctx.moveTo(cx - 60, cy - 40);
    ctx.bezierCurveTo(cx - 10, cy - 90, cx + 20, cy + 30, cx + 65, cy - 10);
    ctx.stroke();
  } else if (prop === 'wooden_sign') {
    const cx = 540;
    const cy = 620;
    const sway = Math.sin(t * 2) * 0.03;
    ctx.save();
    ctx.translate(cx, cy - 120);
    ctx.rotate(sway);
    ctx.beginPath();
    ctx.moveTo(-120, 0);
    ctx.lineTo(-120, 60);
    ctx.moveTo(120, 0);
    ctx.lineTo(120, 60);
    ctx.stroke();
    ctx.fillStyle = '#B45309';
    drawRoundedRect(ctx, -180, 56, 360, 128, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FEF3C7';
    ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Ở ĐÂY CÓ BÁN', 0, 112);
    ctx.fillText('CÁ TƯƠI', 0, 156);
    ctx.restore();
  } else if (prop === 'tea_set') {
    const cx = 540;
    const cy = 1060;
    ctx.fillStyle = '#92400E';
    drawRoundedRect(ctx, cx - 105, cy, 210, 22, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#E5E7EB';
    ctx.beginPath();
    ctx.arc(cx - 25, cy - 24, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#D1D5DB';
    drawRoundedRect(ctx, cx + 28, cy - 22, 26, 22, 6);
    ctx.fill();
    ctx.stroke();
  } else if (prop === 'gold_bowl') {
    const cx = 540;
    const cy = 1045;
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(cx, cy, 48, 0, Math.PI, false);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (prop === 'stone_well' || prop === 'well_goby_fish') {
    const cx = centerX;
    const cy = 1045;
    const hasFish = prop === 'well_goby_fish';

    // Ground shadow & mossy grass base
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 78, 138, 26, 0, 0, Math.PI * 2);
    ctx.fill();

    // Wooden well arch / bucket pulley posts behind the rim
    ctx.fillStyle = '#78350F';
    drawRoundedRect(ctx, cx - 104, cy - 175, 16, 155, 6);
    ctx.fill();
    ctx.stroke();
    drawRoundedRect(ctx, cx + 88, cy - 175, 16, 155, 6);
    ctx.fill();
    ctx.stroke();
    // Crossbar & hanging rope
    ctx.fillStyle = '#92400E';
    drawRoundedRect(ctx, cx - 116, cy - 188, 232, 18, 7);
    ctx.fill();
    ctx.stroke();
    // Little tiled eaves above crossbar
    ctx.fillStyle = '#9A3412';
    ctx.beginPath();
    ctx.moveTo(cx - 134, cy - 184);
    ctx.lineTo(cx, cy - 232);
    ctx.lineTo(cx + 134, cy - 184);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rope coil on crossbar
    ctx.strokeStyle = '#D97706';
    ctx.lineWidth = 4;
    for (let rx = -14; rx <= 14; rx += 7) {
      ctx.beginPath();
      ctx.moveTo(cx + rx, cy - 190);
      ctx.lineTo(cx + rx, cy - 168);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx + 35, cy - 170);
    ctx.lineTo(cx + 35, cy - 102);
    ctx.stroke();
    ctx.strokeStyle = '#1E1B18';
    ctx.lineWidth = 4.5;

    // Stone/brick cylindrical well body
    const wallGrad = ctx.createLinearGradient(cx - 115, cy - 40, cx + 115, cy + 70);
    wallGrad.addColorStop(0, '#9CA3AF');
    wallGrad.addColorStop(0.55, '#B8BDC7');
    wallGrad.addColorStop(1, '#6B7280');
    ctx.fillStyle = wallGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 112, cy - 45);
    ctx.lineTo(cx - 118, cy + 55);
    ctx.quadraticCurveTo(cx, cy + 92, cx + 118, cy + 55);
    ctx.lineTo(cx + 112, cy - 45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Brick/stone mortar lines & moss patches on the well body
    ctx.save();
    ctx.strokeStyle = 'rgba(30, 27, 24, 0.45)';
    ctx.lineWidth = 2.5;
    for (const rowY of [cy - 10, cy + 20, cy + 48]) {
      ctx.beginPath();
      ctx.moveTo(cx - 110, rowY);
      ctx.quadraticCurveTo(cx, rowY + 24, cx + 110, rowY);
      ctx.stroke();
    }
    for (const [vx, vy] of [
      [-65, cy - 42],
      [0, cy - 35],
      [62, cy - 42],
      [-32, cy - 5],
      [35, cy - 5],
      [-70, cy + 25],
      [4, cy + 28],
      [68, cy + 25],
    ]) {
      ctx.beginPath();
      ctx.moveTo(cx + vx, vy);
      ctx.lineTo(cx + vx, vy + 28);
      ctx.stroke();
    }
    ctx.restore();

    // Moss accents around base & rim
    ctx.fillStyle = '#4D7C0F';
    for (const [mx, my, mr] of [
      [-92, cy + 58, 16],
      [-68, cy + 68, 13],
      [78, cy + 64, 15],
      [98, cy + 54, 12],
      [-86, cy - 34, 10],
    ]) {
      ctx.beginPath();
      ctx.arc(cx + mx, my, mr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Well top stone rim (perspective ring)
    ctx.fillStyle = '#D1D5DB';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 48, 118, 40, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Deep water inside well opening
    const waterGrad = ctx.createRadialGradient(cx, cy - 50, 12, cx, cy - 48, 95);
    waterGrad.addColorStop(0, '#38BDF8');
    waterGrad.addColorStop(0.55, '#0284C7');
    waterGrad.addColorStop(1, '#0C4A6E');
    ctx.fillStyle = waterGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy - 48, 96, 28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Animated concentric water ripples
    ctx.save();
    for (let r = 0; r < 2; r++) {
      const phase = (t * 0.9 + r * 0.5) % 1;
      ctx.strokeStyle = `rgba(224, 242, 254, ${(1 - phase) * 0.85})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(cx, cy - 48, 20 + phase * 65, 6 + phase * 18, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Wooden water bucket resting on the left rim/ground
    ctx.fillStyle = '#B45309';
    drawRoundedRect(ctx, cx - 154, cy + 28, 42, 46, 8);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 154, cy + 44);
    ctx.lineTo(cx - 112, cy + 44);
    ctx.stroke();
    ctx.strokeStyle = '#1E1B18';
    ctx.lineWidth = 4.5;

    if (hasFish) {
      // Lively Cá Bống (striped golden-orange goby fish) jumping/bobbing in the well!
      const jumpCycle = Math.sin(t * 3.4);
      const fishY = cy - 78 - Math.max(-6, jumpCycle * 46);
      const fishX = cx + Math.sin(t * 2.1) * 14;
      const fishTilt = Math.cos(t * 3.4) * 0.24 - 0.18;

      // Water splash droplets & bubbles around fish
      ctx.save();
      ctx.fillStyle = '#E0F2FE';
      ctx.strokeStyle = '#0284C7';
      ctx.lineWidth = 2;
      for (let b = 0; b < 5; b++) {
        const angle = -Math.PI * (0.15 + b * 0.18);
        const dist = 26 + ((t * 45 + b * 17) % 34);
        const bx = cx + Math.cos(angle) * dist;
        const by = cy - 52 + Math.sin(angle) * dist * 0.8;
        ctx.beginPath();
        ctx.arc(bx, by, 4 + (b % 2) * 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      ctx.save();
      ctx.translate(fishX, fishY);
      ctx.rotate(fishTilt);

      // Tail fin (swishing)
      const tailFlick = Math.sin(t * 14) * 6;
      ctx.fillStyle = '#F97316';
      ctx.beginPath();
      ctx.moveTo(32, 0);
      ctx.quadraticCurveTo(56, -24 + tailFlick, 64, -18 + tailFlick);
      ctx.quadraticCurveTo(50, 0, 64, 18 + tailFlick);
      ctx.quadraticCurveTo(56, 24 + tailFlick, 32, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Top dorsal fin
      ctx.fillStyle = '#FB923C';
      ctx.beginPath();
      ctx.moveTo(-14, -22);
      ctx.quadraticCurveTo(4, -42, 22, -16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Chubby golden-orange goby body
      const fishGrad = ctx.createLinearGradient(-44, -24, 34, 24);
      fishGrad.addColorStop(0, '#FDBA74');
      fishGrad.addColorStop(0.5, '#F59E0B');
      fishGrad.addColorStop(1, '#EA580C');
      ctx.fillStyle = fishGrad;
      ctx.beginPath();
      ctx.ellipse(-4, 0, 42, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Belly shimmer
      ctx.fillStyle = '#FEF3C7';
      ctx.beginPath();
      ctx.ellipse(-6, 11, 28, 10, 0, 0, Math.PI);
      ctx.fill();

      // Cute goby stripes
      ctx.strokeStyle = '#9A3412';
      ctx.lineWidth = 4;
      for (const sx of [-6, 8, 21]) {
        ctx.beginPath();
        ctx.moveTo(sx, -16);
        ctx.quadraticCurveTo(sx - 4, 0, sx + 1, 14);
        ctx.stroke();
      }
      ctx.strokeStyle = '#1E1B18';
      ctx.lineWidth = 4;

      // Side pectoral fin
      ctx.fillStyle = '#FDBA74';
      ctx.beginPath();
      ctx.ellipse(2, 8, 13, 8, 0.45 + Math.sin(t * 10) * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Big expressive eye & happy smile
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-25, -5, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(-27, -5, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-29, -7, 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Happy fish lips
      ctx.beginPath();
      ctx.arc(-38, 4, 6, -0.3, Math.PI * 0.75);
      ctx.stroke();

      ctx.restore();
    }
  } else if (prop === 'gold_bag') {
    const cx = centerX;
    const cy = 1048;
    const bounce = Math.sin(t * 2.8) * 4;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 88, 125, 24, 0, 0, Math.PI * 2);
    ctx.fill();

    // Plump cloth "túi ba gang" overflowing with gold ingots & coins
    const bagGrad = ctx.createLinearGradient(cx - 90, cy - 60, cx + 90, cy + 80);
    bagGrad.addColorStop(0, '#D97706');
    bagGrad.addColorStop(0.55, '#B45309');
    bagGrad.addColorStop(1, '#78350F');
    ctx.fillStyle = bagGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 46, cy - 66 + bounce);
    ctx.quadraticCurveTo(cx - 112, cy + 12 + bounce, cx - 86, cy + 72 + bounce);
    ctx.quadraticCurveTo(cx, cy + 98 + bounce, cx + 86, cy + 72 + bounce);
    ctx.quadraticCurveTo(cx + 112, cy + 12 + bounce, cx + 46, cy - 66 + bounce);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Red silk tie sash
    ctx.fillStyle = '#DC2626';
    drawRoundedRect(ctx, cx - 50, cy - 72 + bounce, 100, 20, 8);
    ctx.fill();
    ctx.stroke();

    // Overflowing gold ingots & gleaming coins
    for (const [ox, oy, r] of [
      [-32, -88, 22],
      [6, -98, 25],
      [40, -84, 20],
      [-10, -76, 18],
    ]) {
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.ellipse(cx + ox, cy + oy + bounce, r, r * 0.72, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FEF9C3';
      ctx.beginPath();
      ctx.ellipse(cx + ox - 5, cy + oy - 4 + bounce, r * 0.4, r * 0.25, -0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Animated golden sparkles
    for (let i = 0; i < 4; i++) {
      const ang = t * 2.2 + i * 1.55;
      const sx = cx + Math.cos(ang) * 98;
      const sy = cy - 75 + Math.sin(ang * 1.3) * 32;
      drawFourPointStar(ctx, sx, sy, 12 + Math.sin(t * 6 + i) * 4, '#FEF08A');
    }
  } else if (prop === 'magic_axe') {
    const cx = centerX;
    const cy = 1015;
    const floatY = Math.sin(t * 2.6) * 8;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 125, 118, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crossed Golden Axe & Silver Axe
    for (const [angle, bladeColor, highlight] of [
      [-0.42, '#FACC15', '#FEF9C3'],
      [0.42, '#E2E8F0', '#FFFFFF'],
    ] as const) {
      ctx.save();
      ctx.translate(cx, cy + floatY);
      ctx.rotate(angle);
      // Wooden handle
      ctx.fillStyle = '#92400E';
      drawRoundedRect(ctx, -11, -95, 22, 205, 9);
      ctx.fill();
      ctx.stroke();
      // Gleaming axe blade
      ctx.fillStyle = bladeColor;
      ctx.beginPath();
      ctx.moveTo(8, -88);
      ctx.quadraticCurveTo(86, -112, 92, -48);
      ctx.quadraticCurveTo(84, -8, 8, -28);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = highlight;
      ctx.beginPath();
      ctx.ellipse(54, -64, 18, 8, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    drawFourPointStar(ctx, cx - 72, cy - 86 + floatY, 14, '#FEF08A');
    drawFourPointStar(ctx, cx + 76, cy - 78 + floatY, 12, '#E0F2FE');
  } else if (prop === 'bamboo_tree') {
    const cx = centerX;
    const baseY = 1140;
    const sway = Math.sin(t * 2.1) * 10;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 6, 108, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    // Iconic tall multi-segmented "Cây tre trăm đốt"
    const stalks = [
      { ox: -28, h: 360, tilt: -0.06 },
      { ox: 12, h: 420, tilt: 0.04 },
      { ox: 44, h: 310, tilt: 0.1 },
    ];
    for (const st of stalks) {
      ctx.save();
      ctx.translate(cx + st.ox, baseY);
      ctx.rotate(st.tilt + sway * 0.004);
      const segCount = 7;
      const segH = st.h / segCount;
      for (let i = 0; i < segCount; i++) {
        const yTop = -(i + 1) * segH;
        ctx.fillStyle = i % 2 === 0 ? '#16A34A' : '#22C55E';
        drawRoundedRect(ctx, -13, yTop, 26, segH - 2, 6);
        ctx.fill();
        ctx.stroke();
        // Crisp bamboo node ring
        ctx.fillStyle = '#DCFCE7';
        drawRoundedRect(ctx, -16, yTop - 3, 32, 7, 3);
        ctx.fill();
        ctx.stroke();
      }
      // Swaying bamboo leaves at top
      ctx.fillStyle = '#15803D';
      for (const [lx, ly, rot] of [
        [-28, -st.h + 18, -0.6],
        [28, -st.h + 10, 0.6],
        [-22, -st.h + 62, -0.8],
        [26, -st.h + 56, 0.75],
      ]) {
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(rot + Math.sin(t * 3.5 + lx) * 0.1);
        ctx.beginPath();
        ctx.ellipse(0, 0, 26, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }
  } else if (prop === 'rice_mortar') {
    const cx = centerX;
    const cy = 1068;
    const pound = Math.abs(Math.sin(t * 4.5)) * 22;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 72, 128, 24, 0, 0, Math.PI * 2);
    ctx.fill();

    // Stone rice mortar (Cối đá)
    ctx.fillStyle = '#94A3B8';
    ctx.beginPath();
    ctx.moveTo(cx - 84, cy - 34);
    ctx.lineTo(cx + 84, cy - 34);
    ctx.lineTo(cx + 62, cy + 68);
    ctx.quadraticCurveTo(cx, cy + 82, cx - 62, cy + 68);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Golden unhusked rice mound inside
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 34, 72, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Animated wooden pestle (Chày giã gạo)
    ctx.save();
    ctx.translate(cx + 12, cy - 92 - pound);
    ctx.rotate(0.22);
    ctx.fillStyle = '#92400E';
    drawRoundedRect(ctx, -14, -68, 28, 146, 12);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else if (prop === 'royal_shoe') {
    const cx = centerX;
    const cy = 1045;
    const floatY = Math.sin(t * 2.8) * 6;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 84, 120, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Velvet royal cushion
    ctx.fillStyle = '#991B1B';
    drawRoundedRect(ctx, cx - 105, cy + 16, 210, 62, 26);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FACC15';
    for (const tx of [-102, 102]) {
      ctx.beginPath();
      ctx.arc(cx + tx, cy + 46, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Embroidered golden brocade shoe (Chiếc hài gấm)
    ctx.save();
    ctx.translate(cx, cy - 12 + floatY);
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.moveTo(-78, 16);
    ctx.quadraticCurveTo(-82, -46, -24, -44);
    ctx.quadraticCurveTo(10, -40, 26, -12);
    ctx.quadraticCurveTo(64, -10, 86, -28);
    ctx.quadraticCurveTo(96, 14, 58, 28);
    ctx.lineTo(-68, 28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Golden phoenix embroidery trim
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-64, 12);
    ctx.quadraticCurveTo(0, -14, 72, 2);
    ctx.stroke();
    ctx.strokeStyle = '#1E1B18';
    ctx.lineWidth = 4.8;
    ctx.restore();

    drawFourPointStar(ctx, cx - 64, cy - 58 + floatY, 13, '#FEF08A');
    drawFourPointStar(ctx, cx + 68, cy - 64 + floatY, 11, '#FEF08A');
  } else if (prop === 'fishing_basket') {
    const cx = centerX;
    const cy = 1060;
    const wobble = Math.sin(t * 4.2) * 0.05;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 78, 112, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(wobble);
    // Woven bamboo fish/crab basket (Giỏ tre bắt cua cá)
    ctx.fillStyle = '#D97706';
    ctx.beginPath();
    ctx.moveTo(-58, -56);
    ctx.quadraticCurveTo(-96, 20, -68, 72);
    ctx.quadraticCurveTo(0, 88, 68, 72);
    ctx.quadraticCurveTo(96, 20, 58, -56);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Crisscross bamboo weave lines
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 3.5;
    for (let y = -28; y <= 50; y += 22) {
      ctx.beginPath();
      ctx.moveTo(-72, y);
      ctx.quadraticCurveTo(0, y + 10, 72, y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#1E1B18';
    ctx.lineWidth = 4.8;

    // Basket rim
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.ellipse(0, -56, 62, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cute peeking fish & crab claws!
    const hop = Math.abs(Math.sin(t * 6)) * 12;
    ctx.fillStyle = '#F97316';
    ctx.beginPath();
    ctx.ellipse(-18, -68 - hop, 22, 13, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.ellipse(24, -64 - hop * 0.6, 20, 11, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

function isChildCharacter(char: CharacterDNA): boolean {
  if (char.ageGroup === 'child') return true;
  const text = `${char.name} ${char.role}`.toLowerCase();
  return /(\bcậu bé\b|\bcô bé\b|\bchú bé\b|\bthằng bé\b|\bcon bé\b|\bem bé\b|\bthiếu nhi\b|\bnhóc\b)/.test(text);
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.quadraticCurveTo(0, 0, 0, r);
  ctx.quadraticCurveTo(0, 0, -r, 0);
  ctx.quadraticCurveTo(0, 0, 0, -r);
  ctx.fill();
  ctx.restore();
}

function drawOngButCharacter(
  ctx: CanvasRenderingContext2D,
  char: CharacterDNA,
  x: number,
  y: number,
  scale: number,
  t: number,
  isSpeaking: boolean,
  emotion: EmotionType,
  flipHorizontal = false
) {
  ctx.save();
  ctx.translate(x, y);
  const s = scale * (char.heightScale || 1);
  ctx.scale(flipHorizontal ? -s : s, s);
  ctx.lineWidth = 4.4;
  ctx.strokeStyle = '#1E1B18';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
  ctx.beginPath();
  ctx.ellipse(0, 12, 92, 18, 0, 0, Math.PI * 2);
  ctx.fill();

  const floatY = Math.sin(t * 2.2) * 9;
  ctx.translate(0, -floatY);

  // Warm golden halo behind Ông Bụt
  const haloGrad = ctx.createRadialGradient(0, -255, 20, 0, -255, 118);
  haloGrad.addColorStop(0, 'rgba(253, 224, 71, 0.55)');
  haloGrad.addColorStop(0.65, 'rgba(251, 191, 36, 0.22)');
  haloGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = haloGrad;
  ctx.beginPath();
  ctx.arc(0, -255, 118, 0, Math.PI * 2);
  ctx.fill();

  // Golden ring halo outline
  ctx.save();
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(0, -275, 76, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Fluffy auspicious cloud under feet
  ctx.fillStyle = '#FFFBEB';
  ctx.beginPath();
  ctx.arc(-52, -16, 26, 0, Math.PI * 2);
  ctx.arc(-20, -26, 34, 0, Math.PI * 2);
  ctx.arc(20, -26, 34, 0, Math.PI * 2);
  ctx.arc(54, -16, 26, 0, Math.PI * 2);
  ctx.arc(0, -10, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Flowing Daoist robe (Áo đạo bào tiên ông)
  const robeColor = char.outfitColor && char.outfitColor !== '#6B4226' ? char.outfitColor : '#FEF3C7';
  const trimColor = char.accentColor || '#D97706';
  ctx.fillStyle = robeColor;
  ctx.beginPath();
  ctx.moveTo(-48, -225);
  ctx.lineTo(48, -225);
  ctx.lineTo(74, -42);
  ctx.quadraticCurveTo(0, -24, -74, -42);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Robe V-collar & golden sash
  ctx.fillStyle = trimColor;
  ctx.beginPath();
  ctx.moveTo(-26, -225);
  ctx.lineTo(0, -172);
  ctx.lineTo(26, -225);
  ctx.lineTo(14, -225);
  ctx.lineTo(0, -190);
  ctx.lineTo(-14, -225);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  drawRoundedRect(ctx, -50, -148, 100, 18, 7);
  ctx.fill();
  ctx.stroke();

  // Wide sleeves & arms
  const wave = isSpeaking ? Math.sin(t * 6) * 0.14 : Math.sin(t * 1.8) * 0.05;
  ctx.save();
  ctx.translate(-48, -208);
  ctx.rotate(0.18 + wave);
  ctx.fillStyle = robeColor;
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.lineTo(14, 0);
  ctx.lineTo(24, 86);
  ctx.lineTo(-22, 86);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = char.skinTone || '#F3CFB0';
  ctx.beginPath();
  ctx.arc(0, 92, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Right arm holding Phất trần (Horsetail whisk)
  ctx.save();
  ctx.translate(48, -208);
  ctx.rotate(-0.35 - wave);
  ctx.fillStyle = robeColor;
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.lineTo(14, 0);
  ctx.lineTo(22, 86);
  ctx.lineTo(-24, 86);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = char.skinTone || '#F3CFB0';
  ctx.beginPath();
  ctx.arc(0, 92, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Phất trần handle + flowing white hair
  ctx.fillStyle = '#92400E';
  drawRoundedRect(ctx, -4, 42, 9, 64, 4);
  ctx.fill();
  ctx.stroke();
  const whiskSway = Math.sin(t * 4) * 10;
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.moveTo(0, 44);
  ctx.quadraticCurveTo(-24, 2 + whiskSway * 0.4, -14 + whiskSway, -38);
  ctx.quadraticCurveTo(4, -22, 20 + whiskSway, -34);
  ctx.quadraticCurveTo(26, 8 + whiskSway * 0.4, 0, 44);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Head
  ctx.save();
  ctx.translate(0, -276);
  ctx.rotate(isSpeaking ? Math.sin(t * 5) * 0.04 : 0);

  // Ears
  ctx.fillStyle = char.skinTone || '#F3CFB0';
  ctx.beginPath();
  ctx.arc(-50, 6, 13, 0, Math.PI * 2);
  ctx.arc(50, 6, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Silver hair & high sage topknot (Búi tóc tiên ông)
  ctx.fillStyle = '#F1F5F9';
  ctx.beginPath();
  ctx.arc(0, -68, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#F59E0B';
  drawRoundedRect(ctx, -30, -72, 60, 7, 3);
  ctx.fill();
  ctx.stroke();

  // Face
  ctx.fillStyle = char.skinTone || '#F3CFB0';
  ctx.beginPath();
  ctx.arc(0, 0, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Silver hairline
  ctx.fillStyle = '#F1F5F9';
  ctx.beginPath();
  ctx.arc(0, -10, 52, Math.PI * 1.06, Math.PI * 1.94);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Rosy warm cheeks
  ctx.fillStyle = 'rgba(248, 113, 113, 0.25)';
  ctx.beginPath();
  ctx.arc(-28, 10, 10, 0, Math.PI * 2);
  ctx.arc(28, 10, 10, 0, Math.PI * 2);
  ctx.fill();

  // Kind smiling eyes & bushy white eyebrows
  const blink = (t % 3.5) > 3.35;
  for (const ex of [-18, 18]) {
    if (blink || emotion === 'laugh' || emotion === 'funny') {
      ctx.beginPath();
      ctx.arc(ex, -2, 10, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ex, -4, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1E1B18';
      ctx.beginPath();
      ctx.arc(ex + 1, -4, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Long white benevolent eyebrows
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.ellipse(-20, -20, 14, 5, -0.15, 0, Math.PI * 2);
  ctx.ellipse(20, -20, 14, 5, 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Mouth
  const mouthOpen = isSpeaking ? 4 + Math.abs(Math.sin(t * 14)) * 9 : 0;
  if (mouthOpen > 2) {
    ctx.fillStyle = '#991B1B';
    ctx.beginPath();
    ctx.ellipse(0, 22, 12, mouthOpen, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(-12, 21);
    ctx.quadraticCurveTo(0, 30, 12, 21);
    ctx.stroke();
  }

  // Long flowing snowy white beard
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.moveTo(-22, 30);
  ctx.quadraticCurveTo(-28, 86, 0, 122);
  ctx.quadraticCurveTo(28, 86, 22, 30);
  ctx.quadraticCurveTo(0, 42, -22, 30);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // White mustache
  ctx.beginPath();
  ctx.ellipse(-12, 15, 13, 5, -0.25, 0, Math.PI * 2);
  ctx.ellipse(12, 15, 13, 5, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
  ctx.restore();
}

function drawCoTienCharacter(
  ctx: CanvasRenderingContext2D,
  char: CharacterDNA,
  x: number,
  y: number,
  scale: number,
  t: number,
  isSpeaking: boolean,
  emotion: EmotionType,
  flipHorizontal = false
) {
  ctx.save();
  ctx.translate(x, y);
  const s = scale * (char.heightScale || 1);
  ctx.scale(flipHorizontal ? -s : s, s);
  ctx.lineWidth = 4.2;
  ctx.strokeStyle = '#1E1B18';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
  ctx.beginPath();
  ctx.ellipse(0, 12, 82, 16, 0, 0, Math.PI * 2);
  ctx.fill();

  const hoverY = Math.sin(t * 2.5) * 10;
  ctx.translate(0, -hoverY);

  // Soft pastel aura & sparkles
  const aura = ctx.createRadialGradient(0, -190, 20, 0, -190, 130);
  aura.addColorStop(0, 'rgba(244, 114, 182, 0.28)');
  aura.addColorStop(1, 'rgba(244, 114, 182, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, -190, 130, 0, Math.PI * 2);
  ctx.fill();

  drawFourPointStar(ctx, -84, -270 + Math.sin(t * 3) * 8, 11, '#FDE047');
  drawFourPointStar(ctx, 88, -240 + Math.cos(t * 3.4) * 8, 9, '#F9A8D4');
  drawFourPointStar(ctx, -74, -110 + Math.cos(t * 2.8) * 6, 8, '#FDE047');

  // Pink-cream fairy cloud under feet
  ctx.fillStyle = '#FDF2F8';
  ctx.beginPath();
  ctx.arc(-46, -14, 22, 0, Math.PI * 2);
  ctx.arc(-16, -24, 30, 0, Math.PI * 2);
  ctx.arc(18, -24, 30, 0, Math.PI * 2);
  ctx.arc(48, -14, 22, 0, Math.PI * 2);
  ctx.arc(0, -8, 36, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Flowing celestial silk ribbon behind shoulders
  const ribbonWave = Math.sin(t * 3.2) * 14;
  const silkColor = char.accentColor || '#EC4899';
  ctx.strokeStyle = '#1E1B18';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(-42, -210);
  ctx.bezierCurveTo(-110, -240 + ribbonWave, -112, -135 - ribbonWave, -76, -88);
  ctx.moveTo(42, -210);
  ctx.bezierCurveTo(110, -240 - ribbonWave, 112, -135 + ribbonWave, 76, -88);
  ctx.stroke();
  ctx.strokeStyle = silkColor;
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.lineWidth = 4.2;
  ctx.strokeStyle = '#1E1B18';

  // Long flowing back hair
  ctx.fillStyle = '#1E1B18';
  ctx.beginPath();
  ctx.moveTo(-52, -278);
  ctx.quadraticCurveTo(-70, -205, -56, -138);
  ctx.lineTo(56, -138);
  ctx.quadraticCurveTo(70, -205, 52, -278);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Graceful fairy gown (Áo xiêm y lụa xòe mềm)
  const dressColor = char.outfitColor && char.outfitColor !== '#6B4226' ? char.outfitColor : '#FCE7F3';
  ctx.fillStyle = dressColor;
  ctx.beginPath();
  ctx.moveTo(-34, -225);
  ctx.lineTo(34, -225);
  ctx.quadraticCurveTo(24, -172, 26, -158);
  ctx.lineTo(74, -40);
  ctx.quadraticCurveTo(0, -20, -74, -40);
  ctx.lineTo(-26, -158);
  ctx.quadraticCurveTo(-24, -172, -34, -225);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Bodice & waist sash
  ctx.fillStyle = silkColor;
  ctx.beginPath();
  ctx.moveTo(-26, -224);
  ctx.lineTo(26, -224);
  ctx.lineTo(0, -174);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  drawRoundedRect(ctx, -30, -164, 60, 14, 6);
  ctx.fill();
  ctx.stroke();

  // Graceful arms + lotus wand
  const armWave = isSpeaking ? Math.sin(t * 7) * 0.14 : Math.sin(t * 2) * 0.06;
  ctx.save();
  ctx.translate(-34, -210);
  ctx.rotate(0.24 + armWave);
  ctx.fillStyle = dressColor;
  drawRoundedRect(ctx, -12, 0, 24, 78, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = char.skinTone || '#FDE2D2';
  ctx.beginPath();
  ctx.arc(0, 82, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(34, -210);
  ctx.rotate(-0.48 - armWave);
  ctx.fillStyle = dressColor;
  drawRoundedRect(ctx, -12, 0, 24, 78, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = char.skinTone || '#FDE2D2';
  ctx.beginPath();
  ctx.arc(0, 82, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Lotus wand (Cành sen phép)
  ctx.fillStyle = '#15803D';
  drawRoundedRect(ctx, -3, 18, 6, 86, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#F472B6';
  ctx.beginPath();
  ctx.ellipse(0, 10, 16, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  drawFourPointStar(ctx, 0, -14, 12, '#FDE047');
  ctx.restore();

  // Head
  ctx.save();
  ctx.translate(0, -278);
  ctx.rotate(isSpeaking ? Math.sin(t * 6) * 0.04 : 0);

  // Twin fairy loops (Búi tóc tiên nữ)
  ctx.fillStyle = '#1E1B18';
  ctx.beginPath();
  ctx.ellipse(-34, -46, 16, 24, -0.35, 0, Math.PI * 2);
  ctx.ellipse(34, -46, 16, 24, 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Golden floral tiara
  ctx.fillStyle = '#FACC15';
  ctx.beginPath();
  ctx.moveTo(-24, -44);
  ctx.lineTo(0, -64);
  ctx.lineTo(24, -44);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Face
  ctx.fillStyle = char.skinTone || '#FDE2D2';
  ctx.beginPath();
  ctx.arc(0, 0, 48, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Curved feminine bangs
  ctx.fillStyle = '#1E1B18';
  ctx.beginPath();
  ctx.arc(0, -8, 48, Math.PI * 1.05, Math.PI * 1.95);
  ctx.quadraticCurveTo(14, -22, 0, -12);
  ctx.quadraticCurveTo(-14, -22, -46, -12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Rosy cheeks
  ctx.fillStyle = 'rgba(244, 114, 182, 0.32)';
  ctx.beginPath();
  ctx.arc(-26, 10, 9, 0, Math.PI * 2);
  ctx.arc(26, 10, 9, 0, Math.PI * 2);
  ctx.fill();

  // Expressive eyes with curved eyelashes
  const blink = (t % 3.2) > 3.06;
  for (const ex of [-17, 17]) {
    if (blink || emotion === 'laugh') {
      ctx.beginPath();
      ctx.arc(ex, -2, 9, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(ex, -3, 9, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(ex + 1, -3, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ex + 3, -5, 2, 0, Math.PI * 2);
      ctx.fill();
      // Eyelashes
      const dir = ex < 0 ? -1 : 1;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ex + dir * 8, -8);
      ctx.lineTo(ex + dir * 14, -14);
      ctx.moveTo(ex + dir * 9, -3);
      ctx.lineTo(ex + dir * 15, -5);
      ctx.stroke();
      ctx.lineWidth = 4.2;
    }
  }

  // Delicate arched eyebrows
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-26, -18);
  ctx.quadraticCurveTo(-17, -23, -8, -18);
  ctx.moveTo(8, -18);
  ctx.quadraticCurveTo(17, -23, 26, -18);
  ctx.stroke();
  ctx.lineWidth = 4.2;

  // Rosy lips
  const mouthOpen = isSpeaking ? 4 + Math.abs(Math.sin(t * 15)) * 10 : 0;
  if (mouthOpen > 2) {
    ctx.fillStyle = '#BE123C';
    ctx.beginPath();
    ctx.ellipse(0, 22, 11, mouthOpen, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.strokeStyle = '#BE123C';
    ctx.beginPath();
    ctx.moveTo(-10, 21);
    ctx.quadraticCurveTo(0, 28, 10, 21);
    ctx.stroke();
    ctx.strokeStyle = '#1E1B18';
  }

  ctx.restore();
  ctx.restore();
}

export function drawFolkCharacter(
  ctx: CanvasRenderingContext2D,
  char: CharacterDNA,
  x: number,
  y: number,
  scale: number,
  t: number,
  opts: {
    isSpeaking: boolean;
    emotion: EmotionType;
    action: ActionType;
    flipHorizontal?: boolean;
    seedOffset?: number;
  }
) {
  const { isSpeaking, emotion, action, flipHorizontal = false, seedOffset = 0 } = opts;

  if (char.characterForm === 'ong_but') {
    drawOngButCharacter(ctx, char, x, y, scale, t + seedOffset, isSpeaking, emotion, flipHorizontal);
    return;
  }

  if (char.characterForm === 'co_tien') {
    drawCoTienCharacter(ctx, char, x, y, scale, t + seedOffset, isSpeaking, emotion, flipHorizontal);
    return;
  }

  if (char.characterForm === 'coconut_shell') {
    drawCoconutCharacter(ctx, char, x, y, scale, t, isSpeaking, emotion, action);
    return;
  }

  if (char.characterForm === 'animal_cat') {
    ctx.save();
    ctx.translate(x, y);
    if (flipHorizontal) ctx.scale(-1, 1);
    drawCatGraphic(
      ctx,
      0,
      0,
      scale * (char.heightScale || 1) * 1.15,
      t + seedOffset,
      char.outfitColor || '#F59E0B',
      char.accentColor || '#DC2626',
      isSpeaking,
      emotion
    );
    ctx.restore();
    return;
  }

  if (char.characterForm === 'animal_dog') {
    drawDogCharacter(ctx, char, x, y, scale * 1.12, t + seedOffset, isSpeaking, emotion);
    return;
  }

  if (char.characterForm === 'animal_frog') {
    drawFrogCharacter(ctx, char, x, y, scale * 1.15, t + seedOffset, isSpeaking, emotion);
    return;
  }

  // Priority 1: User-generated or uploaded AI transparent character sprite (from reusable Character Library)
  if (char.customSpriteUrl) {
    const spriteDrawable = getCharacterSpriteDrawable(char.customSpriteUrl);
    if (spriteDrawable) {
      ctx.save();
      ctx.translate(x, y);
      const isChild = isChildCharacter(char);
      const effectiveHeight = isChild ? Math.min(char.heightScale || 0.72, 0.76) : char.heightScale || 1;
      const s = scale * effectiveHeight;
      ctx.scale(flipHorizontal ? -s : s, s);

      const isRunning = action === 'running';
      const isCheering = action === 'cheering';
      const isKneeling = action === 'kneeling';
      const isWalkingLike = action === 'walking' || action === 'carrying_load';
      const bounce = isRunning
        ? Math.abs(Math.sin(t * 13 + seedOffset)) * 22
        : isCheering
        ? Math.abs(Math.sin(t * 9 + seedOffset)) * 26
        : isWalkingLike
        ? Math.abs(Math.sin(t * 7 + seedOffset)) * 14
        : isKneeling
        ? -24
        : Math.sin(t * 2.5 + seedOffset) * 4;
      const tilt =
        action === 'bowing'
          ? 0.16
          : isKneeling
          ? 0.2
          : isRunning
          ? 0.12
          : action === 'reaching_prop'
          ? 0.1
          : action === 'swinging_cane' || action === 'fanning'
          ? Math.sin(t * 9 + seedOffset) * 0.08
          : isSpeaking
          ? Math.sin(t * 7 + seedOffset) * 0.03
          : 0;
      const talkStretchY = isSpeaking ? 1 + Math.sin(t * 15) * 0.028 : 1 + Math.sin(t * 2.4) * 0.01;
      const talkSquashX = 1 / Math.sqrt(talkStretchY);

      drawSoftGroundShadow(ctx, 84, 20, 12);
      ctx.translate(emotion === 'laugh' ? Math.sin(t * 18) * 5 : 0, -bounce);
      ctx.rotate(tilt);
      ctx.scale(talkSquashX, talkStretchY);

      const natW = spriteDrawable instanceof HTMLImageElement ? spriteDrawable.naturalWidth : spriteDrawable.width;
      const natH = spriteDrawable instanceof HTMLImageElement ? spriteDrawable.naturalHeight : spriteDrawable.height;
      const targetH = 345;
      const aspect = natW > 0 && natH > 0 ? natW / natH : 0.78;
      const targetW = Math.min(310, Math.max(190, targetH * aspect));
      ctx.drawImage(spriteDrawable, -targetW * 0.5, -targetH + 10, targetW, targetH);

      // Subtle comic emotion FX beside AI sprite head
      ctx.save();
      ctx.translate(0, -targetH + 78);
      drawComicEmotionFx(ctx, emotion, t);
      ctx.restore();

      ctx.restore();
      return;
    }
  }

  if (char.characterForm === 'custom_svg' && char.customSvgMarkup) {
    const svgImg = getSvgImage(char.customSvgMarkup);
    if (svgImg) {
      ctx.save();
      ctx.translate(x, y);
      const isChild = isChildCharacter(char);
      const effectiveHeight = isChild ? Math.min(char.heightScale || 0.72, 0.76) : char.heightScale || 1;
      const s = scale * effectiveHeight;
      ctx.scale(flipHorizontal ? -s : s, s);
      const bounce = action === 'walking' ? Math.abs(Math.sin(t * 7 + seedOffset)) * 12 : Math.sin(t * 2.5) * 4;
      const talkScale = isSpeaking ? 1 + Math.sin(t * 14) * 0.028 : 1;
      drawSoftGroundShadow(ctx, 82, 18, 10);
      ctx.scale(1 / Math.sqrt(talkScale), talkScale);
      ctx.drawImage(svgImg, -115, -315 - bounce, 230, 315);
      ctx.restore();
      return;
    }
  }

  // =========================================================================
  // Mẫu 2 — Chibi Dân Gian Hài Hước (2.2-head cel-shaded animated character)
  // =========================================================================
  const isFemale = char.gender === 'female';
  const isChild = isChildCharacter(char);
  const isElder = char.ageGroup === 'elder';
  const isRich =
    char.outfitStyle === 'quan_ao_phu_ong' ||
    char.outfitStyle === 'trang_nguyen_ao_mao' ||
    char.outfitStyle === 'ao_dai_khan_dong';
  const isPlump = char.outfitStyle === 'quan_ao_phu_ong';
  const skinTone = char.skinTone || (isFemale || isChild ? '#FDE1CC' : '#F3C7A2');
  const skinLight = shadeHex(skinTone, 10);
  const skinShadow = shadeHex(skinTone, -14);
  const outfitBase = char.outfitColor || '#7C4A2D';
  const outfitLight = shadeHex(outfitBase, 16);
  const outfitShadow = shadeHex(outfitBase, -20);
  const accentBase = char.accentColor || '#D97706';
  const accentLight = shadeHex(accentBase, 16);
  const accentShadow = shadeHex(accentBase, -18);
  const hairColor = isElder ? '#E2E8F0' : '#3B2317';
  const hairDark = isElder ? '#94A3B8' : '#24140D';
  const effectiveHeight = isChild ? Math.min(char.heightScale || 0.74, 0.78) : char.heightScale || 1;

  const drawThoMedallion = (
    c: CanvasRenderingContext2D,
    mx: number,
    my: number,
    r: number,
    strokeCol: string
  ) => {
    c.save();
    c.translate(mx, my);
    c.strokeStyle = strokeCol;
    c.lineWidth = Math.max(1.5, r * 0.14);
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.stroke();
    c.beginPath();
    c.arc(0, 0, r * 0.62, 0, Math.PI * 2);
    c.stroke();
    c.beginPath();
    c.moveTo(-r * 0.55, 0);
    c.lineTo(r * 0.55, 0);
    c.moveTo(0, -r * 0.55);
    c.lineTo(0, r * 0.55);
    c.stroke();
    c.restore();
  };

  ctx.save();
  ctx.translate(x, y);
  const s = scale * effectiveHeight;
  ctx.scale(flipHorizontal ? -s : s, s);

  // Resolve effective action when using_prop is selected so it automatically matches char.prop
  const effectiveAction: ActionType =
    action === 'using_prop'
      ? char.prop === 'paper_fan'
        ? 'fanning'
        : char.prop === 'bamboo_cane'
        ? 'swinging_cane'
        : char.prop === 'scroll'
        ? 'reading_scroll'
        : char.prop === 'water_pipe'
        ? 'smoking_pipe'
        : char.prop === 'coin_pouch'
        ? 'counting_coins'
        : char.prop === 'carrying_pole'
        ? 'carrying_load'
        : char.prop === 'paint_brush'
        ? 'painting'
        : 'reaching_prop'
      : action;

  // Ensure action-specific props are visibly held during that line even if char.prop defaults to 'none'
  const activeHeldProp =
    effectiveAction === 'fanning'
      ? 'paper_fan'
      : effectiveAction === 'swinging_cane'
      ? 'bamboo_cane'
      : effectiveAction === 'reading_scroll'
      ? 'scroll'
      : effectiveAction === 'smoking_pipe'
      ? 'water_pipe'
      : effectiveAction === 'counting_coins'
      ? 'coin_pouch'
      : effectiveAction === 'carrying_load'
      ? 'carrying_pole'
      : effectiveAction === 'painting'
      ? 'paint_brush'
      : char.prop;

  const isRunning = effectiveAction === 'running';
  const isWalkingLike = effectiveAction === 'walking' || effectiveAction === 'carrying_load';
  const isKneeling = effectiveAction === 'kneeling';
  const isCheering = effectiveAction === 'cheering';
  const isReaching = effectiveAction === 'reaching_prop';

  // Soft grounded studio shadow
  drawSoftGroundShadow(ctx, isPlump ? 90 : isFemale ? 76 : 82, 19, 12);

  // Cartoon speed wind streaks behind character when running
  if (isRunning) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const sy = -205 + i * 52;
      const sx = -86 - ((t * 180 + i * 32) % 45);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - 44, sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  const walkBounce = isRunning
    ? Math.abs(Math.sin(t * 14 + seedOffset)) * 20
    : isCheering
    ? Math.abs(Math.sin(t * 9 + seedOffset)) * 22
    : isWalkingLike
    ? Math.abs(Math.sin(t * 7 + seedOffset)) * 13
    : isKneeling
    ? -26
    : Math.sin(t * 2.5 + seedOffset) * 3;
  const laughShake = effectiveAction === 'laughing' || emotion === 'laugh' ? Math.sin(t * 18) * 4.5 : 0;
  const reachShiftX = isReaching ? 16 + Math.sin(t * 6) * 5 : 0;
  const bowTilt =
    effectiveAction === 'bowing'
      ? 0.16
      : isKneeling
      ? 0.22
      : isRunning
      ? 0.13
      : isReaching
      ? 0.11
      : effectiveAction === 'swinging_cane'
      ? Math.sin(t * 9) * 0.08
      : 0;

  ctx.translate(laughShake + reachShiftX, -walkBounce);
  ctx.rotate(bowTilt);

  ctx.lineWidth = 4.2;
  ctx.strokeStyle = WARM_INK;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Cute Chibi Shoes & Tapered Traditional Trousers
  const stride = isRunning
    ? Math.sin(t * 14 + seedOffset) * 26
    : isWalkingLike
    ? Math.sin(t * 7 + seedOffset) * 16
    : 0;
  const shoeY = isKneeling ? -14 : -4;
  drawFolkShoe(ctx, -26 + stride, shoeY, -1, isFemale, isRich);
  drawFolkShoe(ctx, 26 - stride, shoeY, 1, isFemale, isRich);

  const pantsBase =
    char.outfitStyle === 'ao_nau_nong_dan'
      ? '#5C3A21'
      : char.outfitStyle === 'co_tam_ao_yem'
      ? '#1E293B'
      : '#F5F0E6';
  const pantsGrad = ctx.createLinearGradient(-40, -68, 40, -8);
  pantsGrad.addColorStop(0, shadeHex(pantsBase, 8));
  pantsGrad.addColorStop(1, shadeHex(pantsBase, -14));
  ctx.fillStyle = pantsGrad;
  const legTopY = isKneeling ? -58 : -64;
  const legBotY = isKneeling ? -18 : -10;
  for (const dir of [-1, 1]) {
    const lx = dir * 22 + (dir < 0 ? stride * 0.4 : -stride * 0.4);
    ctx.beginPath();
    ctx.moveTo(lx - 15, legTopY);
    ctx.lineTo(lx + 15, legTopY);
    ctx.lineTo(lx + 18, legBotY);
    ctx.quadraticCurveTo(lx, legBotY + 5, lx - 18, legBotY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Carrying pole (đòn gánh & 2 quang gánh) behind shoulders when carrying_load
  if (activeHeldProp === 'carrying_pole' && effectiveAction === 'carrying_load') {
    const poleBob = Math.sin(t * 7 + seedOffset) * 0.06;
    ctx.save();
    ctx.translate(0, -188);
    ctx.rotate(poleBob);
    ctx.fillStyle = '#CA8A04';
    drawRoundedRect(ctx, -138, -8, 276, 14, 6);
    ctx.fill();
    ctx.stroke();
    for (const bx of [-116, 116]) {
      const sway = Math.sin(t * 7 + seedOffset + (bx > 0 ? 0.5 : 0)) * 7;
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(bx, 6);
      ctx.lineTo(bx - 20 + sway, 90);
      ctx.moveTo(bx, 6);
      ctx.lineTo(bx + 20 + sway, 90);
      ctx.stroke();
      ctx.strokeStyle = WARM_INK;
      ctx.lineWidth = 4.0;
      ctx.fillStyle = '#D97706';
      ctx.beginPath();
      ctx.moveTo(bx - 26 + sway, 88);
      ctx.lineTo(bx + 26 + sway, 88);
      ctx.quadraticCurveTo(bx + 18 + sway, 124, bx + sway, 126);
      ctx.quadraticCurveTo(bx - 18 + sway, 124, bx - 26 + sway, 88);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Optional conical Nón Lá slung gracefully behind Cô Tấm / female back (Mẫu 2 iconic touch!)
  if (isFemale && char.hatStyle === 'non_la') {
    ctx.save();
    ctx.translate(0, -196);
    const nonGrad = ctx.createRadialGradient(-12, -14, 14, 0, 0, 86);
    nonGrad.addColorStop(0, '#FEF9C3');
    nonGrad.addColorStop(0.55, '#FACC15');
    nonGrad.addColorStop(1, '#B45309');
    ctx.fillStyle = nonGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 84, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Woven radial bamboo spokes + concentric ribs
    ctx.strokeStyle = 'rgba(120, 53, 15, 0.36)';
    ctx.lineWidth = 2;
    for (let a = 0; a < 12; a++) {
      const ang = (a * Math.PI) / 6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(ang) * 82, Math.sin(ang) * 82);
      ctx.stroke();
    }
    for (const r of [28, 48, 68]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = WARM_INK;
    ctx.lineWidth = 4.2;
    ctx.restore();
  }

  // Back flowing hair for adult female characters (compact when slung Nón Lá is worn so the hat shines!)
  if (isFemale && !isElder && !isChild && char.hatStyle !== 'non_la') {
    const hairSway = Math.sin(t * 2.5 + seedOffset) * 3;
    ctx.fillStyle = hairColor;
    ctx.beginPath();
    ctx.moveTo(-48, -245);
    ctx.quadraticCurveTo(-64, -185, -50 + hairSway, -138);
    ctx.quadraticCurveTo(0, -126, 50 + hairSway, -138);
    ctx.quadraticCurveTo(64, -185, 48, -245);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  const isLongRobe =
    isFemale ||
    char.outfitStyle === 'ao_dai_khan_dong' ||
    char.outfitStyle === 'quan_ao_phu_ong' ||
    char.outfitStyle === 'ao_tu_than_yem' ||
    char.outfitStyle === 'thay_boi_kinh_den' ||
    char.outfitStyle === 'trang_nguyen_ao_mao' ||
    char.outfitStyle === 'co_tam_ao_yem';

  // Compact Chibi Torso & Cel-Shaded Vietnamese Folk Costume
  const torsoW = isPlump ? 56 : isFemale ? 35 : 44;
  const hemW = isPlump ? 74 : isFemale ? 76 : isLongRobe ? 60 : 50;
  const torsoTop = -194;
  const hemY = isFemale ? -36 : isLongRobe ? -44 : -76;

  const outfitGrad = ctx.createLinearGradient(-hemW, torsoTop, hemW, hemY);
  outfitGrad.addColorStop(0, outfitLight);
  outfitGrad.addColorStop(0.55, outfitBase);
  outfitGrad.addColorStop(1, outfitShadow);

  ctx.save();
  ctx.fillStyle = outfitGrad;
  ctx.beginPath();
  if (isFemale) {
    // Flared cute Chibi Tứ Thân / Áo Dài silhouette (cinched waist + bell skirt)
    ctx.moveTo(-torsoW, torsoTop);
    ctx.lineTo(torsoW, torsoTop);
    ctx.quadraticCurveTo(24, -150, 26, -138);
    ctx.lineTo(hemW, hemY);
    ctx.quadraticCurveTo(0, hemY + 20, -hemW, hemY);
    ctx.lineTo(-26, -138);
    ctx.quadraticCurveTo(-24, -150, -torsoW, torsoTop);
    ctx.closePath();
  } else if (isPlump) {
    // Jolly rounded Phú Ông brocade robe
    ctx.moveTo(-torsoW, torsoTop);
    ctx.lineTo(torsoW, torsoTop);
    ctx.quadraticCurveTo(hemW + 10, -118, hemW - 4, hemY);
    ctx.quadraticCurveTo(0, hemY + 18, -(hemW - 4), hemY);
    ctx.quadraticCurveTo(-(hemW + 10), -118, -torsoW, torsoTop);
    ctx.closePath();
  } else if (isLongRobe) {
    ctx.moveTo(-torsoW, torsoTop);
    ctx.lineTo(torsoW, torsoTop);
    ctx.lineTo(hemW, hemY);
    ctx.quadraticCurveTo(0, hemY + 14, -hemW, hemY);
    ctx.closePath();
  } else {
    ctx.moveTo(-torsoW, torsoTop);
    ctx.lineTo(torsoW, torsoTop);
    ctx.lineTo(hemW, hemY);
    ctx.quadraticCurveTo(0, hemY + 8, -hemW, hemY);
    ctx.closePath();
  }
  ctx.fill();

  // Clip inside torso for authentic folk motifs, pleats, and cel-shading!
  ctx.save();
  ctx.clip();

  // Directional soft cel-shadow on right side of garment
  ctx.fillStyle = 'rgba(30, 16, 10, 0.14)';
  ctx.fillRect(hemW * 0.25, torsoTop - 4, hemW, hemY - torsoTop + 30);

  // Subtle fabric highlight on left shoulder/chest
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.beginPath();
  ctx.ellipse(-torsoW * 0.45, torsoTop + 34, 18, 42, -0.15, 0, Math.PI * 2);
  ctx.fill();

  if (isFemale || char.outfitStyle === 'ao_tu_than_yem' || char.outfitStyle === 'co_tam_ao_yem') {
    // Layered pleated inner skirt (váy đụp / váy lụa nhiều tầng như Cô Tấm Mẫu 2)
    const skirtColor = char.outfitStyle === 'co_tam_ao_yem' ? '#0F766E' : '#292524';
    ctx.fillStyle = skirtColor;
    ctx.fillRect(-hemW - 4, -132, (hemW + 4) * 2, 120);
    // Decorative contrasting hem trim
    ctx.fillStyle = accentLight;
    ctx.fillRect(-hemW - 4, hemY - 12, (hemW + 4) * 2, 14);
    // Outer flowing Tứ Thân front flaps framing the skirt
    ctx.fillStyle = outfitGrad;
    ctx.beginPath();
    ctx.moveTo(-36, -136);
    ctx.lineTo(-10, -136);
    ctx.lineTo(-22, hemY + 6);
    ctx.lineTo(-hemW, hemY + 4);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(36, -136);
    ctx.lineTo(10, -136);
    ctx.lineTo(22, hemY + 6);
    ctx.lineTo(hemW, hemY + 4);
    ctx.closePath();
    ctx.fill();
    // Pleat shadows on skirt center
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.lineWidth = 2.4;
    for (const px of [-14, 0, 14]) {
      ctx.beginPath();
      ctx.moveTo(px * 0.6, -126);
      ctx.lineTo(px * 1.4, hemY + 6);
      ctx.stroke();
    }
  } else if (
    char.outfitStyle === 'quan_ao_phu_ong' ||
    char.outfitStyle === 'trang_nguyen_ao_mao' ||
    char.outfitStyle === 'ao_dai_khan_dong' ||
    char.outfitStyle === 'thay_boi_kinh_den'
  ) {
    // Authentic repeating Vietnamese circular "Chữ Thọ" brocade medallions (Mẫu 2 signature!)
    const motifColor =
      char.outfitStyle === 'quan_ao_phu_ong' || char.outfitStyle === 'trang_nguyen_ao_mao'
        ? 'rgba(253, 224, 71, 0.72)'
        : 'rgba(255, 255, 255, 0.2)';
    for (const [mx, my] of [
      [-26, -148],
      [26, -148],
      [0, -112],
      [-32, -76],
      [32, -76],
    ]) {
      drawThoMedallion(ctx, mx, my, 13, motifColor);
    }
    // Gold/contrast hem border trim on rich robes
    if (isRich) {
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(-hemW - 4, hemY - 6, (hemW + 4) * 2, 7);
    }
  }
  ctx.restore();
  // Crisp outer torso ink outline
  ctx.stroke();
  ctx.restore();

  // Costume Foreground Details (Collars, Lapels, Yếm Đào, Sashes, Belts)
  if (isFemale || char.outfitStyle === 'ao_tu_than_yem' || char.outfitStyle === 'co_tam_ao_yem') {
    // Silk Yếm Đào bodice
    const yemGrad = ctx.createLinearGradient(0, -194, 0, -138);
    yemGrad.addColorStop(0, accentLight);
    yemGrad.addColorStop(1, accentBase);
    ctx.fillStyle = yemGrad;
    ctx.beginPath();
    ctx.moveTo(-22, -192);
    ctx.lineTo(22, -192);
    ctx.lineTo(15, -138);
    ctx.lineTo(-15, -138);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Flowing colorful silk waist sash + bow with swaying tails (Dải lụa thắt lưng Cô Tấm)
    const ribbonSway = Math.sin(t * 3 + seedOffset) * 5;
    ctx.fillStyle = '#14B8A6';
    drawRoundedRect(ctx, -31, -142, 62, 14, 6);
    ctx.fill();
    ctx.stroke();
    // Hanging ribbon tails
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.moveTo(-4, -130);
    ctx.quadraticCurveTo(-18 + ribbonSway, -96, -12 + ribbonSway, -68);
    ctx.lineTo(-2 + ribbonSway, -72);
    ctx.quadraticCurveTo(-4 + ribbonSway * 0.5, -98, 2, -130);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#14B8A6';
    ctx.beginPath();
    ctx.moveTo(4, -130);
    ctx.quadraticCurveTo(18 + ribbonSway, -96, 14 + ribbonSway, -72);
    ctx.lineTo(4 + ribbonSway, -76);
    ctx.quadraticCurveTo(6 + ribbonSway * 0.5, -98, -2, -130);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Center bow knot
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(0, -135, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (
    char.outfitStyle === 'quan_ao_phu_ong' ||
    char.outfitStyle === 'trang_nguyen_ao_mao' ||
    char.outfitStyle === 'ao_dai_khan_dong' ||
    char.outfitStyle === 'thay_boi_kinh_den'
  ) {
    // Traditional Vietnamese diagonal Ngũ Thân lapel + standing collar + knot buttons
    ctx.strokeStyle =
      char.outfitStyle === 'quan_ao_phu_ong' || char.outfitStyle === 'trang_nguyen_ao_mao'
        ? '#FACC15'
        : WARM_INK;
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(-18, -193);
    ctx.quadraticCurveTo(10, -186, 36, -162);
    ctx.lineTo(44, hemY + 6);
    ctx.stroke();

    // Inner standing collar rim
    ctx.fillStyle = '#FFFBEB';
    ctx.strokeStyle = WARM_INK;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-20, -194);
    ctx.quadraticCurveTo(0, -180, 20, -194);
    ctx.lineTo(14, -198);
    ctx.quadraticCurveTo(0, -188, -14, -198);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cloth knot buttons along diagonal lapel
    ctx.fillStyle = isRich ? '#FACC15' : accentBase;
    for (const [bx, by] of [
      [8, -181],
      [25, -170],
      [37, -155],
    ]) {
      ctx.beginPath();
      ctx.arc(bx, by, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Center embroidered chest emblem for Phú Ông / Trạng Nguyên
    if (char.outfitStyle === 'quan_ao_phu_ong' || char.outfitStyle === 'trang_nguyen_ao_mao') {
      ctx.fillStyle = accentShadow;
      ctx.beginPath();
      ctx.arc(0, -142, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawThoMedallion(ctx, 0, -142, 14, '#FDE047');
    }
    ctx.lineWidth = 4.2;
  } else if (char.outfitStyle === 'linh_le_trai') {
    // Guard vest contrast trim + round badge
    ctx.fillStyle = accentBase;
    drawRoundedRect(ctx, -12, -194, 24, 118, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FEF3C7';
    ctx.beginPath();
    ctx.arc(0, -142, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // Rustic Peasant V-collar + tied cloth belt with knot tails (Cậu Bé / Nông dân Mẫu 2)
    ctx.strokeStyle = WARM_INK;
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(-16, -193);
    ctx.lineTo(10, -166);
    ctx.moveTo(16, -193);
    ctx.lineTo(0, -176);
    ctx.stroke();
    ctx.lineWidth = 4.2;
    ctx.fillStyle = accentBase;
    drawRoundedRect(ctx, -46, -112, 92, 14, 6);
    ctx.fill();
    ctx.stroke();
    // Tied cloth knot & hanging tails
    ctx.beginPath();
    ctx.moveTo(-4, -100);
    ctx.lineTo(-14, -76);
    ctx.lineTo(-4, -74);
    ctx.lineTo(2, -100);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4, -100);
    ctx.lineTo(16, -78);
    ctx.lineTo(6, -75);
    ctx.lineTo(-1, -100);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accentLight;
    ctx.beginPath();
    ctx.arc(0, -105, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Left & Right Chibi Arms (curved traditional sleeves + cuffs + sculpted hands + ALL 18 actions!)
  const shoulderX = isPlump ? 52 : isFemale ? 36 : 42;
  const shoulderY = -182;

  const leftArmAngle = isCheering
    ? 2.65 + Math.sin(t * 10 + seedOffset) * 0.18
    : effectiveAction === 'reading_scroll'
    ? -0.78 + Math.sin(t * 3.5) * 0.05
    : isKneeling || effectiveAction === 'bowing'
    ? -0.58
    : effectiveAction === 'carrying_load'
    ? 1.95
    : isRunning
    ? Math.sin(t * 14 + seedOffset) * 0.75
    : effectiveAction === 'pointing'
    ? -0.95 + Math.sin(t * 6) * 0.1
    : effectiveAction === 'counting_coins'
    ? -0.65 + Math.sin(t * 8) * 0.14
    : isSpeaking
    ? -0.25 + Math.sin(t * 7 + seedOffset) * 0.18
    : Math.sin(t * 2 + seedOffset) * 0.08;

  ctx.save();
  ctx.translate(-shoulderX, shoulderY);
  ctx.rotate(leftArmAngle);
  ctx.fillStyle = outfitGrad;
  ctx.beginPath();
  ctx.moveTo(-13, 0);
  ctx.lineTo(13, 0);
  ctx.lineTo(17, 66);
  ctx.quadraticCurveTo(0, 72, -17, 66);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Contrasting silk sleeve cuff
  ctx.fillStyle = isRich ? '#FACC15' : '#FFFBEB';
  drawRoundedRect(ctx, -16, 56, 32, 10, 4);
  ctx.fill();
  ctx.stroke();
  drawFolkHand(ctx, 0, 74, skinTone, -1);
  ctx.restore();

  const rightArmAngle = isCheering
    ? -2.65 - Math.sin(t * 10 + seedOffset) * 0.18
    : effectiveAction === 'fanning'
    ? -1.75 + Math.sin(t * 11 + seedOffset) * 0.34
    : effectiveAction === 'swinging_cane'
    ? -1.45 + Math.sin(t * 10 + seedOffset) * 0.58
    : effectiveAction === 'reading_scroll'
    ? 0.78 - Math.sin(t * 3.5) * 0.05
    : effectiveAction === 'smoking_pipe'
    ? -1.85 + Math.sin(t * 3.2) * 0.16
    : effectiveAction === 'counting_coins'
    ? -1.25 + Math.sin(t * 9) * 0.25
    : effectiveAction === 'painting'
    ? -1.55 + Math.sin(t * 10) * 0.38
    : effectiveAction === 'carrying_load'
    ? -1.95
    : isReaching
    ? -1.48 + Math.sin(t * 6.5) * 0.16
    : isKneeling || effectiveAction === 'bowing'
    ? 0.58
    : isRunning
    ? -Math.sin(t * 14 + seedOffset) * 0.75
    : effectiveAction === 'pointing'
    ? -1.2 + Math.sin(t * 8) * 0.12
    : effectiveAction === 'thinking'
    ? -2.1
    : isSpeaking
    ? -0.35 - Math.sin(t * 7.5 + seedOffset) * 0.22
    : -0.15 + Math.sin(t * 2.2 + seedOffset) * 0.06;

  ctx.save();
  ctx.translate(shoulderX, shoulderY);
  ctx.rotate(rightArmAngle);
  ctx.fillStyle = outfitGrad;
  ctx.beginPath();
  ctx.moveTo(-13, 0);
  ctx.lineTo(13, 0);
  ctx.lineTo(17, 66);
  ctx.quadraticCurveTo(0, 72, -17, 66);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = isRich ? '#FACC15' : '#FFFBEB';
  drawRoundedRect(ctx, -16, 56, 32, 10, 4);
  ctx.fill();
  ctx.stroke();
  drawFolkHand(ctx, 0, 74, skinTone, 1);

  // Interactive reach motion lines at fingertips when reaching_prop
  if (isReaching) {
    ctx.save();
    ctx.strokeStyle = '#FEF08A';
    ctx.lineWidth = 4;
    for (const ang of [-0.4, 0, 0.4]) {
      ctx.beginPath();
      ctx.moveTo(1 + Math.sin(ang) * 22, 92 + Math.cos(ang) * 14);
      ctx.lineTo(1 + Math.sin(ang) * 36, 106 + Math.cos(ang) * 18);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Rich, animated held props synchronized with character action
  if (activeHeldProp === 'bamboo_cane') {
    ctx.fillStyle = '#B45309';
    drawRoundedRect(ctx, -5, 58, 13, 155, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FEF08A';
    for (const ny of [92, 130, 168]) {
      drawRoundedRect(ctx, -7, ny, 17, 5, 2);
      ctx.fill();
      ctx.stroke();
    }
    if (effectiveAction === 'swinging_cane') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(1, 74, 134, 0.85, 1.85);
      ctx.stroke();
      ctx.restore();
    }
  } else if (activeHeldProp === 'paper_fan') {
    const fanFlutter = effectiveAction === 'fanning' ? Math.sin(t * 16) * 0.25 : 0;
    ctx.save();
    ctx.translate(2, 72);
    ctx.rotate(fanFlutter);
    ctx.fillStyle = '#FEF9C3';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 62, -Math.PI * 0.82, -Math.PI * 0.18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#B45309';
    ctx.lineWidth = 2.6;
    for (let r = 0; r < 5; r++) {
      const a = -Math.PI * 0.76 + r * ((Math.PI * 0.52) / 4);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 58, Math.sin(a) * 58);
      ctx.stroke();
    }
    if (effectiveAction === 'fanning') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 3.5;
      for (const bOff of [-16, 8]) {
        ctx.beginPath();
        ctx.arc(bOff, -72, 18, Math.PI * 0.9, Math.PI * 1.65);
        ctx.stroke();
      }
    }
    ctx.restore();
  } else if (activeHeldProp === 'scroll' && effectiveAction !== 'reading_scroll') {
    ctx.fillStyle = '#FEF3C7';
    drawRoundedRect(ctx, -14, 52, 30, 62, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#B45309';
    drawRoundedRect(ctx, -18, 48, 38, 9, 4);
    ctx.fill();
    ctx.stroke();
    drawRoundedRect(ctx, -18, 109, 38, 9, 4);
    ctx.fill();
    ctx.stroke();
  } else if (activeHeldProp === 'water_pipe') {
    ctx.save();
    ctx.translate(2, 74);
    ctx.rotate(effectiveAction === 'smoking_pipe' ? 0.35 : -0.15);
    ctx.fillStyle = '#92400E';
    drawRoundedRect(ctx, -10, -28, 22, 134, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FACC15';
    drawRoundedRect(ctx, -12, -32, 26, 10, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#78350F';
    drawRoundedRect(ctx, 10, 54, 22, 12, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(32, 56, 6, 0, Math.PI * 2);
    ctx.fill();
    if (effectiveAction === 'smoking_pipe') {
      for (let i = 0; i < 3; i++) {
        const phase = (t * 1.4 + i * 0.33) % 1;
        const sx = 32 + Math.sin(t * 4 + i) * 10 + phase * 18;
        const sy = 42 - phase * 92;
        ctx.fillStyle = `rgba(255, 255, 255, ${(1 - phase) * 0.85})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 8 + phase * 14, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  } else if (activeHeldProp === 'coin_pouch') {
    const jingle = effectiveAction === 'counting_coins' ? Math.abs(Math.sin(t * 11)) * 12 : 0;
    ctx.fillStyle = '#EAB308';
    ctx.beginPath();
    ctx.arc(6, 98 - jingle, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#DC2626';
    drawRoundedRect(ctx, -10, 74 - jingle, 32, 9, 4);
    ctx.fill();
    ctx.stroke();
    if (effectiveAction === 'counting_coins') {
      for (let i = 0; i < 3; i++) {
        const p = (t * 2.2 + i * 0.33) % 1;
        const cxCoin = 6 + (i - 1) * 20;
        const cyCoin = 68 - p * 46;
        ctx.fillStyle = `rgba(250, 204, 21, ${1 - p})`;
        ctx.beginPath();
        ctx.arc(cxCoin, cyCoin, 8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (activeHeldProp === 'paint_brush') {
    const strokeWiggle = effectiveAction === 'painting' ? Math.sin(t * 14) * 0.3 : 0;
    ctx.save();
    ctx.translate(0, 72);
    ctx.rotate(strokeWiggle);
    ctx.fillStyle = '#92400E';
    drawRoundedRect(ctx, -5, -24, 10, 72, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.moveTo(-7, 48);
    ctx.lineTo(7, 48);
    ctx.quadraticCurveTo(0, 74, -7, 48);
    ctx.fill();
    ctx.stroke();
    if (effectiveAction === 'painting') {
      drawFourPointStar(ctx, 16, 66, 10, '#FEF08A');
    }
    ctx.restore();
  } else if (activeHeldProp === 'carrying_pole' && effectiveAction !== 'carrying_load') {
    ctx.fillStyle = '#CA8A04';
    drawRoundedRect(ctx, -78, 68, 156, 12, 5);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // Unfurled scroll held with BOTH hands during reading_scroll
  if (effectiveAction === 'reading_scroll') {
    const floatS = Math.sin(t * 4) * 4;
    ctx.save();
    ctx.translate(0, -132 + floatS);
    ctx.fillStyle = '#FEF3C7';
    drawRoundedRect(ctx, -62, -38, 124, 78, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#B45309';
    drawRoundedRect(ctx, -70, -46, 14, 94, 6);
    ctx.fill();
    ctx.stroke();
    drawRoundedRect(ctx, 56, -46, 14, 94, 6);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#991B1B';
    ctx.lineWidth = 3.5;
    for (const ly of [-16, 0, 16]) {
      ctx.beginPath();
      ctx.moveTo(-40, ly);
      ctx.lineTo(40, ly);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Cute Chibi Neck connecting head naturally to shoulders
  ctx.fillStyle = skinShadow;
  drawRoundedRect(ctx, -14, -214, 28, 26, 8);
  ctx.fill();
  ctx.stroke();

  // =========================================================================
  // Adorable Big Chibi Head (Mẫu 2 proportions: chubby cheeks, huge sparkling eyes)
  // =========================================================================
  const headTilt = isSpeaking ? Math.sin(t * 6 + seedOffset) * 0.05 : Math.sin(t * 1.8) * 0.02;
  ctx.save();
  ctx.translate(0, -258);
  const headSize = isChild ? 1.09 : 1.02;
  ctx.scale(headSize, headSize);
  ctx.rotate(headTilt);

  // Hair buns / pigtails behind head (Mẫu 2 iconic silhouettes!)
  if (isFemale && isChild) {
    for (const dir of [-1, 1]) {
      ctx.fillStyle = hairColor;
      ctx.beginPath();
      ctx.ellipse(dir * 58, -28, 18, 26, dir * 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = accentBase;
      ctx.beginPath();
      ctx.arc(dir * 48, -42, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (isFemale && !isElder && char.hatStyle !== 'khan_mo_qua') {
    // High side bun with ribbon tie (giống Cô Tấm Mẫu 2!)
    ctx.fillStyle = hairColor;
    ctx.beginPath();
    ctx.arc(-44, -46, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.moveTo(-54, -36);
    ctx.lineTo(-74, -24);
    ctx.lineTo(-66, -18);
    ctx.lineTo(-50, -30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.arc(-52, -36, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (isFemale && isElder) {
    ctx.fillStyle = hairColor;
    ctx.beginPath();
    ctx.arc(0, -60, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (!isFemale && isElder && char.hatStyle === 'none') {
    ctx.fillStyle = hairColor;
    ctx.beginPath();
    ctx.arc(0, -60, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Detailed Chibi Ears with inner ear curve
  for (const dir of [-1, 1]) {
    ctx.fillStyle = skinTone;
    ctx.beginPath();
    ctx.ellipse(dir * 59, 6, 13, 15, dir * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = skinShadow;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(dir * 58, 7, 6, dir > 0 ? -Math.PI * 0.45 : Math.PI * 0.55, dir > 0 ? Math.PI * 0.45 : Math.PI * 1.45);
    ctx.stroke();
    ctx.strokeStyle = WARM_INK;
    ctx.lineWidth = 4.2;
    if (isFemale && !isChild) {
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(dir * 58, 21, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Sculpted Chibi Face Contour (plump adorable cheeks tapering gently to chin)
  const faceGrad = ctx.createRadialGradient(-16, -18, 12, 0, 4, 68);
  faceGrad.addColorStop(0, skinLight);
  faceGrad.addColorStop(0.7, skinTone);
  faceGrad.addColorStop(1, skinShadow);
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.moveTo(0, -56);
  ctx.bezierCurveTo(44, -56, 62, -26, 60, 8);
  ctx.bezierCurveTo(58, 42, 30, 56, 0, 56);
  ctx.bezierCurveTo(-30, 56, -58, 42, -60, 8);
  ctx.bezierCurveTo(-62, -26, -44, -56, 0, -56);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Warm rosy chibi cheeks + cute diagonal blush marks (///)
  for (const dir of [-1, 1]) {
    const cxBlush = dir * 35;
    const cyBlush = 16;
    const blushGrad = ctx.createRadialGradient(cxBlush, cyBlush, 2, cxBlush, cyBlush, 15);
    blushGrad.addColorStop(0, isFemale || isChild ? 'rgba(244, 114, 182, 0.46)' : 'rgba(239, 68, 68, 0.28)');
    blushGrad.addColorStop(1, 'rgba(244, 114, 182, 0)');
    ctx.fillStyle = blushGrad;
    ctx.beginPath();
    ctx.arc(cxBlush, cyBlush, 15, 0, Math.PI * 2);
    ctx.fill();

    if (isFemale || isChild || isPlump) {
      ctx.strokeStyle = 'rgba(236, 72, 153, 0.45)';
      ctx.lineWidth = 2;
      for (const off of [-5, 0, 5]) {
        ctx.beginPath();
        ctx.moveTo(cxBlush + off - 2, cyBlush + 4);
        ctx.lineTo(cxBlush + off + 2, cyBlush - 3);
        ctx.stroke();
      }
      ctx.strokeStyle = WARM_INK;
      ctx.lineWidth = 4.2;
    }
  }

  // Lush Layered Chibi Hair & Bangs + Glossy Crown Shine Arc
  const hairGrad = ctx.createLinearGradient(0, -64, 0, -4);
  hairGrad.addColorStop(0, shadeHex(hairColor, 14));
  hairGrad.addColorStop(0.6, hairColor);
  hairGrad.addColorStop(1, hairDark);
  ctx.fillStyle = hairGrad;

  if (isFemale) {
    // Soft center-parted bangs framing chibi cheeks (Cô Tấm Mẫu 2)
    ctx.beginPath();
    ctx.moveTo(-58, -4);
    ctx.bezierCurveTo(-64, -44, -36, -62, 0, -60);
    ctx.bezierCurveTo(36, -62, 64, -44, 58, -4);
    ctx.quadraticCurveTo(50, -20, 42, -16);
    ctx.quadraticCurveTo(22, -26, 2, -40);
    ctx.quadraticCurveTo(-22, -26, -42, -16);
    ctx.quadraticCurveTo(-50, -20, -58, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (isChild) {
    // Adorable Chibi Boy "Chỏm tóc" center tuft (Cậu Bé Mẫu 2!)
    ctx.beginPath();
    ctx.moveTo(-18, -52);
    ctx.quadraticCurveTo(-14, -74, 0, -78);
    ctx.quadraticCurveTo(18, -72, 20, -50);
    ctx.quadraticCurveTo(8, -28, 0, -24);
    ctx.quadraticCurveTo(-12, -32, -18, -52);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Neat chibi masculine hairline with curved sideburns
    ctx.beginPath();
    ctx.moveTo(-58, -2);
    ctx.bezierCurveTo(-62, -44, -36, -62, 0, -60);
    ctx.bezierCurveTo(36, -62, 62, -44, 58, -2);
    ctx.lineTo(50, -16);
    ctx.quadraticCurveTo(24, -34, 0, -32);
    ctx.quadraticCurveTo(-24, -34, -50, -16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Glossy Chibi Hair Shine Highlight Arc (when not fully covered by a hat)
  if (char.hatStyle === 'none' || isFemale) {
    ctx.strokeStyle = isElder ? 'rgba(255,255,255,0.75)' : 'rgba(255, 240, 220, 0.34)';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, -16, 42, Math.PI * 1.18, Math.PI * 1.45);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -16, 42, Math.PI * 1.56, Math.PI * 1.78);
    ctx.stroke();
    ctx.strokeStyle = WARM_INK;
    ctx.lineWidth = 4.2;
  }

  // Sparkling Chibi Eyes or Vintage Gold-Rimmed Thầy Bói Sunglasses (Mẫu 2!)
  const blinkCycle = (t + seedOffset) % 3.4;
  const isBlinking = blinkCycle > 3.24;

  if (char.hasDarkGlasses) {
    // Temple arms
    ctx.strokeStyle = '#92400E';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-56, -4);
    ctx.lineTo(-39, -2);
    ctx.moveTo(56, -4);
    ctx.lineTo(39, -2);
    // Curved nose bridge
    ctx.moveTo(-5, -2);
    ctx.quadraticCurveTo(0, -8, 5, -2);
    ctx.stroke();

    for (const gx of [-22, 22]) {
      const lensGrad = ctx.createLinearGradient(gx - 14, -16, gx + 14, 14);
      lensGrad.addColorStop(0, '#44332A');
      lensGrad.addColorStop(0.55, '#1F1815');
      lensGrad.addColorStop(1, '#0F0A08');
      ctx.fillStyle = lensGrad;
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.arc(gx, 0, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Outer dark rim ink
      ctx.strokeStyle = WARM_INK;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      // Crisp diagonal glass reflection shine
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(gx - 9, -8);
      ctx.lineTo(gx - 1, -12);
      ctx.moveTo(gx - 11, -1);
      ctx.lineTo(gx + 4, -10);
      ctx.stroke();
    }
    ctx.strokeStyle = WARM_INK;
    ctx.lineWidth = 4.2;
  } else {
    for (const side of [-1, 1] as const) {
      drawFolkEye(ctx, side * 22, 2, {
        skinTone,
        isFemale,
        isChild,
        isElder,
        isBlinking,
        emotion,
        side,
      });
    }
  }

  // Expressive Eyebrows
  ctx.strokeStyle = isElder ? '#94A3B8' : hairDark;
  ctx.lineWidth = isFemale ? 3.2 : isElder ? 5.2 : 4.4;
  ctx.beginPath();
  if (emotion === 'angry') {
    ctx.moveTo(-34, -22);
    ctx.lineTo(-10, -14);
    ctx.moveTo(34, -22);
    ctx.lineTo(10, -14);
  } else if (emotion === 'shocked') {
    ctx.moveTo(-34, -22);
    ctx.quadraticCurveTo(-22, -32, -10, -22);
    ctx.moveTo(10, -22);
    ctx.quadraticCurveTo(22, -32, 34, -22);
  } else {
    ctx.moveTo(-32, -18);
    ctx.quadraticCurveTo(-21, isFemale ? -25 : -23, -10, -18);
    ctx.moveTo(10, -18);
    ctx.quadraticCurveTo(21, isFemale ? -25 : -23, 32, -18);
  }
  ctx.stroke();
  ctx.lineWidth = 4.2;
  ctx.strokeStyle = WARM_INK;

  // Cute Chibi Button Nose with tiny highlight
  ctx.strokeStyle = shadeHex(skinTone, -28);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 12, isPlump ? 6.5 : 4.2, 0.15, Math.PI * 0.85);
  ctx.stroke();
  ctx.strokeStyle = WARM_INK;
  ctx.lineWidth = 4.2;

  // Expressive Animated Chibi Mouth (with rosy tongue & neat teeth when speaking/laughing)
  const mouthOpen = isSpeaking ? 5 + Math.abs(Math.sin(t * 16)) * 12 : emotion === 'laugh' ? 13 : 0;
  if (mouthOpen > 2) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-15, 22);
    ctx.quadraticCurveTo(0, 21, 15, 22);
    ctx.quadraticCurveTo(14, 24 + mouthOpen * 1.45, 0, 25 + mouthOpen * 1.45);
    ctx.quadraticCurveTo(-14, 24 + mouthOpen * 1.45, -15, 22);
    ctx.closePath();
    ctx.fillStyle = '#881337';
    ctx.fill();
    ctx.save();
    ctx.clip();
    // Cute pink tongue
    ctx.fillStyle = '#FB7185';
    ctx.beginPath();
    ctx.ellipse(0, 26 + mouthOpen * 1.1, 11, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    // Clean upper white teeth bar
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(-12, 21, 24, 5);
    ctx.restore();
    ctx.stroke();
    ctx.restore();
  } else {
    ctx.strokeStyle = isFemale ? '#BE123C' : WARM_INK;
    ctx.lineWidth = isFemale ? 3.4 : 3.8;
    ctx.beginPath();
    if (emotion === 'angry') {
      ctx.moveTo(-12, 31);
      ctx.quadraticCurveTo(0, 23, 12, 31);
    } else if (emotion === 'proud') {
      ctx.moveTo(-10, 28);
      ctx.quadraticCurveTo(4, 33, 14, 24);
    } else {
      ctx.moveTo(-12, 25);
      ctx.quadraticCurveTo(0, 35, 12, 25);
    }
    ctx.stroke();
    ctx.strokeStyle = WARM_INK;
    ctx.lineWidth = 4.2;
  }

  // Sculpted Folk Beards & Curled Mustaches (Mẫu 2 charm — adult/elder males only!)
  if (!isFemale && !isChild) {
    if (char.beardStyle === 'long_elder') {
      const beardGrad = ctx.createLinearGradient(0, 38, 0, 96);
      beardGrad.addColorStop(0, '#F8FAFC');
      beardGrad.addColorStop(1, '#CBD5E1');
      ctx.fillStyle = beardGrad;
      ctx.beginPath();
      ctx.moveTo(-19, 44);
      ctx.quadraticCurveTo(-22, 84, 0, 102);
      ctx.quadraticCurveTo(22, 84, 19, 44);
      ctx.quadraticCurveTo(0, 52, -19, 44);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (char.beardStyle === 'goatee') {
      ctx.fillStyle = isElder ? '#CBD5E1' : hairColor;
      ctx.beginPath();
      ctx.moveTo(-12, 46);
      ctx.quadraticCurveTo(-8, 70, 0, 76);
      ctx.quadraticCurveTo(8, 70, 12, 46);
      ctx.quadraticCurveTo(0, 52, -12, 46);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (char.beardStyle === 'mustache') {
      // Classic curled comic Vietnamese Phú Ông mustache!
      ctx.fillStyle = hairDark;
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(0, 20);
        ctx.quadraticCurveTo(dir * 12, 13, dir * 24, 19);
        ctx.quadraticCurveTo(dir * 28, 16, dir * 25, 11);
        ctx.quadraticCurveTo(dir * 31, 18, dir * 22, 24);
        ctx.quadraticCurveTo(dir * 11, 25, 0, 23);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // =========================================================================
  // Authentic Detailed Vietnamese Chibi Hats (Mẫu 2)
  // =========================================================================
  if (char.hatStyle === 'khan_xep') {
    // Domed pleated brocade Khăn Xếp with Chữ Thọ medallion (Thầy Bói & Phú Ông Mẫu 2!)
    const hatBase = char.accentColor && char.accentColor !== '#D97706' ? char.accentColor : outfitBase;
    const hatGrad = ctx.createLinearGradient(-60, -78, 60, -26);
    hatGrad.addColorStop(0, shadeHex(hatBase, 18));
    hatGrad.addColorStop(0.55, hatBase);
    hatGrad.addColorStop(1, shadeHex(hatBase, -22));

    // Top dome crown
    ctx.fillStyle = shadeHex(hatBase, -10);
    ctx.beginPath();
    ctx.ellipse(0, -68, 30, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Rounded wrapped turban band
    ctx.fillStyle = hatGrad;
    ctx.beginPath();
    ctx.moveTo(-64, -30);
    ctx.quadraticCurveTo(-66, -72, 0, -72);
    ctx.quadraticCurveTo(66, -72, 64, -30);
    ctx.quadraticCurveTo(0, -44, -64, -30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Traditional pleated "Chữ Nhân" cross folds
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-48, -36);
    ctx.quadraticCurveTo(-10, -58, 18, -66);
    ctx.moveTo(48, -36);
    ctx.quadraticCurveTo(10, -58, -18, -66);
    ctx.stroke();

    // Front gold/damask Chữ Thọ medallion on turban
    drawThoMedallion(ctx, 0, -52, 11, isRich ? 'rgba(253, 224, 71, 0.9)' : 'rgba(255, 255, 255, 0.35)');
    ctx.strokeStyle = WARM_INK;
    ctx.lineWidth = 4.2;
  } else if (char.hatStyle === 'non_la' && !isFemale) {
    // Woven conical Nón Lá on head with curved brim, bamboo ribs & red silk strap
    const nonGrad = ctx.createLinearGradient(-105, -24, 95, -105);
    nonGrad.addColorStop(0, '#FEF9C3');
    nonGrad.addColorStop(0.5, '#FACC15');
    nonGrad.addColorStop(1, '#CA8A04');
    ctx.fillStyle = nonGrad;
    ctx.beginPath();
    ctx.moveTo(-106, -24);
    ctx.quadraticCurveTo(-48, -68, 0, -106);
    ctx.quadraticCurveTo(48, -68, 106, -24);
    ctx.quadraticCurveTo(0, -40, -106, -24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Concentric woven bamboo ribs
    ctx.strokeStyle = 'rgba(120, 53, 15, 0.38)';
    ctx.lineWidth = 2.2;
    for (const [ry, halfW] of [
      [-46, 78],
      [-64, 52],
      [-82, 28],
    ]) {
      ctx.beginPath();
      ctx.moveTo(-halfW, ry);
      ctx.quadraticCurveTo(0, ry - 9, halfW, ry);
      ctx.stroke();
    }
    // Red silk chin strap (Quai nón lụa đỏ)
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-42, -26);
    ctx.quadraticCurveTo(-50, 34, 0, 58);
    ctx.quadraticCurveTo(50, 34, 42, -26);
    ctx.stroke();
    ctx.strokeStyle = WARM_INK;
    ctx.lineWidth = 4.2;
  } else if (char.hatStyle === 'mu_canh_chuon') {
    // Ornate Chibi Mũ Cánh Chuồn (Mandarin / Trạng Nguyên hat)
    // Dragonfly wings on left & right
    for (const dir of [-1, 1]) {
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.moveTo(dir * 42, -52);
      ctx.quadraticCurveTo(dir * 86, -68, dir * 102, -52);
      ctx.quadraticCurveTo(dir * 96, -34, dir * 42, -40);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.strokeStyle = WARM_INK;
      ctx.lineWidth = 4.2;
    }
    // Lacquered black hat crown
    const hatGrad = ctx.createLinearGradient(0, -86, 0, -28);
    hatGrad.addColorStop(0, '#334155');
    hatGrad.addColorStop(1, '#0F172A');
    ctx.fillStyle = hatGrad;
    drawRoundedRect(ctx, -48, -78, 96, 48, 16);
    ctx.fill();
    ctx.stroke();
    // Gold front rim & Kim Khánh medallion
    ctx.fillStyle = '#FACC15';
    drawRoundedRect(ctx, -50, -40, 100, 11, 5);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -58, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (char.hatStyle === 'khan_mo_qua') {
    // Folded black silk Khăn Mỏ Quạ with triangular beak peak
    const kmqGrad = ctx.createLinearGradient(0, -68, 0, 6);
    kmqGrad.addColorStop(0, '#3F3A36');
    kmqGrad.addColorStop(1, '#1C1917');
    ctx.fillStyle = kmqGrad;
    ctx.beginPath();
    ctx.moveTo(-64, 4);
    ctx.quadraticCurveTo(-60, -64, 0, -68);
    ctx.quadraticCurveTo(60, -64, 64, 4);
    ctx.quadraticCurveTo(50, -34, 0, -24);
    ctx.quadraticCurveTo(-50, -34, -64, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Animated comic emotion FX beside chibi head
  drawComicEmotionFx(ctx, emotion, t);

  ctx.restore();
  ctx.restore();
}

export function renderCharacterPortrait(
  canvas: HTMLCanvasElement,
  char: CharacterDNA,
  timeSec = 0
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Warm Dong Ho parchment card backdrop with soft spotlight glow
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#FFFDF7');
  grad.addColorStop(1, '#F5EBD8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const glow = ctx.createRadialGradient(w * 0.5, h * 0.44, 12, w * 0.5, h * 0.44, w * 0.62);
  glow.addColorStop(0, 'rgba(254, 240, 138, 0.48)');
  glow.addColorStop(1, 'rgba(254, 240, 138, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Subtle decorative inner folk frame
  ctx.strokeStyle = 'rgba(180, 83, 9, 0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(5, 5, w - 10, h - 10);

  const scale = Math.min(w / 250, h / 405);
  drawFolkCharacter(ctx, char, w * 0.5, h * 0.91, scale, timeSec, {
    isSpeaking: false,
    emotion: 'funny',
    action: 'talking',
    seedOffset: 1.2,
  });
}

function wrapVietnameseText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function getTimeOfDayTint(tod: TimeOfDay): string {
  switch (tod) {
    case 'noon':
      return 'rgba(255, 250, 220, 0.08)';
    case 'sunset':
      return 'rgba(234, 88, 12, 0.16)';
    case 'evening':
      return 'rgba(15, 23, 42, 0.34)';
    default:
      return 'rgba(254, 243, 199, 0.06)';
  }
}

let transitionCanvasCache: HTMLCanvasElement | null = null;
function getTransitionCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!transitionCanvasCache) {
    transitionCanvasCache = document.createElement('canvas');
    transitionCanvasCache.width = SHORTS_WIDTH;
    transitionCanvasCache.height = SHORTS_HEIGHT;
  }
  return transitionCanvasCache;
}

function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function resolveComicPopStamp(
  line: TimelinePlan['timedLines'][number]['line'] | undefined,
  segIndex: number,
  isLastSeg: boolean
): { text: string; bgA: string; bgB: string; textCol: string } | null {
  if (!line) return null;
  const manual = (line.comicStamp ?? '').trim();
  if (manual === '-' || manual.toLowerCase() === 'none') return null;

  let text = manual;
  const lower = `${line.text} ${line.subtitleText}`.toLowerCase();

  if (!text) {
    if (/(bậy nào|sai bét|nhầm to|không phải|láo toét)/.test(lower)) {
      text = 'BẬY NÀO!';
    } else if (/(toạc đầu|phang nhau|toang|chết dở|hỏng bét|rõ khổ)/.test(lower)) {
      text = 'TOANG RỒI!';
    } else if (/(hả\?|cái gì|trời ơi|ối giời|úi giời|kinh thế)/.test(lower)) {
      text = 'HẢ?!';
    } else if (/(khoan đã|dừng lại|chờ đã)/.test(lower)) {
      text = 'KHOAN ĐÃ!';
    } else if (line.emotion === 'angry') {
      text = segIndex % 2 === 0 ? 'BẬY NÀO!' : 'CÃI CÙN!';
    } else if (line.emotion === 'shocked') {
      text = 'HẢ?!';
    } else if (line.emotion === 'laugh' || line.action === 'cheering') {
      text = isLastSeg ? 'TOANG RỒI!' : 'HAHAHA!';
    } else if (
      line.emotion === 'proud' &&
      (line.action === 'reaching_prop' || line.action === 'pointing' || line.action === 'fanning')
    ) {
      text = 'CHUẨN LUÔN!';
    }
  }

  if (!text) return null;

  if (line.emotion === 'angry' || text.includes('BẬY') || text.includes('TOANG')) {
    return { text: text.toUpperCase(), bgA: '#EF4444', bgB: '#B91C1C', textCol: '#FEF08A' };
  }
  if (line.emotion === 'shocked' || text.includes('HẢ')) {
    return { text: text.toUpperCase(), bgA: '#F59E0B', bgB: '#EA580C', textCol: '#FFFFFF' };
  }
  return { text: text.toUpperCase(), bgA: '#FACC15', bgB: '#F59E0B', textCol: '#991B1B' };
}

function drawComicStarburstBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  stamp: { text: string; bgA: string; bgB: string; textCol: string },
  elapsedSec: number,
  tiltRad: number
) {
  // Snappy elastic pop-in during first 0.28s, gentle pulse after
  const pop =
    elapsedSec < 0.14
      ? 0.25 + (elapsedSec / 0.14) * 0.9
      : elapsedSec < 0.28
      ? 1.15 - ((elapsedSec - 0.14) / 0.14) * 0.15
      : 1 + Math.sin(elapsedSec * 7) * 0.035;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tiltRad);
  ctx.scale(pop, pop);

  ctx.font = '900 44px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif';
  const textW = Math.min(340, Math.max(170, ctx.measureText(stamp.text).width + 54));
  const rxOuter = textW * 0.62;
  const ryOuter = 74;
  const spikes = 14;

  // Drop shadow behind comic burst
  ctx.save();
  ctx.translate(6, 9);
  ctx.fillStyle = 'rgba(20, 12, 8, 0.45)';
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i * Math.PI) / spikes;
    const rFactor = i % 2 === 0 ? 1 : 0.72;
    const px = Math.cos(a) * rxOuter * rFactor;
    const py = Math.sin(a) * ryOuter * rFactor;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Vibrant comic starburst body
  const burstGrad = ctx.createRadialGradient(-12, -16, 10, 0, 0, rxOuter);
  burstGrad.addColorStop(0, stamp.bgA);
  burstGrad.addColorStop(1, stamp.bgB);
  ctx.fillStyle = burstGrad;
  ctx.strokeStyle = '#FFFBEB';
  ctx.lineWidth = 7;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i * Math.PI) / spikes;
    const rFactor = i % 2 === 0 ? 1 : 0.72;
    const px = Math.cos(a) * rxOuter * rFactor;
    const py = Math.sin(a) * ryOuter * rFactor;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Outer warm espresso ink edge
  ctx.strokeStyle = WARM_INK;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Bold 3D outlined Vietnamese punchline text
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 10;
  ctx.strokeStyle = WARM_INK;
  ctx.strokeText(stamp.text, 0, 2, textW - 22);
  ctx.fillStyle = stamp.textCol;
  ctx.fillText(stamp.text, 0, 2, textW - 22);

  ctx.restore();
}

function renderSceneStage(
  ctx: CanvasRenderingContext2D,
  project: StoryProject,
  segRange: TimelinePlan['segmentRanges'][number],
  activeLineRange: TimelinePlan['timedLines'][number] | undefined,
  timeSec: number
) {
  const W = SHORTS_WIDTH;
  const H = SHORTS_HEIGHT;
  const seg = segRange.segment;
  const segDur = Math.max(0.5, segRange.endSec - segRange.startSec);
  const segProgress = Math.max(0, Math.min(1, (timeSec - segRange.startSec) / segDur));

  ctx.save();
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(0, 0, W, H);

  let zoom = 1.04;
  let panX = 0;
  let panY = 0;
  if (seg.cameraMotion === 'zoom-in') {
    zoom = 1.02 + segProgress * 0.09;
  } else if (seg.cameraMotion === 'pan-left') {
    zoom = 1.08;
    panX = (0.5 - segProgress) * 65;
  } else if (seg.cameraMotion === 'pan-right') {
    zoom = 1.08;
    panX = (segProgress - 0.5) * 65;
  } else if (seg.cameraMotion === 'static-shake') {
    zoom = 1.06;
    panX = Math.sin(timeSec * 28) * 6 * (1 - segProgress * 0.5);
    panY = Math.cos(timeSec * 24) * 5 * (1 - segProgress * 0.5);
  }

  ctx.translate(W / 2 + panX, H / 2 + panY);
  ctx.scale(zoom, zoom);
  ctx.translate(-W / 2, -H / 2);

  const bgImg = getSettingImage(seg.settingId, seg.customBackgroundUrl);
  if (bgImg) {
    const imgRatio = bgImg.naturalWidth / bgImg.naturalHeight;
    const canvasRatio = W / H;
    let drawW = W;
    let drawH = H;
    if (imgRatio > canvasRatio) {
      drawW = H * imgRatio;
    } else {
      drawH = W / imgRatio;
    }
    ctx.drawImage(bgImg, (W - drawW) / 2, (H - drawH) / 2, drawW, drawH);
  }

  if (!seg.customBackgroundUrl) {
    ctx.fillStyle = getTimeOfDayTint(seg.timeOfDay);
    ctx.fillRect(0, 0, W, H);
  }

  const groundGrad = ctx.createLinearGradient(0, H * 0.55, 0, H);
  groundGrad.addColorStop(0, 'rgba(15, 23, 42, 0)');
  groundGrad.addColorStop(1, 'rgba(15, 23, 42, 0.52)');
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, H * 0.55, W, H * 0.45);

  const activeLine = activeLineRange?.line;
  const charIds =
    activeLine?.characterIdsOnScreen && activeLine.characterIdsOnScreen.length > 0
      ? activeLine.characterIdsOnScreen
      : project.characters.slice(0, 5).map((c) => c.id);

  const visibleChars = charIds
    .map((id) => project.characters.find((c) => c.id === id))
    .filter((c): c is CharacterDNA => Boolean(c))
    .slice(0, 6);

  const hasStageProp = seg.sceneProp !== 'none';
  const isInteractingWithProp =
    hasStageProp &&
    (activeLine?.action === 'reaching_prop' ||
      activeLine?.action === 'using_prop' ||
      activeLine?.action === 'pointing');
  const propCenterX = hasStageProp && visibleChars.length === 1 ? 695 : 540;
  drawSceneProp(ctx, seg.sceneProp, timeSec, seg.customPropSvg, propCenterX, isInteractingWithProp);

  const positionsByCount: Record<number, { x: number; y: number; scale: number; flip: boolean }[]> = {
    1: [
      hasStageProp
        ? { x: W * 0.3, y: 1205, scale: 1.46, flip: false }
        : { x: W * 0.5, y: 1210, scale: 1.55, flip: false },
    ],
    2: [
      hasStageProp
        ? { x: W * 0.21, y: 1205, scale: 1.32, flip: false }
        : { x: W * 0.25, y: 1200, scale: 1.38, flip: false },
      hasStageProp
        ? { x: W * 0.79, y: 1205, scale: 1.32, flip: true }
        : { x: W * 0.75, y: 1200, scale: 1.38, flip: true },
    ],
    3: [
      { x: W * 0.2, y: 1185, scale: 1.2, flip: false },
      { x: W * 0.5, y: 1235, scale: 1.26, flip: false },
      { x: W * 0.8, y: 1185, scale: 1.2, flip: true },
    ],
    4: [
      { x: W * 0.2, y: 1112, scale: 0.98, flip: false },
      { x: W * 0.8, y: 1112, scale: 0.98, flip: true },
      { x: W * 0.36, y: 1242, scale: 1.08, flip: false },
      { x: W * 0.64, y: 1242, scale: 1.08, flip: true },
    ],
    5: [
      { x: W * 0.18, y: 1106, scale: 0.92, flip: false },
      { x: W * 0.5, y: 1098, scale: 0.92, flip: false },
      { x: W * 0.82, y: 1106, scale: 0.92, flip: true },
      { x: W * 0.33, y: 1244, scale: 1.04, flip: false },
      { x: W * 0.67, y: 1244, scale: 1.04, flip: true },
    ],
    6: [
      { x: W * 0.18, y: 1100, scale: 0.88, flip: false },
      { x: W * 0.5, y: 1094, scale: 0.88, flip: false },
      { x: W * 0.82, y: 1100, scale: 0.88, flip: true },
      { x: W * 0.23, y: 1244, scale: 0.98, flip: false },
      { x: W * 0.5, y: 1252, scale: 0.98, flip: false },
      { x: W * 0.77, y: 1244, scale: 0.98, flip: true },
    ],
  };

  const slots = positionsByCount[visibleChars.length] || positionsByCount[1];
  const drawQueue = visibleChars
    .map((char, idx) => ({ char, idx, slot: slots[idx] }))
    .sort((a, b) => a.slot.y - b.slot.y);

  drawQueue.forEach(({ char, idx, slot }) => {
    const isThisSpeaker = activeLine?.speakerId === char.id;
    const isNarratingWithPresence = activeLine?.speakerId === 'narrator' && idx === 0;
    drawFolkCharacter(ctx, char, slot.x, slot.y, slot.scale, timeSec, {
      isSpeaking: isThisSpeaker,
      emotion: isThisSpeaker || isNarratingWithPresence ? activeLine?.emotion ?? 'funny' : 'funny',
      action: isThisSpeaker || isNarratingWithPresence ? activeLine?.action ?? 'talking' : 'talking',
      flipHorizontal: slot.flip,
      seedOffset: idx * 1.7,
    });
  });

  ctx.fillStyle = 'rgba(254, 240, 138, 0.45)';
  for (let i = 0; i < 10; i++) {
    const mx = ((i * 173 + timeSec * 28) % (W + 80)) - 40;
    const my = ((i * 239 + Math.sin(timeSec + i) * 40 + timeSec * 14) % (H * 0.75)) + 120;
    ctx.beginPath();
    ctx.arc(mx, my, 4 + (i % 3) * 2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function renderShortsFrame(
  ctx: CanvasRenderingContext2D,
  project: StoryProject,
  timeline: TimelinePlan,
  timeSec: number,
  options?: { showSafeZone?: boolean }
) {
  const W = SHORTS_WIDTH;
  const H = SHORTS_HEIGHT;

  const activeSegIdx = timeline.segmentRanges.findIndex(
    (r) => timeSec >= r.startSec && timeSec < r.endSec
  );
  const resolvedSegIdx =
    activeSegIdx >= 0 ? activeSegIdx : Math.max(0, timeline.segmentRanges.length - 1);
  const activeSegRange = timeline.segmentRanges[resolvedSegIdx];

  const activeLineRange =
    timeline.timedLines.find((l) => timeSec >= l.startSec && timeSec < l.endSec) ??
    timeline.timedLines[timeline.timedLines.length - 1];

  if (!activeSegRange) {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, W, H);
    return;
  }

  // Smooth Scene Transition during first 0.48s of every segment after segment 0
  const transitionType = activeSegRange.segment.transition || project.transitionStyle || 'page_flip';
  const TRANSITION_DUR = 0.48;
  const elapsedInSeg = timeSec - activeSegRange.startSec;
  const prevSegRange = resolvedSegIdx > 0 ? timeline.segmentRanges[resolvedSegIdx - 1] : null;
  const offCanvas =
    prevSegRange && transitionType !== 'none' && elapsedInSeg >= 0 && elapsedInSeg < TRANSITION_DUR
      ? getTransitionCanvas()
      : null;

  if (prevSegRange && offCanvas && elapsedInSeg >= 0 && elapsedInSeg < TRANSITION_DUR) {
    const p = easeInOutCubic(Math.max(0, Math.min(1, elapsedInSeg / TRANSITION_DUR)));
    const prevEndTime = Math.max(prevSegRange.startSec, prevSegRange.endSec - 0.02);
    const prevLineRange = timeline.timedLines
      .filter((l) => l.segment.id === prevSegRange.segment.id)
      .slice(-1)[0];

    const offCtx = offCanvas.getContext('2d');
    if (offCtx) {
      renderSceneStage(offCtx, project, prevSegRange, prevLineRange, prevEndTime);
    }

    if (transitionType === 'fade') {
      renderSceneStage(ctx, project, activeSegRange, activeLineRange, timeSec);
      ctx.save();
      ctx.globalAlpha = 1 - p;
      ctx.drawImage(offCanvas, 0, 0);
      ctx.restore();
    } else if (transitionType === 'slide') {
      const shiftX = Math.round(p * W);
      ctx.save();
      ctx.translate(W - shiftX, 0);
      renderSceneStage(ctx, project, activeSegRange, activeLineRange, timeSec);
      ctx.restore();

      ctx.save();
      ctx.drawImage(offCanvas, -shiftX, 0);
      const seamX = W - shiftX;
      const seamGrad = ctx.createLinearGradient(seamX - 42, 0, seamX + 12, 0);
      seamGrad.addColorStop(0, 'rgba(15, 23, 42, 0)');
      seamGrad.addColorStop(0.78, 'rgba(15, 23, 42, 0.36)');
      seamGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = seamGrad;
      ctx.fillRect(seamX - 42, 0, 54, H);
      ctx.restore();
    } else {
      // 'page_flip' — Lật trang truyện cổ tích (warm storybook page peel right-to-left)
      renderSceneStage(ctx, project, activeSegRange, activeLineRange, timeSec);

      const splitX = W * (1 - p);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, Math.max(0, splitX), H);
      ctx.clip();
      ctx.drawImage(offCanvas, 0, 0);
      ctx.restore();

      const shadowW = 110 * Math.sin(p * Math.PI);
      if (shadowW > 2) {
        const dropGrad = ctx.createLinearGradient(splitX, 0, splitX + shadowW, 0);
        dropGrad.addColorStop(0, 'rgba(20, 12, 6, 0.45)');
        dropGrad.addColorStop(1, 'rgba(20, 12, 6, 0)');
        ctx.fillStyle = dropGrad;
        ctx.fillRect(splitX, 0, shadowW, H);
      }

      const curlW = Math.min(180, Math.max(14, Math.sin(p * Math.PI) * 195));
      const curlLeft = Math.max(0, splitX - curlW);
      const curlGrad = ctx.createLinearGradient(curlLeft, 0, splitX, 0);
      curlGrad.addColorStop(0, 'rgba(180, 145, 95, 0.92)');
      curlGrad.addColorStop(0.35, 'rgba(255, 250, 235, 0.98)');
      curlGrad.addColorStop(0.75, 'rgba(245, 232, 200, 0.96)');
      curlGrad.addColorStop(1, 'rgba(146, 108, 66, 0.85)');
      ctx.fillStyle = curlGrad;
      ctx.fillRect(curlLeft, 0, splitX - curlLeft, H);

      ctx.strokeStyle = 'rgba(120, 53, 15, 0.45)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(splitX, 0);
      ctx.lineTo(splitX, H);
      ctx.stroke();
    }
  } else {
    renderSceneStage(ctx, project, activeSegRange, activeLineRange, timeSec);
  }

  // Comic Climax Pop-up Impact Stamp ("BẬY NÀO!", "HẢ?!", "TOANG RỒI!", "HAHAHA!")
  const activeLine = activeLineRange?.line;
  const comicStamp = resolveComicPopStamp(
    activeLine,
    resolvedSegIdx,
    resolvedSegIdx === timeline.segmentRanges.length - 1
  );
  if (comicStamp && activeLineRange) {
    const lineElapsed = Math.max(0, timeSec - activeLineRange.startSec);
    const stampOnRight = resolvedSegIdx % 2 === 0;
    drawComicStarburstBadge(
      ctx,
      stampOnRight ? W - 215 : 215,
      368,
      comicStamp,
      lineElapsed,
      stampOnRight ? 0.09 : -0.09
    );
  }

  // Top Hook Banner with clean non-overlapping TRUYỆN DÂN GIAN pill
  ctx.save();
  const bannerText = project.hookBanner.toUpperCase();
  ctx.font = '700 40px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif';
  const textMetrics = ctx.measureText(bannerText);
  const bannerW = Math.min(W - 116, Math.max(520, textMetrics.width + 96));
  const bannerX = (W - bannerW) / 2;

  // Red "TRUYỆN DÂN GIAN" pill cleanly centered ABOVE banner with 12px gap
  const pillW = 224;
  const pillH = 36;
  const pillX = (W - pillW) / 2;
  const pillY = 74;
  ctx.fillStyle = '#DC2626';
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 18);
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#FDE047';
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 19px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TRUYỆN DÂN GIAN', W / 2, pillY + pillH / 2 + 1);

  // Main dark-gold hook title banner below the pill
  const bannerY = 122;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
  drawRoundedRect(ctx, bannerX, bannerY, bannerW, 84, 22);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#F59E0B';
  ctx.stroke();

  ctx.fillStyle = '#FEF08A';
  ctx.font = '700 38px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(bannerText, W / 2, bannerY + 43, bannerW - 48);
  ctx.restore();

  if (activeLine && activeLine.subtitleText) {
    ctx.save();
    const isNarrator = activeLine.speakerId === 'narrator';
    const speakerLabel = isNarrator ? '' : activeLine.speakerName;
    const lineDur = Math.max(0.2, activeLineRange.endSec - activeLineRange.startSec);
    const lineProg = Math.max(0, Math.min(1, (timeSec - activeLineRange.startSec) / lineDur));

    ctx.font = '700 46px "Plus Jakarta Sans", "Noto Sans", sans-serif';
    const wrapped = wrapVietnameseText(ctx, activeLine.subtitleText, W - 180);
    const lineHeight = 60;
    const topPad = speakerLabel ? 54 : 24;
    const boxH = wrapped.length * lineHeight + (speakerLabel ? 68 : 44);
    const boxY = 1355 - boxH / 2;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    drawRoundedRect(ctx, 76, boxY, W - 152, boxH, 24);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.stroke();

    if (speakerLabel) {
      ctx.fillStyle = '#FDE047';
      ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(speakerLabel, W / 2, boxY + 16);
    }

    const allWords = activeLine.subtitleText.trim().split(/\s+/);
    const activeWordIdx = Math.floor(lineProg * allWords.length);
    let globalWordCursor = 0;

    ctx.font = '700 46px "Plus Jakarta Sans", "Noto Sans", sans-serif';
    wrapped.forEach((rowText, rowIdx) => {
      const rowWords = rowText.split(/\s+/);
      const totalRowWidth = ctx.measureText(rowText).width;
      let cursorX = (W - totalRowWidth) / 2;
      const rowY = boxY + topPad + rowIdx * lineHeight;

      ctx.textAlign = 'left';
      rowWords.forEach((w, wIdx) => {
        const wordWithSpace = wIdx < rowWords.length - 1 ? `${w} ` : w;
        const isHighlighted = globalWordCursor <= activeWordIdx;
        ctx.lineWidth = 8;
        ctx.strokeStyle = '#090D16';
        ctx.strokeText(wordWithSpace, cursorX, rowY);

        ctx.fillStyle = isHighlighted ? '#FDE047' : '#FFFFFF';
        ctx.fillText(wordWithSpace, cursorX, rowY);

        cursorX += ctx.measureText(wordWithSpace).width;
        globalWordCursor++;
      });
    });

    ctx.restore();
  }

  const totalProg = Math.max(0, Math.min(1, timeSec / timeline.totalDurationSec));
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(0, H - 10, W, 10);
  ctx.fillStyle = '#EF4444';
  ctx.fillRect(0, H - 10, W * totalProg, 10);

  if (options?.showSafeZone) {
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 10]);
    ctx.strokeRect(W - 150, H - 720, 130, 520);
    ctx.strokeRect(24, H - 300, W - 185, 250);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Vùng nút YouTube Shorts', W - 290, H - 740);
    ctx.fillText('Vùng mô tả Shorts', 36, H - 315);
    ctx.restore();
  }
}

/**
 * Generates a ready-to-upload 1080x1920 viral YouTube Shorts / TikTok cover thumbnail
 * combining the scene backdrop, sunburst comic glow, featured prop, big expressive Chibi characters,
 * and bold 3D gold/crimson Vietnamese title typography.
 */
export function renderShortsThumbnail(
  canvas: HTMLCanvasElement,
  project: StoryProject
) {
  canvas.width = SHORTS_WIDTH;
  canvas.height = SHORTS_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const W = SHORTS_WIDTH;
  const H = SHORTS_HEIGHT;

  // Pick the most dramatic segment (prefer one with custom AI background + sceneProp)
  const heroSeg =
    project.segments.find((s) => Boolean(s.customBackgroundUrl) && s.sceneProp !== 'none') ??
    project.segments.find((s) => s.sceneProp !== 'none') ??
    project.segments[0];

  // 1. Scene background cover
  ctx.fillStyle = '#1E1B18';
  ctx.fillRect(0, 0, W, H);
  const bgImg = getSettingImage(
    heroSeg?.settingId ?? project.primarySettingId,
    heroSeg?.customBackgroundUrl
  );
  if (bgImg) {
    const imgRatio = bgImg.naturalWidth / bgImg.naturalHeight;
    const canvasRatio = W / H;
    let drawW = W;
    let drawH = H;
    if (imgRatio > canvasRatio) drawW = H * imgRatio;
    else drawH = W / imgRatio;
    ctx.drawImage(bgImg, (W - drawW) / 2, (H - drawH) / 2, drawW, drawH);
  }

  // 2. Vibrant comic radial sunburst overlay + warm dramatic vignette
  ctx.save();
  ctx.translate(W / 2, H * 0.48);
  const rayCount = 18;
  for (let i = 0; i < rayCount; i++) {
    const a1 = (i * Math.PI * 2) / rayCount;
    const a2 = a1 + Math.PI / rayCount;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(254, 240, 138, 0.14)' : 'rgba(234, 88, 12, 0.08)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 1350, a1, a2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  const vig = ctx.createRadialGradient(W / 2, H * 0.44, 220, W / 2, H * 0.5, 1180);
  vig.addColorStop(0, 'rgba(255, 251, 235, 0.04)');
  vig.addColorStop(0.65, 'rgba(20, 12, 8, 0.25)');
  vig.addColorStop(1, 'rgba(15, 10, 8, 0.78)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  // 3. Featured Story Prop with glowing spotlight halo
  if (heroSeg && heroSeg.sceneProp !== 'none') {
    ctx.save();
    ctx.translate(0, -145);
    drawSceneProp(ctx, heroSeg.sceneProp, 0.6, heroSeg.customPropSvg, W / 2, true);
    ctx.restore();
  }

  // 4. Big expressive lead Chibi characters posed heroically
  const leads = project.characters.slice(0, 3);
  if (leads.length === 1) {
    drawFolkCharacter(ctx, leads[0], W * 0.5, 1265, 2.05, 0.6, {
      isSpeaking: true,
      emotion: 'laugh',
      action: 'cheering',
      seedOffset: 0.4,
    });
  } else if (leads.length === 2) {
    drawFolkCharacter(ctx, leads[0], W * 0.27, 1250, 1.72, 0.6, {
      isSpeaking: true,
      emotion: 'proud',
      action: 'reaching_prop',
      flipHorizontal: false,
      seedOffset: 0.2,
    });
    drawFolkCharacter(ctx, leads[1], W * 0.73, 1250, 1.72, 0.6, {
      isSpeaking: false,
      emotion: 'shocked',
      action: 'fanning',
      flipHorizontal: true,
      seedOffset: 1.3,
    });
  } else if (leads.length >= 3) {
    drawFolkCharacter(ctx, leads[1], W * 0.22, 1185, 1.48, 0.6, {
      isSpeaking: false,
      emotion: 'angry',
      action: 'fanning',
      flipHorizontal: false,
      seedOffset: 0.9,
    });
    drawFolkCharacter(ctx, leads[2], W * 0.78, 1185, 1.48, 0.6, {
      isSpeaking: false,
      emotion: 'shocked',
      action: 'swinging_cane',
      flipHorizontal: true,
      seedOffset: 1.7,
    });
    drawFolkCharacter(ctx, leads[0], W * 0.5, 1295, 1.78, 0.6, {
      isSpeaking: true,
      emotion: 'laugh',
      action: 'reaching_prop',
      flipHorizontal: false,
      seedOffset: 0.2,
    });
  }

  // 5. Lower dark cinematic base gradient so 3D title pops unmistakably
  const botGrad = ctx.createLinearGradient(0, 1240, 0, H);
  botGrad.addColorStop(0, 'rgba(15, 10, 8, 0)');
  botGrad.addColorStop(0.35, 'rgba(15, 10, 8, 0.65)');
  botGrad.addColorStop(1, 'rgba(15, 10, 8, 0.92)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, 1240, W, H - 1240);

  // 6. Top Category Badge & Comic Starburst
  ctx.save();
  const topPillW = 430;
  const topPillH = 62;
  const topPillX = (W - topPillW) / 2;
  const topPillY = 92;
  const pillGrad = ctx.createLinearGradient(topPillX, topPillY, topPillX, topPillY + topPillH);
  pillGrad.addColorStop(0, '#EF4444');
  pillGrad.addColorStop(1, '#B91C1C');
  ctx.fillStyle = pillGrad;
  drawRoundedRect(ctx, topPillX, topPillY, topPillW, topPillH, 31);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#FDE047';
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 30px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TRUYỆN DÂN GIAN HÀI', W / 2, topPillY + topPillH / 2 + 2);
  ctx.restore();

  drawComicStarburstBadge(
    ctx,
    W - 210,
    310,
    { text: 'CƯỜI XỈU!', bgA: '#FACC15', bgB: '#F59E0B', textCol: '#991B1B' },
    0.5,
    0.12
  );

  // 7. Giant 3D Viral Title Typography (Red/Gold folk border)
  ctx.save();
  const mainTitle = (project.storyTitle || project.hookBanner || 'TRUYỆN DÂN GIAN').toUpperCase();
  ctx.font = '900 96px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif';
  const titleLines = wrapVietnameseText(ctx, mainTitle, W - 120).slice(0, 3);
  const titleLineH = 108;
  const startY = 1485 - ((titleLines.length - 1) * titleLineH) / 2;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  titleLines.forEach((line, idx) => {
    const ty = startY + idx * titleLineH;
    // Deep 3D extrusion drop shadow
    ctx.lineWidth = 26;
    ctx.strokeStyle = '#2A120A';
    ctx.strokeText(line, W / 2 + 6, ty + 12, W - 96);

    // Vivid crimson outer border
    ctx.lineWidth = 20;
    ctx.strokeStyle = '#B91C1C';
    ctx.strokeText(line, W / 2, ty, W - 96);

    // Warm golden-yellow vertical gradient fill
    const txtGrad = ctx.createLinearGradient(0, ty - 48, 0, ty + 48);
    txtGrad.addColorStop(0, '#FFFBEB');
    txtGrad.addColorStop(0.35, '#FDE047');
    txtGrad.addColorStop(1, '#F59E0B');
    ctx.fillStyle = txtGrad;
    ctx.fillText(line, W / 2, ty, W - 96);
  });

  // Sub-banner hook strip at bottom
  const hookSub = (project.hookBanner || '').toUpperCase();
  if (hookSub && hookSub !== mainTitle) {
    const stripY = startY + titleLines.length * titleLineH - 18;
    ctx.font = '800 36px "Plus Jakarta Sans", sans-serif';
    const sw = Math.min(W - 110, Math.max(460, ctx.measureText(hookSub).width + 80));
    ctx.fillStyle = '#C81E1E';
    drawRoundedRect(ctx, (W - sw) / 2, stripY, sw, 68, 18);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#FDE047';
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(hookSub, W / 2, stripY + 35, sw - 40);
  }

  // Decorative folk frame border around full thumbnail
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.72)';
  ctx.lineWidth = 10;
  drawRoundedRect(ctx, 22, 22, W - 44, H - 44, 28);
  ctx.stroke();
  ctx.restore();
}
