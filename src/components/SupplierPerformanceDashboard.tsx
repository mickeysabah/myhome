import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  BarChart3,
  CheckCircle2,
  Clock,
  Heart,
  LayoutGrid,
  PackagePlus,
  Pause,
  Play,
  RefreshCw,
  Search,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AuthUser,
  InventoryPerformanceReport,
  RoomType,
  Store,
  SupplierProductPerformance,
} from '../types';

export interface SupplierPerformanceDashboardProps {
  authUser: AuthUser;
  stores: Store[];
  fetchPerformance: (storeId?: string) => Promise<InventoryPerformanceReport>;
  onQuickRestock?: (productId: string, nextStock: number) => Promise<void>;
  refreshSignal?: number;
}

type PerformanceFilterTab = 'all' | 'stock_alert' | 'planner_hot' | 'wishlist_hot';
type PerformanceSortBy =
  | 'engagement_desc'
  | 'wishlist_desc'
  | 'planner_desc'
  | 'stock_asc'
  | 'orders_desc';
type PrimaryChartMode = 'demand' | 'stock_vs_demand';

const ROOM_LABELS: Record<RoomType, string> = {
  living: 'סלון ואירוח',
  kitchen: 'מטבח ופינת אוכל',
  bedroom: 'חדר שינה',
  bathroom: 'חדר רחצה',
};

const ROOM_COLORS: Record<RoomType, string> = {
  living: '#1E6B4F',
  kitchen: '#C57B2B',
  bedroom: '#4A7C6B',
  bathroom: '#8A867C',
};

const LIVE_POLL_INTERVAL_MS = 15000;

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

function formatClockTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('he-IL', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function truncateLabel(text: string, maxLen = 16): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
}

interface ProductChartDatum {
  productId: string;
  shortName: string;
  fullName: string;
  sku: string;
  storeName: string;
  category: string;
  price: number;
  wishlistCount: number;
  plannerCount: number;
  stock: number;
  recommendedRestockUnits: number;
  engagementScore: number;
  stockAlert: SupplierProductPerformance['stockAlert'];
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
    dataKey?: string;
    payload?: ProductChartDatum;
  }>;
  label?: string;
}

const ProductDemandTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div
      dir="rtl"
      className="min-w-[220px] rounded-xl border border-[#D8D6CF] bg-white p-3 text-right text-xs shadow-lg"
    >
      <div className="font-semibold text-[#222222]">{row.fullName}</div>
      <div className="mt-0.5 text-[11px] text-[#6B6A65]">
        {row.storeName} · {row.category} · <span className="font-mono-nums">{row.sku}</span>
      </div>
      <div className="mt-2.5 space-y-1.5 border-t border-[#EFECE6] pt-2">
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#595959]">הוספה ל-Wishlist</span>
          <strong className="font-mono-nums text-[#9A5B1A]">{row.wishlistCount}</strong>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#595959]">צפייה במתכנן החדר</span>
          <strong className="font-mono-nums text-[#1E6B4F]">{row.plannerCount}</strong>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#595959]">מלאי נוכחי</span>
          <strong
            className={`font-mono-nums ${
              row.stockAlert === 'out_of_stock_demand'
                ? 'text-[#B91C1C]'
                : row.stockAlert === 'low_stock_hot'
                  ? 'text-[#B45309]'
                  : 'text-[#222222]'
            }`}
          >
            {row.stock} יח׳
          </strong>
        </div>
        {row.recommendedRestockUnits > 0 && (
          <div className="flex items-center justify-between gap-4 border-t border-[#F2F0EB] pt-1.5 text-[11px]">
            <span className="text-[#9A3412]">המלצת השלמת מלאי</span>
            <strong className="font-mono-nums text-[#1E6B4F]">
              +{row.recommendedRestockUnits} יח׳
            </strong>
          </div>
        )}
      </div>
    </div>
  );
};

interface TrendTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
    dataKey?: string;
  }>;
  label?: string;
}

