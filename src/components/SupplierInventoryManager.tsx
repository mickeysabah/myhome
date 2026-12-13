import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Layers,
  Search,
  Square,
  X,
} from 'lucide-react';
import type {
  BatchProductUpdatePayload,
  BatchProductUpdateResult,
  Product,
} from '../types';

export interface SupplierInventoryManagerProps {
  products: Product[];
  batchMode: boolean;
  onBatchModeChange: (next: boolean) => void;
  onUpdateProduct: (productId: string, updates: { price?: number; stock?: number }) => Promise<void>;
  onBatchUpdateProducts: (payload: BatchProductUpdatePayload) => Promise<BatchProductUpdateResult>;
  onNotify?: (notice: { type: 'ok' | 'err'; text: string }) => void;
  onCatalogMutated?: () => void;
}

type PriceBatchMode = 'none' | 'set' | 'percent' | 'delta';
type StockBatchMode = 'none' | 'set' | 'delta';

function computePreviewPrice(currentPrice: number, mode: PriceBatchMode, rawValue: string): number | null {
  if (mode === 'none') return null;
  const val = Number(rawValue);
  if (!Number.isFinite(val)) return null;
  let next = currentPrice;
  if (mode === 'set') next = Math.round(val);
  else if (mode === 'percent') next = Math.round(currentPrice * (1 + val / 100));
  else if (mode === 'delta') next = Math.round(currentPrice + val);
  return Math.max(10, Math.min(500000, next));
}

function computePreviewStock(currentStock: number, mode: StockBatchMode, rawValue: string): number | null {
  if (mode === 'none') return null;
  const val = Math.round(Number(rawValue));
  if (!Number.isFinite(val)) return null;
  let next = currentStock;
  if (mode === 'set') next = val;
  else if (mode === 'delta') next = currentStock + val;
  return Math.max(0, Math.min(10000, next));
}

