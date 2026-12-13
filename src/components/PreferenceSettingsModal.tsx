import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  LogIn,
  Palette,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  DesignProfile,
  DesignSet,
  DesignStyleAttribute,
  LightingPreset,
  MaterialPreference,
  PalettePreference,
  Product,
  RoomType,
} from '../types';
import {
  DESIGN_STYLE_OPTIONS,
  MATERIAL_OPTIONS,
  PALETTE_OPTIONS,
  getLightingLabelHebrew,
  getRoomLabelHebrew,
  isDesignProfileActive,
  preFilterStudioCatalog,
} from '../utils/designProfile';

interface PreferenceSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  authUser: AuthUser | null;
  designSets: DesignSet[];
  products: Product[];
  onSaveProfile: (profile: Omit<DesignProfile, 'updatedAt'>) => Promise<void>;
  onClearProfile: () => Promise<void>;
  onRequestAuthToSave: (draft: Omit<DesignProfile, 'updatedAt'>) => void;
}

const ROOM_OPTIONS: RoomType[] = ['living', 'kitchen', 'bedroom', 'bathroom'];
const LIGHTING_OPTIONS: LightingPreset[] = [
  'morning_east',
  'noon_south',
  'sunset_west',
  'warm_evening',
];

export const PreferenceSettingsModal: React.FC<PreferenceSettingsModalProps> = ({
  isOpen,
  onClose,
  authUser,
  designSets,
  products,
  onSaveProfile,
  onClearProfile,
  onRequestAuthToSave,
}) => {
  const [styles, setStyles] = useState<DesignStyleAttribute[]>([]);
  const [palettePreference, setPalettePreference] = useState<PalettePreference | undefined>(undefined);
  const [preferredMaterials, setPreferredMaterials] = useState<MaterialPreference[]>([]);
  const [preferredRoomType, setPreferredRoomType] = useState<RoomType | undefined>(undefined);
  const [preferredLighting, setPreferredLighting] = useState<LightingPreset | undefined>(undefined);
  const [notes, setNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const existing = authUser?.designProfile;
    setStyles(existing?.styles ?? []);
    setPalettePreference(existing?.palettePreference);
    setPreferredMaterials(existing?.preferredMaterials ?? []);
    setPreferredRoomType(existing?.preferredRoomType);
    setPreferredLighting(existing?.preferredLighting);
    setNotes(existing?.notes ?? '');
    setError(null);
    setSavedNotice(null);
  }, [isOpen, authUser]);

  const draftProfile = useMemo<DesignProfile>(
    () => ({
      styles,
      palettePreference,
      preferredMaterials,
      preferredRoomType,
      preferredLighting,
      notes: notes.trim() || undefined,
      updatedAt: authUser?.designProfile?.updatedAt ?? new Date().toISOString(),
    }),
    [styles, palettePreference, preferredMaterials, preferredRoomType, preferredLighting, notes, authUser]
  );

  const hasAnySelection =
    isDesignProfileActive(draftProfile) || Boolean(preferredRoomType) || Boolean(preferredLighting);

  const livePreview = useMemo(
    () => preFilterStudioCatalog(designSets, products, draftProfile),
    [designSets, products, draftProfile]
  );

  if (!isOpen) return null;

  function toggleStyle(id: DesignStyleAttribute) {
    setError(null);
    setSavedNotice(null);
    setStyles((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  }

  function toggleMaterial(id: MaterialPreference) {
    setError(null);
    setSavedNotice(null);
    setPreferredMaterials((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSave() {
    if (!hasAnySelection) {
      setError('יש לבחור לפחות סגנון חדר, פלטת גוונים, חומר או ברירת מחדל אחת לשמירה.');
      return;
    }

    const payload: Omit<DesignProfile, 'updatedAt'> = {
      styles,
      palettePreference,
      preferredMaterials,
      preferredRoomType,
      preferredLighting,
      notes: notes.trim() || undefined,
    };

    if (!authUser) {
      onRequestAuthToSave(payload);
      return;
    }

    setSaving(true);
    setError(null);
    setSavedNotice(null);
    try {
      await onSaveProfile(payload);
      setSavedNotice('פרופיל העיצוב נשמר לצמיתות בחשבונך ומסנן כעת את הצעות הריהוט בסטודיו.');
      window.setTimeout(() => {
        onClose();
      }, 650);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בשמירת פרופיל העיצוב.');
    } finally {
      setSaving(false);
    }
  }

  async function handleClear() {
    setError(null);
    setSavedNotice(null);
    if (authUser?.designProfile) {
      setClearing(true);
      try {
        await onClearProfile();
        setStyles([]);
        setPalettePreference(undefined);
        setPreferredMaterials([]);
        setPreferredRoomType(undefined);
        setPreferredLighting(undefined);
        setNotes('');
        setSavedNotice('פרופיל העיצוב אופס והסטודיו מציג את כל הקטלוג.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'שגיאה באיפוס פרופיל העיצוב.');
      } finally {
        setClearing(false);
      }
    } else {
      setStyles([]);
      setPalettePreference(undefined);
      setPreferredMaterials([]);
      setPreferredRoomType(undefined);
      setPreferredLighting(undefined);
      setNotes('');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#181C1A]/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="design-profile-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E2E0D8] bg-[#FCFBF8] shadow-2xl">
        {/* Sticky Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#E6E5E0] bg-white px-6 py-5">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1E6B4F]">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>הגדרות העדפות · Design Profile</span>
            </div>
            <h2
              id="design-profile-modal-title"
              className="font-display mt-1 text-xl font-medium text-[#222222] sm:text-2xl"
            >
              פרופיל העיצוב האישי שלך
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#595959]">
              בחרו מאפייני סגנון, פלטת צבעים וחומרים לשמירה קבועה בחשבון — הסטודיו יסנן מראש סטים והצעות ריהוט תואמות עבורכם.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="סגור חלון הגדרות העדפות"
            className="rounded-lg p-1.5 text-[#595959] transition-colors hover:bg-[#F3F1EC] hover:text-[#222222]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* 1. Room Style Attributes */}
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <div className="text-sm font-semibold text-[#222222]">
                01. סגנונות חדר מועדפים
              </div>
              <span className="text-[11px] text-[#595959]">
                ניתן לבחור עד 3 סגנונות ({styles.length}/3)
              </span>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {DESIGN_STYLE_OPTIONS.map((opt) => {
                const selected = styles.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleStyle(opt.id)}
                    aria-pressed={selected}
                    className={`flex flex-col justify-between rounded-xl border p-3.5 text-right transition-all ${
                      selected
                        ? 'border-[#1E6B4F] bg-[#EEF7F3]/75 ring-1 ring-[#1E6B4F]/25'
                        : 'border-[#E2E0D8] bg-white hover:border-[#1E6B4F]/60'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          {opt.swatches.map((hex, i) => (
                            <span
                              key={`${opt.id}-sw-${i}`}
                              className="h-4 w-4 rounded-sm border border-black/15"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded-md border transition-colors ${
                            selected
                              ? 'border-[#1E6B4F] bg-[#1E6B4F] text-white'
                              : 'border-[#D4D2CA] bg-[#FAF9F7] text-transparent'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </span>
                      </div>

                      <div className="mt-2.5 text-sm font-semibold text-[#222222]">
                        {opt.labelHebrew}
                      </div>
                      <div className="text-[11px] font-medium text-[#1E6B4F]">
                        {opt.labelEnglish}
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#595959]">
                        {opt.descriptionHebrew}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Color Palette Preference */}
          <div className="border-t border-[#EAE8E1] pt-5">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-[#222222]">
                <Palette className="h-4 w-4 text-[#1E6B4F]" />
                <span>02. פלטת גוונים מועדפת</span>
              </div>
              {palettePreference && (
                <button
                  type="button"
                  onClick={() => setPalettePreference(undefined)}
                  className="text-[11px] font-medium text-[#595959] underline hover:text-[#1E6B4F]"
                >
                  ללא העדפת פלטה
                </button>
              )}
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {PALETTE_OPTIONS.map((pal) => {
                const selected = palettePreference === pal.id;
                return (
                  <button
                    key={pal.id}
                    type="button"
                    onClick={() =>
                      setPalettePreference((cur) => (cur === pal.id ? undefined : pal.id))
                    }
                    aria-pressed={selected}
                    className={`rounded-xl border p-3 text-right transition-all ${
                      selected
                        ? 'border-[#1E6B4F] bg-[#EEF7F3]/75 ring-1 ring-[#1E6B4F]/25'
                        : 'border-[#E2E0D8] bg-white hover:border-[#1E6B4F]/60'
                    }`}
                  >
                    <div className="flex h-3.5 w-full overflow-hidden rounded-sm border border-black/10">
                      {pal.swatches.map((hex, idx) => (
                        <span
                          key={`${pal.id}-${idx}`}
                          className="h-full flex-1"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-[#222222]">
                          {pal.labelHebrew}
                        </div>
                        <div className="text-[11px] text-[#595959]">{pal.descriptionHebrew}</div>
                      </div>
                      {selected && <Check className="h-4 w-4 shrink-0 text-[#1E6B4F]" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Preferred Materials */}
          <div className="border-t border-[#EAE8E1] pt-5">
            <div className="text-sm font-semibold text-[#222222]">
              03. חומרי גמר וריהוט מועדפים
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {MATERIAL_OPTIONS.map((mat) => {
                const selected = preferredMaterials.includes(mat.id);
                return (
                  <button
                    key={mat.id}
                    type="button"
                    onClick={() => toggleMaterial(mat.id)}
                    aria-pressed={selected}
                    className={`flex items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 text-right transition-all ${
                      selected
                        ? 'border-[#1E6B4F] bg-[#EEF7F3]/75'
                        : 'border-[#E2E0D8] bg-white hover:border-[#1E6B4F]/60'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="h-6 w-6 shrink-0 rounded-md border border-black/15"
                        style={{ backgroundColor: mat.swatchHex }}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-[#222222]">
                          {mat.labelHebrew}
                        </div>
                        <div className="truncate text-[10px] text-[#595959]">
                          {mat.subtitleHebrew}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        selected
                          ? 'border-[#1E6B4F] bg-[#1E6B4F] text-white'
                          : 'border-[#D4D2CA] bg-[#FAF9F7] text-transparent'
                      }`}
                    >
                      <Check className="h-3 w-3" />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Studio Defaults & Notes */}
          <div className="border-t border-[#EAE8E1] pt-5">
            <div className="text-sm font-semibold text-[#222222]">
              04. ברירות מחדל ודגשים לסטודיו
            </div>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#444444]">
                  חלל מרכזי מועדף
                </label>
                <select
                  value={preferredRoomType ?? ''}
                  onChange={(e) =>
                    setPreferredRoomType(
                      e.target.value ? (e.target.value as RoomType) : undefined
                    )
                  }
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                >
                  <option value="">ללא העדפה קבועה</option>
                  {ROOM_OPTIONS.map((room) => (
                    <option key={room} value={room}>
                      {getRoomLabelHebrew(room)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#444444]">
                  אווירת תאורה מועדפת
                </label>
                <select
                  value={preferredLighting ?? ''}
                  onChange={(e) =>
                    setPreferredLighting(
                      e.target.value ? (e.target.value as LightingPreset) : undefined
                    )
                  }
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                >
                  <option value="">ללא העדפה קבועה</option>
                  {LIGHTING_OPTIONS.map((preset) => (
                    <option key={preset} value={preset}>
                      {getLightingLabelHebrew(preset)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-3">
              <label className="mb-1.5 block text-xs font-medium text-[#444444]">
                דגשי עיצוב אישיים (אופציונלי — נשמר בחשבון ומשפיע על המלצות הסטודיו)
              </label>
              <textarea
                rows={2}
                maxLength={240}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="לדוגמה: עדיפות לבדים רחיצים לבית עם ילדים, הימנעות מריהוט כהה מדי, דגש על אחסון סמוי"
                className="w-full resize-none rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
              />
            </div>
          </div>

          {/* Live Pre-Filter Impact Preview */}
          <div className="rounded-xl border border-[#DCE6DF] bg-[#F4F9F6] px-4 py-3 text-xs text-[#1E4D36]">
            <div className="flex items-center gap-2 font-semibold">
              <Sparkles className="h-4 w-4 shrink-0 text-[#1E6B4F]" />
              <span>
                {livePreview.hasActiveProfile
                  ? `תצוגה מקדימה לסטודיו: ${livePreview.matchedSets.length} סטים ו-${livePreview.matchedProducts.length} פריטי ריהוט וחיפוי תואמים למאפיינים שבחרת`
                  : 'בחרו לפחות סגנון חדר, פלטת צבעים או חומר כדי להפעיל סינון מוקדם של הצעות ריהוט בסטודיו'}
              </span>
            </div>
            {!authUser && (
              <p className="mt-1 text-[11px] text-[#35634D]">
                כדי לשמור את פרופיל העיצוב לצמיתות באובייקט החשבון שלך, לחץ על ״התחבר ושמור בחשבון״ — הבחירות שלך יישמרו מיד לאחר ההתחברות.
              </p>
            )}
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-[#E5A99C] bg-[#FFF4F1] px-3.5 py-2.5 text-xs text-[#9A3412]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {savedNotice && (
            <div className="flex items-center gap-2 rounded-lg border border-[#8AB89E] bg-[#EEF6F1] px-3.5 py-2.5 text-xs text-[#1E4D36]">
              <Check className="h-4 w-4 shrink-0" />
              <span>{savedNotice}</span>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E6E5E0] bg-white px-6 py-4">
          <button
            type="button"
            disabled={clearing || saving || (!hasAnySelection && !authUser?.designProfile)}
            onClick={() => void handleClear()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-3.5 py-2 text-xs font-medium text-[#595959] transition-colors hover:border-[#222222] hover:text-[#222222] disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{clearing ? 'מאפס...' : 'איפוס העדפות'}</span>
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary px-4 py-2 text-xs"
            >
              ביטול
            </button>
            <button
              type="button"
              disabled={saving || clearing}
              onClick={() => void handleSave()}
              className="btn-primary px-5 py-2 text-xs"
            >
              {authUser ? (
                <>
                  <Save className="h-3.5 w-3.5" />
                  <span>{saving ? 'שומר בחשבון...' : 'שמור פרופיל עיצוב בחשבון'}</span>
                </>
              ) : (
                <>
                  <LogIn className="h-3.5 w-3.5" />
                  <span>התחבר ושמור בחשבון</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
