import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  TrendingUp,
  RefreshCw,
  Plus,
  GripVertical,
  AlertTriangle,
  Check,
  Loader2,
} from 'lucide-react';
import type {
  FloorPlanArchitecturalStyle,
  FloorPlanDesignSuggestionsResult,
  FloorPlanPlacedItem,
  Product,
  ProjectMode,
  RoomType,
} from '../types';

interface DesignSuggestionWidgetProps {
  products: Product[];
  placedItems: FloorPlanPlacedItem[];
  sourceKind: 'sample' | 'upload';
  uploadedDataUrl: string | null;
  samplePath: string;
  sourceLabelHebrew: string;
  roomType: RoomType;
  projectMode: ProjectMode;
  roomWidthCm: number;
  roomDepthCm: number;
  floorPlanId: string;
  floorPlanDetectedStyle?: FloorPlanArchitecturalStyle;
  authToken?: string | null;
  onPlaceProduct: (product: Product) => void;
}

export const DesignSuggestionWidget: React.FC<DesignSuggestionWidgetProps> = ({
  products,
  placedItems,
  sourceKind,
  uploadedDataUrl,
  samplePath,
  sourceLabelHebrew,
  roomType,
  projectMode,
  roomWidthCm,
  roomDepthCm,
  floorPlanId,
  floorPlanDetectedStyle,
  authToken,
  onPlaceProduct,
}) => {
  const [result, setResult] = useState<FloorPlanDesignSuggestionsResult | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<boolean>(true);
  const lastAutoKeyRef = useRef<string>('');
  const abortRef = useRef<AbortController | null>(null);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const placedProductIds = useMemo(
    () => new Set(placedItems.map((it) => it.productId)),
    [placedItems]
  );

  const imageKey = useMemo(() => {
    const imgFingerprint =
      sourceKind === 'upload' && uploadedDataUrl
        ? `upload:${uploadedDataUrl.length}:${uploadedDataUrl.slice(-36)}`
        : `sample:${samplePath}`;
    return `${imgFingerprint}|${roomType}|${projectMode}|${floorPlanId}`;
  }, [sourceKind, uploadedDataUrl, samplePath, roomType, projectMode, floorPlanId]);

  const fetchDesignSuggestions = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }

      const res = await fetch('/api/room-planner/design-suggestions', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          imageDataUrl: sourceKind === 'upload' ? uploadedDataUrl : undefined,
          sampleImagePath: sourceKind === 'sample' ? samplePath : undefined,
          projectMode,
          roomType,
          roomWidthCm,
          roomDepthCm,
          sourceLabelHebrew,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? 'לא ניתן לזהות את הסגנון האדריכלי כרגע.');
      }

      setResult(data as FloorPlanDesignSuggestionsResult);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setError(
        err instanceof Error
          ? err.message
          : 'אירעה שגיאה בטעינת הצעות הריהוט הטרנדיות מהתוכנית.'
      );
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [
    authToken,
    sourceKind,
    uploadedDataUrl,
    samplePath,
    projectMode,
    roomType,
    roomWidthCm,
    roomDepthCm,
    sourceLabelHebrew,
  ]);

  // Auto-detect architectural style & trending compatible furniture when the floor plan image changes
  useEffect(() => {
    if (lastAutoKeyRef.current === imageKey) return;
    lastAutoKeyRef.current = imageKey;
    void fetchDesignSuggestions();
    return () => {
      abortRef.current?.abort();
    };
  }, [imageKey, fetchDesignSuggestions]);

  const activeStyle = result?.detectedStyle ?? floorPlanDetectedStyle ?? null;

  const resolvedSuggestions = useMemo(() => {
    if (!result?.suggestions) return [];
    return result.suggestions
      .map((s) => {
        const product = productMap.get(s.productId);
        if (!product) return null;
        return { ...s, product };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }, [result, productMap]);

  return (
    <div
      id="design-suggestion-widget"
      className="mt-5 rounded-xl border border-[#E6E5E0] bg-white p-4 shadow-xs sm:p-5"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-[#ECE8DF] pb-3.5 sm:gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1E6B4F]">
            <TrendingUp className="h-3.5 w-3.5 shrink-0" />
            <span>הצעות עיצוב וריהוט טרנדי</span>
          </div>
          <h3 className="mt-0.5 text-sm font-semibold text-[#222222]">
            מותאם לסגנון האדריכלי של התוכנית
          </h3>
          <p className="mt-0.5 text-[11px] text-[#595959]">
            מקור מנותח: {result?.sourceLabelHebrew ?? sourceLabelHebrew}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchDesignSuggestions()}
            title="זהה מחדש את הסגנון האדריכלי מתמונת תוכנית הקומה"
            className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-[#FAF9F7] px-2.5 py-1.5 text-[11px] font-medium text-[#222222] whitespace-nowrap transition-colors hover:border-[#1E6B4F] hover:text-[#1E6B4F] disabled:opacity-60"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin text-[#1E6B4F]' : ''}`} />
            <span>{loading ? 'מנתח...' : 'רענן'}</span>
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="rounded-md border border-[#E6E5E0] bg-white px-2 py-1.5 text-[11px] font-medium text-[#595959] whitespace-nowrap transition-colors hover:border-[#1E6B4F] hover:text-[#222222]"
          >
            {expanded ? 'צמצם' : 'הרחב'}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-3.5 space-y-4">
          {/* Detected Architectural Style Summary */}
          {activeStyle ? (
            <div className="rounded-lg border border-[#E6E5E0] bg-[#FAF9F7] p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] text-[#595959]">
                    <Compass className="h-3.5 w-3.5 shrink-0 text-[#1E6B4F]" />
                    <span>סגנון אדריכלי שזוהה בתוכנית</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-baseline gap-x-2 text-sm font-semibold text-[#222222]">
                    <span>{activeStyle.styleNameHebrew}</span>
                    <span className="text-[11px] font-normal text-[#595959]">
                      · {activeStyle.styleNameEnglish}
                    </span>
                  </div>
                </div>

                {/* Architectural Color Palette Swatches */}
                {activeStyle.paletteHex.length > 0 && (
                  <div className="flex shrink-0 items-center gap-1 pt-0.5" aria-label="פלטת צבעים מזוהה">
                    {activeStyle.paletteHex.map((hex, i) => (
                      <span
                        key={`${hex}-${i}`}
                        title={hex}
                        className="h-4 w-4 rounded-xs border border-black/15"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                )}
              </div>

              <p className="mt-2 text-xs leading-relaxed text-[#444444]">
                {activeStyle.architecturalCuesHebrew}
              </p>

              {activeStyle.recommendedMaterialsHebrew.length > 0 && (
                <div className="mt-2 border-t border-[#E6E2D8] pt-2 text-[11px] text-[#595959]">
                  חומרים תואמים:{' '}
                  <span className="font-medium text-[#222222]">
                    {activeStyle.recommendedMaterialsHebrew.join(' · ')}
                  </span>
                </div>
              )}
            </div>
          ) : loading ? (
            <div className="rounded-lg border border-[#E6E5E0] bg-[#FAF9F7] p-3.5">
              <div className="flex items-center gap-2 text-xs font-medium text-[#1E6B4F]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>מזהה סגנון אדריכלי מתמונת תוכנית הקומה ומאתר פריטים טרנדיים...</span>
              </div>
              <div className="mt-3 space-y-2">
                <div className="h-3 w-3/4 animate-pulse rounded bg-[#E6E2D8]" />
                <div className="h-2.5 w-full animate-pulse rounded bg-[#ECEAE4]" />
              </div>
            </div>
          ) : null}

          {/* Error State */}
          {error && (
            <div className="rounded-lg border border-[#E5A99C] bg-[#FFF4F1] p-3 text-xs text-[#9A3412]">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{error}</p>
                  <button
                    type="button"
                    onClick={() => void fetchDesignSuggestions()}
                    className="mt-2 text-[11px] font-semibold text-[#9A3412] underline underline-offset-2 hover:text-[#7C2D12]"
                  >
                    נסה לנתח שוב
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Trending Compatible Furniture List */}
          {loading && resolvedSuggestions.length === 0 ? (
            <div className="space-y-2.5">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-[#ECE8DF] bg-[#FAF9F7] p-3"
                >
                  <div className="h-3 w-2/3 animate-pulse rounded bg-[#E6E2D8]" />
                  <div className="mt-2 h-2.5 w-1/2 animate-pulse rounded bg-[#ECEAE4]" />
                  <div className="mt-2 h-2.5 w-full animate-pulse rounded bg-[#F1EFEA]" />
                </div>
              ))}
            </div>
          ) : resolvedSuggestions.length > 0 ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[11px] text-[#595959]">
                <span>פריטים טרנדיים מותאמים לסגנון החדר ({resolvedSuggestions.length})</span>
                <span>גרור לתוכנית או לחץ להצבה</span>
              </div>

              {resolvedSuggestions.map((entry) => {
                const { product } = entry;
                const isPlaced = placedProductIds.has(product.id);
                return (
                  <div
                    key={product.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', product.id);
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    className="group cursor-grab rounded-lg border border-[#E6E5E0] bg-[#FAF9F7] p-3 transition-all hover:border-[#1E6B4F] hover:bg-white active:cursor-grabbing"
                  >
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex min-w-0 items-start gap-2">
                        <GripVertical className="mt-0.5 h-4 w-4 shrink-0 text-[#8A9499]" />
                        <span
                          className="mt-0.5 h-6 w-6 shrink-0 rounded-xs border border-black/15"
                          style={{ backgroundColor: product.colorHex }}
                        />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-[#222222]">
                            {product.name}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-[#595959]">
                            <span>{product.storeName}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-nums">{product.dimensions}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-nums font-semibold text-[#222222]">
                              ₪{product.price.toLocaleString('he-IL')}
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onPlaceProduct(product)}
                        className={`inline-flex w-full shrink-0 items-center justify-center gap-1 rounded border px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors sm:w-auto sm:py-1 ${
                          isPlaced
                            ? 'border-[#1E6B4F]/40 bg-[#EEF6F1] text-[#1E6B4F] hover:bg-[#1E6B4F] hover:text-white'
                            : 'border-[#1E6B4F] bg-[#1E6B4F] text-white hover:bg-[#16533C]'
                        }`}
                      >
                        {isPlaced ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                        <span>{isPlaced ? 'בתוכנית' : 'הצב בחדר'}</span>
                      </button>
                    </div>

                    {/* Compatibility & Live Trend Signal (Clean Unboxed Metadata) */}
                    <div className="mt-2 border-t border-[#ECE8DF] pt-2">
                      <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-[#1E6B4F]">
                        <span className="font-mono-nums font-semibold">
                          התאמה {entry.compatibilityScore}%
                        </span>
                        <span aria-hidden="true" className="text-[#B8B4A9]">
                          ·
                        </span>
                        <span className="font-mono-nums text-[#595959]">
                          {entry.wishlistCount > 0 || entry.plannerCount > 0
                            ? `טרנדי (${entry.wishlistCount} במועדפים · ${entry.plannerCount} בתוכניות)`
                            : 'בחירה מומלצת במלאי זמין'}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#444444]">
                        {entry.reasonHebrew}
                      </p>
                      <div className="mt-0.5 text-[10px] text-[#595959]">{entry.fitNoteHebrew}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : !loading && !error ? (
            <div className="rounded-lg border border-dashed border-[#D6D0C4] bg-[#FAF9F7] p-4 text-center text-xs text-[#595959]">
              העלו תמונת תוכנית קומה או לחצו על &quot;רענן&quot; לקבלת הצעות ריהוט טרנדיות המותאמות לסגנון החדר.
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
};
