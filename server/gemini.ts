import { GoogleGenAI, Type } from '@google/genai';
import type {
  DesignProfile,
  DesignSet,
  DesignSuggestionItem,
  FloorPlanArchitecturalStyle,
  FloorPlanPlacedItem,
  FloorPlanSpec,
  GroundingSource,
  LightingPreset,
  Product,
  ProjectMode,
  RealStoreDiscoveryResult,
  RealStoreProductCandidate,
  RoomType,
  SearchGroundedInsight,
  SmartMeasureResult,
  SpatialAuditReport,
  SpatialBottleneck,
  SpatialBottleneckCategory,
  SpatialBottleneckSeverity,
  SpatialTrafficPath,
  StyleMatchResult,
  VisualizationResult,
  WallSide,
} from '../src/types.ts';
import {
  formatDesignProfileForPrompt,
  isDesignProfileActive,
  scoreProductForProfile,
} from '../src/utils/designProfile.ts';
import { computeSpatialGeometry } from '../src/utils/spatialGeometry.ts';

function isOverloadError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.toLowerCase().includes('high demand') ||
    msg.toLowerCase().includes('overloaded')
  );
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('מפתח Gemini API אינו מוגדר בשרת. יש להגדיר GEMINI_API_KEY בחלונית Secrets.');
  }
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  const originalGenerate = ai.models.generateContent.bind(ai.models);
  ai.models.generateContent = (async (params: Parameters<typeof originalGenerate>[0]) => {
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await originalGenerate(params);
      } catch (err) {
        lastError = err;
        if (isOverloadError(err) && attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 1100 * (attempt + 1)));
          continue;
        }
        break;
      }
    }
    if (isOverloadError(lastError)) {
      throw new Error('שרתי הבינה המלאכותית חווים כרגע עומס זמני (503). אנא נסה שוב בעוד מספר שניות.');
    }
    const errMsg = lastError instanceof Error ? lastError.message : String(lastError ?? '');
    if (errMsg.includes('API_KEY_INVALID') || errMsg.includes('PERMISSION_DENIED') || errMsg.includes('403')) {
      throw new Error('מפתח Gemini API אינו תקף או חסר הרשאה. יש לבדוק את המפתח בחלונית Settings > Secrets.');
    }
    if (errMsg.includes('RESOURCE_EXHAUSTED') || errMsg.includes('429')) {
      throw new Error('חריגה ממכסת הבקשות של Gemini API (429). ניתן להמתין רגע או לעדכן מפתח בחלונית Settings > Secrets.');
    }
    throw lastError;
  }) as typeof ai.models.generateContent;
  return ai;
}

const ROOM_LABELS: Record<RoomType, string> = {
  living: 'סלון ופינת אירוח',
  kitchen: 'מטבח ופינת אוכל',
  bedroom: 'חדר שינה ראשי',
  bathroom: 'חדר רחצה',
};

const LIGHTING_LABELS: Record<LightingPreset, string> = {
  morning_east: 'אור בוקר מזרחי רך (4800K)',
  noon_south: 'אור צהריים דרומי ישיר (5500K)',
  sunset_west: 'אור שקיעה מערבי זהוב (3400K)',
  warm_evening: 'תאורת ערב פנימית חמה (2700K)',
};

export interface AnalyzeVisualizationInput {
  imageBase64: string;
  mimeType: string;
  projectMode: ProjectMode;
  roomType: RoomType;
  lightingPreset: LightingPreset;
  setName?: string;
  setMaterials?: string;
  customNotes?: string;
  designProfile?: DesignProfile;
}

