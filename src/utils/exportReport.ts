import { jsPDF } from 'jspdf';
import type {
  Apartment,
  ChangeStatus,
  HomeInventoryItem,
  InventoryStatus,
  ProcurementStatus,
  TenantChangeRequest,
} from '../types';

export const CHANGE_STATUS_HE: Record<ChangeStatus, string> = {
  pending: 'ממתין לאישור קבלן',
  approved: 'אושר לביצוע',
  revision_requested: 'נדרש תיקון דייר',
  rejected: 'נדחה',
};

export const PROC_STATUS_HE: Record<ProcurementStatus, string> = {
  not_ordered: 'טרם הוזמן מהחנות',
  ordered_from_store: 'הוזמן אצל הספק',
  delivered_to_site: 'סופק לאתר הבנייה',
  installed: 'הותקן בדירה',
};

export const INV_STATUS_HE: Record<InventoryStatus, string> = {
  pending_approval: 'ממתין לאישור קבלן',
  ordered: 'הוזמן מהחנות',
  in_transit: 'בדרך לאתר',
  installed: 'הותקן בדירה',
};

export interface ReportSectionConfig {
  budget: boolean;
  categoryBreakdown: boolean;
  procurementChanges: boolean;
  inventory: boolean;
}

const DEFAULT_SECTIONS: ReportSectionConfig = {
  budget: true,
  categoryBreakdown: true,
  procurementChanges: true,
  inventory: true,
};

export interface ExportReportOptions {
  apartments: Apartment[];
  inventory: HomeInventoryItem[];
  changeRequests: TenantChangeRequest[];
  scopeLabel: string;
  fileSlug: string;
  roleLabel?: string;
  sections?: Partial<ReportSectionConfig>;
}

export interface ApartmentBudgetBreakdown {
  apartment: Apartment;
  inventorySpend: number;
  openChangesSpend: number;
  rejectedChangesSpend: number;
  totalCommitted: number;
  remaining: number;
  utilizationPct: number;
}

export interface CategorySpendRow {
  category: string;
  inventoryTotal: number;
  changesTotal: number;
  combinedTotal: number;
  itemCount: number;
  sharePct: number;
}

export interface SupplierSpendRow {
  storeName: string;
  inventoryTotal: number;
  changesTotal: number;
  combinedTotal: number;
  entriesCount: number;
}

export interface ReportSummaryMetrics {
  breakdowns: ApartmentBudgetBreakdown[];
  totalBudgetLimit: number;
  totalInventorySpend: number;
  totalOpenChangesSpend: number;
  totalCommittedSpend: number;
  totalRemaining: number;
  overallUtilizationPct: number;
  scopedChanges: TenantChangeRequest[];
  scopedInventory: HomeInventoryItem[];
  changeProcurementCounts: Record<ProcurementStatus, { count: number; total: number }>;
  changeApprovalCounts: Record<ChangeStatus, { count: number; total: number }>;
  inventoryStatusCounts: Record<InventoryStatus, { items: number; units: number; total: number }>;
  categoryBreakdown: CategorySpendRow[];
  supplierBreakdown: SupplierSpendRow[];
}

export function computeApartmentBudgetBreakdown(
  apt: Apartment,
  inventory: HomeInventoryItem[],
  changeRequests: TenantChangeRequest[]
): ApartmentBudgetBreakdown {
  const inventorySpend = inventory
    .filter((i) => i.apartmentId === apt.id)
    .reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);

  const openChangesSpend = changeRequests
    .filter(
      (c) =>
        c.apartmentId === apt.id &&
        c.status !== 'rejected' &&
        c.procurementStatus === 'not_ordered'
    )
    .reduce((sum, c) => sum + c.estimatedCost, 0);

  const rejectedChangesSpend = changeRequests
    .filter((c) => c.apartmentId === apt.id && c.status === 'rejected')
    .reduce((sum, c) => sum + c.estimatedCost, 0);

  const totalCommitted = inventorySpend + openChangesSpend;
  const remaining = apt.budgetLimit - totalCommitted;
  const utilizationPct =
    apt.budgetLimit > 0 ? Math.round((totalCommitted / apt.budgetLimit) * 100) : 0;

  return {
    apartment: apt,
    inventorySpend,
    openChangesSpend,
    rejectedChangesSpend,
    totalCommitted,
    remaining,
    utilizationPct,
  };
}

