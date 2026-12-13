import React, { useRef, useState } from 'react';
import { X, Upload, FileJson, Download, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { AuthUser, JsonImportSummary } from '../types';

interface JsonImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  authUser: AuthUser | null;
  onRequestAuth: () => void;
  onImportJson: (payload: Record<string, unknown>) => Promise<JsonImportSummary>;
}

const SAMPLE_TEMPLATES: Record<string, { label: string; description: string; data: Record<string, unknown> }> = {
  products: {
    label: 'תבנית מוצרים וחנויות (לספק / קבלן)',
    description: 'מייבא חנות חדשה ומוצרי ריהוט/ריצוף ישירות לקניון.',
    data: {
      stores: [
        {
          id: 'store-atelier-telaviv',
          name: 'סטודיו אטלייה תל אביב',
          category: 'ריהוט וחדרי שינה',
          specialty: 'ספות בוטיק, שולחנות שיש וכורסאות מעצבים',
          floorZone: 'גלריה מרכזית · קומה 2',
          leadDesigner: 'עדי רז',
          description: 'קולקציית ריהוט אדריכלי מיובאת בעבודת יד.',
        },
      ],
      products: [
        {
          id: 'prod-imp-sofa-atelier',
          sku: 'AT-SF-901',
          name: 'ספת פינה מודולרית בוקלה שמנת 290 ס״מ',
          storeId: 'store-atelier-telaviv',
          category: 'ריהוט',
          price: 12900,
          unit: 'יחידה',
          stock: 6,
          dimensions: '290×105×78 ס"מ',
          material: 'בד בוקלה איטלקי דוחה כתמים',
          colorHex: '#EFECE5',
          description: 'ספת אירוח מודולרית המתאימה לסלון מרווח.',
        },
      ],
    },
  },
  apartments: {
    label: 'תבנית תוכניות דירות ורוכשים (לקבלן)',
    description: 'מייבא דירות חדשות בפרויקט עם תקציב והרשאות רוכש.',
    data: {
      apartments: [
        {
          id: 'apt-15a',
          title: "דירה 15 א' — מגדל הגינה",
          projectName: 'מגדל הגינה · שלב א׳',
          type: 'contractor',
          residentName: 'נועם ושני ברק',
          assignedBuyerEmail: 'barak@example.com',
          budgetLimit: 88000,
          cutoffDate: '2027-04-30',
          areaSqm: 124,
          roomsCount: 4.5,
          residentAccessMode: 'purchase_and_select',
          floorPlanNotes: 'דירת פינה מוארת עם מרפסת דרומית.',
        },
      ],
    },
  },
  inventory: {
    label: 'תבנית מלאי בית לדירה (לדייר / קבלן)',
    description: 'טוען רשימת פריטים נבחרים ישירות למלאי הבית.',
    data: {
      homeInventory: [
        {
          room: 'סלון',
          productName: 'ספת KIVIK תלת-מושבית פשתן חול (IKEA)',
          sku: 'IK-KV-301',
          storeName: 'איקאה (IKEA)',
          category: 'ריהוט',
          quantity: 1,
          unitPrice: 3990,
        },
        {
          room: 'פינת אוכל',
          productName: 'שולחן אוכל MÖRBYLÅNGA פורניר אלון 200×95 (IKEA)',
          sku: 'IK-MB-200',
          storeName: 'איקאה (IKEA)',
          category: 'ריהוט',
          quantity: 1,
          unitPrice: 4290,
        },
      ],
    },
  },
};