const ActivityTrendTooltip: React.FC<TrendTooltipProps> = ({ active, payload, label }) => {
  if (!active || !payload || payload.length === 0) return null;
  const wishlist = payload.find((p) => p.dataKey === 'wishlistAdds')?.value ?? 0;
  const planner = payload.find((p) => p.dataKey === 'plannerClicks')?.value ?? 0;

  return (
    <div
      dir="rtl"
      className="min-w-[170px] rounded-xl border border-[#D8D6CF] bg-white p-3 text-right text-xs shadow-lg"
    >
      <div className="font-mono-nums text-[11px] font-semibold text-[#222222]">תאריך {label}</div>
      <div className="mt-2 space-y-1">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[#595959]">צפיות במתכנן</span>
          <strong className="font-mono-nums text-[#1E6B4F]">{planner}</strong>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-[#595959]">שמירות Wishlist</span>
          <strong className="font-mono-nums text-[#9A5B1A]">{wishlist}</strong>
        </div>
      </div>
    </div>
  );
};

export const SupplierPerformanceDashboard: React.FC<SupplierPerformanceDashboardProps> = ({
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
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [livePolling, setLivePolling] = useState<boolean>(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');

  const [chartMode, setChartMode] = useState<PrimaryChartMode>('demand');
  const [focusedProductId, setFocusedProductId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<PerformanceFilterTab>('all');
  const [sortBy, setSortBy] = useState<PerformanceSortBy>('engagement_desc');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [stockDrafts, setStockDrafts] = useState<Record<string, number>>({});
  const [restockingId, setRestockingId] = useState<string | null>(null);
  const [restockNotice, setRestockNotice] = useState<string | null>(null);

  const isFirstLoadRef = useRef<boolean>(true);

  const loadReport = useCallback(
    async (silent = false) => {
      if (silent && !isFirstLoadRef.current) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const targetStore = isContractor ? selectedStoreId : authUser.storeId;
        const data = await fetchPerformance(targetStore);
        setReport(data);
        setLastSyncedAt(data.generatedAt || new Date().toISOString());
        isFirstLoadRef.current = false;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'שגיאה בטעינת דשבורד ביצועי הספק');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [authUser.storeId, fetchPerformance, isContractor, selectedStoreId]
  );

  // Initial load + reload when store scope or external signal changes
  useEffect(() => {
    void loadReport(false);
  }, [loadReport, refreshSignal]);

  // Real-time auto-polling every 15s when live mode is active
  useEffect(() => {
    if (!livePolling) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadReport(true);
      }
    }, LIVE_POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [livePolling, loadReport]);

  const topChartData: ProductChartDatum[] = useMemo(() => {
    if (!report) return [];
    return [...report.items]
      .sort((a, b) => b.engagementScore - a.engagementScore || b.plannerCount - a.plannerCount)
      .slice(0, 8)
      .map((item) => ({
        productId: item.productId,
        shortName: truncateLabel(item.name, 14),
        fullName: item.name,
        sku: item.sku,
        storeName: item.storeName,
        category: item.category,
        price: item.price,
        wishlistCount: item.wishlistCount,
        plannerCount: item.plannerCount,
        stock: item.stock,
        recommendedRestockUnits: item.recommendedRestockUnits ?? 0,
        engagementScore: item.engagementScore,
        stockAlert: item.stockAlert,
      }));
  }, [report]);

  const trendData = useMemo(() => {
    if (!report) return [];
    if (report.activityTrend && report.activityTrend.length > 0) {
      return report.activityTrend;
    }
    return [
      {
        dateKey: new Date().toISOString().slice(0, 10),
        labelHebrew: 'היום',
        wishlistAdds: report.totalWishlistAdds,
        plannerClicks: report.totalPlannerPlacements,
        totalActions: report.totalWishlistAdds + report.totalPlannerPlacements,
      },
    ];
  }, [report]);

  const roomPieData = useMemo(() => {
    if (!report) return [];
    return report.roomBreakdown
      .map((r) => ({
        ...r,
        color: ROOM_COLORS[r.roomType] ?? '#1E6B4F',
      }))
      .filter((r) => r.count > 0);
  }, [report]);

  const totalRoomPlacements = useMemo(() => {
    if (!report) return 0;
    return report.roomBreakdown.reduce((sum, r) => sum + r.count, 0);
  }, [report]);

  const categoryChartData = useMemo(() => {
    if (!report) return [];
    return report.categoryBreakdown.slice(0, 6).map((c) => ({
      category: truncateLabel(c.category, 14),
      fullCategory: c.category,
      wishlistCount: c.wishlistCount,
      plannerCount: c.plannerCount,
      productCount: c.productCount,
    }));
  }, [report]);

  const filteredItems = useMemo(() => {
    if (!report) return [];
    const q = searchQuery.trim().toLowerCase();

    const filtered = report.items.filter((item) => {
      if (focusedProductId && item.productId !== focusedProductId) return false;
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
  }, [report, activeTab, searchQuery, sortBy, focusedProductId]);

  async function handleStockUpdate(item: SupplierProductPerformance, nextStock: number) {
    if (!onQuickRestock) return;
    const sanitized = Math.max(0, Math.round(nextStock));
    setRestockingId(item.productId);
    setRestockNotice(null);
    try {
      await onQuickRestock(item.productId, sanitized);
      setStockDrafts((prev) => {
        const copy = { ...prev };
        delete copy[item.productId];
        return copy;
      });
      const diff = sanitized - item.stock;
      setRestockNotice(
        `המלאי עבור "${item.name}" עודכן ל-${sanitized} ${item.unit}${
          diff > 0 ? ` (+${diff})` : ''
        }. הגרפים התעדכנו בזמן אמת.`
      );
      await loadReport(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בעדכון המלאי');
    } finally {
      setRestockingId(null);
    }
  }

  const topProduct = report?.items[0] ?? null;
  const showingAllStores = isContractor && selectedStoreId === 'all';
  const totalRecommendedUnits = useMemo(() => {
    if (!report) return 0;
    return report.items.reduce((sum, item) => sum + (item.recommendedRestockUnits ?? 0), 0);
  }, [report]);

  return (
    <section
      id="supplier-performance-dashboard"
      aria-label="דשבורד ביצועי ספק בזמן אמת"
      className="mt-4 space-y-6"
    >
      {/* Top Control Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E3E2DD] bg-white px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EEF7F3] text-[#1E6B4F]">
            <BarChart3 className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#222222]">
              דשבורד ביצועי ספק ואופטימיזציית מלאי
              {report ? ` · ${report.scopeStoreName}` : ''}
            </h3>
            <p className="mt-0.5 text-xs text-[#595959]">
              גרפים בזמן אמת של שמירות ב-Wishlist והצבות במתכנן החדר החכם ·{' '}
              <span className="font-mono-nums text-[#7A7973]">
                {lastSyncedAt ? `עודכן ${formatClockTime(lastSyncedAt)}` : 'טוען נתונים...'}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isContractor && (
            <select
              value={selectedStoreId}
              onChange={(e) => {
                setSelectedStoreId(e.target.value);
                setFocusedProductId(null);
              }}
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
            onClick={() => setLivePolling((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              livePolling
                ? 'border-[#1E6B4F] bg-[#EEF7F3] text-[#1E6B4F]'
                : 'border-[#DCDAD3] bg-white text-[#595959] hover:border-[#222222]'
            }`}
          >
            {livePolling ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{livePolling ? 'עדכון חי (15 שנ׳)' : 'עדכון אוטומטי מושהה'}</span>
          </button>

          <button
            type="button"
            onClick={() => void loadReport(true)}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-medium text-[#222222] whitespace-nowrap transition-colors hover:border-[#1E6B4F] hover:text-[#1E6B4F] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading || refreshing ? 'animate-spin' : ''}`} />
            <span>{loading || refreshing ? 'מרענן...' : 'רענן עכשיו'}</span>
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
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="h-24 animate-pulse rounded-xl border border-[#E6E5E0] bg-white p-4"
              />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="h-80 animate-pulse rounded-xl border border-[#E6E5E0] bg-white lg:col-span-7" />
            <div className="h-80 animate-pulse rounded-xl border border-[#E6E5E0] bg-white lg:col-span-5" />
          </div>
        </div>
      ) : report ? (
        <>
          {/* 4-Column KPI Strip */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[#E6E5E0] bg-white p-4">
              <div className="flex items-center justify-between text-xs text-[#595959]">
                <span>הוספות ל-Wishlist (Ideabook)</span>
                <Heart className="h-4 w-4 text-[#C57B2B]" />
              </div>
              <div className="mt-2 font-mono-nums text-2xl font-semibold text-[#222222]">
                {report.totalWishlistAdds.toLocaleString('he-IL')}
              </div>
              <div className="mt-1 text-[11px] text-[#6B6A65]">
                פריטים בודדים ומוצרים בסטים שמורים
              </div>
            </div>

            <div className="rounded-xl border border-[#E6E5E0] bg-white p-4">
              <div className="flex items-center justify-between text-xs text-[#595959]">
                <span>צפיות והצבות במתכנן החדר</span>
                <LayoutGrid className="h-4 w-4 text-[#1E6B4F]" />
              </div>
              <div className="mt-2 font-mono-nums text-2xl font-semibold text-[#222222]">
                {report.totalPlannerPlacements.toLocaleString('he-IL')}
              </div>
              <div className="mt-1 text-[11px] text-[#6B6A65]">
                לחיצות ״צפה במתכנן״ וגרירות לתוכנית דירה
              </div>
            </div>

            <div className="rounded-xl border border-[#E6E5E0] bg-white p-4">
              <div className="flex items-center justify-between text-xs text-[#595959]">
                <span>המוצר המוביל בעניין דיירים</span>
                <TrendingUp className="h-4 w-4 text-[#1E6B4F]" />
              </div>
              <div
                className="mt-2 truncate text-sm font-semibold text-[#222222]"
                title={topProduct?.name}
              >
                {topProduct ? topProduct.name : 'אין עדיין נתונים'}
              </div>
              <div className="mt-1.5 flex items-center gap-2 font-mono-nums text-[11px] text-[#595959]">
                {topProduct ? (
                  <>
                    <span className="text-[#9A5B1A]">{topProduct.wishlistCount} Wishlist</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#1E6B4F]">{topProduct.plannerCount} מתכנן</span>
                  </>
                ) : (
                  <span>ממתין לפעילות דיירים</span>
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
                <span>התראות אופטימיזציית מלאי</span>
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
                  ? `מומלץ להוסיף כ-${totalRecommendedUnits} יח׳ לפריטים חמים`
                  : 'רמות המלאי תואמות את הביקוש הפעיל'}
              </div>
            </div>
          </div>

          {/* Primary Recharts Row: Product Demand Comparison + Real-Time Activity Trend */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Recharts BarChart / ComposedChart: Top Products Wishlist vs Room Planner vs Stock */}
            <div className="rounded-xl border border-[#E6E5E0] bg-white p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFECE6] pb-3.5">
                <div>
                  <h4 className="text-sm font-semibold text-[#222222]">
                    המוצרים המובילים: Wishlist מול צפיות במתכנן החדר
                  </h4>
                  <p className="mt-0.5 text-xs text-[#595959]">
                    לחץ על עמודה לסינון המוצר בטבלת אופטימיזציית המלאי למטה
                  </p>
                </div>

                {/* Segmented Mode Switch */}
                <div className="inline-flex items-center rounded-lg border border-[#E2E0D9] bg-[#FAF9F7] p-0.5">
                  <button
                    type="button"
                    onClick={() => setChartMode('demand')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                      chartMode === 'demand'
                        ? 'bg-white text-[#222222] shadow-2xs'
                        : 'text-[#595959] hover:text-[#222222]'
                    }`}
                  >
                    ביקוש דיירים
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMode('stock_vs_demand')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                      chartMode === 'stock_vs_demand'
                        ? 'bg-white text-[#222222] shadow-2xs'
                        : 'text-[#595959] hover:text-[#222222]'
                    }`}
                  >
                    ביקוש מול מלאי
                  </button>
                </div>
              </div>

              {/* Clean inline chart legend (zero pills) */}
              <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] text-[#4A4A46]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[#1E6B4F]" />
                  <span>צפיות במתכנן החדר</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[#C57B2B]" />
                  <span>הוספות ל-Wishlist</span>
                </span>
                {chartMode === 'stock_vs_demand' && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-3.5 bg-[#222222]" />
                    <span>מלאי נוכחי בחנות</span>
                  </span>
                )}
              </div>

              {topChartData.length === 0 ? (
                <div className="flex h-64 items-center justify-center text-xs text-[#6B6A65]">
                  לא נמצאו מוצרים בחנות שנבחרה.
                </div>
              ) : (
                <div dir="ltr" className="mt-3 h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    {chartMode === 'demand' ? (
                      <BarChart
                        data={topChartData}
                        margin={{ top: 10, right: 10, left: -12, bottom: 28 }}
                        onClick={(state) => {
                          const clickedId = (
                            state as {
                              activePayload?: Array<{ payload?: ProductChartDatum }>;
                            }
                          )?.activePayload?.[0]?.payload?.productId;
                          if (clickedId) {
                            setFocusedProductId((prev) => (prev === clickedId ? null : clickedId));
                          }
                        }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#EFECE6" vertical={false} />
                        <XAxis
                          dataKey="shortName"
                          tick={{ fontSize: 11, fill: '#595959' }}
                          tickLine={false}
                          axisLine={{ stroke: '#E6E5E0' }}
                          interval={0}
                          angle={-16}
                          textAnchor="end"
                          height={46}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: '#6B6A65' }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip content={<ProductDemandTooltip />} cursor={{ fill: '#FAF9F7' }} />
                        <Bar
                          dataKey="plannerCount"
                          name="צפיות במתכנן"
                          fill="#1E6B4F"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={24}
                          className="cursor-pointer"
                        />
                        <Bar
                          dataKey="wishlistCount"
                          name="הוספות ל-Wishlist"
                          fill="#C57B2B"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={24}
                          className="cursor-pointer"
                        />
                      </BarChart>
                    ) : (
                      <ComposedChart
                        data={topChartData}
                        margin={{ top: 10, right: 12, left: -12, bottom: 28 }}
                        onClick={(state) => {
                          const clickedId = (
                            state as {
                              activePayload?: Array<{ payload?: ProductChartDatum }>;
                            }
                          )?.activePayload?.[0]?.payload?.productId;
                          if (clickedId) {
                            setFocusedProductId((prev) => (prev === clickedId ? null : clickedId));
                          }
                        }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#EFECE6" vertical={false} />
                        <XAxis
                          dataKey="shortName"
                          tick={{ fontSize: 11, fill: '#595959' }}
                          tickLine={false}
                          axisLine={{ stroke: '#E6E5E0' }}
                          interval={0}
                          angle={-16}
                          textAnchor="end"
                          height={46}
                        />
                        <YAxis
                          yAxisId="demand"
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: '#6B6A65' }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <YAxis
                          yAxisId="stock"
                          orientation="right"
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: '#222222' }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip content={<ProductDemandTooltip />} cursor={{ fill: '#FAF9F7' }} />
                        <Bar
                          yAxisId="demand"
                          dataKey="plannerCount"
                          stackId="interest"
                          name="צפיות במתכנן"
                          fill="#1E6B4F"
                          maxBarSize={28}
                          className="cursor-pointer"
                        />
                        <Bar
                          yAxisId="demand"
                          dataKey="wishlistCount"
                          stackId="interest"
                          name="הוספות ל-Wishlist"
                          fill="#C57B2B"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={28}
                          className="cursor-pointer"
                        />
                        <Line
                          yAxisId="stock"
                          type="monotone"
                          dataKey="stock"
                          name="מלאי נוכחי"
                          stroke="#222222"
                          strokeWidth={2}
                          dot={{ r: 3.5, fill: '#FFFFFF', stroke: '#222222', strokeWidth: 2 }}
                          activeDot={{ r: 5, fill: '#1E6B4F' }}
                        />
                      </ComposedChart>
                    )}
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Recharts AreaChart: Real-Time Activity Timeline */}
            <div className="rounded-xl border border-[#E6E5E0] bg-white p-5 lg:col-span-5">
              <div className="border-b border-[#EFECE6] pb-3.5">
                <h4 className="text-sm font-semibold text-[#222222]">
                  מגמת עניין דיירים לאורך זמן
                </h4>
                <p className="mt-0.5 text-xs text-[#595959]">
                  קצב פעולות Wishlist והצבות במתכנן לפי ימים
                </p>
              </div>

              <div className="mt-3 flex items-center gap-4 text-[11px] text-[#4A4A46]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[#1E6B4F]" />
                  <span>מתכנן החדר</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[#C57B2B]" />
                  <span>Wishlist</span>
                </span>
              </div>

              <div dir="ltr" className="mt-3 h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={trendData}
                    margin={{ top: 10, right: 12, left: -16, bottom: 12 }}
                  >
                    <defs>
                      <linearGradient id="plannerAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#1E6B4F" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#1E6B4F" stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="wishlistAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#C57B2B" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#C57B2B" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EFECE6" vertical={false} />
                    <XAxis
                      dataKey="labelHebrew"
                      tick={{ fontSize: 11, fill: '#595959' }}
                      tickLine={false}
                      axisLine={{ stroke: '#E6E5E0' }}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#6B6A65' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip content={<ActivityTrendTooltip />} />
                    <Area
                      type="monotone"
                      dataKey="plannerClicks"
                      name="צפיות במתכנן"
                      stroke="#1E6B4F"
                      strokeWidth={2}
                      fill="url(#plannerAreaGrad)"
                      activeDot={{ r: 4 }}
                    />
                    <Area
                      type="monotone"
                      dataKey="wishlistAdds"
                      name="הוספות ל-Wishlist"
                      stroke="#C57B2B"
                      strokeWidth={2}
                      fill="url(#wishlistAreaGrad)"
                      activeDot={{ r: 4 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Secondary Analytics Row: Room Breakdown Donut + Category Demand BarChart */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Recharts PieChart (Donut): Room Planner Spaces */}
            <div className="rounded-xl border border-[#E6E5E0] bg-white p-5 lg:col-span-5">
              <div className="border-b border-[#EFECE6] pb-3">
                <h4 className="text-sm font-semibold text-[#222222]">
                  פילוח חללים במתכנן החדר החכם
                </h4>
                <p className="mt-0.5 text-xs text-[#595959]">
                  באילו חדרים דיירים בודקים את מוצרי החנות
                </p>
              </div>

              {roomPieData.length === 0 ? (
                <div className="flex h-52 items-center justify-center text-xs text-[#6B6A65]">
                  אין עדיין הצבות במתכנן החדר לחנות זו.
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
                  <div dir="ltr" className="h-48 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={roomPieData}
                          dataKey="count"
                          nameKey="labelHebrew"
                          cx="50%"
                          cy="50%"
                          innerRadius={44}
                          outerRadius={72}
                          paddingAngle={2}
                        >
                          {roomPieData.map((entry) => (
                            <Cell key={entry.roomType} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(value: unknown, name: unknown) => [
                            `${String(value ?? 0)} הצבות`,
                            String(name ?? ''),
                          ]}
                          contentStyle={{
                            borderRadius: '10px',
                            border: '1px solid #D8D6CF',
                            fontSize: '12px',
                            direction: 'rtl',
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="space-y-2.5">
                    {report.roomBreakdown.map((room) => {
                      const share =
                        totalRoomPlacements > 0
                          ? Math.round((room.count / totalRoomPlacements) * 100)
                          : 0;
                      return (
                        <div
                          key={room.roomType}
                          className="flex items-center justify-between border-b border-[#F3F2EE] pb-2 text-xs last:border-b-0 last:pb-0"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-xs"
                              style={{ backgroundColor: ROOM_COLORS[room.roomType] }}
                            />
                            <span className="font-medium text-[#222222]">{room.labelHebrew}</span>
                          </div>
                          <span className="font-mono-nums text-[11px] text-[#595959]">
                            {room.count} ({share}%)
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Recharts Horizontal BarChart: Category Demand */}
            <div className="rounded-xl border border-[#E6E5E0] bg-white p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE6] pb-3">
                <div>
                  <h4 className="text-sm font-semibold text-[#222222]">
                    עניין דיירים לפי קטגוריית מוצרים
                  </h4>
                  <p className="mt-0.5 text-xs text-[#595959]">
                    {report.totalProducts} מוצרים פעילים ·{' '}
                    <span className="font-mono-nums">{report.totalOrderedUnits}</span> יחידות הוזמנו
                  </p>
                </div>
              </div>

              {categoryChartData.length === 0 ? (
                <div className="flex h-52 items-center justify-center text-xs text-[#6B6A65]">
                  אין קטגוריות להצגה.
                </div>
              ) : (
                <div dir="ltr" className="mt-3 h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={categoryChartData}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#EFECE6" horizontal={false} />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#6B6A65' }}
                        tickLine={false}
                        axisLine={{ stroke: '#E6E5E0' }}
                      />
                      <YAxis
                        type="category"
                        dataKey="category"
                        width={96}
                        tick={{ fontSize: 11, fill: '#222222' }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          borderRadius: '10px',
                          border: '1px solid #D8D6CF',
                          fontSize: '12px',
                          direction: 'rtl',
                        }}
                      />
                      <Bar
                        dataKey="plannerCount"
                        name="צפיות במתכנן"
                        fill="#1E6B4F"
                        radius={[0, 4, 4, 0]}
                        barSize={12}
                      />
                      <Bar
                        dataKey="wishlistCount"
                        name="הוספות ל-Wishlist"
                        fill="#C57B2B"
                        radius={[0, 4, 4, 0]}
                        barSize={12}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Stock Optimization & Product Demand Table */}
          <div className="rounded-xl border border-[#E6E5E0] bg-white p-5">
            <div className="flex flex-col justify-between gap-3 border-b border-[#EFECE6] pb-4 md:flex-row md:items-center">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `הכל (${report.items.length})` },
                    {
                      id: 'stock_alert',
                      label: `דרוש חידוש מלאי (${report.stockAlertCount})`,
                    },
                    {
                      id: 'planner_hot',
                      label: `במתכנן החדר (${report.items.filter((i) => i.plannerCount > 0).length})`,
                    },
                    {
                      id: 'wishlist_hot',
                      label: `ב-Wishlist (${report.items.filter((i) => i.wishlistCount > 0).length})`,
                    },
                  ] as Array<{ id: PerformanceFilterTab; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      setFocusedProductId(null);
                    }}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                      activeTab === tab.id && !focusedProductId
                        ? 'border-[#1E6B4F] bg-[#1E6B4F] text-white'
                        : 'border-[#E0DFDA] bg-[#FAF9F7] text-[#333333] hover:border-[#1E6B4F]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}

                {focusedProductId && (
                  <button
                    type="button"
                    onClick={() => setFocusedProductId(null)}
                    className="rounded-lg border border-[#C57B2B] bg-[#FFFBF5] px-3 py-1.5 text-xs font-medium text-[#9A5B1A] whitespace-nowrap hover:bg-[#FDF3E3]"
                  >
                    מסונן מהגרף · הצג הכל
                  </button>
                )}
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
                    aria-label="מיון טבלת ביצועי ספק"
                    className="bg-transparent text-xs font-medium text-[#222222] outline-none"
                  >
                    <option value="engagement_desc">מיון: עניין דיירים כולל</option>
                    <option value="wishlist_desc">מיון: הכי הרבה ב-Wishlist</option>
                    <option value="planner_desc">מיון: הכי הרבה במתכנן החדר</option>
                    <option value="stock_asc">מיון: מלאי נמוך קודם</option>
                    <option value="orders_desc">מיון: הזמנות בפועל</option>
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
                <table className="w-full min-w-[820px] border-collapse text-right text-xs">
                  <thead>
                    <tr className="border-b border-[#E6E5E0] text-[#595959]">
                      <th className="py-2.5 pr-1 font-medium">מוצר ומק״ט</th>
                      <th className="py-2.5 font-medium">קטגוריה ומחיר</th>
                      <th className="py-2.5 font-medium">Wishlist</th>
                      <th className="py-2.5 font-medium">מתכנן החדר</th>
                      <th className="py-2.5 font-medium">הזמנות והמרה</th>
                      <th className="py-2.5 pl-1 font-medium text-left">אופטימיזציית מלאי</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EFEA]">
                    {filteredItems.map((item) => {
                      const isOut = item.stockAlert === 'out_of_stock_demand';
                      const isLow = item.stockAlert === 'low_stock_hot';
                      const draftVal = stockDrafts[item.productId] ?? item.stock;
                      const isDirty = draftVal !== item.stock;
                      const recDelta =
                        item.recommendedRestockUnits && item.recommendedRestockUnits > 0
                          ? item.recommendedRestockUnits
                          : 10;

                      return (
                        <tr key={item.productId} className="hover:bg-[#FAF9F7]">
                          <td className="py-3 pr-1">
                            <div className="font-semibold text-[#222222]">{item.name}</div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#6B6A65]">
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
                                {item.orderedUnits} יח׳ ({item.ordersCount})
                              </span>
                            </div>
                            <div className="mt-0.5 font-mono-nums text-[11px] text-[#595959]">
                              המרה: {item.conversionRatePct}%
                            </div>
                          </td>
                          <td className="py-3 pl-1 text-left">
                            <div className="flex flex-col items-end gap-1.5">
                              <div className="flex items-center gap-1.5">
                                {onQuickRestock ? (
                                  <>
                                    <input
                                      type="number"
                                      min={0}
                                      max={9999}
                                      aria-label={`עדכן מלאי עבור ${item.name}`}
                                      value={draftVal}
                                      onChange={(e) =>
                                        setStockDrafts((prev) => ({
                                          ...prev,
                                          [item.productId]: Math.max(0, Number(e.target.value) || 0),
                                        }))
                                      }
                                      className="w-16 rounded-md border border-[#DCDAD3] bg-white px-2 py-1 text-center font-mono-nums text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                                    />
                                    {isDirty && (
                                      <button
                                        type="button"
                                        disabled={restockingId === item.productId}
                                        onClick={() => void handleStockUpdate(item, draftVal)}
                                        className="rounded-md bg-[#1E6B4F] px-2.5 py-1 text-[11px] font-medium text-white whitespace-nowrap hover:bg-[#16533D] disabled:opacity-60"
                                      >
                                        {restockingId === item.productId ? 'שומר...' : 'שמור'}
                                      </button>
                                    )}
                                    {(isOut || isLow || item.recommendedRestockUnits > 0) &&
                                      !isDirty && (
                                        <button
                                          type="button"
                                          disabled={restockingId === item.productId}
                                          onClick={() =>
                                            void handleStockUpdate(item, item.stock + recDelta)
                                          }
                                          className="inline-flex items-center gap-1 rounded-md border border-[#1E6B4F] bg-[#EEF7F3] px-2.5 py-1 text-[11px] font-semibold text-[#1E6B4F] whitespace-nowrap transition-colors hover:bg-[#1E6B4F] hover:text-white disabled:opacity-60"
                                        >
                                          <PackagePlus className="h-3 w-3" />
                                          <span>
                                            {restockingId === item.productId
                                              ? 'מעדכן...'
                                              : `+${recDelta} למלאי`}
                                          </span>
                                        </button>
                                      )}
                                  </>
                                ) : (
                                  <span className="font-mono-nums font-semibold text-[#222222]">
                                    {item.stock} במלאי
                                  </span>
                                )}
                              </div>

                              <div
                                className={`text-[11px] ${
                                  isOut
                                    ? 'font-medium text-[#B91C1C]'
                                    : isLow
                                      ? 'font-medium text-[#B45309]'
                                      : 'text-[#6B6A65]'
                                }`}
                              >
                                {isOut
                                  ? 'אזל במלאי · ביקוש פעיל'
                                  : isLow
                                    ? 'מלאי נמוך ביחס לעניין'
                                    : `מלאי תקין (${item.stock} ${item.unit})`}
                              </div>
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

          {/* Real-Time Tenant Interaction Stream */}
          <div className="rounded-xl border border-[#E6E5E0] bg-white p-5">
            <div className="flex items-center justify-between border-b border-[#EFECE6] pb-3">
              <div>
                <h4 className="text-sm font-semibold text-[#222222]">
                  זרם פעילות דיירים בזמן אמת
                </h4>
                <p className="mt-0.5 text-xs text-[#595959]">
                  אירועי ״הוספה ל-Wishlist״ ו״צפייה במתכנן החדר״ האחרונים
                </p>
              </div>
              <Clock className="h-4 w-4 text-[#7A7973]" />
            </div>

            {report.recentActivity.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#6B6A65]">
                אין עדיין פעילות דיירים מתועדת עבור חנות זו.
              </div>
            ) : (
              <div className="mt-2 divide-y divide-[#F0EFEA]">
                {report.recentActivity.slice(0, 10).map((ev) => (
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
                            · {ev.storeName}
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
    </section>
  );
};
