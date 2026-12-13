import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Armchair,
  Building2,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Heart,
  Move,
  Palette,
  ShoppingBag,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  Apartment,
  AuthUser,
  DesignProfile,
  DesignSet,
  FavoriteEntry,
  Product,
  ProjectMode,
  RoomType,
  SearchGroundedInsight,
  StyleMatchResult,
} from '../types';
import { isDesignProfileActive, preFilterStudioCatalog } from '../utils/designProfile';

interface StyleMatcherProps {
  projectMode: ProjectMode;
  roomType: RoomType;
  onChangeRoomType: (room: RoomType) => void;
  designSets: DesignSet[];
  products: Product[];
  favorites: FavoriteEntry[];
  activeApartment: Apartment;
  remainingBudget: number;
  authUser: AuthUser | null;
  authToken: string | null;
  designProfile?: DesignProfile;
  applyDesignProfile: boolean;
  onOpenPreferences: () => void;
  onRequestLogin: () => void;
  studioUploadedDataUrl: string | null;
  studioSamplePath: string;
  studioSourceKind: 'sample' | 'upload';
  onApplySetToStudio: (setId: string, uploadedRoomImageUrl?: string) => void;
  onJumpToBudgetSets: () => void;
  onToggleFavorite?: (kind: 'product' | 'set', itemId: string) => Promise<void>;
  onSendProductToPlanner?: (product: Product) => void;
  onOrderSet?: (setId: string, room: string) => Promise<void>;
}

const MATCHER_SAMPLES = [
  {
    id: 'ms-photo',
    label: 'חדר ריק מואר',
    path: '/src/assets/images/photo_empty_renovation_1796038260910.jpg',
  },
  {
    id: 'ms-med',
    label: 'סלון אבן ואור טבעי',
    path: '/src/assets/images/set_mediterranean_stone_1796038260009.jpg',
  },
  {
    id: 'ms-urban',
    label: 'מטבח וחלל אורבני',
    path: '/src/assets/images/set_urban_modern_1796038260143.jpg',
  },
];

const MAX_IMAGE_BYTES = 7 * 1024 * 1024;

