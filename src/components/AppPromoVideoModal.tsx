import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpLeft,
  Check,
  Download,
  Film,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

import sketchImgUrl from '../assets/images/sketch_apartment_sample_1796038260211.jpg';
import materialsImgUrl from '../assets/images/mall_materials_palette_1796111897463.jpg';
import furnitureImgUrl from '../assets/images/houzz_scandi_ikea_living_1796125342966.jpg';
import lightingImgUrl from '../assets/images/houzz_lighting_gallery_1796125341633.jpg';
import finalRoomImgUrl from '../assets/images/hero_interior_living_1796111896146.jpg';

interface AppPromoVideoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTryInStudio: () => void;
}

const VIDEO_WIDTH = 1280;
const VIDEO_HEIGHT = 720;
const DURATION_MS = 20000;

interface VideoChapter {
  id: string;
  stepNum: string;
  label: string;
  startMs: number;
  endMs: number;
  accent: string;
}

const CHAPTERS: VideoChapter[] = [
  {
    id: 'sketch',
    stepNum: '01',
    label: 'העלאת סקיצה',
    startMs: 0,
    endMs: 4200,
    accent: '#0F7A5C',
  },
  {
    id: 'flooring',
    stepNum: '02',
    label: 'ריצוף וחומרים',
    startMs: 4200,
    endMs: 8800,
    accent: '#C2561A',
  },
  {
    id: 'furniture',
    stepNum: '03',
    label: 'ריהוט ותאורה',
    startMs: 8800,
    endMs: 13600,
    accent: '#0E7490',
  },
  {
    id: 'render',
    stepNum: '04',
    label: 'הדמיה מוכנה',
    startMs: 13600,
    endMs: 20000,
    accent: '#0F7A5C',
  },
];

interface LoadedImages {
  sketch: HTMLImageElement | null;
  materials: HTMLImageElement | null;
  furniture: HTMLImageElement | null;
  lighting: HTMLImageElement | null;
  finalRoom: HTMLImageElement | null;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  w: number,
  h: number,
  zoom = 1,
  panX = 0,
  panY = 0
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  if (img && img.complete && img.naturalWidth > 0) {
    const imgRatio = img.naturalWidth / img.naturalHeight;
    const boxRatio = w / h;
    let drawW = w;
    let drawH = h;

    if (imgRatio > boxRatio) {
      drawH = h * zoom;
      drawW = drawH * imgRatio;
    } else {
      drawW = w * zoom;
      drawH = drawW / imgRatio;
    }

    const drawX = x + (w - drawW) / 2 + panX;
    const drawY = y + (h - drawH) / 2 + panY;
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
  } else {
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, '#162923');
    grad.addColorStop(1, '#263932');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);
  }

  ctx.restore();
}

