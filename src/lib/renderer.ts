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

function getSettingImage(settingId: SettingId): HTMLImageElement | null {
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

function drawSceneProp(
  ctx: CanvasRenderingContext2D,
  prop: ScenePropId,
  t: number
) {
  if (prop === 'none') return;
  ctx.save();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#1E1B18';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (prop === 'elephant') {
    const cx = 540;
    const cy = 920;
    const breathe = Math.sin(t * 2.2) * 5;
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 185, 220, 36, 0, 0, Math.PI * 2);
    ctx.fill();

    // Legs
    ctx.fillStyle = '#7C8594';
    for (const lx of [-130, -55, 65, 130]) {
      drawRoundedRect(ctx, cx + lx - 26, cy + 60, 52, 125, 18);
      ctx.fill();
      ctx.stroke();
    }
    // Body
    ctx.fillStyle = '#8E97A6';
    ctx.beginPath();
    ctx.ellipse(cx, cy + breathe, 195, 130, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Head
    ctx.beginPath();
    ctx.arc(cx - 150, cy - 35 + breathe, 85, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Ear flapping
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

    // Swinging Trunk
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

    // Tusks
    ctx.fillStyle = '#FFFBEB';
    ctx.beginPath();
    ctx.moveTo(cx - 185, cy + 10 + breathe);
    ctx.quadraticCurveTo(cx - 245, cy + 45, cx - 255, cy + 15);
    ctx.quadraticCurveTo(cx - 220, cy + 20, cx - 180, cy - 5 + breathe);
    ctx.fill();
    ctx.stroke();

    // Eye
    ctx.fillStyle = '#1E1B18';
    ctx.beginPath();
    ctx.arc(cx - 180, cy - 55 + breathe, 8, 0, Math.PI * 2);
    ctx.fill();

    // Tail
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

    // Snout
    ctx.fillStyle = '#F472B6';
    ctx.beginPath();
    ctx.ellipse(cx - 88, cy - 6 - bounce, 24, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Ear & eye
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

    // Legs
    ctx.strokeStyle = '#D97706';
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy + 35 - hop);
    ctx.lineTo(cx - 14, cy + 75 - hop);
    ctx.moveTo(cx + 12, cy + 35 - hop);
    ctx.lineTo(cx + 14, cy + 75 - hop);
    ctx.stroke();
    ctx.strokeStyle = '#1E1B18';

    // Tail feathers
    ctx.fillStyle = '#047857';
    ctx.beginPath();
    ctx.ellipse(cx + 55, cy - 22 - hop, 36, 16, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Body
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 5 - hop, 52, 38, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Head + Comb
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

    // Beak
    ctx.fillStyle = '#F97316';
    ctx.beginPath();
    ctx.moveTo(cx - 60, cy - 34 - hop);
    ctx.lineTo(cx - 82, cy - 26 - hop);
    ctx.lineTo(cx - 58, cy - 20 - hop);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (prop === 'wooden_sign') {
    const cx = 540;
    const cy = 620;
    const sway = Math.sin(t * 2) * 0.03;
    ctx.save();
    ctx.translate(cx, cy - 120);
    ctx.rotate(sway);
    // Ropes
    ctx.beginPath();
    ctx.moveTo(-120, 0);
    ctx.lineTo(-120, 60);
    ctx.moveTo(120, 0);
    ctx.lineTo(120, 60);
    ctx.stroke();
    // Wooden plank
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
  } else if (prop === 'stone_well') {
    const cx = 540;
    const cy = 1020;
    ctx.fillStyle = '#9CA3AF';
    drawRoundedRect(ctx, cx - 95, cy - 25, 190, 95, 12);
    ctx.fill();
    ctx.stroke();
  }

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

  ctx.save();
  ctx.translate(x, y);
  const s = scale * (char.heightScale || 1);
  ctx.scale(flipHorizontal ? -s : s, s);

  // Ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
  ctx.beginPath();
  ctx.ellipse(0, 12, 86, 20, 0, 0, Math.PI * 2);
  ctx.fill();

  // Motion offsets
  const walkBounce = action === 'walking' ? Math.abs(Math.sin(t * 7 + seedOffset)) * 14 : Math.sin(t * 2.5 + seedOffset) * 3;
  const laughShake = action === 'laughing' || emotion === 'laugh' ? Math.sin(t * 18) * 5 : 0;
  const bowTilt = action === 'bowing' ? 0.16 : 0;

  ctx.translate(laughShake, -walkBounce);
  ctx.rotate(bowTilt);

  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#1E1B18';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Feet / Wooden clogs (guốc mộc)
  const stride = action === 'walking' ? Math.sin(t * 7 + seedOffset) * 18 : 0;
  ctx.fillStyle = '#78350F';
  drawRoundedRect(ctx, -46 + stride, -14, 38, 18, 8);
  ctx.fill();
  ctx.stroke();
  drawRoundedRect(ctx, 8 - stride, -14, 38, 18, 8);
  ctx.fill();
  ctx.stroke();

  // Trousers (Quần lụa trắng/nâu)
  ctx.fillStyle = char.outfitStyle === 'ao_nau_nong_dan' ? '#451A03' : '#F8FAFC';
  drawRoundedRect(ctx, -38, -78, 32, 68, 10);
  ctx.fill();
  ctx.stroke();
  drawRoundedRect(ctx, 6, -78, 32, 68, 10);
  ctx.fill();
  ctx.stroke();

  // Torso / Traditional Vietnamese Robe (Áo dài / Áo nâu / Áo tứ thân / Áo gấm)
  const isLongRobe =
    char.outfitStyle === 'ao_dai_khan_dong' ||
    char.outfitStyle === 'quan_ao_phu_ong' ||
    char.outfitStyle === 'ao_tu_than_yem' ||
    char.outfitStyle === 'thay_boi_kinh_den';

  ctx.fillStyle = char.outfitColor;
  ctx.beginPath();
  if (isLongRobe) {
    ctx.moveTo(-48, -225);
    ctx.lineTo(48, -225);
    ctx.lineTo(66, -48);
    ctx.quadraticCurveTo(0, -34, -66, -48);
    ctx.closePath();
  } else {
    ctx.moveTo(-46, -225);
    ctx.lineTo(46, -225);
    ctx.lineTo(54, -90);
    ctx.lineTo(-54, -90);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();

  // Traditional collar / sash / yếm detail
  ctx.fillStyle = char.accentColor;
  if (char.outfitStyle === 'ao_tu_than_yem') {
    ctx.beginPath();
    ctx.moveTo(-26, -225);
    ctx.lineTo(26, -225);
    ctx.lineTo(0, -165);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Sash belt
    drawRoundedRect(ctx, -49, -142, 98, 18, 6);
    ctx.fill();
    ctx.stroke();
  } else if (char.outfitStyle === 'quan_ao_phu_ong') {
    // Gold medallion pattern on rich robe
    ctx.beginPath();
    ctx.arc(0, -162, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawRoundedRect(ctx, -50, -130, 100, 16, 6);
    ctx.fill();
    ctx.stroke();
  } else {
    // Diagonal Áo Dài flap / Waist sash
    drawRoundedRect(ctx, -48, -145, 96, 16, 6);
    ctx.fill();
    ctx.stroke();
  }

  // Back Arm (Left on canvas)
  const leftArmAngle =
    action === 'pointing'
      ? -0.95 + Math.sin(t * 6) * 0.1
      : isSpeaking
      ? -0.25 + Math.sin(t * 7 + seedOffset) * 0.18
      : Math.sin(t * 2 + seedOffset) * 0.08;

  ctx.save();
  ctx.translate(-46, -208);
  ctx.rotate(leftArmAngle);
  ctx.fillStyle = char.outfitColor;
  drawRoundedRect(ctx, -16, 0, 30, 82, 14);
  ctx.fill();
  ctx.stroke();
  // Hand
  ctx.fillStyle = char.skinTone;
  ctx.beginPath();
  ctx.arc(-1, 88, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Front Arm (Right on canvas) + Prop
  const rightArmAngle =
    action === 'pointing'
      ? -1.2 + Math.sin(t * 8) * 0.12
      : action === 'thinking'
      ? -2.1
      : isSpeaking
      ? -0.35 - Math.sin(t * 7.5 + seedOffset) * 0.22
      : -0.15 + Math.sin(t * 2.2 + seedOffset) * 0.06;

  ctx.save();
  ctx.translate(46, -208);
  ctx.rotate(rightArmAngle);
  ctx.fillStyle = char.outfitColor;
  drawRoundedRect(ctx, -14, 0, 30, 82, 14);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = char.skinTone;
  ctx.beginPath();
  ctx.arc(1, 88, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Held Prop
  if (char.prop === 'bamboo_cane') {
    ctx.fillStyle = '#A16207';
    drawRoundedRect(ctx, -4, 78, 12, 155, 5);
    ctx.fill();
    ctx.stroke();
  } else if (char.prop === 'paper_fan') {
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.moveTo(2, 86);
    ctx.arc(2, 86, 52, -Math.PI * 0.75, -Math.PI * 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (char.prop === 'scroll') {
    ctx.fillStyle = '#FEF3C7';
    drawRoundedRect(ctx, -12, 68, 28, 56, 6);
    ctx.fill();
    ctx.stroke();
  } else if (char.prop === 'coin_pouch') {
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.arc(6, 108, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // Head
  const headTilt = isSpeaking ? Math.sin(t * 6 + seedOffset) * 0.05 : Math.sin(t * 1.8) * 0.02;
  ctx.save();
  ctx.translate(0, -278);
  ctx.rotate(headTilt);

  // Ears
  ctx.fillStyle = char.skinTone;
  ctx.beginPath();
  ctx.arc(-52, 6, 13, 0, Math.PI * 2);
  ctx.arc(52, 6, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Face Circle
  ctx.beginPath();
  ctx.arc(0, 0, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Rosy folk cheeks
  ctx.fillStyle = 'rgba(239, 68, 68, 0.18)';
  ctx.beginPath();
  ctx.arc(-30, 12, 10, 0, Math.PI * 2);
  ctx.arc(30, 12, 10, 0, Math.PI * 2);
  ctx.fill();

  // Hair base (top of head)
  const hairColor = char.ageGroup === 'elder' ? '#E2E8F0' : '#1E1B18';
  ctx.fillStyle = hairColor;
  ctx.beginPath();
  ctx.arc(0, -8, 53, Math.PI * 1.05, Math.PI * 1.95);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Eyes or Dark Glasses
  const blinkCycle = (t + seedOffset) % 3.4;
  const isBlinking = blinkCycle > 3.24;

  if (char.hasDarkGlasses) {
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(-20, -4, 15, 0, Math.PI * 2);
    ctx.arc(20, -4, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-5, -4);
    ctx.lineTo(5, -4);
    ctx.stroke();
  } else {
    for (const ex of [-19, 19]) {
      if (isBlinking || emotion === 'laugh') {
        ctx.beginPath();
        ctx.arc(ex, -2, 10, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.ellipse(ex, -4, 10, emotion === 'shocked' ? 13 : 10, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#111827';
        ctx.beginPath();
        ctx.arc(ex + 2, -4, 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ex + 4, -6, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Expressive Eyebrows
  ctx.strokeStyle = hairColor === '#E2E8F0' ? '#475569' : '#1E1B18';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  if (emotion === 'angry') {
    ctx.moveTo(-30, -24);
    ctx.lineTo(-10, -16);
    ctx.moveTo(30, -24);
    ctx.lineTo(10, -16);
  } else if (emotion === 'shocked') {
    ctx.moveTo(-30, -24);
    ctx.quadraticCurveTo(-19, -32, -9, -24);
    ctx.moveTo(9, -24);
    ctx.quadraticCurveTo(19, -32, 30, -24);
  } else {
    ctx.moveTo(-29, -20);
    ctx.quadraticCurveTo(-19, -25, -9, -20);
    ctx.moveTo(9, -20);
    ctx.quadraticCurveTo(19, -25, 29, -20);
  }
  ctx.stroke();
  ctx.strokeStyle = '#1E1B18';

  // Nose
  ctx.beginPath();
  ctx.arc(0, 7, 5, -0.3, Math.PI * 0.9);
  ctx.stroke();

  // Lip-synced Animated Mouth
  const mouthOpen = isSpeaking ? 4 + Math.abs(Math.sin(t * 16)) * 12 : emotion === 'laugh' ? 12 : 0;
  ctx.fillStyle = '#991B1B';
  if (mouthOpen > 2) {
    ctx.beginPath();
    ctx.ellipse(0, 26, 13, mouthOpen, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Teeth / Tongue hint
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(-7, 26 - mouthOpen * 0.7, 14, 4);
  } else {
    ctx.beginPath();
    if (emotion === 'angry') {
      ctx.moveTo(-12, 28);
      ctx.quadraticCurveTo(0, 22, 12, 28);
    } else {
      ctx.moveTo(-12, 24);
      ctx.quadraticCurveTo(0, 32, 12, 24);
    }
    ctx.stroke();
  }

  // Facial Hair
  if (char.beardStyle === 'long_elder') {
    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(-16, 40);
    ctx.quadraticCurveTo(0, 96, 16, 40);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (char.beardStyle === 'goatee') {
    ctx.fillStyle = hairColor;
    ctx.beginPath();
    ctx.moveTo(-10, 42);
    ctx.lineTo(0, 68);
    ctx.lineTo(10, 42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (char.beardStyle === 'mustache') {
    ctx.fillStyle = hairColor;
    ctx.beginPath();
    ctx.ellipse(-11, 16, 12, 5, -0.2, 0, Math.PI * 2);
    ctx.ellipse(11, 16, 12, 5, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Hat / Headgear
  if (char.hatStyle === 'khan_xep') {
    ctx.fillStyle = char.accentColor || '#1E293B';
    drawRoundedRect(ctx, -56, -54, 112, 28, 12);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-48, -40);
    ctx.lineTo(48, -40);
    ctx.stroke();
  } else if (char.hatStyle === 'non_la') {
    ctx.fillStyle = '#FDE68A';
    ctx.beginPath();
    ctx.moveTo(-98, -26);
    ctx.lineTo(0, -104);
    ctx.lineTo(98, -26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (char.hatStyle === 'mu_canh_chuon') {
    ctx.fillStyle = '#1E293B';
    drawRoundedRect(ctx, -46, -68, 92, 42, 12);
    ctx.fill();
    ctx.stroke();
    // Dragonfly wings
    ctx.fillStyle = '#334155';
    drawRoundedRect(ctx, -96, -56, 52, 16, 8);
    ctx.fill();
    ctx.stroke();
    drawRoundedRect(ctx, 44, -56, 52, 16, 8);
    ctx.fill();
    ctx.stroke();
  } else if (char.hatStyle === 'khan_mo_qua') {
    ctx.fillStyle = '#1E1B18';
    ctx.beginPath();
    ctx.moveTo(-58, -8);
    ctx.quadraticCurveTo(0, -72, 58, -8);
    ctx.lineTo(46, -42);
    ctx.quadraticCurveTo(0, -64, -46, -42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore(); // end head
  ctx.restore(); // end character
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

  // Subtle parchment gradient backdrop
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#F8FAFC');
  grad.addColorStop(1, '#E2E8F0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const scale = Math.min(w / 240, h / 370);
  drawFolkCharacter(ctx, char, w * 0.5, h * 0.92, scale, timeSec, {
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

export function renderShortsFrame(
  ctx: CanvasRenderingContext2D,
  project: StoryProject,
  timeline: TimelinePlan,
  timeSec: number,
  options?: { showSafeZone?: boolean }
) {
  const W = SHORTS_WIDTH;
  const H = SHORTS_HEIGHT;

  // Find active segment & active line
  const activeSegRange =
    timeline.segmentRanges.find((r) => timeSec >= r.startSec && timeSec < r.endSec) ??
    timeline.segmentRanges[timeline.segmentRanges.length - 1];

  const activeLineRange =
    timeline.timedLines.find((l) => timeSec >= l.startSec && timeSec < l.endSec) ??
    timeline.timedLines[timeline.timedLines.length - 1];

  if (!activeSegRange) {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, W, H);
    return;
  }

  const seg = activeSegRange.segment;
  const segDur = Math.max(0.5, activeSegRange.endSec - activeSegRange.startSec);
  const segProgress = Math.max(0, Math.min(1, (timeSec - activeSegRange.startSec) / segDur));

  // 1. Background with smooth Ken Burns camera motion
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

  const bgImg = getSettingImage(seg.settingId);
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

  // Time of day lighting glaze
  ctx.fillStyle = getTimeOfDayTint(seg.timeOfDay);
  ctx.fillRect(0, 0, W, H);

  // Subtle ambient ground gradient for character legibility
  const groundGrad = ctx.createLinearGradient(0, H * 0.55, 0, H);
  groundGrad.addColorStop(0, 'rgba(15, 23, 42, 0)');
  groundGrad.addColorStop(1, 'rgba(15, 23, 42, 0.55)');
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, H * 0.55, W, H * 0.45);

  // 2. Scene Prop
  drawSceneProp(ctx, seg.sceneProp, timeSec);

  // 3. Consistent Characters on Stage
  const activeLine = activeLineRange?.line;
  const charIds =
    activeLine?.characterIdsOnScreen && activeLine.characterIdsOnScreen.length > 0
      ? activeLine.characterIdsOnScreen
      : project.characters.slice(0, 2).map((c) => c.id);

  const visibleChars = charIds
    .map((id) => project.characters.find((c) => c.id === id))
    .filter((c): c is CharacterDNA => Boolean(c))
    .slice(0, 3);

  const positionsByCount: Record<number, { x: number; y: number; scale: number; flip: boolean }[]> = {
    1: [{ x: W * 0.5, y: 1210, scale: 1.55, flip: false }],
    2: [
      { x: W * 0.28, y: 1200, scale: 1.38, flip: false },
      { x: W * 0.72, y: 1200, scale: 1.38, flip: true },
    ],
    3: [
      { x: W * 0.22, y: 1180, scale: 1.22, flip: false },
      { x: W * 0.5, y: 1225, scale: 1.3, flip: false },
      { x: W * 0.78, y: 1180, scale: 1.22, flip: true },
    ],
  };

  const slots = positionsByCount[visibleChars.length] || positionsByCount[1];
  visibleChars.forEach((char, idx) => {
    const slot = slots[idx];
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

  // Ambient drifting golden dust motes / leaves
  ctx.fillStyle = 'rgba(254, 240, 138, 0.45)';
  for (let i = 0; i < 10; i++) {
    const mx = ((i * 173 + timeSec * 28) % (W + 80)) - 40;
    const my = ((i * 239 + Math.sin(timeSec + i) * 40 + timeSec * 14) % (H * 0.75)) + 120;
    ctx.beginPath();
    ctx.arc(mx, my, 4 + (i % 3) * 2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore(); // end camera transform

  // 4. Top Hook Banner (Lacquer-red & gold plaque in top safe zone)
  ctx.save();
  const bannerText = project.hookBanner.toUpperCase();
  ctx.font = '700 40px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif';
  const textMetrics = ctx.measureText(bannerText);
  const bannerW = Math.min(W - 120, Math.max(480, textMetrics.width + 96));
  const bannerX = (W - bannerW) / 2;
  const bannerY = 128;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  drawRoundedRect(ctx, bannerX, bannerY, bannerW, 84, 20);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#F59E0B';
  ctx.stroke();

  // Small crimson accent bar on top edge
  ctx.fillStyle = '#DC2626';
  drawRoundedRect(ctx, bannerX + 24, bannerY - 12, 180, 28, 8);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TRUYỆN CƯỜI DÂN GIAN', bannerX + 114, bannerY + 2);

  ctx.fillStyle = '#FEF08A';
  ctx.font = '700 38px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(bannerText, W / 2, bannerY + 48, bannerW - 48);
  ctx.restore();

  // 5. Burned-in Automated Vietnamese Subtitles (Shorts Safe Lower-Middle Zone)
  if (activeLine && activeLine.subtitleText) {
    ctx.save();
    const isNarrator = activeLine.speakerId === 'narrator';
    const speakerLabel = isNarrator ? 'Người kể' : activeLine.speakerName;
    const lineDur = Math.max(0.2, activeLineRange.endSec - activeLineRange.startSec);
    const lineProg = Math.max(0, Math.min(1, (timeSec - activeLineRange.startSec) / lineDur));

    ctx.font = '700 46px "Plus Jakarta Sans", "Noto Sans", sans-serif';
    const wrapped = wrapVietnameseText(ctx, activeLine.subtitleText, W - 180);
    const lineHeight = 60;
    const boxH = wrapped.length * lineHeight + 68;
    const boxY = 1355 - boxH / 2;

    // Measured contrast scrim
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    drawRoundedRect(ctx, 76, boxY, W - 152, boxH, 24);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.stroke();

    // Speaker name label
    ctx.fillStyle = isNarrator ? '#93C5FD' : '#FDE047';
    ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(speakerLabel, W / 2, boxY + 16);

    // Karaoke-highlighted words
    const allWords = activeLine.subtitleText.trim().split(/\s+/);
    const activeWordIdx = Math.floor(lineProg * allWords.length);
    let globalWordCursor = 0;

    ctx.font = '700 46px "Plus Jakarta Sans", "Noto Sans", sans-serif';
    wrapped.forEach((rowText, rowIdx) => {
      const rowWords = rowText.split(/\s+/);
      const totalRowWidth = ctx.measureText(rowText).width;
      let cursorX = (W - totalRowWidth) / 2;
      const rowY = boxY + 54 + rowIdx * lineHeight;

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

  // 6. Subtle progress bar at very bottom
  const totalProg = Math.max(0, Math.min(1, timeSec / timeline.totalDurationSec));
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(0, H - 10, W, 10);
  ctx.fillStyle = '#EF4444';
  ctx.fillRect(0, H - 10, W * totalProg, 10);

  // 7. Optional YouTube Shorts Safe-Zone Preview Guide (never shown during export)
  if (options?.showSafeZone) {
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 10]);
    // Right action buttons area
    ctx.strokeRect(W - 150, H - 720, 130, 520);
    // Bottom caption / title zone
    ctx.strokeRect(24, H - 300, W - 185, 250);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Vùng nút YouTube Shorts', W - 290, H - 740);
    ctx.fillText('Vùng mô tả Shorts', 36, H - 315);
    ctx.restore();
  }
}
