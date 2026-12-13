import { jsPDF } from 'jspdf';
import type {
  Apartment,
  FavoriteEntry,
  HomeInventoryItem,
  Product,
  Store,
} from '../types';
import { INV_STATUS_HE } from './exportReport';

export interface BrandedShoppingListOptions {
  apartment: Apartment;
  inventory: HomeInventoryItem[];
  products: Product[];
  stores: Store[];
  favorites?: FavoriteEntry[];
  includeFavorites?: boolean;
  projectLogoDataUrl?: string | null;
  preparedByLabel?: string;
}

interface ShoppingListEntry {
  id: string;
  productName: string;
  sku: string;
  storeName: string;
  storeId?: string;
  category: string;
  room: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  totalPrice: number;
  statusLabel: string;
  dimensions: string;
  material: string;
  leadTimeDays: number;
  colorHex: string;
  imageUrl: string;
  purchaseUrl: string;
  sourceKind: 'inventory' | 'favorite';
}

interface PdfLinkRect {
  pageIndex: number;
  xPx: number;
  yPx: number;
  wPx: number;
  hPx: number;
  url: string;
}

const PAGE_W = 1240;
const PAGE_H = 1754;
const MARGIN_X = 68;
const MARGIN_TOP = 64;
const MARGIN_BOTTOM = 76;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const RIGHT_X = PAGE_W - MARGIN_X;

const STORE_WEBSITE_DIRECTORY: Array<{ match: RegExp; baseUrl: string }> = [
  { match: /ikea|איקאה/i, baseUrl: 'https://www.ikea.com/il/he/' },
  { match: /ace|אייס/i, baseUrl: 'https://www.ace.co.il/' },
  { match: /home\s*center|הום\s*סנטר/i, baseUrl: 'https://www.homecenter.co.il/' },
  { match: /נגב|negev/i, baseUrl: 'https://www.negev-group.co.il/' },
  { match: /אלוני|alony/i, baseUrl: 'https://www.alony.co.il/' },
  { match: /רגבה|regba/i, baseUrl: 'https://www.regba.co.il/' },
  { match: /סמל|semel/i, baseUrl: 'https://www.semel-kitchens.co.il/' },
  { match: /פנדור|pandoor/i, baseUrl: 'https://www.pandoor.co.il/' },
  { match: /קליל|klil/i, baseUrl: 'https://www.klil.co.il/' },
  { match: /ביתילי|betili/i, baseUrl: 'https://www.betili.com/' },
  { match: /איי\.?די|iddesign/i, baseUrl: 'https://www.iddesign.co.il/' },
  { match: /טולמנ|tollman/i, baseUrl: 'https://www.tollmans.co.il/' },
  { match: /דלקוב|delkoub/i, baseUrl: 'https://www.delkoub.co.il/' },
  { match: /מחסני\s*תאורה|תאורה|לומינה/i, baseUrl: 'https://www.lighting.co.il/' },
  { match: /רשבל|שיש|אבן/i, baseUrl: 'https://www.caesarstone.co.il/' },
  { match: /שריוני|חוסם|דלתות/i, baseUrl: 'https://www.sls.co.il/' },
];

const CATEGORY_FALLBACK_IMAGE: Record<string, string> = {
  'ריהוט': '/src/assets/images/houzz_scandi_ikea_living_1796125342966.jpg',
  'מטבח ונגרות': '/src/assets/images/mall_kitchen_showcase_1796111896886.jpg',
  'ריצוף וחיפוי': '/src/assets/images/mall_materials_palette_1796111897463.jpg',
  'תאורה': '/src/assets/images/houzz_lighting_gallery_1796125341633.jpg',
  'דלתות וחלונות': '/src/assets/images/houzz_doors_windows_1796125342118.jpg',
};

function sanitizeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function resolveStorePurchaseUrl(
  product: Product | undefined,
  storeName: string,
  productName: string
): string {
  const direct = sanitizeExternalUrl(product?.externalUrl);
  if (direct) return direct;

  const storeHay = `${storeName} ${product?.storeName ?? ''}`;
  for (const entry of STORE_WEBSITE_DIRECTORY) {
    if (entry.match.test(storeHay)) {
      if (entry.baseUrl.includes('ikea.com/il/he')) {
        return `https://www.ikea.com/il/he/search/?q=${encodeURIComponent(productName)}`;
      }
      return entry.baseUrl;
    }
  }

  const origin =
    typeof window !== 'undefined' && /^https?:/i.test(window.location.origin)
      ? window.location.origin
      : 'https://myhome.co.il';
  return `${origin}/#mall-stores`;
}

function resolveDisplayDomain(url: string): string {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, '');
  } catch {
    return 'חנות הקניון';
  }
}

function resolveProductImage(product: Product | undefined, category: string, storeName: string): string {
  if (product?.imageUrl && (product.imageUrl.startsWith('/') || product.imageUrl.startsWith('data:image/'))) {
    return product.imageUrl;
  }
  if (/ikea|איקאה/i.test(storeName)) {
    return '/src/assets/images/houzz_scandi_ikea_living_1796125342966.jpg';
  }
  return CATEGORY_FALLBACK_IMAGE[category] ?? '/src/assets/images/hero_interior_living_1796111896146.jpg';
}

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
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
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, radius);
  ctx.clip();

  const imgRatio = img.width / Math.max(1, img.height);
  const boxRatio = w / Math.max(1, h);
  let drawW = w;
  let drawH = h;
  let offsetX = x;
  let offsetY = y;

  if (imgRatio > boxRatio) {
    drawH = h;
    drawW = h * imgRatio;
    offsetX = x - (drawW - w) / 2;
  } else {
    drawW = w;
    drawH = w / imgRatio;
    offsetY = y - (drawH - h) / 2;
  }

  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
  ctx.restore();
}

function drawContainImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const imgRatio = img.width / Math.max(1, img.height);
  const boxRatio = w / Math.max(1, h);
  let drawW = w;
  let drawH = h;
  if (imgRatio > boxRatio) {
    drawW = w;
    drawH = w / imgRatio;
  } else {
    drawH = h;
    drawW = h * imgRatio;
  }
  const dx = x + (w - drawW) / 2;
  const dy = y + (h - drawH) / 2;
  ctx.drawImage(img, dx, dy, drawW, drawH);
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}...`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}...`;
}

function wrapTextTwoLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): [string, string | null] {
  if (ctx.measureText(text).width <= maxWidth) return [text, null];
  const words = text.split(/\s+/);
  let line1 = '';
  let idx = 0;
  while (idx < words.length) {
    const candidate = line1 ? `${line1} ${words[idx]}` : words[idx];
    if (ctx.measureText(candidate).width <= maxWidth) {
      line1 = candidate;
      idx += 1;
    } else {
      break;
    }
  }
  if (!line1) {
    return [truncateText(ctx, text, maxWidth), null];
  }
  const remainder = words.slice(idx).join(' ');
  return [line1, remainder ? truncateText(ctx, remainder, maxWidth) : null];
}

function formatIls(amount: number): string {
  return `₪${Math.round(amount).toLocaleString('he-IL')}`;
}

function drawDefaultProjectEmblem(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  projectName: string
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, 16);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  // Architectural roof & house frame
  const cx = x + size / 2;
  const cy = y + size / 2;
  ctx.strokeStyle = '#0F4C5C';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Outer blueprint frame
  ctx.beginPath();
  ctx.moveTo(x + 18, cy + 2);
  ctx.lineTo(cx, y + 18);
  ctx.lineTo(x + size - 18, cy + 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x + 24, cy - 2);
  ctx.lineTo(x + 24, y + size - 20);
  ctx.lineTo(x + size - 24, y + size - 20);
  ctx.lineTo(x + size - 24, cy - 2);
  ctx.stroke();

  // Accent amber architectural beam
  ctx.fillStyle = '#C98A3A';
  ctx.fillRect(cx - 12, y + size - 35, 24, 5);

  // Project initials
  const letters = projectName
    .replace(/[^א-תA-Za-z\s]/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('');

  ctx.fillStyle = '#0F4C5C';
  ctx.font = '700 18px "Heebo", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letters || 'MH', cx, cy + 1);
  ctx.restore();
}

