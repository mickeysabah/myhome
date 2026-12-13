import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  ClipboardCheck,
  Plus,
  FileSpreadsheet,
  FileText,
  Store as StoreIcon,
  Upload,
  KeyRound,
  FileImage,
  UserCheck,
} from 'lucide-react';
import { exportReportToCsv, exportReportToPdf } from '../utils/exportReport';
import { TenantRoiCalculator } from './TenantRoiCalculator';
import type {
  Apartment,
  AuthUser,
  ChangeStatus,
  HomeInventoryItem,
  ProcurementStatus,
  Product,
  ProjectMode,
  ResidentAccessMode,
  Store,
  TenantChangeRequest,
} from '../types';

interface TenantChangesPortalProps {
  apartments: Apartment[];
  activeApartment: Apartment;
  onSelectApartment: (id: string) => void;
  changeRequests: TenantChangeRequest[];
  inventory: HomeInventoryItem[];
  products: Product[];
  stores: Store[];
  authUser: AuthUser | null;
  onRequestLogin: () => void;
  onCreateChange: (payload: {
    apartmentId: string;
    changeType: string;
    title: string;
    description: string;
    storeName: string;
    estimatedCost: number;
  }) => Promise<void>;
  onUpdateChange: (
    id: string,
    payload: {
      status?: ChangeStatus;
      procurementStatus?: ProcurementStatus;
      contractorNote?: string;
    }
  ) => Promise<void>;
  onUpdateApartmentBudget: (
    apartmentId: string,
    payload: {
      budgetLimit: number;
      cutoffDate: string;
      type: ProjectMode;
      residentAccessMode?: ResidentAccessMode;
    }
  ) => Promise<void>;
  onCreateApartment?: (payload: {
    title: string;
    projectName: string;
    type: ProjectMode;
    residentName: string;
    assignedBuyerEmail?: string;
    residentPassword?: string;
    budgetLimit: number;
    cutoffDate: string;
    areaSqm: number;
    roomsCount: number;
    residentAccessMode: ResidentAccessMode;
    floorPlanImageUrl?: string;
    floorPlanFileName?: string;
    floorPlanNotes?: string;
  }) => Promise<void>;
  onUpdateApartmentPlan?: (
    apartmentId: string,
    payload: {
      residentName?: string;
      assignedBuyerEmail?: string;
      residentPassword?: string;
      residentAccessMode?: ResidentAccessMode;
      floorPlanImageUrl?: string;
      floorPlanFileName?: string;
      floorPlanNotes?: string;
    }
  ) => Promise<void>;
  onUpdateProduct: (
    productId: string,
    updates: { price?: number; stock?: number }
  ) => Promise<{ notificationsCreated: number }>;
}

const CHANGE_STATUS_META: Record<ChangeStatus, { label: string; color: string }> = {
  pending: { label: 'ממתין לאישור קבלן', color: 'text-[#B45309]' },
  approved: { label: 'אושר לביצוע', color: 'text-[#2D6A4F]' },
  revision_requested: { label: 'נדרש תיקון דייר', color: 'text-[#1E6B4F]' },
  rejected: { label: 'נדחה', color: 'text-[#9A3412]' },
};

const PROC_STATUS_META: Record<ProcurementStatus, string> = {
  not_ordered: 'טרם הוזמן מהחנות',
  ordered_from_store: 'הוזמן אצל הספק',
  delivered_to_site: 'סופק לאתר הבנייה',
  installed: 'הותקן בדירה',
};