export async function analyzeRoomForVisualization(
  input: AnalyzeVisualizationInput
): Promise<Omit<VisualizationResult, 'id' | 'title' | 'createdAt' | 'sourceImageUrl' | 'apartmentId' | 'selectedSetId'>> {
  const ai = getGeminiClient();

  const modeHebrew =
    input.projectMode === 'contractor'
      ? 'דירה חדשה מקבלן (שמירה מלאה על פתחי קבלן, קירות מבניים ונקודות קצה)'
      : 'דירה שעוברת שיפוץ (שמירה על קווי מעטפת, חלונות חיצוניים ודלתות כניסה)';

  const profileSummary = formatDesignProfileForPrompt(input.designProfile);

  const prompt = `אתה אדריכל פנים ומנתח חללים מומחה עבור פלטפורמת myhome.
נתונה תמונה או סקיצה אדריכלית של חלל.
סוג הפרויקט: ${modeHebrew}
סוג החדר: ${ROOM_LABELS[input.roomType]}
תאורה מבוקשת: ${LIGHTING_LABELS[input.lightingPreset]}
${input.setName ? `סט ריהוט וחומרים שנבחר: ${input.setName} (${input.setMaterials ?? ''})` : ''}
${profileSummary ? `פרופיל העיצוב הקבוע של המשתמש: ${profileSummary}` : ''}
${input.customNotes ? `הערות הדייר/אדריכל: ${input.customNotes}` : ''}

משימתך:
1. זהה במדויק את כל החלונות והדלתות בתמונה בקואורדינטות אחוזים (0 עד 100 מצד שמאל למעלה) כדי שנוכל לנעול ולשמור עליהם בהדמיה.
2. זהה 3-5 קווי מבנה מרכזיים (תקרה, קו רצפה, פינות קיר) בקואורדינטות x1,y1 -> x2,y2 באחוזים (0-100).
3. נתח את כיוון האור הטבעי הנכנס מהחלונות ואת טמפרטורת האור המתאימה (Kelvin) בהתחשב בתאורה המבוקשת.
4. המלץ על גימורי קירות וריצוף המשתלבים עם הסט הנבחר ומכבדים את האור הטבעי.
5. הצע מיקום של 3-5 פריטי ריהוט ותאורה בחלל בקואורדינטות אחוזים (0-100) מבלי לחסום אף חלון או דלת שזיהית!
החזר תשובה בעברית בלבד בשדות הטקסט, בפורמט JSON מדויק לפי הסכמה.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: input.mimeType,
            data: input.imageBase64,
          },
        },
        { text: prompt },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          roomSummaryHebrew: {
            type: Type.STRING,
            description: 'סיכום אדריכלי בעברית המתאר כיצד ההדמיה שומרת על קווי הדירה, החלונות, הדלתות וכיווני האור.',
          },
          structuralLines: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                x1: { type: Type.NUMBER },
                y1: { type: Type.NUMBER },
                x2: { type: Type.NUMBER },
                y2: { type: Type.NUMBER },
              },
              required: ['label', 'x1', 'y1', 'x2', 'y2'],
            },
          },
          preservedOpenings: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                type: { type: Type.STRING, description: 'window or door' },
                label: { type: Type.STRING },
                x: { type: Type.NUMBER },
                y: { type: Type.NUMBER },
                width: { type: Type.NUMBER },
                height: { type: Type.NUMBER },
                frameMaterial: { type: Type.STRING },
              },
              required: ['type', 'label', 'x', 'y', 'width', 'height', 'frameMaterial'],
            },
          },
          lightingAnalysis: {
            type: Type.OBJECT,
            properties: {
              naturalLightSourceX: { type: Type.NUMBER },
              naturalLightSourceY: { type: Type.NUMBER },
              beamAngleDeg: { type: Type.NUMBER },
              kelvinTemp: { type: Type.NUMBER },
              shadowDirectionHebrew: { type: Type.STRING },
              recommendationHebrew: { type: Type.STRING },
            },
            required: [
              'naturalLightSourceX',
              'naturalLightSourceY',
              'beamAngleDeg',
              'kelvinTemp',
              'shadowDirectionHebrew',
              'recommendationHebrew',
            ],
          },
          recommendedMaterials: {
            type: Type.OBJECT,
            properties: {
              wallColorHex: { type: Type.STRING },
              wallFinishHebrew: { type: Type.STRING },
              floorColorHex: { type: Type.STRING },
              floorPattern: { type: Type.STRING, description: 'stone, wood, terrazzo, or concrete' },
              floorMaterialHebrew: { type: Type.STRING },
              ceilingColorHex: { type: Type.STRING },
            },
            required: [
              'wallColorHex',
              'wallFinishHebrew',
              'floorColorHex',
              'floorPattern',
              'floorMaterialHebrew',
              'ceilingColorHex',
            ],
          },
          furniturePlacements: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                itemNameHebrew: { type: Type.STRING },
                category: { type: Type.STRING, description: 'sofa, table, chair, lamp, cabinet, or rug' },
                x: { type: Type.NUMBER },
                y: { type: Type.NUMBER },
                width: { type: Type.NUMBER },
                height: { type: Type.NUMBER },
                noteHebrew: { type: Type.STRING },
              },
              required: ['itemNameHebrew', 'category', 'x', 'y', 'width', 'height', 'noteHebrew'],
            },
          },
        },
        required: [
          'roomSummaryHebrew',
          'structuralLines',
          'preservedOpenings',
          'lightingAnalysis',
          'recommendedMaterials',
          'furniturePlacements',
        ],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('לא התקבל ניתוח מהמודל. אנא נסה שוב עם תמונה או סקיצה ברורה יותר.');
  }

  const parsed = JSON.parse(rawText) as {
    roomSummaryHebrew: string;
    structuralLines: { label: string; x1: number; y1: number; x2: number; y2: number }[];
    preservedOpenings: {
      type: string;
      label: string;
      x: number;
      y: number;
      width: number;
      height: number;
      frameMaterial: string;
    }[];
    lightingAnalysis: {
      naturalLightSourceX: number;
      naturalLightSourceY: number;
      beamAngleDeg: number;
      kelvinTemp: number;
      shadowDirectionHebrew: string;
      recommendationHebrew: string;
    };
    recommendedMaterials: {
      wallColorHex: string;
      wallFinishHebrew: string;
      floorColorHex: string;
      floorPattern: string;
      floorMaterialHebrew: string;
      ceilingColorHex: string;
    };
    furniturePlacements: {
      itemNameHebrew: string;
      category: string;
      x: number;
      y: number;
      width: number;
      height: number;
      noteHebrew: string;
    }[];
  };

  const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, Number.isFinite(n) ? n : 0));
  const normalizePattern = (p: string): 'stone' | 'wood' | 'terrazzo' | 'concrete' => {
    if (p === 'wood' || p === 'terrazzo' || p === 'concrete') return p;
    return 'stone';
  };
  const normalizeCat = (c: string): 'sofa' | 'table' | 'chair' | 'lamp' | 'cabinet' | 'rug' => {
    if (c === 'sofa' || c === 'table' || c === 'chair' || c === 'lamp' || c === 'cabinet' || c === 'rug') return c;
    return 'sofa';
  };

  return {
    projectMode: input.projectMode,
    roomType: input.roomType,
    lightingPreset: input.lightingPreset,
    roomSummaryHebrew: parsed.roomSummaryHebrew,
    structuralLines: (parsed.structuralLines ?? []).slice(0, 8).map((l) => ({
      label: String(l.label ?? 'קו מבנה'),
      x1: clamp(l.x1),
      y1: clamp(l.y1),
      x2: clamp(l.x2),
      y2: clamp(l.y2),
    })),
    preservedOpenings: (parsed.preservedOpenings ?? []).slice(0, 8).map((o) => ({
      type: o.type === 'door' ? 'door' : 'window',
      label: String(o.label ?? (o.type === 'door' ? 'דלת' : 'חלון')),
      x: clamp(o.x),
      y: clamp(o.y),
      width: clamp(o.width, 4, 80),
      height: clamp(o.height, 4, 90),
      frameMaterial: String(o.frameMaterial ?? 'אלומיניום'),
    })),
    lightingAnalysis: {
      naturalLightSourceX: clamp(parsed.lightingAnalysis?.naturalLightSourceX ?? 20),
      naturalLightSourceY: clamp(parsed.lightingAnalysis?.naturalLightSourceY ?? 30),
      beamAngleDeg: Number.isFinite(parsed.lightingAnalysis?.beamAngleDeg)
        ? parsed.lightingAnalysis.beamAngleDeg
        : 35,
      kelvinTemp: Number.isFinite(parsed.lightingAnalysis?.kelvinTemp)
        ? parsed.lightingAnalysis.kelvinTemp
        : 4000,
      shadowDirectionHebrew: String(parsed.lightingAnalysis?.shadowDirectionHebrew ?? 'צל רך אל פנים החדר'),
      recommendationHebrew: String(parsed.lightingAnalysis?.recommendationHebrew ?? 'שילוב תאורת הצפה חמה 3000K עם כניסת האור הטבעי'),
    },
    recommendedMaterials: {
      wallColorHex: /^#[0-9A-Fa-f]{6}$/.test(parsed.recommendedMaterials?.wallColorHex ?? '')
        ? parsed.recommendedMaterials.wallColorHex
        : '#F4F3EF',
      wallFinishHebrew: String(parsed.recommendedMaterials?.wallFinishHebrew ?? 'טיח מינרלי מט בגוון אבן בהירה'),
      floorColorHex: /^#[0-9A-Fa-f]{6}$/.test(parsed.recommendedMaterials?.floorColorHex ?? '')
        ? parsed.recommendedMaterials.floorColorHex
        : '#DCD8CE',
      floorPattern: normalizePattern(parsed.recommendedMaterials?.floorPattern ?? 'stone'),
      floorMaterialHebrew: String(parsed.recommendedMaterials?.floorMaterialHebrew ?? 'אבן גיר מט 120×120'),
      ceilingColorHex: /^#[0-9A-Fa-f]{6}$/.test(parsed.recommendedMaterials?.ceilingColorHex ?? '')
        ? parsed.recommendedMaterials.ceilingColorHex
        : '#FAFAFA',
    },
    furniturePlacements: (parsed.furniturePlacements ?? []).slice(0, 8).map((f) => ({
      itemNameHebrew: String(f.itemNameHebrew ?? 'פריט ריהוט'),
      category: normalizeCat(f.category),
      x: clamp(f.x, 5, 90),
      y: clamp(f.y, 15, 90),
      width: clamp(f.width, 8, 50),
      height: clamp(f.height, 8, 45),
      noteHebrew: String(f.noteHebrew ?? 'מיקום שאינו חוסם מעבר או פתח אור'),
    })),
  };
}

export interface AnalyzeStyleMatchInput {
  imageBase64: string;
  mimeType: string;
  projectMode: ProjectMode;
  roomType?: RoomType;
  maxBudget?: number;
  designProfile?: DesignProfile;
  designSets: DesignSet[];
  products: Product[];
}

export async function analyzeRoomForStyleMatch(
  input: AnalyzeStyleMatchInput
): Promise<StyleMatchResult> {
  const ai = getGeminiClient();

  const productById = new Map(input.products.map((p) => [p.id, p]));
  const hasProfile = isDesignProfileActive(input.designProfile);

  const setsSummary = input.designSets
    .map((s) => {
      const includedItems = s.items
        .map((it) => {
          const prod = productById.get(it.productId);
          return prod ? `${prod.name} [${prod.id}] (${prod.material}, מלאי: ${prod.stock})` : it.productId;
        })
        .join(', ');
      return `- setId: "${s.id}" | שם: "${s.name}" | סגנון: "${s.styleLabel}" | ריצוף: "${s.floorMaterial}" | צבע קיר: "${s.wallColorHex}" | מתאים ל: [${s.suitableFor.join(', ')}] | מחיר: ₪${s.totalPrice} | חלל: "${s.roomFocus}" | פריטים כלולים: ${includedItems}`;
    })
    .join('\n');

  // Prioritize items matching the user's Design Profile, then in-stock & projectMode
  const sortedProducts = [...input.products].sort((a, b) => {
    if (hasProfile) {
      const aProf = scoreProductForProfile(a, input.designProfile).score;
      const bProf = scoreProductForProfile(b, input.designProfile).score;
      if (bProf !== aProf) return bProf - aProf;
    }
    const aInStock = a.stock > 0 ? 1 : 0;
    const bInStock = b.stock > 0 ? 1 : 0;
    if (bInStock !== aInStock) return bInStock - aInStock;
    const aMode = a.suitableFor.includes(input.projectMode) ? 1 : 0;
    const bMode = b.suitableFor.includes(input.projectMode) ? 1 : 0;
    return bMode - aMode;
  });

  const productsSummary = sortedProducts
    .slice(0, 48)
    .map(
      (p) =>
        `- productId: "${p.id}" | שם: "${p.name}" | קטגוריה: "${p.category}" | חנות: "${p.storeName}" | חומר: "${p.material}" | מחיר: ₪${p.price} | מלאי: ${p.stock} | מידות: "${p.dimensions}"`
    )
    .join('\n');

  const roomContext = input.roomType ? ROOM_LABELS[input.roomType] : 'חלל מגורים מרכזי';
  const budgetContext =
    typeof input.maxBudget === 'number' && input.maxBudget > 0
      ? `תקציב יעד מועדף לדירה: ₪${Math.round(input.maxBudget).toLocaleString('he-IL')} (תן עדיפות לסטים ופריטים שמתיישבים היטב עם התקציב כאשר הם מתאימים סגנונית).`
      : 'אין מגבלת תקציב קשיחה — תעדף התאמה אדריכלית והרמוניית צבעים מיטבית.';
  const profilePrompt = formatDesignProfileForPrompt(input.designProfile);
  const profileContext = profilePrompt
    ? `פרופיל עיצוב קבוע בחשבון המשתמש (חובה לשקלל ולתעדף בהתאמת הסטים והריהוט): ${profilePrompt}.`
    : '';

  const prompt = `אתה מעצב פנים ראשי ומנהל קטלוג בקניון עיצוב הבית myhome.
נתונה תמונה של חדר בדירה (${input.projectMode === 'contractor' ? 'דירה חדשה מקבלן' : 'דירה בשיפוץ'}, חלל: ${roomContext}).
${budgetContext}
${profileContext}

להלן הסטים הקיימים במלאי הקניון:
${setsSummary}

להלן פריטי הריהוט, התאורה והחיפוי הזמינים במלאי הקניון:
${productsSummary}

משימתך המדויקת:
1. נתח את התמונה וזהה את הסגנון האדריכלי המרכזי (detectedStyleHebrew), את האווירה והאופי המבני (architecturalVibeHebrew), סיכום עיצובי קצר (styleSummaryHebrew), ורשימה של 3 עד 5 אלמנטים אדריכליים בולטים שנצפו בתמונה (architecturalElementsHebrew — כגון סוג פתחים, קווי תקרה, טקסטורת רצפה, איכות אור טבעי ופרופורציות).
2. חלץ 4 עד 5 גוונים מרכזיים מפלטת הצבעים האמיתית שבתמונה (colorPalette: קוד HEX תקין בן 6 תווים, שם הגוון בעברית, תפקידו בחדר ואחוז נוכחות משוער).
3. דרג והמלץ על 3 הסטים המתאימים ביותר מתוך רשימת הסטים של הקניון בלבד (חובה להשתמש ב-setId המדויק מהרשימה!). עבור כל סט ספק:
   - matchScore (ציון התאמה כולל 0-100)
   - architecturalMatchScore (התאמה לסגנון האדריכלי 0-100)
   - paletteMatchScore (הרמוניה עם פלטת הצבעים 0-100)
   - reasonHebrew (הסבר אדריכלי קצר וממוקד)
   - paletteHarmonyNoteHebrew (כיצד צבעי וחומרי הסט משתלבים עם גווני התמונה)
   - highlightedProductIds (עד 3 מזהי productId מתוך הפריטים הכלולים בסט שהכי מחזקים את ההתאמה).
4. בחר 4 עד 6 פריטים בודדים ממלאי הקניון (matchedProducts, חובה להשתמש ב-productId המדויק מהרשימה!) תוך תיעדוף פריטים במלאי זמין (stock > 0) שמתאימים לסגנון האדריכלי ולפלטת הצבעים שזוהתה. לכל פריט ציין matchScore, קוד matchedPaletteHex (אחד מקודי ה-HEX שחילצת מהחדר), reasonHebrew, וטיפ מיקום קצר בחלל (placementTipHebrew).
החזר תשובה בעברית בלבד בשדות הטקסט, בפורמט JSON מדויק לפי הסכמה.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: input.mimeType,
            data: input.imageBase64,
          },
        },
        { text: prompt },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          detectedStyleHebrew: { type: Type.STRING },
          architecturalVibeHebrew: { type: Type.STRING },
          styleSummaryHebrew: { type: Type.STRING },
          architecturalElementsHebrew: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          colorPalette: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                hex: { type: Type.STRING },
                nameHebrew: { type: Type.STRING },
                roleHebrew: { type: Type.STRING },
                percentage: { type: Type.NUMBER },
              },
              required: ['hex', 'nameHebrew', 'roleHebrew', 'percentage'],
            },
          },
          recommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                setId: { type: Type.STRING },
                matchScore: { type: Type.NUMBER },
                architecturalMatchScore: { type: Type.NUMBER },
                paletteMatchScore: { type: Type.NUMBER },
                reasonHebrew: { type: Type.STRING },
                paletteHarmonyNoteHebrew: { type: Type.STRING },
                highlightedProductIds: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: [
                'setId',
                'matchScore',
                'architecturalMatchScore',
                'paletteMatchScore',
                'reasonHebrew',
                'paletteHarmonyNoteHebrew',
                'highlightedProductIds',
              ],
            },
          },
          matchedProducts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                productId: { type: Type.STRING },
                matchScore: { type: Type.NUMBER },
                matchedPaletteHex: { type: Type.STRING },
                reasonHebrew: { type: Type.STRING },
                placementTipHebrew: { type: Type.STRING },
              },
              required: [
                'productId',
                'matchScore',
                'matchedPaletteHex',
                'reasonHebrew',
                'placementTipHebrew',
              ],
            },
          },
        },
        required: [
          'detectedStyleHebrew',
          'architecturalVibeHebrew',
          'styleSummaryHebrew',
          'architecturalElementsHebrew',
          'colorPalette',
          'recommendations',
          'matchedProducts',
        ],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('לא התקבל ניתוח התאמת סגנון מ-Gemini. אנא נסה שוב עם תמונה ברורה.');
  }

  const parsed = JSON.parse(rawText) as StyleMatchResult;
  const validSetIds = new Set(input.designSets.map((s) => s.id));
  const validProductIds = new Set(input.products.map((p) => p.id));

  const colorPalette = (parsed.colorPalette ?? []).slice(0, 5).map((sw) => ({
    hex: /^#[0-9A-Fa-f]{6}$/.test(sw.hex ?? '') ? sw.hex.toUpperCase() : '#E5DFD3',
    nameHebrew: String(sw.nameHebrew ?? 'גוון אבן'),
    roleHebrew: String(sw.roleHebrew ?? 'משטח חדר'),
    percentage: Math.max(5, Math.min(70, Math.round(Number(sw.percentage) || 20))),
  }));

  const fallbackHex = colorPalette[0]?.hex ?? '#D8D0C5';

  const seenSetIds = new Set<string>();
  const recommendations = (parsed.recommendations ?? [])
    .filter((r) => validSetIds.has(r.setId) && !seenSetIds.has(r.setId) && (seenSetIds.add(r.setId), true))
    .slice(0, 4)
    .map((r) => {
      const overall = Math.max(50, Math.min(99, Math.round(Number(r.matchScore) || 85)));
      const archScore = Math.max(
        50,
        Math.min(99, Math.round(Number(r.architecturalMatchScore) || overall))
      );
      const palScore = Math.max(
        50,
        Math.min(99, Math.round(Number(r.paletteMatchScore) || overall))
      );
      const highlighted = Array.isArray(r.highlightedProductIds)
        ? r.highlightedProductIds.filter((pid) => validProductIds.has(pid)).slice(0, 3)
        : [];
      return {
        setId: r.setId,
        matchScore: overall,
        architecturalMatchScore: archScore,
        paletteMatchScore: palScore,
        reasonHebrew: String(r.reasonHebrew ?? 'מתאים לקווים האדריכליים של החדר.'),
        paletteHarmonyNoteHebrew: String(
          r.paletteHarmonyNoteHebrew ?? 'משתלב בהרמוניה עם גווני הקירות והריצוף שזוהו.'
        ),
        highlightedProductIds: highlighted,
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore);

  if (recommendations.length === 0) {
    throw new Error('המודל לא הצליח להתאים סטים מתוך הקטלוג לתמונה זו. נסה להעלות תמונה מוארת וברורה יותר.');
  }

  const seenProdIds = new Set<string>();
  const matchedProducts = (parsed.matchedProducts ?? [])
    .filter((p) => validProductIds.has(p.productId) && !seenProdIds.has(p.productId) && (seenProdIds.add(p.productId), true))
    .slice(0, 6)
    .map((p) => ({
      productId: p.productId,
      matchScore: Math.max(55, Math.min(99, Math.round(Number(p.matchScore) || 84))),
      matchedPaletteHex: /^#[0-9A-Fa-f]{6}$/.test(p.matchedPaletteHex ?? '')
        ? p.matchedPaletteHex.toUpperCase()
        : fallbackHex,
      reasonHebrew: String(p.reasonHebrew ?? 'תואם לסגנון האדריכלי ולחומרים שזוהו בחדר.'),
      placementTipHebrew: String(p.placementTipHebrew ?? 'מתאים להצבה באזור המרכזי תוך שמירה על מעבר פתוח.'),
    }))
    .sort((a, b) => {
      // Prioritize in-stock items slightly on close scores while keeping Gemini ranking primary
      const prodA = productById.get(a.productId);
      const prodB = productById.get(b.productId);
      const stockA = prodA && prodA.stock > 0 ? 1 : 0;
      const stockB = prodB && prodB.stock > 0 ? 1 : 0;
      if (Math.abs(b.matchScore - a.matchScore) <= 2 && stockB !== stockA) {
        return stockB - stockA;
      }
      return b.matchScore - a.matchScore;
    });

  const architecturalElementsHebrew = Array.isArray(parsed.architecturalElementsHebrew)
    ? parsed.architecturalElementsHebrew
        .map((el) => String(el ?? '').trim())
        .filter(Boolean)
        .slice(0, 5)
    : [];

  return {
    detectedStyleHebrew: String(parsed.detectedStyleHebrew ?? 'מודרני נקי ואור טבעי'),
    architecturalVibeHebrew: String(parsed.architecturalVibeHebrew ?? 'קווי חדר מאוזנים ופתחים רחבים'),
    styleSummaryHebrew: String(
      parsed.styleSummaryHebrew ?? 'החלל מאופיין בקווים אדריכליים מאוזנים ופלטת גוונים טבעית.'
    ),
    architecturalElementsHebrew,
    colorPalette,
    recommendations,
    matchedProducts,
  };
}

export interface GenerateFloorPlanInput {
  imageBase64: string;
  mimeType: string;
  roomType: RoomType;
  projectMode: ProjectMode;
}

export async function generateFloorPlanFromImage(
  input: GenerateFloorPlanInput
): Promise<Omit<FloorPlanSpec, 'id'>> {
  const ai = getGeminiClient();

  const prompt = `אתה אדריכל פנים ומודד מוסמך עבור מערכת myhome.
נתונה תמונה או סקיצה אדריכלית של חדר (${ROOM_LABELS[input.roomType]}, ${
    input.projectMode === 'contractor' ? 'דירה חדשה מקבלן' : 'דירה בשיפוץ'
  }).

משימתך:
1. הערך את מידות החדר הריאליות בסנטימטרים (roomWidthCm בין 320 ל-760, roomDepthCm בין 300 ל-680).
2. מפה את כל הדלתות והחלונות שניתן להסיק מהתמונה/סקיצה על גבי ארבעת קירות המלבן: 'north' (קיר עליון/פנימי), 'south' (קיר תחתון), 'east' (קיר ימני), 'west' (קיר שמאלי).
3. עבור כל דלת או חלון, ספק את המיקום המדויק בסנטימטרים מתחילת הקיר (offsetCm) ואת הרוחב האדריכלי המדויק בסנטימטרים (widthCm: דלת פנים תקנית לרוב 85-95 ס"מ, חלון/ויטרינה לרוב 140-260 ס"מ).
4. ציין מאיזה קיר נכנס האור הטבעי המרכזי (naturalLightWall) והוסף הסבר קצר בעברית (scaleNoteHebrew) על קנה המידה ושמירת מפתחי הדלתות והחלונות.
5. זהה את הסגנון האדריכלי של החלל מתוך התמונה/תוכנית (architecturalStyle: שם בעברית ובאנגלית, מאפיינים אדריכליים בולטים, 4 צבעי פלטה בהקס, ו-3 חומרים מומלצים).
החזר תשובה בעברית בלבד בשדות הטקסט, בפורמט JSON מדויק לפי הסכמה.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: input.mimeType,
            data: input.imageBase64,
          },
        },
        { text: prompt },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          roomTitleHebrew: { type: Type.STRING },
          roomWidthCm: { type: Type.NUMBER },
          roomDepthCm: { type: Type.NUMBER },
          naturalLightWall: { type: Type.STRING, description: 'north, south, east, or west' },
          scaleNoteHebrew: { type: Type.STRING },
          openings: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                type: { type: Type.STRING, description: 'door or window' },
                wall: { type: Type.STRING, description: 'north, south, east, or west' },
                offsetCm: { type: Type.NUMBER },
                widthCm: { type: Type.NUMBER },
                swingInside: { type: Type.BOOLEAN },
                labelHebrew: { type: Type.STRING },
              },
              required: ['type', 'wall', 'offsetCm', 'widthCm', 'labelHebrew'],
            },
          },
          architecturalStyle: {
            type: Type.OBJECT,
            properties: {
              styleKey: { type: Type.STRING },
              styleNameHebrew: { type: Type.STRING },
              styleNameEnglish: { type: Type.STRING },
              architecturalCuesHebrew: { type: Type.STRING },
              paletteHex: { type: Type.ARRAY, items: { type: Type.STRING } },
              recommendedMaterialsHebrew: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: [
              'styleKey',
              'styleNameHebrew',
              'styleNameEnglish',
              'architecturalCuesHebrew',
              'paletteHex',
              'recommendedMaterialsHebrew',
            ],
          },
        },
        required: [
          'roomTitleHebrew',
          'roomWidthCm',
          'roomDepthCm',
          'naturalLightWall',
          'scaleNoteHebrew',
          'openings',
          'architecturalStyle',
        ],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('לא התקבלה תוכנית קומה מהמודל. אנא נסה שוב עם תמונה או סקיצה ברורה.');
  }

  const parsed = JSON.parse(rawText) as {
    roomTitleHebrew: string;
    roomWidthCm: number;
    roomDepthCm: number;
    naturalLightWall: string;
    scaleNoteHebrew: string;
    openings: {
      type: string;
      wall: string;
      offsetCm: number;
      widthCm: number;
      swingInside?: boolean;
      labelHebrew: string;
    }[];
    architecturalStyle?: Partial<FloorPlanArchitecturalStyle>;
  };

  const clampNum = (v: number, min: number, max: number) =>
    Math.max(min, Math.min(max, Math.round(Number.isFinite(v) ? v : min)));

  const normalizeWall = (w: string): WallSide => {
    if (w === 'south' || w === 'east' || w === 'west') return w;
    return 'north';
  };

  const roomWidthCm = clampNum(parsed.roomWidthCm ?? 520, 320, 800);
  const roomDepthCm = clampNum(parsed.roomDepthCm ?? 420, 300, 720);

  const openings = (parsed.openings ?? []).slice(0, 6).map((op, idx) => {
    const wall = normalizeWall(op.wall);
    const wallLength = wall === 'north' || wall === 'south' ? roomWidthCm : roomDepthCm;
    const opType = op.type === 'door' ? 'door' : 'window';
    const defaultW = opType === 'door' ? 90 : 180;
    const widthCm = clampNum(op.widthCm ?? defaultW, 70, Math.min(320, wallLength - 40));
    const offsetCm = clampNum(op.offsetCm ?? 40, 15, Math.max(20, wallLength - widthCm - 15));

    return {
      id: `op-${idx + 1}`,
      type: opType as 'door' | 'window',
      wall,
      offsetCm,
      widthCm,
      swingInside: op.swingInside ?? true,
      labelHebrew: String(op.labelHebrew ?? (opType === 'door' ? 'דלת' : 'חלון')),
    };
  });

  if (openings.length === 0) {
    openings.push(
      {
        id: 'op-1',
        type: 'window',
        wall: 'north',
        offsetCm: Math.round((roomWidthCm - 200) / 2),
        widthCm: 200,
        swingInside: false,
        labelHebrew: 'ויטרינה מרכזית',
      },
      {
        id: 'op-2',
        type: 'door',
        wall: 'east',
        offsetCm: 40,
        widthCm: 90,
        swingInside: true,
        labelHebrew: 'דלת כניסה',
      }
    );
  }

  const rawStyle = parsed.architecturalStyle;
  const architecturalStyle: FloorPlanArchitecturalStyle | undefined = rawStyle?.styleNameHebrew
    ? {
        styleKey: String(rawStyle.styleKey ?? 'modern_minimalist').trim().slice(0, 50),
        styleNameHebrew: String(rawStyle.styleNameHebrew).trim().slice(0, 80),
        styleNameEnglish: String(rawStyle.styleNameEnglish ?? 'Modern Minimalist').trim().slice(0, 80),
        architecturalCuesHebrew: String(
          rawStyle.architecturalCuesHebrew ?? 'קווים אדריכליים נקיים ומפתחי אור טבעי מאוזנים.'
        )
          .trim()
          .slice(0, 240),
        paletteHex: Array.isArray(rawStyle.paletteHex)
          ? rawStyle.paletteHex
              .filter((c): c is string => typeof c === 'string' && /^#[0-9A-Fa-f]{6}$/.test(c.trim()))
              .slice(0, 4)
          : ['#EAE4DA', '#D6CEC2', '#3F4A47', '#C9A982'],
        recommendedMaterialsHebrew: Array.isArray(rawStyle.recommendedMaterialsHebrew)
          ? rawStyle.recommendedMaterialsHebrew
              .filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
              .slice(0, 4)
              .map((m) => m.trim().slice(0, 50))
          : ['אלון טבעי', 'בד בוקלה', 'אבן טבעית'],
      }
    : undefined;

  return {
    roomTitleHebrew: String(parsed.roomTitleHebrew ?? `תוכנית ${ROOM_LABELS[input.roomType]}`),
    roomWidthCm,
    roomDepthCm,
    naturalLightWall: normalizeWall(parsed.naturalLightWall),
    scaleNoteHebrew: String(
      parsed.scaleNoteHebrew ?? 'תוכנית בקנה מידה אדריכלי 1:50 השומרת על רוחב דלתות, חלונות ורדיוס פתיחה.'
    ),
    openings,
    architecturalStyle,
  };
}

export interface SmartMeasureInput {
  imageBase64: string;
  mimeType: string;
  roomType: RoomType;
  projectMode: ProjectMode;
}

export async function measureFloorPlanImage(
  input: SmartMeasureInput
): Promise<Omit<SmartMeasureResult, 'id'>> {
  const ai = getGeminiClient();

  const prompt = `אתה מודד מוסמך ואדריכל פנים במערכת myhome.
נתונה תמונה של תוכנית דירה / סקיצה / חלל (${ROOM_LABELS[input.roomType]}, ${
    input.projectMode === 'contractor' ? 'דירה חדשה מקבלן' : 'דירה בשיפוץ'
  }).

משימתך לבצע מדידה אדריכלית חכמה (Smart Measure):
1. חשב את רוחב ועומק החלל המרכזי בסנטימטרים (overallWidthCm, overallDepthCm) ואת השטח הכולל במ"ר (totalAreaSqm).
2. סמן 4 עד 6 מקטעי קירות מרכזיים בתמונה בקואורדינטות אחוזים (x1, y1, x2, y2 בין 0 ל-100 מצד שמאל למעלה) וחשב את האורך המדויק של כל קיר בסנטימטרים (lengthCm) ואת שיוכו (wallSide: north/south/east/west).
3. זהה 1 עד 3 אזורי חדרים בתוך התמונה (x, y, width, height באחוזים 0-100) וחשב לכל אזור רוחב (widthCm), עומק (depthCm) ושטח במ"ר (areaSqm).
4. מפה פתחים עיקריים (דלתות וחלונות) בקואורדינטות קיר מדויקות (offsetCm, widthCm) לכיול ישיר מול מתכנן הריהוט.
5. הוסף הערת כיול קצרה בעברית (calibrationNoteHebrew) המסבירה לפי אילו פתחים/מפתחים כויל קנה המידה.
החזר JSON מדויק לפי הסכמה בלבד.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: input.mimeType,
            data: input.imageBase64,
          },
        },
        { text: prompt },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          overallWidthCm: { type: Type.NUMBER },
          overallDepthCm: { type: Type.NUMBER },
          totalAreaSqm: { type: Type.NUMBER },
          calibrationNoteHebrew: { type: Type.STRING },
          walls: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                labelHebrew: { type: Type.STRING },
                x1: { type: Type.NUMBER },
                y1: { type: Type.NUMBER },
                x2: { type: Type.NUMBER },
                y2: { type: Type.NUMBER },
                lengthCm: { type: Type.NUMBER },
                wallSide: { type: Type.STRING },
              },
              required: ['labelHebrew', 'x1', 'y1', 'x2', 'y2', 'lengthCm'],
            },
          },
          rooms: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                nameHebrew: { type: Type.STRING },
                x: { type: Type.NUMBER },
                y: { type: Type.NUMBER },
                width: { type: Type.NUMBER },
                height: { type: Type.NUMBER },
                widthCm: { type: Type.NUMBER },
                depthCm: { type: Type.NUMBER },
                areaSqm: { type: Type.NUMBER },
              },
              required: ['nameHebrew', 'x', 'y', 'width', 'height', 'widthCm', 'depthCm', 'areaSqm'],
            },
          },
          detectedOpenings: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                type: { type: Type.STRING },
                wall: { type: Type.STRING },
                offsetCm: { type: Type.NUMBER },
                widthCm: { type: Type.NUMBER },
                labelHebrew: { type: Type.STRING },
              },
              required: ['type', 'wall', 'offsetCm', 'widthCm', 'labelHebrew'],
            },
          },
        },
        required: [
          'overallWidthCm',
          'overallDepthCm',
          'totalAreaSqm',
          'calibrationNoteHebrew',
          'walls',
          'rooms',
          'detectedOpenings',
        ],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('לא התקבלו מדידות מהמודל. אנא נסה שוב עם תמונת תוכנית ברורה.');
  }

  const parsed = JSON.parse(rawText) as {
    overallWidthCm: number;
    overallDepthCm: number;
    totalAreaSqm: number;
    calibrationNoteHebrew: string;
    walls: {
      labelHebrew: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      lengthCm: number;
      wallSide?: string;
    }[];
    rooms: {
      nameHebrew: string;
      x: number;
      y: number;
      width: number;
      height: number;
      widthCm: number;
      depthCm: number;
      areaSqm: number;
    }[];
    detectedOpenings: {
      type: string;
      wall: string;
      offsetCm: number;
      widthCm: number;
      labelHebrew: string;
    }[];
  };

  const clampNum = (v: number, min: number, max: number) =>
    Math.max(min, Math.min(max, Math.round(Number.isFinite(v) ? v : min)));

  const normalizeWall = (w?: string): WallSide => {
    if (w === 'south' || w === 'east' || w === 'west') return w;
    return 'north';
  };

  const overallWidthCm = clampNum(parsed.overallWidthCm ?? 540, 300, 900);
  const overallDepthCm = clampNum(parsed.overallDepthCm ?? 440, 280, 800);
  const calcArea = Number(((overallWidthCm * overallDepthCm) / 10000).toFixed(1));
  const totalAreaSqm =
    Number.isFinite(parsed.totalAreaSqm) && parsed.totalAreaSqm > 4
      ? Number(parsed.totalAreaSqm.toFixed(1))
      : calcArea;

  const walls = (parsed.walls ?? []).slice(0, 8).map((w, idx) => ({
    id: `wall-${idx + 1}`,
    labelHebrew: String(w.labelHebrew ?? `קיר ${idx + 1}`),
    x1: clampNum(w.x1, 2, 98),
    y1: clampNum(w.y1, 2, 98),
    x2: clampNum(w.x2, 2, 98),
    y2: clampNum(w.y2, 2, 98),
    lengthCm: clampNum(w.lengthCm ?? 420, 80, 1200),
    wallSide: w.wallSide ? normalizeWall(w.wallSide) : undefined,
  }));

  const rooms = (parsed.rooms ?? []).slice(0, 5).map((r, idx) => {
    const widthCm = clampNum(r.widthCm ?? overallWidthCm, 180, 900);
    const depthCm = clampNum(r.depthCm ?? overallDepthCm, 180, 800);
    const areaSqm =
      Number.isFinite(r.areaSqm) && r.areaSqm > 2
        ? Number(r.areaSqm.toFixed(1))
        : Number(((widthCm * depthCm) / 10000).toFixed(1));
    return {
      id: `room-${idx + 1}`,
      nameHebrew: String(r.nameHebrew ?? ROOM_LABELS[input.roomType]),
      x: clampNum(r.x, 2, 85),
      y: clampNum(r.y, 2, 85),
      width: clampNum(r.width, 12, 95),
      height: clampNum(r.height, 12, 95),
      widthCm,
      depthCm,
      areaSqm,
    };
  });

  const detectedOpenings = (parsed.detectedOpenings ?? []).slice(0, 6).map((op, idx) => {
    const wall = normalizeWall(op.wall);
    const wallLength = wall === 'north' || wall === 'south' ? overallWidthCm : overallDepthCm;
    const opType = op.type === 'door' ? 'door' : 'window';
    const widthCm = clampNum(op.widthCm ?? (opType === 'door' ? 90 : 180), 70, Math.min(300, wallLength - 30));
    const offsetCm = clampNum(op.offsetCm ?? 40, 15, Math.max(20, wallLength - widthCm - 15));
    return {
      id: `sm-op-${idx + 1}`,
      type: opType as 'door' | 'window',
      wall,
      offsetCm,
      widthCm,
      swingInside: opType === 'door',
      labelHebrew: String(op.labelHebrew ?? (opType === 'door' ? 'דלת' : 'חלון')),
    };
  });

  return {
    overallWidthCm,
    overallDepthCm,
    totalAreaSqm,
    calibrationNoteHebrew: String(
      parsed.calibrationNoteHebrew ?? 'כויל לפי מפתח דלת תקני 90 ס״מ וקווי מעטפת החלל.'
    ),
    walls,
    rooms,
    detectedOpenings,
  };
}