export function buildShoppingListEntries(opts: BrandedShoppingListOptions): ShoppingListEntry[] {
  const productById = new Map(opts.products.map((p) => [p.id, p]));
  const productBySku = new Map(opts.products.map((p) => [p.sku.toLowerCase(), p]));

  const aptInventory = opts.inventory.filter((i) => i.apartmentId === opts.apartment.id);
  const entries: ShoppingListEntry[] = [];
  const includedProductIds = new Set<string>();

  for (const item of aptInventory) {
    const matched =
      productById.get(item.productId) ?? productBySku.get(item.sku.toLowerCase());
    includedProductIds.add(item.productId);

    entries.push({
      id: item.id,
      productName: item.productName,
      sku: item.sku,
      storeName: item.storeName,
      storeId: matched?.storeId,
      category: item.category,
      room: item.room,
      quantity: item.quantity,
      unit: matched?.unit ?? 'יחידה',
      unitPrice: item.unitPrice,
      totalPrice: item.quantity * item.unitPrice,
      statusLabel: INV_STATUS_HE[item.status],
      dimensions: matched?.dimensions ?? 'לפי מפרט הספק',
      material: matched?.material ?? 'מפרט קניון מאושר',
      leadTimeDays: matched?.leadTimeDays ?? 7,
      colorHex: matched?.colorHex ?? '#D8D0C2',
      imageUrl: resolveProductImage(matched, item.category, item.storeName),
      purchaseUrl: resolveStorePurchaseUrl(matched, item.storeName, item.productName),
      sourceKind: 'inventory',
    });
  }

  if (opts.includeFavorites && opts.favorites && opts.favorites.length > 0) {
    for (const fav of opts.favorites) {
      if (fav.kind !== 'product') continue;
      if (includedProductIds.has(fav.itemId)) continue;
      const matched = productById.get(fav.itemId);
      if (!matched) continue;
      includedProductIds.add(matched.id);

      entries.push({
        id: `fav-${fav.id}`,
        productName: matched.name,
        sku: matched.sku,
        storeName: matched.storeName,
        storeId: matched.storeId,
        category: matched.category,
        room: 'שמור ב-Ideabook',
        quantity: 1,
        unit: matched.unit,
        unitPrice: matched.price,
        totalPrice: matched.price,
        statusLabel: 'מיועד לרכישה (מועדפים)',
        dimensions: matched.dimensions,
        material: matched.material,
        leadTimeDays: matched.leadTimeDays,
        colorHex: matched.colorHex,
        imageUrl: resolveProductImage(matched, matched.category, matched.storeName),
        purchaseUrl: resolveStorePurchaseUrl(matched, matched.storeName, matched.name),
        sourceKind: 'favorite',
      });
    }
  }

  return entries;
}