function drawTopBrandBar(
  ctx: CanvasRenderingContext2D,
  progress: number,
  stepLabel: string,
  accentHex: string
) {
  ctx.save();
  // Subtle top scrim
  const topGrad = ctx.createLinearGradient(0, 0, 0, 120);
  topGrad.addColorStop(0, 'rgba(10, 18, 15, 0.72)');
  topGrad.addColorStop(1, 'rgba(10, 18, 15, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, VIDEO_WIDTH, 120);

  // Top timeline strip
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(48, 22, VIDEO_WIDTH - 96, 4);
  ctx.fillStyle = accentHex;
  ctx.fillRect(VIDEO_WIDTH - 48 - (VIDEO_WIDTH - 96) * progress, 22, (VIDEO_WIDTH - 96) * progress, 4);

  // Brand wordmark (top-right for RTL)
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 30px "Frank Ruhl Libre", Georgia, serif';
  ctx.fillText('myhome', VIDEO_WIDTH - 48, 68);

  // Step indicator (top-left)
  ctx.textAlign = 'left';
  ctx.font = '600 18px "Heebo", system-ui, sans-serif';
  ctx.fillStyle = '#E6F4EE';
  ctx.fillText(stepLabel, 48, 65);
  ctx.restore();
}

function drawBottomCaption(
  ctx: CanvasRenderingContext2D,
  title: string,
  subtitle: string,
  accentHex: string,
  localProgress: number
) {
  ctx.save();
  const enter = easeOutCubic(localProgress * 4);
  const offsetY = (1 - enter) * 26;

  // Measured contrast scrim
  const scrim = ctx.createLinearGradient(0, VIDEO_HEIGHT - 230, 0, VIDEO_HEIGHT);
  scrim.addColorStop(0, 'rgba(8, 15, 13, 0)');
  scrim.addColorStop(0.42, 'rgba(8, 15, 13, 0.72)');
  scrim.addColorStop(1, 'rgba(8, 15, 13, 0.92)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, VIDEO_HEIGHT - 230, VIDEO_WIDTH, 230);

  ctx.globalAlpha = enter;
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';

  // Accent bar beside title
  ctx.fillStyle = accentHex;
  drawRoundedRect(ctx, VIDEO_WIDTH - 56, VIDEO_HEIGHT - 134 + offsetY, 6, 74, 3);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 40px "Frank Ruhl Libre", Georgia, serif';
  ctx.fillText(title, VIDEO_WIDTH - 76, VIDEO_HEIGHT - 96 + offsetY);

  ctx.fillStyle = 'rgba(235, 244, 240, 0.9)';
  ctx.font = '400 22px "Heebo", system-ui, sans-serif';
  ctx.fillText(subtitle, VIDEO_WIDTH - 76, VIDEO_HEIGHT - 60 + offsetY);
  ctx.restore();
}

function renderVideoFrame(
  ctx: CanvasRenderingContext2D,
  timeMs: number,
  images: LoadedImages
) {
  const t = Math.max(0, Math.min(DURATION_MS, timeMs));
  const totalProgress = t / DURATION_MS;

  ctx.clearRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);
  ctx.fillStyle = '#0E1714';
  ctx.fillRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);

  // SCENE 1: 0 - 4200ms — Upload Sketch & Detect Lines
  if (t < 4200) {
    const p = t / 4200;
    const zoom = 1.02 + p * 0.08;
    drawCoverImage(ctx, images.sketch, 0, 0, VIDEO_WIDTH, VIDEO_HEIGHT, zoom, -p * 18, 0);

    // Subtle architectural tint overlay
    ctx.fillStyle = 'rgba(11, 22, 19, 0.32)';
    ctx.fillRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);

    // Animated blueprint scan line sweeping across the sketch
    const scanPhase = easeInOutCubic(clamp01((p - 0.12) / 0.72));
    const scanX = VIDEO_WIDTH - scanPhase * VIDEO_WIDTH;
    ctx.save();
    const beamGrad = ctx.createLinearGradient(scanX - 90, 0, scanX + 20, 0);
    beamGrad.addColorStop(0, 'rgba(34, 197, 139, 0)');
    beamGrad.addColorStop(0.85, 'rgba(34, 197, 139, 0.28)');
    beamGrad.addColorStop(1, 'rgba(94, 234, 212, 0.92)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(scanX - 90, 0, 110, VIDEO_HEIGHT);

    ctx.strokeStyle = '#5EEAD4';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(scanX, 0);
    ctx.lineTo(scanX, VIDEO_HEIGHT);
    ctx.stroke();

    // Detected architectural node markers appearing behind the scanline
    const nodes = [
      { x: 930, y: 245, label: 'חלון חזית · אור יום' },
      { x: 640, y: 310, label: 'אזור סלון · 4.8×4.2 מ׳' },
      { x: 350, y: 265, label: 'קו מטבח ואי' },
    ];
    for (const node of nodes) {
      if (scanX <= node.x + 20) {
        const nodeAlpha = easeOutCubic(clamp01((node.x + 20 - scanX) / 140));
        ctx.save();
        ctx.globalAlpha = nodeAlpha;
        ctx.fillStyle = '#34D399';
        ctx.beginPath();
        ctx.arc(node.x, node.y, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
        ctx.lineWidth = 6;
        ctx.stroke();

        ctx.direction = 'rtl';
        ctx.font = '600 18px "Heebo", system-ui, sans-serif';
        const tw = ctx.measureText(node.label).width;
        drawRoundedRect(ctx, node.x - tw / 2 - 16, node.y - 46, tw + 32, 34, 8);
        ctx.fillStyle = 'rgba(13, 28, 24, 0.88)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.65)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#ECFDF5';
        ctx.textAlign = 'center';
        ctx.fillText(node.label, node.x, node.y - 23);
        ctx.restore();
      }
    }
    ctx.restore();

    // Floating Upload UI Card on top-right
    const cardEnter = easeOutCubic(clamp01(p * 3.5));
    ctx.save();
    ctx.globalAlpha = cardEnter;
    const cardX = VIDEO_WIDTH - 410;
    const cardY = 108 + (1 - cardEnter) * 18;
    drawRoundedRect(ctx, cardX, cardY, 362, 112, 14);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.fill();
    ctx.strokeStyle = '#0F7A5C';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0F7A5C';
    ctx.font = '700 16px "Heebo", system-ui, sans-serif';
    ctx.fillText('העלאת סקיצה · סטודיו myhome', cardX + 340, cardY + 36);

    ctx.fillStyle = '#1F2422';
    ctx.font = '500 18px "Heebo", system-ui, sans-serif';
    ctx.fillText(p > 0.58 ? '✓ קווי הקירות והפתחים זוהו בהצלחה' : 'סורק מפתחי חלונות וקירות...', cardX + 340, cardY + 66);

    // Progress bar inside card
    const barW = 318;
    const barFill = clamp01(p * 1.65) * barW;
    drawRoundedRect(ctx, cardX + 22, cardY + 84, barW, 8, 4);
    ctx.fillStyle = '#E2ECE7';
    ctx.fill();
    drawRoundedRect(ctx, cardX + 22 + (barW - barFill), cardY + 84, barFill, 8, 4);
    ctx.fillStyle = '#0F7A5C';
    ctx.fill();
    ctx.restore();

    drawTopBrandBar(ctx, totalProgress, 'שלב 01 / 04 · העלאת סקיצה', '#34D399');
    drawBottomCaption(
      ctx,
      'מעלים סקיצה או צילום של הדירה',
      'הסטודיו מזהה את קווי הבית, החלונות וכיוון האור הטבעי בלחיצה אחת',
      '#34D399',
      p
    );
    return;
  }

  // SCENE 2: 4200 - 8800ms — Flooring & Materials Selection
  if (t < 8800) {
    const p = (t - 4200) / 4600;
    const zoom = 1.03 + p * 0.08;
    drawCoverImage(ctx, images.materials, 0, 0, VIDEO_WIDTH, VIDEO_HEIGHT, zoom, p * 20, -p * 10);

    // Subtle fade-in from Scene 1 during first 450ms
    if (p < 0.1) {
      ctx.save();
      ctx.globalAlpha = 1 - p / 0.1;
      drawCoverImage(ctx, images.sketch, 0, 0, VIDEO_WIDTH, VIDEO_HEIGHT, 1.1);
      ctx.restore();
    }

    ctx.fillStyle = 'rgba(15, 19, 17, 0.34)';
    ctx.fillRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);

    // Animated Flooring & Finish Swatch Selector Board
    const swatches = [
      { title: 'אבן טרוורטין מט', sub: '120×120 ס״מ · סלון', color: '#DCD2C1' },
      { title: 'פרקט אלון טבעי', sub: 'פישבון · חדרי שינה', color: '#C29A70' },
      { title: 'טיח מינרלי חם', sub: 'קיר כוח · גוון חול', color: '#E8E1D5' },
      { title: 'פרופיל בלגי שחור', sub: 'אלומיניום ופתחים', color: '#272C2B' },
    ];
    const activeSwatchIndex = Math.min(3, Math.floor(p * 4.2));

    const boardW = 1040;
    const cardW = 242;
    const gap = 24;
    const startX = (VIDEO_WIDTH - boardW) / 2;
    const baseY = 235;

    swatches.forEach((sw, idx) => {
      const cardEnter = easeOutCubic(clamp01((p - idx * 0.07) * 4));
      const isSelected = idx === activeSwatchIndex;
      const x = VIDEO_WIDTH - startX - (idx + 1) * cardW - idx * gap;
      const y = baseY + (1 - cardEnter) * 34 + (isSelected ? -10 : 0);

      ctx.save();
      ctx.globalAlpha = cardEnter;
      drawRoundedRect(ctx, x, y, cardW, 196, 16);
      ctx.fillStyle = 'rgba(255, 252, 248, 0.96)';
      ctx.fill();
      ctx.strokeStyle = isSelected ? '#C2561A' : 'rgba(255,255,255,0.4)';
      ctx.lineWidth = isSelected ? 4 : 1.5;
      ctx.stroke();

      // Swatch color block
      drawRoundedRect(ctx, x + 14, y + 14, cardW - 28, 96, 10);
      ctx.fillStyle = sw.color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.1)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Subtle diagonal texture sheen on material block
      ctx.save();
      drawRoundedRect(ctx, x + 14, y + 14, cardW - 28, 96, 10);
      ctx.clip();
      const sheen = ctx.createLinearGradient(x + 14, y + 14, x + cardW - 14, y + 110);
      sheen.addColorStop(0, 'rgba(255,255,255,0.28)');
      sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
      sheen.addColorStop(1, 'rgba(0,0,0,0.1)');
      ctx.fillStyle = sheen;
      ctx.fillRect(x + 14, y + 14, cardW - 28, 96);
      ctx.restore();

      if (isSelected) {
        drawRoundedRect(ctx, x + 22, y + 22, 86, 26, 6);
        ctx.fillStyle = '#C2561A';
        ctx.fill();
        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 13px "Heebo", system-ui, sans-serif';
        ctx.fillText('נבחר ✓', x + 65, y + 40);
      }

      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#1F2422';
      ctx.font = '700 20px "Heebo", system-ui, sans-serif';
      ctx.fillText(sw.title, x + cardW - 18, y + 144);

      ctx.fillStyle = '#555B58';
      ctx.font = '400 15px "Heebo", system-ui, sans-serif';
      ctx.fillText(sw.sub, x + cardW - 18, y + 172);
      ctx.restore();
    });

    drawTopBrandBar(ctx, totalProgress, 'שלב 02 / 04 · ריצוף וחומרים', '#FB923C');
    drawBottomCaption(
      ctx,
      'בוחרים ריצוף, חיפויים ופלטת גוונים',
      'מתנסים בטרוורטין, פרקט אלון, חיפויי קיר ותאורה לפי סגנון העיצוב שלכם',
      '#FB923C',
      p
    );
    return;
  }

  // SCENE 3: 8800 - 13600ms — Furniture & Lighting from Real Mall Inventory
  if (t < 13600) {
    const p = (t - 8800) / 4800;
    const zoom = 1.02 + p * 0.08;
    drawCoverImage(ctx, images.furniture, 0, 0, VIDEO_WIDTH, VIDEO_HEIGHT, zoom, -p * 14, p * 8);

    if (p < 0.1) {
      ctx.save();
      ctx.globalAlpha = 1 - p / 0.1;
      drawCoverImage(ctx, images.materials, 0, 0, VIDEO_WIDTH, VIDEO_HEIGHT, 1.11);
      ctx.restore();
    }

    ctx.fillStyle = 'rgba(10, 18, 22, 0.25)';
    ctx.fillRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);

    // Inset lighting preview card on top-left
    const insetEnter = easeOutCubic(clamp01((p - 0.15) * 3.5));
    ctx.save();
    ctx.globalAlpha = insetEnter;
    const ix = 48;
    const iy = 104 + (1 - insetEnter) * 18;
    drawRoundedRect(ctx, ix, iy, 232, 166, 14);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fill();
    ctx.strokeStyle = '#0E7490';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.save();
    drawRoundedRect(ctx, ix + 8, iy + 8, 216, 112, 9);
    ctx.clip();
    drawCoverImage(ctx, images.lighting, ix + 8, iy + 8, 216, 112, 1.05 + p * 0.05);
    ctx.restore();

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0E7490';
    ctx.font = '700 14px "Heebo", system-ui, sans-serif';
    ctx.fillText('תאורת אווירה · 3000K חם', ix + 220, iy + 146);
    ctx.restore();

    // Animated furniture callout tags
    const tags = [
      { x: 870, y: 390, title: 'ספת פשתן מודולרית', meta: '240×95 ס״מ · במלאי', delay: 0.12 },
      { x: 605, y: 465, title: 'שולחן קפה עץ אלון', meta: '120×70 ס״מ · התאמה לסגנון', delay: 0.34 },
      { x: 960, y: 245, title: 'סט סקנדינבי מותאם תקציב', meta: 'הוספה ישירה לסל ולמתכנן', delay: 0.56 },
    ];

    tags.forEach((tag) => {
      const tp = easeOutCubic(clamp01((p - tag.delay) * 4));
      if (tp <= 0) return;
      ctx.save();
      ctx.globalAlpha = tp;

      // Anchor pin dot
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(tag.x, tag.y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Callout box
      const bw = 278;
      const bh = 64;
      const bx = Math.min(VIDEO_WIDTH - bw - 40, Math.max(40, tag.x - bw / 2));
      const by = tag.y - bh - 18 + (1 - tp) * 14;

      drawRoundedRect(ctx, bx, by, bw, bh, 12);
      ctx.fillStyle = 'rgba(13, 24, 28, 0.9)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 17px "Heebo", system-ui, sans-serif';
      ctx.fillText(tag.title, bx + bw - 16, by + 27);

      ctx.fillStyle = '#7DD3FC';
      ctx.font = '500 14px "Heebo", system-ui, sans-serif';
      ctx.fillText(tag.meta, bx + bw - 16, by + 50);
      ctx.restore();
    });

    drawTopBrandBar(ctx, totalProgress, 'שלב 03 / 04 · ריהוט ותאורה מהקניון', '#38BDF8');
    drawBottomCaption(
      ctx,
      'משלבים ריהוט, תאורה וסטים מהקניון',
      'פריטים אמיתיים עם מידות מדויקות, מחיר מעודכן ובדיקת זמינות במלאי',
      '#38BDF8',
      p
    );
    return;
  }

  // SCENE 4: 13600 - 17600ms — Dramatic Before / After Wipe (Sketch -> Final Visualization)
  if (t < 17600) {
    const p = (t - 13600) / 4000;
    const wipeProgress = easeInOutCubic(clamp01((p - 0.08) / 0.76));
    // Wipe from right (RTL start) to left revealing the final rendered interior
    const splitX = VIDEO_WIDTH * (1 - wipeProgress);

    // Underlying "BEFORE" sketch
    drawCoverImage(ctx, images.sketch, 0, 0, VIDEO_WIDTH, VIDEO_HEIGHT, 1.04 + p * 0.04);

    // Revealed "AFTER" sunlit finished room on the right of splitX
    ctx.save();
    ctx.beginPath();
    ctx.rect(splitX, 0, VIDEO_WIDTH - splitX, VIDEO_HEIGHT);
    ctx.clip();
    drawCoverImage(ctx, images.finalRoom, 0, 0, VIDEO_WIDTH, VIDEO_HEIGHT, 1.04 + p * 0.04);
    ctx.restore();

    // Glowing architectural divider line + handle
    if (wipeProgress > 0.02 && wipeProgress < 0.98) {
      ctx.save();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 4;
      ctx.shadowColor = 'rgba(15, 122, 92, 0.8)';
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(splitX, 0);
      ctx.lineTo(splitX, VIDEO_HEIGHT);
      ctx.stroke();

      // Center handle circle
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#0F7A5C';
      ctx.beginPath();
      ctx.arc(splitX, VIDEO_HEIGHT / 2 - 20, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Arrows inside handle
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 18px "Heebo", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⇄', splitX, VIDEO_HEIGHT / 2 - 14);
      ctx.restore();
    }

    // Clean Before / After badges
    ctx.save();
    ctx.direction = 'rtl';
    if (splitX > 210) {
      drawRoundedRect(ctx, 48, 108, 176, 40, 10);
      ctx.fillStyle = 'rgba(15, 23, 20, 0.82)';
      ctx.fill();
      ctx.fillStyle = '#E2ECE7';
      ctx.font = '600 17px "Heebo", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('לפני · סקיצה', 48 + 88, 134);
    }
    if (VIDEO_WIDTH - splitX > 240) {
      drawRoundedRect(ctx, VIDEO_WIDTH - 252, 108, 204, 40, 10);
      ctx.fillStyle = 'rgba(15, 122, 92, 0.92)';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 17px "Heebo", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('אחרי · הדמיית myhome', VIDEO_WIDTH - 150, 134);
    }
    ctx.restore();

    drawTopBrandBar(ctx, totalProgress, 'שלב 04 / 04 · ההדמיה מוכנה!', '#34D399');
    drawBottomCaption(
      ctx,
      'מסקיצה להדמיה פוטו-ריאליסטית בשניות',
      'כולל ריצוף, ריהוט, תאורה, רשימת קניות PDF ותכנון חדר אינטראקטיבי',
      '#34D399',
      p
    );
    return;
  }

  // SCENE 5: 17600 - 20000ms — Crisp Brand Outro Card
  const p = (t - 17600) / 2400;
  const enter = easeOutCubic(clamp01(p * 2.5));

  // Background image faded gently into deep botanical editorial canvas
  drawCoverImage(ctx, images.finalRoom, 0, 0, VIDEO_WIDTH, VIDEO_HEIGHT, 1.08 + p * 0.03);
  const outroGrad = ctx.createLinearGradient(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);
  outroGrad.addColorStop(0, 'rgba(12, 24, 20, 0.9)');
  outroGrad.addColorStop(0.5, 'rgba(15, 38, 31, 0.88)');
  outroGrad.addColorStop(1, 'rgba(24, 28, 26, 0.93)');
  ctx.fillStyle = outroGrad;
  ctx.fillRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);

  // Subtle sunlit warm glow
  const glow = ctx.createRadialGradient(
    VIDEO_WIDTH / 2,
    VIDEO_HEIGHT / 2 - 40,
    40,
    VIDEO_WIDTH / 2,
    VIDEO_HEIGHT / 2 - 40,
    480
  );
  glow.addColorStop(0, 'rgba(52, 211, 153, 0.16)');
  glow.addColorStop(1, 'rgba(52, 211, 153, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);

  ctx.save();
  ctx.globalAlpha = enter;
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';

  const shiftY = (1 - enter) * 20;

  ctx.fillStyle = '#5EEAD4';
  ctx.font = '600 84px "Frank Ruhl Libre", Georgia, serif';
  ctx.fillText('myhome', VIDEO_WIDTH / 2, 305 + shiftY);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '500 34px "Heebo", system-ui, sans-serif';
  ctx.fillText('מעצבים ומרהטים את הבית בקלות — ישירות מהסקיצה', VIDEO_WIDTH / 2, 370 + shiftY);

  // Clean unboxed step summary with middots
  ctx.fillStyle = '#FDE68A';
  ctx.font = '500 22px "Heebo", system-ui, sans-serif';
  ctx.fillText('סקיצה  ·  ריצוף וחומרים  ·  ריהוט ותאורה  ·  הדמיה והזמנה', VIDEO_WIDTH / 2, 434 + shiftY);

  // CTA visual pill in outro
  drawRoundedRect(ctx, VIDEO_WIDTH / 2 - 170, 480 + shiftY, 340, 56, 12);
  ctx.fillStyle = '#0F7A5C';
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 22px "Heebo", system-ui, sans-serif';
  ctx.fillText('התחילו עכשיו בסטודיו ההדמיה', VIDEO_WIDTH / 2, 516 + shiftY);
  ctx.restore();

  drawTopBrandBar(ctx, totalProgress, 'myhome · סרטון הדרכה קצר', '#5EEAD4');
}

