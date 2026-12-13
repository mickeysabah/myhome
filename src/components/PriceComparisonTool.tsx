import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ExternalLink,
  Globe,
  Scale,
  Search,
  ShoppingBag,
  TrendingDown,
} from 'lucide-react';
import type { Apartment, Product, ProjectMode, SearchGroundedInsight, Store } from '../types';

export interface ComparisonGroupSummary {
  groupId: string;
  label: string;
  category: string;
  unit: string;
  offers: Product[];
  minPrice: number;
  maxPrice: number;
}

interface PriceComparisonToolProps {
  products: Product[];
  stores: Store[];
  projectMode: ProjectMode;
  activeApartment: Apartment;
  focusedGroupId: string | null;
  onClearFocus: () => void;
  onBuyOffer: (product: Product, suggestedQty: number) => void;
}

export const PriceComparisonTool: React.FC<PriceComparisonToolProps> = ({
  products,
  stores,
  projectMode,
  activeApartment,
  focusedGroupId,
  onClearFocus,
  onBuyOffer,
}) => {
  const comparisonGroups = useMemo<ComparisonGroupSummary[]>(() => {
    const byGroup = new Map<string, Product[]>();
    for (const p of products) {
      if (!p.comparisonGroup) continue;
      if (!p.suitableFor.includes(projectMode)) continue;
      const list = byGroup.get(p.comparisonGroup) ?? [];
      list.push(p);
      byGroup.set(p.comparisonGroup, list);
    }

    const groups: ComparisonGroupSummary[] = [];
    byGroup.forEach((offers, groupId) => {
      if (offers.length < 2) return;
      const sorted = [...offers].sort((a, b) => a.price - b.price);
      const minPrice = sorted[0].price;
      const maxPrice = sorted[sorted.length - 1].price;
      groups.push({
        groupId,
        label: sorted[0].comparisonLabel ?? sorted[0].name,
        category: sorted[0].category,
        unit: sorted[0].unit,
        offers: sorted,
        minPrice,
        maxPrice,
      });
    });

    return groups;
  }, [products, projectMode]);

  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [chosenOffers, setChosenOffers] = useState<Record<string, string>>({});

  // Live Google Search Grounding market price verification
  const [customMarketQuery, setCustomMarketQuery] = useState<string>('');
  const [marketInsight, setMarketInsight] = useState<SearchGroundedInsight | null>(null);
  const [marketInsightLabel, setMarketInsightLabel] = useState<string>('');
  const [loadingMarket, setLoadingMarket] = useState<boolean>(false);
  const [marketError, setMarketError] = useState<string | null>(null);

  useEffect(() => {
    if (focusedGroupId && comparisonGroups.some((g) => g.groupId === focusedGroupId)) {
      setSelectedGroupId(focusedGroupId);
      onClearFocus();
    } else if (
      comparisonGroups.length > 0 &&
      !comparisonGroups.some((g) => g.groupId === selectedGroupId)
    ) {
      setSelectedGroupId(comparisonGroups[0].groupId);
    }
  }, [focusedGroupId, comparisonGroups, selectedGroupId, onClearFocus]);

  // Initialize default quantities and cheapest supplier choice for cumulative savings tracker
  useEffect(() => {
    setQuantities((prev) => {
      const next = { ...prev };
      for (const g of comparisonGroups) {
        if (next[g.groupId] === undefined) {
          if (g.unit === 'מ"ר') {
            next[g.groupId] = g.category === 'מטבח ונגרות' ? 8 : Math.max(20, Math.round(activeApartment.areaSqm * 0.55));
          } else {
            next[g.groupId] = 1;
          }
        }
      }
      return next;
    });

    setChosenOffers((prev) => {
      const next = { ...prev };
      for (const g of comparisonGroups) {
        if (!next[g.groupId] || !g.offers.some((o) => o.id === next[g.groupId])) {
          const cheapestInStock = g.offers.find((o) => o.stock > 0) ?? g.offers[0];
          next[g.groupId] = cheapestInStock.id;
        }
      }
      return next;
    });
  }, [comparisonGroups, activeApartment.areaSqm]);

  const activeGroup = useMemo(
    () => comparisonGroups.find((g) => g.groupId === selectedGroupId) ?? comparisonGroups[0] ?? null,
    [comparisonGroups, selectedGroupId]
  );

  // Cumulative savings metrics across all multi-supplier items
  const savingsMetrics = useMemo(() => {
    let totalBaselineCost = 0;
    let totalChosenCost = 0;
    let maxPotentialSavings = 0;
    let optimizedCount = 0;

    for (const g of comparisonGroups) {
      const qty = quantities[g.groupId] ?? 1;
      const chosenId = chosenOffers[g.groupId];
      const chosen = g.offers.find((o) => o.id === chosenId) ?? g.offers[0];
      const baseline = g.maxPrice * qty;
      const current = chosen.price * qty;
      totalBaselineCost += baseline;
      totalChosenCost += current;
      maxPotentialSavings += (g.maxPrice - g.minPrice) * qty;
      if (chosen.price < g.maxPrice) optimizedCount += 1;
    }

    const cumulativeSavings = Math.max(0, totalBaselineCost - totalChosenCost);
    const savingsRatio =
      maxPotentialSavings > 0
        ? Math.min(100, Math.round((cumulativeSavings / maxPotentialSavings) * 100))
        : 0;
    const baselineDiscountPct =
      totalBaselineCost > 0 ? Math.round((cumulativeSavings / totalBaselineCost) * 100) : 0;

    return {
      totalBaselineCost,
      totalChosenCost,
      cumulativeSavings,
      maxPotentialSavings,
      savingsRatio,
      baselineDiscountPct,
      optimizedCount,
    };
  }, [comparisonGroups, quantities, chosenOffers]);

  if (comparisonGroups.length === 0 || !activeGroup) return null;

  const activeQty = quantities[activeGroup.groupId] ?? 1;
  const activeChosenId = chosenOffers[activeGroup.groupId];

  async function handleCheckLiveMarketPrice(overrideQuery?: string) {
    if (!activeGroup) return;
    const queryToRun = (overrideQuery ?? customMarketQuery).trim() || activeGroup.label;
    setLoadingMarket(true);
    setMarketError(null);
    setMarketInsightLabel(queryToRun);
    try {
      const mallRangeContext =
        queryToRun === activeGroup.label
          ? `מחיר בקניון myhome: ₪${activeGroup.minPrice.toLocaleString('he-IL')} עד ₪${activeGroup.maxPrice.toLocaleString('he-IL')} ל${activeGroup.unit} (${activeGroup.offers.length} ספקים, קטגוריה: ${activeGroup.category}).`
          : `בדיקת מחיר שוק לדירה בישראל (${activeApartment.title}).`;

      const res = await fetch('/api/search-grounding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'market_price',
          query: queryToRun,
          contextHebrew: mallRangeContext,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? 'שגיאה בבדיקת מחירי השוק ב-Google Search.');
      }
      setMarketInsight(data.insight);
    } catch (err) {
      setMarketError(err instanceof Error ? err.message : 'שגיאה בשליפת מחירי שוק עדכניים.');
    } finally {
      setLoadingMarket(false);
    }
  }

  return (
    <div
      id="price-comparison-tool"
      className="mt-8 rounded-xl border border-[#C6D5D8] bg-white p-6 shadow-xs"
    >
      {/* Header & Cumulative Savings Meter */}
      <div className="grid grid-cols-1 gap-6 border-b border-[#E5EAEB] pb-6 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-6">
          <div className="flex items-center gap-2 text-xs font-medium text-[#1E6B4F]">
            <Scale className="h-4 w-4" />
            <span>כלי השוואת מחירים בין ספקי הקניון</span>
          </div>
          <h3 className="font-display mt-1 text-xl font-medium text-[#222222] sm:text-2xl">
            השוואת אותו פריט בין חנויות הקניון
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#595959]">
            איתור הצעות מקבילות לאותו מוצר אצל ספקים שונים עבור {activeApartment.title} ומדידת החיסכון המצטבר בתקציב הדירה.
          </p>
        </div>

        {/* Cumulative Savings Indicator (מחוון חיסכון מצטבר) */}
        <div className="rounded-xl border border-[#B7D6C4] bg-[#EEF6F1] p-4 lg:col-span-6">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div className="flex items-center gap-2">
              <TrendingDown className="h-4 w-4 text-[#2D6A4F]" />
              <span className="text-xs font-semibold text-[#1E4D36]">
                מחוון חיסכון מצטבר ({savingsMetrics.optimizedCount} מתוך {comparisonGroups.length} פריטים מותאמים)
              </span>
            </div>
            <div className="font-mono-nums text-2xl font-bold text-[#2D6A4F]">
              ₪{savingsMetrics.cumulativeSavings.toLocaleString('he-IL')}
            </div>
          </div>

          <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[#D3E6DB]">
            <div
              className="h-full rounded-full bg-[#2D6A4F] transition-all duration-300"
              style={{ width: `${savingsMetrics.savingsRatio}%` }}
            />
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#355E4B]">
            <span>
              חיסכון של <strong className="font-mono-nums">{savingsMetrics.baselineDiscountPct}%</strong> לעומת
              הצעות הספק היקרות (₪{savingsMetrics.totalBaselineCost.toLocaleString('he-IL')})
            </span>
            <span className="font-mono-nums">
              פוטנציאל מרבי בקניון: ₪{savingsMetrics.maxPotentialSavings.toLocaleString('he-IL')}
            </span>
          </div>
        </div>
      </div>

      {/* Item Group Selector Tabs */}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {comparisonGroups.map((group) => {
          const qty = quantities[group.groupId] ?? 1;
          const maxSaving = (group.maxPrice - group.minPrice) * qty;
          const isSelected = group.groupId === activeGroup.groupId;

          return (
            <button
              key={group.groupId}
              type="button"
              onClick={() => setSelectedGroupId(group.groupId)}
              className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium whitespace-nowrap transition-all ${
                isSelected
                  ? 'border-[#1E6B4F] bg-[#1E6B4F] text-white shadow-xs'
                  : 'border-[#DCDAD3] bg-[#F7FBF9] text-[#333333] hover:border-[#1E6B4F]'
              }`}
            >
              <span>{group.label}</span>
              <span
                className={`font-mono-nums text-[11px] ${
                  isSelected ? 'text-[#CBE4E9]' : 'text-[#2D6A4F]'
                }`}
              >
                (חיסכון עד ₪{maxSaving.toLocaleString('he-IL')})
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected Comparison Controls & Supplier Table */}
      <div className="mt-5 overflow-hidden rounded-xl border border-[#E2E8EA] bg-[#FAFBFB]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E8EA] px-4 py-3">
          <div>
            <div className="text-sm font-semibold text-[#222222]">{activeGroup.label}</div>
            <div className="text-xs text-[#595959]">
              נמצאו {activeGroup.offers.length} הצעות מספקים שונים · טווח מחירים:{' '}
              <span className="font-mono-nums">
                ₪{activeGroup.minPrice.toLocaleString('he-IL')} – ₪{activeGroup.maxPrice.toLocaleString('he-IL')}
              </span>{' '}
              ל{activeGroup.unit}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <label className="text-xs text-[#595959]" htmlFor="compare-qty-input">
              כמות לחישוב בדירה ({activeGroup.unit}):
            </label>
            <input
              id="compare-qty-input"
              type="number"
              min={1}
              max={500}
              value={activeQty}
              onChange={(e) => {
                const val = Math.max(1, Number(e.target.value) || 1);
                setQuantities((prev) => ({ ...prev, [activeGroup.groupId]: val }));
              }}
              className="w-20 rounded-lg border border-[#D4D2CB] bg-white px-2.5 py-1.5 font-mono-nums text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
            />
          </div>
        </div>

        <div className="divide-y divide-[#E5EAEB] bg-white">
          {activeGroup.offers.map((offer, idx) => {
            const storeInfo = stores.find((s) => s.id === offer.storeId);
            const totalForQty = offer.price * activeQty;
            const savingVsMax = (activeGroup.maxPrice - offer.price) * activeQty;
            const isCheapest = idx === 0;
            const isSelectedInPlan = activeChosenId === offer.id;

            return (
              <div
                key={offer.id}
                className={`grid grid-cols-1 items-center gap-4 px-4 py-4 md:grid-cols-12 ${
                  isSelectedInPlan ? 'bg-[#F3F8F9]' : ''
                }`}
              >
                <div className="md:col-span-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#222222]">{offer.storeName}</span>
                    {isCheapest && (
                      <span className="rounded-md bg-[#EEF6F1] px-2 py-0.5 text-[11px] font-medium text-[#2D6A4F]">
                        הזול ביותר בקניון
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-[#595959]">
                    {offer.name} · <span className="font-mono-nums">{offer.sku}</span>
                  </div>
                  {storeInfo && (
                    <div className="mt-0.5 text-[11px] text-[#78858B]">{storeInfo.floorZone}</div>
                  )}
                </div>

                <div className="md:col-span-2">
                  <div className="text-[11px] text-[#595959]">מחיר ל{offer.unit}</div>
                  <div className="font-mono-nums text-base font-bold text-[#222222]">
                    ₪{offer.price.toLocaleString('he-IL')}
                  </div>
                </div>

                <div className="md:col-span-2">
                  <div className="text-[11px] text-[#595959]">
                    סה״כ ({activeQty} {offer.unit})
                  </div>
                  <div className="font-mono-nums text-sm font-semibold text-[#1E6B4F]">
                    ₪{totalForQty.toLocaleString('he-IL')}
                  </div>
                  {savingVsMax > 0 ? (
                    <div className="font-mono-nums text-[11px] font-medium text-[#2D6A4F]">
                      חוסך ₪{savingVsMax.toLocaleString('he-IL')}
                    </div>
                  ) : (
                    <div className="text-[11px] text-[#78858B]">מחיר בסיס להשוואה</div>
                  )}
                </div>

                <div className="text-xs text-[#595959] md:col-span-2">
                  <div>
                    מלאי:{' '}
                    <strong
                      className={`font-mono-nums ${
                        offer.stock > 0 ? 'text-[#2D6A4F]' : 'text-[#9A3412]'
                      }`}
                    >
                      {offer.stock > 0 ? `${offer.stock} ${offer.unit}` : 'אזל'}
                    </strong>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#595959]">
                    אספקה: {offer.leadTimeDays} ימים
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 md:col-span-2">
                  <button
                    type="button"
                    onClick={() =>
                      setChosenOffers((prev) => ({ ...prev, [activeGroup.groupId]: offer.id }))
                    }
                    className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                      isSelectedInPlan
                        ? 'border-[#2D6A4F] bg-[#EEF6F1] text-[#1E4D36]'
                        : 'border-[#DCDAD3] bg-white text-[#333333] hover:border-[#1E6B4F]'
                    }`}
                  >
                    {isSelectedInPlan && <Check className="h-3.5 w-3.5" />}
                    <span>{isSelectedInPlan ? 'נבחר למחוון' : 'הכנס להשוואה'}</span>
                  </button>

                  {offer.stock > 0 && (
                    <button
                      type="button"
                      onClick={() => onBuyOffer(offer, Math.min(offer.stock, activeQty))}
                      className="btn-primary px-3 py-1.5 text-xs whitespace-nowrap"
                    >
                      <ShoppingBag className="h-3.5 w-3.5" />
                      <span>רכוש</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Live Google Search Market Price Benchmark */}
        <div className="border-t border-[#E2E8EA] bg-[#F7FBF9] px-4 py-4">
          <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1E6B4F] text-white">
                <Globe className="h-4 w-4" />
              </div>
              <div>
                <div className="text-xs font-semibold text-[#222222]">
                  אימות מול מחירי שוק עדכניים ברשת (Google Search)
                </div>
                <div className="text-[11px] text-[#595959]">
                  השווה את הצעות ספקי הקניון לנתוני שוק עדכניים בישראל באמצעות Gemini + Google Search
                </div>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleCheckLiveMarketPrice();
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <div className="relative">
                <Search className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7A7973]" />
                <input
                  type="text"
                  value={customMarketQuery}
                  onChange={(e) => setCustomMarketQuery(e.target.value)}
                  placeholder={`או הקלד מוצר אחר (ברירת מחדל: ${activeGroup.label})`}
                  className="w-60 rounded-lg border border-[#D4D2CB] bg-white py-1.5 pl-3 pr-8 text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                />
              </div>
              <button
                type="submit"
                disabled={loadingMarket}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E6B4F] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#16533D] disabled:opacity-60"
              >
                <Globe className={`h-3.5 w-3.5 ${loadingMarket ? 'animate-spin' : ''}`} />
                <span>
                  {loadingMarket
                    ? 'בודק ב-Google...'
                    : customMarketQuery.trim()
                      ? 'בדוק מחיר שוק ב-Google'
                      : `בדוק מחיר שוק ל${activeGroup.label}`}
                </span>
              </button>
            </form>
          </div>

          {marketError && (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#E5A99C] bg-[#FFF4F1] px-3 py-2 text-xs text-[#9A3412]">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{marketError}</span>
            </div>
          )}

          {marketInsight && (
            <div className="mt-3.5 space-y-2.5 rounded-xl border border-[#D4E3DC] bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE6] pb-2 text-xs">
                <span className="font-semibold text-[#1E6B4F]">
                  תוצאות Google Search עבור: {marketInsightLabel}
                </span>
                <span className="font-mono-nums text-[11px] text-[#7A7973]">
                  עודכן בזמן אמת · {new Date(marketInsight.fetchedAt).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>

              <p className="text-xs leading-relaxed text-[#222222]">{marketInsight.summaryHebrew}</p>

              {marketInsight.highlights.length > 0 && (
                <ul className="space-y-1.5 text-xs text-[#333333]">
                  {marketInsight.highlights.map((item, idx) => (
                    <li key={`mh-${idx}`} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#1E6B4F]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}

              {marketInsight.sources.length > 0 && (
                <div className="border-t border-[#EFECE6] pt-2.5">
                  <div className="mb-1.5 text-[11px] font-semibold text-[#595959]">
                    מקורות מאומתים מ-Google Search:
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {marketInsight.sources.map((src, idx) => (
                      <a
                        key={`msrc-${idx}`}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-[#CFE0D8] bg-[#FAF9F7] px-2.5 py-1 text-[11px] font-medium text-[#1E6B4F] transition-colors hover:border-[#1E6B4F] hover:underline"
                      >
                        <ExternalLink className="h-3 w-3 shrink-0" />
                        <span className="max-w-[210px] truncate">{src.title}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