export async function exportBrandedShoppingListPdf(
  opts: BrandedShoppingListOptions
): Promise<{ itemsCount: number; totalCost: number }> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const entries = buildShoppingListEntries(opts);
  const totalUnits = entries.reduce((sum, e) => sum + e.quantity, 0);
  const totalCost = entries.reduce((sum, e) => sum + e.totalPrice, 0);
  const remainingBudget = opts.apartment.budgetLimit - totalCost;

  // Preload unique images + optional custom project logo in parallel
  const uniqueUrls = Array.from(new Set(entries.map((e) => e.imageUrl)));
  const imageCache = new Map<string, HTMLImageElement | null>();

  await Promise.all([
    ...uniqueUrls.map(async (url) => {
      const loaded = await loadImageSafe(url);
      imageCache.set(url, loaded);
    }),
    opts.projectLogoDataUrl
      ? loadImageSafe(opts.projectLogoDataUrl).then((img) => {
          imageCache.set('__project_logo__', img);
        })
      : Promise.resolve(),
  ]);

  const pages: HTMLCanvasElement[] = [];
  const pdfLinks: PdfLinkRect[] = [];

  const createPage = () => {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FAF9F6';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    ctx.direction = 'rtl';
    ctx.textBaseline = 'top';
    pages.push(canvas);
    return ctx;
  };

  let ctx = createPage();
  let y = MARGIN_TOP;
  const generatedAt = new Date().toLocaleDateString('he-IL');

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > PAGE_H - MARGIN_BOTTOM) {
      ctx = createPage();
      y = MARGIN_TOP;

      // Compact branded continuation header on page 2+
      ctx.fillStyle = '#0F4C5C';
      ctx.font = '700 20px "Frank Ruhl Libre", Georgia, serif';
      ctx.textAlign = 'right';
      ctx.fillText(`myhome · ${opts.apartment.projectName}`, RIGHT_X, y);

      ctx.fillStyle = '#5B686E';
      ctx.font = '400 13px "Heebo", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`רשימת קניות סופית · ${opts.apartment.title}`, MARGIN_X, y + 6);

      y += 34;
      ctx.strokeStyle = '#DCD6C9';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, y);
      ctx.lineTo(RIGHT_X, y);
      ctx.stroke();
      y += 22;
    }
  };

  // === BRANDED HEADER BANNER ===
  const headerH = 188;
  drawRoundedRect(ctx, MARGIN_X, y, CONTENT_W, headerH, 20);
  const grad = ctx.createLinearGradient(MARGIN_X, y, RIGHT_X, y + headerH);
  grad.addColorStop(0, '#0B3744');
  grad.addColorStop(0.55, '#0F4C5C');
  grad.addColorStop(1, '#195E4F');
  ctx.fillStyle = grad;
  ctx.fill();

  // Warm gold-amber architectural top accent strip
  ctx.save();
  drawRoundedRect(ctx, MARGIN_X, y, CONTENT_W, headerH, 20);
  ctx.clip();
  ctx.fillStyle = '#D49A48';
  ctx.fillRect(MARGIN_X, y, CONTENT_W, 6);
  ctx.restore();

  // Project Logo Badge (Right side in RTL)
  const logoSize = 98;
  const logoX = RIGHT_X - 28 - logoSize;
  const logoY = y + 46;
  const customLogoImg = imageCache.get('__project_logo__');
  if (customLogoImg) {
    drawRoundedRect(ctx, logoX, logoY, logoSize, logoSize, 16);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    drawContainImage(ctx, customLogoImg, logoX + 8, logoY + 8, logoSize - 16, logoSize - 16);
  } else {
    drawDefaultProjectEmblem(ctx, logoX, logoY, logoSize, opts.apartment.projectName);
  }

  // Branded Titles next to logo
  const titleRightX = logoX - 24;
  ctx.fillStyle = '#C9E2E6';
  ctx.font = '600 14px "Heebo", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(
    truncateText(ctx, `myhome  ·  ${opts.apartment.projectName}  ·  ${opts.apartment.contractorName}`, 620),
    titleRightX,
    y + 34
  );

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 32px "Frank Ruhl Libre", Georgia, serif';
  ctx.fillText('רשימת קניות סופית לדייר', titleRightX, y + 60);

  ctx.fillStyle = '#E6F1F3';
  ctx.font = '500 16px "Heebo", sans-serif';
  ctx.fillText(
    truncateText(
      ctx,
      `${opts.apartment.title}  ·  רוכש/דייר: ${opts.apartment.residentName}  ·  שטח: ${opts.apartment.areaSqm} מ״ר`,
      640
    ),
    titleRightX,
    y + 108
  );

  ctx.fillStyle = '#B8D4DB';
  ctx.font = '400 13px "Heebo", sans-serif';
  ctx.fillText(
    `תאריך הפקה: ${generatedAt}${opts.preparedByLabel ? `  ·  ${opts.preparedByLabel}` : ''}  ·  מועד סגירת שינויים: ${opts.apartment.cutoffDate}`,
    titleRightX,
    y + 138
  );

  // Left side badge inside header: Total Amount
  const pillW = 228;
  const pillH = 92;
  const pillX = MARGIN_X + 26;
  const pillY = y + 48;
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 14);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = '#CFE4E9';
  ctx.font = '500 13px "Heebo", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('סה״כ רשימת הקניות', pillX + pillW / 2, pillY + 18);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 28px "Heebo", sans-serif';
  ctx.fillText(formatIls(totalCost), pillX + pillW / 2, pillY + 42);

  y += headerH + 24;

  // === 4-COLUMN SUMMARY KPI BAR ===
  const kpiH = 82;
  drawRoundedRect(ctx, MARGIN_X, y, CONTENT_W, kpiH, 14);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E2DDD2';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  const kpis = [
    { label: 'פריטים ברשימה', value: `${entries.length} מוצרים (${totalUnits} יח׳)`, color: '#182226' },
    { label: 'תקציב דירה מאושר', value: formatIls(opts.apartment.budgetLimit), color: '#0F4C5C' },
    { label: 'סה״כ עלות רכישה', value: formatIls(totalCost), color: '#1E6B4F' },
    {
      label: 'יתרת תקציב צפויה',
      value: formatIls(remainingBudget),
      color: remainingBudget >= 0 ? '#1E6B4F' : '#B91C1C',
    },
  ];

  const kpiColW = CONTENT_W / 4;
  kpis.forEach((k, idx) => {
    const colRight = RIGHT_X - idx * kpiColW - 22;
    if (idx > 0) {
      ctx.strokeStyle = '#ECE7DD';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(RIGHT_X - idx * kpiColW, y + 16);
      ctx.lineTo(RIGHT_X - idx * kpiColW, y + kpiH - 16);
      ctx.stroke();
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = '#5B686E';
    ctx.font = '400 13px "Heebo", sans-serif';
    ctx.fillText(k.label, colRight, y + 16);

    ctx.fillStyle = k.color;
    ctx.font = '700 20px "Heebo", sans-serif';
    ctx.fillText(k.value, colRight, y + 40);
  });

  y += kpiH + 28;

  // === SECTION HEADING ===
  ctx.fillStyle = '#182226';
  ctx.font = '700 20px "Heebo", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`פירוט מוצרים, מחירים וקישורים ישירים לרכש (${entries.length})`, RIGHT_X, y);

  ctx.fillStyle = '#1E6B4F';
  ctx.font = '500 13px "Heebo", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('לחצו על "לרכישה באתר החנות" ליד כל פריט למעבר ישיר', MARGIN_X, y + 5);

  y += 34;

  // === PRODUCT CARDS ===
  if (entries.length === 0) {
    drawRoundedRect(ctx, MARGIN_X, y, CONTENT_W, 120, 14);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E2DDD2';
    ctx.stroke();
    ctx.fillStyle = '#5B686E';
    ctx.font = '500 16px "Heebo", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      'אין עדיין פריטים במלאי או במועדפים עבור דירה זו. הוסיפו מוצרים מקניון החנויות וייצאו שוב.',
      PAGE_W / 2,
      y + 48
    );
    y += 140;
  } else {
    const cardH = 166;
    const cardGap = 16;

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      ensureSpace(cardH + cardGap);
      const currentPageIdx = pages.length - 1;

      // Card surface
      drawRoundedRect(ctx, MARGIN_X, y, CONTENT_W, cardH, 14);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = '#E2DDD2';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // 1. Product Image Thumbnail (Right side in RTL)
      const imgW = 152;
      const imgH = 130;
      const imgX = RIGHT_X - 18 - imgW;
      const imgY = y + 18;
      const loadedImg = imageCache.get(entry.imageUrl);

      if (loadedImg) {
        drawCoverImage(ctx, loadedImg, imgX, imgY, imgW, imgH, 10);
      } else {
        drawRoundedRect(ctx, imgX, imgY, imgW, imgH, 10);
        ctx.fillStyle = '#F3F1EC';
        ctx.fill();
        drawRoundedRect(ctx, imgX + 34, imgY + 34, 84, 52, 8);
        ctx.fillStyle = entry.colorHex;
        ctx.fill();
      }

      // Subtle border around image + color swatch square in corner
      drawRoundedRect(ctx, imgX, imgY, imgW, imgH, 10);
      ctx.strokeStyle = 'rgba(0,0,0,0.08)';
      ctx.lineWidth = 1;
      ctx.stroke();

      drawRoundedRect(ctx, imgX + 8, imgY + imgH - 26, 20, 18, 4);
      ctx.fillStyle = entry.colorHex;
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Index number badge top-right of thumbnail
      drawRoundedRect(ctx, imgX + imgW - 30, imgY + 8, 22, 22, 6);
      ctx.fillStyle = 'rgba(20,32,36,0.78)';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 12px "Heebo", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), imgX + imgW - 19, imgY + 12);

      // 2. Product Details Column (Middle)
      const detailsRightX = imgX - 20;
      const priceColW = 225;
      const detailsMaxW = CONTENT_W - imgW - priceColW - 64;

      // Quiet metadata line
      ctx.textAlign = 'right';
      ctx.fillStyle = '#1E6B4F';
      ctx.font = '600 13px "Heebo", sans-serif';
      const metaLine = `${entry.storeName}  ·  ${entry.room}  ·  מק״ט ${entry.sku}  ·  ${entry.statusLabel}`;
      ctx.fillText(truncateText(ctx, metaLine, detailsMaxW), detailsRightX, y + 18);

      // Product Name (1–2 lines)
      ctx.fillStyle = '#182226';
      ctx.font = '700 18px "Heebo", sans-serif';
      const [nameLine1, nameLine2] = wrapTextTwoLines(ctx, entry.productName, detailsMaxW);
      ctx.fillText(nameLine1, detailsRightX, y + 42);
      if (nameLine2) {
        ctx.fillText(nameLine2, detailsRightX, y + 66);
      }

      // Specs: Dimensions & Material
      const specsY = nameLine2 ? y + 92 : y + 72;
      ctx.fillStyle = '#5B686E';
      ctx.font = '400 13px "Heebo", sans-serif';
      ctx.fillText(
        truncateText(ctx, `מידות: ${entry.dimensions}  ·  חומר: ${entry.material}`, detailsMaxW),
        detailsRightX,
        specsY
      );

      // Clickable Direct Store Link Button
      const btnW = 192;
      const btnH = 34;
      const btnX = detailsRightX - btnW;
      const btnY = y + cardH - 18 - btnH;

      drawRoundedRect(ctx, btnX, btnY, btnW, btnH, 8);
      ctx.fillStyle = '#1E6B4F';
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 13px "Heebo", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('לרכישה באתר החנות ↗', btnX + btnW / 2, btnY + 9);

      // Domain label next to the button
      const domainLabel = resolveDisplayDomain(entry.purchaseUrl);
      ctx.fillStyle = '#0F4C5C';
      ctx.font = '500 12px "Heebo", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(truncateText(ctx, domainLabel, Math.max(80, detailsMaxW - btnW - 14)), btnX - 12, btnY + 10);

      // Record clickable PDF hyperlink over BOTH button + domain text
      pdfLinks.push({
        pageIndex: currentPageIdx,
        xPx: btnX - 120,
        yPx: btnY,
        wPx: btnW + 120,
        hPx: btnH,
        url: entry.purchaseUrl,
      });

      // 3. Pricing Column (Left side in RTL)
      const dividerX = MARGIN_X + priceColW;
      ctx.strokeStyle = '#ECE7DD';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(dividerX, y + 20);
      ctx.lineTo(dividerX, y + cardH - 20);
      ctx.stroke();

      const priceCenterX = MARGIN_X + priceColW / 2;
      ctx.textAlign = 'center';

      ctx.fillStyle = '#5B686E';
      ctx.font = '400 13px "Heebo", sans-serif';
      ctx.fillText(`${entry.quantity} ${entry.unit} × ${formatIls(entry.unitPrice)}`, priceCenterX, y + 34);

      ctx.fillStyle = '#182226';
      ctx.font = '700 24px "Heebo", sans-serif';
      ctx.fillText(formatIls(entry.totalPrice), priceCenterX, y + 62);

      ctx.fillStyle = '#4D5D63';
      ctx.font = '400 12px "Heebo", sans-serif';
      ctx.fillText(
        entry.leadTimeDays > 0 ? `אספקה משוערת: ${entry.leadTimeDays} ימים` : 'זמין לאיסוף מיידי',
        priceCenterX,
        y + 104
      );

      ctx.fillStyle = entry.sourceKind === 'favorite' ? '#B45309' : '#1E6B4F';
      ctx.font = '600 12px "Heebo", sans-serif';
      ctx.fillText(
        entry.sourceKind === 'favorite' ? 'פריט שמור (Ideabook)' : 'כלול במלאי הדירה',
        priceCenterX,
        y + 126
      );

      y += cardH + cardGap;
    }
  }

  // === FINAL BRANDED TOTALS & VERIFICATION BOX ===
  ensureSpace(136);
  y += 6;
  drawRoundedRect(ctx, MARGIN_X, y, CONTENT_W, 114, 16);
  ctx.fillStyle = '#EEF5F6';
  ctx.fill();
  ctx.strokeStyle = '#C4D7DC';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.textAlign = 'right';
  ctx.fillStyle = '#0F4C5C';
  ctx.font = '700 18px "Heebo", sans-serif';
  ctx.fillText(
    `סיכום סופי לרשימת הקניות — ${opts.apartment.title} (${opts.apartment.projectName})`,
    RIGHT_X - 24,
    y + 20
  );

  ctx.fillStyle = '#4D5D63';
  ctx.font = '400 14px "Heebo", sans-serif';
  ctx.fillText(
    `כל הקישורים במסמך זה לחיצים ומובילים ישירות לדפי הרכש בחנויות. המחירים כוללים ${entries.length} פריטים (${totalUnits} יחידות).`,
    RIGHT_X - 24,
    y + 52
  );
  ctx.fillText(
    `יתרת תקציב לאחר רכישת כלל הרשימה: ${formatIls(remainingBudget)} מתוך מסגרת ${formatIls(opts.apartment.budgetLimit)}.`,
    RIGHT_X - 24,
    y + 76
  );

  ctx.textAlign = 'left';
  ctx.fillStyle = '#1E6B4F';
  ctx.font = '700 28px "Heebo", sans-serif';
  ctx.fillText(formatIls(totalCost), MARGIN_X + 28, y + 40);

  // === PAGE FOOTERS ===
  pages.forEach((canvas, idx) => {
    const pCtx = canvas.getContext('2d')!;
    pCtx.direction = 'rtl';
    pCtx.strokeStyle = '#E2DDD2';
    pCtx.lineWidth = 1;
    pCtx.beginPath();
    pCtx.moveTo(MARGIN_X, PAGE_H - 54);
    pCtx.lineTo(RIGHT_X, PAGE_H - 54);
    pCtx.stroke();

    pCtx.fillStyle = '#6B777C';
    pCtx.font = '400 12px "Heebo", sans-serif';
    pCtx.textAlign = 'right';
    pCtx.fillText(
      `myhome · ${opts.apartment.projectName} · רשימת קניות ממותגת עם קישורי רכש ישירים`,
      RIGHT_X,
      PAGE_H - 36
    );
    pCtx.textAlign = 'left';
    pCtx.fillText(`עמוד ${idx + 1} מתוך ${pages.length}`, MARGIN_X, PAGE_H - 36);
  });

  // === ASSEMBLE PDF + EMBED REAL CLICKABLE HYPERLINKS ===
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const A4_W_MM = 210;
  const A4_H_MM = 297;

  pages.forEach((canvas, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = canvas.toDataURL('image/jpeg', 0.94);
    pdf.addImage(imgData, 'JPEG', 0, 0, A4_W_MM, A4_H_MM);

    const linksOnPage = pdfLinks.filter((l) => l.pageIndex === idx);
    for (const lnk of linksOnPage) {
      const xMm = Math.max(0, (lnk.xPx / PAGE_W) * A4_W_MM);
      const yMm = Math.max(0, (lnk.yPx / PAGE_H) * A4_H_MM);
      const wMm = Math.min(A4_W_MM - xMm, (lnk.wPx / PAGE_W) * A4_W_MM);
      const hMm = Math.min(A4_H_MM - yMm, (lnk.hPx / PAGE_H) * A4_H_MM);
      pdf.link(xMm, yMm, wMm, hMm, { url: lnk.url });
    }
  });

  const safeSlug = opts.apartment.id.replace(/[^a-z0-9_-]/gi, '') || 'apartment';
  const pdfBlob = pdf.output('blob');
  const url = URL.createObjectURL(pdfBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `myhome-shopping-list-${safeSlug}-${new Date().toISOString().slice(0, 10)}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return { itemsCount: entries.length, totalCost };
}