export interface SearchGroundingInput {
  mode: 'style_trends' | 'market_price';
  query: string;
  contextHebrew?: string;
}

function isSafeHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function runGoogleSearchGroundedInsight(
  input: SearchGroundingInput
): Promise<SearchGroundedInsight> {
  const ai = getGeminiClient();

  const cleanQuery = input.query.trim().slice(0, 220);
  const cleanContext = input.contextHebrew?.trim().slice(0, 500);

  const prompt =
    input.mode === 'style_trends'
      ? `אתה יועץ עיצוב פנים ואדריכלות מעודכן עבור פלטפורמת myhome בישראל.
בצע חיפוש Google עדכני לשנת 2026 עבור הסגנון והחלל הבא: "${cleanQuery}".
${cleanContext ? `הקשר מתמונת החדר: ${cleanContext}` : ''}

ספק תשובה קצרה, מעשית ומדויקת בעברית בלבד, בפורמט הבא (ללא כותרות Markdown עם # וללא טבלאות):
פסקה קצרה אחת (2-3 משפטים) המסכמת את המגמות העדכניות בשוק העיצוב והאדריכלות לסגנון זה.
ולאחריה 3 עד 4 נקודות ממוקדות המתחילות במקף (- ) לגבי:
- חומרים, טקסטורות וגוונים מובילים כיום לסגנון זה
- טווח מחירים מקובל או טיפים לרכישה חכמה בשוק הישראלי
- דגשי תאורה, עמידות ותחזוקה פרקטית לדירה.`
      : `אתה אנליסט רכש ושיפוצים מעודכן עבור קניון עיצוב הבית myhome בישראל.
בצע חיפוש Google עדכני לבדיקת מחירי שוק, מותגים ומפרטים בישראל עבור: "${cleanQuery}".
${cleanContext ? `השוואה מול הצעות הקניון: ${cleanContext}` : ''}

ספק תשובה קצרה, מדויקת ומבוססת נתונים עדכניים בעברית בלבד (ללא כותרות Markdown עם # וללא טבלאות):
פסקה קצרה אחת (2-3 משפטים) המשווה את טווח המחירים העדכני בשוק הישראלי למוצר/קטגוריה זו.
ולאחריה 3 עד 4 נקודות ממוקדות המתחילות במקף (- ) לגבי:
- טווח מחירי שוק ממוצע כיום בש״ח בישראל
- מה משפיע על פערי המחיר (איכות חומר, תקן, אחריות או התקנה)
- המלצה פרקטית לדייר או לקבלן לפני הזמנה.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      tools: [{ googleSearch: {} }],
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('לא התקבלו תוצאות חיפוש עדכניות מ-Gemini. אנא נסה שוב.');
  }

  // Parse clean summary + bullet highlights without raw markdown tokens
  const cleanLine = (line: string) =>
    line
      .replace(/^[\s•*\-–—]+/, '')
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .replace(/__(.*?)__/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .trim();

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const summaryParts: string[] = [];
  const highlights: string[] = [];

  for (const line of lines) {
    if (/^[-•*]\s+/.test(line) || /^\d+\.\s+/.test(line)) {
      const cleaned = cleanLine(line.replace(/^\d+\.\s+/, ''));
      if (cleaned) highlights.push(cleaned);
    } else if (highlights.length === 0) {
      const cleaned = cleanLine(line);
      if (cleaned) summaryParts.push(cleaned);
    } else {
      const cleaned = cleanLine(line);
      if (cleaned) highlights.push(cleaned);
    }
  }

  const summaryHebrew =
    summaryParts.join(' ').trim() || highlights.shift() || cleanLine(rawText);

  // Extract verified web grounding chunks from response metadata
  const metadata = response.candidates?.[0]?.groundingMetadata;
  const rawChunks = metadata?.groundingChunks ?? [];
  const seenUris = new Set<string>();
  const sources: GroundingSource[] = [];

  for (const chunk of rawChunks) {
    const uri = chunk.web?.uri;
    const title = chunk.web?.title;
    if (isSafeHttpUrl(uri) && !seenUris.has(uri)) {
      seenUris.add(uri);
      let displayTitle = typeof title === 'string' && title.trim() ? title.trim() : '';
      if (!displayTitle) {
        try {
          displayTitle = new URL(uri).hostname.replace(/^www\./, '');
        } catch {
          displayTitle = 'מקור אינטרנט מאומת';
        }
      }
      sources.push({
        title: displayTitle.slice(0, 120),
        uri,
      });
      if (sources.length >= 6) break;
    }
  }

  const searchQueries = Array.isArray(metadata?.webSearchQueries)
    ? metadata.webSearchQueries
        .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
        .slice(0, 4)
    : [];

  return {
    summaryHebrew,
    highlights: highlights.slice(0, 5),
    sources,
    searchQueries,
    fetchedAt: new Date().toISOString(),
  };
}

export interface DiscoverRealStoreProductsInput {
  query: string;
  storeBrand?: string;
  category?: string;
}

const VALID_PRODUCT_CATEGORIES: RealStoreProductCandidate['category'][] = [
  'ריהוט',
  'ריצוף וחיפוי',
  'מטבח ונגרות',
  'תאורה',
  'דלתות וחלונות',
];

function normalizeCategory(raw: unknown, fallback?: string): RealStoreProductCandidate['category'] {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if ((VALID_PRODUCT_CATEGORIES as string[]).includes(s)) {
    return s as RealStoreProductCandidate['category'];
  }
  const fb = typeof fallback === 'string' ? fallback.trim() : '';
  if ((VALID_PRODUCT_CATEGORIES as string[]).includes(fb)) {
    return fb as RealStoreProductCandidate['category'];
  }
  const lower = s.toLowerCase();
  if (lower.includes('תאור') || lower.includes('מנור') || lower.includes('light')) return 'תאורה';
  if (lower.includes('מטבח') || lower.includes('ארון') || lower.includes('נגר')) return 'מטבח ונגרות';
  if (lower.includes('ריצוף') || lower.includes('אריח') || lower.includes('פרקט') || lower.includes('חיפוי')) {
    return 'ריצוף וחיפוי';
  }
  if (lower.includes('דלת') || lower.includes('חלון')) return 'דלתות וחלונות';
  return 'ריהוט';
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export async function discoverRealStoreProducts(
  input: DiscoverRealStoreProductsInput
): Promise<RealStoreDiscoveryResult> {
  const ai = getGeminiClient();

  const cleanQuery = input.query.trim().slice(0, 160);
  const cleanStore = input.storeBrand?.trim().slice(0, 80);
  const cleanCat = input.category?.trim().slice(0, 40);

  const storeScope =
    cleanStore && cleanStore !== 'כל החנויות'
      ? `התמקד בחנות/מותג: "${cleanStore}" בישראל.`
      : 'חפש בחנויות עיצוב הבית אמיתיות ומוכרות בישראל (כגון איקאה ישראל IKEA, ביתילי Betili, IDdesign, פוקס הום Fox Home, גולף אנד קו, טולמנ׳ס, קסטרו הום, נגב קרמיקה, אלוני, ACE, מחסני תאורה וכדומה).';

  const prompt = `אתה מנוע איתור מוצרים אמיתיים לקניון עיצוב הבית myhome בישראל.
בצע חיפוש Google אמיתי ועדכני כדי למצוא 4 עד 6 פריטים אמיתיים הנמכרים כיום בחנויות עבור החיפוש: "${cleanQuery}".
${storeScope}
${cleanCat && cleanCat !== 'הכל' ? `קטגוריה מועדפת: ${cleanCat}.` : ''}

חובה להחזיר אובייקט JSON תקני בלבד (ללא טקסט לפניו או אחריו, ללא Markdown) במבנה המדויק הבא:
{
  "items": [
    {
      "name": "שם המוצר האמיתי והדגם כפי שמופיע בחנות (בעברית או שם הדגם המקורי)",
      "storeName": "שם החנות האמיתית (לדוגמה: איקאה (IKEA), ביתילי, IDdesign, Fox Home, נגב קרמיקה)",
      "category": "אחת מ-5 האפשרויות בלבד: ריהוט | ריצוף וחיפוי | מטבח ונגרות | תאורה | דלתות וחלונות",
      "price": 2490,
      "unit": "יחידה או מ\"ר או סט",
      "dimensions": "מידות בס\"מ כפי שנמצאו (לדוגמה: 228×95×83 ס\"מ)",
      "material": "חומרים וגימור אמיתיים (לדוגמה: בד כותנה-פשתן, אלון מלא)",
      "colorHex": "#D8CFC2",
      "sku": "מק\"ט או קוד דגם אמיתי אם נמצא, אחרת קוד קצר",
      "description": "תיאור קצר וענייני בעברית של המוצר האמיתי (עד 140 תווים)",
      "externalUrl": "קישור https ישיר לדף המוצר או לחנות שנמצא בחיפוש (אם אין קישור ודאי השאר מחרוזת ריקה)"
    }
  ]
}
הקפד על מחירים ריאליים בשקלים (₪) מהחיפוש, אל תמציא קישורים שבורים, וודא שכל פריט מבוסס על תוצאות החיפוש האמיתיות.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      tools: [{ googleSearch: {} }],
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('לא התקבלו מוצרים מחיפוש Google. אנא נסה מילת חיפוש אחרת.');
  }

  // Extract verified grounding sources from Google Search metadata
  const metadata = response.candidates?.[0]?.groundingMetadata;
  const rawChunks = metadata?.groundingChunks ?? [];
  const seenUris = new Set<string>();
  const sources: GroundingSource[] = [];

  for (const chunk of rawChunks) {
    const uri = chunk.web?.uri;
    const title = chunk.web?.title;
    if (isSafeHttpUrl(uri) && !seenUris.has(uri)) {
      seenUris.add(uri);
      let displayTitle = typeof title === 'string' && title.trim() ? title.trim() : '';
      if (!displayTitle) {
        try {
          displayTitle = new URL(uri).hostname.replace(/^www\./, '');
        } catch {
          displayTitle = 'דף מוצר בחנות';
        }
      }
      sources.push({
        title: displayTitle.slice(0, 120),
        uri,
      });
      if (sources.length >= 8) break;
    }
  }

  const parsed = extractJsonObject(rawText);
  const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];

  const items: RealStoreProductCandidate[] = [];
  for (let i = 0; i < rawItems.length && items.length < 6; i++) {
    const row = rawItems[i] as Record<string, unknown>;
    const name = typeof row?.name === 'string' ? row.name.trim().slice(0, 100) : '';
    const storeName =
      typeof row?.storeName === 'string' && row.storeName.trim()
        ? row.storeName.trim().slice(0, 60)
        : cleanStore && cleanStore !== 'כל החנויות'
          ? cleanStore
          : 'חנות עיצוב ברשת';
    const rawPrice = Math.round(Number(row?.price));
    if (name.length < 2 || !Number.isFinite(rawPrice) || rawPrice < 10 || rawPrice > 500000) {
      continue;
    }

    // Match verified grounding chunk URL if item's URL is missing or match domain/title
    const directUrl = isSafeHttpUrl(row?.externalUrl) ? String(row.externalUrl).trim() : undefined;
    const matchingSource =
      sources.find((s) => directUrl && s.uri === directUrl) ??
      sources.find(
        (s) =>
          s.title.toLowerCase().includes(storeName.toLowerCase().split(' ')[0]) ||
          s.uri.toLowerCase().includes(storeName.toLowerCase().split(' ')[0])
      ) ??
      sources[i % Math.max(1, sources.length)];

    const chosenUrl = directUrl ?? matchingSource?.uri;

    items.push({
      tempId: `real-${i + 1}-${Date.now().toString(36)}`,
      name,
      storeName,
      category: normalizeCategory(row?.category, cleanCat),
      price: rawPrice,
      unit:
        typeof row?.unit === 'string' && row.unit.trim() ? row.unit.trim().slice(0, 20) : 'יחידה',
      dimensions:
        typeof row?.dimensions === 'string' && row.dimensions.trim()
          ? row.dimensions.trim().slice(0, 60)
          : 'לפי מפרט היצרן',
      material:
        typeof row?.material === 'string' && row.material.trim()
          ? row.material.trim().slice(0, 80)
          : 'חומר גימור מקורי',
      colorHex:
        typeof row?.colorHex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(row.colorHex.trim())
          ? row.colorHex.trim().toUpperCase()
          : '#D8D2C8',
      sku:
        typeof row?.sku === 'string' && row.sku.trim()
          ? row.sku.trim().slice(0, 28)
          : `WEB-${(i + 1).toString().padStart(2, '0')}${Math.floor(100 + Math.random() * 899)}`,
      description:
        typeof row?.description === 'string' && row.description.trim()
          ? row.description.trim().slice(0, 220)
          : `${name} מבית ${storeName} — אותר בזמן אמת ב-Google Search.`,
      externalUrl: chosenUrl,
      sourceTitle: matchingSource?.title,
    });
  }

  if (items.length === 0) {
    throw new Error(
      'לא נמצאו פריטים מובנים עם מחיר תקף בחיפוש זה. נסה לציין מוצר ספציפי יותר (לדוגמה: "ספה תלת מושבית איקאה" או "שולחן אוכל אלון ביתילי").'
    );
  }

  const searchQueries = Array.isArray(metadata?.webSearchQueries)
    ? metadata.webSearchQueries
        .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
        .slice(0, 4)
    : [];

  return {
    items,
    sources,
    searchQueries,
    fetchedAt: new Date().toISOString(),
  };
}

