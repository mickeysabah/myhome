import React, { useState } from 'react';
import {
  Check,
  AlertTriangle,
  Sparkles,
  FileSpreadsheet,
  FileText,
  Heart,
} from 'lucide-react';
import { exportReportToCsv, exportReportToPdf } from '../utils/exportReport';
import type {
  Apartment,
  AuthUser,
  DesignSet,
  FavoriteEntry,
  HomeInventoryItem,
  Product,
  ProjectMode,
  TenantChangeRequest,
} from '../types';

interface BudgetSetsProps {
  sets: DesignSet[];
  products: Product[];
  favorites: FavoriteEntry[];
  activeApartment: Apartment;
  apartments: Apartment[];
  onSelectApartment: (id: string) => void;
  committedSpend: number;
  projectMode: ProjectMode;
  inventory: HomeInventoryItem[];
  changeRequests: TenantChangeRequest[];
  authUser: AuthUser | null;
  onRequestLogin: () => void;
  onOrderSet: (setId: string, room: string) => Promise<void>;
  onToggleFavorite: (kind: 'product' | 'set', itemId: string) => Promise<void>;
  onPreviewSetInStudio: (setId: string) => void;
}

export const BudgetSets: React.FC<BudgetSetsProps> = ({
  sets,
  products,
  favorites,
  activeApartment,
  apartments,
  onSelectApartment,
  committedSpend,
  projectMode,
  inventory,
  changeRequests,
  authUser,
  onRequestLogin,
  onOrderSet,
  onToggleFavorite,
  onPreviewSetInStudio,
}) => {
  const [selectedRoom, setSelectedRoom] = useState('סלון');
  const [orderingSetId, setOrderingSetId] = useState<string | null>(null);
  const [togglingFavId, setTogglingFavId] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const remainingBudget = Math.max(0, activeApartment.budgetLimit - committedSpend);
  const usedRatio = Math.min(100, Math.round((committedSpend / activeApartment.budgetLimit) * 100));

  function buildExportOpts() {
    return {
      apartments: [activeApartment],
      inventory,
      changeRequests,
      scopeLabel: activeApartment.title,
      fileSlug: activeApartment.id,
      roleLabel: authUser?.role === 'contractor' ? 'דו"ח קבלן' : 'דו"ח דייר',
    };
  }

  function handleExportCsv() {
    exportReportToCsv(buildExportOpts());
    setFeedback({
      type: 'ok',
      text: `דוח התקציב וסטטוס הרכש עבור ${activeApartment.title} ירד כקובץ CSV.`,
    });
  }

  async function handleExportPdf() {
    setExportingPdf(true);
    setFeedback(null);
    try {
      await exportReportToPdf(buildExportOpts());
      setFeedback({
        type: 'ok',
        text: `דוח התקציב וסטטוס הרכש עבור ${activeApartment.title} ירד כקובץ PDF.`,
      });
    } catch {
      setFeedback({ type: 'err', text: 'שגיאה בהפקת קובץ ה-PDF.' });
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleOrder(set: DesignSet) {
    if (!authUser) {
      onRequestLogin();
      return;
    }
    setOrderingSetId(set.id);
    setFeedback(null);
    try {
      await onOrderSet(set.id, selectedRoom);
      setFeedback({
        type: 'ok',
        text: `${set.name} נוסף להזמנות הדירה ולמלאי הבית העדכני.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'שגיאה בהזמנת הסט.',
      });
    } finally {
      setOrderingSetId(null);
    }
  }

  async function handleFavoriteClick(set: DesignSet) {
    if (!authUser) {
      onRequestLogin();
      return;
    }
    setTogglingFavId(set.id);
    setFeedback(null);
    try {
      await onToggleFavorite('set', set.id);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'שגיאה בעדכון הסטים האהובים.',
      });
    } finally {
      setTogglingFavId(null);
    }
  }

  const orderedSets = [...sets].sort((a, b) => {
    const aMatches = a.suitableFor.includes(projectMode) ? 0 : 1;
    const bMatches = b.suitableFor.includes(projectMode) ? 0 : 1;
    return aMatches - bMatches || a.totalPrice - b.totalPrice;
  });

  return (
    <section
      id="budget-sets"
      className="border-t border-[#EAE9E5] bg-[#F7F7F5] py-10 sm:py-16"
    >
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6">
        <div className="flex flex-col justify-between gap-4 border-b border-[#E5E4DF] pb-5 sm:gap-6 sm:pb-6 lg:flex-row lg:items-end">
          <div className="max-w-xl">
            <div className="text-xs font-semibold tracking-wide text-[#1E6B4F]">
              חבילות עיצוב מותאמות לתקציב
            </div>
            <h2 className="mt-1 font-display text-2xl font-medium text-[#222222] sm:text-3xl">
              סטים ותקציב
            </h2>
            <p className="mt-1.5 text-sm text-[#595959]">
              בחירת חבילות ריהוט וחומרים לפי מסגרת התקציב המאושרת לדירה, כולל מעקב התראות מחיר ומלאי.
            </p>
          </div>

          <div className="grid w-full grid-cols-2 items-end gap-2.5 sm:flex sm:w-auto sm:flex-wrap sm:gap-3">
            <div className="col-span-2 sm:col-span-1">
              <label className="mb-1 block text-xs text-[#595959]">דירה פעילה</label>
              <select
                value={activeApartment.id}
                onChange={(e) => onSelectApartment(e.target.value)}
                className="w-full rounded-lg border border-[#D4D4D0] bg-white px-3 py-2 text-sm text-[#222222] outline-none transition-colors focus:border-[#1E6B4F] sm:w-auto"
              >
                {apartments.map((apt) => (
                  <option key={apt.id} value={apt.id}>
                    {apt.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="mb-1 block text-xs text-[#595959]">שיוך לחדר</label>
              <select
                value={selectedRoom}
                onChange={(e) => setSelectedRoom(e.target.value)}
                className="w-full rounded-lg border border-[#D4D4D0] bg-white px-3 py-2 text-sm text-[#222222] outline-none transition-colors focus:border-[#1E6B4F] sm:w-auto"
              >
                <option value="סלון">סלון</option>
                <option value="מטבח">מטבח</option>
                <option value="חדר שינה ראשי">חדר שינה ראשי</option>
                <option value="חלל מרכזי">חלל מרכזי</option>
              </select>
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              className="btn-secondary w-full px-3.5 py-2 text-xs whitespace-nowrap sm:w-auto"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#1E6B4F]" />
              <span>ייצוא CSV</span>
            </button>
            <button
              type="button"
              disabled={exportingPdf}
              onClick={handleExportPdf}
              className="btn-secondary w-full px-3.5 py-2 text-xs whitespace-nowrap sm:w-auto"
            >
              <FileText className="h-3.5 w-3.5 text-[#1E6B4F]" />
              <span>{exportingPdf ? 'מייצא PDF...' : 'ייצוא PDF'}</span>
            </button>
          </div>
        </div>

        {/* Clean Houzz Budget Guardrail Strip */}
        <div className="mt-5 grid grid-cols-1 items-center gap-5 rounded-xl border border-[#E6E5E0] bg-white p-4 sm:mt-6 sm:gap-6 sm:p-5 lg:grid-cols-12">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4 lg:col-span-6">
            <div className="flex items-baseline justify-between border-b border-[#F0EFEA] pb-2 sm:block sm:border-b-0 sm:pb-0">
              <div className="text-xs text-[#595959]">תקציב מאושר לדירה</div>
              <div className="font-mono-nums text-lg font-semibold text-[#222222] sm:mt-1 sm:text-xl">
                ₪{activeApartment.budgetLimit.toLocaleString('he-IL')}
              </div>
            </div>
            <div className="flex items-baseline justify-between border-b border-[#F0EFEA] pb-2 sm:block sm:border-b-0 sm:pb-0">
              <div className="text-xs text-[#595959]">נוצל ברכש ושינויים</div>
              <div className="font-mono-nums text-lg font-semibold text-[#1E6B4F] sm:mt-1 sm:text-xl">
                ₪{committedSpend.toLocaleString('he-IL')}
              </div>
            </div>
            <div className="flex items-baseline justify-between sm:block">
              <div className="text-xs text-[#595959]">יתרה זמינה לבחירה</div>
              <div
                className={`font-mono-nums text-lg font-semibold sm:mt-1 sm:text-xl ${
                  remainingBudget > 0 ? 'text-[#1E6B4F]' : 'text-[#9A3412]'
                }`}
              >
                ₪{remainingBudget.toLocaleString('he-IL')}
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="mb-1.5 flex items-center justify-between text-xs text-[#444444]">
              <span>ניצול מסגרת התקציב ({activeApartment.type === 'contractor' ? 'דירה מקבלן' : 'שיפוץ'})</span>
              <span className="font-mono-nums font-semibold text-[#222222]">{usedRatio}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#ECEBE6]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  usedRatio >= 95 ? 'bg-[#B45309]' : 'bg-[#1E6B4F]'
                }`}
                style={{ width: `${usedRatio}%` }}
              />
            </div>
            <div className="mt-1.5 text-xs text-[#595959]">
              מועד סגירת שינויי דיירים: <span className="font-mono-nums">{activeApartment.cutoffDate}</span>
            </div>
          </div>
        </div>

        {feedback && (
          <div
            className={`mt-5 rounded-lg border px-4 py-3 text-sm ${
              feedback.type === 'ok'
                ? 'border-[#8AB89E] bg-[#EEF6F1] text-[#1E4D36]'
                : 'border-[#E5A99C] bg-[#FFF4F1] text-[#9A3412]'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Sets Grid */}
        <div className="mt-6 grid grid-cols-1 gap-5 sm:mt-8 sm:gap-8 md:grid-cols-2">
          {orderedSets.map((set) => {
            const fitsBudget = set.totalPrice <= remainingBudget;
            const overage = set.totalPrice - remainingBudget;
            const isFavorited = favorites.some((f) => f.kind === 'set' && f.itemId === set.id);
            const hasOutOfStockItem = set.items.some(
              (it) => (products.find((p) => p.id === it.productId)?.stock ?? 1) === 0
            );

            return (
              <article
                key={set.id}
                className="flex flex-col overflow-hidden rounded-xl border border-[#DDD6C9] bg-white shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#ECE8DF]">
                  <img
                    src={set.imageUrl}
                    alt={set.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    disabled={togglingFavId === set.id}
                    onClick={() => handleFavoriteClick(set)}
                    aria-label={isFavorited ? `הסר את ${set.name} מהמועדפים` : `הוסף את ${set.name} למועדפים`}
                    className={`absolute top-3 left-3 flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium shadow-xs backdrop-blur-xs transition-all ${
                      isFavorited
                        ? 'border-[#B45309] bg-[#FDF7ED]/95 text-[#B45309]'
                        : 'border-[#D6D0C4] bg-white/95 text-[#3C4F56] hover:border-[#B45309] hover:text-[#B45309]'
                    }`}
                  >
                    <Heart className={`h-3.5 w-3.5 ${isFavorited ? 'fill-[#B45309]' : ''}`} />
                    <span>{isFavorited ? 'בסטים האהובים' : 'עקוב אחר מחיר ומלאי'}</span>
                  </button>
                </div>

                <div className="flex flex-1 flex-col p-4 sm:p-6">
                  <div className="flex items-center gap-2 text-xs text-[#595959]">
                    <span className="font-medium text-[#1E6B4F]">{set.styleLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{set.roomFocus}</span>
                    <span aria-hidden="true">·</span>
                    <span>{set.suitableFor.includes('contractor') ? 'מתאים לקבלן' : 'ייעודי לשיפוץ'}</span>
                  </div>

                  <div className="mt-2 flex items-baseline justify-between gap-4">
                    <h3 className="text-xl font-semibold text-[#222222]">{set.name}</h3>
                    <span className="font-mono-nums text-xl font-bold text-[#1E6B4F] whitespace-nowrap shrink-0">
                      ₪{set.totalPrice.toLocaleString('he-IL')}
                    </span>
                  </div>

                  <p className="mt-1.5 text-sm text-[#595959]">{set.subtitle}</p>

                  {/* Itemized Breakdown */}
                  <div className="mt-4 divide-y divide-[#F0ECE4] border-y border-[#E6E5E0] py-1 text-xs">
                    {set.items.map((item) => {
                      const prodStock = products.find((p) => p.id === item.productId)?.stock ?? 1;
                      return (
                        <div key={item.productId} className="flex items-center justify-between py-2">
                          <span className="text-[#333333]">
                            {item.productName}{' '}
                            <span className="text-[#78858B]">({item.storeName})</span>
                            {prodStock === 0 && (
                              <span className="mr-1.5 text-[#B45309]">· אזל זמנית</span>
                            )}
                          </span>
                          <span className="font-mono-nums text-[#222222] whitespace-nowrap shrink-0">
                            ₪{(item.quantity * item.unitPrice).toLocaleString('he-IL')}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Budget Guardrail & Stock Status */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs font-medium">
                    {fitsBudget ? (
                      <span className="flex items-center gap-1.5 text-[#2D6A4F]">
                        <Check className="h-4 w-4" />
                        <span>עומד במסגרת התקציב שנקבעה</span>
                      </span>
                    ) : (
                      <span className="flex items-center gap-1.5 text-[#B45309]">
                        <AlertTriangle className="h-4 w-4" />
                        <span className="font-mono-nums">
                          חריגה של ₪{overage.toLocaleString('he-IL')} מהיתרה הזמינה
                        </span>
                      </span>
                    )}
                    <span className="text-[#595959]">
                      {hasOutOfStockItem ? 'כולל פריט בהמתנה למלאי' : `ריצוף: ${set.floorMaterial}`}
                    </span>
                  </div>

                  <div className="mt-5 flex flex-col gap-2.5 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                    <button
                      type="button"
                      disabled={orderingSetId === set.id || (!fitsBudget && authUser?.role !== 'contractor')}
                      onClick={() => handleOrder(set)}
                      className={`w-full rounded-lg px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-all sm:w-auto sm:flex-1 ${
                        fitsBudget || authUser?.role === 'contractor'
                          ? 'bg-gradient-to-b from-[#135A6D] to-[#0D4453] text-white shadow-xs hover:from-[#1E6B4F] hover:to-[#144935] active:scale-[0.99]'
                          : 'cursor-not-allowed bg-[#E5E2DC] text-[#78858B]'
                      }`}
                    >
                      {orderingSetId === set.id
                        ? 'שולח הזמנה...'
                        : !authUser
                          ? 'התחבר להזמנת הסט'
                          : fitsBudget
                            ? 'הזמן סט לדירה'
                            : authUser.role === 'contractor'
                              ? 'אשר והזמן כקבלן'
                              : 'חריגה מהתקציב המותר'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onPreviewSetInStudio(set.id)}
                      className="btn-secondary w-full px-4 py-2.5 text-sm whitespace-nowrap sm:w-auto"
                    >
                      <Sparkles className="h-4 w-4 text-[#B45309]" />
                      <span>החל בהדמיה</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};
