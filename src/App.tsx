import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LogIn,
  LogOut,
  ArrowUpLeft,
  Bell,
  Heart,
  FileText,
  ArrowLeftRight,
  SlidersHorizontal,
  Sun,
  Moon,
} from 'lucide-react';
import { AuthModal, getRoleLabelHebrew } from './components/AuthModal';
import { VisualizerStudio } from './components/VisualizerStudio';
import { MallStores } from './components/MallStores';
import { BudgetSets } from './components/BudgetSets';
import { HomeInventory } from './components/HomeInventory';
import { TenantChangesPortal } from './components/TenantChangesPortal';
import { FavoritesAndNotifications } from './components/FavoritesAndNotifications';
import { SmartRoomPlanner } from './components/SmartRoomPlanner';
import { ReportExportModal } from './components/ReportExportModal';
import { ProjectCalendar } from './components/ProjectCalendar';
import { RoleEntryModal } from './components/RoleEntryModal';
import { PreferenceSettingsModal } from './components/PreferenceSettingsModal';
import {
  BottomFeatureDock,
  TopFeatureButtons,
  useFeatureNavigation,
} from './components/BottomFeatureDock';
import { DesignStylesCarousel } from './components/DesignStylesCarousel';
import type {
  SupplierImportItemDraft,
  SupplierImportResult,
} from './components/SupplierCatalogUploader';
import type { ImportRealProductPayload } from './components/RealStoreProductImporter';
import type {
  AuthUser,
  BatchProductUpdatePayload,
  BatchProductUpdateResult,
  ChangeStatus,
  DesignProfile,
  DesignStyleAttribute,
  FavoriteEntry,
  InventoryPerformanceReport,
  InventoryStatus,
  MallSnapshot,
  ProcurementStatus,
  Product,
  ProjectMilestone,
  ProjectMilestoneAudience,
  ProjectMilestoneCategory,
  ProjectMode,
  ResidentAccessMode,
  ResidentNotification,
  UserRole,
  VisualizationResult,
} from './types';

