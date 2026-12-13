import React, { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Check,
  Download,
  ExternalLink,
  HardHat,
  Home,
  List,
  LayoutGrid,
  MapPin,
  Plus,
  RefreshCw,
  Trash2,
  AlertTriangle,
  Bell,
  Lock,
} from 'lucide-react';
import type {
  Apartment,
  AuthUser,
  HomeInventoryItem,
  ProjectMilestone,
  ProjectMilestoneAudience,
  ProjectMilestoneCategory,
  ProjectMilestoneStatus,
  TenantChangeRequest,
} from '../types';
import {
  MILESTONE_CATEGORY_LABEL,
  buildLiveFeedUrls,
  buildOutlookCalendarUrl,
  downloadIcsFile,
} from '../utils/calendarSync';

interface ProjectCalendarProps {
  apartments: Apartment[];
  activeApartment: Apartment;
  onSelectApartment: (id: string) => void;
  milestones: ProjectMilestone[];
  inventory: HomeInventoryItem[];
  changeRequests: TenantChangeRequest[];
  authUser: AuthUser | null;
  onRequestAuth: () => void;
  onCreateMilestone: (payload: {
    apartmentId: string;
    title: string;
    description: string;
    category: ProjectMilestoneCategory;
    audience: ProjectMilestoneAudience;
    date: string;
    startTime: string;
    endTime: string;
    location: string;
    reminderHours: number;
  }) => Promise<void>;
  onUpdateMilestone: (
    id: string,
    updates: Partial<Pick<ProjectMilestone, 'status' | 'residentConfirmed' | 'date' | 'title'>>
  ) => Promise<void>;
  onDeleteMilestone: (id: string) => Promise<void>;
}

const HEBREW_MONTHS = [
  'ינואר',
  'פברואר',
  'מרץ',
  'אפריל',
  'מאי',
  'יוני',
  'יולי',
  'אוגוסט',
  'ספטמבר',
  'אוקטובר',
  'נובמבר',
  'דצמבר',
];

const HEBREW_WEEKDAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

const CATEGORY_STYLE: Record<
  ProjectMilestoneCategory,
  { dot: string; text: string; bg: string; border: string }
> = {
  construction: {
    dot: 'bg-[#1E6B4F]',
    text: 'text-[#1E6B4F]',
    bg: 'bg-[#EDF5F1]',
    border: 'border-[#C6DFD3]',
  },
  tenant_deadline: {
    dot: 'bg-[#B45309]',
    text: 'text-[#92400E]',
    bg: 'bg-[#FEF3C7]',
    border: 'border-[#F5D08A]',
  },
  delivery: {
    dot: 'bg-[#2563EB]',
    text: 'text-[#1D4ED8]',
    bg: 'bg-[#EFF6FF]',
    border: 'border-[#BFDBFE]',
  },
  inspection: {
    dot: 'bg-[#7C3AED]',
    text: 'text-[#6D28D9]',
    bg: 'bg-[#F5F3FF]',
    border: 'border-[#DDD6FE]',
  },
  handover: {
    dot: 'bg-[#222222]',
    text: 'text-[#222222]',
    bg: 'bg-[#F3F2EE]',
    border: 'border-[#DCDAD3]',
  },
};

const STATUS_LABEL: Record<ProjectMilestoneStatus, string> = {
  scheduled: 'מתוכנן',
  in_progress: 'בביצוע',
  completed: 'הושלם',
  delayed: 'נדחה / דחוף',
};

const AUDIENCE_LABEL: Record<ProjectMilestoneAudience, string> = {
  both: 'דייר + קבלן',
  resident: 'לדייר',
  contractor: 'לקבלן',
};

function parseIsoDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function formatIsoDate(year: number, monthIndex: number, day: number): string {
  const mm = String(monthIndex + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

function formatHebrewDate(dateStr: string): string {
  const dt = parseIsoDate(dateStr);
  return `${dt.getDate()} ב${HEBREW_MONTHS[dt.getMonth()]} ${dt.getFullYear()}`;
}

function getDaysDiffFromToday(dateStr: string): number {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = parseIsoDate(dateStr);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function formatCountdownLabel(dateStr: string, status: ProjectMilestoneStatus): string {
  if (status === 'completed') return 'הושלם';
  const diff = getDaysDiffFromToday(dateStr);
  if (diff === 0) return 'היום';
  if (diff === 1) return 'מחר';
  if (diff > 1) return `בעוד ${diff} ימים`;
  return `באיחור של ${Math.abs(diff)} ימים`;
}

type DisplayMilestone = ProjectMilestone & { isAutoDerived?: boolean };

export const ProjectCalendar: React.FC<ProjectCalendarProps> = ({
  apartments,
  activeApartment,
  onSelectApartment,
  milestones,
  inventory,
  changeRequests,
  authUser,
  onRequestAuth,
  onCreateMilestone,
  onUpdateMilestone,
  onDeleteMilestone,
}) => {
  const isContractor = authUser?.role === 'contractor';
  const isResident = authUser?.role === 'resident';
  const canAddEvent = isContractor || isResident;

  const [viewMode, setViewMode] = useState<'month' | 'timeline'>('month');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ProjectMilestoneCategory>('all');
  const [audienceFilter, setAudienceFilter] = useState<'all' | ProjectMilestoneAudience>('all');
  const [includeLinkedItems, setIncludeLinkedItems] = useState(true);

  // Default calendar month to current month (Dec 2026) or first upcoming milestone month
  const initialDate = useMemo(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, []);
  const [viewYear, setViewYear] = useState(initialDate.year);
  const [viewMonth, setViewMonth] = useState(initialDate.month);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  // New milestone form state
  const [composerOpen, setComposerOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ProjectMilestoneCategory>(
    isContractor ? 'construction' : 'delivery'
  );
  const [audience, setAudience] = useState<ProjectMilestoneAudience>('both');
  const [date, setDate] = useState(() => {
    const dt = new Date();
    dt.setDate(dt.getDate() + 5);
    return formatIsoDate(dt.getFullYear(), dt.getMonth(), dt.getDate());
  });
  const [startTime, setStartTime] = useState('09:30');
  const [endTime, setEndTime] = useState('11:00');
  const [location, setLocation] = useState(`${activeApartment.projectName} · ${activeApartment.title}`);
  const [reminderHours, setReminderHours] = useState(24);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // External sync feed copy state
  const [syncAudience, setSyncAudience] = useState<'all' | 'resident' | 'contractor'>('all');
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Combine persisted apartment milestones + optional auto-derived deliveries/cutoff/changes
  const allApartmentMilestones: DisplayMilestone[] = useMemo(() => {
    const base: DisplayMilestone[] = milestones.filter((m) => m.apartmentId === activeApartment.id);

    if (!includeLinkedItems) {
      return [...base].sort((a, b) => a.date.localeCompare(b.date));
    }

    const derived: DisplayMilestone[] = [];

    // Apartment master cutoff date
    if (
      activeApartment.cutoffDate &&
      /^\d{4}-\d{2}-\d{2}$/.test(activeApartment.cutoffDate) &&
      !base.some((m) => m.date === activeApartment.cutoffDate && m.category === 'tenant_deadline')
    ) {
      derived.push({
        id: `auto-cutoff-${activeApartment.id}`,
        apartmentId: activeApartment.id,
        title: `מועד חתך סופי לשינויי דיירים (${activeApartment.title})`,
        description: 'תאריך נעילה חוזי של הקבלן להגשת כלל בקשות שינויי הדיירים והזמנות המפרט.',
        category: 'tenant_deadline',
        audience: 'both',
        status: 'scheduled',
        date: activeApartment.cutoffDate,
        startTime: '17:00',
        endTime: '18:00',
        location: activeApartment.projectName,
        reminderHours: 72,
        residentConfirmed: false,
        createdByName: activeApartment.contractorName,
        createdByRole: 'contractor',
        createdAt: activeApartment.cutoffDate,
        updatedAt: activeApartment.cutoffDate,
        isAutoDerived: true,
      });
    }

    // Active in-transit / ordered inventory deliveries
    const activeDeliveries = inventory.filter(
      (item) =>
        item.apartmentId === activeApartment.id &&
        (item.status === 'in_transit' || item.status === 'ordered')
    );
    activeDeliveries.forEach((item, idx) => {
      const baseDate = new Date();
      baseDate.setDate(baseDate.getDate() + (item.status === 'in_transit' ? 3 + idx * 2 : 11 + idx * 3));
      const iso = formatIsoDate(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
      derived.push({
        id: `auto-inv-${item.id}`,
        apartmentId: activeApartment.id,
        title: `אספקה צפויה: ${item.productName}`,
        description: `ספק: ${item.storeName} · חדר יעד: ${item.room} · כמות: ${item.quantity} (${item.status === 'in_transit' ? 'בדרך לאתר' : 'הוזמן מהספק'}).`,
        category: 'delivery',
        audience: 'both',
        status: item.status === 'in_transit' ? 'in_progress' : 'scheduled',
        date: iso,
        startTime: '09:00',
        endTime: '12:00',
        location: `${activeApartment.projectName} · ${activeApartment.title}`,
        reminderHours: 24,
        residentConfirmed: true,
        createdByName: item.storeName,
        createdByRole: 'supplier',
        createdAt: item.updatedAt,
        updatedAt: item.updatedAt,
        isAutoDerived: true,
      });
    });

    // Pending contractor approval tenant change requests
    const pendingChanges = changeRequests.filter(
      (c) => c.apartmentId === activeApartment.id && c.status === 'pending'
    );
    pendingChanges.forEach((chg, idx) => {
      const targetDt = new Date();
      targetDt.setDate(targetDt.getDate() + 4 + idx * 2);
      const iso = formatIsoDate(targetDt.getFullYear(), targetDt.getMonth(), targetDt.getDate());
      derived.push({
        id: `auto-chg-${chg.id}`,
        apartmentId: activeApartment.id,
        title: `אישור בקשת שינוי דיירים: ${chg.title}`,
        description: `${chg.description} · ספק: ${chg.storeName} · עלות משוערת: ₪${chg.estimatedCost.toLocaleString('he-IL')}.`,
        category: 'inspection',
        audience: 'contractor',
        status: 'scheduled',
        date: iso,
        startTime: '11:00',
        endTime: '12:00',
        location: 'פורטל שינויי דיירים · myhome',
        reminderHours: 24,
        residentConfirmed: true,
        createdByName: chg.residentName,
        createdByRole: 'resident',
        createdAt: chg.createdAt,
        updatedAt: chg.updatedAt,
        isAutoDerived: true,
      });
    });

    return [...base, ...derived].sort((a, b) => a.date.localeCompare(b.date));
  }, [milestones, activeApartment, inventory, changeRequests, includeLinkedItems]);

  const filteredMilestones = useMemo(() => {
    return allApartmentMilestones.filter((m) => {
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      if (audienceFilter !== 'all') {
        if (audienceFilter === 'resident' && m.audience !== 'resident' && m.audience !== 'both') {
          return false;
        }
        if (audienceFilter === 'contractor' && m.audience !== 'contractor' && m.audience !== 'both') {
          return false;
        }
        if (audienceFilter === 'both' && m.audience !== 'both') {
          return false;
        }
      }
      return true;
    });
  }, [allApartmentMilestones, categoryFilter, audienceFilter]);

  // KPI metrics
  const stats = useMemo(() => {
    const total = allApartmentMilestones.length;
    const completed = allApartmentMilestones.filter((m) => m.status === 'completed').length;
    const openDeadlines = allApartmentMilestones.filter(
      (m) => m.category === 'tenant_deadline' && m.status !== 'completed'
    );
    const nextDeadline = openDeadlines[0] ?? null;
    const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return {
      total,
      completed,
      openCount: total - completed,
      openDeadlinesCount: openDeadlines.length,
      nextDeadline,
      completionPct,
    };
  }, [allApartmentMilestones]);

  // Month grid cells
  const calendarCells = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay(); // 0=Sunday (א׳)
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];

    for (let i = 0; i < firstDayOfMonth; i++) {
      cells.push({ dateStr: null, dayNum: null });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({
        dateStr: formatIsoDate(viewYear, viewMonth, day),
        dayNum: day,
      });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ dateStr: null, dayNum: null });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const milestonesByDate = useMemo(() => {
    const map = new Map<string, DisplayMilestone[]>();
    for (const m of filteredMilestones) {
      const list = map.get(m.date) ?? [];
      list.push(m);
      map.set(m.date, list);
    }
    return map;
  }, [filteredMilestones]);

  const todayIso = useMemo(() => {
    const now = new Date();
    return formatIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const visibleSideEvents = useMemo(() => {
    if (selectedDate) {
      return milestonesByDate.get(selectedDate) ?? [];
    }
    return filteredMilestones.slice(0, 6);
  }, [selectedDate, milestonesByDate, filteredMilestones]);

  const feedUrls = useMemo(
    () => buildLiveFeedUrls(activeApartment.id, syncAudience),
    [activeApartment.id, syncAudience]
  );

  function goPrevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function goNextMonth() {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function goToday() {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedDate(null);
  }

  async function handleCopyFeedUrl() {
    try {
      await navigator.clipboard.writeText(feedUrls.httpsUrl);
      setCopiedUrl(true);
      setFeedback({
        type: 'ok',
        text: 'קישור הפיד החי (iCal) הועתק ללוח — ניתן להדביק אותו ב-Outlook או ב-Apple Calendar תחת "הוספת יומן מכתובת URL".',
      });
      window.setTimeout(() => setCopiedUrl(false), 2400);
    } catch {
      setFeedback({ type: 'err', text: 'לא ניתן היה להעתיק אוטומטית; ניתן לסמן ולהעתיק את הכתובת ידנית.' });
    }
  }

  function handleDownloadFullIcs() {
    const toExport = allApartmentMilestones.filter((m) => {
      if (syncAudience === 'resident') return m.audience === 'resident' || m.audience === 'both';
      if (syncAudience === 'contractor') return m.audience === 'contractor' || m.audience === 'both';
      return true;
    });
    if (toExport.length === 0) {
      setFeedback({ type: 'err', text: 'אין אירועים תואמים לייצוא עבור הסינון הנבחר.' });
      return;
    }
    downloadIcsFile(
      activeApartment,
      toExport,
      `${activeApartment.id}-${syncAudience}`,
      `myhome · ${activeApartment.title}`
    );
    setFeedback({
      type: 'ok',
      text: `קובץ היומן (.ics) עם ${toExport.length} אבני דרך ומועדים ירד בהצלחה — פתח אותו לייבוא מיידי ל-Outlook או ל-Apple Calendar.`,
    });
  }

  async function handleSubmitMilestone(e: React.FormEvent) {
    e.preventDefault();
    if (!canAddEvent) {
      onRequestAuth();
      return;
    }
    if (!title.trim() || !date) {
      setFeedback({ type: 'err', text: 'יש למלא כותרת ותאריך לאבן הדרך.' });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      await onCreateMilestone({
        apartmentId: activeApartment.id,
        title: title.trim(),
        description: description.trim(),
        category,
        audience: isContractor ? audience : 'both',
        date,
        startTime,
        endTime,
        location: location.trim(),
        reminderHours,
      });
      setTitle('');
      setDescription('');
      setComposerOpen(false);
      const parsed = parseIsoDate(date);
      setViewYear(parsed.getFullYear());
      setViewMonth(parsed.getMonth());
      setSelectedDate(date);
      setFeedback({
        type: 'ok',
        text: 'אבן הדרך נשמרה בלוח הזמנים של הפרויקט וזמינה מיד בסנכרון Outlook ו-iCal.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'שגיאה בשמירת אבן הדרך.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleComplete(m: DisplayMilestone) {
    if (m.isAutoDerived) return;
    if (!authUser) {
      onRequestAuth();
      return;
    }
    setBusyId(m.id);
    setFeedback(null);
    try {
      const nextStatus: ProjectMilestoneStatus = m.status === 'completed' ? 'scheduled' : 'completed';
      await onUpdateMilestone(m.id, { status: nextStatus });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'שגיאה בעדכון סטטוס.' });
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleResidentConfirm(m: DisplayMilestone) {
    if (m.isAutoDerived) return;
    if (!authUser) {
      onRequestAuth();
      return;
    }
    setBusyId(m.id);
    setFeedback(null);
    try {
      await onUpdateMilestone(m.id, { residentConfirmed: !m.residentConfirmed });
      setFeedback({
        type: 'ok',
        text: !m.residentConfirmed
          ? `אישרת מוכנות עבור "${m.title}" — הקבלן רואה את האישור בלוח הזמנים.`
          : 'אישור המוכנות בוטל.',
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'שגיאה בעדכון אישור הדייר.' });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemoveMilestone(m: DisplayMilestone) {
    if (m.isAutoDerived) return;
    if (!authUser) {
      onRequestAuth();
      return;
    }
    setBusyId(m.id);
    setFeedback(null);
    try {
      await onDeleteMilestone(m.id);
      setFeedback({ type: 'ok', text: `האירוע "${m.title}" הוסר מלוח הזמנים.` });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'שגיאה במחיקת האירוע.' });
    } finally {
      setBusyId(null);
    }
  }

  function renderMilestoneCard(m: DisplayMilestone) {
    const style = CATEGORY_STYLE[m.category];
    const countdown = formatCountdownLabel(m.date, m.status);
    const isOverdue = m.status !== 'completed' && getDaysDiffFromToday(m.date) < 0;
    const canModifyStatus =
      !m.isAutoDerived &&
      (isContractor || (isResident && m.createdByRole === 'resident' && m.apartmentId === authUser?.apartmentId));
    const canConfirm =
      !m.isAutoDerived &&
      (isResident && m.apartmentId === authUser?.apartmentId);

    return (
      <div
        key={m.id}
        className={`rounded-xl border bg-white p-4 transition-all ${
          m.status === 'completed'
            ? 'border-[#E6E5E0] opacity-80'
            : isOverdue
              ? 'border-[#FCA5A5]'
              : 'border-[#E6E5E0] hover:border-[#C6C4BC]'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
              <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 ${style.bg} ${style.border} ${style.text}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                {MILESTONE_CATEGORY_LABEL[m.category]}
              </span>
              <span className="text-[#595959]">· {AUDIENCE_LABEL[m.audience]}</span>
              <span className="text-[#595959]">· {STATUS_LABEL[m.status]}</span>
              {m.isAutoDerived && (
                <span className="text-[#1E6B4F]">· מסונכרן אוטומטית מהמערכת</span>
              )}
            </div>

            <h4
              className={`mt-1.5 text-sm font-semibold text-[#222222] ${
                m.status === 'completed' ? 'line-through text-[#666666]' : ''
              }`}
            >
              {m.title}
            </h4>

            {m.description && (
              <p className="mt-1 text-xs leading-relaxed text-[#595959]">{m.description}</p>
            )}

            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#595959]">
              <span className="inline-flex items-center gap-1 font-mono-nums font-medium text-[#222222]">
                <CalendarIcon className="h-3.5 w-3.5 text-[#1E6B4F]" />
                {formatHebrewDate(m.date)}
              </span>
              {m.startTime && (
                <span className="inline-flex items-center gap-1 font-mono-nums">
                  <Clock className="h-3.5 w-3.5 text-[#777777]" />
                  {m.startTime}–{m.endTime || '10:30'}
                </span>
              )}
              {m.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-[#777777]" />
                  {m.location}
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <Bell className="h-3.5 w-3.5 text-[#777777]" />
                תזכורת {m.reminderHours} שעות מראש
              </span>
            </div>
          </div>

          <div className="flex flex-col items-end gap-2 shrink-0">
            <span
              className={`font-mono-nums text-xs font-semibold ${
                m.status === 'completed'
                  ? 'text-[#1E6B4F]'
                  : isOverdue
                    ? 'text-[#B91C1C]'
                    : 'text-[#222222]'
              }`}
            >
              {countdown}
            </span>

            {m.residentConfirmed && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E6B4F]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                מאושר ע״י הדייר
              </span>
            )}
          </div>
        </div>

        {/* Action & External Sync Bar */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#F0EFEA] pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadIcsFile(activeApartment, [m], m.id, m.title)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-[#FAF9F7] px-2.5 py-1.5 text-[11px] font-medium text-[#222222] transition-colors hover:border-[#1E6B4F] hover:text-[#1E6B4F]"
            >
              <Download className="h-3.5 w-3.5 text-[#1E6B4F]" />
              <span>הורדת iCal (.ics)</span>
            </button>
            <a
              href={buildOutlookCalendarUrl(activeApartment, m, 'live')}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#222222] transition-colors hover:border-[#1E6B4F] hover:text-[#1E6B4F]"
            >
              <ExternalLink className="h-3 w-3 text-[#1E6B4F]" />
              <span>Outlook.com</span>
            </a>
            <a
              href={buildOutlookCalendarUrl(activeApartment, m, 'office365')}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#222222] transition-colors hover:border-[#1E6B4F] hover:text-[#1E6B4F]"
            >
              <ExternalLink className="h-3 w-3 text-[#1E6B4F]" />
              <span>Microsoft 365</span>
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canConfirm && m.category === 'tenant_deadline' && (
              <button
                type="button"
                disabled={busyId === m.id}
                onClick={() => handleToggleResidentConfirm(m)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                  m.residentConfirmed
                    ? 'border-[#1E6B4F] bg-[#EDF5F1] text-[#1E6B4F]'
                    : 'border-[#DCDAD3] bg-white text-[#222222] hover:border-[#1E6B4F]'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{m.residentConfirmed ? 'מוכנות אושרה' : 'אשר מוכנות דייר'}</span>
              </button>
            )}

            {canModifyStatus && (
              <button
                type="button"
                disabled={busyId === m.id}
                onClick={() => handleToggleComplete(m)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#222222] transition-colors hover:border-[#1E6B4F] hover:text-[#1E6B4F]"
              >
                <Check className="h-3.5 w-3.5 text-[#1E6B4F]" />
                <span>{m.status === 'completed' ? 'סמן כפתוח' : 'סמן כהושלם'}</span>
              </button>
            )}

            {canModifyStatus && (
              <button
                type="button"
                disabled={busyId === m.id}
                onClick={() => handleRemoveMilestone(m)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E6E5E0] bg-white px-2 py-1.5 text-[11px] text-[#777777] transition-colors hover:border-[#FCA5A5] hover:text-[#B91C1C]"
                title="מחק אבן דרך"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <section id="project-calendar" className="border-t border-[#E6E5E0] bg-[#F7F7F5] py-16">
      <div className="mx-auto max-w-[1280px] px-6">
        {/* Section Header */}
        <div className="flex flex-col justify-between gap-6 border-b border-[#E6E5E0] pb-6 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-[#1E6B4F]">
              <CalendarIcon className="h-4 w-4" />
              <span>Integrated Project Calendar · סנכרון Outlook ו-iCal לדיירים ולקבלנים</span>
            </div>
            <h2 className="font-display mt-1.5 text-2xl font-medium text-[#222222] sm:text-3xl text-balance">
              לוח הזמנים המשולב של הפרויקט
            </h2>
            <p className="mt-1.5 text-sm text-[#595959]">
              מעקב משותף אחר אבני דרך בבנייה, מועדי חתך לבחירת דיירים ואספקות מהקניון — עם פיד iCal חי וסנכרון מהיר ל-Outlook ול-Apple Calendar.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isContractor && apartments.length > 1 && (
              <select
                value={activeApartment.id}
                onChange={(e) => {
                  onSelectApartment(e.target.value);
                  setSelectedDate(null);
                }}
                className="rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs font-medium text-[#222222] outline-none focus:border-[#1E6B4F]"
              >
                {apartments.map((apt) => (
                  <option key={apt.id} value={apt.id}>
                    {apt.title} ({apt.residentName})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={handleDownloadFullIcs}
              className="btn-secondary px-4 py-2 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-[#1E6B4F]" />
              <span>ייצוא מלא (.ics)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (!canAddEvent) {
                  onRequestAuth();
                } else {
                  setLocation(`${activeApartment.projectName} · ${activeApartment.title}`);
                  setComposerOpen((o) => !o);
                }
              }}
              className="btn-primary px-4 py-2 text-xs whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isContractor ? 'הוסף אבן דרך / מועד הגשה' : 'תיאום אספקה או ביקור'}</span>
            </button>
          </div>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`mt-5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${
              feedback.type === 'ok'
                ? 'border-[#C6DFD3] bg-[#EDF5F1] text-[#1E6B4F]'
                : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs underline underline-offset-2 opacity-80 hover:opacity-100"
            >
              סגור
            </button>
          </div>
        )}

        {/* KPI Bar */}
        <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
          <div className="rounded-xl border border-[#E6E5E0] bg-white p-4">
            <div className="text-xs text-[#595959]">דירה פעילה ביומן</div>
            <div className="mt-1 truncate text-sm font-semibold text-[#222222]">{activeApartment.title}</div>
            <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#595959]">
              {isContractor ? <HardHat className="h-3.5 w-3.5 text-[#1E6B4F]" /> : <Home className="h-3.5 w-3.5 text-[#1E6B4F]" />}
              <span>{activeApartment.residentName}</span>
            </div>
          </div>

          <div className="rounded-xl border border-[#E6E5E0] bg-white p-4">
            <div className="text-xs text-[#595959]">מועדי הגשה פתוחים לדייר</div>
            <div className="mt-1 font-mono-nums text-2xl font-semibold text-[#222222]">
              {stats.openDeadlinesCount}
            </div>
            <div className="mt-0.5 text-[11px] text-[#92400E]">
              {stats.nextDeadline
                ? `הבא: ${formatHebrewDate(stats.nextDeadline.date)}`
                : 'אין מועדי הגשה ממתינים'}
            </div>
          </div>

          <div className="rounded-xl border border-[#E6E5E0] bg-white p-4">
            <div className="flex items-center justify-between text-xs text-[#595959]">
              <span>התקדמות לוח הזמנים</span>
              <span className="font-mono-nums font-semibold text-[#1E6B4F]">{stats.completionPct}%</span>
            </div>
            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#EAE9E5]">
              <div
                className="h-full rounded-full bg-[#1E6B4F] transition-all duration-500"
                style={{ width: `${stats.completionPct}%` }}
              />
            </div>
            <div className="mt-2 font-mono-nums text-[11px] text-[#595959]">
              {stats.completed} מתוך {stats.total} אבני דרך הושלמו
            </div>
          </div>

          <div className="rounded-xl border border-[#E6E5E0] bg-white p-4">
            <div className="text-xs text-[#595959]">מועד חתך חוזי לשינויים</div>
            <div className="mt-1 font-mono-nums text-lg font-semibold text-[#222222]">
              {activeApartment.cutoffDate ? formatHebrewDate(activeApartment.cutoffDate) : 'טרם נקבע'}
            </div>
            <div className="mt-0.5 text-[11px] text-[#1E6B4F]">
              {activeApartment.cutoffDate
                ? formatCountdownLabel(activeApartment.cutoffDate, 'scheduled')
                : 'תיאום מול הקבלן'}
            </div>
          </div>
        </div>

        {/* Add Milestone Composer */}
        {composerOpen && (
          <form
            onSubmit={handleSubmitMilestone}
            className="mt-6 rounded-2xl border border-[#C6DFD3] bg-white p-6 shadow-xs"
          >
            <div className="flex items-center justify-between border-b border-[#E6E5E0] pb-3">
              <div>
                <h3 className="text-base font-semibold text-[#222222]">
                  {isContractor
                    ? 'הוספת אבן דרך בבנייה או מועד הגשה לדייר'
                    : 'תיאום מועד אספקה או ביקור בדירה'}
                </h3>
                <p className="mt-0.5 text-xs text-[#595959]">
                  האירוע יישמר בלוח הפרויקט של {activeApartment.title} ויתעדכן אוטומטית בפיד ה-iCal החי.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="text-xs font-medium text-[#595959] hover:text-[#222222]"
              >
                ביטול
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-medium text-[#333333]">כותרת האירוע / אבן הדרך</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    isContractor
                      ? 'למשל: מועד אחרון לבחירת קרמיקה וחיפוי חדרי רחצה'
                      : 'למשל: תיאום אספקת ספת סלון מאיקאה + מעלית משא'
                  }
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#333333]">סוג אבן דרך</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ProjectMilestoneCategory)}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                >
                  {isContractor && <option value="construction">אבן דרך בבנייה</option>}
                  <option value="tenant_deadline">מועד הגשה לדייר</option>
                  <option value="delivery">אספקה והתקנה</option>
                  <option value="inspection">ביקורת שטח / מדידות</option>
                  {isContractor && <option value="handover">מסירת דירה ובדק בית</option>}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#333333]">תאריך</label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 font-mono-nums text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#333333]">שעת התחלה</label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-2 font-mono-nums text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#333333]">שעת סיום</label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-2 font-mono-nums text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#333333]">קהל יעד</label>
                  <select
                    disabled={!isContractor}
                    value={isContractor ? audience : 'both'}
                    onChange={(e) => setAudience(e.target.value as ProjectMilestoneAudience)}
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-2 text-xs text-[#222222] outline-none focus:border-[#1E6B4F] disabled:bg-[#F7F7F5]"
                  >
                    <option value="both">דייר + קבלן</option>
                    <option value="resident">לדייר בלבד</option>
                    <option value="contractor">לקבלן בלבד</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#333333]">תזכורת (שעות)</label>
                  <select
                    value={reminderHours}
                    onChange={(e) => setReminderHours(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-2 font-mono-nums text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                  >
                    <option value={2}>שעתיים מראש</option>
                    <option value={12}>12 שעות מראש</option>
                    <option value={24}>24 שעות מראש</option>
                    <option value={48}>48 שעות מראש</option>
                    <option value={72}>3 ימים מראש</option>
                  </select>
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-medium text-[#333333]">פירוט והנחיות</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="מסמכים נדרשים, איש קשר בשטח או הערות תיאום..."
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#333333]">מיקום</label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="אתר הפרויקט / משרד שינויי דיירים"
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                />
              </div>
            </div>

            <div className="mt-4 flex items-center justify-end gap-2.5 border-t border-[#F0EFEA] pt-4">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="btn-secondary px-4 py-2 text-xs"
              >
                ביטול
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="btn-primary px-5 py-2 text-xs"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                <span>{submitting ? 'שומר בלוח...' : 'שמור וסנכרן ללוח הזמנים'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Filter & View Toolbar */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6E5E0] bg-white px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: 'הכל' },
                { id: 'construction', label: 'אבני דרך בבנייה' },
                { id: 'tenant_deadline', label: 'מועדי הגשה לדייר' },
                { id: 'delivery', label: 'אספקות והתקנות' },
                { id: 'inspection', label: 'ביקורות שטח' },
                { id: 'handover', label: 'מסירת דירה' },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  categoryFilter === cat.id
                    ? 'border-[#1E6B4F] bg-[#1E6B4F] text-white'
                    : 'border-[#E6E5E0] bg-[#FAF9F7] text-[#333333] hover:border-[#1E6B4F] hover:text-[#1E6B4F]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={audienceFilter}
              onChange={(e) => setAudienceFilter(e.target.value as 'all' | ProjectMilestoneAudience)}
              className="rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
            >
              <option value="all">כל בעלי התפקידים</option>
              <option value="resident">רלוונטי לדייר</option>
              <option value="contractor">רלוונטי לקבלן</option>
              <option value="both">משותף בלבד</option>
            </select>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#444444]">
              <input
                type="checkbox"
                checked={includeLinkedItems}
                onChange={(e) => setIncludeLinkedItems(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[#1E6B4F]"
              />
              <span>שלב אספקות ושינויי דיירים</span>
            </label>

            <div className="inline-flex rounded-lg border border-[#DCDAD3] bg-[#FAF9F7] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('month')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  viewMode === 'month' ? 'bg-white text-[#1E6B4F] shadow-2xs' : 'text-[#595959]'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>לוח חודשי</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('timeline')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  viewMode === 'timeline' ? 'bg-white text-[#1E6B4F] shadow-2xs' : 'text-[#595959]'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                <span>ציר זמן</span>
              </button>
            </div>
          </div>
        </div>

        {/* Main Workspace: Calendar / Timeline + Sync Panel */}
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Primary Calendar or Timeline Area */}
          <div className="lg:col-span-8">
            {viewMode === 'month' ? (
              <div className="overflow-hidden rounded-2xl border border-[#E6E5E0] bg-white">
                {/* Month Header */}
                <div className="flex items-center justify-between border-b border-[#E6E5E0] bg-[#FAF9F7] px-5 py-3.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={goPrevMonth}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#DCDAD3] bg-white text-[#222222] transition-colors hover:border-[#1E6B4F] hover:text-[#1E6B4F]"
                      aria-label="חודש קודם"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={goNextMonth}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#DCDAD3] bg-white text-[#222222] transition-colors hover:border-[#1E6B4F] hover:text-[#1E6B4F]"
                      aria-label="חודש הבא"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <h3 className="mr-2 font-display text-lg font-medium text-[#222222]">
                      {HEBREW_MONTHS[viewMonth]} {viewYear}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2">
                    {selectedDate && (
                      <button
                        type="button"
                        onClick={() => setSelectedDate(null)}
                        className="rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1 text-xs text-[#595959] hover:text-[#222222]"
                      >
                        הצג את כל הקרובים
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={goToday}
                      className="rounded-lg border border-[#DCDAD3] bg-white px-3 py-1 text-xs font-medium text-[#222222] hover:border-[#1E6B4F] hover:text-[#1E6B4F]"
                    >
                      היום
                    </button>
                  </div>
                </div>

                {/* Weekday Header */}
                <div className="grid grid-cols-7 border-b border-[#E6E5E0] bg-[#FAF9F7] text-center text-[11px] font-semibold text-[#595959]">
                  {HEBREW_WEEKDAYS.map((day) => (
                    <div key={day} className="py-2">
                      {day}
                    </div>
                  ))}
                </div>

                {/* Day Cells */}
                <div className="grid grid-cols-7">
                  {calendarCells.map((cell, idx) => {
                    if (!cell.dateStr || cell.dayNum === null) {
                      return (
                        <div
                          key={`empty-${idx}`}
                          className="min-h-[86px] border-b border-l border-[#F0EFEA] bg-[#FCFCFA]"
                        />
                      );
                    }
                    const dayEvents = milestonesByDate.get(cell.dateStr) ?? [];
                    const isToday = cell.dateStr === todayIso;
                    const isSelected = cell.dateStr === selectedDate;

                    return (
                      <button
                        key={cell.dateStr}
                        type="button"
                        onClick={() =>
                          setSelectedDate((prev) => (prev === cell.dateStr ? null : cell.dateStr))
                        }
                        className={`group flex min-h-[86px] flex-col items-stretch border-b border-l border-[#F0EFEA] p-2 text-right transition-colors ${
                          isSelected
                            ? 'bg-[#EDF5F1] ring-1 ring-inset ring-[#1E6B4F]'
                            : 'bg-white hover:bg-[#FAF9F7]'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={`flex h-6 w-6 items-center justify-center rounded-full font-mono-nums text-xs font-semibold ${
                              isToday
                                ? 'bg-[#1E6B4F] text-white'
                                : isSelected
                                  ? 'text-[#1E6B4F]'
                                  : 'text-[#333333]'
                            }`}
                          >
                            {cell.dayNum}
                          </span>
                          {dayEvents.length > 0 && (
                            <span className="font-mono-nums text-[10px] font-semibold text-[#1E6B4F]">
                              {dayEvents.length}
                            </span>
                          )}
                        </div>

                        <div className="mt-1.5 space-y-1">
                          {dayEvents.slice(0, 2).map((ev) => {
                            const st = CATEGORY_STYLE[ev.category];
                            return (
                              <div
                                key={ev.id}
                                className={`truncate rounded border px-1.5 py-0.5 text-[10px] font-medium ${st.bg} ${st.border} ${st.text}`}
                                title={ev.title}
                              >
                                {ev.title}
                              </div>
                            );
                          })}
                          {dayEvents.length > 2 && (
                            <div className="text-[10px] font-medium text-[#595959]">
                              +{dayEvents.length - 2} נוספים
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredMilestones.length === 0 ? (
                  <div className="rounded-2xl border border-[#E6E5E0] bg-white p-10 text-center">
                    <CalendarIcon className="mx-auto h-8 w-8 text-[#1E6B4F]/40" />
                    <p className="mt-2 text-sm font-medium text-[#222222]">
                      לא נמצאו אבני דרך בסינון הנוכחי
                    </p>
                    <p className="mt-1 text-xs text-[#595959]">
                      שנה את סינון הקטגוריה או הוסף אבן דרך חדשה לדירה.
                    </p>
                  </div>
                ) : (
                  filteredMilestones.map((m) => renderMilestoneCard(m))
                )}
              </div>
            )}

            {/* Selected Day / Upcoming Detail Cards underneath Month View */}
            {viewMode === 'month' && (
              <div className="mt-6">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#222222]">
                    {selectedDate
                      ? `אירועים ואבני דרך ליום ${formatHebrewDate(selectedDate)} (${visibleSideEvents.length})`
                      : `אבני דרך ומועדים קרובים (${filteredMilestones.length})`}
                  </h3>
                  {selectedDate && canAddEvent && (
                    <button
                      type="button"
                      onClick={() => {
                        setDate(selectedDate);
                        setComposerOpen(true);
                      }}
                      className="text-xs font-medium text-[#1E6B4F] hover:underline"
                    >
                      + הוסף אירוע לתאריך זה
                    </button>
                  )}
                </div>

                {visibleSideEvents.length === 0 ? (
                  <div className="rounded-xl border border-[#E6E5E0] bg-white p-6 text-center text-xs text-[#595959]">
                    אין אבני דרך מתוכננות ליום זה.
                  </div>
                ) : (
                  <div className="space-y-3">{visibleSideEvents.map((m) => renderMilestoneCard(m))}</div>
                )}
              </div>
            )}
          </div>

          {/* Right Sidebar: External Calendar Sync Hub (Outlook & iCal Feed) */}
          <aside className="space-y-4 lg:col-span-4">
            <div className="rounded-2xl border border-[#E6E5E0] bg-white p-5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#1E6B4F]">
                <RefreshCw className="h-4 w-4" />
                <span>סנכרון יומנים חיצוני (Outlook / iCal)</span>
              </div>
              <h3 className="mt-1.5 text-base font-semibold text-[#222222]">
                חיבור לוח הפרויקט ליומן האישי שלך
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#595959]">
                ייצא או הירשם לפיד iCalendar (RFC 5545) המתעדכן אוטומטית עם כל שינוי שהקבלן או הדייר מבצעים — כולל תזכורות מובנות לפני כל מועד חתך.
              </p>

              {/* Audience selector for feed */}
              <div className="mt-4">
                <label className="mb-1.5 block text-xs font-medium text-[#333333]">
                  אילו אירועים לכלול בסנכרון?
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'הכל' },
                      { id: 'resident', label: 'דייר' },
                      { id: 'contractor', label: 'קבלן' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSyncAudience(opt.id)}
                      className={`rounded-lg border py-1.5 text-xs font-medium transition-colors ${
                        syncAudience === opt.id
                          ? 'border-[#1E6B4F] bg-[#EDF5F1] text-[#1E6B4F]'
                          : 'border-[#E6E5E0] bg-[#FAF9F7] text-[#444444] hover:border-[#1E6B4F]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Feed URL Box */}
              <div className="mt-4 rounded-xl border border-[#E6E5E0] bg-[#FAF9F7] p-3">
                <div className="text-[11px] font-medium text-[#595959]">כתובת פיד iCal חי (.ics)</div>
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    dir="ltr"
                    value={feedUrls.httpsUrl}
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 font-mono text-[11px] text-[#333333] outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCopyFeedUrl}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#DCDAD3] bg-white text-[#222222] transition-colors hover:border-[#1E6B4F] hover:text-[#1E6B4F]"
                    title="העתק כתובת פיד"
                  >
                    {copiedUrl ? <Check className="h-3.5 w-3.5 text-[#1E6B4F]" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadFullIcs}
                    className="btn-primary w-full justify-center py-2 text-xs"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>הורד קובץ iCal (.ics) ל-Outlook / Apple</span>
                  </button>
                  <a
                    href={feedUrls.webcalUrl}
                    className="btn-secondary w-full justify-center py-2 text-xs"
                  >
                    <CalendarPlus className="h-3.5 w-3.5 text-[#1E6B4F]" />
                    <span>הרשמה ישירה ב-Apple Calendar / Mac</span>
                  </a>
                </div>
              </div>

              {/* Concise Sync Steps */}
              <div className="mt-4 space-y-2.5 border-t border-[#F0EFEA] pt-4 text-xs text-[#595959]">
                <div className="font-semibold text-[#222222]">הוראות חיבור מהיר:</div>
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#EDF5F1] font-mono-nums text-[10px] font-bold text-[#1E6B4F]">
                    1
                  </span>
                  <span>
                    <strong className="text-[#222222]">Outlook / Microsoft 365:</strong> לחץ על כפתור Outlook בכל אבן דרך להוספה מיידית, או ייבא את קובץ ה-<code>.ics</code> תחת <em>הוספת יומן &gt; העלאה מקובץ / הרשמה מהאינטרנט</em>.
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#EDF5F1] font-mono-nums text-[10px] font-bold text-[#1E6B4F]">
                    2
                  </span>
                  <span>
                    <strong className="text-[#222222]">Apple Calendar (iPhone / Mac):</strong> לחץ על <em>הרשמה ישירה</em> או פתח את קובץ ה-<code>.ics</code> לקבלת תזכורות אוטומטיות לפני מועדי החתך.
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#EDF5F1] font-mono-nums text-[10px] font-bold text-[#1E6B4F]">
                    3
                  </span>
                  <span>
                    <strong className="text-[#222222]">ייבוא אוניברסלי:</strong> קובץ ה-<code>.ics</code> תואם לכל תוכנת יומן התומכת בתקן iCalendar ללא צורך בהענקת הרשאות לחשבון האישי.
                  </span>
                </div>
              </div>
            </div>

            {/* Role Permissions & Legend Card */}
            <div className="rounded-2xl border border-[#E6E5E0] bg-white p-5">
              <div className="text-xs font-semibold text-[#222222]">מקרא קטגוריות בלוח</div>
              <div className="mt-3 space-y-2">
                {(Object.keys(MILESTONE_CATEGORY_LABEL) as ProjectMilestoneCategory[]).map((catKey) => {
                  const st = CATEGORY_STYLE[catKey];
                  const count = allApartmentMilestones.filter((m) => m.category === catKey).length;
                  return (
                    <div key={catKey} className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-2 text-[#333333]">
                        <span className={`h-2.5 w-2.5 rounded-full ${st.dot}`} />
                        {MILESTONE_CATEGORY_LABEL[catKey]}
                      </span>
                      <span className="font-mono-nums font-medium text-[#595959]">{count}</span>
                    </div>
                  );
                })}
              </div>

              {!authUser && (
                <div className="mt-4 rounded-xl border border-[#E6E5E0] bg-[#FAF9F7] p-3.5 text-xs text-[#595959]">
                  <div className="flex items-center gap-1.5 font-semibold text-[#222222]">
                    <Lock className="h-3.5 w-3.5 text-[#1E6B4F]" />
                    <span>התחברות לעדכון ואישור מועדים</span>
                  </div>
                  <p className="mt-1 leading-relaxed">
                    התחבר כדייר לאישור מוכנות ותיאום אספקות, או כקבלן לעדכון אבני דרך ותאריכי חתך.
                  </p>
                  <button
                    type="button"
                    onClick={onRequestAuth}
                    className="btn-secondary mt-2.5 w-full justify-center py-1.5 text-xs"
                  >
                    התחברות למערכת
                  </button>
                </div>
              )}

              {stats.openDeadlinesCount > 0 && stats.nextDeadline && (
                <div className="mt-4 rounded-xl border border-[#F5D08A] bg-[#FEF3C7]/60 p-3.5 text-xs text-[#92400E]">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>מועד הגשה קרוב לדייר</span>
                  </div>
                  <div className="mt-1 font-medium text-[#222222]">{stats.nextDeadline.title}</div>
                  <div className="mt-0.5 font-mono-nums text-[11px]">
                    {formatHebrewDate(stats.nextDeadline.date)} · {formatCountdownLabel(stats.nextDeadline.date, stats.nextDeadline.status)}
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
};