export interface AuditRoomSpatialInput {
  floorPlan: FloorPlanSpec;
  placedItems: FloorPlanPlacedItem[];
  roomType: RoomType;
  projectMode: ProjectMode;
}

export async function auditRoomLayoutSpatial(
  input: AuditRoomSpatialInput
): Promise<SpatialAuditReport> {
  const ai = getGeminiClient();
  const roomW = Math.max(200, Math.round(input.floorPlan.roomWidthCm));
  const roomD = Math.max(200, Math.round(input.floorPlan.roomDepthCm));
  const geom = computeSpatialGeometry(input.floorPlan, input.placedItems);

  const openingsDesc = input.floorPlan.openings
    .map(
      (op) =>
        `- ${op.id}: ${op.type === 'door' ? 'דלת' : 'חלון'} "${op.labelHebrew}" על קיר ${op.wall}, מרחק התחלה ${op.offsetCm} ס"מ, רוחב ${op.widthCm} ס"מ${op.swingInside ? ' (פתיחה פנימה)' : ''}`
    )
    .join('\n');

  const itemsDesc = geom.items
    .map(
      (it) =>
        `- instanceId="${it.instanceId}" | שם: "${it.name}" | תפקיד: ${it.role} | מיקום (שמאל-עליון): (${it.x}, ${it.y}) ס"מ | מידה בפועל: ${it.w}×${it.h} ס"מ | מרכז: (${it.cx}, ${it.cy})`
    )
    .join('\n');

  const pairsDesc =
    geom.pairClearances.length > 0
      ? geom.pairClearances
          .slice(0, 18)
          .map(
            (p) =>
              `- בין "${p.itemA.name}" (${p.itemA.instanceId}) ל-"${p.itemB.name}" (${p.itemB.instanceId}): מרווח נמדד ${p.gapCm} ס"מ [קו קואורדינטות (${p.x1Cm},${p.y1Cm}) -> (${p.x2Cm},${p.y2Cm})] | סוג: ${p.pairKind} | תקן מומלץ: ${p.recommendedMinCm}${p.recommendedMaxCm ? `-${p.recommendedMaxCm}` : '+'} ס"מ | מצב גיאומטרי: ${p.status}`
          )
          .join('\n')
      : 'אין עדיין זוגות פריטים צמודים שנמדדו.';

  const openingChecksDesc = geom.openingChecks
    .map(
      (o) =>
        `- פתח "${o.openingLabel}" (${o.openingType}, קיר ${o.wall}): פריט קרוב ביותר "${o.nearestItemName ?? 'אין'}" (${o.nearestItemId ?? 'none'}), מרחק נמדד ${o.clearanceCm} ס"מ, מומלץ לפחות ${o.recommendedMinCm} ס"מ [קו (${o.x1Cm},${o.y1Cm})->(${o.x2Cm},${o.y2Cm})], מצב: ${o.status}`
    )
    .join('\n');

  const prompt = `אתה אדריכל פנים בכיר ומומחה לארגונומיה וזרימת תנועה בחלל (בהתבסס על תקני Neufert, NKBA ואדריכלות מגורים מודרנית).
בצע ביקורת מרחבית עמוקה (AI Spatial Audit) לפריסת הריהוט הנוכחית במתכנן החדר:
- סוג חדר: ${ROOM_LABELS[input.roomType]} (${input.projectMode === 'contractor' ? 'דירה חדשה מקבלן' : 'שיפוץ'})
- מידות החדר: רוחב (ציר X משמאל לימין) ${roomW} ס"מ × עומק (ציר Y מלמעלה למטה) ${roomD} ס"מ (שטח ${geom.roomAreaSqm} מ"ר)
- קיר אור טבעי ראשי: ${input.floorPlan.naturalLightWall}
- אחוז תפוסת ריהוט ברצפה: ${geom.furnitureCoveragePct}% (תקן נוח לסלון/מגורים: 35%-55%)
- מרווח מעבר מינימלי שנמדד: ${geom.minWalkwayClearanceCm} ס"מ

פתחים (דלתות וחלונות):
${openingsDesc || 'אין פתחים מוגדרים'}

פריטי ריהוט המוצבים כרגע (קואורדינטות בס"מ):
${itemsDesc || 'אין פריטי ריהוט מוצבים עדיין'}

מדידות מרווח מדויקות בין זוגות פריטים (השתמש בערכי הס"מ המדויקים הללו — אל תמציא מספרים אחרים!):
${pairsDesc}

בדיקת מרווח פתחים ודלתות:
${openingChecksDesc}

הנחיות הביקורת האדריכלית:
1. ציין ציון זרימה וארגונומיה כולל (overallScore: 0-100), דרגה קצרה בעברית (flowGradeHebrew), ותמצית אדריכלית חדה (executiveSummaryHebrew).
2. ספק 3 ציוני משנה (0-100): circulationScore (זרימת תנועה ומעברים), ergonomicsScore (מרחקים ארגונומיים כגון 38-48 ס"מ בין ספה לשולחן קפה, 90 ס"מ מעבר ראשי, 75-90 ס"מ שליפת כיסאות), daylightAccessScore (שמירה על גישה לחלונות, אור טבעי ופתיחת דלתות).
3. הפק רשימה של 2 עד 6 ממצאי צווארי בקבוק ומרווחים (bottlenecks):
   - חובה לציין את ה-measuredCm המדויק לפי המדידות למעלה, את recommendedMinCm (ואופציונלית recommendedMaxCm למשל 48 בין ספה לשולחן סלון), guidelineRefHebrew (הפניה לתקן אדריכלי), explanationHebrew, ו-fixActionHebrew עם המלצת הזזה מעשית בס"מ.
   - כלול קואורדינטות x1Cm, y1Cm, x2Cm, y2Cm מדויקות על גבי התוכנית (בטווח 0..${roomW} ו-0..${roomD}) ואת involvedInstanceIds (מזהי instanceId מדויקים מהרשימה למעלה).
   - כאשר יש תיקון מיקום פשוט לרהיט ספציפי (במיוחד ל-critical או warning), הוסף suggestedMove עם instanceId מדויק ויעד targetXCm, targetYCm חוקי שמשפר את המרווח בלי לצאת מגבולות החדר!
4. הפק 2 עד 3 דפוסי תנועה (trafficPatterns) עיקריים בחלל (לדוגמה: "ציר כניסה מהדלת אל מרכז הישיבה", "מעבר חופשי לוויטרינה ואור טבעי", "היקף פינת הישיבה/אוכל") עם status ('clear' | 'constricted' | 'blocked'), minWidthCm, recommendedWidthCm, noteHebrew, ומערך נקודות points (3-5 נקודות xCm, yCm בקנה מידה של החדר) לשרטוט מסלול התנועה על גבי התוכנית.
5. ציין 2-3 חוזקות ארגונומיות חיוביות (ergonomicWinsHebrew).
החזר תשובה בעברית בלבד בשדות הטקסט, בפורמט JSON מדויק לפי הסכמה.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [{ text: prompt }],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          overallScore: { type: Type.NUMBER },
          flowGradeHebrew: { type: Type.STRING },
          executiveSummaryHebrew: { type: Type.STRING },
          circulationScore: { type: Type.NUMBER },
          ergonomicsScore: { type: Type.NUMBER },
          daylightAccessScore: { type: Type.NUMBER },
          bottlenecks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                severity: { type: Type.STRING, description: 'critical, warning, or optimal' },
                category: {
                  type: Type.STRING,
                  description:
                    'sofa_table, walkway, door_swing, seating_pullout, window_access, or zone_crowding',
                },
                titleHebrew: { type: Type.STRING },
                measuredCm: { type: Type.NUMBER },
                recommendedMinCm: { type: Type.NUMBER },
                recommendedMaxCm: { type: Type.NUMBER },
                guidelineRefHebrew: { type: Type.STRING },
                explanationHebrew: { type: Type.STRING },
                fixActionHebrew: { type: Type.STRING },
                involvedInstanceIds: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                x1Cm: { type: Type.NUMBER },
                y1Cm: { type: Type.NUMBER },
                x2Cm: { type: Type.NUMBER },
                y2Cm: { type: Type.NUMBER },
                suggestedMoveInstanceId: { type: Type.STRING },
                suggestedMoveTargetXCm: { type: Type.NUMBER },
                suggestedMoveTargetYCm: { type: Type.NUMBER },
              },
              required: [
                'id',
                'severity',
                'category',
                'titleHebrew',
                'measuredCm',
                'recommendedMinCm',
                'guidelineRefHebrew',
                'explanationHebrew',
                'fixActionHebrew',
                'involvedInstanceIds',
                'x1Cm',
                'y1Cm',
                'x2Cm',
                'y2Cm',
              ],
            },
          },
          trafficPatterns: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                nameHebrew: { type: Type.STRING },
                status: { type: Type.STRING, description: 'clear, constricted, or blocked' },
                minWidthCm: { type: Type.NUMBER },
                recommendedWidthCm: { type: Type.NUMBER },
                noteHebrew: { type: Type.STRING },
                points: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      xCm: { type: Type.NUMBER },
                      yCm: { type: Type.NUMBER },
                    },
                    required: ['xCm', 'yCm'],
                  },
                },
              },
              required: [
                'id',
                'nameHebrew',
                'status',
                'minWidthCm',
                'recommendedWidthCm',
                'noteHebrew',
                'points',
              ],
            },
          },
          ergonomicWinsHebrew: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: [
          'overallScore',
          'flowGradeHebrew',
          'executiveSummaryHebrew',
          'circulationScore',
          'ergonomicsScore',
          'daylightAccessScore',
          'bottlenecks',
          'trafficPatterns',
          'ergonomicWinsHebrew',
        ],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('לא התקבלה תשובה מבקר המרחב (Gemini). אנא נסה שוב.');
  }

  const parsed = JSON.parse(rawText) as {
    overallScore?: number;
    flowGradeHebrew?: string;
    executiveSummaryHebrew?: string;
    circulationScore?: number;
    ergonomicsScore?: number;
    daylightAccessScore?: number;
    bottlenecks?: Array<{
      id?: string;
      severity?: string;
      category?: string;
      titleHebrew?: string;
      measuredCm?: number;
      recommendedMinCm?: number;
      recommendedMaxCm?: number;
      guidelineRefHebrew?: string;
      explanationHebrew?: string;
      fixActionHebrew?: string;
      involvedInstanceIds?: string[];
      x1Cm?: number;
      y1Cm?: number;
      x2Cm?: number;
      y2Cm?: number;
      suggestedMoveInstanceId?: string;
      suggestedMoveTargetXCm?: number;
      suggestedMoveTargetYCm?: number;
    }>;
    trafficPatterns?: Array<{
      id?: string;
      nameHebrew?: string;
      status?: string;
      minWidthCm?: number;
      recommendedWidthCm?: number;
      noteHebrew?: string;
      points?: Array<{ xCm?: number; yCm?: number }>;
    }>;
    ergonomicWinsHebrew?: string[];
  };

  const clampScore = (v: unknown, fallback = 78) =>
    Math.max(15, Math.min(100, Math.round(Number.isFinite(Number(v)) ? Number(v) : fallback)));
  const clampX = (v: unknown) =>
    Math.max(0, Math.min(roomW, Math.round(Number.isFinite(Number(v)) ? Number(v) : roomW / 2)));
  const clampY = (v: unknown) =>
    Math.max(0, Math.min(roomD, Math.round(Number.isFinite(Number(v)) ? Number(v) : roomD / 2)));

  const itemById = new Map(geom.items.map((it) => [it.instanceId, it]));

  const normalizeSeverity = (s?: string): SpatialBottleneckSeverity =>
    s === 'critical' || s === 'warning' || s === 'optimal' ? s : 'warning';

  const normalizeCategory = (c?: string): SpatialBottleneckCategory =>
    c === 'sofa_table' ||
    c === 'walkway' ||
    c === 'door_swing' ||
    c === 'seating_pullout' ||
    c === 'window_access' ||
    c === 'zone_crowding'
      ? c
      : 'walkway';

  const bottlenecks: SpatialBottleneck[] = (parsed.bottlenecks ?? []).slice(0, 6).map((b, idx) => {
    const involved = Array.isArray(b.involvedInstanceIds)
      ? b.involvedInstanceIds.filter((id) => itemById.has(id))
      : [];

    let suggestedMove: SpatialBottleneck['suggestedMove'] = undefined;
    if (
      b.suggestedMoveInstanceId &&
      itemById.has(b.suggestedMoveInstanceId) &&
      Number.isFinite(Number(b.suggestedMoveTargetXCm)) &&
      Number.isFinite(Number(b.suggestedMoveTargetYCm))
    ) {
      const targetItem = itemById.get(b.suggestedMoveInstanceId)!;
      const clampedTargetX = Math.max(
        0,
        Math.min(roomW - targetItem.w, Math.round(Number(b.suggestedMoveTargetXCm)))
      );
      const clampedTargetY = Math.max(
        0,
        Math.min(roomD - targetItem.h, Math.round(Number(b.suggestedMoveTargetYCm)))
      );
      if (Math.abs(clampedTargetX - targetItem.x) >= 4 || Math.abs(clampedTargetY - targetItem.y) >= 4) {
        suggestedMove = {
          instanceId: targetItem.instanceId,
          targetXCm: clampedTargetX,
          targetYCm: clampedTargetY,
        };
      }
    }

    const recommendedMinCm = Math.max(
      20,
      Math.min(180, Math.round(Number(b.recommendedMinCm) || 80))
    );
    const recommendedMaxCm =
      Number.isFinite(Number(b.recommendedMaxCm)) && Number(b.recommendedMaxCm) > recommendedMinCm
        ? Math.min(220, Math.round(Number(b.recommendedMaxCm)))
        : undefined;

    return {
      id: typeof b.id === 'string' && b.id.trim() ? b.id.trim().slice(0, 40) : `bn-${idx + 1}`,
      severity: normalizeSeverity(b.severity),
      category: normalizeCategory(b.category),
      titleHebrew: String(b.titleHebrew ?? 'בדיקת מרווח ארגונומי').slice(0, 110),
      measuredCm: Math.max(0, Math.min(500, Math.round(Number(b.measuredCm) || 0))),
      recommendedMinCm,
      recommendedMaxCm,
      guidelineRefHebrew: String(
        b.guidelineRefHebrew ?? 'תקן מעבר אדריכלי מומלץ (80–90 ס"מ)'
      ).slice(0, 140),
      explanationHebrew: String(b.explanationHebrew ?? '').slice(0, 280),
      fixActionHebrew: String(b.fixActionHebrew ?? '').slice(0, 220),
      involvedInstanceIds: involved,
      x1Cm: clampX(b.x1Cm),
      y1Cm: clampY(b.y1Cm),
      x2Cm: clampX(b.x2Cm),
      y2Cm: clampY(b.y2Cm),
      suggestedMove,
    };
  });

  const trafficPatterns: SpatialTrafficPath[] = (parsed.trafficPatterns ?? [])
    .slice(0, 4)
    .map((tp, idx) => {
      const status: SpatialTrafficPath['status'] =
        tp.status === 'clear' || tp.status === 'constricted' || tp.status === 'blocked'
          ? tp.status
          : 'constricted';
      const points = Array.isArray(tp.points)
        ? tp.points.slice(0, 6).map((pt) => ({
            xCm: clampX(pt.xCm),
            yCm: clampY(pt.yCm),
          }))
        : [];
      return {
        id: typeof tp.id === 'string' && tp.id.trim() ? tp.id.trim().slice(0, 40) : `tp-${idx + 1}`,
        nameHebrew: String(tp.nameHebrew ?? `ציר תנועה ${idx + 1}`).slice(0, 100),
        status,
        minWidthCm: Math.max(0, Math.min(400, Math.round(Number(tp.minWidthCm) || geom.minWalkwayClearanceCm))),
        recommendedWidthCm: Math.max(50, Math.min(140, Math.round(Number(tp.recommendedWidthCm) || 90))),
        noteHebrew: String(tp.noteHebrew ?? '').slice(0, 260),
        points:
          points.length >= 2
            ? points
            : [
                { xCm: Math.round(roomW * 0.85), yCm: Math.round(roomD * 0.25) },
                { xCm: Math.round(roomW * 0.5), yCm: Math.round(roomD * 0.5) },
                { xCm: Math.round(roomW * 0.25), yCm: Math.round(roomD * 0.2) },
              ],
      };
    });

  return {
    overallScore: clampScore(parsed.overallScore, 78),
    flowGradeHebrew: String(parsed.flowGradeHebrew ?? 'זרימה אדריכלית מאוזנת').slice(0, 100),
    executiveSummaryHebrew: String(
      parsed.executiveSummaryHebrew ?? 'הפריסה נבדקה מול תקני ארגונומיה ומעברים אדריכליים.'
    ).slice(0, 450),
    metrics: {
      primaryWalkwayMinCm: geom.minWalkwayClearanceCm,
      furnitureCoveragePct: geom.furnitureCoveragePct,
      circulationScore: clampScore(parsed.circulationScore, 78),
      ergonomicsScore: clampScore(parsed.ergonomicsScore, 80),
      daylightAccessScore: clampScore(parsed.daylightAccessScore, 82),
    },
    bottlenecks,
    trafficPatterns,
    ergonomicWinsHebrew: Array.isArray(parsed.ergonomicWinsHebrew)
      ? parsed.ergonomicWinsHebrew
          .filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
          .slice(0, 4)
          .map((w) => w.trim().slice(0, 180))
      : [],
    generatedAt: new Date().toISOString(),
  };
}

export interface TrendingProductCandidate {
  product: Product;
  wishlistCount: number;
  plannerCount: number;
  ordersCount: number;
  trendScore: number;
}

export interface DetectFloorPlanSuggestionsInput {
  imageBase64: string;
  mimeType: string;
  roomType: RoomType;
  projectMode: ProjectMode;
  roomWidthCm: number;
  roomDepthCm: number;
  candidates: TrendingProductCandidate[];
  designProfile?: DesignProfile | null;
}

export async function detectFloorPlanStyleAndSuggestions(
  input: DetectFloorPlanSuggestionsInput
): Promise<{
  detectedStyle: FloorPlanArchitecturalStyle;
  suggestions: DesignSuggestionItem[];
}> {
  const ai = getGeminiClient();

  const candidateById = new Map(input.candidates.map((c) => [c.product.id, c]));
  const profileSection =
    input.designProfile && isDesignProfileActive(input.designProfile)
      ? `\nהעדפות פרופיל העיצוב של המשתמש:\n${formatDesignProfileForPrompt(input.designProfile)}\n`
      : '';

  const catalogContext = input.candidates
    .slice(0, 28)
    .map(
      (c) =>
        `- productId: "${c.product.id}" | שם: ${c.product.name} | חנות: ${c.product.storeName} | קטגוריה: ${c.product.category} | מידות: ${c.product.dimensions} | חומר: ${c.product.material} | צבע: ${c.product.colorHex} | מחיר: ₪${c.product.price} | ביקוש טרנדי: ${c.wishlistCount} מועדפים, ${c.plannerCount} הצבות במתכנן, ${c.ordersCount} הזמנות (מדד טרנד: ${c.trendScore})`
    )
    .join('\n');

  const prompt = `אתה אדריכל פנים ואוצר ריהוט בכיר במערכת myhome.
נתונה תמונה של תוכנית קומה או חלל (${ROOM_LABELS[input.roomType]}, מידות משוערות ${input.roomWidthCm}×${input.roomDepthCm} ס"מ, ${
    input.projectMode === 'contractor' ? 'דירה חדשה מקבלן' : 'דירה בשיפוץ'
  }).${profileSection}