export const StyleMatcher: React.FC<StyleMatcherProps> = ({
  projectMode,
  roomType,
  onChangeRoomType,
  designSets,
  products,
  favorites,
  activeApartment,
  remainingBudget,
  authUser,
  authToken,
  designProfile,
  applyDesignProfile,
  onOpenPreferences,
  onRequestLogin,
  studioUploadedDataUrl,
  studioSamplePath,
  studioSourceKind,
  onApplySetToStudio,
  onJumpToBudgetSets,
  onToggleFavorite,
  onSendProductToPlanner,
  onOrderSet,
}) => {
  const [sourceMode, setSourceMode] = useState<'studio' | 'upload' | 'sample'>('studio');
  const [customUploadUrl, setCustomUploadUrl] = useState<string | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [customSamplePath, setCustomSamplePath] = useState<string>(MATCHER_SAMPLES[0].path);
  const [prioritizeBudget, setPrioritizeBudget] = useState<boolean>(true);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matchResult, setMatchResult] = useState<StyleMatchResult | null>(null);
  const [activePaletteFilter, setActivePaletteFilter] = useState<string | null>(null);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [togglingFavId, setTogglingFavId] = useState<string | null>(null);
  const [orderingSetId, setOrderingSetId] = useState<string | null>(null);
  const [orderNotice, setOrderNotice] = useState<string | null>(null);
  const [brokenImageIds, setBrokenImageIds] = useState<Record<string, boolean>>({});

  // Google Search Grounding state for up-to-date style trends & materials
  const [trendInsight, setTrendInsight] = useState<SearchGroundedInsight | null>(null);
  const [loadingTrends, setLoadingTrends] = useState(false);
  const [trendsError, setTrendsError] = useState<string | null>(null);

  const isResidentViewOnly =
    authUser?.role === 'resident' && activeApartment.residentAccessMode === 'view_only';

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const activeProfile = applyDesignProfile && isDesignProfileActive(designProfile) ? designProfile : undefined;
  const preFiltered = useMemo(
    () => preFilterStudioCatalog(designSets, products, activeProfile),
    [designSets, products, activeProfile]
  );

  const activePreviewUrl =
    sourceMode === 'upload' && customUploadUrl
      ? customUploadUrl
      : sourceMode === 'sample'
        ? customSamplePath
        : studioSourceKind === 'upload' && studioUploadedDataUrl
          ? studioUploadedDataUrl
          : studioSamplePath;

  function loadUploadedFile(file: File | undefined) {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('פורמט התמונה אינו נתמך. יש להעלות קובץ PNG, JPG או WEBP.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError('גודל הקובץ חורג מ-7MB. אנא בחר תמונה קלה יותר.');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomUploadUrl(reader.result);
        setUploadedFileName(file.name);
        setSourceMode('upload');
        setMatchResult(null);
        setActivePaletteFilter(null);
      }
    };
    reader.readAsDataURL(file);
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    loadUploadedFile(e.target.files?.[0]);
    e.target.value = '';
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    loadUploadedFile(e.dataTransfer.files?.[0]);
  }

  async function handleCopyHex(hex: string) {
    try {
      await navigator.clipboard.writeText(hex);
      setCopiedHex(hex);
      setTimeout(() => setCopiedHex((cur) => (cur === hex ? null : cur)), 1600);
    } catch {
      // Ignore clipboard API refusal inside restricted frames
    }
  }

  async function handleFavClick(kind: 'product' | 'set', itemId: string) {
    if (!onToggleFavorite) return;
    if (!authUser) {
      onRequestLogin();
      return;
    }
    setTogglingFavId(`${kind}-${itemId}`);
    try {
      await onToggleFavorite(kind, itemId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בעדכון רשימת המועדפים.');
    } finally {
      setTogglingFavId(null);
    }
  }

  async function handleOrderMatchedSet(set: DesignSet) {
    if (!onOrderSet) return;
    if (!authUser) {
      onRequestLogin();
      return;
    }
    const roomNameHe =
      roomType === 'kitchen'
        ? 'מטבח'
        : roomType === 'bedroom'
          ? 'חדר שינה ראשי'
          : roomType === 'bathroom'
            ? 'חדר רחצה'
            : 'סלון';
    setOrderingSetId(set.id);
    setOrderNotice(null);
    setError(null);
    try {
      await onOrderSet(set.id, roomNameHe);
      setOrderNotice(
        `סט "${set.name}" הוזמן בהצלחה עבור ${activeApartment.title} (${roomNameHe}) ועדכן את מלאי הבית.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בהזמנת הסט.');
    } finally {
      setOrderingSetId(null);
    }
  }

  async function handleRunStyleMatch() {
    setLoading(true);
    setError(null);
    setActivePaletteFilter(null);
    try {
      let imageDataUrl: string | undefined;
      let sampleImagePath: string | undefined;

      if (sourceMode === 'upload' && customUploadUrl) {
        imageDataUrl = customUploadUrl;
      } else if (sourceMode === 'sample') {
        sampleImagePath = customSamplePath;
      } else if (studioSourceKind === 'upload' && studioUploadedDataUrl) {
        imageDataUrl = studioUploadedDataUrl;
      } else {
        sampleImagePath = studioSamplePath;
      }

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }

      const res = await fetch('/api/style-match', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          imageDataUrl,
          sampleImagePath,
          projectMode,
          roomType,
          maxBudget: prioritizeBudget && remainingBudget > 0 ? remainingBudget : undefined,
          applyDesignProfile: Boolean(activeProfile),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? 'שגיאה בהתאמת הסגנון לתמונה.');
      }
      setMatchResult(data.styleMatch);
      setTrendInsight(null);
      setTrendsError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בניתוח הסגנון והצבעים.');
    } finally {
      setLoading(false);
    }
  }

  async function handleFetchStyleTrends() {
    if (!matchResult) return;
    setLoadingTrends(true);
    setTrendsError(null);
    try {
      const paletteNames = matchResult.colorPalette
        .map((sw) => `${sw.nameHebrew} (${sw.hex})`)
        .join(', ');
      const roomHebrew =
        roomType === 'kitchen'
          ? 'מטבח ופינת אוכל'
          : roomType === 'bedroom'
            ? 'חדר שינה'
            : roomType === 'bathroom'
              ? 'חדר רחצה'
              : 'סלון ופינת אירוח';

      const res = await fetch('/api/search-grounding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'style_trends',
          query: `מגמות עיצוב פנים, חומרים ומחירים לסגנון ${matchResult.detectedStyleHebrew} ב${roomHebrew}`,
          contextHebrew: `אווירה אדריכלית: ${matchResult.architecturalVibeHebrew}. פלטת צבעים: ${paletteNames}.`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? 'שגיאה בשליפת מגמות עדכניות מ-Google Search.');
      }
      setTrendInsight(data.insight);
    } catch (err) {
      setTrendsError(err instanceof Error ? err.message : 'שגיאה בשליפת נתוני חיפוש עדכניים.');
    } finally {
      setLoadingTrends(false);
    }
  }

  const visibleMatchedProducts = useMemo(() => {
    if (!matchResult?.matchedProducts) return [];
    if (!activePaletteFilter) return matchResult.matchedProducts;
    const exact = matchResult.matchedProducts.filter(
      (mp) => mp.matchedPaletteHex.toUpperCase() === activePaletteFilter.toUpperCase()
    );
    return exact.length > 0 ? exact : matchResult.matchedProducts;
  }, [matchResult, activePaletteFilter]);

  return (
    <div id="style-matcher" className="mt-5 rounded-2xl border border-[#E6E5E0] bg-white p-4 shadow-2xs sm:mt-8 sm:p-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#EAE9E5] pb-4 sm:pb-5 lg:flex-row lg:items-end">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1E6B4F]">
            <Palette className="h-4 w-4 shrink-0" />
            <span>Style Matcher · ניתוח סגנון אדריכלי והתאמת ריהוט (Gemini)</span>
          </div>
          <h3 className="font-display mt-1 text-xl font-medium text-[#222222] sm:text-2xl">
            זיהוי סגנון, פלטת צבעים והתאמת סטים ופריטים ממלאי הקניון
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#595959]">
            העלו תמונת חדר מהמכשיר או בחרו מתמונת הסטודיו — Gemini מנתח את הסגנון האדריכלי והגוונים הדומיננטיים ומתעדף סטים ופריטי ריהוט זמינים מהמלאי.
          </p>
        </div>

        <label className="btn-secondary w-full cursor-pointer px-4 py-2.5 text-xs sm:w-auto sm:py-2 sm:whitespace-nowrap">
          <Upload className="h-3.5 w-3.5 shrink-0 text-[#1E6B4F]" />
          <span>העלה תמונת חדר מהמכשיר</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileUpload}
            className="hidden"
          />
        </label>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Source Image, Dropzone & Options (4 cols) */}
        <div className="flex flex-col justify-between rounded-xl border border-[#E6E5E0] bg-[#FAF9F7] p-4 lg:col-span-4">
          <div className="space-y-4">
            {/* Drag & Drop Room Image Preview */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`relative overflow-hidden rounded-lg border-2 transition-colors ${
                isDragging
                  ? 'border-[#1E6B4F] bg-[#EEF7F3]'
                  : 'border-dashed border-[#D6D4CD] bg-white'
              }`}
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-[#EFECE6]">
                <img
                  src={activePreviewUrl}
                  alt="תמונת חדר לניתוח סגנון ופלטת צבעים"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
              {isDragging && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#1E6B4F]/85 text-white">
                  <Upload className="h-6 w-6" />
                  <span className="mt-1.5 text-xs font-semibold">שחרר כאן להעלאת תמונת החדר</span>
                </div>
              )}
              <div className="flex items-center justify-between border-t border-[#EAE9E5] bg-white px-3 py-2 text-[11px] text-[#595959]">
                <span className="truncate">
                  {sourceMode === 'upload' && uploadedFileName
                    ? `קובץ מותאם: ${uploadedFileName}`
                    : sourceMode === 'studio'
                      ? 'מקור: תמונת הסטודיו הפעילה'
                      : 'מקור: חלל לדוגמה'}
                </span>
                <span className="shrink-0 text-[#1E6B4F]">גרור תמונה להחלפה</span>
              </div>
            </div>

            {/* Source Quick Pickers */}
            <div>
              <div className="mb-1.5 text-[11px] font-semibold text-[#222222]">בחירת תמונת מקור</div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setSourceMode('studio');
                    setMatchResult(null);
                  }}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    sourceMode === 'studio'
                      ? 'border-[#1E6B4F] bg-[#1E6B4F] text-white'
                      : 'border-[#DCDAD3] bg-white text-[#333333] hover:border-[#1E6B4F]'
                  }`}
                >
                  תמונת הסטודיו הפעילה
                </button>
                {MATCHER_SAMPLES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setCustomSamplePath(s.path);
                      setSourceMode('sample');
                      setMatchResult(null);
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      sourceMode === 'sample' && customSamplePath === s.path
                        ? 'border-[#1E6B4F] bg-[#1E6B4F] text-white'
                        : 'border-[#DCDAD3] bg-white text-[#333333] hover:border-[#1E6B4F]'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Room Type & Budget Priority Controls */}
            <div className="space-y-3 border-t border-[#EAE9E5] pt-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#222222]">
                  סוג החלל בתמונה
                </label>
                <select
                  value={roomType}
                  onChange={(e) => onChangeRoomType(e.target.value as RoomType)}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                >
                  <option value="living">סלון ופינת אירוח</option>
                  <option value="kitchen">מטבח ופינת אוכל</option>
                  <option value="bedroom">חדר שינה ראשי</option>
                  <option value="bathroom">חדר רחצה</option>
                </select>
              </div>

              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#E6E5E0] bg-white p-2.5 text-xs text-[#333333]">
                <input
                  type="checkbox"
                  checked={prioritizeBudget}
                  onChange={(e) => setPrioritizeBudget(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 accent-[#1E6B4F]"
                />
                <span>
                  <strong className="font-medium text-[#222222]">תעדף התאמה לתקציב הדירה</strong>
                  <span className="mt-0.5 block font-mono-nums text-[11px] text-[#595959]">
                    יתרה זמינה ב{activeApartment.title}: ₪{remainingBudget.toLocaleString('he-IL')}
                  </span>
                </span>
              </label>
            </div>
          </div>

          <div className="mt-5 space-y-2.5 border-t border-[#EAE9E5] pt-4">
            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-[#E5A99C] bg-[#FFF4F1] p-2.5 text-xs text-[#9A3412]">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={handleRunStyleMatch}
              className="btn-primary w-full px-4 py-2.5 text-sm"
            >
              <Sparkles className="h-4 w-4" />
              <span>
                {loading
                  ? 'מנתח סגנון אדריכלי, צבעים ומלאי...'
                  : 'זהה סגנון והתאם ריהוט מהמלאי'}
              </span>
            </button>
          </div>
        </div>

        {/* Results Panel (8 cols) */}
        <div className="flex flex-col justify-between rounded-xl border border-[#E6E5E0] bg-white p-4 sm:p-5 lg:col-span-8">
          {!matchResult ? (
            preFiltered.hasActiveProfile ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EAE9E5] pb-4">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1E6B4F]">
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>הצעות מסוננות מראש לפי פרופיל העיצוב בחשבון</span>
                    </div>
                    <p className="mt-1 text-xs text-[#595959]">
                      מוצגים <strong className="font-mono-nums text-[#222222]">{preFiltered.matchedSets.length} סטים</strong> ו-
                      <strong className="font-mono-nums text-[#222222]">{preFiltered.matchedProducts.length} פריטים</strong> תואמים להעדפות שלך. לחיצה על ״זהה סגנון והתאם ריהוט מהמלאי״ תשלב גם ניתוח תמונת חדר ב-Gemini.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenPreferences}
                    className="text-xs font-semibold text-[#1E6B4F] underline-offset-4 hover:underline"
                  >
                    עדכן פרופיל עיצוב
                  </button>
                </div>

                {orderNotice && (
                  <div className="flex items-center gap-2 rounded-lg border border-[#8AB89E] bg-[#EEF6F1] px-3 py-2 text-xs text-[#1E4D36]">
                    <Check className="h-4 w-4 shrink-0" />
                    <span>{orderNotice}</span>
                  </div>
                )}

                {/* Pre-Filtered Matching Sets */}
                <div>
                  <div className="mb-2.5 text-xs font-semibold text-[#222222]">
                    סטים מומלצים התואמים לפרופיל שלך ({Math.min(3, preFiltered.matchedSets.length)})
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    {preFiltered.matchedSets.slice(0, 3).map(({ set, matchedLabels }) => {
                      const fitsBudget = set.totalPrice <= remainingBudget;
                      const isSetFav = favorites.some((f) => f.kind === 'set' && f.itemId === set.id);
                      return (
                        <div
                          key={`prefilter-set-${set.id}`}
                          className="flex flex-col justify-between rounded-xl border border-[#E2E1DC] bg-[#FAF9F7] p-3 transition-colors hover:border-[#1E6B4F]/60"
                        >
                          <div>
                            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-[#E6E5E0] bg-[#ECE8DF]">
                              <img
                                src={set.imageUrl}
                                alt={set.name}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            </div>
                            <div className="mt-2 flex items-baseline justify-between gap-2">
                              <div className="text-xs font-semibold text-[#222222]">{set.name}</div>
                              <div className="font-mono-nums text-xs font-bold text-[#1E6B4F] whitespace-nowrap">
                                ₪{set.totalPrice.toLocaleString('he-IL')}
                              </div>
                            </div>
                            <div className="mt-1 text-[11px] text-[#595959]">{set.styleLabel}</div>
                            {matchedLabels.length > 0 && (
                              <div className="mt-1.5 text-[10px] font-medium text-[#1E6B4F]">
                                תואם ל: {matchedLabels.slice(0, 3).join(' · ')}
                              </div>
                            )}
                          </div>

                          <div className="mt-3 space-y-2 border-t border-[#E6E5E0] pt-2">
                            <div className="flex items-center justify-between text-[10px]">
                              <span className={fitsBudget ? 'text-[#1E6B4F]' : 'text-[#B45309]'}>
                                {fitsBudget ? 'עומד בתקציב הדירה' : 'מעל יתרת התקציב'}
                              </span>
                              {onToggleFavorite && (
                                <button
                                  type="button"
                                  disabled={togglingFavId === `set-${set.id}`}
                                  onClick={() => handleFavClick('set', set.id)}
                                  aria-label={isSetFav ? 'הסר סט מהמועדפים' : 'שמור סט במועדפים'}
                                  className={`rounded border p-1 transition-colors ${
                                    isSetFav
                                      ? 'border-[#1E6B4F] bg-[#EEF7F3] text-[#1E6B4F]'
                                      : 'border-[#DCDAD3] bg-white text-[#595959] hover:border-[#1E6B4F]'
                                  }`}
                                >
                                  <Heart className={`h-3 w-3 ${isSetFav ? 'fill-[#1E6B4F]' : ''}`} />
                                </button>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  onApplySetToStudio(
                                    set.id,
                                    sourceMode === 'upload' && customUploadUrl
                                      ? customUploadUrl
                                      : undefined
                                  )
                                }
                                className="btn-primary flex-1 px-2 py-1.5 text-[11px] whitespace-nowrap"
                              >
                                החל בהדמיה
                              </button>
                              {onOrderSet && !isResidentViewOnly && (
                                <button
                                  type="button"
                                  disabled={orderingSetId === set.id}
                                  onClick={() => void handleOrderMatchedSet(set)}
                                  className="rounded-lg border border-[#1E6B4F] bg-[#EEF7F3] px-2 py-1.5 text-[11px] font-semibold text-[#1E6B4F] whitespace-nowrap transition-colors hover:bg-[#1E6B4F] hover:text-white disabled:opacity-60"
                                >
                                  {orderingSetId === set.id ? 'מזמין...' : 'הזמן'}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Pre-Filtered Matching Products */}
                {preFiltered.matchedProducts.length > 0 && (
                  <div className="border-t border-[#EAE9E5] pt-4">
                    <div className="mb-2.5 flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#222222]">
                        פריטי ריהוט וחיפוי מסוננים מראש מהמלאי
                      </span>
                      <span className="font-mono-nums text-[11px] text-[#595959]">
                        מציג {Math.min(4, preFiltered.matchedProducts.length)} מתוך {preFiltered.matchedProducts.length}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {preFiltered.matchedProducts.slice(0, 4).map(({ product: prod, matchedLabels }) => {
                        const isProdFav = favorites.some(
                          (f) => f.kind === 'product' && f.itemId === prod.id
                        );
                        return (
                          <div
                            key={`prefilter-prod-${prod.id}`}
                            className="flex items-center justify-between gap-3 rounded-xl border border-[#E6E5E0] bg-white p-3 transition-colors hover:border-[#1E6B4F]/60"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-[#EAE9E5] bg-[#F3F1EC]">
                                {prod.imageUrl && !brokenImageIds[prod.id] ? (
                                  <img
                                    src={prod.imageUrl}
                                    alt={prod.name}
                                    referrerPolicy="no-referrer"
                                    onError={() =>
                                      setBrokenImageIds((prev) => ({ ...prev, [prod.id]: true }))
                                    }
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <div
                                    className="flex h-full w-full items-center justify-center"
                                    style={{ backgroundColor: `${prod.colorHex || '#E6E2D8'}33` }}
                                  >
                                    <span
                                      className="h-5 w-5 rounded border border-black/15"
                                      style={{ backgroundColor: prod.colorHex || '#CFC8BC' }}
                                    />
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="truncate text-xs font-semibold text-[#222222]">
                                  {prod.name}
                                </div>
                                <div className="truncate text-[10px] text-[#595959]">
                                  {prod.storeName} · ₪{prod.price.toLocaleString('he-IL')}
                                </div>
                                {matchedLabels.length > 0 && (
                                  <div className="truncate text-[10px] text-[#1E6B4F]">
                                    {matchedLabels.slice(0, 2).join(' · ')}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              {onSendProductToPlanner && (
                                <button
                                  type="button"
                                  onClick={() => onSendProductToPlanner(prod)}
                                  title="העבר למתכנן החדר"
                                  className="rounded-lg border border-[#1E6B4F] bg-[#EEF7F3] px-2 py-1.5 text-[10px] font-semibold text-[#1E6B4F] transition-colors hover:bg-[#1E6B4F] hover:text-white"
                                >
                                  למתכנן
                                </button>
                              )}
                              {onToggleFavorite && (
                                <button
                                  type="button"
                                  disabled={togglingFavId === `product-${prod.id}`}
                                  onClick={() => handleFavClick('product', prod.id)}
                                  aria-label={isProdFav ? 'הסר מהמועדפים' : 'שמור במועדפים'}
                                  className={`rounded-lg border p-1.5 transition-colors ${
                                    isProdFav
                                      ? 'border-[#1E6B4F] bg-[#EEF7F3] text-[#1E6B4F]'
                                      : 'border-[#DCDAD3] bg-white text-[#595959] hover:border-[#1E6B4F]'
                                  }`}
                                >
                                  <Heart className={`h-3 w-3 ${isProdFav ? 'fill-[#1E6B4F]' : ''}`} />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="my-auto py-12 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#FAF9F7] text-[#1E6B4F]">
                  <Palette className="h-6 w-6" />
                </div>
                <div className="mt-3 text-base font-semibold text-[#222222]">
                  התאמת עיצוב חכמה לפי תמונת החדר שלכם
                </div>
                <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#595959]">
                  לחצו על ״זהה סגנון והתאם ריהוט מהמלאי״ כדי ש-Gemini ינתח את המאפיינים האדריכליים ופלטת הצבעים בחלל וידרג את הסטים והפריטים המתאימים ביותר מתוך{' '}
                  <strong className="font-mono-nums text-[#222222]">{designSets.length} סטים</strong> ו-
                  <strong className="font-mono-nums text-[#222222]">{products.length} פריטים</strong> במלאי הקניון.
                </p>
                <button
                  type="button"
                  onClick={onOpenPreferences}
                  className="btn-secondary mt-4 px-4 py-2 text-xs"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#1E6B4F]" />
                  <span>הגדר פרופיל עיצוב קבוע לסינון מוקדם</span>
                </button>
              </div>
            )
          ) : (
            <div className="space-y-6">
              {/* 1. Architectural Style + Color Palette Extraction */}
              <div className="grid grid-cols-1 gap-5 border-b border-[#EAE9E5] pb-5 md:grid-cols-12">
                <div className="space-y-2.5 md:col-span-6">
                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#1E6B4F]">
                      <Building2 className="h-3.5 w-3.5" />
                      <span>סגנון אדריכלי שזוהה בתמונה</span>
                    </div>
                    <div className="mt-1 font-display text-lg font-medium text-[#222222]">
                      {matchResult.detectedStyleHebrew}
                    </div>
                    <div className="mt-0.5 text-xs font-medium text-[#4A4A46]">
                      {matchResult.architecturalVibeHebrew}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#595959]">
                      {matchResult.styleSummaryHebrew}
                    </p>
                  </div>

                  {matchResult.architecturalElementsHebrew &&
                    matchResult.architecturalElementsHebrew.length > 0 && (
                      <div className="border-t border-[#EFECE6] pt-2.5">
                        <div className="mb-1.5 text-[11px] font-medium text-[#595959]">
                          אלמנטים מבניים שזוהו בחלל:
                        </div>
                        <ul className="space-y-1 text-[11px] text-[#333333]">
                          {matchResult.architecturalElementsHebrew.map((el, idx) => (
                            <li key={`el-${idx}`} className="flex items-start gap-1.5">
                              <span aria-hidden="true" className="text-[#1E6B4F]">—</span>
                              <span>{el}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                </div>

                {/* Color Palette Swatches */}
                <div className="md:col-span-6">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-[#1E6B4F]">
                      פלטת הצבעים שחולצה מהחדר
                    </span>
                    {activePaletteFilter && (
                      <button
                        type="button"
                        onClick={() => setActivePaletteFilter(null)}
                        className="font-medium text-[#595959] underline hover:text-[#1E6B4F]"
                      >
                        הצג את כל הגוונים
                      </button>
                    )}
                  </div>

                  {/* Proportional Color Spectrum Bar */}
                  <div className="mt-2 flex h-4 w-full overflow-hidden rounded-md border border-[#DCDAD3]">
                    {matchResult.colorPalette.map((sw, i) => (
                      <div
                        key={`bar-${i}`}
                        style={{ width: `${sw.percentage}%`, backgroundColor: sw.hex }}
                        title={`${sw.nameHebrew} (${sw.hex})`}
                      />
                    ))}
                  </div>

                  <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {matchResult.colorPalette.map((sw, i) => {
                      const isActive =
                        activePaletteFilter?.toUpperCase() === sw.hex.toUpperCase();
                      return (
                        <div
                          key={`sw-${i}`}
                          className={`flex items-center justify-between gap-2 rounded-lg border p-2 transition-colors ${
                            isActive
                              ? 'border-[#1E6B4F] bg-[#EEF7F3]'
                              : 'border-[#EAE9E5] bg-[#FAF9F7] hover:border-[#C5C3BC]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setActivePaletteFilter((cur) =>
                                cur?.toUpperCase() === sw.hex.toUpperCase() ? null : sw.hex
                              )
                            }
                            className="flex min-w-0 flex-1 items-center gap-2 text-right"
                            title="סנן פריטים מומלצים לפי גוון זה"
                          >
                            <span
                              className="h-7 w-7 shrink-0 rounded-md border border-black/15"
                              style={{ backgroundColor: sw.hex }}
                            />
                            <div className="min-w-0">
                              <div className="truncate text-[11px] font-semibold text-[#222222]">
                                {sw.nameHebrew}
                              </div>
                              <div className="truncate text-[10px] text-[#595959]">
                                {sw.roleHebrew}
                              </div>
                              <div className="font-mono-nums text-[10px] text-[#7A7973]">
                                {sw.hex} · {sw.percentage}%
                              </div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyHex(sw.hex)}
                            aria-label={`העתק קוד צבע ${sw.hex}`}
                            className="shrink-0 rounded p-1 text-[#7A7973] hover:bg-white hover:text-[#1E6B4F]"
                            title="העתק קוד HEX"
                          >
                            {copiedHex === sw.hex ? (
                              <Check className="h-3 w-3 text-[#1E6B4F]" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 2. Ranked Matching Furniture Sets from Mall Inventory */}
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#222222]">
                    סטים מדורגים מהקניון לפי התאמה אדריכלית ופלטת צבעים ({matchResult.recommendations.length})
                  </span>
                  <span className="text-[#595959]">
                    יתרת תקציב ל{activeApartment.title}:{' '}
                    <strong className="font-mono-nums text-[#1E6B4F]">
                      ₪{remainingBudget.toLocaleString('he-IL')}
                    </strong>
                  </span>
                </div>

                {orderNotice && (
                  <div className="mb-3 flex items-center gap-2 rounded-lg border border-[#8AB89E] bg-[#EEF6F1] px-3 py-2 text-xs text-[#1E4D36]">
                    <Check className="h-4 w-4 shrink-0" />
                    <span>{orderNotice}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
                  {matchResult.recommendations.map((rec, rankIdx) => {
                    const set = designSets.find((s) => s.id === rec.setId);
                    if (!set) return null;
                    const fitsBudget = set.totalPrice <= remainingBudget;
                    const isSetFav = favorites.some((f) => f.kind === 'set' && f.itemId === set.id);

                    const includedProducts = (
                      rec.highlightedProductIds?.length
                        ? rec.highlightedProductIds
                        : set.items.map((it) => it.productId)
                    )
                      .map((pid) => productById.get(pid))
                      .filter((p): p is Product => Boolean(p))
                      .slice(0, 3);

                    return (
                      <div
                        key={set.id}
                        className="flex flex-col justify-between rounded-xl border border-[#E2E1DC] bg-[#FAF9F7] p-3.5 transition-colors hover:border-[#1E6B4F]/60"
                      >
                        <div>
                          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-[#E6E5E0] bg-[#ECE8DF]">
                            <img
                              src={set.imageUrl}
                              alt={set.name}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                            <div className="absolute top-2 left-2 rounded-md bg-[#1E6B4F] px-2 py-0.5 font-mono-nums text-[11px] font-semibold text-white">
                              #{rankIdx + 1} · {rec.matchScore}% התאמה
                            </div>
                          </div>

                          <div className="mt-2.5 flex items-baseline justify-between gap-2">
                            <div className="text-sm font-semibold text-[#222222]">{set.name}</div>
                            <div className="font-mono-nums text-xs font-bold text-[#1E6B4F] whitespace-nowrap">
                              ₪{set.totalPrice.toLocaleString('he-IL')}
                            </div>
                          </div>

                          {/* Dual Alignment Score Bars */}
                          <div className="mt-2 space-y-1.5 rounded-lg border border-[#EAE9E5] bg-white p-2 text-[10px]">
                            <div className="flex items-center gap-2">
                              <span className="w-20 shrink-0 text-[#595959]">סגנון אדריכלי</span>
                              <div className="h-1.5 flex-1 overflow-hidden rounded-sm bg-[#EFECE6]">
                                <div
                                  className="h-full bg-[#1E6B4F]"
                                  style={{ width: `${rec.architecturalMatchScore}%` }}
                                />
                              </div>
                              <span className="w-7 text-left font-mono-nums font-semibold text-[#222222]">
                                {rec.architecturalMatchScore}%
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="w-20 shrink-0 text-[#595959]">הרמוניית צבע</span>
                              <div className="h-1.5 flex-1 overflow-hidden rounded-sm bg-[#EFECE6]">
                                <div
                                  className="h-full bg-[#C57B2B]"
                                  style={{ width: `${rec.paletteMatchScore}%` }}
                                />
                              </div>
                              <span className="w-7 text-left font-mono-nums font-semibold text-[#222222]">
                                {rec.paletteMatchScore}%
                              </span>
                            </div>
                          </div>

                          <p className="mt-2 text-[11px] leading-relaxed text-[#4A4A46]">
                            {rec.reasonHebrew}
                          </p>
                          <p className="mt-1 text-[11px] text-[#1E6B4F]">
                            {rec.paletteHarmonyNoteHebrew}
                          </p>

                          {/* Highlighted Mall Items Included in This Set */}
                          {includedProducts.length > 0 && (
                            <div className="mt-2.5 border-t border-[#E6E5E0] pt-2">
                              <div className="text-[10px] font-semibold text-[#595959]">
                                פריטי מפתח בסט מהמלאי:
                              </div>
                              <ul className="mt-1 space-y-1">
                                {includedProducts.map((prod) => (
                                  <li
                                    key={prod.id}
                                    className="flex items-center justify-between gap-1 text-[10px] text-[#333333]"
                                  >
                                    <span className="truncate">· {prod.name}</span>
                                    <span className="shrink-0 font-mono-nums text-[#6B6A65]">
                                      {prod.stock > 0 ? `במלאי (${prod.stock})` : 'בהזמנה'}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>

                        <div className="mt-3 space-y-2 border-t border-[#E6E5E0] pt-2.5">
                          <div className="flex items-center justify-between gap-1 text-[11px] font-medium">
                            {fitsBudget ? (
                              <span className="flex items-center gap-1 text-[#1E6B4F]">
                                <Check className="h-3.5 w-3.5" />
                                <span>עומד בתקציב הדירה</span>
                              </span>
                            ) : (
                              <span className="flex items-center gap-1 text-[#B45309]">
                                <AlertTriangle className="h-3.5 w-3.5" />
                                <span className="font-mono-nums">
                                  חריגה ₪{(set.totalPrice - remainingBudget).toLocaleString('he-IL')}
                                </span>
                              </span>
                            )}
                            {onToggleFavorite && (
                              <button
                                type="button"
                                disabled={togglingFavId === `set-${set.id}`}
                                onClick={() => handleFavClick('set', set.id)}
                                aria-label={isSetFav ? 'הסר סט מהמועדפים' : 'שמור סט ב-Wishlist'}
                                className={`rounded-md border p-1 transition-colors ${
                                  isSetFav
                                    ? 'border-[#1E6B4F] bg-[#EEF7F3] text-[#1E6B4F]'
                                    : 'border-[#DCDAD3] bg-white text-[#595959] hover:border-[#1E6B4F] hover:text-[#1E6B4F]'
                                }`}
                              >
                                <Heart className={`h-3.5 w-3.5 ${isSetFav ? 'fill-[#1E6B4F]' : ''}`} />
                              </button>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                onApplySetToStudio(
                                  set.id,
                                  sourceMode === 'upload' && customUploadUrl
                                    ? customUploadUrl
                                    : undefined
                                )
                              }
                              className="btn-primary flex-1 px-2.5 py-1.5 text-[11px] whitespace-nowrap"
                            >
                              החל בהדמיה
                            </button>
                            {onOrderSet && !isResidentViewOnly && (
                              <button
                                type="button"
                                disabled={orderingSetId === set.id}
                                onClick={() => void handleOrderMatchedSet(set)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#1E6B4F] bg-[#EEF7F3] px-2.5 py-1.5 text-[11px] font-semibold text-[#1E6B4F] whitespace-nowrap transition-colors hover:bg-[#1E6B4F] hover:text-white disabled:opacity-60"
                              >
                                <ShoppingBag className="h-3 w-3" />
                                <span>{orderingSetId === set.id ? 'מזמין...' : 'הזמן סט'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={onJumpToBudgetSets}
                              className="btn-secondary px-2.5 py-1.5 text-[11px] whitespace-nowrap"
                            >
                              לפרטי הסט
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 3. Prioritized Individual Mall Inventory Items */}
              {visibleMatchedProducts.length > 0 && (
                <div className="border-t border-[#EAE9E5] pt-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#222222]">
                      <Armchair className="h-4 w-4 text-[#1E6B4F]" />
                      <span>
                        פריטים בודדים מומלצים ממלאי הקניון ({visibleMatchedProducts.length})
                      </span>
                    </div>
                    {activePaletteFilter && (
                      <div className="flex items-center gap-1.5 text-[11px] text-[#595959]">
                        <span
                          className="h-3 w-3 rounded-xs border border-black/20"
                          style={{ backgroundColor: activePaletteFilter }}
                        />
                        <span>מסונן לפי גוון {activePaletteFilter}</span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {visibleMatchedProducts.map((mp) => {
                      const prod = productById.get(mp.productId);
                      if (!prod) return null;
                      const isProdFav = favorites.some(
                        (f) => f.kind === 'product' && f.itemId === prod.id
                      );

                      return (
                        <div
                          key={prod.id}
                          className="flex flex-col justify-between rounded-xl border border-[#E6E5E0] bg-white p-3.5 transition-colors hover:border-[#1E6B4F]/60"
                        >
                          <div className="flex items-start gap-3">
                            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-[#EAE9E5] bg-[#F3F1EC]">
                              {prod.imageUrl && !brokenImageIds[prod.id] ? (
                                <img
                                  src={prod.imageUrl}
                                  alt={prod.name}
                                  referrerPolicy="no-referrer"
                                  onError={() =>
                                    setBrokenImageIds((prev) => ({ ...prev, [prod.id]: true }))
                                  }
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div
                                  className="flex h-full w-full items-center justify-center p-2"
                                  style={{ backgroundColor: `${prod.colorHex || '#E6E2D8'}33` }}
                                >
                                  <span
                                    className="h-7 w-7 rounded-md border border-black/15"
                                    style={{ backgroundColor: prod.colorHex || '#CFC8BC' }}
                                  />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <div className="truncate text-xs font-semibold text-[#222222]">
                                  {prod.name}
                                </div>
                                <span className="shrink-0 font-mono-nums text-[11px] font-semibold text-[#1E6B4F]">
                                  {mp.matchScore}%
                                </span>
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#595959]">
                                <span>{prod.storeName}</span>
                                <span>·</span>
                                <span className="truncate">{prod.material}</span>
                              </div>
                              <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-mono-nums font-semibold text-[#222222]">
                                  ₪{prod.price.toLocaleString('he-IL')} / {prod.unit}
                                </span>
                                <span
                                  className={`font-mono-nums ${
                                    prod.stock > 0 ? 'text-[#1E6B4F]' : 'text-[#B45309]'
                                  }`}
                                >
                                  {prod.stock > 0 ? `במלאי: ${prod.stock}` : 'אזל זמנית'}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="mt-2.5 space-y-1 border-t border-[#F0EFEA] pt-2 text-[11px]">
                            <div className="flex items-center gap-1.5 text-[#333333]">
                              <span
                                className="h-3 w-3 shrink-0 rounded-xs border border-black/15"
                                style={{ backgroundColor: mp.matchedPaletteHex }}
                                title={`מתמזג עם גוון ${mp.matchedPaletteHex}`}
                              />
                              <span>{mp.reasonHebrew}</span>
                            </div>
                            <div className="text-[#595959]">טיפ מיקום: {mp.placementTipHebrew}</div>
                          </div>

                          <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#F0EFEA] pt-2.5">
                            {onSendProductToPlanner ? (
                              <button
                                type="button"
                                onClick={() => onSendProductToPlanner(prod)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E6B4F] bg-[#EEF7F3] px-3 py-1.5 text-[11px] font-semibold text-[#1E6B4F] transition-colors hover:bg-[#1E6B4F] hover:text-white"
                              >
                                <Move className="h-3 w-3" />
                                <span>העבר למתכנן החדר</span>
                              </button>
                            ) : (
                              <span />
                            )}
                            {onToggleFavorite && (
                              <button
                                type="button"
                                disabled={togglingFavId === `product-${prod.id}`}
                                onClick={() => handleFavClick('product', prod.id)}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                                  isProdFav
                                    ? 'border-[#1E6B4F] bg-[#EEF7F3] text-[#1E6B4F]'
                                    : 'border-[#DCDAD3] bg-white text-[#333333] hover:border-[#1E6B4F]'
                                }`}
                              >
                                <Heart
                                  className={`h-3 w-3 ${isProdFav ? 'fill-[#1E6B4F]' : ''}`}
                                />
                                <span>{isProdFav ? 'ב-Wishlist' : 'שמור'}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 4. Live Google Search Grounding: Up-to-date Design Trends & Material Insights */}
              <div className="rounded-xl border border-[#DCE6E1] bg-[#F7FBF9] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1E6B4F] text-white">
                      <Globe className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-[#222222]">
                        מגמות עיצוב וחומרים עדכניות מהרשת (Google Search)
                      </div>
                      <div className="text-[11px] text-[#595959]">
                        נתונים עדכניים בזמן אמת עבור סגנון {matchResult.detectedStyleHebrew} וגווני החלל
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={loadingTrends}
                    onClick={handleFetchStyleTrends}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E6B4F] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1E6B4F] transition-colors hover:bg-[#1E6B4F] hover:text-white disabled:opacity-60"
                  >
                    <Globe className={`h-3.5 w-3.5 ${loadingTrends ? 'animate-spin' : ''}`} />
                    <span>
                      {loadingTrends
                        ? 'מחפש נתונים עדכניים ב-Google...'
                        : trendInsight
                          ? 'רענן מידע מ-Google'
                          : 'בדוק מגמות וטיפים עדכניים ב-Google'}
                    </span>
                  </button>
                </div>

                {trendsError && (
                  <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#E5A99C] bg-[#FFF4F1] px-3 py-2 text-xs text-[#9A3412]">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{trendsError}</span>
                  </div>
                )}

                {trendInsight && (
                  <div className="mt-3.5 space-y-3 border-t border-[#DCE6E1] pt-3.5">
                    <p className="text-xs leading-relaxed text-[#222222]">
                      {trendInsight.summaryHebrew}
                    </p>

                    {trendInsight.highlights.length > 0 && (
                      <ul className="space-y-1.5 text-xs text-[#333333]">
                        {trendInsight.highlights.map((item, idx) => (
                          <li key={`tr-${idx}`} className="flex items-start gap-2">
                            <span aria-hidden="true" className="text-[#1E6B4F]">—</span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {trendInsight.sources.length > 0 && (
                      <div className="border-t border-[#E2ECE7] pt-2.5">
                        <div className="mb-1.5 text-[11px] font-semibold text-[#595959]">
                          מקורות מאומתים מ-Google Search:
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {trendInsight.sources.map((src, idx) => (
                            <a
                              key={`src-${idx}`}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-[#CFE0D8] bg-white px-2.5 py-1 text-[11px] font-medium text-[#1E6B4F] transition-colors hover:border-[#1E6B4F] hover:underline"
                            >
                              <ExternalLink className="h-3 w-3 shrink-0" />
                              <span className="max-w-[200px] truncate">{src.title}</span>
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
