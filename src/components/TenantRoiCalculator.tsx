import React, { useMemo, useState } from 'react';
import { TrendingUp, Sparkles, SlidersHorizontal } from 'lucide-react';
import type { Apartment, HomeInventoryItem, TenantChangeRequest } from '../types';

interface TenantRoiCalculatorProps {
  apartments: Apartment[];
  activeApartment: Apartment;
  onSelectApartment: (id: string) => void;
  inventory: HomeInventoryItem[];
  changeRequests: TenantChangeRequest[];
}

interface UpgradeCategoryBucket {
  key: string;
  label: string;
  invested: number;
  multiplier: number;
  addedValue: number;
  color: string;
  itemsCount: number;
}

interface WhatIfUpgrade {
  id: string;
  label: string;
  categoryKey: string;
  cost: number;
}

const WHAT_IF_UPGRADES: WhatIfUpgrade[] = [
  {
    id: 'sim-kitchen',
    label: 'שדרוג מטבח קו-אפס + אי עבודה',
    categoryKey: 'kitchen',
    cost: 44500,
  },
  {
    id: 'sim-flooring',
    label: 'שדרוג ריצוף אבן גיר / פרקט תלת-שכבתי',
    categoryKey: 'flooring',
    cost: 16500,
  },
  {
    id: 'sim-doors',
    label: 'דלתות פנים בקו אפס + זיגוג Low-E',
    categoryKey: 'openings',
    cost: 10350,
  },
  {
    id: 'sim-lighting',
    label: 'תכנון תאורה אדריכלית ופליז',
    categoryKey: 'lighting',
    cost: 4600,
  },
];

const CATEGORY_META: Record<
  string,
  { label: string; multiplier: number; color: string; rationale: string }
> = {
  kitchen: {
    label: 'מטבח ונגרות אדריכלית',
    multiplier: 1.45,
    color: '#1E6B4F',
    rationale: 'מטבח מתוכנן ואי אירוח מניבים את פרמיית המכירה והשכירות הגבוהה ביותר בדירה',
  },
  flooring: {
    label: 'ריצוף וחיפוי אבן / פרקט',
    multiplier: 1.32,
    color: '#2D6A4F',
    rationale: 'אריחים בפורמט גדול או פרקט עץ משדרגים את רמת הגימור הנתפסת של כל החלל',
  },
  openings: {
    label: 'דלתות בקו אפס וחלונות מבודדים',
    multiplier: 1.26,
    color: '#4A6FA5',
    rationale: 'בידוד תרמי ואקוסטי לצד קווי פתחים נקיים מעלים את דירוג הנכס בשמאות',
  },
  lighting: {
    label: 'תאורה אדריכלית ונקודות מאור',
    multiplier: 1.22,
    color: '#B45309',
    rationale: 'תאורה חמה מותאמת כיווני אוויר מדגישה עומק ותחושת מרחב',
  },
  furniture: {
    label: 'סטים של ריהוט והדמיית חלל',
    multiplier: 1.12,
    color: '#6B7B80',
    rationale: 'התאמת ריהוט מלאה מאפשרת כניסה מיידית (Turnkey) ומעלה אטרקטיביות',
  },
};

function mapCategoryKey(rawCategoryOrChangeType: string): string {
  const s = rawCategoryOrChangeType;
  if (s.includes('מטבח') || s.includes('נגרות')) return 'kitchen';
  if (s.includes('ריצוף') || s.includes('חיפוי') || s.includes('פרקט')) return 'flooring';
  if (s.includes('דלת') || s.includes('חלון')) return 'openings';
  if (s.includes('תאורה') || s.includes('מאור')) return 'lighting';
  return 'furniture';
}

