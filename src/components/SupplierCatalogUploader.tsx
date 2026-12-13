import React, { useMemo, useRef, useState } from 'react';
import {
  Upload,
  FileSpreadsheet,
  FileJson,
  Download,
  CheckCircle2,
  AlertCircle,
  Trash2,
  X,
  Store as StoreIcon,
  Lock,
  Tag,
  RefreshCw,
} from 'lucide-react';
import type { AuthUser, Product, Store } from '../types';

export interface SupplierImportItemDraft {
  rowKey: string;
  name: string;
  sku: string;
  category: string;
  tags: string[];
  price: number;
  unit: string;
  stock: number;
  leadTimeDays: number;
  dimensions: string;
  material: string;
  description: string;
  imageUrl?: string;
  externalUrl?: string;
  error?: string;
}

export interface SupplierImportResult {
  storeName: string;
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  outOfStockMarkedCount?: number;
  notificationsCreated?: number;
  totalInStore: number;
}

interface SupplierCatalogUploaderProps {
  isOpen: boolean;
  onClose: () => void;
  authUser: AuthUser | null;
  stores: Store[];
  existingProducts: Product[];
  onRequestLogin: () => void;
  onImportItems: (payload: {
    storeId?: string;
    items: Array<Omit<SupplierImportItemDraft, 'rowKey' | 'error'>>;
    updateExistingBySku: boolean;
    markMissingOutOfStock: boolean;
  }) => Promise<SupplierImportResult>;
}

const VALID_CATEGORIES = ['ריהוט', 'ריצוף וחיפוי', 'מטבח ונגרות', 'תאורה', 'דלתות וחלונות'];

const COLUMN_DISPLAY_LABELS: Record<string, string> = {
  name: 'שם מוצר',
  sku: 'מק״ט',
  category: 'קטגוריה',
  tags: 'תגיות קטגוריה',
  price: 'מחיר',
  unit: 'יחידה',
  stock: 'מלאי',
  leadTimeDays: 'ימי אספקה',
  dimensions: 'מידות',
  material: 'חומר',
  description: 'תיאור',
  externalUrl: 'קישור מוצר',
};

function normalizeCategory(raw: string): string {
  const clean = raw.trim();
  if (VALID_CATEGORIES.includes(clean)) return clean;
  const lower = clean.toLowerCase();
  if (lower.includes('מטבח') || lower.includes('נגר') || lower.includes('kitchen')) return 'מטבח ונגרות';
  if (lower.includes('ריצוף') || lower.includes('חיפוי') || lower.includes('אריח') || lower.includes('פרקט') || lower.includes('tile')) {
    return 'ריצוף וחיפוי';
  }
  if (lower.includes('תאור') || lower.includes('מנור') || lower.includes('light') || lower.includes('lamp')) return 'תאורה';
  if (lower.includes('דלת') || lower.includes('חלון') || lower.includes('door') || lower.includes('window')) return 'דלתות וחלונות';
  return 'ריהוט';
}

function parseTagsValue(val: unknown): string[] {
  const list = Array.isArray(val)
    ? val.map((v) => String(v ?? ''))
    : typeof val === 'string'
      ? val.split(/[|,;]+/)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const clean = item.trim().slice(0, 24);
    if (clean.length >= 2 && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      out.push(clean);
      if (out.length >= 6) break;
    }
  }
  return out;
}

function parseNumeric(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/[₪,\s]/g, '').trim();
    const num = Number(cleaned);
    if (Number.isFinite(num)) return num;
  }
  return fallback;
}

/** RFC-4180 compliant CSV parser supporting UTF-8 BOM, quoted fields, and comma or semicolon delimiter */
function parseCsvRows(text: string): string[][] {
  const cleanText = text.replace(/^\uFEFF/, '');
  const firstLine = cleanText.split(/\r?\n/)[0] ?? '';
  const commaCount = (firstLine.match(/,/g) ?? []).length;
  const semiCount = (firstLine.match(/;/g) ?? []).length;
  const delimiter = semiCount > commaCount ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(cell.trim());
        cell = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cell.trim());
        if (row.some((c) => c.length > 0)) rows.push(row);
        row = [];
        cell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(cell.trim());
        if (row.some((c) => c.length > 0)) rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

