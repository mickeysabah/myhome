import React, { useEffect, useMemo, useState } from 'react';
import {
  Upload,
  Sun,
  Layers,
  Lock,
  Armchair,
  Send,
  SlidersHorizontal,
  AlertCircle,
  Palette,
  Sparkles,
  Filter,
} from 'lucide-react';
import { StyleMatcher } from './StyleMatcher';
import type {
  Apartment,
  AuthUser,
  DesignSet,
  FavoriteEntry,
  LightingPreset,
  Product,
  ProjectMode,
  RoomType,
  VisualizationResult,
} from '../types';
import {
  getMaterialOption,
  getPaletteOption,
  getStyleOption,
  isDesignProfileActive,
  preFilterStudioCatalog,
} from '../utils/designProfile';

interface VisualizerStudioProps {
  projectMode: ProjectMode;
  onChangeProjectMode: (mode: ProjectMode) => void;
  designSets: DesignSet[];
  products: Product[];
  favorites: FavoriteEntry[];
  selectedSetId: string;
  onSelectSetId: (id: string) => void;
  activeApartment: Apartment;
  remainingBudget: number;
  authUser: AuthUser | null;
  authToken: string | null;
  onRequestLogin: () => void;
  onOpenPreferences: () => void;
  onVisualizationCreated: (vis: VisualizationResult) => void;
  onSubmitChangeFromVisualization: (vis: VisualizationResult) => Promise<void>;
  onToggleFavorite?: (kind: 'product' | 'set', itemId: string) => Promise<void>;
  onSendProductToPlanner?: (product: Product) => void;
  onOrderSet?: (setId: string, room: string) => Promise<void>;
}

const SAMPLE_SOURCES = [
  {
    id: 'sample-sketch',
    label: 'סקיצה אדריכלית ריקה',
    subtitle: 'קווי מתאר · חלון מרפסת ודלת כניסה',
    path: '/src/assets/images/sketch_apartment_sample_1796038260211.jpg',
  },
  {
    id: 'sample-photo',
    label: 'צילום דירת קבלן לפני גמר',
    subtitle: 'מעטפת קיימת · אור טבעי מהחלון',
    path: '/src/assets/images/photo_empty_renovation_1796038260910.jpg',
  },
];

const LIGHTING_OPTIONS: { id: LightingPreset; label: string; tint: string; kelvin: string }[] = [
  { id: 'morning_east', label: 'בוקר מזרחי רך', tint: 'rgba(255, 244, 218, 0.28)', kelvin: '4800K' },
  { id: 'noon_south', label: 'צהריים דרומי ישיר', tint: 'rgba(255, 255, 245, 0.22)', kelvin: '5500K' },
  { id: 'sunset_west', label: 'שקיעה מערבית זהובה', tint: 'rgba(245, 185, 110, 0.34)', kelvin: '3400K' },
  { id: 'warm_evening', label: 'תאורת ערב חמה', tint: 'rgba(240, 165, 90, 0.38)', kelvin: '2700K' },
];