export const SupplierInventoryManager: React.FC<SupplierInventoryManagerProps> = ({
  products,
  batchMode,
  onBatchModeChange,
  onUpdateProduct,
  onBatchUpdateProducts,
  onNotify,
  onCatalogMutated,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('הכל');
  const [singleEdits, setSingleEdits] = useState<Record<string, { price: number; stock: number }>>({});
  const [savingSingleId, setSavingSingleId] = useState<string | null>(null);

  // Batch-edit state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [priceMode, setPriceMode] = useState<PriceBatchMode>('none');
  const [priceValue, setPriceValue] = useState<string>('');
  const [stockMode, setStockMode] = useState<StockBatchMode>('none');
  const [stockValue, setStockValue] = useState<string>('');
  const [applyingBatch, setApplyingBatch] = useState(false);
  const [localBanner, setLocalBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const selectAllRef = useRef<HTMLInputElement | null>(null);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(products.map((p) => p.category))).sort((a, b) =>
      a.localeCompare(b, 'he')
    );
    return ['הכל', ...unique];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'הכל' && p.category !== categoryFilter) return false;
      if (!q) return true;
      const hay = `${p.name} ${p.sku} ${p.category} ${p.material} ${(p.tags ?? []).join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [products, categoryFilter, searchQuery]);

  // Prune any selected IDs that are no longer in the store product list
  useEffect(() => {
    const validSet = new Set(products.map((p) => p.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validSet.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [products]);

  const visibleSelectedCount = useMemo(
    () => filteredProducts.filter((p) => selectedIds.has(p.id)).length,
    [filteredProducts, selectedIds]
  );

  const allVisibleSelected =
    filteredProducts.length > 0 && visibleSelectedCount === filteredProducts.length;
  const someVisibleSelected = visibleSelectedCount > 0 && !allVisibleSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  function toggleRow(productId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  }

  function toggleSelectAllVisible() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const p of filteredProducts) next.delete(p.id);
      } else {
        for (const p of filteredProducts) next.add(p.id);
      }
      return next;
    });
  }

  function selectLowStockVisible() {
    const next = new Set<string>();
    for (const p of filteredProducts) {
      if (p.stock <= 5) next.add(p.id);
    }
    setSelectedIds(next);
  }

  function clearBatchControls() {
    setSelectedIds(new Set());
    setPriceMode('none');
    setPriceValue('');
    setStockMode('none');
    setStockValue('');
  }

  const hasValidPriceOp =
    priceMode !== 'none' && priceValue.trim() !== '' && Number.isFinite(Number(priceValue));
  const hasValidStockOp =
    stockMode !== 'none' && stockValue.trim() !== '' && Number.isFinite(Number(stockValue));

  const canApplyBatch =
    selectedIds.size > 0 && (hasValidPriceOp || hasValidStockOp) && !applyingBatch;

  async function handleSaveSingle(prod: Product) {
    const draft = singleEdits[prod.id] ?? { price: prod.price, stock: prod.stock };
    setSavingSingleId(prod.id);
    setLocalBanner(null);
    try {
      await onUpdateProduct(prod.id, { price: draft.price, stock: draft.stock });
      setSingleEdits((prev) => {
        const copy = { ...prev };
        delete copy[prod.id];
        return copy;
      });
      onCatalogMutated?.();
      const msg = `עודכן "${prod.name}" — מחיר ₪${draft.price.toLocaleString('he-IL')}, מלאי ${draft.stock}.`;
      setLocalBanner({ type: 'ok', text: msg });
      onNotify?.({ type: 'ok', text: msg });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'שגיאה בעדכון המוצר.';
      setLocalBanner({ type: 'err', text: msg });
      onNotify?.({ type: 'err', text: msg });
    } finally {
      setSavingSingleId(null);
    }
  }

  async function handleApplyBatch(e: React.FormEvent) {
    e.preventDefault();
    if (!canApplyBatch) return;

    const payload: BatchProductUpdatePayload = {
      productIds: Array.from(selectedIds),
    };
    if (priceMode !== 'none' && priceValue.trim() !== '' && Number.isFinite(Number(priceValue))) {
      payload.priceUpdate = { mode: priceMode, value: Number(priceValue) };
    }
    if (stockMode !== 'none' && stockValue.trim() !== '' && Number.isFinite(Number(stockValue))) {
      payload.stockUpdate = { mode: stockMode, value: Math.round(Number(stockValue)) };
    }

    setApplyingBatch(true);
    setLocalBanner(null);
    try {
      const result = await onBatchUpdateProducts(payload);
      setSingleEdits((prev) => {
        const copy = { ...prev };
        for (const id of payload.productIds) delete copy[id];
        return copy;
      });
      onCatalogMutated?.();
      const notifSuffix =
        result.notificationsCreated > 0
          ? ` ונשלחו ${result.notificationsCreated} התראות לדיירים`
          : '';
      const msg = `העדכון הקבוצתי הוחל בהצלחה על ${result.updatedCount} מוצרים${notifSuffix}.`;
      setLocalBanner({ type: 'ok', text: msg });
      onNotify?.({ type: 'ok', text: msg });
      setPriceMode('none');
      setPriceValue('');
      setStockMode('none');
      setStockValue('');
      setSelectedIds(new Set());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'שגיאה בביצוע העדכון הקבוצתי.';
      setLocalBanner({ type: 'err', text: msg });
      onNotify?.({ type: 'err', text: msg });
    } finally {
      setApplyingBatch(false);
    }
  }

  if (products.length === 0) {
    return (
      <div className="mt-4 rounded-xl border border-[#DCE9E3] bg-white p-6 text-center text-xs text-[#595959]">
        אין עדיין מוצרים פעילים בחנותך. השתמש בכפתור ״הוסף מוצר בודד״ או ״העלאת קובץ סחורה (CSV / JSON)״ כדי להתחיל.
      </div>
    );
  }

  return (
    <div className="mt-4 space-y-4">
      {/* Toolbar: Search, Category Filter, and Batch-Edit Mode Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DCE9E3] bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7A7973]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="חיפוש מוצר, מק״ט או חומר..."
              className="w-52 rounded-lg border border-[#DCDAD3] bg-[#FAF9F7] py-1.5 pl-3 pr-8 text-xs text-[#222222] outline-none focus:border-[#1E6B4F] focus:bg-white"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="סינון לפי קטגוריה"
            className="rounded-lg border border-[#DCDAD3] bg-[#FAF9F7] px-3 py-1.5 text-xs font-medium text-[#222222] outline-none focus:border-[#1E6B4F]"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'הכל' ? `כל הקטגוריות (${products.length})` : cat}
              </option>
            ))}
          </select>

          <span className="text-[11px] text-[#6B6A65] font-mono-nums">
            מציג {filteredProducts.length} מתוך {products.length} מוצרים
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            const next = !batchMode;
            onBatchModeChange(next);
            if (!next) clearBatchControls();
          }}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
            batchMode
              ? 'border-[#1E6B4F] bg-[#1E6B4F] text-white'
              : 'border-[#1E6B4F] bg-[#EEF7F3] text-[#1E6B4F] hover:bg-[#1E6B4F] hover:text-white'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          <span>{batchMode ? 'יציאה ממצב עריכה קבוצתית' : 'מצב עריכה קבוצתית'}</span>
        </button>
      </div>

      {/* Feedback Banner */}
      {localBanner && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${
            localBanner.type === 'ok'
              ? 'border-[#8AB89E] bg-[#EEF6F1] text-[#1E4D36]'
              : 'border-[#E5A99C] bg-[#FFF4F1] text-[#9A3412]'
          }`}
        >
          <div className="flex items-center gap-2">
            {localBanner.type === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            <span>{localBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setLocalBanner(null)}
            aria-label="סגור הודעה"
            className="opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Batch-Edit Control Bar */}
      {batchMode && (
        <form
          onSubmit={handleApplyBatch}
          className="rounded-xl border border-[#B8D4C7] bg-white p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAECE8] pb-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-[#222222]">
                עריכה קבוצתית פעילה
              </span>
              <span aria-hidden="true" className="text-[#A8A69E]">·</span>
              <span className="font-mono-nums font-semibold text-[#1E6B4F]">
                {selectedIds.size} מוצרים נבחרו
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={toggleSelectAllVisible}
                className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-[#FAF9F7] px-2.5 py-1 font-medium text-[#222222] whitespace-nowrap hover:border-[#1E6B4F]"
              >
                {allVisibleSelected ? (
                  <Square className="h-3 w-3" />
                ) : (
                  <CheckSquare className="h-3 w-3 text-[#1E6B4F]" />
                )}
                <span>
                  {allVisibleSelected
                    ? 'בטל בחירת הכל'
                    : `בחר הכל (${filteredProducts.length})`}
                </span>
              </button>

              <button
                type="button"
                onClick={selectLowStockVisible}
                className="rounded-md border border-[#DCDAD3] bg-[#FAF9F7] px-2.5 py-1 font-medium text-[#9A3412] whitespace-nowrap hover:border-[#C57B2B]"
              >
                בחר מלאי נמוך (≤5)
              </button>

              {selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="rounded-md px-2 py-1 font-medium text-[#595959] whitespace-nowrap hover:text-[#222222] hover:underline"
                >
                  נקה בחירה
                </button>
              )}
            </div>
          </div>

          {/* Price & Stock Batch Inputs */}
          <div className="mt-3.5 grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-end">
            {/* Price Update Controls */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:col-span-5">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#595959]">
                  עדכון מחיר לנבחרים
                </label>
                <select
                  value={priceMode}
                  onChange={(e) => {
                    const next = e.target.value as PriceBatchMode;
                    setPriceMode(next);
                    if (next === 'none') setPriceValue('');
                  }}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F7] px-2.5 py-2 text-xs text-[#222222] outline-none focus:border-[#1E6B4F] focus:bg-white"
                >
                  <option value="none">ללא שינוי במחיר</option>
                  <option value="percent">שינוי באחוזים (+/- %)</option>
                  <option value="delta">הוסף / הפחת סכום (+/- ₪)</option>
                  <option value="set">קבע מחיר אחיד (₪)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#595959]">
                  {priceMode === 'percent'
                    ? 'אחוז שינוי (לדוגמה -10 להנחה)'
                    : priceMode === 'delta'
                      ? 'סכום לשינוי (לדוגמה -200 או 150)'
                      : priceMode === 'set'
                        ? 'מחיר חדש אחיד (₪)'
                        : 'ערך מחיר'}
                </label>
                <input
                  type="number"
                  step={priceMode === 'percent' ? '0.5' : '1'}
                  disabled={priceMode === 'none'}
                  value={priceValue}
                  onChange={(e) => setPriceValue(e.target.value)}
                  placeholder={
                    priceMode === 'percent'
                      ? '-10'
                      : priceMode === 'delta'
                        ? '-150'
                        : priceMode === 'set'
                          ? '1990'
                          : '—'
                  }
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 font-mono-nums text-xs text-[#222222] outline-none focus:border-[#1E6B4F] disabled:bg-[#F5F4F0] disabled:text-[#9A9890]"
                />
              </div>
            </div>

            {/* Stock Update Controls */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:col-span-4">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#595959]">
                  עדכון מלאי לנבחרים
                </label>
                <select
                  value={stockMode}
                  onChange={(e) => {
                    const next = e.target.value as StockBatchMode;
                    setStockMode(next);
                    if (next === 'none') setStockValue('');
                  }}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F7] px-2.5 py-2 text-xs text-[#222222] outline-none focus:border-[#1E6B4F] focus:bg-white"
                >
                  <option value="none">ללא שינוי במלאי</option>
                  <option value="delta">הוסף / הפחת מהמלאי (+/-)</option>
                  <option value="set">קבע כמות מלאי אחידה</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#595959]">
                  {stockMode === 'delta'
                    ? 'כמות להוספה / הפחתה'
                    : stockMode === 'set'
                      ? 'מלאי חדש אחיד'
                      : 'ערך מלאי'}
                </label>
                <input
                  type="number"
                  step="1"
                  disabled={stockMode === 'none'}
                  value={stockValue}
                  onChange={(e) => setStockValue(e.target.value)}
                  placeholder={
                    stockMode === 'delta' ? '+10' : stockMode === 'set' ? '25' : '—'
                  }
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 font-mono-nums text-xs text-[#222222] outline-none focus:border-[#1E6B4F] disabled:bg-[#F5F4F0] disabled:text-[#9A9890]"
                />
              </div>
            </div>

            {/* Submit Batch CTA */}
            <div className="flex items-center justify-end gap-2 lg:col-span-3">
              <button
                type="submit"
                disabled={!canApplyBatch}
                className="w-full rounded-lg bg-[#1E6B4F] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#16533D] disabled:cursor-not-allowed disabled:bg-[#B7CEC4]"
              >
                {applyingBatch
                  ? 'מעדכן מוצרים...'
                  : selectedIds.size > 0
                    ? `החל על ${selectedIds.size} מוצרים נבחרים`
                    : 'בחר מוצרים לעדכון'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Inventory Table */}
      <div className="overflow-x-auto rounded-xl border border-[#DCE9E3] bg-white">
        <table className="w-full min-w-[680px] border-collapse text-right text-xs">
          <thead>
            <tr className="border-b border-[#E3EAE6] bg-[#FAFBF9] text-[#595959]">
              {batchMode && (
                <th className="w-10 py-2.5 pr-3.5 text-center">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    aria-label="בחר את כל המוצרים המוצגים"
                    className="h-4 w-4 cursor-pointer rounded border-[#C6C5BF] accent-[#1E6B4F]"
                  />
                </th>
              )}
              <th className={`py-2.5 font-medium ${batchMode ? 'pr-2' : 'pr-4'}`}>
                מוצר ומק״ט
              </th>
              <th className="py-2.5 font-medium">קטגוריה</th>
              <th className="py-2.5 font-medium">מחיר (₪)</th>
              <th className="py-2.5 font-medium">מלאי</th>
              {!batchMode && <th className="py-2.5 pl-4 font-medium text-left">שמירה</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF2EF]">
            {filteredProducts.length === 0 ? (
              <tr>
                <td
                  colSpan={batchMode ? 5 : 5}
                  className="py-8 text-center text-xs text-[#6B6A65]"
                >
                  לא נמצאו מוצרים התואמים לחיפוש או לקטגוריה שנבחרה.
                </td>
              </tr>
            ) : (
              filteredProducts.map((prod) => {
                const isSelected = selectedIds.has(prod.id);
                const draft = singleEdits[prod.id] ?? { price: prod.price, stock: prod.stock };
                const previewPrice =
                  batchMode && isSelected
                    ? computePreviewPrice(prod.price, priceMode, priceValue)
                    : null;
                const previewStock =
                  batchMode && isSelected
                    ? computePreviewStock(prod.stock, stockMode, stockValue)
                    : null;
                const isSingleDirty = draft.price !== prod.price || draft.stock !== prod.stock;

                return (
                  <tr
                    key={prod.id}
                    onClick={batchMode ? () => toggleRow(prod.id) : undefined}
                    className={`transition-colors ${
                      batchMode ? 'cursor-pointer' : ''
                    } ${
                      batchMode && isSelected
                        ? 'bg-[#EEF7F3]/75 hover:bg-[#E4F3EC]'
                        : 'hover:bg-[#FAF9F7]'
                    }`}
                  >
                    {batchMode && (
                      <td
                        className="py-2.5 pr-3.5 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleRow(prod.id)}
                          aria-label={`בחר את ${prod.name}`}
                          className="h-4 w-4 cursor-pointer rounded border-[#C6C5BF] accent-[#1E6B4F]"
                        />
                      </td>
                    )}

                    <td className={`py-2.5 ${batchMode ? 'pr-2' : 'pr-4'}`}>
                      <div className="font-medium text-[#222222]">{prod.name}</div>
                      <div className="mt-0.5 text-[11px] text-[#6B6A65]">
                        <span className="font-mono-nums">{prod.sku}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{prod.material}</span>
                      </div>
                    </td>

                    <td className="py-2.5 text-[#595959]">{prod.category}</td>

                    <td className="py-2.5">
                      {batchMode ? (
                        <div className="flex flex-wrap items-center gap-1.5 font-mono-nums">
                          <span
                            className={
                              previewPrice !== null && previewPrice !== prod.price
                                ? 'text-[#8C8A82] line-through'
                                : 'font-medium text-[#222222]'
                            }
                          >
                            ₪{prod.price.toLocaleString('he-IL')}
                          </span>
                          {previewPrice !== null && previewPrice !== prod.price && (
                            <span
                              className={`font-semibold ${
                                previewPrice < prod.price ? 'text-[#1E6B4F]' : 'text-[#9A5B1A]'
                              }`}
                            >
                              ← ₪{previewPrice.toLocaleString('he-IL')}
                            </span>
                          )}
                        </div>
                      ) : (
                        <input
                          type="number"
                          min={10}
                          max={500000}
                          aria-label={`מחיר עבור ${prod.name}`}
                          value={draft.price}
                          onChange={(e) =>
                            setSingleEdits((prev) => ({
                              ...prev,
                              [prod.id]: { ...draft, price: Number(e.target.value) || 0 },
                            }))
                          }
                          className="w-24 rounded-md border border-[#DCDAD3] bg-white px-2 py-1 font-mono-nums text-xs outline-none focus:border-[#1E6B4F]"
                        />
                      )}
                    </td>

                    <td className="py-2.5">
                      {batchMode ? (
                        <div className="flex flex-wrap items-center gap-1.5 font-mono-nums">
                          <span
                            className={
                              previewStock !== null && previewStock !== prod.stock
                                ? 'text-[#8C8A82] line-through'
                                : prod.stock === 0
                                  ? 'font-semibold text-[#B91C1C]'
                                  : prod.stock <= 5
                                    ? 'font-semibold text-[#B45309]'
                                    : 'font-medium text-[#222222]'
                            }
                          >
                            {prod.stock} {prod.unit}
                          </span>
                          {previewStock !== null && previewStock !== prod.stock && (
                            <span
                              className={`font-semibold ${
                                previewStock > prod.stock ? 'text-[#1E6B4F]' : 'text-[#9A3412]'
                              }`}
                            >
                              ← {previewStock} {prod.unit}
                            </span>
                          )}
                        </div>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          max={10000}
                          aria-label={`מלאי עבור ${prod.name}`}
                          value={draft.stock}
                          onChange={(e) =>
                            setSingleEdits((prev) => ({
                              ...prev,
                              [prod.id]: { ...draft, stock: Number(e.target.value) || 0 },
                            }))
                          }
                          className="w-20 rounded-md border border-[#DCDAD3] bg-white px-2 py-1 font-mono-nums text-xs outline-none focus:border-[#1E6B4F]"
                        />
                      )}
                    </td>

                    {!batchMode && (
                      <td className="py-2.5 pl-4 text-left">
                        <button
                          type="button"
                          disabled={savingSingleId === prod.id || !isSingleDirty}
                          onClick={() => void handleSaveSingle(prod)}
                          className={`rounded-md border px-3 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                            isSingleDirty
                              ? 'border-[#1E6B4F] bg-[#1E6B4F] text-white hover:bg-[#16533D]'
                              : 'border-[#DCDAD3] bg-[#FAF9F7] text-[#8C8A82]'
                          } disabled:cursor-not-allowed`}
                        >
                          {savingSingleId === prod.id ? 'שומר...' : 'עדכן'}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