export function buildReportSummary(
  apartments: Apartment[],
  inventory: HomeInventoryItem[],
  changeRequests: TenantChangeRequest[]
): ReportSummaryMetrics {
  const aptIds = new Set(apartments.map((a) => a.id));
  const scopedChanges = changeRequests.filter((c) => aptIds.has(c.apartmentId));
  const scopedInventory = inventory.filter((i) => aptIds.has(i.apartmentId));

  const breakdowns = apartments.map((apt) =>
    computeApartmentBudgetBreakdown(apt, scopedInventory, scopedChanges)
  );

  const totalBudgetLimit = breakdowns.reduce((s, b) => s + b.apartment.budgetLimit, 0);
  const totalInventorySpend = breakdowns.reduce((s, b) => s + b.inventorySpend, 0);
  const totalOpenChangesSpend = breakdowns.reduce((s, b) => s + b.openChangesSpend, 0);
  const totalCommittedSpend = totalInventorySpend + totalOpenChangesSpend;
  const totalRemaining = totalBudgetLimit - totalCommittedSpend;
  const overallUtilizationPct =
    totalBudgetLimit > 0 ? Math.round((totalCommittedSpend / totalBudgetLimit) * 100) : 0;

  const changeProcurementCounts: Record<ProcurementStatus, { count: number; total: number }> = {
    not_ordered: { count: 0, total: 0 },
    ordered_from_store: { count: 0, total: 0 },
    delivered_to_site: { count: 0, total: 0 },
    installed: { count: 0, total: 0 },
  };
  const changeApprovalCounts: Record<ChangeStatus, { count: number; total: number }> = {
    pending: { count: 0, total: 0 },
    approved: { count: 0, total: 0 },
    revision_requested: { count: 0, total: 0 },
    rejected: { count: 0, total: 0 },
  };

  for (const chg of scopedChanges) {
    changeProcurementCounts[chg.procurementStatus].count += 1;
    changeProcurementCounts[chg.procurementStatus].total += chg.estimatedCost;
    changeApprovalCounts[chg.status].count += 1;
    changeApprovalCounts[chg.status].total += chg.estimatedCost;
  }

  const inventoryStatusCounts: Record<InventoryStatus, { items: number; units: number; total: number }> = {
    pending_approval: { items: 0, units: 0, total: 0 },
    ordered: { items: 0, units: 0, total: 0 },
    in_transit: { items: 0, units: 0, total: 0 },
    installed: { items: 0, units: 0, total: 0 },
  };

  for (const item of scopedInventory) {
    const bucket = inventoryStatusCounts[item.status];
    bucket.items += 1;
    bucket.units += item.quantity;
    bucket.total += item.quantity * item.unitPrice;
  }

  // Category breakdown (combines inventory category + open non-rejected change types)
  const catMap = new Map<string, { inv: number; chg: number; count: number }>();
  for (const item of scopedInventory) {
    const key = item.category || 'כללי';
    const cur = catMap.get(key) ?? { inv: 0, chg: 0, count: 0 };
    cur.inv += item.quantity * item.unitPrice;
    cur.count += item.quantity;
    catMap.set(key, cur);
  }
  for (const chg of scopedChanges) {
    if (chg.status === 'rejected' || chg.procurementStatus !== 'not_ordered') continue;
    const key = chg.changeType || 'שינויי דיירים';
    const cur = catMap.get(key) ?? { inv: 0, chg: 0, count: 0 };
    cur.chg += chg.estimatedCost;
    cur.count += 1;
    catMap.set(key, cur);
  }

  const categoryBreakdown: CategorySpendRow[] = Array.from(catMap.entries())
    .map(([category, v]) => {
      const combined = v.inv + v.chg;
      return {
        category,
        inventoryTotal: v.inv,
        changesTotal: v.chg,
        combinedTotal: combined,
        itemCount: v.count,
        sharePct: totalCommittedSpend > 0 ? Math.round((combined / totalCommittedSpend) * 100) : 0,
      };
    })
    .sort((a, b) => b.combinedTotal - a.combinedTotal);

  // Supplier breakdown
  const storeMap = new Map<string, { inv: number; chg: number; count: number }>();
  for (const item of scopedInventory) {
    const key = item.storeName || 'ספק לא משויך';
    const cur = storeMap.get(key) ?? { inv: 0, chg: 0, count: 0 };
    cur.inv += item.quantity * item.unitPrice;
    cur.count += 1;
    storeMap.set(key, cur);
  }
  for (const chg of scopedChanges) {
    if (chg.status === 'rejected') continue;
    const key = chg.storeName || 'קניון myhome';
    const cur = storeMap.get(key) ?? { inv: 0, chg: 0, count: 0 };
    if (chg.procurementStatus === 'not_ordered') {
      cur.chg += chg.estimatedCost;
    }
    cur.count += 1;
    storeMap.set(key, cur);
  }

  const supplierBreakdown: SupplierSpendRow[] = Array.from(storeMap.entries())
    .map(([storeName, v]) => ({
      storeName,
      inventoryTotal: v.inv,
      changesTotal: v.chg,
      combinedTotal: v.inv + v.chg,
      entriesCount: v.count,
    }))
    .sort((a, b) => b.combinedTotal - a.combinedTotal);

  return {
    breakdowns,
    totalBudgetLimit,
    totalInventorySpend,
    totalOpenChangesSpend,
    totalCommittedSpend,
    totalRemaining,
    overallUtilizationPct,
    scopedChanges,
    scopedInventory,
    changeProcurementCounts,
    changeApprovalCounts,
    inventoryStatusCounts,
    categoryBreakdown,
    supplierBreakdown,
  };
}

function sanitizeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  const formulaSafe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

function formatDateHe(isoOrYmd: string): string {
  const d = new Date(isoOrYmd);
  if (Number.isNaN(d.getTime())) return isoOrYmd;
  return d.toLocaleDateString('he-IL');
}

function formatDateTimeHe(date = new Date()): string {
  return `${date.toLocaleDateString('he-IL')} ${date.toLocaleTimeString('he-IL', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportReportToCsv(opts: ExportReportOptions): void {
  const sections: ReportSectionConfig = { ...DEFAULT_SECTIONS, ...opts.sections };
  const summary = buildReportSummary(opts.apartments, opts.inventory, opts.changeRequests);
  const rows: (string | number)[][] = [];
  const generatedAt = formatDateTimeHe();

  rows.push([
    'myhome - דו"ח תקציב מפורט וסטטוס רכש עדכני',
    opts.scopeLabel,
    opts.roleLabel ?? 'דו"ח מערכת',
    `הופק בתאריך: ${generatedAt}`,
  ]);

  if (sections.budget) {
    rows.push([]);
    rows.push(['סיכום תקציב ויתרות לפי דירה']);
    rows.push([
      'דירה',
      'פרויקט',
      'סוג מסלול',
      'שם דייר',
      'קבלן',
      'מועד סגירת שינויים',
      'תקציב מאושר (ש"ח)',
      'הזמנות ומלאי בדירה (ש"ח)',
      'שינויי דיירים פתוחים (ש"ח)',
      'סה"כ נוצל ומחויב (ש"ח)',
      'יתרה זמינה (ש"ח)',
      'אחוז ניצול',
    ]);

    for (const b of summary.breakdowns) {
      rows.push([
        b.apartment.title,
        b.apartment.projectName,
        b.apartment.type === 'contractor' ? 'דירה חדשה מקבלן' : 'דירה בשיפוץ',
        b.apartment.residentName,
        b.apartment.contractorName,
        b.apartment.cutoffDate,
        b.apartment.budgetLimit,
        b.inventorySpend,
        b.openChangesSpend,
        b.totalCommitted,
        b.remaining,
        `${b.utilizationPct}%`,
      ]);
    }

    if (summary.breakdowns.length > 1) {
      rows.push([
        'סה"כ פרויקט מצטבר',
        `${summary.breakdowns.length} דירות`,
        '-',
        '-',
        '-',
        '-',
        summary.totalBudgetLimit,
        summary.totalInventorySpend,
        summary.totalOpenChangesSpend,
        summary.totalCommittedSpend,
        summary.totalRemaining,
        `${summary.overallUtilizationPct}%`,
      ]);
    }
  }

  rows.push([]);
  rows.push(['סיכום סטטוס רכש נוכחי - מלאי פריטים בדירה']);
  rows.push(['סטטוס רכש בדירה', 'מספר שורות פריטים', 'סה"כ יחידות', 'שווי כולל (ש"ח)']);
  (['pending_approval', 'ordered', 'in_transit', 'installed'] as InventoryStatus[]).forEach((st) => {
    const bucket = summary.inventoryStatusCounts[st];
    rows.push([INV_STATUS_HE[st], bucket.items, bucket.units, bucket.total]);
  });

  rows.push([]);
  rows.push(['סיכום סטטוס רכש נוכחי - שינויי דיירים']);
  rows.push(['שלב רכש ואספקה', 'מספר בקשות', 'סכום כולל (ש"ח)']);
  (['not_ordered', 'ordered_from_store', 'delivered_to_site', 'installed'] as ProcurementStatus[]).forEach(
    (status) => {
      const bucket = summary.changeProcurementCounts[status];
      rows.push([PROC_STATUS_HE[status], bucket.count, bucket.total]);
    }
  );

  rows.push([]);
  rows.push(['סיכום סטטוס אישור קבלן לשינויי דיירים']);
  rows.push(['סטטוס אישור', 'מספר בקשות', 'סכום כולל (ש"ח)']);
  (['pending', 'approved', 'revision_requested', 'rejected'] as ChangeStatus[]).forEach((status) => {
    const bucket = summary.changeApprovalCounts[status];
    rows.push([CHANGE_STATUS_HE[status], bucket.count, bucket.total]);
  });

  if (sections.categoryBreakdown) {
    rows.push([]);
    rows.push(['פילוח תקציב לפי קטגוריה']);
    rows.push([
      'קטגוריה',
      'פריטים ובקשות',
      'מלאי והזמנות (ש"ח)',
      'שינויים פתוחים (ש"ח)',
      'סה"כ קטגוריה (ש"ח)',
      'שיעור מהניצול',
    ]);
    for (const cat of summary.categoryBreakdown) {
      rows.push([
        cat.category,
        cat.itemCount,
        cat.inventoryTotal,
        cat.changesTotal,
        cat.combinedTotal,
        `${cat.sharePct}%`,
      ]);
    }

    rows.push([]);
    rows.push(['פילוח רכש לפי חנות / ספק']);
    rows.push([
      'חנות / ספק',
      'פריטים ובקשות',
      'מלאי והזמנות (ש"ח)',
      'שינויים פתוחים (ש"ח)',
      'סה"כ ספק (ש"ח)',
    ]);
    for (const sup of summary.supplierBreakdown) {
      rows.push([
        sup.storeName,
        sup.entriesCount,
        sup.inventoryTotal,
        sup.changesTotal,
        sup.combinedTotal,
      ]);
    }
  }

  if (sections.procurementChanges) {
    rows.push([]);
    rows.push(['מעקב שינויי דיירים וסטטוס רכש']);
    rows.push([
      'מזהה',
      'דירה',
      'דייר',
      'סוג שינוי',
      'כותרת',
      'חנות / ספק',
      'עלות משוערת (ש"ח)',
      'סטטוס אישור קבלן',
      'סטטוס רכש ואספקה',
      'הערות קבלן',
      'עדכון אחרון',
    ]);

    for (const chg of summary.scopedChanges) {
      rows.push([
        chg.id,
        chg.apartmentTitle,
        chg.residentName,
        chg.changeType,
        chg.title,
        chg.storeName,
        chg.estimatedCost,
        CHANGE_STATUS_HE[chg.status],
        PROC_STATUS_HE[chg.procurementStatus],
        chg.contractorNote,
        formatDateHe(chg.updatedAt),
      ]);
    }
  }

  if (sections.inventory) {
    rows.push([]);
    rows.push(['מלאי פריטים וסטטוס רכש עדכני בדירה']);
    rows.push([
      'מק"ט',
      'דירה',
      'חדר',
      'קטגוריה',
      'פריט',
      'חנות ספק',
      'כמות',
      'מחיר יחידה (ש"ח)',
      'שווי כולל (ש"ח)',
      'סטטוס רכש בדירה',
      'עדכון אחרון',
    ]);

    for (const item of summary.scopedInventory) {
      const aptTitle =
        opts.apartments.find((a) => a.id === item.apartmentId)?.title ?? item.apartmentId;
      rows.push([
        item.sku,
        aptTitle,
        item.room,
        item.category,
        item.productName,
        item.storeName,
        item.quantity,
        item.unitPrice,
        item.quantity * item.unitPrice,
        INV_STATUS_HE[item.status],
        formatDateHe(item.updatedAt),
      ]);
    }
  }

  const csvBody = rows.map((r) => r.map(sanitizeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([`\uFEFF${csvBody}`], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, `myhome-${opts.fileSlug}-${new Date().toISOString().slice(0, 10)}.csv`);
}

// High-DPI A4 Canvas PDF generator with native RTL Hebrew rendering
const PAGE_W = 1240;
const PAGE_H = 1754;
const MARGIN_X = 72;
const MARGIN_TOP = 72;
const MARGIN_BOTTOM = 72;

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}...`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}...`;
}

function formatIls(amount: number): string {
  return `₪${Math.round(amount).toLocaleString('he-IL')}`;
}

export async function exportReportToPdf(opts: ExportReportOptions): Promise<void> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const sections: ReportSectionConfig = { ...DEFAULT_SECTIONS, ...opts.sections };
  const summary = buildReportSummary(opts.apartments, opts.inventory, opts.changeRequests);
  const pages: HTMLCanvasElement[] = [];

  const createPage = () => {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    ctx.direction = 'rtl';
    ctx.textBaseline = 'top';
    pages.push(canvas);
    return ctx;
  };

  let ctx = createPage();
  let y = MARGIN_TOP;

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > PAGE_H - MARGIN_BOTTOM) {
      ctx = createPage();
      y = MARGIN_TOP;
    }
  };

  const rightX = PAGE_W - MARGIN_X;
  const contentW = PAGE_W - MARGIN_X * 2; // 1096px
  const generatedAt = formatDateTimeHe();

  // Header
  ctx.fillStyle = '#0F4C5C';
  ctx.font = '700 34px "Frank Ruhl Libre", Georgia, serif';
  ctx.textAlign = 'right';
  ctx.fillText('myhome', rightX, y);

  ctx.fillStyle = '#4D5D63';
  ctx.font = '500 16px "Heebo", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(
    `${opts.roleLabel ? `${opts.roleLabel} · ` : ''}הופק: ${generatedAt}`,
    MARGIN_X,
    y + 10
  );

  y += 44;
  ctx.fillStyle = '#182226';
  ctx.font = '700 24px "Heebo", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(
    truncateText(ctx, `דו״ח תקציב מפורט וסטטוס רכש — ${opts.scopeLabel}`, contentW),
    rightX,
    y
  );

  y += 40;
  ctx.strokeStyle = '#D6D0C4';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(MARGIN_X, y);
  ctx.lineTo(rightX, y);
  ctx.stroke();
  y += 24;

  // Aggregate Project Budget Summary Card when multi-apartment or overall summary
  if (sections.budget) {
    if (summary.breakdowns.length > 1) {
      ensureSpace(150);
      ctx.fillStyle = '#0F4C5C';
      ctx.fillRect(MARGIN_X, y, contentW, 128);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 18px "Heebo", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(
        `סיכום תקציב מצרפי לפרויקט (${summary.breakdowns.length} דירות)`,
        rightX - 20,
        y + 16
      );

      const aggMetrics = [
        { label: 'סה״כ מסגרת תקציב', val: formatIls(summary.totalBudgetLimit) },
        { label: 'מלאי והזמנות בדירות', val: formatIls(summary.totalInventorySpend) },
        { label: 'שינויים פתוחים', val: formatIls(summary.totalOpenChangesSpend) },
        { label: 'סה״כ נוצל ומחויב', val: formatIls(summary.totalCommittedSpend) },
        {
          label: 'יתרה זמינה כוללת',
          val: `${formatIls(summary.totalRemaining)} (${summary.overallUtilizationPct}%)`,
        },
      ];
      const aggColW = (contentW - 40) / 5;
      aggMetrics.forEach((m, idx) => {
        const mx = rightX - 20 - idx * aggColW;
        ctx.fillStyle = '#B8D4DB';
        ctx.font = '400 13px "Heebo", sans-serif';
        ctx.fillText(m.label, mx, y + 54);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 18px "Heebo", sans-serif';
        ctx.fillText(m.val, mx, y + 78);
      });
      y += 148;
    }

    // Per-Apartment Budget Cards with split spend & progress bar
    for (const b of summary.breakdowns) {
      ensureSpace(172);
      const apt = b.apartment;
      const clampedPct = Math.max(0, Math.min(100, b.utilizationPct));

      ctx.fillStyle = '#FAF8F4';
      ctx.fillRect(MARGIN_X, y, contentW, 148);
      ctx.strokeStyle = '#D6D0C4';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(MARGIN_X, y, contentW, 148);

      ctx.fillStyle = '#182226';
      ctx.font = '700 19px "Heebo", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`${apt.title} · ${apt.projectName}`, rightX - 20, y + 16);

      ctx.fillStyle = '#4D5D63';
      ctx.font = '400 14px "Heebo", sans-serif';
      ctx.fillText(
        `דייר: ${apt.residentName} · קבלן: ${apt.contractorName} · מסלול: ${
          apt.type === 'contractor' ? 'דירה מקבלן' : 'שיפוץ'
        } · סגירת שינויים: ${apt.cutoffDate}`,
        rightX - 20,
        y + 44
      );

      const colW = (contentW - 40) / 5;
      const metrics = [
        { label: 'תקציב מאושר', val: formatIls(apt.budgetLimit), color: '#182226' },
        { label: 'הזמנות ומלאי', val: formatIls(b.inventorySpend), color: '#0F4C5C' },
        { label: 'שינויים פתוחים', val: formatIls(b.openChangesSpend), color: '#B45309' },
        { label: 'סה״כ נוצל', val: `${formatIls(b.totalCommitted)} (${b.utilizationPct}%)`, color: '#182226' },
        {
          label: 'יתרה זמינה',
          val: formatIls(b.remaining),
          color: b.remaining >= 0 ? '#2D6A4F' : '#B91C1C',
        },
      ];

      metrics.forEach((m, idx) => {
        const mx = rightX - 20 - idx * colW;
        ctx.fillStyle = '#5B686E';
        ctx.font = '400 13px "Heebo", sans-serif';
        ctx.fillText(m.label, mx, y + 74);

        ctx.fillStyle = m.color;
        ctx.font = '700 17px "Heebo", sans-serif';
        ctx.fillText(m.val, mx, y + 95);
      });

      // Utilization bar at bottom of card
      const barX = MARGIN_X + 20;
      const barY = y + 126;
      const barW = contentW - 40;
      ctx.fillStyle = '#E6E0D4';
      ctx.fillRect(barX, barY, barW, 8);
      const fillW = Math.round((barW * clampedPct) / 100);
      ctx.fillStyle = b.remaining < 0 ? '#B91C1C' : b.utilizationPct >= 85 ? '#B45309' : '#0F4C5C';
      ctx.fillRect(barX + (barW - fillW), barY, fillW, 8);

      y += 166;
    }
  }

  // Dual Procurement Status Summary Strip (Inventory + Tenant Changes + Contractor Approvals)
  ensureSpace(220);
  ctx.fillStyle = '#EEF4F5';
  ctx.fillRect(MARGIN_X, y, contentW, 198);
  ctx.strokeStyle = '#C9D8DC';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(MARGIN_X, y, contentW, 198);

  ctx.fillStyle = '#0F4C5C';
  ctx.font = '700 16px "Heebo", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('תמונת מצב סטטוס רכש נוכחית (מלאי דירה + שינויי דיירים)', rightX - 20, y + 14);

  // Row 1: Inventory Procurement Stages
  ctx.fillStyle = '#334E56';
  ctx.font = '700 13px "Heebo", sans-serif';
  ctx.fillText('פריטי מלאי והזמנות מחנויות הקניון:', rightX - 20, y + 42);

  const invOrder: InventoryStatus[] = ['pending_approval', 'ordered', 'in_transit', 'installed'];
  const procColW = (contentW - 40) / 4;
  invOrder.forEach((st, idx) => {
    const bucket = summary.inventoryStatusCounts[st];
    const mx = rightX - 20 - idx * procColW;

    ctx.fillStyle = '#4A5E65';
    ctx.font = '400 13px "Heebo", sans-serif';
    ctx.fillText(INV_STATUS_HE[st], mx, y + 64);

    ctx.fillStyle = st === 'installed' ? '#2D6A4F' : '#182226';
    ctx.font = '700 15px "Heebo", sans-serif';
    ctx.fillText(`${bucket.items} שורות (${bucket.units} יח׳) · ${formatIls(bucket.total)}`, mx, y + 83);
  });

  // Divider inside strip
  ctx.strokeStyle = '#C9D8DC';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGIN_X + 20, y + 112);
  ctx.lineTo(rightX - 20, y + 112);
  ctx.stroke();

  // Row 2: Change Request Procurement Stages
  ctx.fillStyle = '#334E56';
  ctx.font = '700 13px "Heebo", sans-serif';
  ctx.fillText('שינויי דיירים ואספקה לאתר:', rightX - 20, y + 122);

  const procOrder: ProcurementStatus[] = [
    'not_ordered',
    'ordered_from_store',
    'delivered_to_site',
    'installed',
  ];
  procOrder.forEach((st, idx) => {
    const bucket = summary.changeProcurementCounts[st];
    const mx = rightX - 20 - idx * procColW;

    ctx.fillStyle = '#4A5E65';
    ctx.font = '400 13px "Heebo", sans-serif';
    ctx.fillText(PROC_STATUS_HE[st], mx, y + 144);

    ctx.fillStyle = st === 'installed' ? '#2D6A4F' : '#182226';
    ctx.font = '700 15px "Heebo", sans-serif';
    ctx.fillText(`${bucket.count} בקשות · ${formatIls(bucket.total)}`, mx, y + 163);
  });

  y += 220;

  // Contractor approval summary bar
  ensureSpace(64);
  ctx.fillStyle = '#FAF8F4';
  ctx.fillRect(MARGIN_X, y, contentW, 44);
  ctx.strokeStyle = '#D6D0C4';
  ctx.strokeRect(MARGIN_X, y, contentW, 44);
  ctx.fillStyle = '#4D5D63';
  ctx.font = '600 14px "Heebo", sans-serif';
  ctx.textAlign = 'right';
  const appCounts = summary.changeApprovalCounts;
  ctx.fillText(
    `סטטוס אישורי קבלן: אושרו ${appCounts.approved.count} (${formatIls(appCounts.approved.total)}) · ממתינות ${appCounts.pending.count} (${formatIls(appCounts.pending.total)}) · נדרש תיקון ${appCounts.revision_requested.count} · נדחו ${appCounts.rejected.count}`,
    rightX - 18,
    y + 13
  );
  y += 66;

  // Section: Category & Supplier Spend Breakdown
  if (sections.categoryBreakdown && summary.categoryBreakdown.length > 0) {
    ensureSpace(130);
    ctx.fillStyle = '#0F4C5C';
    ctx.font = '700 19px "Heebo", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('פילוח תקציב לפי קטגוריה וחנויות ספקים', rightX, y);
    y += 32;

    const drawCatHeader = () => {
      ctx.fillStyle = '#F4F4F5';
      ctx.fillRect(MARGIN_X, y, contentW, 36);
      ctx.strokeStyle = '#D4D4D8';
      ctx.strokeRect(MARGIN_X, y, contentW, 36);
      ctx.fillStyle = '#3F3F46';
      ctx.font = '700 14px "Heebo", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('קטגוריה', rightX - 14, y + 10);
      ctx.fillText('פריטים / בקשות', rightX - 280, y + 10);
      ctx.fillText('מלאי והזמנות', rightX - 460, y + 10);
      ctx.fillText('שינויים פתוחים', rightX - 660, y + 10);
      ctx.fillText('סה״כ קטגוריה', rightX - 850, y + 10);
      ctx.fillText('חלק יחסי', rightX - 1005, y + 10);
      y += 36;
    };

    drawCatHeader();
    for (const cat of summary.categoryBreakdown) {
      if (y + 42 > PAGE_H - MARGIN_BOTTOM) {
        ctx = createPage();
        y = MARGIN_TOP;
        drawCatHeader();
      }
      ctx.strokeStyle = '#E4E4E7';
      ctx.strokeRect(MARGIN_X, y, contentW, 40);

      ctx.fillStyle = '#18181B';
      ctx.font = '600 14px "Heebo", sans-serif';
      ctx.fillText(truncateText(ctx, cat.category, 250), rightX - 14, y + 12);

      ctx.fillStyle = '#52525B';
      ctx.font = '400 14px "Heebo", sans-serif';
      ctx.fillText(String(cat.itemCount), rightX - 280, y + 12);
      ctx.fillText(formatIls(cat.inventoryTotal), rightX - 460, y + 12);
      ctx.fillText(formatIls(cat.changesTotal), rightX - 660, y + 12);

      ctx.fillStyle = '#0F4C5C';
      ctx.font = '700 14px "Heebo", sans-serif';
      ctx.fillText(formatIls(cat.combinedTotal), rightX - 850, y + 12);

      ctx.fillStyle = '#18181B';
      ctx.font = '500 14px "Heebo", sans-serif';
      ctx.fillText(`${cat.sharePct}%`, rightX - 1005, y + 12);

      y += 40;
    }

    if (summary.supplierBreakdown.length > 0) {
      ensureSpace(90);
      y += 14;
      ctx.fillStyle = '#FAF8F4';
      const supText = summary.supplierBreakdown
        .slice(0, 6)
        .map((s) => `${s.storeName}: ${formatIls(s.combinedTotal)}`)
        .join('  ·  ');
      ctx.fillRect(MARGIN_X, y, contentW, 44);
      ctx.strokeStyle = '#E4DFD3';
      ctx.strokeRect(MARGIN_X, y, contentW, 44);
      ctx.fillStyle = '#4D5D63';
      ctx.font = '600 13px "Heebo", sans-serif';
      ctx.fillText(truncateText(ctx, `חלוקה לספקים מובילים: ${supText}`, contentW - 28), rightX - 14, y + 14);
      y += 66;
    } else {
      y += 26;
    }
  }

  // Section 1: Tenant Change Requests & Procurement
  if (sections.procurementChanges) {
    ensureSpace(120);
    ctx.fillStyle = '#0F4C5C';
    ctx.font = '700 20px "Heebo", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`בקשות שינויי דיירים וסטטוס רכש (${summary.scopedChanges.length})`, rightX, y);
    y += 34;

    const multiApt = summary.breakdowns.length > 1;
    const drawChangeHeader = () => {
      ctx.fillStyle = '#F4F4F5';
      ctx.fillRect(MARGIN_X, y, contentW, 38);
      ctx.strokeStyle = '#D4D4D8';
      ctx.strokeRect(MARGIN_X, y, contentW, 38);
      ctx.fillStyle = '#3F3F46';
      ctx.font = '700 14px "Heebo", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(multiApt ? 'דירה ותיאור השינוי' : 'תיאור השינוי', rightX - 12, y + 11);
      ctx.fillText('חנות / ספק', rightX - 365, y + 11);
      ctx.fillText('עלות', rightX - 560, y + 11);
      ctx.fillText('אישור קבלן', rightX - 695, y + 11);
      ctx.fillText('סטטוס רכש', rightX - 895, y + 11);
      y += 38;
    };

    drawChangeHeader();

    if (summary.scopedChanges.length === 0) {
      ctx.fillStyle = '#71717A';
      ctx.font = '400 15px "Heebo", sans-serif';
      ctx.fillText('לא נרשמו בקשות שינוי בטווח שנבחר.', rightX - 12, y + 16);
      y += 48;
    } else {
      for (const chg of summary.scopedChanges) {
        if (y + 52 > PAGE_H - MARGIN_BOTTOM) {
          ctx = createPage();
          y = MARGIN_TOP;
          drawChangeHeader();
        }
        ctx.strokeStyle = '#E4E4E7';
        ctx.strokeRect(MARGIN_X, y, contentW, 48);

        ctx.fillStyle = '#18181B';
        ctx.font = '500 14px "Heebo", sans-serif';
        ctx.textAlign = 'right';
        const titleLabel = multiApt ? `${chg.apartmentTitle} · ${chg.title}` : chg.title;
        ctx.fillText(truncateText(ctx, titleLabel, 335), rightX - 12, y + 16);

        ctx.fillStyle = '#52525B';
        ctx.font = '400 14px "Heebo", sans-serif';
        ctx.fillText(truncateText(ctx, chg.storeName, 180), rightX - 365, y + 16);

        ctx.fillStyle = '#18181B';
        ctx.font = '600 14px "Heebo", sans-serif';
        ctx.fillText(formatIls(chg.estimatedCost), rightX - 560, y + 16);

        ctx.fillStyle =
          chg.status === 'approved' ? '#047857' : chg.status === 'rejected' ? '#B91C1C' : '#B45309';
        ctx.font = '500 14px "Heebo", sans-serif';
        ctx.fillText(CHANGE_STATUS_HE[chg.status], rightX - 695, y + 16);

        ctx.fillStyle = chg.procurementStatus === 'installed' ? '#047857' : '#3F3F46';
        ctx.font = '400 14px "Heebo", sans-serif';
        ctx.fillText(PROC_STATUS_HE[chg.procurementStatus], rightX - 895, y + 16);

        y += 48;
      }
    }
    y += 28;
  }

  // Section 2: Home Inventory (Full columns including store, unit price, category/room)
  if (sections.inventory) {
    ensureSpace(130);
    ctx.fillStyle = '#1E3A5F';
    ctx.font = '700 20px "Heebo", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`מלאי פריטים וסטטוס רכש בדירה (${summary.scopedInventory.length})`, rightX, y);
    y += 34;

    const multiApt = summary.breakdowns.length > 1;
    const drawInvHeader = () => {
      ctx.fillStyle = '#F4F4F5';
      ctx.fillRect(MARGIN_X, y, contentW, 38);
      ctx.strokeStyle = '#D4D4D8';
      ctx.strokeRect(MARGIN_X, y, contentW, 38);
      ctx.fillStyle = '#3F3F46';
      ctx.font = '700 14px "Heebo", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('מק״ט', rightX - 12, y + 11);
      ctx.fillText(multiApt ? 'פריט (דירה וחדר)' : 'פריט וחדר', rightX - 120, y + 11);
      ctx.fillText('חנות ספק וקטגוריה', rightX - 445, y + 11);
      ctx.fillText('כמות × יח׳', rightX - 700, y + 11);
      ctx.fillText('שווי כולל', rightX - 835, y + 11);
      ctx.fillText('סטטוס בדירה', rightX - 955, y + 11);
      y += 38;
    };

    drawInvHeader();

    if (summary.scopedInventory.length === 0) {
      ctx.fillStyle = '#71717A';
      ctx.font = '400 15px "Heebo", sans-serif';
      ctx.fillText('אין עדיין פריטים במלאי בטווח שנבחר.', rightX - 12, y + 16);
      y += 48;
    } else {
      for (const item of summary.scopedInventory) {
        if (y + 52 > PAGE_H - MARGIN_BOTTOM) {
          ctx = createPage();
          y = MARGIN_TOP;
          drawInvHeader();
        }
        ctx.strokeStyle = '#E4E4E7';
        ctx.strokeRect(MARGIN_X, y, contentW, 48);

        ctx.fillStyle = '#71717A';
        ctx.font = '400 13px "Heebo", sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(truncateText(ctx, item.sku, 95), rightX - 12, y + 16);

        const aptTitle = multiApt
          ? opts.apartments.find((a) => a.id === item.apartmentId)?.title ?? ''
          : '';
        const itemMain = aptTitle ? `${item.productName} (${aptTitle})` : item.productName;
        ctx.fillStyle = '#18181B';
        ctx.font = '500 14px "Heebo", sans-serif';
        ctx.fillText(truncateText(ctx, `${itemMain} · ${item.room}`, 310), rightX - 120, y + 16);

        ctx.fillStyle = '#52525B';
        ctx.font = '400 13px "Heebo", sans-serif';
        ctx.fillText(truncateText(ctx, `${item.storeName} · ${item.category}`, 240), rightX - 445, y + 16);

        ctx.fillStyle = '#18181B';
        ctx.font = '400 13px "Heebo", sans-serif';
        ctx.fillText(`${item.quantity} × ${formatIls(item.unitPrice)}`, rightX - 700, y + 16);

        ctx.font = '700 14px "Heebo", sans-serif';
        ctx.fillText(formatIls(item.quantity * item.unitPrice), rightX - 835, y + 16);

        ctx.fillStyle =
          item.status === 'installed'
            ? '#047857'
            : item.status === 'pending_approval'
            ? '#B45309'
            : '#1E3A5F';
        ctx.font = '500 13px "Heebo", sans-serif';
        ctx.fillText(truncateText(ctx, INV_STATUS_HE[item.status], 130), rightX - 955, y + 16);

        y += 48;
      }
    }
  }

  // Page Footers
  pages.forEach((canvas, idx) => {
    const pCtx = canvas.getContext('2d')!;
    pCtx.direction = 'rtl';
    pCtx.fillStyle = '#71717A';
    pCtx.font = '400 13px "Heebo", sans-serif';
    pCtx.textAlign = 'right';
    pCtx.fillText('myhome · פלטפורמת עיצוב הבית, תקציב וניהול רכש לדיירים וקבלנים', rightX, PAGE_H - 42);
    pCtx.textAlign = 'left';
    pCtx.fillText(`עמוד ${idx + 1} מתוך ${pages.length}`, MARGIN_X, PAGE_H - 42);
  });

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  pages.forEach((canvas, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = canvas.toDataURL('image/png');
    pdf.addImage(imgData, 'PNG', 0, 0, 210, 297);
  });

  const pdfBlob = pdf.output('blob');
  triggerDownload(pdfBlob, `myhome-${opts.fileSlug}-${new Date().toISOString().slice(0, 10)}.pdf`);
}
