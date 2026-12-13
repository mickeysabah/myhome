import type {
  DesignProfile,
  DesignSet,
  DesignStyleAttribute,
  LightingPreset,
  MaterialPreference,
  PalettePreference,
  Product,
  RoomType,
} from '../types';

export interface DesignStyleOption {
  id: DesignStyleAttribute;
  labelHebrew: string;
  labelEnglish: string;
  descriptionHebrew: string;
  swatches: [string, string, string];
  keywords: string[];
}

export interface PaletteOption {
  id: PalettePreference;
  labelHebrew: string;
  descriptionHebrew: string;
  swatches: [string, string, string, string];
  keywords: string[];
}

export interface MaterialOption {
  id: MaterialPreference;
  labelHebrew: string;
  subtitleHebrew: string;
  swatchHex: string;
  keywords: string[];
}

export const DESIGN_STYLE_OPTIONS: DesignStyleOption[] = [
  {
    id: 'modern_minimalist',
    labelHebrew: 'מודרני מינימליסטי',
    labelEnglish: 'Modern Minimalist',
    descriptionHebrew: 'קווים נקיים, חזיתות קו-אפס, פלטה מאוזנת ומינימום עומס חזותי',
    swatches: ['#F4F3EF', '#D6D3CB', '#2B2D2F'],
    keywords: ['מודרני', 'קו אפס', 'ננו', 'מאוזן', 'מינימליסטי', 'נקי', 'מודולרי', 'לבן מט', 'אורבני'],
  },
  {
    id: 'bohemian',
    labelHebrew: 'בוהו טבעי',
    labelEnglish: 'Bohemian',
    descriptionHebrew: 'חומרים אורגניים, במבוק ארוג, יוטה, צמר וטקסטילים רכים וחמימים',
    swatches: ['#EFE6D8', '#C99B6B', '#8E6B4E'],
    keywords: ['במבוק', 'יוטה', 'צמר', 'ארוג', 'פשתן', 'בוקלה', 'טבעי', 'חול', 'בוהו', 'רך'],
  },
  {
    id: 'industrial',
    labelHebrew: 'תעשייתי אורבני',
    labelEnglish: 'Industrial',
    descriptionHebrew: 'מתכת שחורה מט, מיקרוצמנט, טרצו, אלומיניום בלגי ועץ אלון מעושן',
    swatches: ['#E2E4E6', '#6E7378', '#222426'],
    keywords: ['שחור', 'פחם', 'מתכת', 'בטון', 'מיקרוצמנט', 'טרצו', 'מעושן', 'בלגי', 'לינארי', 'אורבני', 'תעשייתי', 'מושחר'],
  },
  {
    id: 'scandinavian',
    labelHebrew: 'סקנדינבי בהיר',
    labelEnglish: 'Scandinavian',
    descriptionHebrew: 'עץ אלון בהיר, בוקלה, אור יום טבעי ופונקציונליות חכמה ונקייה',
    swatches: ['#F5F3EE', '#DEC9AA', '#6E8577'],
    keywords: ['סקנדינבי', 'שוודי', 'איקאה', 'ikea', 'אלון בהיר', 'בוקלה', 'מילה', 'פשתן', 'לבן', 'בהיר'],
  },
  {
    id: 'mediterranean',
    labelHebrew: 'ים-תיכוני ואבן טבעית',
    labelEnglish: 'Mediterranean',
    descriptionHebrew: 'אבן גיר, טרוורטין מלוטש, פשתן טבעי ופליז מוברש באור שמש רך',
    swatches: ['#EAE2D3', '#CBB89D', '#B68A52'],
    keywords: ['ים-תיכוני', 'טרוורטין', 'אבן גיר', 'limestone', 'פשתן', 'פליז', 'שמנת', 'אבן'],
  },
  {
    id: 'warm_contemporary',
    labelHebrew: 'עכשווי חם',
    labelEnglish: 'Warm Contemporary',
    descriptionHebrew: 'שילוב מאוזן של עץ אגוז ואלון טבעי, תאורה חמה וריהוט משפחתי עמיד',
    swatches: ['#EFECE6', '#A78769', '#3D4842'],
    keywords: ['חם', 'אגוז', 'אלון טבעי', 'פליז', 'אופל', 'קוורץ', 'מרווה', 'ביתילי', 'רשתות', 'עץ מלא'],
  },
];