export const JsonImportModal: React.FC<JsonImportModalProps> = ({
  isOpen,
  onClose,
  authUser,
  onRequestAuth,
  onImportJson,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsedPayload, setParsedPayload] = useState<Record<string, unknown> | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<JsonImportSummary | null>(null);
  const [dragActive, setDragActive] = useState(false);

  if (!isOpen) return null;

  function parseJsonString(text: string, sourceName?: string) {
    setRawText(text);
    setResult(null);
    if (sourceName) setFileName(sourceName);
    if (!text.trim()) {
      setParsedPayload(null);
      setParseError(null);
      return;
    }
    try {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setParsedPayload(null);
        setParseError('הקובץ חייב להכיל אובייקט JSON (לדוגמה: { "products": [...] }).');
        return;
      }
      setParsedPayload(parsed as Record<string, unknown>);
      setParseError(null);
    } catch {
      setParsedPayload(null);
      setParseError('שגיאת תחביר בקובץ ה-JSON. אנא בדוק את תקינות הסוגריים והמרכאות.');
    }
  }

  function handleFileChange(file: File | null | undefined) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.json') && file.type !== 'application/json') {
      setParseError('אנא בחר קובץ בסיומת .json בלבד.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setParseError('הקובץ גדול מדי (מקסימום 5MB).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      parseJsonString(String(reader.result ?? ''), file.name);
    };
    reader.onerror = () => {
      setParseError('שגיאה בקריאת הקובץ מהמכשיר.');
    };
    reader.readAsText(file, 'utf-8');
  }

  function handleDownloadTemplate(key: keyof typeof SAMPLE_TEMPLATES) {
    const tpl = SAMPLE_TEMPLATES[key];
    const blob = new Blob([JSON.stringify(tpl.data, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `myhome-${key}-template.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleLoadTemplateIntoEditor(key: keyof typeof SAMPLE_TEMPLATES) {
    const tpl = SAMPLE_TEMPLATES[key];
    parseJsonString(JSON.stringify(tpl.data, null, 2), `myhome-${key}-template.json`);
  }

  async function handleConfirmImport() {
    if (!authUser) {
      onRequestAuth();
      return;
    }
    if (!parsedPayload) return;
    setSubmitting(true);
    setParseError(null);
    setResult(null);
    try {
      const summary = await onImportJson(parsedPayload);
      setResult(summary);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'שגיאה בייבוא קובץ ה-JSON.');
    } finally {
      setSubmitting(false);
    }
  }

  const detectedCounts = parsedPayload
    ? {
        stores: Array.isArray(parsedPayload.stores) ? parsedPayload.stores.length : 0,
        products: Array.isArray(parsedPayload.products) ? parsedPayload.products.length : 0,
        sets: Array.isArray(parsedPayload.designSets)
          ? parsedPayload.designSets.length
          : Array.isArray(parsedPayload.sets)
            ? parsedPayload.sets.length
            : 0,
        apartments: Array.isArray(parsedPayload.apartments) ? parsedPayload.apartments.length : 0,
        inventory: Array.isArray(parsedPayload.homeInventory) ? parsedPayload.homeInventory.length : 0,
      }
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="טעינת קובץ JSON למערכת"
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#DCD5C8] bg-[#FCFBF8] p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E6E0D4] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0D4A59]/10 text-[#0D4A59]">
              <FileJson className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-xl font-medium text-[#222222]">טעינת קובץ JSON למערכת</h2>
              <p className="text-xs text-[#595959]">
                ייבוא קטלוג חנויות ומוצרים, תוכניות דירות, סטים או מלאי בית מקובץ JSON תקני
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary h-10 w-10 p-0"
            aria-label="סגור חלון ייבוא JSON"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!authUser && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DFC7A0] bg-[#FDF7ED] px-4 py-3 text-xs text-[#7C3B0B]">
            <span>יש להתחבר כקבלן, ספק או דייר כדי לטעון קובץ JSON למערכת.</span>
            <button type="button" onClick={onRequestAuth} className="btn-primary px-3.5 py-1.5 text-xs">
              התחבר כעת
            </button>
          </div>
        )}

        {/* Drag & Drop File Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            handleFileChange(e.dataTransfer.files?.[0]);
          }}
          className={`mt-5 flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
            dragActive
              ? 'border-[#0D4A59] bg-[#EDF5F7]'
              : 'border-[#CFC8BA] bg-[#F7F4EE] hover:border-[#0D4A59]/60'
          }`}
        >
          <Upload className="h-7 w-7 text-[#0D4A59]" />
          <p className="mt-2 text-sm font-medium text-[#222222]">
            {fileName ? `קובץ נטען: ${fileName}` : 'גרור לכאן קובץ JSON או בחר מהמחשב'}
          </p>
          <p className="mt-1 text-xs text-[#595959]">
            מפתחות נתמכים: stores · products · designSets · apartments · homeInventory
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => handleFileChange(e.target.files?.[0])}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="btn-secondary mt-3 px-4 py-2 text-xs"
          >
            בחר קובץ JSON מהמחשב
          </button>
        </div>

        {/* Sample Templates */}
        <div className="mt-5">
          <div className="mb-2 text-xs font-semibold text-[#333333]">תבניות JSON מוכנות לדוגמה:</div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {(Object.keys(SAMPLE_TEMPLATES) as Array<keyof typeof SAMPLE_TEMPLATES>).map((key) => {
              const tpl = SAMPLE_TEMPLATES[key];
              return (
                <div
                  key={key}
                  className="flex flex-col justify-between rounded-lg border border-[#E2DCD0] bg-white p-3"
                >
                  <div>
                    <div className="text-xs font-semibold text-[#222222]">{tpl.label}</div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#595959]">{tpl.description}</p>
                  </div>
                  <div className="mt-2.5 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleLoadTemplateIntoEditor(key)}
                      className="btn-secondary flex-1 px-2 py-1.5 text-[11px]"
                    >
                      טען לדוגמה
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadTemplate(key)}
                      className="btn-secondary h-7 w-7 p-0"
                      title="הורד קובץ תבנית"
                      aria-label={`הורד ${tpl.label}`}
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Direct JSON Paste / Preview */}
        <div className="mt-4">
          <label className="mb-1.5 block text-xs font-medium text-[#333333]">
            תוכן ה-JSON (ניתן גם להדביק או לערוך ישירות):
          </label>
          <textarea
            rows={6}
            dir="ltr"
            value={rawText}
            onChange={(e) => parseJsonString(e.target.value)}
            placeholder='{"products": [{"name": "כורסת עיצוב", "price": 2400, "stock": 5}]}'
            className="w-full rounded-lg border border-[#DCDAD3] bg-white p-3 font-mono text-xs text-[#222222] outline-none focus:border-[#0D4A59]"
          />
        </div>

        {/* Parsed Preview Summary */}
        {detectedCounts && !parseError && (
          <div className="mt-3 rounded-lg border border-[#C9D8DC] bg-[#EDF5F1] px-4 py-3 text-xs text-[#222222]">
            <div className="font-semibold text-[#0D4A59]">תצוגה מקדימה לייבוא (קובץ תקין):</div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-nums text-[#333333]">
              <span>חנויות: {detectedCounts.stores}</span>
              <span>·</span>
              <span>מוצרים: {detectedCounts.products}</span>
              <span>·</span>
              <span>סטים: {detectedCounts.sets}</span>
              <span>·</span>
              <span>דירות: {detectedCounts.apartments}</span>
              <span>·</span>
              <span>פריטי מלאי: {detectedCounts.inventory}</span>
            </div>
          </div>
        )}

        {parseError && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#E5A99C] bg-[#FFF4F1] px-4 py-3 text-xs text-[#9A3412]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{parseError}</span>
          </div>
        )}

        {result && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#8AB89E] bg-[#EEF6F1] px-4 py-3 text-xs text-[#1E4D36]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <div className="font-semibold">{result.message}</div>
              <div className="mt-1 font-mono-nums">
                חנויות: {result.importedStores} · מוצרים: {result.importedProducts} · סטים: {result.importedSets} · דירות: {result.importedApartments} · מלאי: {result.importedInventory}
              </div>
            </div>
          </div>
        )}

        <div className="mt-5 flex items-center justify-end gap-2.5 border-t border-[#E6E0D4] pt-4">
          <button type="button" onClick={onClose} className="btn-secondary px-4 py-2 text-sm">
            סגור
          </button>
          <button
            type="button"
            disabled={!parsedPayload || Boolean(parseError) || submitting}
            onClick={handleConfirmImport}
            className="btn-primary px-5 py-2 text-sm"
          >
            {submitting ? 'מייבא נתונים...' : 'טען קובץ למערכת'}
          </button>
        </div>
      </div>
    </div>
  );
};