function formatTime(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  const mm = Math.floor(sec / 60)
    .toString()
    .padStart(2, '0');
  const ss = (sec % 60).toString().padStart(2, '0');
  return `${mm}:${ss}`;
}

export const AppPromoVideoModal: React.FC<AppPromoVideoModalProps> = ({
  isOpen,
  onClose,
  onTryInStudio,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imagesRef = useRef<LoadedImages>({
    sketch: null,
    materials: null,
    furniture: null,
    lighting: null,
    finalRoom: null,
  });

  const [imagesReady, setImagesReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportDoneMessage, setExportDoneMessage] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const timeRef = useRef(0);
  const isPlayingRef = useRef(true);
  const soundEnabledRef = useRef(false);
  const lastSceneIdxRef = useRef(-1);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const exportingRef = useRef(false);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // Subtle synthesized chime on scene transitions when sound is enabled
  const playSceneChime = useCallback((sceneIndex: number) => {
    if (!soundEnabledRef.current) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      const chords: number[][] = [
        [261.63, 329.63, 392.0], // C major
        [293.66, 369.99, 440.0], // D major
        [329.63, 415.3, 493.88], // E major
        [349.23, 440.0, 523.25], // F major
        [392.0, 493.88, 587.33], // G major warm resolution
      ];
      const notes = chords[sceneIndex % chords.length];
      const now = ctx.currentTime;

      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.06);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.035, now + idx * 0.06 + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.06 + 0.9);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.06);
        osc.stop(now + idx * 0.06 + 0.95);
      });
    } catch {
      // Ignore audio errors if blocked by browser autoplay policy
    }
  }, []);

  // Preload all scene images when modal opens
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const entries: Array<[keyof LoadedImages, string]> = [
      ['sketch', sketchImgUrl],
      ['materials', materialsImgUrl],
      ['furniture', furnitureImgUrl],
      ['lighting', lightingImgUrl],
      ['finalRoom', finalRoomImgUrl],
    ];

    Promise.all(
      entries.map(
        ([key, src]) =>
          new Promise<void>((resolve) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
              imagesRef.current[key] = img;
              resolve();
            };
            img.onerror = () => {
              imagesRef.current[key] = null;
              resolve();
            };
            img.src = src;
          })
      )
    ).then(() => {
      if (!cancelled) {
        setImagesReady(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  // Reset playback state when opening modal
  useEffect(() => {
    if (isOpen) {
      timeRef.current = 0;
      lastSceneIdxRef.current = -1;
      setCurrentTimeMs(0);
      setIsPlaying(true);
      setExportDoneMessage(null);
      setExportError(null);
    } else {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      exportingRef.current = false;
      setIsExporting(false);
    }
  }, [isOpen]);

  // Main animation loop
  useEffect(() => {
    if (!isOpen) return;
    let rafId = 0;
    let lastTimestamp = performance.now();

    const tick = (now: number) => {
      const delta = Math.min(80, now - lastTimestamp);
      lastTimestamp = now;

      if (isPlayingRef.current) {
        timeRef.current += delta;
        if (timeRef.current >= DURATION_MS) {
          timeRef.current = DURATION_MS;
          if (exportingRef.current) {
            if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
              mediaRecorderRef.current.stop();
            }
            exportingRef.current = false;
            setIsExporting(false);
            setIsPlaying(false);
          } else {
            // Loop cleanly during normal preview
            timeRef.current = 0;
            lastSceneIdxRef.current = -1;
          }
        }
        setCurrentTimeMs(timeRef.current);
        if (exportingRef.current) {
          setExportProgress(Math.round((timeRef.current / DURATION_MS) * 100));
        }
      }

      // Trigger subtle chime when crossing into a new scene
      const sceneIdx =
        timeRef.current < 4200
          ? 0
          : timeRef.current < 8800
            ? 1
            : timeRef.current < 13600
              ? 2
              : timeRef.current < 17600
                ? 3
                : 4;
      if (sceneIdx !== lastSceneIdxRef.current && isPlayingRef.current) {
        lastSceneIdxRef.current = sceneIdx;
        playSceneChime(sceneIdx);
      }

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        renderVideoFrame(ctx, timeRef.current, imagesRef.current);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isOpen, imagesReady, playSceneChime]);

  function handleJumpTo(ms: number) {
    if (exportingRef.current) return;
    timeRef.current = Math.max(0, Math.min(DURATION_MS, ms));
    lastSceneIdxRef.current = -1;
    setCurrentTimeMs(timeRef.current);
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (ctx) {
      renderVideoFrame(ctx, timeRef.current, imagesRef.current);
    }
  }

  function handleTogglePlay() {
    if (exportingRef.current) return;
    if (timeRef.current >= DURATION_MS) {
      timeRef.current = 0;
      lastSceneIdxRef.current = -1;
    }
    setIsPlaying((prev) => !prev);
  }

  function handleReplay() {
    if (exportingRef.current) return;
    timeRef.current = 0;
    lastSceneIdxRef.current = -1;
    setCurrentTimeMs(0);
    setIsPlaying(true);
  }

  function handleExportVideo() {
    const canvas = canvasRef.current;
    if (!canvas || exportingRef.current) return;

    setExportError(null);
    setExportDoneMessage(null);

    if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
      setExportError('הדפדפן הנוכחי אינו תומך בהורדת וידאו ישירה. ניתן לצפות בסרטון כאן בכל עת.');
      return;
    }

    const mimeCandidates = [
      'video/mp4;codecs=avc1',
      'video/mp4',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
    ];
    const selectedMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';

    try {
      const stream = canvas.captureStream(30);
      const recorder = selectedMime
        ? new MediaRecorder(stream, { mimeType: selectedMime, videoBitsPerSecond: 4_500_000 })
        : new MediaRecorder(stream);

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        if (chunks.length === 0) return;
        const mimeType = selectedMime || 'video/webm';
        const blob = new Blob(chunks, { type: mimeType });
        const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `myhome-sketch-to-render.${ext}`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
        setExportDoneMessage(`קובץ הסרטון הורד בהצלחה (${ext.toUpperCase()})`);
      };

      mediaRecorderRef.current = recorder;
      exportingRef.current = true;
      setIsExporting(true);
      setExportProgress(0);
      timeRef.current = 0;
      lastSceneIdxRef.current = -1;
      setCurrentTimeMs(0);
      setIsPlaying(true);

      recorder.start(250);
    } catch {
      exportingRef.current = false;
      setIsExporting(false);
      setExportError('לא ניתן היה להתחיל את ייצוא הווידאו בדפדפן זה.');
    }
  }

  if (!isOpen) return null;

  const activeChapter =
    CHAPTERS.find((c) => currentTimeMs >= c.startMs && currentTimeMs < c.endMs) ??
    CHAPTERS[CHAPTERS.length - 1];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-xs sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="promo-video-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#DCE5DF] bg-white shadow-2xl dark:border-[#243630] dark:bg-[#121C19]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#E6EAE7] px-4 py-3.5 sm:px-6 dark:border-[#22322D]">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#ECF9F3] text-[#0F7A5C] dark:bg-[#193028] dark:text-[#34D399]">
              <Film className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h2
                id="promo-video-title"
                className="truncate font-display text-lg font-medium text-[#1F2422] sm:text-xl dark:text-[#EDF4F0]"
              >
                איך עובדת myhome? מסקיצה להדמיה ב-20 שניות
              </h2>
              <p className="truncate text-xs text-[#555B58] dark:text-[#9EB2AA]">
                העלאת סקיצה · בחירת ריצוף וחומרים · התאמת ריהוט ותאורה · הפקת הדמיה מלאה
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="סגור חלון סרטון"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#DCDFD9] text-[#4A504D] transition-colors hover:bg-[#F4F7F5] hover:text-[#1F2422] dark:border-[#2B3E38] dark:text-[#C5D5CE] dark:hover:bg-[#1A2924] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Video Viewport + Controls */}
        <div className="overflow-y-auto p-4 sm:p-6">
          <div className="relative overflow-hidden rounded-xl border border-[#1E332C] bg-[#0E1714] shadow-lg">
            <canvas
              ref={canvasRef}
              width={VIDEO_WIDTH}
              height={VIDEO_HEIGHT}
              onClick={handleTogglePlay}
              className="block aspect-video w-full cursor-pointer"
            />

            {!imagesReady && (
              <div className="absolute inset-0 flex items-center justify-center bg-[#0E1714]/85 text-sm text-[#D1E4DC]">
                <Loader2 className="ml-2 h-4 w-4 animate-spin text-[#34D399]" />
                <span>טוען את סצנות הסרטון...</span>
              </div>
            )}

            {isExporting && (
              <div className="pointer-events-none absolute top-3 right-3 flex items-center gap-2 rounded-lg bg-black/80 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-xs">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#34D399]" />
                <span className="font-mono-nums">מייצא סרטון HD... {exportProgress}%</span>
              </div>
            )}
          </div>

          {/* Interactive Scrubber & Playback Bar */}
          <div className="mt-4 flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <span className="font-mono-nums text-xs font-semibold text-[#1F2422] dark:text-[#EDF4F0]">
                {formatTime(currentTimeMs)}
              </span>
              <input
                type="range"
                min={0}
                max={DURATION_MS}
                step={50}
                value={Math.round(currentTimeMs)}
                disabled={isExporting}
                onChange={(e) => handleJumpTo(Number(e.target.value))}
                aria-label="ציר זמן של הסרטון"
                className="h-2 flex-1 cursor-pointer appearance-none rounded-full bg-[#DCE6E1] accent-[#0F7A5C] disabled:opacity-50 dark:bg-[#243630] dark:accent-[#34D399]"
              />
              <span className="font-mono-nums text-xs text-[#555B58] dark:text-[#9EB2AA]">
                {formatTime(DURATION_MS)}
              </span>
            </div>

            {/* Chapter Quick-Jump Buttons */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {CHAPTERS.map((chapter) => {
                const isCurrent = activeChapter.id === chapter.id;
                return (
                  <button
                    key={chapter.id}
                    type="button"
                    disabled={isExporting}
                    onClick={() => handleJumpTo(chapter.startMs + 50)}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 text-right text-xs font-semibold transition-all disabled:opacity-50 ${
                      isCurrent
                        ? 'border-[#0F7A5C] bg-[#ECF9F3] text-[#0F7A5C] dark:border-[#34D399] dark:bg-[#173028] dark:text-[#6EE7B7]'
                        : 'border-[#E2E6E3] bg-white text-[#4A504D] hover:border-[#0F7A5C]/50 hover:text-[#1F2422] dark:border-[#243530] dark:bg-[#16221E] dark:text-[#B8C9C2] dark:hover:border-[#34D399]/50 dark:hover:text-white'
                    }`}
                  >
                    <span className="truncate">{chapter.label}</span>
                    <span className="font-mono-nums text-[11px] opacity-75">
                      {chapter.stepNum}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Controls & Export Row */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#E8ECE9] pt-3.5 dark:border-[#22322D]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleTogglePlay}
                  className="btn-secondary h-10 px-3.5 text-xs"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      <span>השהה</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      <span>נגן</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleReplay}
                  className="btn-secondary h-10 px-3 text-xs"
                  title="הפעל מההתחלה"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">מההתחלה</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSoundEnabled((prev) => !prev)}
                  className="btn-secondary h-10 px-3 text-xs"
                  title={soundEnabled ? 'השתק צלילי מעבר' : 'הפעל צלילי מעבר'}
                >
                  {soundEnabled ? (
                    <Volume2 className="h-3.5 w-3.5 text-[#0F7A5C] dark:text-[#34D399]" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden sm:inline">{soundEnabled ? 'צליל פעיל' : 'ללא צליל'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isExporting || !imagesReady}
                  onClick={handleExportVideo}
                  className="btn-secondary h-10 px-3.5 text-xs"
                >
                  {isExporting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0F7A5C]" />
                      <span className="font-mono-nums">מקליט ({exportProgress}%)</span>
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5 text-[#C2561A] dark:text-[#FB923C]" />
                      <span>הורד סרטון (HD)</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onTryInStudio();
                  }}
                  className="btn-primary h-10 px-4 text-xs"
                >
                  <span>נסה עכשיו בסטודיו</span>
                  <ArrowUpLeft className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {exportDoneMessage && (
              <div className="flex items-center gap-2 rounded-lg border border-[#A7E0C8] bg-[#ECF9F3] px-3 py-2 text-xs font-medium text-[#0F7A5C] dark:border-[#245A47] dark:bg-[#142C24] dark:text-[#6EE7B7]">
                <Check className="h-4 w-4 shrink-0" />
                <span>{exportDoneMessage}</span>
              </div>
            )}

            {exportError && (
              <div className="rounded-lg border border-[#F3B5A8] bg-[#FFF4F1] px-3 py-2 text-xs text-[#9A3412] dark:border-[#6B2D20] dark:bg-[#2B1612] dark:text-[#FCA5A5]">
                {exportError}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
