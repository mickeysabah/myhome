import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, ShoppingBag } from 'lucide-react';
import { exportReportToCsv, exportReportToPdf } from '../utils/exportReport';
import { exportBrandedShoppingListPdf } from '../utils/exportShoppingListPdf';
import type {
  Apartment,
  AuthUser,
  FavoriteEntry,
  HomeInventoryItem,
  InventoryStatus,
  Product,
  Store,
  TenantChangeRequest,
} from '../types';

interface HomeInventoryProps {
  apartments: Apartment[];
  activeApartment: Apartment;
  onSelectApartment: (id: string) => void;
  inventory: HomeInventoryItem[];
  changeRequests: TenantChangeRequest[];
  products?: Product[];
  stores?: Store[];
  favorites?: FavoriteEntry[];
  authUser: AuthUser | null;
  onUpdateInventoryStatus: (itemId: string, status: InventoryStatus) => Promise<void>;
}

const STATUS_LABELS: Record<InventoryStatus, { label: string; color: string }> = {
  installed: { label: 'הותקן בדירה', color: 'text-emerald-700' },
  in_transit: { label: 'בדרך לאתר', color: 'text-sky-700' },
  ordered: { label: 'הוזמן מהחנות', color: 'text-[#1E6B4F]' },
  pending_approval: { label: 'ממתין לאישור קבלן', color: 'text-amber-700' },
};