export const PALETTE_OPTIONS: PaletteOption[] = [
  {
    id: 'warm_neutrals',
    labelHebrew: 'ניטרלי חם',
    descriptionHebrew: 'שמנת, חול, אבן גיר ופשתן',
    swatches: ['#FAF7F2', '#EAE2D3', '#CFC2AE', '#9C8A74'],
    keywords: ['שמנת', 'חול', 'פשתן', 'אבן גיר', 'טרוורטין', 'בז׳', 'חם', 'limestone'],
  },
  {
    id: 'airy_light',
    labelHebrew: 'בהיר ואוורירי',
    descriptionHebrew: 'לבן מט, אלון בהיר ואפור עדין',
    swatches: ['#FFFFFF', '#F3F1EC', '#E3D4BC', '#C7C9C4'],
    keywords: ['לבן', 'בהיר', 'אלון בהיר', 'סקנדינבי', 'אופל', 'שמנת'],
  },
  {
    id: 'earthy_organic',
    labelHebrew: 'גווני אדמה ואורגני',
    descriptionHebrew: 'יוטה, במבוק, אגוז ומרווה',
    swatches: ['#EFE6D8', '#C69F73', '#7E8F7B', '#6E503B'],
    keywords: ['יוטה', 'במבוק', 'אגוז', 'מרווה', 'צמר', 'עץ מלא', 'אלון טבעי', 'פליז'],
  },
  {
    id: 'monochrome_contrast',
    labelHebrew: 'מונוכרומטי מודגש',
    descriptionHebrew: 'פחם, שחור מט, טרצו ובטון',
    swatches: ['#ECEEEF', '#A3A8AD', '#4B4F54', '#1E2022'],
    keywords: ['שחור', 'פחם', 'אפור', 'טרצו', 'בטון', 'מיקרוצמנט', 'מעושן', 'בלגי', 'מושחר'],
  },
];

export const MATERIAL_OPTIONS: MaterialOption[] = [
  {
    id: 'natural_oak',
    labelHebrew: 'עץ אלון ואגוז',
    subtitleHebrew: 'עץ מלא, פורניר ופרקט',
    swatchHex: '#C7A274',
    keywords: ['אלון', 'אגוז', 'עץ', 'פורניר', 'פרקט', 'מילה', 'בוצ׳ר'],
  },
  {
    id: 'travertine_stone',
    labelHebrew: 'אבן טבעית וטרוורטין',
    subtitleHebrew: 'אבן גיר, שיש ופורצלן',
    swatchHex: '#DFD4C1',
    keywords: ['טרוורטין', 'אבן', 'שיש', 'גיר', 'פורצלן', 'limestone', 'קוורץ'],
  },
  {
    id: 'linen_boucle',
    labelHebrew: 'פשתן, בוקלה וצמר',
    subtitleHebrew: 'טקסטיל רחיץ ואריגים טבעיים',
    swatchHex: '#ECE6DA',
    keywords: ['פשתן', 'בוקלה', 'צמר', 'יוטה', 'בד', 'ארוג', 'במבוק'],
  },
  {
    id: 'smoked_metal',
    labelHebrew: 'מתכת שחורה ופליז',
    subtitleHebrew: 'אלומיניום בלגי, פליז וננו-מט',
    swatchHex: '#3A3D40',
    keywords: ['מתכת', 'פליז', 'אלומיניום', 'בלגי', 'שחור', 'פחם', 'ננו', 'לינארי'],
  },
  {
    id: 'terrazzo_microcement',
    labelHebrew: 'טרצו ומיקרוצמנט',
    subtitleHebrew: 'משטחים אדריכליים במראה בטון',
    swatchHex: '#B6B7B3',
    keywords: ['טרצו', 'מיקרוצמנט', 'בטון', 'אפור'],
  },
];

export const ALLOWED_DESIGN_STYLES: DesignStyleAttribute[] = DESIGN_STYLE_OPTIONS.map((o) => o.id);
export const ALLOWED_PALETTE_PREFERENCES: PalettePreference[] = PALETTE_OPTIONS.map((o) => o.id);
export const ALLOWED_MATERIAL_PREFERENCES: MaterialPreference[] = MATERIAL_OPTIONS.map((o) => o.id);

const STYLE_MAP = new Map(DESIGN_STYLE_OPTIONS.map((s) => [s.id, s]));
const PALETTE_MAP = new Map(PALETTE_OPTIONS.map((p) => [p.id, p]));
const MATERIAL_MAP = new Map(MATERIAL_OPTIONS.map((m) => [m.id, m]));

export function isDesignProfileActive(profile?: DesignProfile | null): profile is DesignProfile {
  if (!profile) return false;
  return (
    (Array.isArray(profile.styles) && profile.styles.length > 0) ||
    Boolean(profile.palettePreference) ||
    (Array.isArray(profile.preferredMaterials) && profile.preferredMaterials.length > 0) ||
    Boolean(profile.notes && profile.notes.trim().length > 0)
  );
}

export function getStyleOption(id: DesignStyleAttribute): DesignStyleOption | undefined {
  return STYLE_MAP.get(id);
}

export function getPaletteOption(id: PalettePreference): PaletteOption | undefined {
  return PALETTE_MAP.get(id);
}