function mapHeaderKey(header: string): string {
  const h = header.trim().toLowerCase().replace(/["״׳']/g, '');
  if (['name', 'title', 'product', 'product_name', 'שם', 'שם מוצר', 'שם המוצר', 'פריט', 'שם פריט'].includes(h)) return 'name';
  if (['sku', 'code', 'item_code', 'מקט', 'קוד', 'קוד מוצר'].includes(h)) return 'sku';
  if (['category', 'dept', 'קטגוריה', 'מחלקה', 'סוג'].includes(h)) return 'category';
  if (['tags', 'category_tags', 'categorytags', 'labels', 'תגיות', 'תגיות קטגוריה', 'תגים'].includes(h)) return 'tags';
  if (['price', 'cost', 'unit_price', 'מחיר', 'מחיר ליחידה', 'עלות'].includes(h)) return 'price';
  if (['unit', 'יחידה', 'יחידת מידה'].includes(h)) return 'unit';
  if (['stock', 'qty', 'quantity', 'inventory', 'מלאי', 'כמות', 'זמינות'].includes(h)) return 'stock';
  if (['leadtimedays', 'leadtime', 'delivery', 'ימי אספקה', 'אספקה', 'זמן אספקה'].includes(h)) return 'leadTimeDays';
  if (['dimensions', 'size', 'מידות', 'גודל'].includes(h)) return 'dimensions';
  if (['material', 'חומר', 'חומר גימור', 'גימור'].includes(h)) return 'material';
  if (['description', 'desc', 'תיאור', 'פירוט'].includes(h)) return 'description';
  if (['imageurl', 'image', 'תמונה', 'קישור תמונה'].includes(h)) return 'imageUrl';
  if (['externalurl', 'url', 'link', 'קישור', 'קישור מוצר', 'אתר'].includes(h)) return 'externalUrl';
  return h;
}

function validateDraft(draft: Omit<SupplierImportItemDraft, 'error'>): string | undefined {
  if (draft.name.trim().length < 2) return 'חסר שם מוצר תקין';
  if (!Number.isFinite(draft.price) || draft.price < 10 || draft.price > 500000) {
    return 'מחיר חייב להיות בין ₪10 ל-₪500,000';
  }
  if (!Number.isFinite(draft.stock) || draft.stock < 0 || draft.stock > 50000) {
    return 'מלאי חייב להיות 0 או יותר';
  }
  return undefined;
}

function buildDraftFromRecord(rec: Record<string, unknown>, idx: number): SupplierImportItemDraft {
  const name = String(rec.name ?? '').trim();
  const price = Math.round(parseNumeric(rec.price, 0));
  const stock = Math.max(0, Math.round(parseNumeric(rec.stock, 10)));
  const leadTimeDays = Math.max(1, Math.round(parseNumeric(rec.leadTimeDays, 7)));
  const sku = String(rec.sku ?? '').trim();
  const category = normalizeCategory(String(rec.category ?? 'ריהוט'));
  const parsedTags = parseTagsValue(rec.tags);
  const tags = parsedTags.length > 0 ? parsedTags : [category];
  const unit = String(rec.unit ?? '').trim() || 'יחידה';
  const dimensions = String(rec.dimensions ?? '').trim() || '180×90×75 ס"מ';
  const material = String(rec.material ?? '').trim() || 'חומר גימור איכותי';
  const description = String(rec.description ?? '').trim();
  const imageUrl = String(rec.imageUrl ?? '').trim() || undefined;
  const externalUrl = String(rec.externalUrl ?? '').trim() || undefined;

  const base = {
    rowKey: `row-${idx}-${Date.now()}`,
    name,
    sku,
    category,
    tags,
    price,
    unit,
    stock,
    leadTimeDays,
    dimensions,
    material,
    description,
    imageUrl,
    externalUrl,
  };

  return {
    ...base,
    error: validateDraft(base),
  };
}

function csvEscape(value: string | number | undefined): string {
  const str = String(value ?? '');
  if (/[",\r\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const SupplierCatalogUploader: React.FC<SupplierCatalogUploaderProps> = ({
  isOpen,
  onClose,
  authUser,
  stores,
  existingProducts,
  onRequestLogin,
  onImportItems,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isSupplier = authUser?.role === 'supplier';
  const isContractor = authUser?.role === 'contractor';
  const canUpload = (isSupplier && Boolean(authUser?.storeId)) || isContractor;

  const [selectedStoreId, setSelectedStoreId] = useState<string>(
    authUser?.storeId ?? stores[0]?.id ?? ''
  );
  const [dragging, setDragging] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [detectedColumns, setDetectedColumns] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<SupplierImportItemDraft[]>([]);
  const [updateExistingBySku, setUpdateExistingBySku] = useState(true);
  const [markMissingOutOfStock, setMarkMissingOutOfStock] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<SupplierImportResult | null>(null);

  const effectiveStoreId = isSupplier ? (authUser?.storeId ?? '') : selectedStoreId;
  const targetStore = useMemo(
    () => stores.find((s) => s.id === effectiveStoreId) ?? null,
    [stores, effectiveStoreId]
  );

  const storeExistingProducts = useMemo(
    () => existingProducts.filter((p) => p.storeId === effectiveStoreId),
    [existingProducts, effectiveStoreId]
  );

  const existingBySkuMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of storeExistingProducts) {
      if (p.sku) {
        map.set(p.sku.toLowerCase(), p);
      }
    }
    return map;
  }, [storeExistingProducts]);

  const validDrafts = useMemo(() => drafts.filter((d) => !d.error), [drafts]);

  const previewSummary = useMemo(() => {
    let newCount = 0;
    let updateCount = 0;
    let priceChanges = 0;
    let stockChanges = 0;
    for (const d of validDrafts) {
      const match =
        updateExistingBySku && d.sku ? existingBySkuMap.get(d.sku.toLowerCase()) : undefined;
      if (match) {
        updateCount++;
        if (match.price !== d.price) priceChanges++;
        if (match.stock !== d.stock) stockChanges++;
      } else {
        newCount++;
      }
    }
    return { newCount, updateCount, priceChanges, stockChanges };
  }, [validDrafts, updateExistingBySku, existingBySkuMap]);

  if (!isOpen) return null;

  function handleDownloadCsvTemplate() {
    const header =
      'שם מוצר,מק"ט,קטגוריה,תגיות קטגוריה,מחיר,יחידה,מלאי,ימי אספקה,מידות,חומר,תיאור,קישור מוצר';
    const sampleRows = [
      '"ספת פשתן תלת-מושבית דגם אופק","SUP-101","ריהוט","סלון | ספות | פשתן",6490,"יחידה",12,7,"230×95×80 ס""מ","בד פשתן רחיץ ועץ אלון","ספת סלון מעוצבת עם כריות נשלפות לכביסה","https://example.com/sofa"',
      '"מנורת תלייה פליז מוברש 45 ס""מ","SUP-102","תאורה","תאורת תקרה | פליז | פינת אוכל",1290,"יחידה",25,4,"קוטר 45 ס""מ","פליז מוברש וזכוכית חלבית","גוף תאורה חם מעל פינת אוכל או אי מטבח",""',
      '"אריחי פורצלן אבן טבעית 120×120","SUP-103","ריצוף וחיפוי","פורצלן | אבן טבעית | R10",245,"מ""ר",380,10,"120×120 ס""מ","גרניט פורצלן מט R10","אריח פורמט גדול לחללים מרכזיים ומרפסות",""',
    ];
    // UTF-8 BOM ensures Hebrew opens cleanly in Excel
    downloadBlob(
      '\uFEFF' + [header, ...sampleRows].join('\r\n'),
      'myhome-supplier-inventory-template.csv',
      'text/csv;charset=utf-8'
    );
  }

  function handleExportCurrentStoreCsv() {
    const header =
      'שם מוצר,מק"ט,קטגוריה,תגיות קטגוריה,מחיר,יחידה,מלאי,ימי אספקה,מידות,חומר,תיאור,קישור מוצר';
    const rows = storeExistingProducts.map((p) =>
      [
        csvEscape(p.name),
        csvEscape(p.sku),
        csvEscape(p.category),
        csvEscape((p.tags && p.tags.length > 0 ? p.tags : [p.category]).join(' | ')),
        p.price,
        csvEscape(p.unit),
        p.stock,
        p.leadTimeDays,
        csvEscape(p.dimensions),
        csvEscape(p.material),
        csvEscape(p.description),
        csvEscape(p.externalUrl ?? ''),
      ].join(',')
    );
    const safeStoreSlug = (targetStore?.id ?? 'store').replace(/[^a-z0-9-_]/gi, '');
    downloadBlob(
      '\uFEFF' + [header, ...rows].join('\r\n'),
      `myhome-inventory-${safeStoreSlug}.csv`,
      'text/csv;charset=utf-8'
    );
  }

  function handleDownloadJsonTemplate() {
    const template = [
      {
        name: 'ספת פשתן תלת-מושבית דגם אופק',
        sku: 'SUP-101',
        category: 'ריהוט',
        tags: ['סלון', 'ספות', 'פשתן'],
        price: 6490,
        unit: 'יחידה',
        stock: 12,
        leadTimeDays: 7,
        dimensions: '230×95×80 ס"מ',
        material: 'בד פשתן רחיץ ועץ אלון',
        description: 'ספת סלון מעוצבת עם כריות נשלפות לכביסה',
      },
      {
        name: 'מנורת תלייה פליז מוברש',
        sku: 'SUP-102',
        category: 'תאורה',
        tags: ['תאורת תקרה', 'פליז'],
        price: 1290,
        unit: 'יחידה',
        stock: 25,
        leadTimeDays: 4,
        dimensions: 'קוטר 45 ס"מ',
        material: 'פליז מוברש וזכוכית חלבית',
        description: 'גוף תאורה חם מעל פינת אוכל או אי מטבח',
      },
    ];
    downloadBlob(
      JSON.stringify(template, null, 2),
      'myhome-supplier-template.json',
      'application/json;charset=utf-8'
    );
  }

  async function processFile(file: File) {
    setParseError(null);
    setResult(null);
    if (file.size > 5 * 1024 * 1024) {
      setParseError('הקובץ גדול מדי (מעל 5MB). נא לפצל לקבצים קטנים יותר.');
      return;
    }

    const lowerName = file.name.toLowerCase();
    const text = await file.text();

    try {
      let parsedRecords: Array<Record<string, unknown>> = [];
      let mappedHeaders: string[] = [];

      if (lowerName.endsWith('.json')) {
        const json = JSON.parse(text);
        if (Array.isArray(json)) {
          parsedRecords = json.filter((item) => item && typeof item === 'object');
        } else if (
          json &&
          typeof json === 'object' &&
          Array.isArray((json as Record<string, unknown>).products)
        ) {
          parsedRecords = ((json as Record<string, unknown>).products as unknown[]).filter(
            (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')
          );
        } else {
          throw new Error('קובץ JSON חייב להכיל מערך מוצרים [...] או אובייקט עם שדה "products".');
        }
        if (parsedRecords[0]) {
          mappedHeaders = Object.keys(parsedRecords[0]).map(mapHeaderKey);
        }
      } else if (lowerName.endsWith('.csv') || lowerName.endsWith('.txt')) {
        const rows = parseCsvRows(text);
        if (rows.length < 2) {
          throw new Error('קובץ ה-CSV חייב להכיל שורת כותרות ולפחות שורת מוצר אחת.');
        }
        mappedHeaders = rows[0].map(mapHeaderKey);
        for (let i = 1; i < rows.length; i++) {
          const rec: Record<string, unknown> = {};
          rows[i].forEach((val, colIdx) => {
            const key = mappedHeaders[colIdx];
            if (key) rec[key] = val;
          });
          parsedRecords.push(rec);
        }
      } else {
        throw new Error('סוג קובץ לא נתמך. אנא העלה קובץ CSV (שמור מ-Excel) או קובץ JSON.');
      }

      if (parsedRecords.length === 0) {
        throw new Error('לא נמצאו שורות מוצרים בקובץ שנבחר.');
      }

      const uniqueKnownCols = Array.from(
        new Set(mappedHeaders.filter((h) => Boolean(COLUMN_DISPLAY_LABELS[h])))
      );
      const mapped = parsedRecords.slice(0, 500).map((r, idx) => buildDraftFromRecord(r, idx));
      setFileName(file.name);
      setDetectedColumns(uniqueKnownCols);
      setDrafts(mapped);
    } catch (err) {
      setDrafts([]);
      setDetectedColumns([]);
      setFileName(null);
      setParseError(err instanceof Error ? err.message : 'שגיאה בקריאת הקובץ.');
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      void processFile(file);
    }
    e.target.value = '';
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  }

  function handleUpdateRow(
    rowKey: string,
    patch: Partial<Pick<SupplierImportItemDraft, 'price' | 'stock' | 'category' | 'tags'>>
  ) {
    setDrafts((prev) =>
      prev.map((d) => {
        if (d.rowKey !== rowKey) return d;
        const next = { ...d, ...patch };
        return {
          ...next,
          error: validateDraft(next),
        };
      })
    );
  }

  function handleRemoveRow(rowKey: string) {
    setDrafts((prev) => prev.filter((d) => d.rowKey !== rowKey));
  }

  async function handlePublish() {
    if (!canUpload || validDrafts.length === 0) return;
    setSubmitting(true);
    setParseError(null);
    try {
      const res = await onImportItems({
        storeId: effectiveStoreId,
        items: validDrafts.map(({ rowKey: _rk, error: _err, ...clean }) => clean),
        updateExistingBySku,
        markMissingOutOfStock,
      });
      setResult(res);
      setDrafts([]);
      setDetectedColumns([]);
      setFileName(null);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'שגיאה בהעלאת הפריטים לחנות.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="טעינת קובץ מלאי CSV לספקים"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#E6E5E0] bg-white shadow-2xl">
        {/* Clean Houzz Header */}
        <div className="flex items-center justify-between border-b border-[#EAE9E5] bg-[#FAF9F7] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1E6B4F] text-white">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-lg font-medium text-[#222222]">
                העלאת קובץ מלאי מלא (CSV / JSON) לספקים
              </h3>
              <p className="text-xs text-[#595959]">
                פענוח אוטומטי של מחירים, כמויות מלאי, קטגוריות ותגיות ועדכון מיידי של קטלוג החנות בקניון (עד 500 פריטים בקובץ)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="סגור חלון"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#DCDAD3] bg-white text-[#595959] transition-colors hover:border-[#222222] hover:text-[#222222]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {!canUpload ? (
            <div className="rounded-xl border border-[#E6E5E0] bg-[#FAF9F7] p-8 text-center">
              <Lock className="mx-auto h-9 w-9 text-[#1E6B4F]" />
              <h4 className="mt-3 text-base font-semibold text-[#222222]">
                העלאת קובץ מלאי CSV זמינה לחשבונות ספקים ובעלי חנויות
              </h4>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#595959]">
                התחבר או הירשם כספק / בעל חנות בקניון myhome כדי להעלות קובץ CSV מלא מ-Excel ולעדכן מחירים, מלאי ותגיות קטגוריה אוטומטית.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRequestLogin();
                }}
                className="btn-primary mt-5 px-5 py-2.5 text-xs"
              >
                התחברות או הרשמה כספק
              </button>
            </div>
          ) : (
            <>
              {/* Target Store & Template / Current Inventory Export Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6E5E0] bg-[#FAF9F7] px-4 py-3">
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <StoreIcon className="h-4 w-4 text-[#1E6B4F]" />
                  <div>
                    <span className="text-[#595959]">חנות יעד לסנכרון: </span>
                    <strong className="text-[#222222]">
                      {targetStore?.name ?? authUser?.storeName ?? 'החנות שלי'}
                    </strong>
                    <span className="mr-1.5 font-mono-nums text-[11px] text-[#666666]">
                      ({storeExistingProducts.length} פריטים קיימים)
                    </span>
                  </div>

                  {isContractor && stores.length > 0 && (
                    <select
                      aria-label="בחר חנות יעד"
                      value={selectedStoreId}
                      onChange={(e) => setSelectedStoreId(e.target.value)}
                      className="rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-medium text-[#222222] outline-none focus:border-[#1E6B4F]"
                    >
                      {stores.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.category})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {storeExistingProducts.length > 0 && (
                    <button
                      type="button"
                      onClick={handleExportCurrentStoreCsv}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E6B4F] bg-[#EEF7F3] px-3 py-1.5 text-xs font-semibold text-[#1E6B4F] transition-colors hover:bg-[#1E6B4F] hover:text-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>הורד מלאי קיים לעריכה (CSV)</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDownloadCsvTemplate}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-medium text-[#222222] transition-colors hover:border-[#1E6B4F] hover:text-[#1E6B4F]"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-[#1E6B4F]" />
                    <span>תבנית CSV</span>
                    <Download className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJsonTemplate}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-medium text-[#222222] transition-colors hover:border-[#1E6B4F] hover:text-[#1E6B4F]"
                  >
                    <FileJson className="h-3.5 w-3.5 text-[#1E6B4F]" />
                    <span>תבנית JSON</span>
                    <Download className="h-3 w-3" />
                  </button>
                </div>
              </div>

              {/* Simple Drag-and-Drop CSV Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`cursor-pointer rounded-2xl border-2 border-dashed p-7 text-center transition-colors ${
                  dragging
                    ? 'border-[#1E6B4F] bg-[#EDF5F1]'
                    : 'border-[#D4D2CB] bg-[#FCFCFA] hover:border-[#1E6B4F] hover:bg-[#F7FBF9]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.json,text/csv,application/json"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#EDF5F1] text-[#1E6B4F]">
                  <Upload className="h-6 w-6" />
                </div>
                <div className="mt-3 text-sm font-semibold text-[#222222]">
                  {fileName
                    ? `נטען הקובץ: ${fileName} (לחץ להחלפת קובץ)`
                    : 'גרור לכאן קובץ מלאי CSV מ-Excel (או JSON) ולחץ לבחירה'}
                </div>
                <p className="mt-1 text-xs text-[#595959]">
                  זיהוי עמודות אוטומטי בעברית ובאנגלית: שם מוצר, מק״ט (SKU), מחיר, מלאי, קטגוריה, תגיות קטגוריה (מופרדות ב- |), מידות, חומר וקישור
                </p>
              </div>

              {/* Error / Success Messages */}
              {parseError && (
                <div className="flex items-center gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#B91C1C]">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{parseError}</span>
                </div>
              )}

              {result && (
                <div className="flex items-start gap-2.5 rounded-xl border border-[#C6DFD3] bg-[#EDF5F1] px-4 py-3.5 text-xs text-[#1E6B4F]">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <div className="font-semibold">
                      סנכרון קובץ המלאי הושלם בהצלחה בחנות {result.storeName}!
                    </div>
                    <div className="mt-0.5 leading-relaxed">
                      נוספו <strong className="font-mono-nums">{result.createdCount}</strong> פריטים חדשים
                      {result.updatedCount > 0 && (
                        <>
                          , עודכנו <strong className="font-mono-nums">{result.updatedCount}</strong> פריטים קיימים (מחיר, מלאי ותגיות)
                        </>
                      )}
                      {(result.outOfStockMarkedCount ?? 0) > 0 && (
                        <>
                          , סומנו <strong className="font-mono-nums">{result.outOfStockMarkedCount}</strong> פריטים שלא הופיעו בקובץ כאזלו במלאי
                        </>
                      )}
                      {(result.notificationsCreated ?? 0) > 0 && (
                        <>
                          , ונשלחו <strong className="font-mono-nums">{result.notificationsCreated}</strong> התראות ירידת מחיר / חזרה למלאי לדיירים
                        </>
                      )}
                      {result.skippedCount > 0 && <> (דולגו {result.skippedCount} שורות לא תקינות)</>}. סה״כ בקטלוג החנות:{' '}
                      <strong className="font-mono-nums">{result.totalInStore}</strong> מוצרים.
                    </div>
                  </div>
                </div>
              )}

              {/* Parsed Preview & Diff Editor */}
              {drafts.length > 0 && (
                <div className="space-y-4">
                  {/* Auto-detected columns + Sync KPI Strip */}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-[#E6E5E0] bg-[#FAF9F7] px-3.5 py-2.5">
                      <div className="text-[11px] text-[#595959]">פריטים חדשים</div>
                      <div className="mt-0.5 font-mono-nums text-lg font-semibold text-[#1E6B4F]">
                        {previewSummary.newCount}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#E6E5E0] bg-[#FAF9F7] px-3.5 py-2.5">
                      <div className="text-[11px] text-[#595959]">עדכוני מק״ט קיימים</div>
                      <div className="mt-0.5 font-mono-nums text-lg font-semibold text-[#92400E]">
                        {previewSummary.updateCount}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#E6E5E0] bg-[#FAF9F7] px-3.5 py-2.5">
                      <div className="text-[11px] text-[#595959]">שינויי מחיר / מלאי</div>
                      <div className="mt-0.5 font-mono-nums text-lg font-semibold text-[#222222]">
                        {previewSummary.priceChanges} / {previewSummary.stockChanges}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#E6E5E0] bg-[#FAF9F7] px-3.5 py-2.5">
                      <div className="text-[11px] text-[#595959]">שורות תקינות</div>
                      <div className="mt-0.5 font-mono-nums text-lg font-semibold text-[#222222]">
                        {validDrafts.length} / {drafts.length}
                      </div>
                    </div>
                  </div>

                  {detectedColumns.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#EAE9E5] bg-white px-3.5 py-2 text-[11px] text-[#595959]">
                      <span className="font-semibold text-[#222222]">עמודות שזוהו אוטומטית:</span>
                      {detectedColumns.map((col) => (
                        <span key={col} className="inline-flex items-center gap-1 text-[#1E6B4F]">
                          <CheckCircle2 className="h-3 w-3" />
                          <span>{COLUMN_DISPLAY_LABELS[col] ?? col}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Sync Mode Checkboxes */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6E5E0] bg-[#FAF9F7] px-4 py-2.5 text-xs">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-[#222222]">
                      <input
                        type="checkbox"
                        checked={updateExistingBySku}
                        onChange={(e) => setUpdateExistingBySku(e.target.checked)}
                        className="h-3.5 w-3.5 rounded accent-[#1E6B4F]"
                      />
                      <span>עדכן מחיר, מלאי ותגיות אוטומטית עבור מק״טים קיימים בחנות</span>
                    </label>

                    <label className="inline-flex cursor-pointer items-center gap-2 text-[#595959]">
                      <input
                        type="checkbox"
                        checked={markMissingOutOfStock}
                        onChange={(e) => setMarkMissingOutOfStock(e.target.checked)}
                        className="h-3.5 w-3.5 rounded accent-[#B45309]"
                      />
                      <span>סנכרון מלאי מלא: אפס מלאי (0) לפריטים בחנות שאינם בקובץ</span>
                    </label>
                  </div>

                  {/* Interactive Preview & Inline Edit Table */}
                  <div className="max-h-72 overflow-auto rounded-xl border border-[#E6E5E0]">
                    <table className="w-full min-w-[760px] border-collapse text-right text-xs">
                      <thead className="sticky top-0 z-10 border-b border-[#E6E5E0] bg-[#FAF9F7] text-[#595959]">
                        <tr>
                          <th className="px-3 py-2 font-medium">מוצר ומק״ט</th>
                          <th className="px-3 py-2 font-medium">קטגוריה</th>
                          <th className="px-3 py-2 font-medium">תגיות קטגוריה</th>
                          <th className="px-3 py-2 font-medium">מחיר (₪)</th>
                          <th className="px-3 py-2 font-medium">מלאי</th>
                          <th className="px-3 py-2 font-medium">סטטוס סנכרון</th>
                          <th className="px-2 py-2 text-left font-medium">הסר</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0EFEA] bg-white">
                        {drafts.map((row) => {
                          const existingMatch =
                            updateExistingBySku && row.sku
                              ? existingBySkuMap.get(row.sku.toLowerCase())
                              : undefined;
                          const priceDiff = existingMatch ? row.price - existingMatch.price : 0;
                          const stockDiff = existingMatch ? row.stock - existingMatch.stock : 0;

                          return (
                            <tr key={row.rowKey} className={row.error ? 'bg-[#FEF2F2]/60' : ''}>
                              <td className="px-3 py-2">
                                <div className="font-medium text-[#222222]">{row.name || '—'}</div>
                                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#666666]">
                                  <span className="font-mono-nums">{row.sku || 'מק״ט אוטומטי'}</span>
                                  <span>·</span>
                                  <span className="truncate max-w-[150px]">{row.material}</span>
                                </div>
                              </td>

                              <td className="px-3 py-2">
                                <select
                                  value={row.category}
                                  onChange={(e) =>
                                    handleUpdateRow(row.rowKey, { category: e.target.value })
                                  }
                                  className="rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] text-[#222222] outline-none focus:border-[#1E6B4F]"
                                >
                                  {VALID_CATEGORIES.map((c) => (
                                    <option key={c} value={c}>
                                      {c}
                                    </option>
                                  ))}
                                </select>
                              </td>

                              <td className="px-3 py-2">
                                <div className="flex items-center gap-1">
                                  <Tag className="h-3 w-3 shrink-0 text-[#1E6B4F]" />
                                  <input
                                    type="text"
                                    value={row.tags.join(' | ')}
                                    onChange={(e) =>
                                      handleUpdateRow(row.rowKey, {
                                        tags: parseTagsValue(e.target.value),
                                      })
                                    }
                                    placeholder="תגית 1 | תגית 2"
                                    className="w-36 rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] text-[#222222] outline-none focus:border-[#1E6B4F]"
                                  />
                                </div>
                              </td>

                              <td className="px-3 py-2">
                                <input
                                  type="number"
                                  min={10}
                                  max={500000}
                                  value={row.price}
                                  onChange={(e) =>
                                    handleUpdateRow(row.rowKey, {
                                      price: Math.round(Number(e.target.value) || 0),
                                    })
                                  }
                                  className="w-24 rounded border border-[#DCDAD3] bg-white px-2 py-1 font-mono-nums text-xs font-semibold text-[#222222] outline-none focus:border-[#1E6B4F]"
                                />
                                {existingMatch && priceDiff !== 0 && (
                                  <div
                                    className={`mt-0.5 font-mono-nums text-[10px] font-medium ${
                                      priceDiff < 0 ? 'text-[#1E6B4F]' : 'text-[#B45309]'
                                    }`}
                                  >
                                    היה ₪{existingMatch.price.toLocaleString('he-IL')} (
                                    {priceDiff > 0 ? `+${priceDiff}` : priceDiff})
                                  </div>
                                )}
                              </td>

                              <td className="px-3 py-2">
                                <input
                                  type="number"
                                  min={0}
                                  max={50000}
                                  value={row.stock}
                                  onChange={(e) =>
                                    handleUpdateRow(row.rowKey, {
                                      stock: Math.max(0, Math.round(Number(e.target.value) || 0)),
                                    })
                                  }
                                  className="w-20 rounded border border-[#DCDAD3] bg-white px-2 py-1 font-mono-nums text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                                />
                                {existingMatch && stockDiff !== 0 && (
                                  <div
                                    className={`mt-0.5 font-mono-nums text-[10px] font-medium ${
                                      stockDiff > 0 ? 'text-[#1E6B4F]' : 'text-[#B45309]'
                                    }`}
                                  >
                                    היה {existingMatch.stock} ({stockDiff > 0 ? `+${stockDiff}` : stockDiff})
                                  </div>
                                )}
                              </td>

                              <td className="px-3 py-2">
                                {row.error ? (
                                  <span className="font-medium text-[#B91C1C]">{row.error}</span>
                                ) : existingMatch ? (
                                  <span className="inline-flex items-center gap-1 font-medium text-[#92400E]">
                                    <RefreshCw className="h-3 w-3" />
                                    <span>עדכון קיים</span>
                                  </span>
                                ) : (
                                  <span className="font-medium text-[#1E6B4F]">פריט חדש</span>
                                )}
                              </td>

                              <td className="px-2 py-2 text-left">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveRow(row.rowKey)}
                                  className="rounded p-1 text-[#777777] hover:text-[#B91C1C]"
                                  aria-label="הסר שורה"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#EAE9E5] bg-[#FAF9F7] px-6 py-4">
          <button type="button" onClick={onClose} className="btn-secondary px-4 py-2 text-xs">
            סגור
          </button>

          {canUpload && drafts.length > 0 && (
            <button
              type="button"
              disabled={submitting || validDrafts.length === 0}
              onClick={handlePublish}
              className="btn-primary px-5 py-2 text-xs disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>
                {submitting
                  ? 'מעדכן את קטלוג הקניון...'
                  : `סנכרן ${validDrafts.length} פריטים לקטלוג החנות`}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