export const VisualizerStudio: React.FC<VisualizerStudioProps> = ({
  projectMode,
  onChangeProjectMode,
  designSets,
  products,
  favorites,
  selectedSetId,
  onSelectSetId,
  activeApartment,
  remainingBudget,
  authUser,
  authToken,
  onRequestLogin,
  onOpenPreferences,
  onVisualizationCreated,
  onSubmitChangeFromVisualization,
  onToggleFavorite,
  onSendProductToPlanner,
  onOrderSet,
}) => {
  const [studioTab, setStudioTab] = useState<'visualize' | 'style_matcher'>('style_matcher');
  const [sourceKind, setSourceKind] = useState<'sample' | 'upload'>('sample');
  const [samplePath, setSamplePath] = useState<string>(SAMPLE_SOURCES[0].path);
  const [uploadedDataUrl, setUploadedDataUrl] = useState<string | null>(null);
  const [roomType, setRoomType] = useState<RoomType>('living');
  const [lightingPreset, setLightingPreset] = useState<LightingPreset>('morning_east');
  const [customNotes, setCustomNotes] = useState('שמירה מלאה על מפתחי החלונות והדלתות, מעבר פתוח למרפסת');
  const [applyDesignProfile, setApplyDesignProfile] = useState<boolean>(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VisualizationResult | null>(null);

  const savedDesignProfile = authUser?.designProfile;
  const hasSavedProfile = isDesignProfileActive(savedDesignProfile);
  const profileFilterActive = hasSavedProfile && applyDesignProfile;

  const preFilteredCatalog = useMemo(
    () =>
      preFilterStudioCatalog(
        designSets,
        products,
        profileFilterActive ? savedDesignProfile : undefined
      ),
    [designSets, products, profileFilterActive, savedDesignProfile]
  );

  // Sync Studio defaults whenever the user's saved Design Profile updates
  useEffect(() => {
    if (!savedDesignProfile) return;
    setApplyDesignProfile(true);
    if (savedDesignProfile.preferredRoomType) {
      setRoomType(savedDesignProfile.preferredRoomType);
    }
    if (savedDesignProfile.preferredLighting) {
      setLightingPreset(savedDesignProfile.preferredLighting);
    }
    if (isDesignProfileActive(savedDesignProfile)) {
      const nextFiltered = preFilterStudioCatalog(designSets, products, savedDesignProfile);
      const topSet = nextFiltered.matchedSets[0]?.set;
      if (topSet && !nextFiltered.matchedSets.some((entry) => entry.set.id === selectedSetId)) {
        onSelectSetId(topSet.id);
      }
    }
  }, [savedDesignProfile?.updatedAt]);

  // Interactive viewport state
  const [splitPos, setSplitPos] = useState<number>(62);
  const [showGeometryLayer, setShowGeometryLayer] = useState(true);
  const [showLightingLayer, setShowLightingLayer] = useState(true);
  const [showFurnitureLayer, setShowFurnitureLayer] = useState(true);
  const [selectedFurnitureIdx, setSelectedFurnitureIdx] = useState<number | null>(0);
  const [submittingChange, setSubmittingChange] = useState(false);
  const [changeFeedback, setChangeFeedback] = useState<string | null>(null);

  const previewImageSrc = sourceKind === 'upload' && uploadedDataUrl ? uploadedDataUrl : samplePath;
  const activeLightingMeta = useMemo(
    () => LIGHTING_OPTIONS.find((l) => l.id === lightingPreset) ?? LIGHTING_OPTIONS[0],
    [lightingPreset]
  );

  const activeProfileLabels = useMemo(() => {
    if (!savedDesignProfile) return [];
    const labels: string[] = [];
    for (const s of savedDesignProfile.styles) {
      const opt = getStyleOption(s);
      if (opt) labels.push(opt.labelHebrew);
    }
    if (savedDesignProfile.palettePreference) {
      const pal = getPaletteOption(savedDesignProfile.palettePreference);
      if (pal) labels.push(pal.labelHebrew);
    }
    for (const m of savedDesignProfile.preferredMaterials) {
      const mat = getMaterialOption(m);
      if (mat) labels.push(mat.labelHebrew);
    }
    return labels;
  }, [savedDesignProfile]);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedDataUrl(reader.result);
        setSourceKind('upload');
        setResult(null);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleGenerateVisualization() {
    setLoading(true);
    setError(null);
    setChangeFeedback(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch('/api/visualize', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          imageDataUrl: sourceKind === 'upload' ? uploadedDataUrl : undefined,
          sampleImagePath: sourceKind === 'sample' ? samplePath : undefined,
          projectMode,
          roomType,
          lightingPreset,
          selectedSetId,
          customNotes,
          apartmentId: activeApartment.id,
          applyDesignProfile: profileFilterActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? 'שגיאה בניתוח ויצירת ההדמיה.');
      }
      setResult(data.visualization);
      setSelectedFurnitureIdx(0);
      onVisualizationCreated(data.visualization);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה ביצירת ההדמיה.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSendToChanges() {
    if (!result) return;
    if (!authUser) {
      onRequestLogin();
      return;
    }
    setSubmittingChange(true);
    setChangeFeedback(null);
    try {
      await onSubmitChangeFromVisualization(result);
      setChangeFeedback('ההדמיה נשלחה כבקשת שינוי רשמית לדירה והופיעה בפורטל הקבלנים.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בשליחת בקשת השינוי.');
    } finally {
      setSubmittingChange(false);
    }
  }

  // Compute SVG light beam polygon from detected light source
  const lightBeamPoints = useMemo(() => {
    if (!result) return '0,0 50,100 100,100';
    const sx = result.lightingAnalysis.naturalLightSourceX;
    const sy = result.lightingAnalysis.naturalLightSourceY;
    const targetX = sx < 50 ? Math.min(96, sx + 55) : Math.max(4, sx - 55);
    return `${sx},${Math.max(5, sy - 15)} ${sx},${Math.min(85, sy + 20)} ${targetX},96 ${Math.min(98, targetX + 18)},72`;
  }, [result]);

  return (
    <section id="studio" className="bg-studio-mineral border-t border-[#EAE9E5] py-10 sm:py-14 lg:py-16">
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6">
        {/* Studio Header */}
        <div className="flex flex-col justify-between gap-4 border-b border-[#E5E4DF] pb-5 sm:gap-6 sm:pb-6 lg:flex-row lg:items-end">
          <div className="max-w-xl">
            <div className="text-xs font-semibold tracking-wide text-[#1E6B4F]">
              הדמיה אדריכלית חכמה
            </div>
            <h2 className="mt-1 font-display text-2xl font-medium text-[#222222] sm:text-3xl">
              סטודיו הדמיה
            </h2>
            <p className="mt-1.5 text-sm text-[#595959]">
              הפקת הדמיה מסקיצה או תמונה תוך שמירה על קווי דירה, חלונות, דלתות ותאורה.
            </p>
          </div>

          {/* Project Mode Segmented Switcher */}
          <div className="flex w-full flex-col items-start lg:w-auto lg:items-end">
            <span className="mb-1.5 text-xs text-[#595959]">מצב תכנון הדירה</span>
            <div className="grid w-full grid-cols-2 rounded-xl border border-[#DCDCD7] bg-white p-1 sm:inline-flex sm:w-auto">
              <button
                type="button"
                onClick={() => onChangeProjectMode('contractor')}
                className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition-all sm:px-4 sm:whitespace-nowrap ${
                  projectMode === 'contractor'
                    ? 'bg-[#1E6B4F] text-white'
                    : 'text-[#555555] hover:text-[#222222]'
                }`}
              >
                דירה חדשה מקבלן
              </button>
              <button
                type="button"
                onClick={() => onChangeProjectMode('renovation')}
                className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition-all sm:px-4 sm:whitespace-nowrap ${
                  projectMode === 'renovation'
                    ? 'bg-[#1E6B4F] text-white'
                    : 'text-[#555555] hover:text-[#222222]'
                }`}
              >
                דירה שעוברת שיפוץ
              </button>
            </div>
          </div>
        </div>

        {/* Studio Mode Tabs: Architectural Visualization vs. AI Style Matcher */}
        <div className="mt-5 flex flex-col justify-between gap-3 sm:mt-6 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="grid w-full grid-cols-2 rounded-xl border border-[#DCDCD7] bg-white p-1 sm:inline-flex sm:w-auto">
            <button
              type="button"
              onClick={() => setStudioTab('visualize')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-all sm:px-4 sm:whitespace-nowrap ${
                studioTab === 'visualize'
                  ? 'bg-[#1E6B4F] text-white'
                  : 'text-[#555555] hover:text-[#222222]'
              }`}
            >
              <Layers className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">הדמיה משמרת קווים</span>
            </button>
            <button
              type="button"
              onClick={() => setStudioTab('style_matcher')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-all sm:px-4 sm:whitespace-nowrap ${
                studioTab === 'style_matcher'
                  ? 'bg-[#1E6B4F] text-white'
                  : 'text-[#555555] hover:text-[#222222]'
              }`}
            >
              <Palette className="h-3.5 w-3.5 shrink-0" />
              <span className="sm:hidden">Style Matcher</span>
              <span className="hidden sm:inline">Style Matcher · זיהוי סגנון והתאמת ריהוט</span>
            </button>
          </div>
          <span className="text-xs text-[#595959]">
            {studioTab === 'visualize'
              ? 'שומר על מפתחי חלונות, דלתות וכיוון אור טבעי'
              : 'מנתח תמונות חדר ומציע סטים ופריטים ממלאי הקניון'}
          </span>
        </div>

        {/* Account Design Profile Pre-Filter Bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E1DC] bg-white px-4 py-3">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 text-xs">
            <Sparkles className="h-4 w-4 shrink-0 text-[#1E6B4F]" />
            {hasSavedProfile ? (
              <div className="min-w-0">
                <span className="font-semibold text-[#222222]">
                  פרופיל העיצוב בחשבון:{' '}
                </span>
                <span className="text-[#444440]">
                  {activeProfileLabels.join(' · ')}
                </span>
                {profileFilterActive && (
                  <span className="mr-2 font-mono-nums text-[11px] font-medium text-[#1E6B4F]">
                    (מסוננים מראש {preFilteredCatalog.matchedSets.length} סטים ו-{preFilteredCatalog.matchedProducts.length} פריטים)
                  </span>
                )}
              </div>
            ) : (
              <span className="text-[#595959]">
                הגדירו פרופיל עיצוב אישי (כגון מודרני מינימליסטי, בוהו או תעשייתי) כדי לסנן מראש סטים והצעות ריהוט בסטודיו.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasSavedProfile && (
              <button
                type="button"
                onClick={() => setApplyDesignProfile((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  profileFilterActive
                    ? 'border-[#1E6B4F] bg-[#EEF7F3] text-[#1E6B4F]'
                    : 'border-[#DCDAD3] bg-white text-[#595959] hover:border-[#1E6B4F] hover:text-[#222222]'
                }`}
              >
                <Filter className="h-3.5 w-3.5" />
                <span>{profileFilterActive ? 'סינון פרופיל: פעיל' : 'סינון פרופיל: כבוי (הכל)'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenPreferences}
              className="btn-secondary px-3.5 py-1.5 text-xs whitespace-nowrap"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#1E6B4F]" />
              <span>{hasSavedProfile ? 'ערוך העדפות עיצוב' : 'הגדר פרופיל עיצוב'}</span>
            </button>
          </div>
        </div>

        {/* Main 12-Col Studio Split */}
        {studioTab === 'visualize' && (
        <div className="mt-6 grid grid-cols-1 items-stretch gap-5 sm:gap-8 lg:grid-cols-12">
          {/* Right Config Column (5 cols) */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#E6E5E0] bg-white p-4 sm:p-6 lg:col-span-5">
            <div className="space-y-5">
              {/* Source Selection */}
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#222222]">01. מקור ההדמיה (סקיצה או תמונה)</span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[#1E6B4F] hover:underline">
                    <Upload className="h-3.5 w-3.5" />
                    <span>העלה קובץ מהמכשיר</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {SAMPLE_SOURCES.map((sample) => {
                    const active = sourceKind === 'sample' && samplePath === sample.path;
                    return (
                      <button
                        key={sample.id}
                        type="button"
                        onClick={() => {
                          setSourceKind('sample');
                          setSamplePath(sample.path);
                          setResult(null);
                        }}
                        className={`rounded-lg border p-2.5 text-right transition-all ${
                          active
                            ? 'border-[#1E6B4F] bg-white shadow-xs ring-1 ring-[#1E6B4F]/20'
                            : 'border-[#E0DAD0] bg-white/70 hover:border-[#1E6B4F]/60'
                        }`}
                      >
                        <div className="aspect-[4/3] w-full overflow-hidden rounded-md bg-zinc-100">
                          <img
                            src={sample.path}
                            alt={sample.label}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="mt-2 text-xs font-semibold text-[#222222]">{sample.label}</div>
                        <div className="mt-0.5 text-[11px] text-[#595959]">{sample.subtitle}</div>
                      </button>
                    );
                  })}
                </div>

                {sourceKind === 'upload' && uploadedDataUrl && (
                  <div className="mt-2.5 flex items-center justify-between rounded-lg border border-[#1E6B4F]/30 bg-white px-3 py-2 text-xs text-[#222222]">
                    <span>נטענה תמונה/סקיצה מותאמת אישית</span>
                    <button
                      type="button"
                      onClick={() => {
                        setSourceKind('sample');
                        setUploadedDataUrl(null);
                      }}
                      className="text-red-700 hover:underline"
                    >
                      הסר
                    </button>
                  </div>
                )}
              </div>

              {/* Room & Lighting Controls */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#222222]">02. סוג החלל</label>
                  <select
                    value={roomType}
                    onChange={(e) => setRoomType(e.target.value as RoomType)}
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-sm text-[#222222] outline-none transition-colors focus:border-[#1E6B4F]"
                  >
                    <option value="living">סלון ופינת אירוח</option>
                    <option value="kitchen">מטבח ופינת אוכל</option>
                    <option value="bedroom">חדר שינה ראשי</option>
                    <option value="bathroom">חדר רחצה</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#222222]">03. כיוון תאורה ואור יום</label>
                  <select
                    value={lightingPreset}
                    onChange={(e) => setLightingPreset(e.target.value as LightingPreset)}
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-sm text-[#222222] outline-none transition-colors focus:border-[#1E6B4F]"
                  >
                    {LIGHTING_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label} ({opt.kelvin})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Set Selector */}
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#222222]">
                    04. סט ריהוט וחומרים להדמיה
                  </label>
                  {profileFilterActive && (
                    <span className="text-[11px] font-medium text-[#1E6B4F]">
                      מסונן לפי פרופיל העיצוב ({preFilteredCatalog.matchedSets.length})
                    </span>
                  )}
                </div>
                <select
                  value={selectedSetId}
                  onChange={(e) => onSelectSetId(e.target.value)}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-sm text-[#222222] outline-none transition-colors focus:border-[#1E6B4F]"
                >
                  {profileFilterActive ? (
                    <>
                      <optgroup label="תואמים לפרופיל העיצוב שלך">
                        {preFilteredCatalog.matchedSets.map(({ set }) => (
                          <option key={set.id} value={set.id}>
                            {set.name} ({set.styleLabel}) — ₪{set.totalPrice.toLocaleString('he-IL')}
                          </option>
                        ))}
                      </optgroup>
                      {preFilteredCatalog.otherSets.length > 0 && (
                        <optgroup label="סטים נוספים בקניון">
                          {preFilteredCatalog.otherSets.map((set) => (
                            <option key={set.id} value={set.id}>
                              {set.name} — ₪{set.totalPrice.toLocaleString('he-IL')}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </>
                  ) : (
                    designSets.map((set) => (
                      <option key={set.id} value={set.id}>
                        {set.name} — ₪{set.totalPrice.toLocaleString('he-IL')}
                      </option>
                    ))
                  )}
                </select>
              </div>

              {/* Custom Architect Notes */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#222222]">
                  05. דגשים לשמירת קווי הדירה ותאורה
                </label>
                <textarea
                  rows={2}
                  value={customNotes}
                  onChange={(e) => setCustomNotes(e.target.value)}
                  className="w-full resize-none rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-sm text-[#222222] outline-none transition-colors focus:border-[#1E6B4F]"
                />
              </div>
            </div>

            <div className="mt-6 space-y-3 border-t border-[#E6E5E0] pt-5">
              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="button"
                disabled={loading}
                onClick={handleGenerateVisualization}
                className="btn-primary w-full px-5 py-3 text-sm"
              >
                {loading ? 'מנתח חלונות, דלתות ותאורה...' : 'הפק הדמיה משמרת קווים'}
              </button>
            </div>
          </div>

          {/* Left Interactive Viewport Column (7 cols) */}
          <div className="flex flex-col overflow-hidden rounded-xl border border-[#E6E5E0] bg-white shadow-xs lg:col-span-7">
            {/* Viewport Layer Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6E5E0] bg-[#FAF9F7] px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowGeometryLayer((v) => !v)}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-all ${
                    showGeometryLayer
                      ? 'border-[#1E6B4F] bg-[#1E6B4F] text-white shadow-xs'
                      : 'border-[#DCDAD3] bg-white text-[#333333] hover:border-[#1E6B4F]'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>נעילת חלונות ודלתות</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowLightingLayer((v) => !v)}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-all ${
                    showLightingLayer
                      ? 'border-[#1E6B4F] bg-[#1E6B4F] text-white shadow-xs'
                      : 'border-[#DCDAD3] bg-white text-[#333333] hover:border-[#1E6B4F]'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5" />
                  <span>סימולציית אור</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowFurnitureLayer((v) => !v)}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-all ${
                    showFurnitureLayer
                      ? 'border-[#1E6B4F] bg-[#1E6B4F] text-white shadow-xs'
                      : 'border-[#DCDAD3] bg-white text-[#333333] hover:border-[#1E6B4F]'
                  }`}
                >
                  <Armchair className="h-3.5 w-3.5" />
                  <span>הצבת ריהוט</span>
                </button>
              </div>

              {result && (
                <div className="flex items-center gap-2 text-xs text-zinc-600">
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>השוואה: מקור מול הדמיה</span>
                  <input
                    type="range"
                    min={10}
                    max={95}
                    value={splitPos}
                    onChange={(e) => setSplitPos(Number(e.target.value))}
                    aria-label="מחוון השוואה לפני ואחרי"
                    className="w-24 accent-[#1E6B4F]"
                  />
                </div>
              )}
            </div>

            {/* Canvas Container */}
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-zinc-100 select-none">
              {/* Base Original Photo / Sketch */}
              <img
                src={previewImageSrc}
                alt="תצוגת מקור של הדירה"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />

              {/* Augmented Visualization Layer clipped by splitPos */}
              {result && (
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    clipPath: `inset(0 0 0 ${100 - splitPos}%)`,
                  }}
                >
                  {/* Material & Atmospheric Finish Tint preserving underlying perspective */}
                  <div
                    className="absolute inset-0 mix-blend-multiply transition-colors duration-300"
                    style={{
                      background: `linear-gradient(180deg, ${result.recommendedMaterials.ceilingColorHex}44 0%, ${result.recommendedMaterials.wallColorHex}55 58%, ${result.recommendedMaterials.floorColorHex}99 100%)`,
                    }}
                  />

                  {/* Lighting Shafts from Detected Windows */}
                  {showLightingLayer && (
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="absolute inset-0 h-full w-full"
                    >
                      <defs>
                        <linearGradient id="daylightShaft" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor={activeLightingMeta.tint} stopOpacity="0.95" />
                          <stop offset="100%" stopColor={activeLightingMeta.tint} stopOpacity="0.05" />
                        </linearGradient>
                      </defs>
                      <polygon points={lightBeamPoints} fill="url(#daylightShaft)" />
                    </svg>
                  )}

                  {/* Preserved Structural Lines, Windows & Doors Lock Layer */}
                  {showGeometryLayer && (
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="absolute inset-0 h-full w-full"
                    >
                      {result.structuralLines.map((line, idx) => (
                        <line
                          key={`line-${idx}`}
                          x1={line.x1}
                          y1={line.y1}
                          x2={line.x2}
                          y2={line.y2}
                          stroke="#1E6B4F"
                          strokeWidth="0.45"
                          strokeDasharray="1.5 1"
                          opacity="0.85"
                        />
                      ))}
                      {result.preservedOpenings.map((op, idx) => (
                        <g key={`op-${idx}`}>
                          <rect
                            x={op.x}
                            y={op.y}
                            width={op.width}
                            height={op.height}
                            fill={op.type === 'window' ? 'rgba(255,255,255,0.14)' : 'rgba(30,58,95,0.08)'}
                            stroke={op.type === 'window' ? '#0F766E' : '#B45309'}
                            strokeWidth="0.6"
                          />
                        </g>
                      ))}
                    </svg>
                  )}

                  {/* Preserved Openings Labels */}
                  {showGeometryLayer &&
                    result.preservedOpenings.map((op, idx) => (
                      <div
                        key={`op-lbl-${idx}`}
                        style={{ left: `${op.x}%`, top: `${Math.max(2, op.y)}%` }}
                        className="absolute bg-zinc-900/85 px-2 py-0.5 text-[10px] font-medium text-white"
                      >
                        {op.type === 'window' ? 'חלון נעול' : 'דלת נעולה'} · {op.label}
                      </div>
                    ))}

                  {/* Furniture Placement Boxes */}
                  {showFurnitureLayer &&
                    result.furniturePlacements.map((furn, idx) => {
                      const isSelected = selectedFurnitureIdx === idx;
                      return (
                        <div
                          key={`furn-${idx}`}
                          style={{
                            left: `${furn.x}%`,
                            top: `${furn.y}%`,
                            width: `${furn.width}%`,
                            height: `${furn.height}%`,
                          }}
                          className={`pointer-events-auto absolute flex flex-col items-center justify-center border p-1.5 text-center transition-colors ${
                            isSelected
                              ? 'border-[#1E6B4F] bg-white/90 text-zinc-900 shadow-md'
                              : 'border-zinc-700/70 bg-white/75 text-zinc-800 hover:bg-white/90'
                          }`}
                          onClick={() => setSelectedFurnitureIdx(idx)}
                          role="button"
                          tabIndex={0}
                        >
                          <span className="text-[11px] font-semibold leading-tight">
                            {furn.itemNameHebrew}
                          </span>
                        </div>
                      );
                    })}
                </div>
              )}

              {/* Split Handle Divider */}
              {result && (
                <div
                  className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow"
                  style={{ left: `${100 - splitPos}%` }}
                >
                  <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1 text-[10px] font-medium text-[#222222] shadow-sm whitespace-nowrap">
                    הדמיה | מקור
                  </div>
                </div>
              )}

              {!result && !loading && (
                <div className="absolute inset-x-4 bottom-4 flex items-center justify-between rounded-lg border border-[#E6E5E0] bg-white/95 px-4 py-3 text-xs text-[#333333] shadow-xs">
                  <div className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-[#1E6B4F]" />
                    <span>בחר הגדרות מימין ולחץ על ״הפק הדמיה משמרת קווים״ כדי לנתח חלונות, דלתות ואור.</span>
                  </div>
                </div>
              )}
            </div>

            {/* Architectural Analysis Readout */}
            {result && (
              <div className="border-t border-[#E6E5E0] bg-[#FAF9F7] p-4 sm:p-5">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-[#1E6B4F]">סיכום ניתוח אדריכלי (Gemini)</div>
                    <p className="text-sm leading-relaxed text-[#222222]">{result.roomSummaryHebrew}</p>
                  </div>
                  <button
                    type="button"
                    disabled={submittingChange}
                    onClick={handleSendToChanges}
                    className="btn-primary w-full shrink-0 px-4 py-2 text-xs sm:w-auto sm:whitespace-nowrap"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{submittingChange ? 'שולח...' : 'שלח כבקשת שינוי לדירה'}</span>
                  </button>
                </div>

                {changeFeedback && (
                  <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                    {changeFeedback}
                  </div>
                )}

                <div className="mt-4 grid grid-cols-1 gap-4 border-t border-zinc-200 pt-4 text-xs sm:grid-cols-3">
                  <div>
                    <div className="text-zinc-500">חומרים וגימור מומלצים</div>
                    <div className="mt-1 font-medium text-zinc-900">
                      קירות: {result.recommendedMaterials.wallFinishHebrew}
                    </div>
                    <div className="text-zinc-600">
                      ריצוף: {result.recommendedMaterials.floorMaterialHebrew}
                    </div>
                  </div>
                  <div>
                    <div className="text-zinc-500">ניתוח תאורה וכיווני אור</div>
                    <div className="mt-1 font-medium text-zinc-900">
                      טמפרטורת אור:{' '}
                      <span className="font-mono-nums">{result.lightingAnalysis.kelvinTemp}K</span>
                    </div>
                    <div className="text-zinc-600">{result.lightingAnalysis.shadowDirectionHebrew}</div>
                  </div>
                  <div>
                    <div className="text-zinc-500">פתחים שנשמרו ({result.preservedOpenings.length})</div>
                    <div className="mt-1 font-medium text-zinc-900">
                      {result.preservedOpenings.map((o) => o.label).join(' · ') || 'קווי מעטפת מלאים'}
                    </div>
                    {selectedFurnitureIdx !== null && result.furniturePlacements[selectedFurnitureIdx] && (
                      <div className="mt-1 text-[#1E6B4F]">
                        פריט מסומן: {result.furniturePlacements[selectedFurnitureIdx].itemNameHebrew} —{' '}
                        {result.furniturePlacements[selectedFurnitureIdx].noteHebrew}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
        )}

        {studioTab === 'style_matcher' && (
          <StyleMatcher
            projectMode={projectMode}
            roomType={roomType}
            onChangeRoomType={setRoomType}
            designSets={designSets}
            products={products}
            favorites={favorites}
            activeApartment={activeApartment}
            remainingBudget={remainingBudget}
            authUser={authUser}
            authToken={authToken}
            designProfile={savedDesignProfile}
            applyDesignProfile={profileFilterActive}
            onOpenPreferences={onOpenPreferences}
            onRequestLogin={onRequestLogin}
            studioUploadedDataUrl={uploadedDataUrl}
            studioSamplePath={samplePath}
            studioSourceKind={sourceKind}
            onApplySetToStudio={(setId, uploadedRoomImageUrl) => {
              onSelectSetId(setId);
              if (uploadedRoomImageUrl) {
                setUploadedDataUrl(uploadedRoomImageUrl);
                setSourceKind('upload');
              }
              setStudioTab('visualize');
              document.getElementById('studio')?.scrollIntoView({ behavior: 'smooth' });
            }}
            onJumpToBudgetSets={() => {
              document.getElementById('budget-sets')?.scrollIntoView({ behavior: 'smooth' });
            }}
            onToggleFavorite={onToggleFavorite}
            onSendProductToPlanner={onSendProductToPlanner}
            onOrderSet={onOrderSet}
          />
        )}
      </div>
    </section>
  );
};
