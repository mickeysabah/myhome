import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Globe,
  Lock,
  Plus,
  Search,
  Sparkles,
  Store as StoreIcon,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  Product,
  RealStoreDiscoveryResult,
  RealStoreProductCandidate,
  Store,
} from '../types';

export interface ImportRealProductPayload {
  targetStoreId?: string;
  name: string;
  storeName: string;
  category: RealStoreProductCandidate['category'];
  price: number;
  unit: string;
  stock: number;
  dimensions: string;
  material: string;
  colorHex: string;
  sku: string;
  description: string;
  externalUrl?: string;
}

interface RealStoreProductImporterProps {
  isOpen: boolean;
  onClose: () => void;
  authUser: AuthUser | null;
  stores: Store[];
  onRequestLogin: () => void;
  onImportRealProduct: (
    payload: ImportRealProductPayload
  ) => Promise<{ product: Product; store: Store; createdStore: boolean }>;
}

const REAL_STORE_PRESETS = [
  'כל החנויות',
  'IKEA ישראל',
  'ביתילי (Betili)',
  'IDdesign',
  'Fox Home',
  'Golf & Co',
  'טולמנ׳ס (Tollman\'s)',
  'קסטרו הום',
  'נגב קרמיקה',
  'מחסני תאורה',
  'ACE',
];

const QUICK_SEARCH_PROMPTS = [
  { label: 'ספת סלון תלת-מושבית (איקאה / ביתילי)', query: 'ספה תלת מושבית בד בז׳ או אפור', store: 'כל החנויות', cat: 'ריהוט' },
  { label: 'שולחן אוכל עץ אלון (IDdesign)', query: 'שולחן אוכל מעץ אלון מלא', store: 'IDdesign', cat: 'ריהוט' },
  { label: 'גוף תאורה תלוי לפינת אוכל', query: 'מנורת תלייה תלויה מודרנית לפינת אוכל פליז או שחור', store: 'מחסני תאורה', cat: 'תאורה' },
  { label: 'אריחי פורצלן 120×120 (נגב)', query: 'אריחי גרניט פורצלן 120x120 דמוי אבן', store: 'נגב קרמיקה', cat: 'ריצוף וחיפוי' },
];

const CATEGORIES = ['הכל', 'ריהוט', 'ריצוף וחיפוי', 'מטבח ונגרות', 'תאורה', 'דלתות וחלונות'];

