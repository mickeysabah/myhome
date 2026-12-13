import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Download,
  FileSpreadsheet,
  FileText,
  Building2,
  CheckCircle2,
  ShoppingBag,
  Upload,
  ExternalLink,
} from 'lucide-react';
import type {
  Apartment,
  AuthUser,
  FavoriteEntry,
  HomeInventoryItem,
  InventoryStatus,
  ProcurementStatus,
  Product,
  Store,
  TenantChangeRequest,
} from '../types';
import {
  buildReportSummary,
  exportReportToCsv,
  exportReportToPdf,
  INV_STATUS_HE,
  PROC_STATUS_HE,
  type ReportSectionConfig,
} from '../utils/exportReport';
import {
  buildShoppingListEntries,
  exportBrandedShoppingListPdf,
} from '../utils/exportShoppingListPdf';

interface ReportExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  apartments: Apartment[];
  activeApartment: Apartment;
  inventory: HomeInventoryItem[];
  changeRequests: TenantChangeRequest[];
  products?: Product[];
  stores?: Store[];
  favorites?: FavoriteEntry[];
  authUser: AuthUser | null;
}

export function ReportExportModal({
  isOpen,
  onClose,
  apartments,
  activeApartment,
  inventory,
  changeRequests,
  products = [],
  stores = [],
  favorites = [],
  authUser,
}: ReportExportModalProps) {
  const isResident = authUser?.role === 'resident';
  const [selectedScope, setSelectedScope] = useState<string>(activeApartment.id);
  const [sections, setSections] = useState<ReportSectionConfig>({
    budget: true,
    categoryBreakdown: true,
    procurementChanges: true,
    inventory: true,
  });
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingShoppingPdf, setExportingShoppingPdf] = useState(false);
  const [includeFavorites, setIncludeFavorites] = useState(true);
  const [projectLogoDataUrl, setProjectLogoDataUrl] = useState<string | null>(null);
  const [projectLogoName, setProjectLogoName] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStatusMessage(null);
      if (isResident) {
        setSelectedScope(activeApartment.id);
      } else {
        setSelectedScope((prev) =>
          prev === 'all' || apartments.some((a) => a.id === prev) ? prev : activeApartment.id
        );
      }
    }
  }, [isOpen, isResident, activeApartment.id, apartments]);

  const scopedApartments = useMemo(() => {
    if (!isResident && selectedScope === 'all') {
      return apartments;
    }
    const found = apartments.find((a) => a.id === selectedScope);
    return found ? [found] : [activeApartment];
  }, [isResident, selectedScope, apartments, activeApartment]);

  const summary = useMemo(
    () => buildReportSummary(scopedApartments, inventory, changeRequests),
    [scopedApartments, inventory, changeRequests]
  );

  const shoppingTargetApartment = scopedApartments[0] ?? activeApartment;

  const shoppingPreviewEntries = useMemo(
    () =>
      buildShoppingListEntries({
        apartment: shoppingTargetApartment,
        inventory,
        products,
        stores,
        favorites,
        includeFavorites,
      }),
    [shoppingTargetApartment, inventory, products, stores, favorites, includeFavorites]
  );

  const shoppingPreviewTotal = useMemo(
    () => shoppingPreviewEntries.reduce((sum, e) => sum + e.totalPrice, 0),
    [shoppingPreviewEntries]
  );

  if (!isOpen) return null;

  const isMultiApartment = scopedApartments.length > 1;
  const scopeLabel = isMultiApartment
    ? `כל הדירות בפרויקט (${scopedApartments.length} דירות)`
    : scopedApartments[0].title;
  const fileSlug = isMultiApartment ? 'all-apartments-report' : `${scopedApartments[0].id}-report`;
  const roleLabel =
    authUser?.role === 'contractor'
      ? `דו״ח קבלן ראשי (${authUser.name})`
      : authUser?.role === 'resident'
      ? `דו״ח דייר (${authUser.name})`
      : 'תצוגת דו״ח מערכת';

  function toggleSection(key: keyof ReportSectionConfig) {
    setSections((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function handleDownloadCsv() {
    exportReportToCsv({
      apartments: scopedApartments,
      inventory,
      changeRequests,
      scopeLabel,
      fileSlug,
      roleLabel,
      sections,
    });
    setStatusMessage(`קובץ ה-CSV עבור "${scopeLabel}" הופק והורד בהצלחה.`);
  }

  async function handleDownloadPdf() {
    setExportingPdf(true);
    setStatusMessage(null);
    try {
      await exportReportToPdf({
        apartments: scopedApartments,
        inventory,
        changeRequests,
        scopeLabel,
        fileSlug,
        roleLabel,
        sections,
      });
      setStatusMessage(`דו״ח ה-PDF המפורט עבור "${scopeLabel}" הופק והורד בהצלחה.`);
    } finally {
      setExportingPdf(false);
    }
  }

  function handleUploadProjectLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProjectLogoDataUrl(reader.result);
        setProjectLogoName(file.name);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  async function handleDownloadBrandedShoppingList() {
    setExportingShoppingPdf(true);
    setStatusMessage(null);
    try {
      const result = await exportBrandedShoppingListPdf({
        apartment: shoppingTargetApartment,
        inventory,
        products,
        stores,
        favorites,
        includeFavorites,
        projectLogoDataUrl,
        preparedByLabel: roleLabel,
      });
      setStatusMessage(
        `רשימת הקניות הסופית הממותגת עבור ${shoppingTargetApartment.title} (${result.itemsCount} פריטים · ₪${result.totalCost.toLocaleString('he-IL')}) הופקה כקובץ PDF עם לוגו, תמונות וקישורים ישירים לרכש.`
      );
    } finally {
      setExportingShoppingPdf(false);
    }
  }

  const anySectionSelected =
    sections.budget ||
    sections.categoryBreakdown ||
    sections.procurementChanges ||
    sections.inventory;

  const utilizationBarWidth = Math.max(0, Math.min(100, summary.overallUtilizationPct));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#101C20]/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-export-title"
    >
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-[#DDD6C9] bg-white shadow-xl">
        {/* Modal Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E6E0D4] bg-[#FAF9F7] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#C9D8DC] bg-[#EDF5F1] text-[#1E6B4F]">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h2 id="report-export-title" className="font-display text-xl font-medium text-[#222222]">
                הפקת דו״ח תקציב וסטטוס רכש
              </h2>
              <p className="text-xs text-[#595959]">
                {roleLabel} · הורדה מיידית בפורמט PDF מעוצב או CSV לאקסל
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="סגור חלון הפקת דו״ח"
            className="rounded-lg border border-[#E6E0D4] bg-white p-2 text-[#595959] transition-colors hover:border-[#1E6B4F] hover:text-[#1E6B4F]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-6 p-6">
          {/* Scope Selector */}
          <div className="rounded-xl border border-[#E6E0D4] bg-[#FAF9F7] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-medium text-[#595959]">
                <Building2 className="h-4 w-4 text-[#1E6B4F]" />
                <span>טווח הדירות בדו״ח:</span>
              </div>

              {isResident ? (
                <div className="text-sm font-semibold text-[#222222]">
                  {activeApartment.title} · {activeApartment.projectName}
                </div>
              ) : (
                <select
                  value={selectedScope}
                  onChange={(e) => setSelectedScope(e.target.value)}
                  className="rounded-lg border border-[#DCDAD3] bg-white px-3.5 py-2 text-sm font-medium text-[#222222] focus:border-[#1E6B4F] focus:outline-none"
                >
                  <option value="all">כל הדירות בפרויקט ({apartments.length} דירות · מבט קבלן מלא)</option>
                  {apartments.map((apt) => (
                    <option key={apt.id} value={apt.id}>
                      {apt.title} ({apt.residentName} · {apt.projectName})
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Live Budget Summary Preview */}
          <div>
            <div className="mb-2.5 flex items-center justify-between text-xs text-[#595959]">
              <span className="font-medium text-[#222222]">תמונת תקציב נוכחית לפני הפקה</span>
              <span className="font-mono-nums">
                ניצול מסגרת: {summary.overallUtilizationPct}%
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-[#E6E0D4] bg-white p-3.5">
                <div className="text-[11px] text-[#595959]">תקציב מאושר</div>
                <div className="mt-1 font-mono-nums text-lg font-bold text-[#222222]">
                  ₪{summary.totalBudgetLimit.toLocaleString('he-IL')}
                </div>
              </div>
              <div className="rounded-xl border border-[#E6E0D4] bg-white p-3.5">
                <div className="text-[11px] text-[#595959]">רכש ומלאי בדירה</div>
                <div className="mt-1 font-mono-nums text-lg font-bold text-[#1E6B4F]">
                  ₪{summary.totalInventorySpend.toLocaleString('he-IL')}
                </div>
              </div>
              <div className="rounded-xl border border-[#E6E0D4] bg-white p-3.5">
                <div className="text-[11px] text-[#595959]">שינויים פתוחים</div>
                <div className="mt-1 font-mono-nums text-lg font-bold text-[#B45309]">
                  ₪{summary.totalOpenChangesSpend.toLocaleString('he-IL')}
                </div>
              </div>
              <div className="rounded-xl border border-[#E6E0D4] bg-white p-3.5">
                <div className="text-[11px] text-[#595959]">יתרה זמינה</div>
                <div
                  className={`mt-1 font-mono-nums text-lg font-bold ${
                    summary.totalRemaining >= 0 ? 'text-[#2D6A4F]' : 'text-[#B91C1C]'
                  }`}
                >
                  ₪{summary.totalRemaining.toLocaleString('he-IL')}
                </div>
              </div>
            </div>

            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#ECE7DD]">
              <div
                className={`h-full transition-all ${
                  summary.totalRemaining < 0
                    ? 'bg-[#B91C1C]'
                    : summary.overallUtilizationPct >= 85
                    ? 'bg-[#B45309]'
                    : 'bg-[#1E6B4F]'
                }`}
                style={{ width: `${utilizationBarWidth}%` }}
              />
            </div>
          </div>

          {/* Live Procurement Status Preview (Inventory + Tenant Changes) */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-[#D4E2E5] bg-[#F4F8F9] p-4">
              <div className="mb-2.5 text-xs font-semibold text-[#1E6B4F]">
                סטטוס רכש מלאי והזמנות ({summary.scopedInventory.length} שורות)
              </div>
              <div className="space-y-1.5 text-xs">
                {(['pending_approval', 'ordered', 'in_transit', 'installed'] as InventoryStatus[]).map(
                  (st) => {
                    const bucket = summary.inventoryStatusCounts[st];
                    return (
                      <div key={st} className="flex items-center justify-between text-[#334E56]">
                        <span>{INV_STATUS_HE[st]}</span>
                        <span className="font-mono-nums font-medium text-[#222222]">
                          {bucket.items} ({bucket.units} יח׳) · ₪{bucket.total.toLocaleString('he-IL')}
                        </span>
                      </div>
                    );
                  }
                )}
              </div>
            </div>

            <div className="rounded-xl border border-[#E6DFD1] bg-[#FAF7F0] p-4">
              <div className="mb-2.5 text-xs font-semibold text-[#8A4F10]">
                סטטוס רכש שינויי דיירים ({summary.scopedChanges.length} בקשות)
              </div>
              <div className="space-y-1.5 text-xs">
                {(
                  ['not_ordered', 'ordered_from_store', 'delivered_to_site', 'installed'] as ProcurementStatus[]
                ).map((st) => {
                  const bucket = summary.changeProcurementCounts[st];
                  return (
                    <div key={st} className="flex items-center justify-between text-[#595959]">
                      <span>{PROC_STATUS_HE[st]}</span>
                      <span className="font-mono-nums font-medium text-[#222222]">
                        {bucket.count} בקשות · ₪{bucket.total.toLocaleString('he-IL')}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Branded Final Resident Shopping List PDF Card */}
          <div className="rounded-xl border border-[#C5DDD0] bg-gradient-to-l from-[#F3FAF6] via-white to-[#F7FBF9] p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-lg">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#1E6B4F]">
                  <ShoppingBag className="h-4 w-4" />
                  <span>רשימת קניות סופית ממותגת לדייר (PDF)</span>
                </div>
                <h3 className="mt-1 font-display text-lg font-medium text-[#222222]">
                  ייצוא ממותג עם לוגו הפרויקט, תמונות מוצרים, מחירים וקישורים ישירים לרכש
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#595959]">
                  מפיק מסמך PDF מעוצב עבור <strong>{shoppingTargetApartment.title}</strong> ({shoppingTargetApartment.projectName}) עם תמונת כל מוצר, מידות, מחיר כולל וכפתור לחיץ ישירות לדף הרכש באתר החנות.
                </p>
              </div>

              <div className="rounded-lg border border-[#D4E4DC] bg-white px-4 py-2.5 text-left">
                <div className="text-[11px] text-[#595959]">ברשימת הקניות</div>
                <div className="font-mono-nums text-base font-bold text-[#1E6B4F]">
                  {shoppingPreviewEntries.length} פריטים · ₪{shoppingPreviewTotal.toLocaleString('he-IL')}
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#DFECE5] pt-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="btn-secondary cursor-pointer px-3 py-1.5 text-xs whitespace-nowrap">
                  <Upload className="h-3.5 w-3.5 text-[#1E6B4F]" />
                  <span>{projectLogoDataUrl ? 'החלף לוגו פרויקט' : 'העלה לוגו פרויקט (אופציונלי)'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={handleUploadProjectLogo}
                    className="hidden"
                  />
                </label>

                {projectLogoDataUrl && (
                  <div className="flex items-center gap-2 rounded-lg border border-[#D4E4DC] bg-white px-2.5 py-1">
                    <img
                      src={projectLogoDataUrl}
                      alt="תצוגה מקדימה של לוגו הפרויקט"
                      className="h-6 w-6 rounded object-contain"
                    />
                    <span className="max-w-[120px] truncate text-[11px] text-[#3C4F56]">
                      {projectLogoName || 'לוגו הועלה'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setProjectLogoDataUrl(null);
                        setProjectLogoName('');
                      }}
                      className="text-[11px] text-[#9A3412] hover:underline"
                    >
                      הסר
                    </button>
                  </div>
                )}

                <label className="flex cursor-pointer items-center gap-2 text-xs text-[#333333]">
                  <input
                    type="checkbox"
                    checked={includeFavorites}
                    onChange={(e) => setIncludeFavorites(e.target.checked)}
                    className="h-4 w-4 accent-[#1E6B4F]"
                  />
                  <span>כלול גם פריטים שמורים ב-Ideabook</span>
                </label>
              </div>

              <button
                type="button"
                disabled={exportingShoppingPdf}
                onClick={handleDownloadBrandedShoppingList}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1E6B4F] px-5 py-2.5 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#16533D] disabled:opacity-60"
              >
                <Download className="h-4 w-4" />
                <span>
                  {exportingShoppingPdf ? 'מפיק רשימת קניות ממותגת...' : 'הורד רשימת קניות ממותגת (PDF)'}
                </span>
              </button>
            </div>

            {shoppingPreviewEntries.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#4A6158]">
                <span className="inline-flex items-center gap-1">
                  <ExternalLink className="h-3 w-3" />
                  כולל {shoppingPreviewEntries.length} קישורים לחיצים ישירים לאתרי החנויות
                </span>
                <span>·</span>
                <span>
                  {projectLogoDataUrl
                    ? 'ישולב הלוגו המותאם שהעלית בראש המסמך'
                    : `ישולב סמל ממותג אוטומטי עבור "${shoppingTargetApartment.projectName}"`}
                </span>
              </div>
            )}
          </div>

          {/* Section Inclusion Checkboxes */}
          <div className="rounded-xl border border-[#E6E0D4] bg-white p-4">
            <div className="mb-3 text-xs font-semibold text-[#222222]">
              סעיפים שיכללו בדו״ח המופק:
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[#ECE7DD] bg-[#FAF9F7] px-3 py-2 text-xs text-[#222222] transition-colors hover:border-[#1E6B4F]/50">
                <input
                  type="checkbox"
                  checked={sections.budget}
                  onChange={() => toggleSection('budget')}
                  className="h-4 w-4 accent-[#1E6B4F]"
                />
                <span>סיכום תקציב ויתרות לפי דירה</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[#ECE7DD] bg-[#FAF9F7] px-3 py-2 text-xs text-[#222222] transition-colors hover:border-[#1E6B4F]/50">
                <input
                  type="checkbox"
                  checked={sections.categoryBreakdown}
                  onChange={() => toggleSection('categoryBreakdown')}
                  className="h-4 w-4 accent-[#1E6B4F]"
                />
                <span>פילוח תקציב לפי קטגוריות וספקים</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[#ECE7DD] bg-[#FAF9F7] px-3 py-2 text-xs text-[#222222] transition-colors hover:border-[#1E6B4F]/50">
                <input
                  type="checkbox"
                  checked={sections.procurementChanges}
                  onChange={() => toggleSection('procurementChanges')}
                  className="h-4 w-4 accent-[#1E6B4F]"
                />
                <span>מעקב אישור ורכש שינויי דיירים</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[#ECE7DD] bg-[#FAF9F7] px-3 py-2 text-xs text-[#222222] transition-colors hover:border-[#1E6B4F]/50">
                <input
                  type="checkbox"
                  checked={sections.inventory}
                  onChange={() => toggleSection('inventory')}
                  className="h-4 w-4 accent-[#1E6B4F]"
                />
                <span>פירוט מלאי פריטים ואספקה בדירה</span>
              </label>
            </div>
          </div>

          {statusMessage && (
            <div className="flex items-center gap-2 rounded-lg border border-[#A7D7C5] bg-[#EEF9F4] px-4 py-2.5 text-xs font-medium text-[#1D5B42]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#ECE7DD] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-4 py-2.5 text-xs font-medium text-[#595959] transition-colors hover:bg-[#F4F1EA] hover:text-[#222222]"
            >
              סגירה
            </button>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleDownloadCsv}
                disabled={!anySectionSelected}
                className="btn-secondary px-5 py-2.5 text-xs whitespace-nowrap"
              >
                <FileSpreadsheet className="h-4 w-4 text-[#2D6A4F]" />
                <span>הורד דוח CSV מיידי</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={exportingPdf || !anySectionSelected}
                className="btn-primary px-5 py-2.5 text-xs whitespace-nowrap"
              >
                <Download className="h-4 w-4" />
                <span>{exportingPdf ? 'מפיק קובץ PDF...' : 'הורד דוח PDF מפורט'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