export const TenantRoiCalculator: React.FC<TenantRoiCalculatorProps> = ({
  apartments,
  activeApartment,
  onSelectApartment,
  inventory,
  changeRequests,
}) => {
  const [pricePerSqm, setPricePerSqm] = useState<number>(34000);
  const [includePendingChanges, setIncludePendingChanges] = useState<boolean>(true);
  const [simulatedIds, setSimulatedIds] = useState<string[]>([]);

  const basePropertyValue = useMemo(
    () => activeApartment.areaSqm * pricePerSqm,
    [activeApartment.areaSqm, pricePerSqm]
  );

  const roiSummary = useMemo(() => {
    const modeBonus = activeApartment.type === 'renovation' ? 0.06 : 0;
    const buckets = new Map<string, { invested: number; count: number }>();

    const addBucket = (key: string, amount: number) => {
      if (amount <= 0) return;
      const cur = buckets.get(key) ?? { invested: 0, count: 0 };
      buckets.set(key, { invested: cur.invested + amount, count: cur.count + 1 });
    };

    // 1. Committed/installed apartment inventory
    const aptInventory = inventory.filter((i) => i.apartmentId === activeApartment.id);
    for (const item of aptInventory) {
      addBucket(mapCategoryKey(item.category), item.quantity * item.unitPrice);
    }

    // 2. Non-overlapping tenant change requests (not yet converted into inventory orders)
    const aptChanges = changeRequests.filter((c) => {
      if (c.apartmentId !== activeApartment.id) return false;
      if (c.status === 'rejected') return false;
      if (c.procurementStatus !== 'not_ordered') return false;
      if (!includePendingChanges && c.status !== 'approved') return false;
      return true;
    });
    for (const chg of aptChanges) {
      addBucket(mapCategoryKey(chg.changeType), chg.estimatedCost);
    }

    // 3. Interactive What-If upgrade simulator selections
    for (const simId of simulatedIds) {
      const sim = WHAT_IF_UPGRADES.find((u) => u.id === simId);
      if (sim) addBucket(sim.categoryKey, sim.cost);
    }

    const breakdown: UpgradeCategoryBucket[] = [];
    let totalInvested = 0;
    let totalAddedValue = 0;

    buckets.forEach((val, key) => {
      const meta = CATEGORY_META[key] ?? CATEGORY_META.furniture;
      const effectiveMultiplier = Number((meta.multiplier + modeBonus).toFixed(2));
      const addedValue = Math.round(val.invested * effectiveMultiplier);
      totalInvested += val.invested;
      totalAddedValue += addedValue;
      breakdown.push({
        key,
        label: meta.label,
        invested: val.invested,
        multiplier: effectiveMultiplier,
        addedValue,
        color: meta.color,
        itemsCount: val.count,
      });
    });

    breakdown.sort((a, b) => b.addedValue - a.addedValue);

    const netEquityGain = totalAddedValue - totalInvested;
    const roiPercent =
      totalInvested > 0 ? Math.round(((totalAddedValue - totalInvested) / totalInvested) * 100) : 0;
    const projectedPropertyValue = basePropertyValue + totalAddedValue;
    const propertyAppreciationPct =
      basePropertyValue > 0 ? ((totalAddedValue / basePropertyValue) * 100).toFixed(1) : '0.0';

    return {
      breakdown,
      totalInvested,
      totalAddedValue,
      netEquityGain,
      roiPercent,
      projectedPropertyValue,
      propertyAppreciationPct,
      modeBonus,
    };
  }, [
    activeApartment.id,
    activeApartment.type,
    inventory,
    changeRequests,
    includePendingChanges,
    simulatedIds,
    basePropertyValue,
  ]);

  function toggleSimulation(id: string) {
    setSimulatedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  return (
    <div className="mt-8 rounded-xl border border-[#C9D8DC] bg-white p-6 shadow-xs">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E5EAEB] pb-5 lg:flex-row lg:items-end">
        <div className="max-w-xl">
          <div className="flex items-center gap-2 text-xs font-medium text-[#1E6B4F]">
            <TrendingUp className="h-4 w-4" />
            <span>מחשבון השבחת נכס והחזר השקעה (ROI)</span>
          </div>
          <h3 className="font-display mt-1 text-xl font-medium text-[#222222] sm:text-2xl">
            הערכת עליית ערך הדירה לפי השדרוגים שנבחרו
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#595959]">
            ניתוח אוטומטי של השקעת השדרוגים במלאי ובשינויי הדיירים עבור {activeApartment.title} (
            <span className="font-mono-nums">{activeApartment.areaSqm} מ״ר</span> ·{' '}
            {activeApartment.type === 'contractor' ? 'דירה חדשה מקבלן' : 'דירה שעוברת שיפוץ'}).
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-xs text-[#595959]">דירה לחישוב ROI</label>
            <select
              value={activeApartment.id}
              onChange={(e) => onSelectApartment(e.target.value)}
              className="rounded-lg border border-[#D4D2CB] bg-white px-3 py-2 text-xs font-medium text-[#222222] outline-none focus:border-[#1E6B4F]"
            >
              {apartments.map((apt) => (
                <option key={apt.id} value={apt.id}>
                  {apt.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-[#595959]" htmlFor="roi-sqm-price">
              שווי בסיס למ״ר (₪)
            </label>
            <input
              id="roi-sqm-price"
              type="number"
              min={10000}
              max={120000}
              step={1000}
              value={pricePerSqm}
              onChange={(e) => setPricePerSqm(Math.max(10000, Number(e.target.value) || 34000))}
              className="w-32 rounded-lg border border-[#D4D2CB] bg-white px-3 py-2 font-mono-nums text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
            />
          </div>
        </div>
      </div>

      {/* 4 ROI KPI Cards */}
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E6E5E0] bg-[#FAF9F7] p-4">
          <div className="text-xs text-[#595959]">השקעה מצטברת בשדרוגים</div>
          <div className="mt-1.5 font-mono-nums text-2xl font-bold text-[#222222]">
            ₪{roiSummary.totalInvested.toLocaleString('he-IL')}
          </div>
          <div className="mt-1 text-[11px] text-[#595959]">
            מתוך תקרת תקציב ₪{activeApartment.budgetLimit.toLocaleString('he-IL')}
          </div>
        </div>

        <div className="rounded-xl border border-[#B7D6C4] bg-[#EEF6F1] p-4">
          <div className="text-xs text-[#1E4D36]">תוספת ערך צפויה לנכס</div>
          <div className="mt-1.5 font-mono-nums text-2xl font-bold text-[#2D6A4F]">
            +₪{roiSummary.totalAddedValue.toLocaleString('he-IL')}
          </div>
          <div className="mt-1 text-[11px] text-[#355E4B]">
            עלייה של <span className="font-mono-nums font-semibold">+{roiSummary.propertyAppreciationPct}%</span>{' '}
            בערך הדירה
          </div>
        </div>

        <div className="rounded-xl border border-[#C9D8DC] bg-[#EDF5F1] p-4">
          <div className="text-xs text-[#1E6B4F]">החזר השקעה נטו (ROI)</div>
          <div className="mt-1.5 font-mono-nums text-2xl font-bold text-[#1E6B4F]">
            +{roiSummary.roiPercent}%
          </div>
          <div className="mt-1 text-[11px] text-[#3C5861]">
            רווח הון צפוי נטו: <span className="font-mono-nums font-semibold">+₪{roiSummary.netEquityGain.toLocaleString('he-IL')}</span>
          </div>
        </div>

        <div className="rounded-xl border border-[#E6E5E0] bg-[#FAF9F7] p-4">
          <div className="text-xs text-[#595959]">שווי דירה חזוי לאחר שדרוג</div>
          <div className="mt-1.5 font-mono-nums text-2xl font-bold text-[#222222]">
            ₪{roiSummary.projectedPropertyValue.toLocaleString('he-IL')}
          </div>
          <div className="mt-1 text-[11px] text-[#595959]">
            שווי בסיס לפני שדרוג: <span className="font-mono-nums">₪{basePropertyValue.toLocaleString('he-IL')}</span>
          </div>
        </div>
      </div>

      {/* Category Breakdown & Interactive Simulator */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Category Value Uplift Breakdown */}
        <div className="rounded-xl border border-[#E6E5E0] bg-[#FAFBFB] p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EAEB] pb-3">
            <span className="text-sm font-semibold text-[#222222]">
              תרומת השדרוגים לפי קטגוריה
            </span>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-[#595959]">
              <input
                type="checkbox"
                checked={includePendingChanges}
                onChange={(e) => setIncludePendingChanges(e.target.checked)}
                className="accent-[#1E6B4F]"
              />
              <span>כלול בקשות הממתינות לאישור קבלן</span>
            </label>
          </div>

          {roiSummary.breakdown.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#595959]">
              טרם נרשמו שדרוגים או הזמנות לדירה זו. ניתן להזמין מהחנויות או לבחור שדרוגים בסימולטור משמאל.
            </div>
          ) : (
            <>
              {/* Stacked Proportion Bar */}
              <div className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-[#E5EAEB]">
                {roiSummary.breakdown.map((b) => {
                  const widthPct =
                    roiSummary.totalAddedValue > 0
                      ? (b.addedValue / roiSummary.totalAddedValue) * 100
                      : 0;
                  return (
                    <div
                      key={b.key}
                      title={`${b.label}: +₪${b.addedValue.toLocaleString('he-IL')}`}
                      style={{ width: `${widthPct}%`, backgroundColor: b.color }}
                    />
                  );
                })}
              </div>

              <div className="mt-4 divide-y divide-[#ECE8DF]">
                {roiSummary.breakdown.map((b) => (
                  <div key={b.key} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="inline-block h-3 w-3 shrink-0 rounded-xs"
                        style={{ backgroundColor: b.color }}
                      />
                      <div>
                        <div className="font-medium text-[#222222]">
                          {b.label} <span className="text-[#6B7B80]">({b.itemsCount} פריטים/בקשות)</span>
                        </div>
                        <div className="text-[11px] text-[#595959]">
                          {CATEGORY_META[b.key]?.rationale}
                        </div>
                      </div>
                    </div>

                    <div className="text-left font-mono-nums">
                      <div className="font-semibold text-[#2D6A4F]">
                        +₪{b.addedValue.toLocaleString('he-IL')} ערך
                      </div>
                      <div className="text-[11px] text-[#595959]">
                        השקעה ₪{b.invested.toLocaleString('he-IL')} · מכפיל ×{b.multiplier}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Interactive What-If Upgrade Simulator */}
        <div className="rounded-xl border border-[#D8C9B0] bg-[#FDF7ED] p-5 lg:col-span-5">
          <div className="flex items-center gap-2 border-b border-[#E8DCC8] pb-3 text-sm font-semibold text-[#222222]">
            <SlidersHorizontal className="h-4 w-4 text-[#B45309]" />
            <span>סימולטור השבחה — מה יקרה אם תוסיפו?</span>
          </div>
          <p className="mt-2 text-xs text-[#5B4B36]">
            סמנו שדרוגים פופולריים כדי לבדוק את ההשפעה המיידית על תשואת הנכס לפני הגשת בקשה לקבלן:
          </p>

          <div className="mt-3 space-y-2">
            {WHAT_IF_UPGRADES.map((sim) => {
              const checked = simulatedIds.includes(sim.id);
              const mult = Number(
                ((CATEGORY_META[sim.categoryKey]?.multiplier ?? 1.2) + roiSummary.modeBonus).toFixed(2)
              );
              const estGain = Math.round(sim.cost * mult);
              return (
                <label
                  key={sim.id}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-3 text-xs transition-all ${
                    checked
                      ? 'border-[#1E6B4F] bg-white shadow-2xs'
                      : 'border-[#E6DBC8] bg-white/75 hover:border-[#B45309]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSimulation(sim.id)}
                      className="accent-[#1E6B4F]"
                    />
                    <div>
                      <div className="font-medium text-[#222222]">{sim.label}</div>
                      <div className="font-mono-nums text-[11px] text-[#595959]">
                        עלות משוערת: ₪{sim.cost.toLocaleString('he-IL')}
                      </div>
                    </div>
                  </div>
                  <div className="font-mono-nums text-left font-semibold text-[#2D6A4F] whitespace-nowrap">
                    +₪{estGain.toLocaleString('he-IL')}
                  </div>
                </label>
              );
            })}
          </div>

          <div className="mt-4 flex items-start gap-2 text-[11px] leading-relaxed text-[#6B5A42]">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B45309]" />
            <span>
              החישוב מהווה אינדיקציה תכנונית המבוססת על מכפילי השבחה ממוצעים בשוק המגורים ואינו מהווה תחליף לשמאות מקרקעין.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