export const RealStoreProductImporter: React.FC<RealStoreProductImporterProps> = ({
  isOpen,
  onClose,
  authUser,
  stores,
  onRequestLogin,
  onImportRealProduct,
}) => {
  const [query, setQuery] = useState('');
  const [storeBrand, setStoreBrand] = useState<string>('כל החנויות');
  const [category, setCategory] = useState<string>('הכל');

  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [discovery, setDiscovery] = useState<RealStoreDiscoveryResult | null>(null);

  // Per-item editable stock/price overrides & import status
  const [itemStockOverrides, setItemStockOverrides] = useState<Record<string, number>>({});
  const [targetStoreId, setTargetStoreId] = useState<string>('__auto_real_store__');
  const [importingId, setImportingId] = useState<string | null>(null);
  const [importedIds, setImportedIds] = useState<Record<string, string>>({});
  const [importError, setImportError] = useState<string | null>(null);

  if (!isOpen) return null;

  const isSupplier = authUser?.role === 'supplier';
  const isContractor = authUser?.role === 'contractor';
  const canImportToMall = isContractor || (isSupplier && Boolean(authUser?.storeId));

  async function runDiscovery(override?: { query: string; store: string; cat: string }) {
    const q = (override?.query ?? query).trim();
    const s = override?.store ?? storeBrand;
    const c = override?.cat ?? category;

    if (q.length < 2) {
      setSearchError('יש להזין שם מוצר לחיפוש בחנויות אמיתיות (לדוגמה: "ספה תלת מושבית" או "מנורת תלייה").');
      return;
    }

    if (override) {
      setQuery(q);
      setStoreBrand(s);
      setCategory(c);
    }

    setSearching(true);
    setSearchError(null);
    setImportError(null);
    try {
      const res = await fetch('/api/mall/discover-real-products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          storeBrand: s === 'כל החנויות' ? undefined : s,
          category: c === 'הכל' ? undefined : c,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? 'שגיאה בחיפוש פריטים אמיתיים ברשת.');
      }
      setDiscovery(data.discovery);
      setImportedIds({});
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'שגיאה בחיפוש פריטים אמיתיים.');
    } finally {
      setSearching(false);
    }
  }

  async function handleAddCandidate(item: RealStoreProductCandidate) {
    if (!authUser) {
      onRequestLogin();
      return;
    }
    if (!canImportToMall) {
      setImportError('הוספת מוצרים לקטלוג הקניון זמינה למשתמשי קבלן או ספק מאומת. ניתן להתחבר כקבלן/ספק או לצפות ישירות באתר החנות.');
      return;
    }

    setImportingId(item.tempId);
    setImportError(null);
    try {
      const stock = itemStockOverrides[item.tempId] ?? 12;
      const result = await onImportRealProduct({
        targetStoreId: isContractor ? targetStoreId : authUser.storeId,
        name: item.name,
        storeName: item.storeName,
        category: item.category,
        price: item.price,
        unit: item.unit,
        stock,
        dimensions: item.dimensions,
        material: item.material,
        colorHex: item.colorHex,
        sku: item.sku,
        description: item.description,
        externalUrl: item.externalUrl,
      });

      setImportedIds((prev) => ({
        ...prev,
        [item.tempId]: result.createdStore
          ? `נוסף לחנות החדשה "${result.store.name}"`
          : `נוסף לחנות "${result.store.name}"`,
      }));
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'שגיאה בהוספת המוצר לקניון.');
    } finally {
      setImportingId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="חיפוש והוספת פריטים אמיתיים מחנויות ברשת"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#DFDFDA] bg-white shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#EAE9E5] bg-[#FAF9F7] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1E6B4F] text-white">
              <Globe className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-xl font-medium text-[#222222]">
                חיפוש והוספת פריטים אמיתיים מחנויות ברשת
              </h3>
              <p className="mt-0.5 text-xs text-[#595959]">
                מאתר דגמים, מחירים וקישורים אמיתיים מחנויות עיצוב בישראל (IKEA, ביתילי, IDdesign, Fox Home, נגב ועוד) באמצעות Google Search ומייבא ישירות לקניון.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="סגור חלון"
            className="rounded-lg p-1.5 text-[#595959] transition-colors hover:bg-[#EAE9E5] hover:text-[#222222]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* Search Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runDiscovery();
            }}
            className="rounded-xl border border-[#E6E5E0] bg-[#FAF9F7] p-4"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-5">
                <label className="mb-1 block text-xs font-semibold text-[#222222]">
                  איזה פריט אמיתי תרצה לאתר?
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B6B6B]" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="לדוגמה: ספת KIVIK, שולחן אוכל אלון, מנורת פליז..."
                    className="w-full rounded-lg border border-[#D4D4D0] bg-white py-2 pr-9 pl-3 text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                  />
                </div>
              </div>

              <div className="sm:col-span-3">
                <label className="mb-1 block text-xs font-semibold text-[#222222]">חנות / מותג</label>
                <select
                  value={storeBrand}
                  onChange={(e) => setStoreBrand(e.target.value)}
                  className="w-full rounded-lg border border-[#D4D4D0] bg-white px-3 py-2 text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                >
                  {REAL_STORE_PRESETS.map((brand) => (
                    <option key={brand} value={brand}>
                      {brand}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-[#222222]">קטגוריה</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-lg border border-[#D4D4D0] bg-white px-2.5 py-2 text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end sm:col-span-2">
                <button
                  type="submit"
                  disabled={searching}
                  className="btn-primary w-full justify-center px-3 py-2 text-xs whitespace-nowrap"
                >
                  <Globe className={`h-3.5 w-3.5 ${searching ? 'animate-spin' : ''}`} />
                  <span>{searching ? 'מחפש...' : 'חפש ברשת'}</span>
                </button>
              </div>
            </div>

            {/* Quick Search Presets */}
            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#EAE9E5] pt-3">
              <span className="text-[11px] font-medium text-[#595959]">דוגמאות חיפוש מהיר:</span>
              {QUICK_SEARCH_PROMPTS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  disabled={searching}
                  onClick={() => runDiscovery(preset)}
                  className="rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1 text-[11px] font-medium text-[#333333] transition-colors hover:border-[#1E6B4F] hover:text-[#1E6B4F]"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </form>

          {/* Role / Destination Store Bar */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6E5E0] bg-white px-4 py-3 text-xs">
            {canImportToMall ? (
              <>
                <div className="flex items-center gap-2 text-[#222222]">
                  <StoreIcon className="h-4 w-4 text-[#1E6B4F]" />
                  {isSupplier ? (
                    <span>
                      פריטים שתוסיף יישמרו ישירות בקטלוג החנות שלך:{' '}
                      <strong className="text-[#1E6B4F]">{authUser?.storeName}</strong>
                    </span>
                  ) : (
                    <span>יעד ההוספה לקניון (קבלן / מנהל):</span>
                  )}
                </div>

                {isContractor && (
                  <select
                    value={targetStoreId}
                    onChange={(e) => setTargetStoreId(e.target.value)}
                    aria-label="בחר חנות יעד לייבוא"
                    className="rounded-lg border border-[#D4D4D0] bg-[#FAF9F7] px-3 py-1.5 text-xs font-medium text-[#222222] outline-none focus:border-[#1E6B4F]"
                  >
                    <option value="__auto_real_store__">
                      שיוך אוטומטי לשם החנות האמיתית (או פתיחת חנות חדשה בקניון)
                    </option>
                    {stores.map((s) => (
                      <option key={s.id} value={s.id}>
                        הוסף אל חנות קיימת: {s.name}
                      </option>
                    ))}
                  </select>
                )}
              </>
            ) : (
              <div className="flex w-full flex-wrap items-center justify-between gap-2 text-[#7C3B0B]">
                <div className="flex items-center gap-2">
                  <Lock className="h-4 w-4 shrink-0" />
                  <span>
                    כל משתמש יכול לחפש פריטים אמיתיים ולגשת לאתר החנות. כדי להוסיף פריטים לקטלוג הקניון יש להתחבר כקבלן או כספק.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onRequestLogin}
                  className="rounded-lg border border-[#1E6B4F] bg-white px-3 py-1 text-xs font-semibold text-[#1E6B4F] hover:bg-[#EEF7F3]"
                >
                  התחבר כקבלן / ספק
                </button>
              </div>
            )}
          </div>

          {searchError && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-[#E5A99C] bg-[#FFF4F1] px-4 py-3 text-xs text-[#9A3412]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{searchError}</span>
            </div>
          )}

          {importError && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-[#E5A99C] bg-[#FFF4F1] px-4 py-3 text-xs text-[#9A3412]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{importError}</span>
            </div>
          )}

          {/* Results Grid */}
          {searching ? (
            <div className="mt-8 flex flex-col items-center justify-center py-10 text-center">
              <Sparkles className="h-7 w-7 animate-pulse text-[#1E6B4F]" />
              <div className="mt-2.5 text-sm font-semibold text-[#222222]">
                סורק חנויות אמיתיות באמצעות Google Search...
              </div>
              <p className="mt-1 text-xs text-[#595959]">
                מאמת שמות דגמים, מחירים עדכניים בש״ח, מידות וקישורים ישירים לאתרי החנויות.
              </p>
            </div>
          ) : discovery ? (
            <div className="mt-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#222222]">
                  נמצאו {discovery.items.length} פריטים אמיתיים זמינים להוספה לקניון
                </span>
                <span className="font-mono-nums text-[11px] text-[#7A7973]">
                  עודכן מ-Google Search · {new Date(discovery.fetchedAt).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {discovery.items.map((item) => {
                  const importedNote = importedIds[item.tempId];
                  const isImporting = importingId === item.tempId;
                  const stockVal = itemStockOverrides[item.tempId] ?? 12;

                  return (
                    <div
                      key={item.tempId}
                      className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                        importedNote
                          ? 'border-[#8AB89E] bg-[#F2F9F5]'
                          : 'border-[#E6E5E0] bg-white hover:border-[#1E6B4F]/60'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2 text-[11px] font-semibold text-[#1E6B4F]">
                              <span>{item.storeName}</span>
                              <span>·</span>
                              <span>{item.category}</span>
                            </div>
                            <h4 className="mt-1 text-sm font-semibold text-[#222222]">{item.name}</h4>
                          </div>
                          <div className="shrink-0 text-left">
                            <div className="font-mono-nums text-base font-bold text-[#222222]">
                              ₪{item.price.toLocaleString('he-IL')}
                            </div>
                            <div className="text-[10px] text-[#595959]">ל{item.unit}</div>
                          </div>
                        </div>

                        <p className="mt-2 text-xs leading-relaxed text-[#595959]">
                          {item.description}
                        </p>

                        <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-[#EFECE6] bg-[#FAF9F7] p-2.5 text-[11px] text-[#4A4A46]">
                          <div className="truncate">
                            <span className="text-[#7A7973]">חומר: </span>
                            <span className="font-medium text-[#222222]">{item.material}</span>
                          </div>
                          <div className="truncate">
                            <span className="text-[#7A7973]">מידות: </span>
                            <span className="font-mono-nums font-medium text-[#222222]">
                              {item.dimensions}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[#7A7973]">גוון:</span>
                            <span
                              className="h-3.5 w-3.5 rounded-xs border border-black/15"
                              style={{ backgroundColor: item.colorHex }}
                            />
                            <span className="font-mono-nums text-[#222222]">{item.colorHex}</span>
                          </div>
                          <div className="truncate">
                            <span className="text-[#7A7973]">מק״ט: </span>
                            <span className="font-mono-nums font-medium text-[#222222]">
                              {item.sku}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#EAE9E5] pt-3">
                        <div className="flex items-center gap-2">
                          {item.externalUrl && (
                            <a
                              href={item.externalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#1E6B4F] hover:underline"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>צפה באתר החנות</span>
                            </a>
                          )}
                        </div>

                        {importedNote ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E6B4F]">
                            <CheckCircle2 className="h-4 w-4" />
                            <span>{importedNote}</span>
                          </span>
                        ) : (
                          <div className="flex items-center gap-2">
                            {canImportToMall && (
                              <label className="flex items-center gap-1 text-[11px] text-[#595959]">
                                <span>מלאי:</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={1000}
                                  value={stockVal}
                                  onChange={(e) =>
                                    setItemStockOverrides((prev) => ({
                                      ...prev,
                                      [item.tempId]: Math.max(1, Number(e.target.value) || 1),
                                    }))
                                  }
                                  className="w-14 rounded-md border border-[#D4D4D0] bg-white px-1.5 py-1 font-mono-nums text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                                />
                              </label>
                            )}
                            <button
                              type="button"
                              disabled={isImporting}
                              onClick={() => handleAddCandidate(item)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E6B4F] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#16533D] disabled:opacity-60"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>{isImporting ? 'מוסיף...' : 'הוסף לקניון'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Verified Google Search Sources */}
              {discovery.sources.length > 0 && (
                <div className="rounded-xl border border-[#DCE6E1] bg-[#F7FBF9] p-4">
                  <div className="mb-2 text-xs font-semibold text-[#222222]">
                    מקורות מאומתים מ-Google Search ({discovery.sources.length}):
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {discovery.sources.map((src, idx) => (
                      <a
                        key={`rsrc-${idx}`}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-[#CFE0D8] bg-white px-2.5 py-1 text-[11px] font-medium text-[#1E6B4F] transition-colors hover:border-[#1E6B4F] hover:underline"
                      >
                        <ExternalLink className="h-3 w-3 shrink-0" />
                        <span className="max-w-[220px] truncate">{src.title}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="mt-8 py-8 text-center">
              <Globe className="mx-auto h-8 w-8 text-[#1E6B4F]/40" />
              <div className="mt-2.5 text-sm font-semibold text-[#222222]">
                הזינו שם מוצר או בחרו אחת מדוגמאות החיפוש המהיר למעלה
              </div>
              <p className="mx-auto mt-1 max-w-md text-xs text-[#595959]">
                המערכת תאתר מוצרים אמיתיים עם מחירים, מידות וקישורים ישירים מחנויות ברשת ותאפשר לכם להוסיף אותם לקניון בלחיצת כפתור.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