export default function App() {
  const [mallData, setMallData] = useState<MallSnapshot | null>(null);
  const [loadingMall, setLoadingMall] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [projectMode, setProjectMode] = useState<ProjectMode>('contractor');
  const [activeApartmentId, setActiveApartmentId] = useState<string>('apt-12b');
  const [selectedSetId, setSelectedSetId] = useState<string>('set-scandi');

  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalPreset, setAuthModalPreset] = useState<{
    tab?: 'login' | 'register' | 'contractor_admin';
    role?: UserRole;
  }>({});
  const [roleEntryOpen, setRoleEntryOpen] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('myhome_entry_role_chosen') !== '1';
    } catch {
      return true;
    }
  });
  const [recentAccounts, setRecentAccounts] = useState<AuthUser[]>(() => {
    try {
      const raw = localStorage.getItem('myhome_recent_accounts');
      return raw ? (JSON.parse(raw) as AuthUser[]) : [];
    } catch {
      return [];
    }
  });

  const [favorites, setFavorites] = useState<FavoriteEntry[]>([]);
  const [notifications, setNotifications] = useState<ResidentNotification[]>([]);
  const [notificationsDrawerOpen, setNotificationsDrawerOpen] = useState(false);
  const [preferencesModalOpen, setPreferencesModalOpen] = useState(false);
  const [pendingDesignProfileDraft, setPendingDesignProfileDraft] = useState<Omit<
    DesignProfile,
    'updatedAt'
  > | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [pendingProductToPlace, setPendingProductToPlace] = useState<Product | null>(null);
  const [performanceRefreshSignal, setPerformanceRefreshSignal] = useState(0);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
      return 'dark';
    }
    try {
      const saved = localStorage.getItem('myhome_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // Ignore storage errors
    }
    return 'light';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('myhome_theme', theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const fetchMall = useCallback(async () => {
    try {
      const res = await fetch('/api/mall');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'שגיאה בטעינת נתוני myhome');
      setMallData(data);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'שגיאה בטעינת נתוני המערכת');
    } finally {
      setLoadingMall(false);
    }
  }, []);

  const fetchFavoritesAndAlerts = useCallback(async (token: string | null) => {
    if (!token) {
      setFavorites([]);
      setNotifications([]);
      return;
    }
    try {
      const res = await fetch('/api/favorites', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      setFavorites(data.favorites ?? []);
      setNotifications(data.notifications ?? []);
    } catch {
      // Ignore transient background fetch error
    }
  }, []);

  useEffect(() => {
    fetchMall();
  }, [fetchMall]);

  // Clear any legacy token stored in localStorage; keep Bearer token strictly in memory
  useEffect(() => {
    try {
      localStorage.removeItem('myhome_auth_session');
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    fetchFavoritesAndAlerts(authToken);
  }, [authToken, fetchFavoritesAndAlerts]);

  const activeApartment = useMemo(() => {
    if (!mallData || mallData.apartments.length === 0) return null;
    if (authUser?.role === 'resident' && authUser.apartmentId) {
      return mallData.apartments.find((a) => a.id === authUser.apartmentId) ?? mallData.apartments[0];
    }
    return mallData.apartments.find((a) => a.id === activeApartmentId) ?? mallData.apartments[0];
  }, [mallData, authUser, activeApartmentId]);

  const committedSpend = useMemo(() => {
    if (!mallData || !activeApartment) return 0;
    const invTotal = mallData.homeInventory
      .filter((i) => i.apartmentId === activeApartment.id)
      .reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
    const pendingChangesTotal = mallData.changeRequests
      .filter(
        (c) =>
          c.apartmentId === activeApartment.id &&
          c.status !== 'rejected' &&
          c.procurementStatus === 'not_ordered'
      )
      .reduce((sum, c) => sum + c.estimatedCost, 0);
    return invTotal + pendingChangesTotal;
  }, [mallData, activeApartment]);

  function persistRecentAccount(user: AuthUser) {
    try {
      setRecentAccounts((prev) => {
        const next = [user, ...prev.filter((u) => u.id !== user.id)].slice(0, 5);
        localStorage.setItem('myhome_recent_accounts', JSON.stringify(next));
        return next;
      });
    } catch {
      // Ignore storage quota issues
    }
  }

  async function saveDesignProfileWithToken(
    token: string,
    profileDraft: Omit<DesignProfile, 'updatedAt'>
  ) {
    const res = await fetch('/api/auth/design-profile', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ designProfile: profileDraft }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'שגיאה בשמירת פרופיל העיצוב בחשבון.');
    if (data.user) {
      setAuthUser(data.user as AuthUser);
      persistRecentAccount(data.user as AuthUser);
    }
  }

  async function handleSaveDesignProfile(profileDraft: Omit<DesignProfile, 'updatedAt'>) {
    if (!authToken) {
      throw new Error('נדרשת התחברות למערכת כדי לשמור פרופיל עיצוב קבוע בחשבון.');
    }
    await saveDesignProfileWithToken(authToken, profileDraft);
  }

  async function handleClearDesignProfile() {
    if (!authToken) return;
    const res = await fetch('/api/auth/design-profile', {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ clear: true }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'שגיאה באיפוס פרופיל העיצוב.');
    if (data.user) {
      setAuthUser(data.user as AuthUser);
      persistRecentAccount(data.user as AuthUser);
    }
  }

  function handleRequestAuthToSaveProfile(draft: Omit<DesignProfile, 'updatedAt'>) {
    setPendingDesignProfileDraft(draft);
    setPreferencesModalOpen(false);
    setAuthModalPreset({ tab: 'login' });
    setAuthModalOpen(true);
  }

  function handleAuthenticated(token: string, user: AuthUser) {
    setAuthToken(token);
    setAuthUser(user);
    persistRecentAccount(user);
    if (pendingDesignProfileDraft) {
      const draftToSave = pendingDesignProfileDraft;
      setPendingDesignProfileDraft(null);
      void saveDesignProfileWithToken(token, draftToSave).catch(() => {
        // Keep user logged in even if background profile save fails
      });
    }
    if (user.role === 'resident' && user.apartmentId) {
      setActiveApartmentId(user.apartmentId);
      const apt = mallData?.apartments.find((a) => a.id === user.apartmentId);
      if (apt) setProjectMode(apt.type);
    }
    if (user.role === 'supplier') {
      window.setTimeout(() => {
        document.getElementById('mall-stores')?.scrollIntoView({ behavior: 'smooth' });
      }, 150);
    }
    setRoleEntryOpen(false);
    try {
      sessionStorage.setItem('myhome_entry_role_chosen', '1');
    } catch {
      // Ignore storage errors
    }
  }

  function handleSelectEntryBuyer(openLogin = false) {
    setRoleEntryOpen(false);
    try {
      sessionStorage.setItem('myhome_entry_role_chosen', '1');
    } catch {
      // Ignore storage errors
    }
    if (openLogin) {
      setAuthModalPreset({ tab: 'login', role: 'resident' });
      setAuthModalOpen(true);
    }
  }

  function handleSelectEntrySupplier() {
    setRoleEntryOpen(false);
    try {
      sessionStorage.setItem('myhome_entry_role_chosen', '1');
    } catch {
      // Ignore storage errors
    }
    setAuthModalPreset({ tab: 'register', role: 'supplier' });
    setAuthModalOpen(true);
  }

  function handleLogout() {
    setAuthToken(null);
    setAuthUser(null);
    setFavorites([]);
    setNotifications([]);
    try {
      localStorage.removeItem('myhome_auth_session');
    } catch {
      // Ignore storage errors
    }
  }

  function authHeaders(): Record<string, string> {
    return authToken
      ? { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` }
      : { 'Content-Type': 'application/json' };
  }

  async function handleOrderProduct(productId: string, quantity: number, room: string) {
    if (!activeApartment) return;
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        productId,
        quantity,
        apartmentId: activeApartment.id,
        room,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'שגיאה בביצוע הרכישה');
    await fetchMall();
  }

  async function handleOrderSet(setId: string, room: string) {
    if (!activeApartment) return;
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        setId,
        apartmentId: activeApartment.id,
        room,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'שגיאה בהזמנת הסט');
    await fetchMall();
  }

  async function handleUpdateInventoryStatus(itemId: string, status: InventoryStatus) {
    const res = await fetch(`/api/home-inventory/${itemId}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'שגיאה בעדכון סטטוס המלאי');
    await fetchMall();
  }

  async function handleCreateChange(payload: {
    apartmentId: string;
    changeType: string;
    title: string;
    description: string;
    storeName: string;
    estimatedCost: number;
    visualizationId?: string;
  }) {
    const res = await fetch('/api/changes', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'שגיאה בהגשת בקשת השינוי');
    await fetchMall();
  }

  async function handleUpdateChange(
    id: string,
    payload: {
      status?: ChangeStatus;
      procurementStatus?: ProcurementStatus;
      contractorNote?: string;
    }
  ) {
    const res = await fetch(`/api/changes/${id}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'שגיאה בעדכון הבקשה');
    await fetchMall();
  }

  async function handleUpdateApartmentBudget(
    apartmentId: string,
    payload: {
      budgetLimit: number;
      cutoffDate: string;
      type: ProjectMode;
      residentAccessMode?: ResidentAccessMode;
    }
  ) {
    const res = await fetch(`/api/apartments/${apartmentId}/budget`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'שגיאה בעדכון תקציב הדירה');
    await fetchMall();
  }

  async function handleCreateApartment(payload: {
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
  }) {
    const res = await fetch('/api/apartments', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'שגיאה ביצירת הדירה החדשה');
    await fetchMall();
    if (data.apartment?.id) {
      setActiveApartmentId(data.apartment.id);
    }
  }

  async function handleUpdateApartmentPlan(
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
  ) {
    const res = await fetch(`/api/apartments/${apartmentId}/plan`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'שגיאה בשמירת תוכנית הדירה והרשאות הרוכש');
    await fetchMall();
  }

  async function handleCreateProduct(payload: {
    storeId?: string;
    name: string;
    category: string;
    price: number;
    unit: string;
    stock: number;
    dimensions: string;
    material: string;
    description: string;
    externalUrl?: string;
  }) {
    const res = await fetch('/api/products', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'שגיאה בהוספת המוצר לחנות');
    await fetchMall();
  }

  async function handleImportSupplierCatalog(payload: {
    storeId?: string;
    items: Array<Omit<SupplierImportItemDraft, 'rowKey' | 'error'>>;
    updateExistingBySku: boolean;
    markMissingOutOfStock?: boolean;
  }): Promise<SupplierImportResult> {
    const res = await fetch('/api/supplier/products/import', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'שגיאה בטעינת קובץ הסחורה');
    await Promise.all([fetchMall(), fetchFavoritesAndAlerts(authToken)]);
    return data as SupplierImportResult;
  }

  const handleFetchSupplierPerformance = useCallback(
    async (storeId?: string): Promise<InventoryPerformanceReport> => {
      const qs = storeId ? `?storeId=${encodeURIComponent(storeId)}` : '';
      const res = await fetch(`/api/supplier/inventory-performance${qs}`, {
        headers: authToken
          ? { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` }
          : { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'שגיאה בטעינת דוח ביצועי המלאי');
      return data as InventoryPerformanceReport;
    },
    [authToken]
  );

  async function handleImportRealProduct(payload: ImportRealProductPayload) {
    const res = await fetch('/api/mall/import-real-product', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'שגיאה בהוספת המוצר האמיתי לקניון');
    await fetchMall();
    return data as { product: Product; store: MallSnapshot['stores'][number]; createdStore: boolean };
  }

  function handleSendProductToPlanner(product: Product) {
    setPendingProductToPlace(product);
    window.setTimeout(() => setPerformanceRefreshSignal((n) => n + 1), 500);
    const el = document.getElementById('room-planner');
    el?.scrollIntoView({ behavior: 'smooth' });
  }

  async function handleCreateMilestone(payload: {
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
  }) {
    const res = await fetch('/api/calendar/milestones', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'שגיאה בשמירת אבן הדרך ביומן');
    await fetchMall();
  }

  async function handleUpdateMilestone(
    id: string,
    updates: Partial<Pick<ProjectMilestone, 'status' | 'residentConfirmed' | 'date' | 'title'>>
  ) {
    const res = await fetch(`/api/calendar/milestones/${id}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify(updates),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'שגיאה בעדכון אבן הדרך');
    await fetchMall();
  }

  async function handleDeleteMilestone(id: string) {
    const res = await fetch(`/api/calendar/milestones/${id}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'שגיאה במחיקת אבן הדרך');
    await fetchMall();
  }

  async function handleUpdateProduct(
    productId: string,
    updates: { price?: number; stock?: number }
  ): Promise<{ notificationsCreated: number }> {
    const res = await fetch(`/api/products/${productId}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify(updates),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'שגיאה בעדכון מחיר או מלאי המוצר');
    await Promise.all([fetchMall(), fetchFavoritesAndAlerts(authToken)]);
    setPerformanceRefreshSignal((n) => n + 1);
    return { notificationsCreated: Number(data.notificationsCreated ?? 0) };
  }

  async function handleBatchUpdateProducts(
    payload: BatchProductUpdatePayload
  ): Promise<BatchProductUpdateResult> {
    const res = await fetch('/api/supplier/products/batch', {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'שגיאה בעדכון הקבוצתי של המוצרים');
    await Promise.all([fetchMall(), fetchFavoritesAndAlerts(authToken)]);
    setPerformanceRefreshSignal((n) => n + 1);
    return data as BatchProductUpdateResult;
  }

  async function handleToggleFavorite(kind: 'product' | 'set', itemId: string) {
    const res = await fetch('/api/favorites/toggle', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ kind, itemId }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'שגיאה בעדכון המועדפים');
    setFavorites(data.favorites ?? []);
    setPerformanceRefreshSignal((n) => n + 1);
  }

  async function handleMarkNotificationRead(id: string) {
    const res = await fetch(`/api/notifications/${id}/read`, {
      method: 'PATCH',
      headers: authHeaders(),
    });
    if (res.ok) {
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    }
  }

  async function handleMarkAllNotificationsRead() {
    const res = await fetch('/api/notifications/read-all', {
      method: 'POST',
      headers: authHeaders(),
    });
    if (res.ok) {
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    }
  }

  async function handleSubmitChangeFromVisualization(vis: VisualizationResult) {
    if (!activeApartment) return;
    const chosenSet = mallData?.designSets.find((s) => s.id === vis.selectedSetId);
    await handleCreateChange({
      apartmentId: activeApartment.id,
      changeType: 'הדמיית חלל מאושרת',
      title: `תכנון ${vis.title} (${vis.lightingAnalysis.kelvinTemp}K)`,
      description: `${vis.roomSummaryHebrew} · חומרים: ${vis.recommendedMaterials.floorMaterialHebrew}`,
      storeName: 'קניון myhome',
      estimatedCost: chosenSet?.totalPrice ?? 0,
      visualizationId: vis.id,
    });
  }

  function handlePreviewSetInStudio(setId: string) {
    setSelectedSetId(setId);
    const el = document.getElementById('studio');
    el?.scrollIntoView({ behavior: 'smooth' });
  }

  const scrollToSection = useCallback((sectionId: string) => {
    const el = document.getElementById(sectionId);
    el?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  const {
    activeId: activeNavId,
    showScrollTop,
    bottomItems,
    topItems,
    handleSelectFeature,
  } = useFeatureNavigation(scrollToSection);

  async function handleToggleStyleInProfile(styleId: DesignStyleAttribute) {
    const existing = authUser?.designProfile;
    const currentStyles = existing?.styles ?? [];
    const nextStyles = currentStyles.includes(styleId)
      ? currentStyles.filter((s) => s !== styleId)
      : [...currentStyles, styleId].slice(0, 3);

    const draft: Omit<DesignProfile, 'updatedAt'> = {
      styles: nextStyles,
      palettePreference: existing?.palettePreference,
      preferredMaterials: existing?.preferredMaterials ?? [],
      preferredRoomType: existing?.preferredRoomType,
      preferredLighting: existing?.preferredLighting,
      notes: existing?.notes,
    };

    if (!authToken) {
      handleRequestAuthToSaveProfile(draft);
      return;
    }

    try {
      await handleSaveDesignProfile(draft);
    } catch {
      // Keep UI responsive if save fails
    }
  }

  function handleApplyStyleInStudio(styleId: DesignStyleAttribute, matchingSetId?: string) {
    if (matchingSetId) {
      setSelectedSetId(matchingSetId);
    }
    if (authToken) {
      const existing = authUser?.designProfile;
      const currentStyles = existing?.styles ?? [];
      if (!currentStyles.includes(styleId)) {
        const nextStyles = [styleId, ...currentStyles].slice(0, 3);
        void handleSaveDesignProfile({
          styles: nextStyles,
          palettePreference: existing?.palettePreference,
          preferredMaterials: existing?.preferredMaterials ?? [],
          preferredRoomType: existing?.preferredRoomType,
          preferredLighting: existing?.preferredLighting,
          notes: existing?.notes,
        }).catch(() => {});
      }
    }
    const el = document.getElementById('studio');
    el?.scrollIntoView({ behavior: 'smooth' });
  }

  const totalStoreStock = useMemo(
    () => (mallData?.products ?? []).reduce((sum, p) => sum + p.stock, 0),
    [mallData]
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  return (
    <div className="min-h-screen overflow-x-clip bg-[#FFFCF8] text-[#1F2422] transition-colors duration-200 dark:bg-[#0C1210] dark:text-[#EDF4F0]">
      {/* Strict 3-Zone Top Navigation Bar with Vibrant Accent Bar */}
      <header className="sticky top-0 z-40 border-b border-[#E3E7E4] bg-white/95 backdrop-blur-md transition-colors dark:border-[#22322D] dark:bg-[#101815]/95">
        <div
          aria-hidden="true"
          className="h-1 w-full bg-gradient-to-l from-[#0F7A5C] via-[#0E7490] via-55% to-[#D97724]"
        />
        <div className="mx-auto flex h-13 max-w-[1280px] items-center justify-between gap-2 px-3 sm:h-16 sm:gap-4 sm:px-6">
          {/* Zone 1: Single-element Brand Wordmark */}
          <div className="flex items-center gap-2 shrink-0">
            <a
              href="#top"
              className="font-display text-xl font-semibold tracking-tight text-[#0F7A5C] whitespace-nowrap shrink-0 transition-opacity hover:opacity-85 sm:text-2xl dark:text-[#34D399]"
            >
              myhome
            </a>
          </div>

          {/* Zone 2: Overflow Feature Buttons that didn't fit at the bottom (md+) */}
          {mallData && topItems.length > 0 && (
            <nav aria-label="פונקציות נוספות בניווט העליון" className="hidden md:block">
              <TopFeatureButtons
                items={topItems}
                activeId={activeNavId}
                onSelectSection={handleSelectFeature}
                variant="inline"
              />
            </nav>
          )}

          {/* Zone 3: Theme, Design Preferences & Auth Actions */}
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'עבור למצב בהיר' : 'עבור למצב כהה'}
              aria-label={theme === 'dark' ? 'עבור למצב בהיר' : 'עבור למצב כהה'}
              className="btn-secondary h-10 w-10 shrink-0 p-0 sm:h-9 sm:w-9"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-[#FBBF24]" />
              ) : (
                <Moon className="h-4 w-4 text-[#C2561A]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setPreferencesModalOpen(true)}
              className={`btn-secondary h-10 px-2.5 py-2 text-xs whitespace-nowrap shrink-0 sm:h-auto sm:px-3 ${
                authUser?.designProfile?.styles?.length
                  ? 'border-[#C2561A]/50 bg-[#FFF4EB] text-[#C2561A] dark:border-[#FB923C]/50 dark:bg-[#2F1E14] dark:text-[#FDBA74]'
                  : ''
              }`}
              title="הגדרות פרופיל העיצוב האישי שלך"
              aria-label="העדפות עיצוב"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#C2561A] dark:text-[#FB923C]" />
              <span className="hidden lg:inline">
                {authUser?.designProfile?.styles?.length
                  ? `פרופיל עיצוב (${authUser.designProfile.styles.length})`
                  : 'העדפות עיצוב'}
              </span>
            </button>
            {authUser ? (
              <>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="btn-secondary h-10 px-2.5 py-2 text-xs whitespace-nowrap shrink-0 sm:h-auto sm:px-3"
                  title="החלף משתמש"
                  aria-label="החלף משתמש"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5 text-[#0E7490] dark:text-[#38BDF8]" />
                  <span className="hidden sm:inline">החלף משתמש</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="btn-secondary h-10 max-w-[130px] px-2.5 py-2 text-xs whitespace-nowrap sm:h-auto sm:max-w-none sm:px-3"
                  title={`${authUser.name} (${getRoleLabelHebrew(authUser.role)}) · יציאה מהחשבון`}
                >
                  <LogOut className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate sm:hidden">{authUser.name}</span>
                  <span className="hidden sm:inline">
                    {authUser.name} ({getRoleLabelHebrew(authUser.role)}) · יציאה
                  </span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="btn-primary h-10 px-3 py-2 text-xs whitespace-nowrap shrink-0 sm:h-auto sm:px-4"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span className="sm:hidden">התחברות</span>
                <span className="hidden sm:inline">התחברות למערכת</span>
              </button>
            )}
          </div>
        </div>

        {/* Overflow Feature Buttons Bar (<md) — shown ONLY for buttons that don't fit at the bottom */}
        {mallData && topItems.length > 0 && (
          <nav
            aria-label="פונקציות נוספות בניווט העליון"
            className="border-t border-[#E8ECE9] bg-[#F6FAF7]/95 px-2.5 sm:px-4 md:hidden dark:border-[#20302B] dark:bg-[#121D1A]/95"
          >
            <div className="mx-auto max-w-[1280px]">
              <TopFeatureButtons
                items={topItems}
                activeId={activeNavId}
                onSelectSection={handleSelectFeature}
                variant="bar"
              />
            </div>
          </nav>
        )}
      </header>

      {/* Hero Section */}
      <main id="top">
        <section className="bg-arch-blueprint border-b border-[#E5E8E4] dark:border-[#20302B]">
          <div className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 sm:py-10 lg:py-14">
            <div className="grid grid-cols-1 items-stretch gap-5 sm:gap-8 lg:grid-cols-12">
              {/* Right Editorial Column */}
              <div className="flex flex-col justify-between rounded-2xl border border-[#E6DFD5] bg-gradient-to-br from-white via-[#FFFDF9] to-[#F2FAF6] p-5 shadow-[0_8px_28px_-14px_rgba(15,122,92,0.14)] sm:p-8 lg:col-span-6 lg:p-11 dark:border-[#243630] dark:from-[#141F1C] dark:via-[#15221E] dark:to-[#132622]">
                <div>
                  <div className="text-[11px] font-semibold tracking-wide text-[#C2561A] sm:text-xs dark:text-[#FB923C]">
                    קניון העיצוב וההשראה לבית · הדמיות, תכנון חדרים ורכש חכם
                  </div>
                  <h1 className="mt-2.5 font-display text-[clamp(1.85rem,5vw,3.1rem)] font-medium leading-[1.15] text-[#1F2422] text-balance sm:mt-3 dark:text-[#EDF4F0]">
                    עיצוב הבית מתוך הקווים הקיימים
                  </h1>
                  <p className="mt-3 max-w-lg text-sm font-medium leading-relaxed text-[#4C5551] sm:mt-4 sm:text-base dark:text-[#B5C6BF]">
                    מעצבים ומרהטים את הבית בקלות
                  </p>

                  {/* Mode Quick Toggle in Hero */}
                  <div className="mt-5 sm:mt-7">
                    <div className="mb-2 text-xs font-medium text-[#555B58] dark:text-[#9EB2AA]">
                      בחר מסלול עבודה פעיל:
                    </div>
                    <div className="grid w-full grid-cols-2 rounded-xl border border-[#D4DFDA] bg-white p-1 sm:inline-flex sm:w-auto dark:border-[#2A3D36] dark:bg-[#0F1715]">
                      <button
                        type="button"
                        onClick={() => setProjectMode('contractor')}
                        className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition-all sm:px-4 sm:whitespace-nowrap ${
                          projectMode === 'contractor'
                            ? 'bg-gradient-to-l from-[#0F7A5C] to-[#0D8A7B] text-white shadow-xs'
                            : 'text-[#4C5551] hover:text-[#1F2422] dark:text-[#A8BBB3] dark:hover:text-white'
                        }`}
                      >
                        דירה חדשה מקבלן
                      </button>
                      <button
                        type="button"
                        onClick={() => setProjectMode('renovation')}
                        className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition-all sm:px-4 sm:whitespace-nowrap ${
                          projectMode === 'renovation'
                            ? 'bg-gradient-to-l from-[#C2561A] to-[#D97724] text-white shadow-xs'
                            : 'text-[#4C5551] hover:text-[#1F2422] dark:text-[#A8BBB3] dark:hover:text-white'
                        }`}
                      >
                        דירה שעוברת שיפוץ
                      </button>
                    </div>
                  </div>
                </div>

                <div className="mt-6 flex flex-col gap-2.5 border-t border-[#E6E8E4] pt-5 sm:mt-9 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3 sm:pt-6 dark:border-[#253630]">
                  <a
                    href="#studio"
                    className="btn-primary w-full px-5 py-3 text-sm sm:w-auto sm:px-6 sm:whitespace-nowrap"
                  >
                    <span>התחל הדמיה מסקיצה או תמונה</span>
                    <ArrowUpLeft className="h-4 w-4 shrink-0" />
                  </a>
                  <a
                    href="#design-styles"
                    className="btn-warm w-full px-5 py-3 text-sm sm:w-auto sm:whitespace-nowrap"
                  >
                    גלול בין סגנונות עיצוב
                  </a>
                </div>
              </div>

              {/* Left Architectural Editorial Visual Column */}
              <div className="group relative overflow-hidden rounded-2xl border border-[#E6DFD5] bg-[#EFECE5] shadow-[0_12px_32px_-16px_rgba(31,36,34,0.22)] lg:col-span-6 dark:border-[#243630] dark:bg-[#17231F]">
                <img
                  src="/src/assets/images/hero_interior_living_1796111896146.jpg"
                  alt="סלון דירה מעוצב ב-myhome עם ריצוף טרוורטין, ספת פשתן ואור יום טבעי"
                  referrerPolicy="no-referrer"
                  className="h-60 w-full object-cover transition-transform duration-700 group-hover:scale-[1.03] sm:h-80 lg:h-full"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-4 text-white sm:p-7">
                  <div className="text-[11px] font-medium tracking-wide text-[#FDE68A] sm:text-xs">
                    פריטי IKEA אמיתיים לגרירה · חנויות בסגנון Houzz · סריקת QR למלאי
                  </div>
                  <div className="mt-1 font-display text-base font-medium leading-snug sm:mt-1.5 sm:text-lg">
                    שילוב ישיר בין גלריית החנויות, מתכנן החדר ופורטל הדיירים והספקים
                  </div>
                </div>
              </div>
            </div>

            {/* Lively Workspace Bar: Ideabook & Reports */}
            <div className="mt-5 flex flex-col justify-between gap-3 rounded-xl border border-[#DCE6DF] bg-gradient-to-l from-[#F1FAF5] via-white to-[#FFF7EE] p-4 sm:mt-7 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4 sm:px-5 sm:py-3.5 dark:border-[#253831] dark:from-[#14231F] dark:via-[#15201D] dark:to-[#221B15]">
              <div className="flex items-start gap-2.5 text-xs leading-relaxed text-[#39423E] sm:items-center sm:gap-3 dark:text-[#C5D5CE]">
                <Bell className="mt-0.5 h-4 w-4 shrink-0 text-[#C2561A] sm:mt-0 dark:text-[#FB923C]" />
                {authUser ? (
                  unreadCount > 0 ? (
                    <span className="font-medium">
                      יש לך <strong className="font-mono-nums text-[#0F7A5C] dark:text-[#34D399]">{unreadCount}</strong> התראות
                      חדשות על ירידות מחיר או חזרה למלאי ב-Ideabook שלך ({favorites.length} במעקב).
                    </span>
                  ) : (
                    <span>
                      מחובר כ־<strong>{authUser.name}</strong> ({getRoleLabelHebrew(authUser.role)}) · Ideabook פעיל עבור{' '}
                      <strong className="font-mono-nums">{favorites.length}</strong> סטים ופריטים שמורים.
                    </span>
                  )
                ) : (
                  <span>
                    כניסה מהירה לקניון הווירטואלי ללקוחות מזדמנים, לספקים ולדיירים שקיבלו פרטי גישה מהקבלן.
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
                {mallData && activeApartment && (
                  <button
                    type="button"
                    onClick={() => setReportModalOpen(true)}
                    className="btn-primary w-full px-4 py-2.5 text-xs sm:w-auto sm:py-2 sm:whitespace-nowrap"
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0" />
                    <span>רשימת קניות ודוח תקציב (PDF / CSV)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (!authUser) {
                      setAuthModalOpen(true);
                    } else {
                      setNotificationsDrawerOpen(true);
                    }
                  }}
                  className="btn-secondary w-full px-4 py-2.5 text-xs sm:w-auto sm:py-2 sm:whitespace-nowrap"
                >
                  <Heart className="h-3.5 w-3.5 shrink-0 text-[#BE3455] dark:text-[#FB7185]" />
                  <span>
                    {authUser
                      ? `Ideabook והתראות (${unreadCount > 0 ? `${unreadCount} חדשות` : favorites.length})`
                      : 'Ideabook והתראות'}
                  </span>
                </button>
              </div>
            </div>

            {/* 4-Column Lively Metrics Strip */}
            {mallData && (
              <div className="mt-5 grid grid-cols-2 gap-4 rounded-xl border border-[#E2E8E4] bg-white p-4 shadow-2xs sm:mt-6 sm:p-6 md:grid-cols-4 dark:border-[#24342F] dark:bg-[#141E1B]">
                <div className="max-md:odd:border-l max-md:odd:border-[#EAE9E5] max-md:odd:pl-3 md:border-l md:border-[#EAE9E5] md:pl-4 dark:border-[#263732] dark:max-md:odd:border-[#263732]">
                  <div className="text-[11px] text-[#555B58] sm:text-xs dark:text-[#9EB2AA]">חנויות ומותגים בקניון</div>
                  <div className="mt-1 font-mono-nums text-xl font-bold text-[#0F7A5C] sm:text-2xl dark:text-[#34D399]">
                    {mallData.stores.length}
                  </div>
                </div>
                <div className="md:border-l md:border-[#EAE9E5] md:pl-4 dark:border-[#263732]">
                  <div className="text-[11px] text-[#555B58] sm:text-xs dark:text-[#9EB2AA]">יחידות זמינות במלאי הספקים</div>
                  <div className="mt-1 font-mono-nums text-xl font-bold text-[#0E7490] sm:text-2xl dark:text-[#38BDF8]">
                    {totalStoreStock.toLocaleString('he-IL')}
                  </div>
                </div>
                <div className="max-md:odd:border-l max-md:odd:border-[#EAE9E5] max-md:odd:pl-3 md:border-l md:border-[#EAE9E5] md:pl-4 dark:border-[#263732] dark:max-md:odd:border-[#263732]">
                  <div className="text-[11px] text-[#555B58] sm:text-xs dark:text-[#9EB2AA]">סטים לפי מסגרת תקציב</div>
                  <div className="mt-1 font-mono-nums text-xl font-bold text-[#C2561A] sm:text-2xl dark:text-[#FB923C]">
                    {mallData.designSets.length}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#555B58] sm:text-xs dark:text-[#9EB2AA]">דירות ופרויקטים בניהול</div>
                  <div className="mt-1 font-mono-nums text-xl font-bold text-[#BE3455] sm:text-2xl dark:text-[#FB7185]">
                    {mallData.apartments.length}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {mallData && (
          <DesignStylesCarousel
            designSets={mallData.designSets}
            products={mallData.products}
            authUser={authUser}
            onApplyStyleInStudio={handleApplyStyleInStudio}
            onToggleStyleInProfile={handleToggleStyleInProfile}
          />
        )}

        {loadingMall && (
          <div className="mx-auto max-w-[1280px] px-6 py-12 text-center text-sm text-[#5B686E]">
            טוען את נתוני קניון myhome...
          </div>
        )}

        {loadError && (
          <div className="mx-auto max-w-[1280px] px-6 py-8">
            <div className="border border-[#E5A99C] bg-[#FFF4F1] p-4 text-sm text-[#9A3412]">
              {loadError}
            </div>
          </div>
        )}

        {mallData && activeApartment && (
          <>
            <VisualizerStudio
              projectMode={projectMode}
              onChangeProjectMode={setProjectMode}
              designSets={mallData.designSets}
              products={mallData.products}
              favorites={favorites}
              selectedSetId={selectedSetId}
              onSelectSetId={setSelectedSetId}
              activeApartment={activeApartment}
              remainingBudget={Math.max(0, activeApartment.budgetLimit - committedSpend)}
              authUser={authUser}
              authToken={authToken}
              onRequestLogin={() => setAuthModalOpen(true)}
              onOpenPreferences={() => setPreferencesModalOpen(true)}
              onVisualizationCreated={() => {
                if (authUser) fetchMall();
              }}
              onSubmitChangeFromVisualization={handleSubmitChangeFromVisualization}
              onToggleFavorite={handleToggleFavorite}
              onSendProductToPlanner={handleSendProductToPlanner}
              onOrderSet={handleOrderSet}
            />

            <SmartRoomPlanner
              products={mallData.products}
              projectMode={projectMode}
              activeApartment={activeApartment}
              remainingBudget={Math.max(0, activeApartment.budgetLimit - committedSpend)}
              authUser={authUser}
              authToken={authToken}
              onRequestLogin={() => setAuthModalOpen(true)}
              onOrderProduct={handleOrderProduct}
              onCreateChange={handleCreateChange}
              pendingProductToPlace={pendingProductToPlace}
              onClearPendingProduct={() => setPendingProductToPlace(null)}
            />

            <BudgetSets
              sets={mallData.designSets}
              products={mallData.products}
              favorites={favorites}
              activeApartment={activeApartment}
              apartments={mallData.apartments}
              onSelectApartment={setActiveApartmentId}
              committedSpend={committedSpend}
              projectMode={projectMode}
              inventory={mallData.homeInventory}
              changeRequests={mallData.changeRequests}
              authUser={authUser}
              onRequestLogin={() => setAuthModalOpen(true)}
              onOrderSet={handleOrderSet}
              onToggleFavorite={handleToggleFavorite}
              onPreviewSetInStudio={handlePreviewSetInStudio}
            />

            <MallStores
              stores={mallData.stores}
              products={mallData.products}
              favorites={favorites}
              projectMode={projectMode}
              activeApartment={activeApartment}
              authUser={authUser}
              onRequestLogin={() => setAuthModalOpen(true)}
              onOrderProduct={handleOrderProduct}
              onToggleFavorite={handleToggleFavorite}
              onUpdateProduct={async (productId, updates) => {
                await handleUpdateProduct(productId, updates);
              }}
              onBatchUpdateProducts={handleBatchUpdateProducts}
              onCreateProduct={handleCreateProduct}
              onSubmitSelectionRequest={handleCreateChange}
              onSendProductToPlanner={handleSendProductToPlanner}
              onImportSupplierCatalog={handleImportSupplierCatalog}
              onFetchInventoryPerformance={handleFetchSupplierPerformance}
              performanceRefreshSignal={performanceRefreshSignal}
              onImportRealProduct={handleImportRealProduct}
            />

            <HomeInventory
              apartments={mallData.apartments}
              activeApartment={activeApartment}
              onSelectApartment={setActiveApartmentId}
              inventory={mallData.homeInventory}
              changeRequests={mallData.changeRequests}
              products={mallData.products}
              stores={mallData.stores}
              favorites={favorites}
              authUser={authUser}
              onUpdateInventoryStatus={handleUpdateInventoryStatus}
            />

            <ProjectCalendar
              apartments={mallData.apartments}
              activeApartment={activeApartment}
              onSelectApartment={setActiveApartmentId}
              milestones={mallData.milestones ?? []}
              inventory={mallData.homeInventory}
              changeRequests={mallData.changeRequests}
              authUser={authUser}
              onRequestAuth={() => setAuthModalOpen(true)}
              onCreateMilestone={handleCreateMilestone}
              onUpdateMilestone={handleUpdateMilestone}
              onDeleteMilestone={handleDeleteMilestone}
            />

            <TenantChangesPortal
              apartments={mallData.apartments}
              activeApartment={activeApartment}
              onSelectApartment={setActiveApartmentId}
              changeRequests={mallData.changeRequests}
              inventory={mallData.homeInventory}
              products={mallData.products}
              stores={mallData.stores}
              authUser={authUser}
              onRequestLogin={() => setAuthModalOpen(true)}
              onCreateChange={handleCreateChange}
              onUpdateChange={handleUpdateChange}
              onUpdateApartmentBudget={handleUpdateApartmentBudget}
              onCreateApartment={handleCreateApartment}
              onUpdateApartmentPlan={handleUpdateApartmentPlan}
              onUpdateProduct={handleUpdateProduct}
            />
          </>
        )}
      </main>

      <footer className="border-t border-[#1D352E] bg-gradient-to-l from-[#102620] via-[#132924] to-[#1D2523] pt-10 pb-28 text-white sm:pb-24 dark:border-[#1E2E29] dark:from-[#09110E] dark:via-[#0B1411] dark:to-[#0E1513]">
        <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-4 px-4 text-xs text-[#C7D6D0] sm:flex-row sm:items-center sm:px-6">
          <div>
            <span className="font-display text-base font-semibold text-[#5EEAD4]">myhome</span>
            <span className="mx-2" aria-hidden="true">
              ·
            </span>
            <span>קניון עיצוב הבית, הדמיות אדריכליות וניהול שינויי דיירים</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <a href="#design-styles" className="transition-colors hover:text-[#FDBA74]">
              סגנונות עיצוב
            </a>
            <a href="#studio" className="transition-colors hover:text-[#5EEAD4]">
              הדמיה
            </a>
            <a href="#budget-sets" className="transition-colors hover:text-[#FDBA74]">
              סטים ותקציב
            </a>
            <a href="#mall-stores" className="transition-colors hover:text-[#FDA4AF]">
              חנויות
            </a>
            <a href="#project-calendar" className="transition-colors hover:text-[#C4B5FD]">
              לוח זמנים
            </a>
            <a href="#changes-portal" className="transition-colors hover:text-[#5EEAD4]">
              פורטל קבלנים
            </a>
          </div>
        </div>
      </footer>

      {mallData && (
        <BottomFeatureDock
          items={bottomItems}
          activeId={activeNavId}
          showScrollTop={showScrollTop}
          onSelectSection={handleSelectFeature}
        />
      )}

      <RoleEntryModal
        isOpen={roleEntryOpen && !authUser}
        onSelectBuyer={handleSelectEntryBuyer}
        onSelectSupplier={handleSelectEntrySupplier}
      />

      {mallData && (
        <>
          <AuthModal
            isOpen={authModalOpen}
            onClose={() => {
              setAuthModalOpen(false);
              setAuthModalPreset({});
            }}
            apartments={mallData.apartments}
            stores={mallData.stores}
            onAuthenticated={handleAuthenticated}
            currentUser={authUser}
            recentAccounts={recentAccounts}
            onLogout={handleLogout}
            initialTab={authModalPreset.tab}
            initialRole={authModalPreset.role}
          />
          <FavoritesAndNotifications
            isOpen={notificationsDrawerOpen}
            onClose={() => setNotificationsDrawerOpen(false)}
            favorites={favorites}
            notifications={notifications}
            products={mallData.products}
            designSets={mallData.designSets}
            onToggleFavorite={handleToggleFavorite}
            onMarkRead={handleMarkNotificationRead}
            onMarkAllRead={handleMarkAllNotificationsRead}
            onNavigateToSection={scrollToSection}
          />
          <PreferenceSettingsModal
            isOpen={preferencesModalOpen}
            onClose={() => setPreferencesModalOpen(false)}
            authUser={authUser}
            designSets={mallData.designSets}
            products={mallData.products}
            onSaveProfile={handleSaveDesignProfile}
            onClearProfile={handleClearDesignProfile}
            onRequestAuthToSave={handleRequestAuthToSaveProfile}
          />
          {activeApartment && (
            <ReportExportModal
              isOpen={reportModalOpen}
              onClose={() => setReportModalOpen(false)}
              apartments={mallData.apartments}
              activeApartment={activeApartment}
              inventory={mallData.homeInventory}
              changeRequests={mallData.changeRequests}
              products={mallData.products}
              stores={mallData.stores}
              favorites={favorites}
              authUser={authUser}
            />
          )}
        </>
      )}
    </div>
  );
}
