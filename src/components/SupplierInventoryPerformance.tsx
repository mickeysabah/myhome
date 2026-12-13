import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  BarChart3,
  CheckCircle2,
  Clock,
  Heart,
  LayoutGrid,
  PackagePlus,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type {
  AuthUser,
  InventoryPerformanceReport,
  RoomType,
  Store,
  SupplierProductPerformance,
} from '../types';

interface SupplierInventoryPerformanceProps {
  authUser: AuthUser;
  stores: Store[];
  fetchPerformance: (storeId?: string) => Promise<InventoryPerformanceReport>;
  onQuickRestock?: (productId: string, nextStock: number) => Promise<void>;
  refreshSignal?: number;
}

type PerformanceFilterTab = 'all' | 'planner_hot' | 'wishlist_hot' | 'stock_alert';
type PerformanceSortBy =
  | 'engagement_desc'
  | 'wishlist_desc'
  | 'planner_desc'
  | 'orders_desc'
  | 'stock_asc';

const ROOM_LABELS: Record<RoomType, string> = {
  living: 'סלון ואירוח',
  kitchen: 'מטבח ופינת אוכל',
  bedroom: 'חדר שינה',
  bathroom: 'חדר רחצה',
};

function formatShortHebrewDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('he-IL', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const SupplierInventoryPerformance: React.FC<SupplierInventoryPerformanceProps> = ({
  authUser,
  stores,
  fetchPerformance,
  onQuickRestock,
  refreshSignal = 0,
}) => {
  const isContractor = authUser.role === 'contractor';
  const [selectedStoreId, setSelectedStoreId] = useState<string>(
    isContractor ? 'all' : authUser.storeId ?? 'all'
  );
  const [report, setReport] = useState<InventoryPerformanceReport | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<PerformanceFilterTab>('all');
  const [sortBy, setSortBy] = useState<PerformanceSortBy>('engagement_desc');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [restockingId, setRestockingId] = useState<string | null>(null);
  const [restockNotice, setRestockNotice] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const targetStore = isContractor ? selectedStoreId : authUser.storeId;
      const data = await fetchPerformance(targetStore);
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בטעינת דוח ביצועי המלאי');
    } finally {
      setLoading(false);
    }
  }, [authUser.storeId, fetchPerformance, isContractor, selectedStoreId]);

  useEffect(() => {
    loadReport();
  }, [loadReport, refreshSignal]);

  const topChartItems = useMemo(() => {
    if (!report) return [];
    return [...report.items]
      .sort((a, b) => b.engagementScore - a.engagementScore)
      .slice(0, 6);
  }, [report]);

  const maxBarValue = useMemo(() => {
    let max = 1;
    for (const item of topChartItems) {
      if (item.wishlistCount > max) max = item.wishlistCount;
      if (item.plannerCount > max) max = item.plannerCount;
    }
    return max;
  }, [topChartItems]);

  const totalRoomPlacements = useMemo(() => {
    if (!report) return 0;
    return report.roomBreakdown.reduce((sum, r) => sum + r.count, 0);
  }, [report]);

  const filteredItems = useMemo(() => {
    if (!report) return [];
    const q = searchQuery.trim().toLowerCase();

    const filtered = report.items.filter((item) => {
      if (activeTab === 'planner_hot' && item.plannerCount === 0) return false;
      if (activeTab === 'wishlist_hot' && item.wishlistCount === 0) return false;
      if (activeTab === 'stock_alert' && item.stockAlert === 'healthy') return false;

      if (q) {
        const hay = `${item.name} ${item.sku} ${item.category} ${item.material} ${item.storeName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return filtered.sort((a, b) => {
      switch (sortBy) {
        case 'wishlist_desc':
          return b.wishlistCount - a.wishlistCount || b.plannerCount - a.plannerCount;
        case 'planner_desc':
          return b.plannerCount - a.plannerCount || b.wishlistCount - a.wishlistCount;
        case 'orders_desc':
          return b.orderedUnits - a.orderedUnits || b.engagementScore - a.engagementScore;
        case 'stock_asc':
          return a.stock - b.stock || b.engagementScore - a.engagementScore;
        case 'engagement_desc':
        default:
          return b.engagementScore - a.engagementScore || b.wishlistCount - a.wishlistCount;
      }
    });
  }, [report, activeTab, searchQuery, sortBy]);

  async function handleQuickRestockClick(item: SupplierProductPerformance, delta = 10) {
    if (!onQuickRestock) return;
    setRestockingId(item.productId);
    setRestockNotice(null);
    try {
      const nextStock = item.stock + delta;
      await onQuickRestock(item.productId, nextStock);
      setRestockNotice(`המלאי עבור "${item.name}" עודכן ל-${nextStock} יח׳ (נוספו +${delta}).`);
      await loadReport();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בעדכון המלאי');
    } finally {
      setRestockingId(null);
    }
  }

  const topProduct = report?.items[0] ?? null;
  const showingAllStores = isContractor && selectedStoreId === 'all';

  return (
    <div className="mt-4 space-y-6">
      {/* Top Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E3E2DD] bg-white px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EEF7F3] text-[#1E6B4F]">
            <BarChart3 className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold text-[#222222]">
              דשבורד ביצועי מלאי וביקוש דיירים
              {report ? ` · ${report.scopeStoreName}` : ''}
            </div>
            <div className="text-xs text-[#595959]">
              מעקב חי אחר שמירות דיירים ב-Wishlist (Ideabook) והצבות פריטים במתכנן החדר החכם
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isContractor && (
            <select
              value={selectedStoreId}
              onChange={(e) => setSelectedStoreId(e.target.value)}
              aria-label="בחר חנות לניתוח ביצועים"
              className="rounded-lg border border-[#DCDAD3] bg-[#FAF9F7] px-3 py-1.5 text-xs font-medium text-[#222222] outline-none focus:border-[#1E6B4F]"
            >
              <option value="all">כל חנויות הקניון ({stores.length})</option>
              {stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={loadReport}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-medium text-[#222222] transition-colors hover:border-[#1E6B4F] hover:text-[#1E6B4F] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'מרענן...' : 'רענן נתונים'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-[#E5A99C] bg-[#FFF4F1] px-4 py-3 text-xs text-[#9A3412]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {restockNotice && (
        <div className="flex items-center gap-2 rounded-xl border border-[#8AB89E] bg-[#EEF6F1] px-4 py-3 text-xs text-[#1E4D36]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{restockNotice}</span>
        </div>
      )}

      {loading && !report ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-24 animate-pulse rounded-xl border border-[#E6E5E0] bg-white/80 p-4"
            />
          ))}
        </div>
      ) : report ? (
        <>
          {/* 4 KPI Summary Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[#E6E5E0] bg-white p-4">
              <div className="flex items-center justify-between text-xs text-[#595959]">
                <span>שמירות ב-Wishlist (Ideabook)</span>
                <Heart className="h-4 w-4 text-[#C57B2B]" />
              </div>
              <div className="mt-2 font-mono-nums text-2xl font-semibold text-[#222222]">
                {report.totalWishlistAdds.toLocaleString('he-IL')}
              </div>
              <div className="mt-1 text-[11px] text-[#6B6A65]">
                כולל פריטים בודדים ומוצרים בתוך סטים שמורים
              </div>
            </div>

            <div className="rounded-xl border border-[#E6E5E0] bg-white p-4">
              <div className="flex items-center justify-between text-xs text-[#595959]">
                <span>הצבות במתכנן החדר החכם</span>
                <LayoutGrid className="h-4 w-4 text-[#1E6B4F]" />
              </div>
              <div className="mt-2 font-mono-nums text-2xl font-semibold text-[#222222]">
                {report.totalPlannerPlacements.toLocaleString('he-IL')}
              </div>
              <div className="mt-1 text-[11px] text-[#6B6A65]">
                מיקומי ריהוט וחומרים על תוכנית הדירה של הדיירים
              </div>
            </div>

            <div className="rounded-xl border border-[#E6E5E0] bg-white p-4">
              <div className="flex items-center justify-between text-xs text-[#595959]">
                <span>הפריט המבוקש ביותר</span>
                <TrendingUp className="h-4 w-4 text-[#1E6B4F]" />
              </div>
              <div className="mt-2 truncate text-sm font-semibold text-[#222222]" title={topProduct?.name}>
                {topProduct ? topProduct.name : 'אין עדיין נתונים'}
              </div>
              <div className="mt-1.5 flex items-center gap-3 font-mono-nums text-[11px] text-[#595959]">
                {topProduct ? (
                  <>
                    <span className="text-[#C57B2B]">{topProduct.wishlistCount} שמירות</span>
                    <span>·</span>
                    <span className="text-[#1E6B4F]">{topProduct.plannerCount} במתכנן</span>
                  </>
                ) : (
                  <span>הוסף מוצרים למעקב</span>
                )}
              </div>
            </div>

            <div
              className={`rounded-xl border p-4 ${
                report.stockAlertCount > 0
                  ? 'border-[#E6C7A2] bg-[#FFFBF5]'
                  : 'border-[#E6E5E0] bg-white'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-[#595959]">
                <span>התראות מלאי בביקוש פעיל</span>
                <AlertTriangle
                  className={`h-4 w-4 ${
                    report.stockAlertCount > 0 ? 'text-[#B45309]' : 'text-[#1E6B4F]'
                  }`}
                />
              </div>
              <div
                className={`mt-2 font-mono-nums text-2xl font-semibold ${
                  report.stockAlertCount > 0 ? 'text-[#9A3412]' : 'text-[#1E6B4F]'
                }`}
              >
                {report.stockAlertCount}
              </div>
              <div className="mt-1 text-[11px] text-[#6B6A65]">
                {report.stockAlertCount > 0
                  ? 'פריטים מבוקשים עם מלאי נמוך או אזול'
                  : 'כל הפריטים המבוקשים זמינים במלאי תקין'}
              </div>
            </div>
          </div>

          {/* Analytics Visual Row: Dual-Bar Comparison Chart + Room & Category Insights */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Dual-Bar Chart: Top Trending Products */}
            <div className="rounded-xl border border-[#E6E5E0] bg-white p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE6] pb-3">
                <div>
                  <h4 className="text-sm font-semibold text-[#222222]">
                    המוצרים המובילים בביקוש דיירים
                  </h4>
                  <p className="text-xs text-[#595959]">
                    השוואה בין שמירות ב-Wishlist לבין הצבות בפועל במתכנן החדר החכם
                  </p>
                </div>
                <div className="flex items-center gap-4 text-[11px] font-medium text-[#4A4A46]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#1E6B4F]" />
                    <span>מתכנן החדר</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#C57B2B]" />
                    <span>Wishlist</span>
                  </span>
                </div>
              </div>

              {topChartItems.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#6B6A65]">
                  לא נמצאו מוצרים בטווח החנות שנבחרה.
                </div>
              ) : (
                <div className="mt-4 space-y-4">
                  {topChartItems.map((item, idx) => {
                    const plannerPct = Math.round((item.plannerCount / maxBarValue) * 100);
                    const wishlistPct = Math.round((item.wishlistCount / maxBarValue) * 100);

                    return (
                      <div key={item.productId} className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <div className="min-w-0 truncate font-medium text-[#222222]">
                            <span className="ml-1.5 font-mono-nums text-[#8A8882]">
                              #{idx + 1}
                            </span>
                            <span>{item.name}</span>
                            {showingAllStores && (
                              <span className="mr-1.5 text-[11px] font-normal text-[#6B6A65]">
                                · {item.storeName}
                              </span>
                            )}
                          </div>
                          <div className="shrink-0 font-mono-nums text-[11px] text-[#595959]">
                            ציון ביקוש {item.engagementScore}
                          </div>
                        </div>

                        <div className="space-y-1">
                          {/* Smart Room Planner Bar */}
                          <div className="flex items-center gap-2">
                            <span className="w-16 shrink-0 text-[10px] text-[#595959]">מתכנן</span>
                            <div className="h-2.5 flex-1 overflow-hidden rounded-sm bg-[#F3F2EE]">
                              <div
                                className="h-full rounded-sm bg-[#1E6B4F] transition-all duration-300"
                                style={{
                                  width: `${item.plannerCount > 0 ? Math.max(6, plannerPct) : 0}%`,
                                }}
                              />
                            </div>
                            <span className="w-7 shrink-0 text-left font-mono-nums text-[11px] font-medium text-[#1E6B4F]">
                              {item.plannerCount}
                            </span>
                          </div>

                          {/* Wishlist Bar */}
                          <div className="flex items-center gap-2">
                            <span className="w-16 shrink-0 text-[10px] text-[#595959]">Wishlist</span>
                            <div className="h-2.5 flex-1 overflow-hidden rounded-sm bg-[#F3F2EE]">
                              <div
                                className="h-full rounded-sm bg-[#C57B2B] transition-all duration-300"
                                style={{
                                  width: `${item.wishlistCount > 0 ? Math.max(6, wishlistPct) : 0}%`,
                                }}
                              />
                            </div>
                            <span className="w-7 shrink-0 text-left font-mono-nums text-[11px] font-medium text-[#9A5B1A]">
                              {item.wishlistCount}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Column: Room Type Distribution & Category Breakdown */}
            <div className="flex flex-col gap-5 lg:col-span-5">
              {/* Room Type Breakdown */}
              <div className="rounded-xl border border-[#E6E5E0] bg-white p-5">
                <div className="flex items-center justify-between border-b border-[#EFECE6] pb-3">
                  <div>
                    <h4 className="text-sm font-semibold text-[#222222]">
                      פילוח הצבות לפי חלל במתכנן
                    </h4>
                    <p className="text-xs text-[#595959]">באילו חדרים הדיירים משבצים את המוצרים</p>
                  </div>
                  <Sparkles className="h-4 w-4 text-[#1E6B4F]" />
                </div>

                <div className="mt-4 space-y-3">
                  {report.roomBreakdown.map((room) => {
                    const share =
                      totalRoomPlacements > 0
                        ? Math.round((room.count / totalRoomPlacements) * 100)
                        : 0;
                    return (
                      <div key={room.roomType} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#222222]">{room.labelHebrew}</span>
                          <span className="font-mono-nums text-[11px] text-[#595959]">
                            {room.count} הצבות ({share}%)
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-sm bg-[#F3F2EE]">
                          <div
                            className="h-full rounded-sm bg-[#1E6B4F]"
                            style={{ width: `${room.count > 0 ? Math.max(5, share) : 0}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Category Demand Breakdown */}
              <div className="rounded-xl border border-[#E6E5E0] bg-white p-5">
                <div className="border-b border-[#EFECE6] pb-3">
                  <h4 className="text-sm font-semibold text-[#222222]">ביקוש לפי קטגוריה</h4>
                  <p className="text-xs text-[#595959]">
                    {report.totalProducts} מוצרים פעילים · {report.totalOrderedUnits} יחידות שהוזמנו
                  </p>
                </div>

                {report.categoryBreakdown.length === 0 ? (
                  <div className="py-5 text-center text-xs text-[#6B6A65]">אין קטגוריות להצגה</div>
                ) : (
                  <div className="mt-3 divide-y divide-[#F0EFEA]">
                    {report.categoryBreakdown.slice(0, 5).map((cat) => (
                      <div
                        key={cat.category}
                        className="flex items-center justify-between py-2 text-xs"
                      >
                        <div>
                          <span className="font-medium text-[#222222]">{cat.category}</span>
                          <span className="mr-1.5 text-[11px] text-[#7A7973]">
                            ({cat.productCount} פריטים)
                          </span>
                        </div>
                        <div className="flex items-center gap-3 font-mono-nums text-[11px]">
                          <span className="text-[#9A5B1A]">{cat.wishlistCount} Wishlist</span>
                          <span className="text-[#1E6B4F]">{cat.plannerCount} מתכנן</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Detailed Product Performance Table */}
          <div className="rounded-xl border border-[#E6E5E0] bg-white p-5">
            <div className="flex flex-col justify-between gap-3 border-b border-[#EFECE6] pb-4 md:flex-row md:items-center">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `הכל (${report.items.length})` },
                    {
                      id: 'planner_hot',
                      label: `במתכנן החדר (${report.items.filter((i) => i.plannerCount > 0).length})`,
                    },
                    {
                      id: 'wishlist_hot',
                      label: `ב-Wishlist (${report.items.filter((i) => i.wishlistCount > 0).length})`,
                    },
                    {
                      id: 'stock_alert',
                      label: `דרוש חידוש מלאי (${report.stockAlertCount})`,
                    },
                  ] as Array<{ id: PerformanceFilterTab; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      activeTab === tab.id
                        ? 'border-[#1E6B4F] bg-[#1E6B4F] text-white'
                        : 'border-[#E0DFDA] bg-[#FAF9F7] text-[#333333] hover:border-[#1E6B4F]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7A7973]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="חיפוש מוצר, מק״ט או חומר..."
                    className="w-48 rounded-lg border border-[#DCDAD3] bg-[#FAF9F7] py-1.5 pl-3 pr-8 text-xs text-[#222222] outline-none focus:border-[#1E6B4F] focus:bg-white"
                  />
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-[#FAF9F7] px-2.5 py-1.5 text-xs text-[#595959]">
                  <ArrowUpDown className="h-3.5 w-3.5" />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as PerformanceSortBy)}
                    aria-label="מיון טבלת ביצועי מלאי"
                    className="bg-transparent text-xs font-medium text-[#222222] outline-none"
                  >
                    <option value="engagement_desc">מיון: ציון ביקוש כולל</option>
                    <option value="wishlist_desc">מיון: הכי הרבה ב-Wishlist</option>
                    <option value="planner_desc">מיון: הכי הרבה במתכנן החדר</option>
                    <option value="orders_desc">מיון: הזמנות בפועל</option>
                    <option value="stock_asc">מיון: מלאי נמוך קודם</option>
                  </select>
                </div>
              </div>
            </div>

            {filteredItems.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#6B6A65]">
                לא נמצאו פריטים תואמים לסינון הנבחר.
              </div>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[760px] border-collapse text-right text-xs">
                  <thead>
                    <tr className="border-b border-[#E6E5E0] text-[#595959]">
                      <th className="py-2.5 pr-1 font-medium">מוצר ומק״ט</th>
                      <th className="py-2.5 font-medium">קטגוריה ומחיר</th>
                      <th className="py-2.5 font-medium">Wishlist</th>
                      <th className="py-2.5 font-medium">מתכנן החדר</th>
                      <th className="py-2.5 font-medium">הזמנות והמרה</th>
                      <th className="py-2.5 pl-1 font-medium text-left">מלאי ופעולה</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EFEA]">
                    {filteredItems.map((item) => {
                      const isOut = item.stockAlert === 'out_of_stock_demand';
                      const isLow = item.stockAlert === 'low_stock_hot';
                      return (
                        <tr key={item.productId} className="hover:bg-[#FAF9F7]">
                          <td className="py-3 pr-1">
                            <div className="font-semibold text-[#222222]">{item.name}</div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#6B6A65]">
                              <span className="font-mono-nums">{item.sku}</span>
                              {showingAllStores && <span>· {item.storeName}</span>}
                              <span>· {item.material}</span>
                            </div>
                          </td>
                          <td className="py-3">
                            <div className="text-[#222222]">{item.category}</div>
                            <div className="mt-0.5 font-mono-nums text-[11px] text-[#595959]">
                              ₪{item.price.toLocaleString('he-IL')} / {item.unit}
                            </div>
                          </td>
                          <td className="py-3">
                            <div className="inline-flex items-center gap-1.5 font-mono-nums font-semibold text-[#9A5B1A]">
                              <Heart className="h-3.5 w-3.5 text-[#C57B2B]" />
                              <span>{item.wishlistCount}</span>
                            </div>
                          </td>
                          <td className="py-3">
                            <div className="inline-flex items-center gap-1.5 font-mono-nums font-semibold text-[#1E6B4F]">
                              <LayoutGrid className="h-3.5 w-3.5" />
                              <span>{item.plannerCount}</span>
                            </div>
                            {item.topRoomType && (
                              <div className="mt-0.5 text-[11px] text-[#6B6A65]">
                                מוביל: {ROOM_LABELS[item.topRoomType]}
                              </div>
                            )}
                          </td>
                          <td className="py-3">
                            <div className="inline-flex items-center gap-1.5 font-mono-nums text-[#222222]">
                              <ShoppingBag className="h-3.5 w-3.5 text-[#595959]" />
                              <span>
                                {item.orderedUnits} יח׳ ({item.ordersCount} הזמנות)
                              </span>
                            </div>
                            <div className="mt-0.5 font-mono-nums text-[11px] text-[#595959]">
                              שיעור המרה: {item.conversionRatePct}%
                            </div>
                          </td>
                          <td className="py-3 pl-1 text-left">
                            <div className="flex flex-col items-end gap-1">
                              <span
                                className={`font-mono-nums font-semibold ${
                                  isOut
                                    ? 'text-[#B91C1C]'
                                    : isLow
                                      ? 'text-[#B45309]'
                                      : 'text-[#222222]'
                                }`}
                              >
                                {item.stock} במלאי
                              </span>
                              {isOut && (
                                <span className="text-[11px] font-medium text-[#B91C1C]">
                                  אזל במלאי · ביקוש פעיל
                                </span>
                              )}
                              {isLow && (
                                <span className="text-[11px] font-medium text-[#B45309]">
                                  מלאי נמוך לביקוש
                                </span>
                              )}
                              {onQuickRestock && (isOut || isLow) && (
                                <button
                                  type="button"
                                  disabled={restockingId === item.productId}
                                  onClick={() => handleQuickRestockClick(item, 10)}
                                  className="mt-1 inline-flex items-center gap-1 rounded-md border border-[#1E6B4F] bg-[#EEF7F3] px-2.5 py-1 text-[11px] font-semibold text-[#1E6B4F] transition-colors hover:bg-[#1E6B4F] hover:text-white disabled:opacity-60"
                                >
                                  <PackagePlus className="h-3 w-3" />
                                  <span>
                                    {restockingId === item.productId ? 'מעדכן...' : '+10 למלאי'}
                                  </span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Live Tenant Activity Feed */}
          <div className="rounded-xl border border-[#E6E5E0] bg-white p-5">
            <div className="flex items-center justify-between border-b border-[#EFECE6] pb-3">
              <div>
                <h4 className="text-sm font-semibold text-[#222222]">פעילות דיירים אחרונה</h4>
                <p className="text-xs text-[#595959]">
                  אירועי שמירה ב-Wishlist והצבות חדשות במתכנן החדר החכם בזמן אמת
                </p>
              </div>
              <Clock className="h-4 w-4 text-[#7A7973]" />
            </div>

            {report.recentActivity.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#6B6A65]">
                אין עדיין פעילות דיירים מתועדת עבור חנות זו.
              </div>
            ) : (
              <div className="mt-3 divide-y divide-[#F0EFEA]">
                {report.recentActivity.slice(0, 8).map((ev) => (
                  <div
                    key={ev.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${
                          ev.kind === 'planner'
                            ? 'bg-[#EEF7F3] text-[#1E6B4F]'
                            : 'bg-[#FDF5EB] text-[#C57B2B]'
                        }`}
                      >
                        {ev.kind === 'planner' ? (
                          <LayoutGrid className="h-3.5 w-3.5" />
                        ) : (
                          <Heart className="h-3.5 w-3.5" />
                        )}
                      </span>
                      <div>
                        <span className="font-semibold text-[#222222]">{ev.productName}</span>
                        {showingAllStores && (
                          <span className="mr-1.5 text-[11px] text-[#6B6A65]">
                            ({ev.storeName})
                          </span>
                        )}
                        <div className="text-[11px] text-[#595959]">{ev.detailHebrew}</div>
                      </div>
                    </div>
                    <div className="font-mono-nums text-[11px] text-[#7A7973]">
                      {formatShortHebrewDate(ev.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
};