export const TenantChangesPortal: React.FC<TenantChangesPortalProps> = ({
  apartments,
  activeApartment,
  onSelectApartment,
  changeRequests,
  inventory,
  products,
  stores,
  authUser,
  onRequestLogin,
  onCreateChange,
  onUpdateChange,
  onUpdateApartmentBudget,
  onCreateApartment,
  onUpdateApartmentPlan,
  onUpdateProduct,
}) => {
  const [filterApt, setFilterApt] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [contractorView, setContractorView] = useState<'changes' | 'plans' | 'catalog'>('changes');

  // Resident new change form
  const [showForm, setShowForm] = useState(false);
  const [changeType, setChangeType] = useState('שדרוג ריצוף');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [storeName, setStoreName] = useState('אבן ושיש צור');
  const [estimatedCost, setEstimatedCost] = useState(4500);
  const [submitting, setSubmitting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Contractor apartment budget & access form
  const [editBudget, setEditBudget] = useState<number>(activeApartment.budgetLimit);
  const [editCutoff, setEditCutoff] = useState<string>(activeApartment.cutoffDate);
  const [editType, setEditType] = useState<ProjectMode>(activeApartment.type);
  const [editAccessMode, setEditAccessMode] = useState<ResidentAccessMode>(
    activeApartment.residentAccessMode ?? 'purchase_and_select'
  );
  const [savingBudget, setSavingBudget] = useState(false);

  // Contractor apartment plan upload & buyer assignment (existing apartment)
  const [planResidentName, setPlanResidentName] = useState(activeApartment.residentName);
  const [planBuyerEmail, setPlanBuyerEmail] = useState(activeApartment.assignedBuyerEmail ?? '');
  const [planResidentPassword, setPlanResidentPassword] = useState('');
  const [planNotes, setPlanNotes] = useState(activeApartment.floorPlanNotes ?? '');
  const [planImageData, setPlanImageData] = useState<string | undefined>(activeApartment.floorPlanImageUrl);
  const [planFileName, setPlanFileName] = useState<string | undefined>(activeApartment.floorPlanFileName);
  const [savingPlan, setSavingPlan] = useState(false);

  // Contractor create NEW apartment with floor plan + buyer access
  const [showNewAptForm, setShowNewAptForm] = useState(false);
  const [newAptTitle, setNewAptTitle] = useState('');
  const [newAptProject, setNewAptProject] = useState('מגדלי הים התיכון · שלב ג׳');
  const [newAptResidentName, setNewAptResidentName] = useState('');
  const [newAptBuyerEmail, setNewAptBuyerEmail] = useState('');
  const [newAptResidentPassword, setNewAptResidentPassword] = useState('');
  const [newAptBudget, setNewAptBudget] = useState(80000);
  const [newAptArea, setNewAptArea] = useState(112);
  const [newAptRooms, setNewAptRooms] = useState(4);
  const [newAptAccessMode, setNewAptAccessMode] = useState<ResidentAccessMode>('purchase_and_select');
  const [newAptPlanImage, setNewAptPlanImage] = useState<string | undefined>(undefined);
  const [newAptPlanFileName, setNewAptPlanFileName] = useState<string | undefined>(undefined);
  const [newAptPlanNotes, setNewAptPlanNotes] = useState('');

  // Contractor store catalog price/stock draft edits
  const [draftEdits, setDraftEdits] = useState<Record<string, { price: number; stock: number }>>({});
  const [savingProdId, setSavingProdId] = useState<string | null>(null);

  const isContractor = authUser?.role === 'contractor';

  useEffect(() => {
    setEditBudget(activeApartment.budgetLimit);
    setEditCutoff(activeApartment.cutoffDate);
    setEditType(activeApartment.type);
    setEditAccessMode(activeApartment.residentAccessMode ?? 'purchase_and_select');
    setPlanResidentName(activeApartment.residentName);
    setPlanBuyerEmail(activeApartment.assignedBuyerEmail ?? '');
    setPlanResidentPassword('');
    setPlanNotes(activeApartment.floorPlanNotes ?? '');
    setPlanImageData(activeApartment.floorPlanImageUrl);
    setPlanFileName(activeApartment.floorPlanFileName);
  }, [activeApartment]);

  function getExportScope() {
    const roleLabel =
      authUser?.role === 'contractor'
        ? 'דו"ח קבלן ראשי'
        : authUser?.role === 'resident'
          ? 'דו"ח דייר'
          : 'דו"ח תקציב ורכש';

    if (filterApt !== 'all') {
      const selected = apartments.find((a) => a.id === filterApt) ?? activeApartment;
      return {
        apartments: [selected],
        inventory,
        changeRequests,
        scopeLabel: selected.title,
        fileSlug: selected.id,
        roleLabel,
      };
    }
    if (authUser?.role === 'resident') {
      return {
        apartments: [activeApartment],
        inventory,
        changeRequests,
        scopeLabel: activeApartment.title,
        fileSlug: activeApartment.id,
        roleLabel,
      };
    }
    return {
      apartments,
      inventory,
      changeRequests,
      scopeLabel: 'כל הדירות בפרויקט',
      fileSlug: 'all-apartments',
      roleLabel,
    };
  }

  function handleExportCsv() {
    const scope = getExportScope();
    exportReportToCsv(scope);
    setFeedback({
      type: 'ok',
      text: `דוח CSV (${scope.scopeLabel}) הופק וירד למכשירך.`,
    });
  }

  async function handleExportPdf() {
    const scope = getExportScope();
    setExportingPdf(true);
    setFeedback(null);
    try {
      await exportReportToPdf(scope);
      setFeedback({
        type: 'ok',
        text: `דוח PDF (${scope.scopeLabel}) הופק וירד למכשירך.`,
      });
    } catch {
      setFeedback({ type: 'err', text: 'שגיאה בהפקת קובץ ה-PDF.' });
    } finally {
      setExportingPdf(false);
    }
  }

  const visibleChanges = useMemo(() => {
    return changeRequests.filter((c) => {
      if (filterApt !== 'all' && c.apartmentId !== filterApt) return false;
      if (filterStatus !== 'all' && c.status !== filterStatus) return false;
      return true;
    });
  }, [changeRequests, filterApt, filterStatus]);

  async function handleSubmitNewChange(e: React.FormEvent) {
    e.preventDefault();
    if (!authUser) {
      onRequestLogin();
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      await onCreateChange({
        apartmentId: activeApartment.id,
        changeType,
        title,
        description,
        storeName,
        estimatedCost,
      });
      setTitle('');
      setDescription('');
      setShowForm(false);
      setFeedback({ type: 'ok', text: 'בקשת השינוי נרשמה והועברה למעקב הקבלן.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'שגיאה בשליחת בקשת השינוי.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveBudget(e: React.FormEvent) {
    e.preventDefault();
    setSavingBudget(true);
    setFeedback(null);
    try {
      await onUpdateApartmentBudget(activeApartment.id, {
        budgetLimit: editBudget,
        cutoffDate: editCutoff,
        type: editType,
        residentAccessMode: editAccessMode,
      });
      setFeedback({
        type: 'ok',
        text: `מסגרת התקציב והרשאות הדייר של ${activeApartment.title} עודכנו בהצלחה.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'שגיאה בעדכון הגדרות הדירה.',
      });
    } finally {
      setSavingBudget(false);
    }
  }

  function handleReadPlanFile(
    file: File | undefined,
    onLoaded: (dataUrl: string, fileName: string) => void
  ) {
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      setFeedback({ type: 'err', text: 'קובץ התוכנית גדול מדי (מקסימום 6MB).' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onLoaded(reader.result, file.name);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveExistingPlan(e: React.FormEvent) {
    e.preventDefault();
    if (!onUpdateApartmentPlan) return;
    setSavingPlan(true);
    setFeedback(null);
    try {
      await onUpdateApartmentPlan(activeApartment.id, {
        residentName: planResidentName,
        assignedBuyerEmail: planBuyerEmail,
        residentPassword: planResidentPassword.trim() || undefined,
        residentAccessMode: editAccessMode,
        floorPlanImageUrl: planImageData,
        floorPlanFileName: planFileName,
        floorPlanNotes: planNotes,
      });
      const pwdNote = planResidentPassword.trim()
        ? ` שם כניסה לרוכש: "${planResidentName}" + הסיסמה שהוגדרה.`
        : '';
      setPlanResidentPassword('');
      setFeedback({
        type: 'ok',
        text: `תוכנית הדירה והרשאת הגישה לרוכש נשמרו עבור ${activeApartment.title}.${pwdNote}`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'שגיאה בשמירת תוכנית הדירה והרשאת הרוכש.',
      });
    } finally {
      setSavingPlan(false);
    }
  }

  async function handleCreateNewApartment(e: React.FormEvent) {
    e.preventDefault();
    if (!onCreateApartment) return;
    setSavingPlan(true);
    setFeedback(null);
    try {
      await onCreateApartment({
        title: newAptTitle,
        projectName: newAptProject,
        type: 'contractor',
        residentName: newAptResidentName,
        assignedBuyerEmail: newAptBuyerEmail.trim() || undefined,
        residentPassword: newAptResidentPassword.trim() || undefined,
        budgetLimit: newAptBudget,
        cutoffDate: '2027-04-30',
        areaSqm: newAptArea,
        roomsCount: newAptRooms,
        residentAccessMode: newAptAccessMode,
        floorPlanImageUrl: newAptPlanImage,
        floorPlanFileName: newAptPlanFileName,
        floorPlanNotes: newAptPlanNotes.trim() || undefined,
      });
      setFeedback({
        type: 'ok',
        text: `דירה חדשה "${newAptTitle}" נוצרה עם תוכנית והרשאת גישה לרוכש "${newAptResidentName}".`,
      });
      setNewAptTitle('');
      setNewAptResidentName('');
      setNewAptBuyerEmail('');
      setNewAptResidentPassword('');
      setNewAptPlanImage(undefined);
      setNewAptPlanFileName(undefined);
      setNewAptPlanNotes('');
      setShowNewAptForm(false);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'שגיאה ביצירת הדירה החדשה.',
      });
    } finally {
      setSavingPlan(false);
    }
  }

  async function handleSaveProduct(prod: Product) {
    const draft = draftEdits[prod.id] ?? { price: prod.price, stock: prod.stock };
    setSavingProdId(prod.id);
    setFeedback(null);
    try {
      const res = await onUpdateProduct(prod.id, {
        price: draft.price,
        stock: draft.stock,
      });
      const alertMsg =
        res.notificationsCreated > 0
          ? ` ונשלחו ${res.notificationsCreated} התראות אוטומטיות לדיירים עוקבים.`
          : '.';
      setFeedback({
        type: 'ok',
        text: `הפריט "${prod.name}" עודכן בהצלחה${alertMsg}`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'שגיאה בעדכון הפריט.',
      });
    } finally {
      setSavingProdId(null);
    }
  }

  return (
    <section id="changes-portal" className="border-t border-[#EAE9E5] bg-white py-16">
      <div className="mx-auto max-w-[1280px] px-6">
        <div className="flex flex-col justify-between gap-6 border-b border-[#E5E4DF] pb-6 lg:flex-row lg:items-end">
          <div className="max-w-xl">
            <div className="text-xs font-semibold tracking-wide text-[#1E6B4F]">
              פורטל קבלנים, תוכניות דירות ורוכשים (Houzz Pro)
            </div>
            <h2 className="mt-1 font-display text-2xl font-medium text-[#222222] sm:text-3xl">
              שינויי דיירים ורכש
            </h2>
            <p className="mt-1.5 text-sm text-[#595959]">
              מעקב בקשות, העלאת תוכניות דירות, הקצאת פרטי כניסה לרוכשים ואישורי רכש לקבלנים ולדיירים.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportCsv}
              className="btn-secondary px-4 py-2.5 text-xs whitespace-nowrap"
            >
              <FileSpreadsheet className="h-4 w-4 text-[#1E6B4F]" />
              <span>ייצוא CSV</span>
            </button>
            <button
              type="button"
              disabled={exportingPdf}
              onClick={handleExportPdf}
              className="btn-secondary px-4 py-2.5 text-xs whitespace-nowrap"
            >
              <FileText className="h-4 w-4 text-[#1E6B4F]" />
              <span>{exportingPdf ? 'מייצא PDF...' : 'ייצוא PDF'}</span>
            </button>
            {!authUser ? (
              <button
                type="button"
                onClick={onRequestLogin}
                className="btn-primary px-5 py-2.5 text-sm whitespace-nowrap"
              >
                <KeyRound className="h-4 w-4" />
                <span>כניסת דייר (בפרטי הקבלן) / קבלן</span>
              </button>
            ) : authUser.role === 'guest_shopper' ? (
              <button
                type="button"
                onClick={onRequestLogin}
                className="btn-secondary px-4 py-2.5 text-xs whitespace-nowrap"
              >
                <Building2 className="h-4 w-4" />
                <span>החלף לחשבון דייר / קבלן</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowForm((v) => !v)}
                className="btn-primary px-4 py-2.5 text-sm whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>בקשת שינוי חדשה</span>
              </button>
            )}
          </div>
        </div>

        {/* Resident View of Contractor-Uploaded Floor Plan */}
        {!isContractor && activeApartment.floorPlanImageUrl && (
          <div className="mt-6 flex flex-col gap-4 rounded-xl border border-[#E6E5E0] bg-[#FAF9F7] p-5 md:flex-row md:items-center">
            <img
              src={activeApartment.floorPlanImageUrl}
              alt={`תוכנית ${activeApartment.title}`}
              referrerPolicy="no-referrer"
              className="h-36 w-full rounded-lg border border-[#E0DFDA] object-cover md:w-56"
            />
            <div className="flex-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#222222]">
                <FileImage className="h-4 w-4 text-[#1E6B4F]" />
                <span>תוכנית הדירה שלך מהקבלן · {activeApartment.title}</span>
              </div>
              <p className="mt-1 text-xs text-[#595959]">
                {activeApartment.floorPlanNotes || 'תוכנית אדריכלית מעודכנת שהועלתה על ידי הקבלן עבור רוכש הדירה.'}
              </p>
              <a
                href="#room-planner"
                className="btn-secondary mt-3 px-3.5 py-1.5 text-xs"
              >
                פתח את התוכנית במתכנן החדר לגרירת רהיטים
              </a>
            </div>
          </div>
        )}

        {/* Contractor Budget & Resident Access Control Panel */}
        {isContractor && (
          <form
            onSubmit={handleSaveBudget}
            className="mt-6 rounded-xl border border-[#D4E4DC] bg-[#F7FBF9] p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D2DFE2] pb-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#222222]">
                <ClipboardCheck className="h-4 w-4 text-[#0D4A59]" />
                <span>ניהול תקציב והרשאות רכישה לדייר (הרשאת קבלן)</span>
              </div>
              <select
                value={activeApartment.id}
                onChange={(e) => {
                  onSelectApartment(e.target.value);
                }}
                className="rounded-lg border border-[#D4D2CB] bg-white px-3 py-1.5 text-xs font-medium outline-none focus:border-[#0D4A59]"
              >
                {apartments.map((apt) => (
                  <option key={apt.id} value={apt.id}>
                    {apt.title} ({apt.residentName})
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label className="mb-1 block text-xs text-[#4A5E65]">תקרת תקציב לדייר (₪)</label>
                <input
                  type="number"
                  min={5000}
                  step={500}
                  value={editBudget}
                  onChange={(e) => setEditBudget(Number(e.target.value) || 0)}
                  className="w-full rounded-lg border border-[#D4D2CB] bg-white px-3 py-2 font-mono-nums text-sm outline-none focus:border-[#0D4A59]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#4A5E65]">תאריך סגירת שינויים</label>
                <input
                  type="date"
                  value={editCutoff}
                  onChange={(e) => setEditCutoff(e.target.value)}
                  className="w-full rounded-lg border border-[#D4D2CB] bg-white px-3 py-2 font-mono-nums text-sm outline-none focus:border-[#0D4A59]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#4A5E65]">סיווג פרויקט</label>
                <select
                  value={editType}
                  onChange={(e) => setEditType(e.target.value as ProjectMode)}
                  className="w-full rounded-lg border border-[#D4D2CB] bg-white px-3 py-2 text-sm outline-none focus:border-[#0D4A59]"
                >
                  <option value="contractor">דירה חדשה מקבלן</option>
                  <option value="renovation">דירה בשיפוץ</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#4A5E65]">הרשאת דייר במערכת</label>
                <select
                  value={editAccessMode}
                  onChange={(e) => setEditAccessMode(e.target.value as ResidentAccessMode)}
                  className="w-full rounded-lg border border-[#D4D2CB] bg-white px-3 py-2 text-sm outline-none focus:border-[#0D4A59]"
                >
                  <option value="purchase_and_select">רכישה ובחירה חופשית</option>
                  <option value="select_only">בחירת מוצרים לאישור קבלן</option>
                  <option value="view_only">צפייה בלבד (נעול)</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={savingBudget}
                  className="btn-primary w-full px-4 py-2 text-sm"
                >
                  {savingBudget ? 'שומר...' : 'שמור הגדרות'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* New Change Request Form */}
        {showForm && authUser && (
          <form onSubmit={handleSubmitNewChange} className="mt-6 rounded-xl border border-[#E0DAD0] bg-white p-6 shadow-xs">
            <h3 className="text-base font-semibold text-[#222222]">הגשת בקשת שינוי דיירים חדשה</h3>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-[#595959]">קטגוריית שינוי</label>
                <select
                  value={changeType}
                  onChange={(e) => setChangeType(e.target.value)}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-sm outline-none focus:border-[#1E6B4F]"
                >
                  <option value="שדרוג ריצוף">שדרוג ריצוף וחיפוי</option>
                  <option value="הזזת נקודת תאורה">שינוי תאורה וחשמל</option>
                  <option value="שינוי נגרות מטבח">שינוי נגרות ומטבח</option>
                  <option value="דלתות וחלונות">דלתות וחלונות</option>
                  <option value="בחירת סט ריהוט">בחירת סט ריהוט</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#595959]">חנות ספק בקניון</label>
                <select
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-sm outline-none focus:border-[#1E6B4F]"
                >
                  {stores.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#595959]">עלות משוערת (₪)</label>
                <input
                  type="number"
                  min={0}
                  value={estimatedCost}
                  onChange={(e) => setEstimatedCost(Number(e.target.value) || 0)}
                  className="w-full rounded-lg border border-[#DCDAD3] px-3 py-2 font-mono-nums text-sm outline-none focus:border-[#1E6B4F]"
                />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-[#595959]">כותרת הבקשה</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="לדוגמה: הרחבת אריחי מטבח לגימור מט"
                  className="w-full rounded-lg border border-[#DCDAD3] px-3 py-2 text-sm outline-none focus:border-[#1E6B4F]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#595959]">פירוט והערות לביצוע</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="פרטים טכניים או שמירה על פתחים קיימים"
                  className="w-full rounded-lg border border-[#DCDAD3] px-3 py-2 text-sm outline-none focus:border-[#1E6B4F]"
                />
              </div>
            </div>

            <div className="mt-4 flex items-center gap-3">
              <button
                type="submit"
                disabled={submitting}
                className="btn-primary px-5 py-2 text-sm"
              >
                {submitting ? 'שולח...' : 'שלח בקשה לאישור'}
              </button>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="btn-secondary px-4 py-2 text-sm"
              >
                ביטול
              </button>
            </div>
          </form>
        )}

        {feedback && (
          <div
            className={`mt-5 rounded-xl border px-4 py-3 text-sm shadow-2xs ${
              feedback.type === 'ok'
                ? 'border-[#8AB89E] bg-[#EEF6F1] text-[#1E4D36]'
                : 'border-[#E5A99C] bg-[#FFF4F1] text-[#9A3412]'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Contractor Sub-Navigation (Changes vs. Apartment Plans & Buyer Access vs. Store Prices/Stock) */}
        {isContractor && (
          <div className="mt-6 flex flex-wrap items-center gap-2 border-b border-[#DCD5C9] pb-3">
            <button
              type="button"
              onClick={() => setContractorView('changes')}
              className={`rounded-lg px-4 py-2 text-xs font-medium whitespace-nowrap transition-all ${
                contractorView === 'changes'
                  ? 'bg-[#0D4A59] text-white shadow-xs'
                  : 'border border-[#DCDAD3] bg-white text-[#333333] hover:border-[#0D4A59]'
              }`}
            >
              יומן שינויי דיירים ({changeRequests.length})
            </button>
            <button
              type="button"
              onClick={() => setContractorView('plans')}
              className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium whitespace-nowrap transition-all ${
                contractorView === 'plans'
                  ? 'bg-[#0D4A59] text-white shadow-xs'
                  : 'border border-[#DCDAD3] bg-white text-[#333333] hover:border-[#0D4A59]'
              }`}
            >
              <FileImage className="h-3.5 w-3.5" />
              <span>תוכניות דירות והקצאת גישה לרוכשים ({apartments.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setContractorView('catalog')}
              className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium whitespace-nowrap transition-all ${
                contractorView === 'catalog'
                  ? 'bg-[#0D4A59] text-white shadow-xs'
                  : 'border border-[#DCDAD3] bg-white text-[#333333] hover:border-[#0D4A59]'
              }`}
            >
              <StoreIcon className="h-3.5 w-3.5" />
              <span>ניהול מחירים ומלאי חנויות</span>
            </button>
          </div>
        )}

        {contractorView === 'plans' && isContractor ? (
          <div className="mt-5 space-y-6">
            {/* Existing Apartment Floor Plan Upload & Buyer Credentials Assignment */}
            <form
              onSubmit={handleSaveExistingPlan}
              className="rounded-xl border border-[#E6E5E0] bg-white p-6 shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAE5DC] pb-4">
                <div>
                  <h3 className="text-base font-semibold text-[#222222]">
                    טעינת תוכנית דירה והנפקת שם וסיסמה לרוכש — {activeApartment.title}
                  </h3>
                  <p className="mt-0.5 text-xs text-[#595959]">
                    הדייר יזדהה במערכת באמצעות שם הרוכש (או האימייל) והסיסמה שתקבע כאן, ויקבל גישה בלעדית לדירה זו.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNewAptForm((v) => !v)}
                  className="btn-warm px-4 py-2 text-xs whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{showNewAptForm ? 'סגור טופס דירה חדשה' : 'הוסף דירה חדשה לפרויקט'}</span>
                </button>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="space-y-4 lg:col-span-7">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#333333]">
                        שם רוכש הדירה (משמש לזיהוי בכניסה)
                      </label>
                      <input
                        type="text"
                        required
                        value={planResidentName}
                        onChange={(e) => setPlanResidentName(e.target.value)}
                        className="w-full rounded-lg border border-[#DCDAD3] px-3 py-2 text-sm outline-none focus:border-[#0D4A59]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#333333]">
                        אימייל רוכש הדירה (אופציונלי — נועל גישה לדירה)
                      </label>
                      <input
                        type="email"
                        value={planBuyerEmail}
                        onChange={(e) => setPlanBuyerEmail(e.target.value)}
                        placeholder="buyer@example.com"
                        className="w-full rounded-lg border border-[#DCDAD3] px-3 py-2 text-sm outline-none focus:border-[#0D4A59]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#333333]">
                        הגדר / אפס סיסמת כניסה לדייר (למסירה לרוכש)
                      </label>
                      <input
                        type="text"
                        value={planResidentPassword}
                        onChange={(e) => setPlanResidentPassword(e.target.value)}
                        placeholder="לדוגמה: dirah12b (לפחות 4 תווים)"
                        className="w-full rounded-lg border border-[#DCDAD3] px-3 py-2 text-sm outline-none focus:border-[#0D4A59]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#333333]">
                        הערות אדריכליות על התוכנית
                      </label>
                      <input
                        type="text"
                        value={planNotes}
                        onChange={(e) => setPlanNotes(e.target.value)}
                        placeholder="כיווני שמש, פתחים נעולים, הערות מפרט..."
                        className="w-full rounded-lg border border-[#DCDAD3] px-3 py-2 text-sm outline-none focus:border-[#0D4A59]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <label className="btn-secondary cursor-pointer px-4 py-2 text-xs">
                      <Upload className="h-3.5 w-3.5 text-[#0D4A59]" />
                      <span>{planFileName ? `קובץ תוכנית: ${planFileName}` : 'טען תמונת תוכנית דירה (PNG/JPG)'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) =>
                          handleReadPlanFile(e.target.files?.[0], (url, fname) => {
                            setPlanImageData(url);
                            setPlanFileName(fname);
                          })
                        }
                        className="hidden"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={savingPlan}
                      className="btn-primary px-5 py-2 text-xs"
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      <span>{savingPlan ? 'שומר...' : 'שמור תוכנית והרשאת גישה לרוכש'}</span>
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-5">
                  <div className="flex h-full min-h-[180px] flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-[#D4D2CB] bg-[#FAF9F7] p-3">
                    {planImageData ? (
                      <img
                        src={planImageData}
                        alt={`תוכנית ${activeApartment.title}`}
                        referrerPolicy="no-referrer"
                        className="max-h-52 w-full rounded-lg object-contain"
                      />
                    ) : (
                      <div className="text-center text-xs text-[#6B7B80]">
                        <FileImage className="mx-auto mb-2 h-8 w-8 text-[#8A9499]" />
                        <div>טרם הועלתה תמונת תוכנית לדירה זו</div>
                        <div className="mt-0.5 text-[11px]">לחץ על &quot;טען תמונת תוכנית דירה&quot; משמאל</div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </form>

            {/* Create Brand New Apartment with Plan + Buyer Login */}
            {showNewAptForm && onCreateApartment && (
              <form
                onSubmit={handleCreateNewApartment}
                className="rounded-xl border border-[#DFC7A0] bg-[#FDF9F1] p-6 shadow-xs"
              >
                <h3 className="text-base font-semibold text-[#222222]">הוספת דירה חדשה עם תוכנית והרשאת רוכש</h3>
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs text-[#595959]">שם / מספר דירה *</label>
                    <input
                      type="text"
                      required
                      value={newAptTitle}
                      onChange={(e) => setNewAptTitle(e.target.value)}
                      placeholder="לדוגמה: דירה 14 א׳ — בניין B"
                      className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-sm outline-none focus:border-[#0D4A59]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#595959]">שם הפרויקט</label>
                    <input
                      type="text"
                      value={newAptProject}
                      onChange={(e) => setNewAptProject(e.target.value)}
                      className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-sm outline-none focus:border-[#0D4A59]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#595959]">שם רוכש הדירה (שם כניסה) *</label>
                    <input
                      type="text"
                      required
                      value={newAptResidentName}
                      onChange={(e) => setNewAptResidentName(e.target.value)}
                      placeholder="לדוגמה: משפחת גולן"
                      className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-sm outline-none focus:border-[#0D4A59]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#595959]">סיסמת כניסה לרוכש (למסירה) *</label>
                    <input
                      type="text"
                      required
                      minLength={4}
                      value={newAptResidentPassword}
                      onChange={(e) => setNewAptResidentPassword(e.target.value)}
                      placeholder="לפחות 4 תווים"
                      className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-sm outline-none focus:border-[#0D4A59]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#595959]">אימייל רוכש (אופציונלי)</label>
                    <input
                      type="email"
                      value={newAptBuyerEmail}
                      onChange={(e) => setNewAptBuyerEmail(e.target.value)}
                      placeholder="golan@example.com"
                      className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-sm outline-none focus:border-[#0D4A59]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#595959]">הרשאת רוכש במערכת</label>
                    <select
                      value={newAptAccessMode}
                      onChange={(e) => setNewAptAccessMode(e.target.value as ResidentAccessMode)}
                      className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-sm outline-none focus:border-[#0D4A59]"
                    >
                      <option value="purchase_and_select">רכישה ובחירה חופשית</option>
                      <option value="select_only">בחירת מוצרים לאישור קבלן</option>
                      <option value="view_only">צפייה בלבד</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#595959]">תקציב מאושר (₪)</label>
                    <input
                      type="number"
                      min={5000}
                      step={500}
                      value={newAptBudget}
                      onChange={(e) => setNewAptBudget(Number(e.target.value) || 50000)}
                      className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 font-mono-nums text-sm outline-none focus:border-[#0D4A59]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#595959]">שטח (מ"ר)</label>
                    <input
                      type="number"
                      min={25}
                      value={newAptArea}
                      onChange={(e) => setNewAptArea(Number(e.target.value) || 100)}
                      className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 font-mono-nums text-sm outline-none focus:border-[#0D4A59]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#595959]">חדרים</label>
                    <input
                      type="number"
                      step={0.5}
                      min={1}
                      value={newAptRooms}
                      onChange={(e) => setNewAptRooms(Number(e.target.value) || 4)}
                      className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 font-mono-nums text-sm outline-none focus:border-[#0D4A59]"
                    />
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <label className="btn-secondary cursor-pointer px-4 py-2 text-xs">
                    <Upload className="h-3.5 w-3.5 text-[#0D4A59]" />
                    <span>{newAptPlanFileName ? `תוכנית נטענה: ${newAptPlanFileName}` : 'העלה תמונת תוכנית דירה'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) =>
                        handleReadPlanFile(e.target.files?.[0], (url, fname) => {
                          setNewAptPlanImage(url);
                          setNewAptPlanFileName(fname);
                        })
                      }
                      className="hidden"
                    />
                  </label>
                  <input
                    type="text"
                    value={newAptPlanNotes}
                    onChange={(e) => setNewAptPlanNotes(e.target.value)}
                    placeholder="הערות על תוכנית הדירה..."
                    className="flex-1 rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs outline-none focus:border-[#0D4A59]"
                  />
                  <button type="submit" disabled={savingPlan} className="btn-primary px-5 py-2 text-xs">
                    {savingPlan ? 'יוצר דירה...' : 'צור דירה והקצה גישה לרוכש'}
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : contractorView === 'catalog' && isContractor ? (
          <div className="mt-4 overflow-x-auto rounded-xl border border-[#E0DAD0] bg-white shadow-xs">
            <table className="w-full border-collapse text-right text-sm">
              <thead>
                <tr className="border-b border-[#E6E5E0] bg-[#FAF9F7] text-xs font-medium text-[#595959]">
                  <th className="px-4 py-3">מק״ט</th>
                  <th className="px-4 py-3">פריט</th>
                  <th className="px-4 py-3">חנות ספק</th>
                  <th className="px-4 py-3">מחיר ליחידה (₪)</th>
                  <th className="px-4 py-3">מלאי בחנות</th>
                  <th className="px-4 py-3">עדכון</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5]">
                {products.map((prod) => {
                  const draft = draftEdits[prod.id] ?? { price: prod.price, stock: prod.stock };
                  return (
                    <tr key={prod.id} className="hover:bg-[#FAF9F7]/70">
                      <td className="px-4 py-3 font-mono-nums text-xs text-[#595959]">{prod.sku}</td>
                      <td className="px-4 py-3 font-medium text-[#222222]">{prod.name}</td>
                      <td className="px-4 py-3 text-xs text-[#595959]">{prod.storeName}</td>
                      <td className="px-4 py-3">
                        <input
                          type="number"
                          min={10}
                          value={draft.price}
                          onChange={(e) =>
                            setDraftEdits((prev) => ({
                              ...prev,
                              [prod.id]: { ...draft, price: Number(e.target.value) || 0 },
                            }))
                          }
                          className="w-28 rounded-lg border border-[#DCDAD3] px-2.5 py-1 font-mono-nums text-xs outline-none focus:border-[#1E6B4F]"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="number"
                          min={0}
                          value={draft.stock}
                          onChange={(e) =>
                            setDraftEdits((prev) => ({
                              ...prev,
                              [prod.id]: { ...draft, stock: Math.max(0, Number(e.target.value) || 0) },
                            }))
                          }
                          className="w-20 rounded-lg border border-[#DCDAD3] px-2.5 py-1 font-mono-nums text-xs outline-none focus:border-[#1E6B4F]"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          disabled={savingProdId === prod.id}
                          onClick={() => handleSaveProduct(prod)}
                          className="btn-primary px-3 py-1.5 text-xs whitespace-nowrap"
                        >
                          {savingProdId === prod.id ? 'שומר...' : 'שמור ועדכן'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <>
            {/* Filters */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'all', label: 'כל הבקשות' },
                  { id: 'pending', label: 'ממתין לאישור' },
                  { id: 'approved', label: 'אושר' },
                  { id: 'revision_requested', label: 'נדרש תיקון' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterStatus(tab.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-all ${
                      filterStatus === tab.id
                        ? 'bg-[#222222] text-white shadow-xs'
                        : 'border border-[#DCDAD3] bg-white text-[#333333] hover:border-[#1E6B4F]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <select
                value={filterApt}
                onChange={(e) => setFilterApt(e.target.value)}
                className="rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
              >
                <option value="all">כל הדירות בפרויקט</option>
                {apartments.map((apt) => (
                  <option key={apt.id} value={apt.id}>
                    {apt.title}
                  </option>
                ))}
              </select>
            </div>

            {/* Changes & Procurement Table */}
            <div className="mt-4 overflow-x-auto rounded-xl border border-[#E0DAD0] bg-white shadow-xs">
              <table className="w-full border-collapse text-right text-sm">
                <thead>
                  <tr className="border-b border-[#E6E5E0] bg-[#FAF9F7] text-xs font-medium text-[#595959]">
                    <th className="px-4 py-3">דירה ודייר</th>
                    <th className="px-4 py-3">סוג ותיאור השינוי</th>
                    <th className="px-4 py-3">חנות / ספק</th>
                    <th className="px-4 py-3 text-left">עלות</th>
                    <th className="px-4 py-3">סטטוס אישור</th>
                    <th className="px-4 py-3">מעקב רכש והתקנה</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE5]">
                  {visibleChanges.map((chg) => {
                    const statusMeta = CHANGE_STATUS_META[chg.status];
                    return (
                      <tr key={chg.id} className="align-top transition-colors hover:bg-[#FAF9F7]/70">
                        <td className="px-4 py-3.5">
                          <div className="font-medium text-[#222222]">{chg.apartmentTitle}</div>
                          <div className="mt-0.5 text-xs text-[#595959]">{chg.residentName}</div>
                        </td>
                        <td className="max-w-sm px-4 py-3.5">
                          <div className="text-xs font-medium text-[#1E6B4F]">{chg.changeType}</div>
                          <div className="mt-0.5 font-medium text-[#222222]">{chg.title}</div>
                          {chg.description && (
                            <p className="mt-1 text-xs text-[#595959]">{chg.description}</p>
                          )}
                          {chg.contractorNote && (
                            <p className="mt-1 text-xs text-[#6B7B80]">הערת קבלן: {chg.contractorNote}</p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#3C4F56]">{chg.storeName}</td>
                        <td className="px-4 py-3.5 text-left font-mono-nums font-semibold text-[#222222]">
                          ₪{chg.estimatedCost.toLocaleString('he-IL')}
                        </td>
                        <td className="px-4 py-3.5">
                          {isContractor ? (
                            <select
                              value={chg.status}
                              onChange={(e) =>
                                onUpdateChange(chg.id, { status: e.target.value as ChangeStatus })
                              }
                              className={`rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs font-medium outline-none focus:border-[#1E6B4F] ${statusMeta.color}`}
                            >
                              <option value="pending">ממתין לאישור קבלן</option>
                              <option value="approved">אושר לביצוע</option>
                              <option value="revision_requested">נדרש תיקון דייר</option>
                              <option value="rejected">נדחה</option>
                            </select>
                          ) : (
                            <span className={`text-xs font-medium ${statusMeta.color}`}>
                              {statusMeta.label}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          {isContractor ? (
                            <select
                              value={chg.procurementStatus}
                              onChange={(e) =>
                                onUpdateChange(chg.id, {
                                  procurementStatus: e.target.value as ProcurementStatus,
                                })
                              }
                              className="rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                            >
                              <option value="not_ordered">טרם הוזמן מהחנות</option>
                              <option value="ordered_from_store">הוזמן אצל הספק</option>
                              <option value="delivered_to_site">סופק לאתר הבנייה</option>
                              <option value="installed">הותקן בדירה</option>
                            </select>
                          ) : (
                            <span className="text-xs text-[#3C4F56]">
                              {PROC_STATUS_META[chg.procurementStatus]}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        <TenantRoiCalculator
          apartments={apartments}
          activeApartment={activeApartment}
          onSelectApartment={onSelectApartment}
          inventory={inventory}
          changeRequests={changeRequests}
        />
      </div>
    </section>
  );
};