export function getMaterialOption(id: MaterialPreference): MaterialOption | undefined {
  return MATERIAL_MAP.get(id);
}

function hexLuminance(hex?: string): number | null {
  if (!hex || !/^#[0-9A-Fa-f]{6}$/.test(hex)) return null;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function countKeywordHits(haystack: string, keywords: string[]): number {
  let hits = 0;
  for (const kw of keywords) {
    if (haystack.includes(kw.toLowerCase())) {
      hits += 1;
    }
  }
  return hits;
}

export interface ProfileMatchScore {
  score: number;
  matchedLabels: string[];
}

export function scoreProductForProfile(
  product: Product,
  profile?: DesignProfile | null
): ProfileMatchScore {
  if (!isDesignProfileActive(profile)) {
    return { score: 0, matchedLabels: [] };
  }

  const haystack = [
    product.name,
    product.category,
    product.material,
    product.description,
    product.storeName,
    ...(product.tags ?? []),
  ]
    .join(' ')
    .toLowerCase();

  let score = 0;
  const matchedLabels: string[] = [];

  for (const styleId of profile.styles ?? []) {
    const opt = STYLE_MAP.get(styleId);
    if (!opt) continue;
    const hits = countKeywordHits(haystack, opt.keywords);
    if (hits > 0) {
      score += 24 + Math.min(18, hits * 6);
      matchedLabels.push(opt.labelHebrew);
    }
  }

  if (profile.palettePreference) {
    const pal = PALETTE_MAP.get(profile.palettePreference);
    if (pal) {
      const hits = countKeywordHits(haystack, pal.keywords);
      const lum = hexLuminance(product.colorHex);
      let lumBonus = 0;
      if (lum !== null) {
        if (profile.palettePreference === 'airy_light' && lum >= 0.72) lumBonus = 10;
        if (profile.palettePreference === 'warm_neutrals' && lum >= 0.55 && lum <= 0.9) lumBonus = 10;
        if (profile.palettePreference === 'earthy_organic' && lum >= 0.28 && lum <= 0.75) lumBonus = 8;
        if (profile.palettePreference === 'monochrome_contrast' && lum <= 0.42) lumBonus = 12;
      }
      if (hits > 0 || lumBonus > 0) {
        score += Math.min(18, hits * 6) + lumBonus;
        matchedLabels.push(pal.labelHebrew);
      }
    }
  }

  for (const matId of profile.preferredMaterials ?? []) {
    const mat = MATERIAL_MAP.get(matId);
    if (!mat) continue;
    const hits = countKeywordHits(haystack, mat.keywords);
    if (hits > 0) {
      score += 16 + Math.min(10, hits * 4);
      matchedLabels.push(mat.labelHebrew);
    }
  }

  if (profile.preferredRoomType) {
    const roomHints: Record<RoomType, string[]> = {
      living: ['סלון', 'ספה', 'ספת', 'כורס', 'שולחן סלון', 'שטיח', 'מזנון', 'ספריית'],
      kitchen: ['מטבח', 'אוכל', 'כיסא', 'בר', 'קוורץ', 'תלייה'],
      bedroom: ['שינה', 'מיטה', 'ארון', 'שידת', 'שטיח'],
      bathroom: ['רחצה', 'אריח', 'ריצוף', 'חיפוי', 'אבן', 'מיקרוצמנט'],
    };
    if (countKeywordHits(haystack, roomHints[profile.preferredRoomType]) > 0) {
      score += 10;
    }
  }

  return {
    score,
    matchedLabels: Array.from(new Set(matchedLabels)),
  };
}

export function scoreDesignSetForProfile(
  set: DesignSet,
  profile: DesignProfile | null | undefined,
  productById: Map<string, Product>
): ProfileMatchScore {
  if (!isDesignProfileActive(profile)) {
    return { score: 0, matchedLabels: [] };
  }

  const itemTexts = set.items
    .map((it) => {
      const p = productById.get(it.productId);
      return [it.productName, it.storeName, p?.material ?? '', p?.description ?? '', ...(p?.tags ?? [])].join(' ');
    })
    .join(' ');

  const haystack = [
    set.name,
    set.subtitle,
    set.styleLabel,
    set.roomFocus,
    set.floorMaterial,
    itemTexts,
  ]
    .join(' ')
    .toLowerCase();

  let score = 0;
  const matchedLabels: string[] = [];

  for (const styleId of profile.styles ?? []) {
    const opt = STYLE_MAP.get(styleId);
    if (!opt) continue;
    const hits = countKeywordHits(haystack, opt.keywords);
    if (hits > 0) {
      score += 30 + Math.min(24, hits * 5);
      matchedLabels.push(opt.labelHebrew);
    }
  }

  if (profile.palettePreference) {
    const pal = PALETTE_MAP.get(profile.palettePreference);
    if (pal) {
      const hits = countKeywordHits(haystack, pal.keywords);
      if (hits > 0) {
        score += 14 + Math.min(12, hits * 3);
        matchedLabels.push(pal.labelHebrew);
      }
    }
  }

  for (const matId of profile.preferredMaterials ?? []) {
    const mat = MATERIAL_MAP.get(matId);
    if (!mat) continue;
    const hits = countKeywordHits(haystack, mat.keywords);
    if (hits > 0) {
      score += 14 + Math.min(10, hits * 3);
      matchedLabels.push(mat.labelHebrew);
    }
  }

  if (profile.preferredRoomType) {
    const roomMap: Record<RoomType, string[]> = {
      living: ['סלון', 'מרכזי', 'אירוח'],
      kitchen: ['מטבח', 'אוכל', 'בר'],
      bedroom: ['שינה', 'חדר'],
      bathroom: ['רחצה', 'אבן', 'ריצוף'],
    };
    if (countKeywordHits(haystack, roomMap[profile.preferredRoomType]) > 0) {
      score += 8;
    }
  }

  return {
    score,
    matchedLabels: Array.from(new Set(matchedLabels)),
  };
}

export interface PreFilteredStudioCatalog {
  hasActiveProfile: boolean;
  matchedSets: Array<{ set: DesignSet; score: number; matchedLabels: string[] }>;
  otherSets: DesignSet[];
  matchedProducts: Array<{ product: Product; score: number; matchedLabels: string[] }>;
}

export function preFilterStudioCatalog(
  designSets: DesignSet[],
  products: Product[],
  profile?: DesignProfile | null
): PreFilteredStudioCatalog {
  const active = isDesignProfileActive(profile);
  const productById = new Map(products.map((p) => [p.id, p]));

  if (!active) {
    return {
      hasActiveProfile: false,
      matchedSets: designSets.map((set) => ({ set, score: 0, matchedLabels: [] })),
      otherSets: [],
      matchedProducts: products.map((product) => ({ product, score: 0, matchedLabels: [] })),
    };
  }

  const scoredSets = designSets.map((set) => ({
    set,
    ...scoreDesignSetForProfile(set, profile, productById),
  }));

  const matchedSets = scoredSets
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);
  const otherSets = scoredSets.filter((entry) => entry.score === 0).map((entry) => entry.set);

  const scoredProducts = products
    .map((product) => ({
      product,
      ...scoreProductForProfile(product, profile),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const aStock = a.product.stock > 0 ? 1 : 0;
      const bStock = b.product.stock > 0 ? 1 : 0;
      return bStock - aStock;
    });

  return {
    hasActiveProfile: true,
    matchedSets: matchedSets.length > 0 ? matchedSets : scoredSets,
    otherSets: matchedSets.length > 0 ? otherSets : [],
    matchedProducts: scoredProducts,
  };
}

export function formatDesignProfileForPrompt(profile?: DesignProfile | null): string {
  if (!isDesignProfileActive(profile)) return '';
  const parts: string[] = [];

  if (profile.styles.length > 0) {
    const labels = profile.styles
      .map((s) => {
        const opt = STYLE_MAP.get(s);
        return opt ? `${opt.labelHebrew} (${opt.labelEnglish})` : s;
      })
      .join(', ');
    parts.push(`סגנונות חדר מועדפים: ${labels}`);
  }

  if (profile.palettePreference) {
    const pal = PALETTE_MAP.get(profile.palettePreference);
    if (pal) {
      parts.push(`פלטת צבעים מועדפת: ${pal.labelHebrew} (${pal.descriptionHebrew})`);
    }
  }

  if (profile.preferredMaterials.length > 0) {
    const mats = profile.preferredMaterials
      .map((m) => MATERIAL_MAP.get(m)?.labelHebrew ?? m)
      .join(', ');
    parts.push(`חומרים מועדפים: ${mats}`);
  }

  if (profile.notes && profile.notes.trim()) {
    parts.push(`דגשים אישיים של הלקוח: ${profile.notes.trim()}`);
  }

  return parts.join(' | ');
}

export function getLightingLabelHebrew(preset: LightingPreset): string {
  switch (preset) {
    case 'morning_east':
      return 'בוקר מזרחי רך (4800K)';
    case 'noon_south':
      return 'צהריים דרומי ישיר (5500K)';
    case 'sunset_west':
      return 'שקיעה מערבית זהובה (3400K)';
    case 'warm_evening':
      return 'תאורת ערב חמה (2700K)';
  }
}

export function getRoomLabelHebrew(room: RoomType): string {
  switch (room) {
    case 'living':
      return 'סלון ופינת אירוח';
    case 'kitchen':
      return 'מטבח ופינת אוכל';
    case 'bedroom':
      return 'חדר שינה ראשי';
    case 'bathroom':
      return 'חדר רחצה';
  }
}