export const HomeInventory: React.FC<HomeInventoryProps> = ({
  apartments,
  activeApartment,
  onSelectApartment,
  inventory,
  changeRequests,
  products = [],
  stores = [],
  favorites = [],
  authUser,
  onUpdateInventoryStatus,
}) => {
  const [roomFilter, setRoomFilter] = useState<string>('הכל');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingShoppingPdf, setExportingShoppingPdf] = useState(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    setExportMessage('קובץ CSV של דוח התקציב, המלאי וסטטוס הרכש ירד למכשירך.');
  }

  async function handleExportPdf() {
    setExportingPdf(true);
    setError(null);
    try {
      await exportReportToPdf(buildExportOpts());
      setExportMessage('קובץ PDF של דוח התקציב, המלאי וסטטוס הרכש ירד למכשירך.');
    } catch {
      setError('שגיאה בהפקת קובץ ה-PDF.');
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleExportBrandedShoppingList() {
    setExportingShoppingPdf(true);
    setError(null);
    try {
      const res = await exportBrandedShoppingListPdf({
        apartment: activeApartment,
        inventory,
        products,
        stores,
        favorites,
        includeFavorites: true,
        preparedByLabel: authUser ? `${authUser.name}` : undefined,
      });
      setExportMessage(
        `רשימת הקניות הממותגת (${res.itemsCount} פריטים, סה״כ ₪${res.totalCost.toLocaleString('he-IL')}) הורדה כקובץ PDF עם תמונות וקישורי רכש ישירים.`
      );
    } catch {
      setError('שגיאה בהפקת רשימת הקניות הממותגת (PDF).');
    } finally {
      setExportingShoppingPdf(false);
    }
  }

  const aptItems = useMemo(
    () => inventory.filter((item) => item.apartmentId === activeApartment.id),
    [inventory, activeApartment.id]
  );

  const rooms = useMemo(() => {
    const set = new Set<string>(['הכל']);
    aptItems.forEach((i) => set.add(i.room));
    return Array.from(set);
  }, [aptItems]);

  const filteredItems = useMemo(
    () => (roomFilter === 'הכל' ? aptItems : aptItems.filter((i) => i.room === roomFilter)),
    [aptItems, roomFilter]
  );

  const metrics = useMemo(() => {
    const installedCount = aptItems.filter((i) => i.status === 'installed').length;
    const activeOrdersCount = aptItems.filter((i) => i.status !== 'installed').length;
    const totalValue = aptItems.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
    return { installedCount, activeOrdersCount, totalValue };
  }, [aptItems]);

  async function handleStatusChange(itemId: string, nextStatus: InventoryStatus) {
    setUpdatingId(itemId);
    setError(null);
    try {
      await onUpdateInventoryStatus(itemId, nextStatus);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בעדכון סטטוס הפריט.');
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <section id="home-inventory" className="border-t border-[#EAE9E5] bg-[#F7F7F5] py-10 sm:py-16">
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6">
        <div className="flex flex-col justify-between gap-5 border-b border-[#E5E4DF] pb-5 sm:gap-6 sm:pb-6 lg:flex-row lg:items-end">
          <div className="max-w-xl">
            <div className="text-xs font-semibold tracking-wide text-[#1E6B4F]">
              ניהול רשימת הקניות והאספקות בדירה
            </div>
            <h2 className="mt-1 font-display text-2xl font-medium text-[#222222] sm:text-3xl">
              מלאי הבית
            </h2>
            <p className="mt-1.5 text-sm text-[#595959]">
              ריכוז פריטים מותקנים ובהזמנה לפי חדרים בדירה, כולל הפקת רשימת קניות ממותגת עם קישורי רכש.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-2 sm:gap-2.5">
            <div className="w-full sm:w-auto">
              <label className="mb-1 block text-xs text-[#595959]">בחר דירה לצפייה במלאי</label>
              <select
                value={activeApartment.id}
                onChange={(e) => {
                  onSelectApartment(e.target.value);
                  setRoomFilter('הכל');
                }}
                className="w-full rounded-lg border border-[#D4D4D0] bg-white px-3.5 py-2 text-sm text-[#222222] outline-none transition-colors focus:border-[#1E6B4F] sm:w-auto"
              >
                {apartments.map((apt) => (
                  <option key={apt.id} value={apt.id}>
                    {apt.title}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={exportingShoppingPdf}
              onClick={handleExportBrandedShoppingList}
              className="btn-primary flex-1 px-3.5 py-2 text-xs whitespace-nowrap sm:flex-none sm:px-4"
            >
              <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
              <span>{exportingShoppingPdf ? 'מפיק רשימה...' : 'רשימת קניות (PDF)'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="btn-secondary flex-1 px-3 py-2 text-xs whitespace-nowrap sm:flex-none sm:px-3.5"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-[#1E6B4F]" />
              <span>ייצוא CSV</span>
            </button>
            <button
              type="button"
              disabled={exportingPdf}
              onClick={handleExportPdf}
              className="btn-secondary flex-1 px-3 py-2 text-xs whitespace-nowrap sm:flex-none sm:px-3.5"
            >
              <FileText className="h-3.5 w-3.5 shrink-0 text-[#1E6B4F]" />
              <span>{exportingPdf ? 'מייצא PDF...' : 'דוח תקציב PDF'}</span>
            </button>
          </div>
        </div>

        {exportMessage && (
          <div className="mt-4 rounded-xl border border-[#8AB89E] bg-[#EEF6F1] px-4 py-2.5 text-xs text-[#1E4D36]">
            {exportMessage}
          </div>
        )}

        {/* Summary Metrics Strip */}
        <div className="mt-5 grid grid-cols-2 gap-3.5 rounded-xl border border-[#E6E5E0] bg-white p-4 sm:mt-6 sm:grid-cols-4 sm:gap-4 sm:p-5">
          <div>
            <div className="text-xs text-[#595959]">סה״כ שורות מלאי בדירה</div>
            <div className="mt-1 font-mono-nums text-xl font-bold text-[#222222] sm:text-2xl">{aptItems.length}</div>
          </div>
          <div>
            <div className="text-xs text-[#595959]">פריטים שהותקנו בפועל</div>
            <div className="mt-1 font-mono-nums text-xl font-bold text-[#1E6B4F] sm:text-2xl">
              {metrics.installedCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#595959]">באספקה או בהמתנה</div>
            <div className="mt-1 font-mono-nums text-xl font-bold text-[#222222] sm:text-2xl">
              {metrics.activeOrdersCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#595959]">שווי ציוד וחומרים בדירה</div>
            <div className="mt-1 font-mono-nums text-xl font-bold text-[#1E6B4F] sm:text-2xl">
              ₪{metrics.totalValue.toLocaleString('he-IL')}
            </div>
          </div>
        </div>

        {/* Room Filter Tabs */}
        <div className="mt-5 flex flex-wrap items-center gap-1.5 sm:mt-6">
          {rooms.map((room) => (
            <button
              key={room}
              type="button"
              onClick={() => setRoomFilter(room)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-all ${
                roomFilter === room
                  ? 'bg-[#1E6B4F] text-white'
                  : 'border border-[#D4D4D0] bg-white text-[#444444] hover:border-[#1E6B4F] hover:text-[#1E6B4F]'
              }`}
            >
              {room}
            </button>
          ))}
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
            {error}
          </div>
        )}

        {/* Mobile Stacked Cards View */}
        <div className="mt-4 space-y-3 md:hidden">
          {filteredItems.length === 0 ? (
            <div className="rounded-xl border border-[#E6E5E0] bg-white px-4 py-8 text-center text-sm text-[#595959]">
              אין עדיין פריטים רשומים בחדר זה. ניתן להזמין ישירות מקניון החנויות או לבחור סט תקציבי.
            </div>
          ) : (
            filteredItems.map((item) => {
              const statusMeta = STATUS_LABELS[item.status];
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#E6E5E0] bg-white p-4 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium text-[#222222]">{item.productName}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#595959]">
                        <span>{item.room}</span>
                        <span>·</span>
                        <span>{item.storeName}</span>
                      </div>
                    </div>
                    <div className="shrink-0 text-left">
                      <div className="font-mono-nums text-sm font-semibold text-[#222222]">
                        ₪{(item.quantity * item.unitPrice).toLocaleString('he-IL')}
                      </div>
                      <div className="font-mono-nums text-[11px] text-[#595959]">
                        כמות: {item.quantity}
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F0EFEA] pt-2.5">
                    <span className="font-mono-nums text-[11px] text-[#777777]">מק״ט {item.sku}</span>
                    {authUser?.role === 'contractor' ? (
                      <select
                        disabled={updatingId === item.id}
                        value={item.status}
                        onChange={(e) => handleStatusChange(item.id, e.target.value as InventoryStatus)}
                        className={`rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs font-medium outline-none focus:border-[#1E6B4F] ${statusMeta.color}`}
                      >
                        <option value="pending_approval">ממתין לאישור קבלן</option>
                        <option value="ordered">הוזמן מהחנות</option>
                        <option value="in_transit">בדרך לאתר</option>
                        <option value="installed">הותקן בדירה</option>
                      </select>
                    ) : (
                      <span className={`text-xs font-medium ${statusMeta.color}`}>
                        {statusMeta.label}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Inventory Data Table */}
        <div className="mt-4 hidden overflow-x-auto rounded-xl border border-[#E6E5E0] bg-white shadow-xs md:block">
          <table className="w-full border-collapse text-right text-sm">
            <thead>
              <tr className="border-b border-[#E6E5E0] bg-[#FAF9F7] text-xs font-medium text-[#595959]">
                <th className="px-4 py-3">מק״ט</th>
                <th className="px-4 py-3">פריט</th>
                <th className="px-4 py-3">חדר</th>
                <th className="px-4 py-3">חנות ספק</th>
                <th className="px-4 py-3 text-left">כמות</th>
                <th className="px-4 py-3 text-left">שווי כולל</th>
                <th className="px-4 py-3">סטטוס בדירה</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE5] bg-white">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-[#595959]">
                    אין עדיין פריטים רשומים בחדר זה. ניתן להזמין ישירות מקניון החנויות או לבחור סט תקציבי.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const statusMeta = STATUS_LABELS[item.status];
                  return (
                    <tr key={item.id} className="transition-colors hover:bg-[#FAF9F7]/70">
                      <td className="px-4 py-3 font-mono-nums text-xs text-[#595959]">{item.sku}</td>
                      <td className="px-4 py-3 font-medium text-[#222222]">{item.productName}</td>
                      <td className="px-4 py-3 text-[#595959]">{item.room}</td>
                      <td className="px-4 py-3 text-[#595959]">{item.storeName}</td>
                      <td className="px-4 py-3 text-left font-mono-nums text-[#222222]">{item.quantity}</td>
                      <td className="px-4 py-3 text-left font-mono-nums font-medium text-[#222222]">
                        ₪{(item.quantity * item.unitPrice).toLocaleString('he-IL')}
                      </td>
                      <td className="px-4 py-3">
                        {authUser?.role === 'contractor' ? (
                          <select
                            disabled={updatingId === item.id}
                            value={item.status}
                            onChange={(e) => handleStatusChange(item.id, e.target.value as InventoryStatus)}
                            className={`rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1 text-xs font-medium outline-none focus:border-[#1E6B4F] ${statusMeta.color}`}
                          >
                            <option value="pending_approval">ממתין לאישור קבלן</option>
                            <option value="ordered">הוזמן מהחנות</option>
                            <option value="in_transit">בדרך לאתר</option>
                            <option value="installed">הותקן בדירה</option>
                          </select>
                        ) : (
                          <span className={`text-xs font-medium ${statusMeta.color}`}>
                            {statusMeta.label}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};