להלן פריטי הריהוט והתאורה הזמינים בקניון כולל מדדי הביקוש והטרנדיות האמיתיים שלהם מהמערכת:
${catalogContext}

משימתך:
1. נתח את תמונת תוכנית הקומה / החדר וזהה את הסגנון האדריכלי שלה (לדוגמה: מודרני מינימליסטי, ים-תיכוני חם, סקנדינבי טבעי, ג'פנדי, תעשייתי אורבני, או קלאסי עכשווי).
2. ציין בקצרה בעברית את הרמזים האדריכליים שזוהו בתמונה (פרופורציות, מפתחי חלונות, זרימת חלל, חומרים או אור טבעי), 4 צבעי פלטה בהקס (#RRGGBB), ו-3 חומרים תואמים.
3. בחר בדיוק 4 עד 5 פריטי ריהוט/תאורה מהרשימה שלמעלה (חובה להשתמש אך ורק ב-productId מתוך הרשימה!) המשלבים התאמה אדריכלית גבוהה לסגנון שזוהה, פרופורציות שמתאימות לחדר בגודל ${input.roomWidthCm}×${input.roomDepthCm} ס"מ, ומדד טרנדיות גבוה.
4. עבור כל פריט מוצע, החזר compatibilityScore (בין 72 ל-99), משפט קצר וממוקד בעברית (reasonHebrew) המסביר את ההתאמה לסגנון האדריכלי שזוהה, והערת מידה/מיקום קצרה בעברית (fitNoteHebrew).

החזר JSON תקני בלבד לפי הסכמה.`;

  let rawText = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: input.mimeType,
                data: input.imageBase64,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedStyle: {
                type: Type.OBJECT,
                properties: {
                  styleKey: { type: Type.STRING },
                  styleNameHebrew: { type: Type.STRING },
                  styleNameEnglish: { type: Type.STRING },
                  architecturalCuesHebrew: { type: Type.STRING },
                  paletteHex: { type: Type.ARRAY, items: { type: Type.STRING } },
                  recommendedMaterialsHebrew: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: [
                  'styleKey',
                  'styleNameHebrew',
                  'styleNameEnglish',
                  'architecturalCuesHebrew',
                  'paletteHex',
                  'recommendedMaterialsHebrew',
                ],
              },
              suggestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    productId: { type: Type.STRING },
                    compatibilityScore: { type: Type.NUMBER },
                    reasonHebrew: { type: Type.STRING },
                    fitNoteHebrew: { type: Type.STRING },
                  },
                  required: ['productId', 'compatibilityScore', 'reasonHebrew', 'fitNoteHebrew'],
                },
              },
            },
            required: ['detectedStyle', 'suggestions'],
          },
        },
      });
      rawText = (response.text ?? '').trim();
      if (rawText) break;
    } catch (err) {
      if (attempt === 0 && isOverloadError(err)) {
        await new Promise((resolve) => setTimeout(resolve, 900));
        continue;
      }
      throw err;
    }
  }

  if (!rawText) {
    throw new Error('לא התקבלה תשובה ממנוע זיהוי הסגנון. נסה שוב בעוד רגע.');
  }

  const parsed = JSON.parse(rawText) as {
    detectedStyle?: Partial<FloorPlanArchitecturalStyle>;
    suggestions?: Array<{
      productId?: string;
      compatibilityScore?: number;
      reasonHebrew?: string;
      fitNoteHebrew?: string;
    }>;
  };

  const rs = parsed.detectedStyle;
  const detectedStyle: FloorPlanArchitecturalStyle = {
    styleKey: String(rs?.styleKey ?? 'modern_minimalist').trim().slice(0, 50),
    styleNameHebrew: String(rs?.styleNameHebrew ?? 'מודרני מינימליסטי').trim().slice(0, 80),
    styleNameEnglish: String(rs?.styleNameEnglish ?? 'Modern Minimalist').trim().slice(0, 80),
    architecturalCuesHebrew: String(
      rs?.architecturalCuesHebrew ?? 'חלל מלבני מאוזן עם פתחי אור טבעי וגאומטריה נקייה המתאימה לריהוט בקווים ישרים.'
    )
      .trim()
      .slice(0, 240),
    paletteHex: Array.isArray(rs?.paletteHex)
      ? rs.paletteHex
          .filter((c): c is string => typeof c === 'string' && /^#[0-9A-Fa-f]{6}$/.test(c.trim()))
          .slice(0, 4)
      : ['#EAE4DA', '#D2C8BA', '#3C4744', '#C4A57B'],
    recommendedMaterialsHebrew: Array.isArray(rs?.recommendedMaterialsHebrew)
      ? rs.recommendedMaterialsHebrew
          .filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
          .slice(0, 4)
          .map((m) => m.trim().slice(0, 50))
      : ['עץ אלון טבעי', 'בד פשתן ובוקלה', 'מתכת שחורה מט'],
  };

  if (detectedStyle.paletteHex.length === 0) {
    detectedStyle.paletteHex = ['#EAE4DA', '#D2C8BA', '#3C4744', '#C4A57B'];
  }

  const seenIds = new Set<string>();
  const suggestions: DesignSuggestionItem[] = [];

  for (const item of parsed.suggestions ?? []) {
    const pid = typeof item.productId === 'string' ? item.productId.trim() : '';
    const candidate = candidateById.get(pid);
    if (!candidate || seenIds.has(pid)) continue;
    seenIds.add(pid);

    const scoreNum = Number(item.compatibilityScore);
    const compatibilityScore = Number.isFinite(scoreNum)
      ? Math.max(60, Math.min(99, Math.round(scoreNum)))
      : 88;

    suggestions.push({
      productId: pid,
      compatibilityScore,
      trendScore: candidate.trendScore,
      wishlistCount: candidate.wishlistCount,
      plannerCount: candidate.plannerCount,
      reasonHebrew: String(item.reasonHebrew ?? `משתלב בהרמוניה עם קו ${detectedStyle.styleNameHebrew}.`)
        .trim()
        .slice(0, 180),
      fitNoteHebrew: String(item.fitNoteHebrew ?? `מידות ${candidate.product.dimensions} מתאימות לפרופורציות החלל.`)
        .trim()
        .slice(0, 140),
    });

    if (suggestions.length >= 5) break;
  }

  return {
    detectedStyle,
    suggestions,
  };
}





