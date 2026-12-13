import React, { useMemo, useState } from 'react';
import {
  Search,
  ShoppingBag,
  CheckCircle2,
  Heart,
  Scale,
  Store as StoreIcon,
  Plus,
  ExternalLink,
  Move,
  Lock,
  Send,
  SlidersHorizontal,
  ArrowUpDown,
  MapPin,
  Tag,
  X,
  Upload,
  BarChart3,
  Package,
  Globe,
  Layers,
} from 'lucide-react';
import { PriceComparisonTool } from './PriceComparisonTool';
import {
  SupplierCatalogUploader,
  type SupplierImportItemDraft,
  type SupplierImportResult,
} from './SupplierCatalogUploader';
import { SupplierPerformanceDashboard } from './SupplierPerformanceDashboard';
import { SupplierInventoryManager } from './SupplierInventoryManager';
import {
  RealStoreProductImporter,
  type ImportRealProductPayload,
} from './RealStoreProductImporter';
import type {
  Apartment,
  AuthUser,
  BatchProductUpdatePayload,
  BatchProductUpdateResult,
  FavoriteEntry,
  InventoryPerformanceReport,
  Product,
  ProjectMode,
  Store,
  StoreCategory,
} from '../types';

interface MallStoresProps {
  stores: Store[];
  products: Product[];
  favorites: FavoriteEntry[];
  projectMode: ProjectMode;
  activeApartment: Apartment;
  authUser: AuthUser | null;
  onRequestLogin: () => void;
  onOrderProduct: (productId: string, quantity: number, room: string) => Promise<void>;
  onToggleFavorite: (kind: 'product' | 'set', itemId: string) => Promise<void>;
  onUpdateProduct?: (productId: string, updates: { price?: number; stock?: number }) => Promise<void>;
  onBatchUpdateProducts?: (payload: BatchProductUpdatePayload) => Promise<BatchProductUpdateResult>;
  onCreateProduct?: (payload: {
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
  }) => Promise<void>;
  onSubmitSelectionRequest?: (payload: {
    apartmentId: string;
    changeType: string;
    title: string;
    description: string;
    storeName: string;
    estimatedCost: number;
  }) => Promise<void>;
  onSendProductToPlanner?: (product: Product) => void;
  onImportSupplierCatalog?: (payload: {
    storeId?: string;
    items: Array<Omit<SupplierImportItemDraft, 'rowKey' | 'error'>>;
    updateExistingBySku: boolean;
    markMissingOutOfStock?: boolean;
  }) => Promise<SupplierImportResult>;
  onFetchInventoryPerformance?: (storeId?: string) => Promise<InventoryPerformanceReport>;
  performanceRefreshSignal?: number;
  onImportRealProduct?: (
    payload: ImportRealProductPayload
  ) => Promise<{ product: Product; store: Store; createdStore: boolean }>;
}

type SortOption =
  | 'featured'
  | 'price_asc'
  | 'price_desc'
  | 'category_asc'
  | 'material_asc'
  | 'fast_delivery';

const PRODUCT_CATEGORIES = ['הכל', 'ריהוט', 'ריצוף וחיפוי', 'מטבח ונגרות', 'תאורה', 'דלתות וחלונות'];

type MaterialFamilyId = 'wood' | 'stone_ceramic' | 'fabric_textile' | 'metal_glass' | 'laminate_polymer';

const MATERIAL_FAMILIES: Array<{
  id: MaterialFamilyId;
  label: string;
  swatchHex: string;
  keywords: string[];
}> = [
  {
    id: 'wood',
    label: 'עץ טבעי ופורניר',
    swatchHex: '#C29B6B',
    keywords: ['עץ', 'אלון', 'אגוז', 'ליבנה', 'מילה', 'פורניר', 'בוצ׳ר', 'במבוק', 'פרקט', 'אורן'],
  },
  {
    id: 'stone_ceramic',
    label: 'אבן, שיש ופורצלן',
    swatchHex: '#D6D0C4',
    keywords: ['אבן', 'שיש', 'טרוורטין', 'פורצלן', 'גרניט', 'קרמיקה', 'קוורץ', 'טרצו', 'בטון', 'מיקרוצמנט', 'גיר'],
  },
  {
    id: 'fabric_textile',
    label: 'בד, פשתן וטקסטיל',
    swatchHex: '#E3DCD0',
    keywords: ['בד', 'פשתן', 'בוקלה', 'קטיפה', 'כותנה', 'צמר', 'יוטה', 'עור', 'חבל', 'ריפוד', 'אריג'],
  },
  {
    id: 'metal_glass',
    label: 'מתכת, אלומיניום וזכוכית',
    swatchHex: '#7A8288',
    keywords: ['אלומיניום', 'פליז', 'מתכת', 'פלדה', 'ברזל', 'זכוכית', 'אנודייז', 'נירוסטה'],
  },
  {
    id: 'laminate_polymer',
    label: 'פולימר, ננו ולמינציה',
    swatchHex: '#595E63',
    keywords: ['פולימר', 'ננו', 'פורמייקה', 'למינציה', 'פלקסבורד', 'צביעה', 'סנדוויץ׳', 'MDF', 'מלמין'],
  },
];

const PRICE_RANGE_PRESETS: Array<{
  id: string;
  label: string;
  min: number;
  max: number;
}> = [
  { id: 'all', label: 'כל המחירים', min: 0, max: 0 },
  { id: 'under_1500', label: 'עד ₪1,500', min: 0, max: 1500 },
  { id: '1500_5000', label: '₪1,500 – ₪5,000', min: 1500, max: 5000 },
  { id: '5000_15000', label: '₪5,000 – ₪15,000', min: 5000, max: 15000 },
  { id: 'over_15000', label: 'מעל ₪15,000', min: 15000, max: 0 },
];

function getProductMaterialFamilies(materialText: string): MaterialFamilyId[] {
  const normalized = (materialText ?? '').toLowerCase();
  const matched: MaterialFamilyId[] = [];
  for (const fam of MATERIAL_FAMILIES) {
    if (fam.keywords.some((kw) => normalized.includes(kw.toLowerCase()))) {
      matched.push(fam.id);
    }
  }
  return matched;
}

const HOUZZ_DEPARTMENTS: Array<{
  category: StoreCategory;
  shortTitle: string;
  subtitle: string;
  imageUrl: string;
}> = [
  {
    category: 'ריהוט וחדרי שינה',
    shortTitle: 'סלון וריהוט',
    subtitle: 'ספות, כורסאות וחדרי שינה',
    imageUrl: '/src/assets/images/hero_interior_living_1796111896146.jpg',
  },
  {
    category: 'מטבחים ונגרות',
    shortTitle: 'מטבחים ונגרות',
    subtitle: 'איים, ארונות ומטבחים בהתאמה',
    imageUrl: '/src/assets/images/mall_kitchen_showcase_1796111896886.jpg',
  },
  {
    category: 'ריצוף וחיפוי',
    shortTitle: 'ריצוף וחיפוי אבן',
    subtitle: 'טרוורטין, פרקט אלון וגרניט',
    imageUrl: '/src/assets/images/mall_materials_palette_1796111897463.jpg',
  },
  {
    category: 'תאורה',
    shortTitle: 'תאורה אדריכלית',
    subtitle: 'שנדלירים, פליז ותאורה שקועה',
    imageUrl: '/src/assets/images/houzz_lighting_gallery_1796125341633.jpg',
  },
  {
    category: 'דלתות וחלונות',
    shortTitle: 'דלתות וחלונות',
    subtitle: 'פרופיל בלגי ודלתות קו אפס',
    imageUrl: '/src/assets/images/houzz_doors_windows_1796125342118.jpg',
  },
  {
    category: 'רשתות וכל-בו לבית',
    shortTitle: 'IKEA ורשתות הבית',
    subtitle: 'פריטים זמינים לגרירה לתוכנית',
    imageUrl: '/src/assets/images/houzz_scandi_ikea_living_1796125342966.jpg',
  },
];

const CATEGORY_SWATCH_BG: Record<string, string> = {
  'ריהוט': '#F3F1EC',
  'ריצוף וחיפוי': '#EEF2F3',
  'מטבח ונגרות': '#F1EFEA',
  'תאורה': '#F8F4EC',
  'דלתות וחלונות': '#EFF1F4',
};

interface ShopTheRoomPin {
  id: string;
  label: string;
  xPct: number;
  yPct: number;
  matchKeywords: string[];
}

const SHOP_THE_ROOM_SCENES: Array<{
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  pins: ShopTheRoomPin[];
}> = [
  {
    id: 'scandi_living',
    title: 'סלון סקנדינבי מואר · קנו ישירות מהתמונה',
    subtitle: 'לחצו על תגיות המספרים בצילום כדי לצפות בפריטי IKEA וחנויות הקניון התואמים, לשמור ל-Ideabook או לגרור לתוכנית.',
    imageUrl: '/src/assets/images/houzz_scandi_ikea_living_1796125342966.jpg',
    pins: [
      { id: 'pin-sofa', label: 'ספת אירוח מודולרית', xPct: 58, yPct: 62, matchKeywords: ['kivik', 'ספה', 'söderhamn'] },
      { id: 'pin-credenza', label: 'מזנון ואחסון מינימליסטי', xPct: 16, yPct: 66, matchKeywords: ['bestå', 'מזנון'] },
      { id: 'pin-shelf', label: 'ספריית עץ בהיר', xPct: 35, yPct: 40, matchKeywords: ['billy', 'ספרייה', 'ארון'] },
      { id: 'pin-table', label: 'שולחן קפה וכורסה', xPct: 74, yPct: 75, matchKeywords: ['stockholm', 'poäng', 'שולחן'] },
    ],
  },
  {
    id: 'dining_lighting',
    title: 'פינת אוכל ותאורה אדריכלית · קנו מהתמונה',
    subtitle: 'גופי תאורה בפליז מוברש, שולחנות אלון מלא ופרופיל בלגי אמיתי ישירות מחנויות הקניון.',
    imageUrl: '/src/assets/images/houzz_lighting_gallery_1796125341633.jpg',
    pins: [
      { id: 'pin-chandelier', label: 'גוף תאורה תלוי', xPct: 51, yPct: 31, matchKeywords: ['תאורה', 'מנורה', 'sinnerlig', 'פליז'] },
      { id: 'pin-dining', label: 'שולחן אוכל אלון מלא', xPct: 57, yPct: 74, matchKeywords: ['mörbylånga', 'שולחן אוכל', 'אלון'] },
      { id: 'pin-window', label: 'ויטרינת פרופיל בלגי', xPct: 86, yPct: 48, matchKeywords: ['חלון', 'בלגי', 'דלת'] },
      { id: 'pin-floor', label: 'ריצוף אבן ובטון מוחלק', xPct: 16, yPct: 84, matchKeywords: ['ריצוף', 'אבן', 'גרניט', 'פרקט'] },
    ],
  },
];

export const MallStores: React.FC<MallStoresProps> = ({
  stores,
  products,
  favorites,
  projectMode,
  activeApartment,
  authUser,
  onRequestLogin,
  onOrderProduct,
  onToggleFavorite,
  onUpdateProduct,
  onBatchUpdateProducts,
  onCreateProduct,
  onSubmitSelectionRequest,
  onSendProductToPlanner,
  onImportSupplierCatalog,
  onFetchInventoryPerformance,
  performanceRefreshSignal = 0,
  onImportRealProduct,
}) => {
  const [selectedStoreCategory, setSelectedStoreCategory] = useState<'הכל' | StoreCategory>('הכל');
  const [selectedStoreId, setSelectedStoreId] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('הכל');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [ikeaOnly, setIkeaOnly] = useState(false);
  const [minPriceFilter, setMinPriceFilter] = useState<number>(0);
  const [maxPriceFilter, setMaxPriceFilter] = useState<number>(0);
  const [selectedMaterials, setSelectedMaterials] = useState<MaterialFamilyId[]>([]);
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  // Houzz "Shop the Photo" interactive state
  const [activeSceneId, setActiveSceneId] = useState<string>(SHOP_THE_ROOM_SCENES[0].id);
  const [activePinId, setActivePinId] = useState<string>(SHOP_THE_ROOM_SCENES[0].pins[0].id);

  // Purchase modal & notifications
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [orderQty, setOrderQty] = useState<number>(1);
  const [orderRoom, setOrderRoom] = useState<string>('סלון');
  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [focusedComparisonGroup, setFocusedComparisonGroup] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Supplier self-service state
  const [supplierPortalTab, setSupplierPortalTab] = useState<'inventory' | 'performance'>('performance');
  const [supplierBatchMode, setSupplierBatchMode] = useState(false);
  const [showContractorPerf, setShowContractorPerf] = useState(true);
  const [perfRefreshSignal, setPerfRefreshSignal] = useState(0);
  const [showAddProductForm, setShowAddProductForm] = useState(false);
  const [showSupplierUploader, setShowSupplierUploader] = useState(false);
  const [showRealStoreImporter, setShowRealStoreImporter] = useState(false);
  const [newProdName, setNewProdName] = useState('');
  const [newProdCategory, setNewProdCategory] = useState('ריהוט');
  const [newProdPrice, setNewProdPrice] = useState(1990);
  const [newProdUnit, setNewProdUnit] = useState('יחידה');
  const [newProdStock, setNewProdStock] = useState(12);
  const [newProdDimensions, setNewProdDimensions] = useState('180×90×78 ס"מ');
  const [newProdMaterial, setNewProdMaterial] = useState('עץ אלון ובד רחיץ');
  const [newProdDesc, setNewProdDesc] = useState('');
  const [newProdExternalUrl, setNewProdExternalUrl] = useState('');

  const isGuestShopper = authUser?.role === 'guest_shopper';
  const isSupplier = authUser?.role === 'supplier';
  const isContractor = authUser?.role === 'contractor';
  const residentAccessMode = activeApartment.residentAccessMode ?? 'purchase_and_select';
  const isResidentViewOnly = authUser?.role === 'resident' && residentAccessMode === 'view_only';
  const isResidentSelectOnly = authUser?.role === 'resident' && residentAccessMode === 'select_only';

  const supplierOwnedProducts = useMemo(() => {
    if (!isSupplier || !authUser?.storeId) return [];
    return products.filter((p) => p.storeId === authUser.storeId);
  }, [isSupplier, authUser?.storeId, products]);

  const storeCategoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    map.set('הכל', stores.length);
    for (const s of stores) {
      map.set(s.category, (map.get(s.category) ?? 0) + 1);
    }
    return map;
  }, [stores]);

  const visibleStores = useMemo(() => {
    if (selectedStoreCategory === 'הכל') return stores;
    return stores.filter((s) => s.category === selectedStoreCategory);
  }, [stores, selectedStoreCategory]);

  const visibleStoreIds = useMemo(() => new Set(visibleStores.map((s) => s.id)), [visibleStores]);

  const catalogMaxPrice = useMemo(() => {
    let max = 15000;
    for (const p of products) {
      if (p.price > max) max = p.price;
    }
    return Math.ceil(max / 500) * 500;
  }, [products]);

  const activeMaxPrice = maxPriceFilter > 0 ? maxPriceFilter : catalogMaxPrice;

  const comparisonIndex = useMemo(() => {
    const map = new Map<string, { count: number; minPrice: number }>();
    for (const p of products) {
      if (!p.comparisonGroup || !p.suitableFor.includes(projectMode)) continue;
      const cur = map.get(p.comparisonGroup);
      if (!cur) {
        map.set(p.comparisonGroup, { count: 1, minPrice: p.price });
      } else {
        map.set(p.comparisonGroup, {
          count: cur.count + 1,
          minPrice: Math.min(cur.minPrice, p.price),
        });
      }
    }
    return map;
  }, [products, projectMode]);

  function handleJumpToComparison(groupId: string) {
    setFocusedComparisonGroup(groupId);
    const el = document.getElementById('price-comparison-tool');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleSelectStoreCategory(cat: 'הכל' | StoreCategory) {
    setSelectedStoreCategory(cat);
    if (cat !== 'הכל' && selectedStoreId !== 'all') {
      const store = stores.find((s) => s.id === selectedStoreId);
      if (store && store.category !== cat) {
        setSelectedStoreId('all');
      }
    }
  }

  const activeStore = useMemo(
    () => stores.find((s) => s.id === selectedStoreId) ?? null,
    [stores, selectedStoreId]
  );

  // Resolve Shop-the-Photo hotspot products from real live catalog
  const activeScene = useMemo(
    () => SHOP_THE_ROOM_SCENES.find((s) => s.id === activeSceneId) ?? SHOP_THE_ROOM_SCENES[0],
    [activeSceneId]
  );

  const activePin = useMemo(
    () => activeScene.pins.find((p) => p.id === activePinId) ?? activeScene.pins[0],
    [activeScene, activePinId]
  );

  const activePinProduct = useMemo(() => {
    const kws = activePin.matchKeywords.map((k) => k.toLowerCase());
    return (
      products.find((prod) => {
        const hay = `${prod.name} ${prod.category} ${prod.material} ${prod.storeName}`.toLowerCase();
        return kws.some((k) => hay.includes(k));
      }) ?? products[0] ?? null
    );
  }, [products, activePin]);

  function toggleMaterialFilter(id: MaterialFamilyId) {
    setSelectedMaterials((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function applyPricePreset(min: number, max: number) {
    setMinPriceFilter(min);
    setMaxPriceFilter(max);
  }

  const activePricePresetId = useMemo(() => {
    const match = PRICE_RANGE_PRESETS.find(
      (p) => p.min === minPriceFilter && p.max === maxPriceFilter
    );
    return match?.id ?? 'custom';
  }, [minPriceFilter, maxPriceFilter]);

  // Base filtered products before category/material facet counting so counts stay informative
  const baseModeAndStoreProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedStoreCategory !== 'הכל' && !visibleStoreIds.has(p.storeId)) return false;
      if (selectedStoreId !== 'all' && p.storeId !== selectedStoreId) return false;
      if (!p.suitableFor.includes(projectMode)) return false;
      if (inStockOnly && p.stock <= 0) return false;
      if (ikeaOnly && p.storeId !== 'store-ikea') return false;
      if (minPriceFilter > 0 && p.price < minPriceFilter) return false;
      if (maxPriceFilter > 0 && p.price > maxPriceFilter) return false;
      if (q) {
        const hay = `${p.name} ${p.storeName} ${p.material} ${p.sku} ${p.category} ${(p.tags ?? []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    products,
    selectedStoreCategory,
    visibleStoreIds,
    selectedStoreId,
    projectMode,
    inStockOnly,
    ikeaOnly,
    minPriceFilter,
    maxPriceFilter,
    searchQuery,
  ]);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    const pool =
      selectedMaterials.length > 0
        ? baseModeAndStoreProducts.filter((p) => {
            const fams = getProductMaterialFamilies(p.material);
            return selectedMaterials.some((m) => fams.includes(m));
          })
        : baseModeAndStoreProducts;

    map.set('הכל', pool.length);
    for (const p of pool) {
      map.set(p.category, (map.get(p.category) ?? 0) + 1);
    }
    return map;
  }, [baseModeAndStoreProducts, selectedMaterials]);

  const materialCounts = useMemo(() => {
    const map = new Map<MaterialFamilyId, number>();
    const pool =
      selectedCategory !== 'הכל'
        ? baseModeAndStoreProducts.filter((p) => p.category === selectedCategory)
        : baseModeAndStoreProducts;

    for (const fam of MATERIAL_FAMILIES) {
      map.set(fam.id, 0);
    }
    for (const p of pool) {
      const fams = getProductMaterialFamilies(p.material);
      for (const f of fams) {
        map.set(f, (map.get(f) ?? 0) + 1);
      }
    }
    return map;
  }, [baseModeAndStoreProducts, selectedCategory]);

  const filteredProducts = useMemo(() => {
    const list = baseModeAndStoreProducts.filter((p) => {
      if (selectedCategory !== 'הכל' && p.category !== selectedCategory) return false;
      if (selectedMaterials.length > 0) {
        const fams = getProductMaterialFamilies(p.material);
        if (!selectedMaterials.some((m) => fams.includes(m))) return false;
      }
      return true;
    });

    if (sortBy === 'price_asc') return [...list].sort((a, b) => a.price - b.price);
    if (sortBy === 'price_desc') return [...list].sort((a, b) => b.price - a.price);
    if (sortBy === 'category_asc') {
      return [...list].sort(
        (a, b) => a.category.localeCompare(b.category, 'he') || a.price - b.price
      );
    }
    if (sortBy === 'material_asc') {
      return [...list].sort(
        (a, b) => a.material.localeCompare(b.material, 'he') || a.price - b.price
      );
    }
    if (sortBy === 'fast_delivery') return [...list].sort((a, b) => a.leadTimeDays - b.leadTimeDays);
    return list;
  }, [baseModeAndStoreProducts, selectedCategory, selectedMaterials, sortBy]);

  const hasPriceFilter = minPriceFilter > 0 || (maxPriceFilter > 0 && maxPriceFilter < catalogMaxPrice);

  const activeFilterCount =
    (selectedStoreCategory !== 'הכל' ? 1 : 0) +
    (selectedStoreId !== 'all' ? 1 : 0) +
    (selectedCategory !== 'הכל' ? 1 : 0) +
    selectedMaterials.length +
    (inStockOnly ? 1 : 0) +
    (ikeaOnly ? 1 : 0) +
    (hasPriceFilter ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0);

  function resetAllFilters() {
    setSelectedStoreCategory('הכל');
    setSelectedStoreId('all');
    setSelectedCategory('הכל');
    setSelectedMaterials([]);
    setSearchQuery('');
    setInStockOnly(false);
    setIkeaOnly(false);
    setMinPriceFilter(0);
    setMaxPriceFilter(0);
    setSortBy('featured');
  }

  async function handleConfirmPurchase(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProduct) return;
    if (!authUser) {
      setActiveProduct(null);
      onRequestLogin();
      return;
    }
    setSubmitting(true);
    setToast(null);
    try {
      if (isResidentSelectOnly && onSubmitSelectionRequest) {
        await onSubmitSelectionRequest({
          apartmentId: activeApartment.id,
          changeType: `בחירת מוצר · ${activeProduct.category}`,
          title: `בחירת ${activeProduct.name} (${orderQty} ${activeProduct.unit})`,
          description: `בקשת בחירה מאת הדייר מחנות ${activeProduct.storeName} עבור ${orderRoom} (ממתין לאישור קבלן).`,
          storeName: activeProduct.storeName,
          estimatedCost: activeProduct.price * orderQty,
        });
        setToast({
          type: 'ok',
          text: `הבחירה "${activeProduct.name}" נשלחה לאישור הקבלן עבור ${activeApartment.title}.`,
        });
      } else {
        await onOrderProduct(activeProduct.id, orderQty, orderRoom);
        setToast({
          type: 'ok',
          text: isGuestShopper
            ? `ההזמנה "${activeProduct.name}" (${orderQty} ${activeProduct.unit}) נקלטה ישירות מהקניון הווירטואלי!`
            : `הפריט "${activeProduct.name}" (${orderQty} ${activeProduct.unit}) הוזמן עבור ${activeApartment.title} ועודכן במלאי הבית.`,
        });
      }
      setActiveProduct(null);
    } catch (err) {
      setToast({
        type: 'err',
        text: err instanceof Error ? err.message : 'שגיאה בביצוע ההזמנה.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleFav(product: Product) {
    if (!authUser) {
      onRequestLogin();
      return;
    }
    setTogglingId(product.id);
    try {
      await onToggleFavorite('product', product.id);
      setPerfRefreshSignal((n) => n + 1);
    } catch (err) {
      setToast({
        type: 'err',
        text: err instanceof Error ? err.message : 'שגיאה בעדכון ה-Ideabook.',
      });
    } finally {
      setTogglingId(null);
    }
  }

  async function handleSupplierAddProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!onCreateProduct || !authUser?.storeId) return;
    setSubmitting(true);
    setToast(null);
    try {
      await onCreateProduct({
        storeId: authUser.storeId,
        name: newProdName,
        category: newProdCategory,
        price: newProdPrice,
        unit: newProdUnit,
        stock: newProdStock,
        dimensions: newProdDimensions,
        material: newProdMaterial,
        description: newProdDesc,
        externalUrl: newProdExternalUrl.trim() || undefined,
      });
      setToast({
        type: 'ok',
        text: `המוצר "${newProdName}" נוסף בהצלחה לקטלוג ${authUser.storeName ?? 'החנות'}.`,
      });
      setNewProdName('');
      setNewProdDesc('');
      setNewProdExternalUrl('');
      setShowAddProductForm(false);
      setPerfRefreshSignal((n) => n + 1);
    } catch (err) {
      setToast({ type: 'err', text: err instanceof Error ? err.message : 'שגיאה בהוספת מוצר.' });
    } finally {
      setSubmitting(false);
    }
  }

  const activePinFavorited = activePinProduct
    ? favorites.some((f) => f.kind === 'product' && f.itemId === activePinProduct.id)
    : false;

  return (
    <section id="mall-stores" className="border-t border-[#E4E3DF] bg-white py-10 sm:py-16">
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6">
        {/* Houzz Editorial Storefront Header */}
        <div className="flex flex-col justify-between gap-5 border-b border-[#EAE9E5] pb-5 sm:gap-6 sm:pb-7 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <div className="text-xs font-semibold tracking-wide text-[#1E6B4F]">
              חנות העיצוב וההשראה · {stores.length} מותגים, חנויות ורשתות מאומתות
            </div>
            <h2 className="mt-1.5 font-display text-2xl font-medium text-[#222222] text-balance sm:text-[2.15rem]">
              קניון החנויות וההשראה לבית
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#595959]">
              גלו מוצרים לפי מחלקות וחדרים, קנו ישירות מתוך צילומי השראה מתויגים, שמרו פריטים ל-Ideabook או גררו רהיטי IKEA לתוכנית החדר.
            </p>
          </div>

          <div className="flex w-full flex-col flex-wrap gap-2.5 sm:flex-row lg:w-auto lg:justify-end">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B6B6B]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="חפשו ריהוט, איקאה, מטבח, חומר או מק״ט..."
                className="w-full rounded-lg border border-[#D4D4D0] bg-[#FAF9F7] py-2.5 pr-10 pl-3 text-sm text-[#222222] outline-none transition-colors focus:border-[#1E6B4F] focus:bg-white"
              />
            </div>

            <div className="relative flex items-center">
              <ArrowUpDown className="pointer-events-none absolute right-3 h-3.5 w-3.5 text-[#595959]" />
              <select
                aria-label="מיון מוצרים"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="w-full rounded-lg border border-[#D4D4D0] bg-white py-2.5 pr-8 pl-3 text-xs font-medium text-[#222222] outline-none focus:border-[#1E6B4F] sm:w-48"
              >
                <option value="featured">מיון: מומלץ</option>
                <option value="price_asc">מחיר: מהנמוך לגבוה</option>
                <option value="price_desc">מחיר: מהגבוה לנמוך</option>
                <option value="category_asc">לפי קטגוריה (א׳–ת׳)</option>
                <option value="material_asc">לפי סוג חומר (א׳–ת׳)</option>
                <option value="fast_delivery">אספקה המהירה ביותר</option>
              </select>
            </div>

            {onImportRealProduct && (
              <button
                type="button"
                onClick={() => setShowRealStoreImporter(true)}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#1E6B4F] bg-[#EEF7F3] px-3.5 py-2.5 text-xs font-semibold text-[#1E6B4F] whitespace-nowrap transition-colors hover:bg-[#1E6B4F] hover:text-white"
              >
                <Globe className="h-3.5 w-3.5" />
                <span>ייבוא פריטים אמיתיים (Google)</span>
              </button>
            )}

            {onImportSupplierCatalog && (
              <button
                type="button"
                onClick={() => setShowSupplierUploader(true)}
                className="btn-secondary shrink-0 px-3.5 py-2.5 text-xs whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5 text-[#1E6B4F]" />
                <span>ספקים · טעינת קובץ סחורה</span>
              </button>
            )}
          </div>
        </div>

        {/* Houzz "Shop by Department" Visual Gallery Strip */}
        <div className="mt-8">
          <div className="mb-4 flex items-center justify-between gap-4">
            <h3 className="text-base font-semibold text-[#222222]">קנו לפי מחלקה וחלל</h3>
            {selectedStoreCategory !== 'הכל' && (
              <button
                type="button"
                onClick={() => handleSelectStoreCategory('הכל')}
                className="text-xs font-medium text-[#1E6B4F] underline underline-offset-4 hover:text-[#154E3A]"
              >
                הצג את כל 6 המחלקות ({stores.length} חנויות)
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {HOUZZ_DEPARTMENTS.map((dept) => {
              const isSelected = selectedStoreCategory === dept.category;
              const count = storeCategoryCounts.get(dept.category) ?? 0;
              return (
                <button
                  key={dept.category}
                  type="button"
                  onClick={() => {
                    handleSelectStoreCategory(isSelected ? 'הכל' : dept.category);
                    setSelectedStoreId('all');
                  }}
                  className={`group flex flex-col overflow-hidden rounded-xl border text-right transition-all duration-200 ${
                    isSelected
                      ? 'border-[#1E6B4F] bg-[#F3F8F5] ring-2 ring-[#1E6B4F]/25'
                      : 'border-[#E6E5E0] bg-white hover:-translate-y-0.5 hover:border-[#C5C4BE] hover:shadow-sm'
                  }`}
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#F3F2EE]">
                    <img
                      src={dept.imageUrl}
                      alt={dept.shortTitle}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.05]"
                    />
                  </div>
                  <div className="p-3">
                    <div className="truncate text-xs font-semibold text-[#222222] group-hover:text-[#1E6B4F]">
                      {dept.shortTitle}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-[#666666]">
                      {count} חנויות · {dept.subtitle}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Houzz Signature Interactive "Shop the Photo" (Ideabook Hotspot Showcase) */}
        <div className="mt-8 overflow-hidden rounded-2xl border border-[#E5E4DF] bg-[#F8F8F6] sm:mt-10">
          <div className="flex flex-col justify-between gap-3 border-b border-[#E5E4DF] bg-white px-4 py-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:px-6 sm:py-4">
            <div>
              <div className="text-xs font-semibold text-[#1E6B4F]">השראה חיה · Shop the Photo</div>
              <h3 className="mt-0.5 text-base font-semibold text-[#222222] sm:text-lg">{activeScene.title}</h3>
              <p className="mt-0.5 text-xs text-[#595959]">{activeScene.subtitle}</p>
            </div>
            <div className="grid w-full grid-cols-2 rounded-lg border border-[#DCDCD7] bg-[#F5F5F2] p-1 sm:inline-flex sm:w-auto">
              {SHOP_THE_ROOM_SCENES.map((scene) => (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => {
                    setActiveSceneId(scene.id);
                    setActivePinId(scene.pins[0].id);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    activeSceneId === scene.id
                      ? 'bg-[#222222] text-white'
                      : 'text-[#555555] hover:text-[#222222]'
                  }`}
                >
                  {scene.id === 'scandi_living' ? 'סלון סקנדינבי' : 'פינת אוכל ותאורה'}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
            {/* Interactive Tagged Photo (8 cols) */}
            <div className="relative min-h-[260px] overflow-hidden bg-[#EAE9E4] sm:min-h-[300px] lg:col-span-8">
              <img
                src={activeScene.imageUrl}
                alt={activeScene.title}
                referrerPolicy="no-referrer"
                className="h-full max-h-[430px] w-full object-cover"
              />
              {activeScene.pins.map((pin, idx) => {
                const isSelectedPin = activePin.id === pin.id;
                return (
                  <button
                    key={pin.id}
                    type="button"
                    onClick={() => setActivePinId(pin.id)}
                    style={{ left: `${pin.xPct}%`, top: `${pin.yPct}%` }}
                    aria-label={`צפה במוצר: ${pin.label}`}
                    className={`absolute flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 text-xs font-bold shadow-md transition-transform sm:h-8 sm:w-8 ${
                      isSelectedPin
                        ? 'scale-115 border-white bg-[#1E6B4F] text-white ring-4 ring-[#1E6B4F]/30'
                        : 'border-white bg-[#222222]/85 text-white hover:scale-110 hover:bg-[#1E6B4F]'
                    }`}
                  >
                    <span className="font-mono-nums">{idx + 1}</span>
                  </button>
                );
              })}
              <div className="pointer-events-none absolute inset-x-3 bottom-3 rounded-md bg-black/65 px-3 py-1.5 text-[11px] text-white backdrop-blur-xs sm:inset-x-auto sm:right-4">
                <Tag className="ml-1 inline h-3 w-3" />
                לחצו על תגיות המספרים בצילום לצפייה במוצר האמיתי מהקניון
              </div>
            </div>

            {/* Active Tagged Product Panel (4 cols) */}
            <div className="flex flex-col justify-between border-t border-[#E5E4DF] bg-white p-4 sm:p-6 lg:col-span-4 lg:border-t-0 lg:border-r">
              {activePinProduct ? (
                <>
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-[#595959]">
                      <span className="font-semibold text-[#1E6B4F]">
                        פריט מתויג · {activePin.label}
                      </span>
                      <span className="font-mono-nums">{activePinProduct.sku}</span>
                    </div>

                    <h4 className="mt-2 font-display text-xl font-medium text-[#222222]">
                      {activePinProduct.name}
                    </h4>

                    <div className="mt-1 text-xs text-[#595959]">
                      {activePinProduct.storeName} · {activePinProduct.category}
                    </div>

                    <div className="mt-3 font-mono-nums text-2xl font-bold text-[#222222]">
                      ₪{activePinProduct.price.toLocaleString('he-IL')}
                      <span className="mr-1.5 text-xs font-normal text-[#666666]">
                        / {activePinProduct.unit}
                      </span>
                    </div>

                    <p className="mt-3 text-xs leading-relaxed text-[#555555]">
                      {activePinProduct.description}
                    </p>

                    <div className="mt-4 space-y-1.5 border-t border-[#EFEFEA] pt-3 text-xs text-[#444444]">
                      <div className="flex items-center justify-between">
                        <span className="text-[#666666]">מידות</span>
                        <span className="font-mono-nums font-medium">{activePinProduct.dimensions}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#666666]">חומר וגימור</span>
                        <span className="font-medium">{activePinProduct.material}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#666666]">זמינות</span>
                        <span className="font-medium text-[#1E6B4F]">
                          {activePinProduct.stock > 0
                            ? `${activePinProduct.stock} במלאי · ${activePinProduct.leadTimeDays} ימי אספקה`
                            : 'אזל זמנית'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 space-y-2 border-t border-[#EFEFEA] pt-4">
                    <div className="flex items-center gap-2">
                      {!isResidentViewOnly && activePinProduct.stock > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveProduct(activePinProduct);
                            setOrderQty(activePinProduct.unit === 'מ"ר' ? 20 : 1);
                            setToast(null);
                          }}
                          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1E6B4F] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#17553E]"
                        >
                          <ShoppingBag className="h-3.5 w-3.5" />
                          <span>
                            {isResidentSelectOnly
                              ? 'בחר לאישור קבלן'
                              : isGuestShopper
                                ? 'הזמן מהקניון'
                                : 'רכוש לדירה'}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={togglingId === activePinProduct.id}
                        onClick={() => handleToggleFav(activePinProduct)}
                        className={`flex items-center justify-center gap-1.5 rounded-lg border px-3.5 py-2.5 text-xs font-medium transition-colors ${
                          activePinFavorited
                            ? 'border-[#1E6B4F] bg-[#EEF7F3] text-[#1E6B4F]'
                            : 'border-[#D4D4D0] bg-white text-[#222222] hover:border-[#1E6B4F]'
                        }`}
                      >
                        <Heart className={`h-3.5 w-3.5 ${activePinFavorited ? 'fill-[#1E6B4F]' : ''}`} />
                        <span>{activePinFavorited ? 'ב-Ideabook' : 'שמור'}</span>
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-1 text-xs">
                      {onSendProductToPlanner && (
                        <button
                          type="button"
                          onClick={() => onSendProductToPlanner(activePinProduct)}
                          className="inline-flex items-center gap-1 font-medium text-[#1E6B4F] hover:underline"
                        >
                          <Move className="h-3.5 w-3.5" />
                          <span>העבר למתכנן החדר</span>
                        </button>
                      )}
                      {activePinProduct.externalUrl && (
                        <a
                          href={activePinProduct.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-[#555555] hover:text-[#1E6B4F] hover:underline"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>{activePinProduct.storeId === 'store-ikea' ? 'צפה באתר IKEA' : 'אתר החנות'}</span>
                        </a>
                      )}
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>

        {/* Supplier Portal Toolbar (Preserved for Suppliers & Store Owners) */}
        {isSupplier && authUser && (
          <div className="mt-8 rounded-xl border border-[#CFE0D8] bg-[#F7FBF9] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE9E3] pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1E6B4F] text-white">
                  <StoreIcon className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-[#222222]">
                    אזור ניהול ספק (Houzz Pro) · {authUser.storeName ?? authUser.companyName ?? authUser.name}
                  </div>
                  <div className="text-xs text-[#595959]">
                    {authUser.profession ?? 'בעל חנות בקניון'} ·{' '}
                    {authUser.storeId
                      ? `${supplierOwnedProducts.length} מוצרים פעילים בחנותך`
                      : 'פרופיל בעל מקצוע פעיל בקניון'}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onImportRealProduct && (
                  <button
                    type="button"
                    onClick={() => setShowRealStoreImporter(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E6B4F] bg-[#EEF7F3] px-3.5 py-2 text-xs font-semibold text-[#1E6B4F] transition-colors hover:bg-[#1E6B4F] hover:text-white"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    <span>ייבוא פריט אמיתי מ-Google</span>
                  </button>
                )}
                {authUser.storeId && onImportSupplierCatalog && (
                  <button
                    type="button"
                    onClick={() => setShowSupplierUploader(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E6B4F] bg-white px-4 py-2 text-xs font-semibold text-[#1E6B4F] transition-colors hover:bg-[#EDF5F1]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>העלאת קובץ סחורה (CSV / JSON)</span>
                  </button>
                )}
                {authUser.storeId && onCreateProduct && (
                  <button
                    type="button"
                    onClick={() => {
                      setSupplierPortalTab('inventory');
                      setShowAddProductForm((v) => !v);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E6B4F] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#16533D]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{showAddProductForm && supplierPortalTab === 'inventory' ? 'סגור טופס מוצר' : 'הוסף מוצר בודד'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Supplier Portal Sub-Navigation: Inventory Performance vs. Catalog Management */}
            {authUser.storeId && onFetchInventoryPerformance && (
              <div className="mt-4 flex flex-wrap items-center gap-2 border-b border-[#DCE9E3] pb-3">
                <button
                  type="button"
                  onClick={() => setSupplierPortalTab('performance')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                    supplierPortalTab === 'performance'
                      ? 'bg-[#1E6B4F] text-white'
                      : 'border border-[#D5E3DC] bg-white text-[#2F4F41] hover:border-[#1E6B4F]'
                  }`}
                >
                  <BarChart3 className="h-3.5 w-3.5" />
                  <span>ביצועי מלאי וביקוש (Wishlist ומתכנן)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSupplierPortalTab('inventory');
                    setSupplierBatchMode(false);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                    supplierPortalTab === 'inventory' && !supplierBatchMode
                      ? 'bg-[#1E6B4F] text-white'
                      : 'border border-[#D5E3DC] bg-white text-[#2F4F41] hover:border-[#1E6B4F]'
                  }`}
                >
                  <Package className="h-3.5 w-3.5" />
                  <span>ניהול מוצרים, מחירים ומלאי ({supplierOwnedProducts.length})</span>
                </button>
                {onBatchUpdateProducts && (
                  <button
                    type="button"
                    onClick={() => {
                      setSupplierPortalTab('inventory');
                      setSupplierBatchMode(true);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                      supplierPortalTab === 'inventory' && supplierBatchMode
                        ? 'bg-[#1E6B4F] text-white'
                        : 'border border-[#D5E3DC] bg-white text-[#2F4F41] hover:border-[#1E6B4F]'
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>עריכה קבוצתית (מחיר / מלאי)</span>
                  </button>
                )}
              </div>
            )}

            {supplierPortalTab === 'performance' && authUser.storeId && onFetchInventoryPerformance ? (
              <SupplierPerformanceDashboard
                authUser={authUser}
                stores={stores}
                fetchPerformance={onFetchInventoryPerformance}
                refreshSignal={perfRefreshSignal + performanceRefreshSignal}
                onQuickRestock={
                  onUpdateProduct
                    ? async (productId, nextStock) => {
                        await onUpdateProduct(productId, { stock: nextStock });
                      }
                    : undefined
                }
              />
            ) : (
              <>
            {showAddProductForm && authUser.storeId && (
              <form onSubmit={handleSupplierAddProduct} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs text-[#595959]">שם המוצר</label>
                  <input
                    type="text"
                    required
                    value={newProdName}
                    onChange={(e) => setNewProdName(e.target.value)}
                    placeholder="לדוגמה: שולחן צד טרוורטין"
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs outline-none focus:border-[#1E6B4F]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#595959]">קטגוריה</label>
                  <select
                    value={newProdCategory}
                    onChange={(e) => setNewProdCategory(e.target.value)}
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs outline-none focus:border-[#1E6B4F]"
                  >
                    {PRODUCT_CATEGORIES.filter((c) => c !== 'הכל').map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs text-[#595959]">מחיר (₪)</label>
                    <input
                      type="number"
                      min={10}
                      required
                      value={newProdPrice}
                      onChange={(e) => setNewProdPrice(Number(e.target.value) || 0)}
                      className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-2 font-mono-nums text-xs outline-none focus:border-[#1E6B4F]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#595959]">מלאי</label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={newProdStock}
                      onChange={(e) => setNewProdStock(Number(e.target.value) || 0)}
                      className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-2 font-mono-nums text-xs outline-none focus:border-[#1E6B4F]"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#595959]">מידות (ס״מ)</label>
                  <input
                    type="text"
                    value={newProdDimensions}
                    onChange={(e) => setNewProdDimensions(e.target.value)}
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs outline-none focus:border-[#1E6B4F]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#595959]">חומר גימור</label>
                  <input
                    type="text"
                    value={newProdMaterial}
                    onChange={(e) => setNewProdMaterial(e.target.value)}
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs outline-none focus:border-[#1E6B4F]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#595959]">יחידת מידה</label>
                  <input
                    type="text"
                    value={newProdUnit}
                    onChange={(e) => setNewProdUnit(e.target.value)}
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs outline-none focus:border-[#1E6B4F]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs text-[#595959]">תיאור קצר</label>
                  <input
                    type="text"
                    value={newProdDesc}
                    onChange={(e) => setNewProdDesc(e.target.value)}
                    placeholder="יתרונות, עמידות וזמני אספקה..."
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs outline-none focus:border-[#1E6B4F]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#595959]">קישור חיצוני למוצר (אופציונלי)</label>
                  <input
                    type="url"
                    dir="ltr"
                    value={newProdExternalUrl}
                    onChange={(e) => setNewProdExternalUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs outline-none focus:border-[#1E6B4F]"
                  />
                </div>
                <div className="flex items-center gap-2 sm:col-span-3">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-[#1E6B4F] px-4 py-2 text-xs font-medium text-white hover:bg-[#16533D]"
                  >
                    {submitting ? 'שומר...' : 'פרסם מוצר בחנות'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddProductForm(false)}
                    className="btn-secondary px-4 py-2 text-xs"
                  >
                    ביטול
                  </button>
                </div>
              </form>
            )}

            {onUpdateProduct && onBatchUpdateProducts && (
              <SupplierInventoryManager
                products={supplierOwnedProducts}
                batchMode={supplierBatchMode}
                onBatchModeChange={setSupplierBatchMode}
                onUpdateProduct={onUpdateProduct}
                onBatchUpdateProducts={onBatchUpdateProducts}
                onNotify={setToast}
                onCatalogMutated={() => setPerfRefreshSignal((n) => n + 1)}
              />
            )}
              </>
            )}
          </div>
        )}

        {/* Contractor Mall-Wide Inventory Performance Toggle & Panel */}
        {isContractor && authUser && onFetchInventoryPerformance && (
          <div className="mt-8 rounded-xl border border-[#E2E1DC] bg-[#FAF9F7] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1E6B4F] text-white">
                  <BarChart3 className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-[#222222]">
                    מדדי ביצועי מלאי וביקוש דיירים (מבט קבלן / מנהל קניון)
                  </div>
                  <div className="text-xs text-[#595959]">
                    צפה באילו פריטים נבחרים הכי הרבה ב-Wishlist ובמתכנן החדר החכם בכל חנויות הקניון
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowContractorPerf((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E6B4F] bg-white px-4 py-2 text-xs font-semibold text-[#1E6B4F] transition-colors hover:bg-[#EEF7F3]"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                <span>{showContractorPerf ? 'הסתר דשבורד ביצועים' : 'פתח דשבורד ביצועי מלאי'}</span>
              </button>
            </div>

            {showContractorPerf && (
              <SupplierPerformanceDashboard
                authUser={authUser}
                stores={stores}
                fetchPerformance={onFetchInventoryPerformance}
                refreshSignal={perfRefreshSignal + performanceRefreshSignal}
                onQuickRestock={
                  onUpdateProduct
                    ? async (productId, nextStock) => {
                        await onUpdateProduct(productId, { stock: nextStock });
                      }
                    : undefined
                }
              />
            )}
          </div>
        )}

        {/* Resident Access Notice when contractor restricted purchasing */}
        {(isResidentSelectOnly || isResidentViewOnly) && (
          <div className="mt-6 flex items-center gap-2.5 rounded-xl border border-[#DFC7A0] bg-[#FDF7ED] px-4 py-3 text-xs text-[#7C3B0B]">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              {isResidentViewOnly
                ? `הקבלן הגדיר כעת הרשאת צפייה בלבד עבור ${activeApartment.title}. ניתן לעיין בקטלוג ולתכנן חדרים ללא ביצוע הזמנה.`
                : `הקבלן הגדיר הרשאת בחירת מוצרים לאישור בלבד עבור ${activeApartment.title} — לחיצה על מוצר תשלח אותו כבקשת בחירה לאישור הקבלן.`}
            </span>
          </div>
        )}

        {toast && (
          <div
            className={`mt-6 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
              toast.type === 'ok'
                ? 'border-[#8AB89E] bg-[#EEF6F1] text-[#1E4D36]'
                : 'border-[#E5A99C] bg-[#FFF4F1] text-[#9A3412]'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{toast.text}</span>
          </div>
        )}

        {/* Houzz Two-Column Marketplace: Faceted Filter Sidebar (3 cols) + Editorial Product Grid (9 cols) */}
        <div className="mt-10 grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          {/* Mobile Filter Trigger */}
          <div className="flex items-center justify-between lg:hidden">
            <button
              type="button"
              onClick={() => setShowMobileFilters((v) => !v)}
              className="btn-secondary px-4 py-2 text-xs"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>סינון חנויות ומוצרים {activeFilterCount > 0 ? `(${activeFilterCount})` : ''}</span>
            </button>
            <span className="font-mono-nums text-xs text-[#595959]">
              {filteredProducts.length} מוצרים
            </span>
          </div>

          {/* Right-side (RTL) Houzz Faceted Filter Sidebar */}
          <aside
            className={`${
              showMobileFilters ? 'block' : 'hidden'
            } space-y-6 rounded-2xl border border-[#E6E5E0] bg-[#FAF9F7] p-4 sm:p-5 lg:sticky lg:top-20 lg:col-span-3 lg:block`}
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#E5E4DF] pb-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#222222]">
                <SlidersHorizontal className="h-4 w-4 text-[#1E6B4F]" />
                <span>סינון קטלוג</span>
              </div>
              <div className="flex items-center gap-2">
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="text-xs font-medium text-[#1E6B4F] hover:underline"
                  >
                    נקה הכל ({activeFilterCount})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowMobileFilters(false)}
                  aria-label="סגור פאנל סינון"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DCDAD3] bg-white text-[#595959] hover:text-[#222222] lg:hidden"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Product Category Facet with Live Counts */}
            <div>
              <div className="mb-2 text-xs font-semibold text-[#222222]">קטגוריית מוצר</div>
              <div className="space-y-1">
                {PRODUCT_CATEGORIES.map((cat) => {
                  const count = categoryCounts.get(cat) ?? 0;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-right text-xs transition-colors ${
                        selectedCategory === cat
                          ? 'bg-[#1E6B4F] font-medium text-white'
                          : 'text-[#444444] hover:bg-[#EEEDE8] hover:text-[#222222]'
                      }`}
                    >
                      <span>{cat}</span>
                      <span
                        className={`font-mono-nums text-[11px] ${
                          selectedCategory === cat ? 'text-white/85' : 'text-[#737373]'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Price Range Presets + Custom Min/Max Inputs & Slider */}
            <div className="border-t border-[#E5E4DF] pt-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#222222]">טווח מחירים</span>
                {hasPriceFilter && (
                  <button
                    type="button"
                    onClick={() => applyPricePreset(0, 0)}
                    className="text-[11px] font-medium text-[#1E6B4F] hover:underline"
                  >
                    אפס מחיר
                  </button>
                )}
              </div>

              {/* Quick Price Range Presets */}
              <div className="mt-2.5 grid grid-cols-1 gap-1">
                {PRICE_RANGE_PRESETS.map((preset) => {
                  const active = activePricePresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPricePreset(preset.min, preset.max)}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-right text-xs transition-colors ${
                        active
                          ? 'bg-[#1E6B4F] font-medium text-white'
                          : 'text-[#444444] hover:bg-[#EEEDE8] hover:text-[#222222]'
                      }`}
                    >
                      <span className="font-mono-nums">{preset.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Custom Min / Max Inputs */}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[10px] font-medium text-[#666666]">ממחיר (₪)</label>
                  <input
                    type="number"
                    min={0}
                    max={catalogMaxPrice}
                    step={250}
                    value={minPriceFilter || ''}
                    placeholder="0"
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      setMinPriceFilter(val);
                    }}
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 font-mono-nums text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-medium text-[#666666]">עד מחיר (₪)</label>
                  <input
                    type="number"
                    min={0}
                    max={catalogMaxPrice}
                    step={250}
                    value={maxPriceFilter || ''}
                    placeholder={String(catalogMaxPrice)}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      setMaxPriceFilter(val);
                    }}
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 font-mono-nums text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                  />
                </div>
              </div>

              <input
                type="range"
                aria-label="תקרת מחיר מרבית"
                min={500}
                max={catalogMaxPrice}
                step={250}
                value={activeMaxPrice}
                onChange={(e) => setMaxPriceFilter(Number(e.target.value))}
                className="mt-2.5 w-full accent-[#1E6B4F]"
              />
              <div className="mt-1 flex justify-between font-mono-nums text-[10px] text-[#777777]">
                <span>₪{minPriceFilter.toLocaleString('he-IL')}</span>
                <span>עד ₪{activeMaxPrice.toLocaleString('he-IL')}</span>
              </div>
            </div>

            {/* Material Type Multi-Select Facet */}
            <div className="border-t border-[#E5E4DF] pt-4">
              <div className="mb-2.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-[#222222]">סוג חומר וגימור</span>
                {selectedMaterials.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedMaterials([])}
                    className="text-[11px] font-medium text-[#1E6B4F] hover:underline"
                  >
                    נקה ({selectedMaterials.length})
                  </button>
                )}
              </div>
              <div className="space-y-1.5">
                {MATERIAL_FAMILIES.map((fam) => {
                  const isChecked = selectedMaterials.includes(fam.id);
                  const count = materialCounts.get(fam.id) ?? 0;
                  return (
                    <label
                      key={fam.id}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                        isChecked
                          ? 'border-[#1E6B4F] bg-[#EDF5F1] text-[#1E6B4F] font-medium'
                          : 'border-transparent text-[#333333] hover:bg-[#EEEDE8]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleMaterialFilter(fam.id)}
                          className="h-3.5 w-3.5 shrink-0 rounded border-[#CCCCCC] accent-[#1E6B4F]"
                        />
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-xs border border-black/15"
                          style={{ backgroundColor: fam.swatchHex }}
                          aria-hidden="true"
                        />
                        <span className="truncate">{fam.label}</span>
                      </span>
                      <span className="font-mono-nums text-[11px] text-[#737373]">{count}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Availability & IKEA Toggles */}
            <div className="space-y-2.5 border-t border-[#E5E4DF] pt-4">
              <div className="text-xs font-semibold text-[#222222]">זמינות ומותגים מהירים</div>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#333333]">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)}
                  className="h-4 w-4 rounded border-[#CCCCCC] accent-[#1E6B4F]"
                />
                <span>במלאי מיידי בלבד</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#333333]">
                <input
                  type="checkbox"
                  checked={ikeaOnly}
                  onChange={(e) => setIkeaOnly(e.target.checked)}
                  className="h-4 w-4 rounded border-[#CCCCCC] accent-[#1E6B4F]"
                />
                <span>פריטי IKEA ישראל בלבד</span>
              </label>
            </div>

            {/* Verified Stores Directory Filter */}
            <div className="border-t border-[#E5E4DF] pt-4">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-[#222222]">חנויות ומותגים ({visibleStores.length})</span>
              </div>
              <div className="max-h-[280px] space-y-1 overflow-y-auto pl-1">
                <button
                  type="button"
                  onClick={() => setSelectedStoreId('all')}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-right text-xs transition-colors ${
                    selectedStoreId === 'all'
                      ? 'bg-[#222222] font-medium text-white'
                      : 'text-[#444444] hover:bg-[#EEEDE8]'
                  }`}
                >
                  <span>כל החנויות במחלקה</span>
                  <span className="font-mono-nums text-[10px] opacity-80">{visibleStores.length}</span>
                </button>
                {visibleStores.map((store) => (
                  <button
                    key={store.id}
                    type="button"
                    onClick={() => setSelectedStoreId(store.id)}
                    className={`flex w-full flex-col rounded-lg px-2.5 py-1.5 text-right text-xs transition-colors ${
                      selectedStoreId === store.id
                        ? 'bg-[#1E6B4F] text-white'
                        : 'text-[#333333] hover:bg-[#EEEDE8]'
                    }`}
                  >
                    <span className="truncate font-medium">{store.name}</span>
                    <span
                      className={`truncate text-[10px] ${
                        selectedStoreId === store.id ? 'text-white/80' : 'text-[#737373]'
                      }`}
                    >
                      {store.category}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </aside>

          {/* Main Houzz Product Gallery Column (9 cols) */}
          <div className="lg:col-span-9">
            {/* Active Store Showroom Header Card */}
            {activeStore && (
              <div className="mb-6 flex flex-col justify-between gap-4 rounded-xl border border-[#DFDFDA] bg-[#FAF9F7] p-5 sm:flex-row sm:items-center">
                <div>
                  <div className="text-xs font-semibold text-[#1E6B4F]">
                    אולם תצוגה מאומת · {activeStore.category}
                  </div>
                  <h3 className="mt-0.5 font-display text-xl font-medium text-[#222222]">
                    {activeStore.name}
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#595959]">
                    <span>{activeStore.specialty}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3" />
                      {activeStore.floorZone}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>מעצבת מלווה: {activeStore.leadDesigner}</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#555555]">{activeStore.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedStoreId('all')}
                  className="btn-secondary shrink-0 px-3 py-1.5 text-xs whitespace-nowrap"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>חזור לכל החנויות</span>
                </button>
              </div>
            )}

            {/* Results Counter, Quick Sort & Interactive Active-Filter Bar */}
            <div className="mb-5 space-y-3 border-b border-[#EAE9E5] pb-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#595959]">
                <div>
                  מציג <strong className="font-mono-nums text-[#222222]">{filteredProducts.length}</strong> פריטים
                  {selectedStoreCategory !== 'הכל' && ` במחלקת ${selectedStoreCategory}`}
                  {activeStore && ` · ${activeStore.name}`}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[#737373]">מיון מהיר:</span>
                    <select
                      aria-label="מיון מהיר של מוצרים"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortOption)}
                      className="rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1 text-xs font-medium text-[#222222] outline-none focus:border-[#1E6B4F]"
                    >
                      <option value="featured">מומלץ</option>
                      <option value="price_asc">מחיר: מהנמוך לגבוה</option>
                      <option value="price_desc">מחיר: מהגבוה לנמוך</option>
                      <option value="category_asc">קטגוריה (א׳–ת׳)</option>
                      <option value="material_asc">סוג חומר (א׳–ת׳)</option>
                      <option value="fast_delivery">אספקה מהירה</option>
                    </select>
                  </div>
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="font-medium text-[#1E6B4F] hover:underline"
                    >
                      איפוס הכל ({activeFilterCount})
                    </button>
                  )}
                </div>
              </div>

              {activeFilterCount > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {selectedCategory !== 'הכל' && (
                    <button
                      type="button"
                      onClick={() => setSelectedCategory('הכל')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6DFD3] bg-[#EDF5F1] px-2.5 py-1 text-[11px] font-medium text-[#1E6B4F] transition-colors hover:bg-[#DFEFE7]"
                    >
                      <span>קטגוריה: {selectedCategory}</span>
                      <X className="h-3 w-3" />
                    </button>
                  )}
                  {hasPriceFilter && (
                    <button
                      type="button"
                      onClick={() => applyPricePreset(0, 0)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6DFD3] bg-[#EDF5F1] px-2.5 py-1 font-mono-nums text-[11px] font-medium text-[#1E6B4F] transition-colors hover:bg-[#DFEFE7]"
                    >
                      <span>
                        מחיר: ₪{minPriceFilter.toLocaleString('he-IL')} – ₪
                        {(maxPriceFilter > 0 ? maxPriceFilter : catalogMaxPrice).toLocaleString('he-IL')}
                      </span>
                      <X className="h-3 w-3" />
                    </button>
                  )}
                  {selectedMaterials.map((matId) => {
                    const fam = MATERIAL_FAMILIES.find((f) => f.id === matId);
                    if (!fam) return null;
                    return (
                      <button
                        key={matId}
                        type="button"
                        onClick={() => toggleMaterialFilter(matId)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6DFD3] bg-[#EDF5F1] px-2.5 py-1 text-[11px] font-medium text-[#1E6B4F] transition-colors hover:bg-[#DFEFE7]"
                      >
                        <span>חומר: {fam.label}</span>
                        <X className="h-3 w-3" />
                      </button>
                    );
                  })}
                  {inStockOnly && (
                    <button
                      type="button"
                      onClick={() => setInStockOnly(false)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-[#FAF9F7] px-2.5 py-1 text-[11px] font-medium text-[#333333] hover:border-[#1E6B4F]"
                    >
                      <span>במלאי מיידי</span>
                      <X className="h-3 w-3" />
                    </button>
                  )}
                  {ikeaOnly && (
                    <button
                      type="button"
                      onClick={() => setIkeaOnly(false)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-[#FAF9F7] px-2.5 py-1 text-[11px] font-medium text-[#333333] hover:border-[#1E6B4F]"
                    >
                      <span>IKEA בלבד</span>
                      <X className="h-3 w-3" />
                    </button>
                  )}
                  {searchQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-[#FAF9F7] px-2.5 py-1 text-[11px] font-medium text-[#333333] hover:border-[#1E6B4F]"
                    >
                      <span>חיפוש: "{searchQuery.trim()}"</span>
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Uniform 3-Column Houzz Editorial Product Grid */}
            {filteredProducts.length === 0 ? (
              <div className="rounded-xl border border-[#E5E4DF] bg-[#FAF9F7] p-12 text-center">
                <p className="text-sm font-medium text-[#222222]">
                  לא נמצאו פריטים התואמים לסינון הנוכחי.
                </p>
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="btn-secondary mt-3 px-4 py-2 text-xs"
                >
                  איפוס כל הסינונים
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {filteredProducts.map((product) => {
                  const isFavorited = favorites.some(
                    (f) => f.kind === 'product' && f.itemId === product.id
                  );
                  const catSurface = CATEGORY_SWATCH_BG[product.category] ?? '#F3F2EE';
                  const cmpMeta = product.comparisonGroup
                    ? comparisonIndex.get(product.comparisonGroup)
                    : undefined;

                  return (
                    <article
                      key={product.id}
                      className="group flex flex-col overflow-hidden rounded-xl border border-[#E6E5E0] bg-white transition-all duration-200 hover:-translate-y-0.5 hover:border-[#C8C7C1] hover:shadow-md"
                    >
                      {/* Clean Houzz Studio Visual Area (4:3) */}
                      <div className="relative aspect-[4/3] w-full overflow-hidden border-b border-[#EFEFEA] bg-[#F7F6F3]">
                        {product.imageUrl ? (
                          <img
                            src={product.imageUrl}
                            alt={product.name}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                          />
                        ) : (
                          <div
                            className="flex h-full w-full flex-col justify-between p-5"
                            style={{
                              background: `linear-gradient(145deg, ${catSurface} 0%, #FFFFFF 58%, ${product.colorHex}2E 100%)`,
                            }}
                          >
                            <div className="flex items-center justify-between text-[11px] text-[#666666]">
                              <span className="font-mono-nums">{product.sku}</span>
                              <span>{product.dimensions}</span>
                            </div>
                            <div className="my-auto flex items-center justify-center">
                              <div className="relative flex h-24 w-36 items-center justify-center rounded-lg border border-[#DAD8D1] bg-white/95 shadow-2xs transition-transform duration-300 group-hover:scale-[1.03]">
                                <div
                                  className="h-14 w-24 rounded border border-black/10"
                                  style={{ backgroundColor: product.colorHex }}
                                />
                                <span className="absolute -bottom-5 max-w-[165px] truncate text-[11px] text-[#555555]">
                                  {product.material}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center justify-between text-[11px] text-[#666666]">
                              <span className="truncate">{product.storeName}</span>
                              <span className="inline-flex shrink-0 items-center gap-1">
                                <span
                                  className="inline-block h-2.5 w-2.5 rounded-xs border border-black/15"
                                  style={{ backgroundColor: product.colorHex }}
                                />
                                גוון
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Houzz "Save to Ideabook" Heart Button */}
                        <button
                          type="button"
                          disabled={togglingId === product.id}
                          onClick={() => handleToggleFav(product)}
                          aria-label={
                            isFavorited
                              ? `הסר את ${product.name} מה-Ideabook`
                              : `שמור את ${product.name} ל-Ideabook`
                          }
                          className={`absolute top-3 left-3 inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium shadow-xs transition-colors ${
                            isFavorited
                              ? 'border-[#1E6B4F] bg-[#1E6B4F] text-white'
                              : 'border-[#DCDCD7] bg-white/95 text-[#222222] hover:border-[#1E6B4F] hover:text-[#1E6B4F]'
                          }`}
                        >
                          <Heart className={`h-3.5 w-3.5 ${isFavorited ? 'fill-white' : ''}`} />
                          <span>{isFavorited ? 'נשמר' : 'שמור'}</span>
                        </button>
                      </div>

                      {/* Clean Houzz Editorial Metadata & Actions */}
                      <div className="flex flex-1 flex-col p-4">
                        <div className="flex items-center gap-1.5 text-[11px] text-[#666666]">
                          <span className="truncate font-medium text-[#1E6B4F]">{product.storeName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="shrink-0">{product.category}</span>
                        </div>

                        <h3 className="mt-1 line-clamp-2 text-[15px] font-semibold leading-snug text-[#222222]">
                          {product.name}
                        </h3>

                        <div className="mt-1 text-xs text-[#666666]">
                          {product.dimensions} · {product.material}
                        </div>

                        {product.tags && product.tags.length > 0 && (
                          <div className="mt-1 truncate text-[11px] text-[#7A7972]">
                            {product.tags.slice(0, 4).join(' · ')}
                          </div>
                        )}

                        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#595959]">
                          {product.description}
                        </p>

                        {/* Quick Utility Links: Comparison / IKEA / Planner */}
                        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                          {cmpMeta && cmpMeta.count > 1 && product.comparisonGroup && (
                            <button
                              type="button"
                              onClick={() => handleJumpToComparison(product.comparisonGroup!)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E6B4F] hover:underline"
                            >
                              <Scale className="h-3 w-3" />
                              <span>
                                השווה ({cmpMeta.count} ספקים · מ-₪{cmpMeta.minPrice.toLocaleString('he-IL')})
                              </span>
                            </button>
                          )}

                          {product.externalUrl && (
                            <a
                              href={product.externalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E6B4F] hover:underline"
                            >
                              <ExternalLink className="h-3 w-3" />
                              <span>{product.storeId === 'store-ikea' ? 'צפה באתר IKEA' : 'דף מוצר'}</span>
                            </a>
                          )}

                          {onSendProductToPlanner && (
                            <button
                              type="button"
                              onClick={() => onSendProductToPlanner(product)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#8C3D0A] hover:underline"
                            >
                              <Move className="h-3 w-3" />
                              <span>צפה במתכנן החדר</span>
                            </button>
                          )}
                        </div>

                        {/* Stock & Lead Time */}
                        <div className="mt-auto flex items-center justify-between border-t border-[#F0EFEA] pt-3 text-[11px] text-[#595959]">
                          <span>
                            {product.stock > 0 ? (
                              <strong className="font-mono-nums font-medium text-[#1E6B4F]">
                                במלאי ({product.stock} {product.unit})
                              </strong>
                            ) : (
                              <strong className="font-medium text-[#9A3412]">אזל זמנית</strong>
                            )}
                          </span>
                          <span>אספקה: {product.leadTimeDays} ימים</span>
                        </div>

                        {/* Price & Primary CTA Baseline */}
                        <div className="mt-3 flex items-center justify-between gap-2 pt-1">
                          <div>
                            <span className="font-mono-nums text-lg font-bold text-[#222222]">
                              ₪{product.price.toLocaleString('he-IL')}
                            </span>
                            <span className="mr-1 text-[11px] text-[#666666]">/ {product.unit}</span>
                          </div>

                          {product.stock === 0 ? (
                            <button
                              type="button"
                              disabled={togglingId === product.id}
                              onClick={() => handleToggleFav(product)}
                              className="btn-warm px-3 py-2 text-xs whitespace-nowrap"
                            >
                              <Heart className={`h-3.5 w-3.5 ${isFavorited ? 'fill-[#B45309]' : ''}`} />
                              <span>{isFavorited ? 'במעקב' : 'התרע'}</span>
                            </button>
                          ) : isResidentViewOnly ? (
                            <button
                              type="button"
                              disabled
                              className="btn-secondary px-3 py-2 text-xs whitespace-nowrap opacity-60"
                            >
                              <Lock className="h-3.5 w-3.5" />
                              <span>צפייה בלבד</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveProduct(product);
                                setOrderQty(product.unit === 'מ"ר' ? 20 : 1);
                                setToast(null);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E6B4F] px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#16543E]"
                            >
                              {isResidentSelectOnly ? (
                                <>
                                  <Send className="h-3.5 w-3.5" />
                                  <span>בחר לאישור</span>
                                </>
                              ) : (
                                <>
                                  <ShoppingBag className="h-3.5 w-3.5" />
                                  <span>{isGuestShopper ? 'הזמן עכשיו' : 'רכוש לדירה'}</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Integrated Supplier Price Comparison Engine */}
        <div className="mt-12">
          <PriceComparisonTool
            products={products}
            stores={stores}
            projectMode={projectMode}
            activeApartment={activeApartment}
            focusedGroupId={focusedComparisonGroup}
            onClearFocus={() => setFocusedComparisonGroup(null)}
            onBuyOffer={(offer, suggestedQty) => {
              setActiveProduct(offer);
              setOrderQty(suggestedQty);
              setToast(null);
            }}
          />
        </div>
      </div>

      {/* Purchase / Selection Dialog */}
      {activeProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="אישור רכישה מהקניון"
        >
          <form
            onSubmit={handleConfirmPurchase}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#DFDFDA] bg-white p-4 shadow-2xl sm:p-6"
          >
            <h3 className="font-display text-xl font-medium text-[#222222]">
              {isResidentSelectOnly
                ? 'שליחת בחירת מוצר לאישור הקבלן'
                : isGuestShopper
                  ? 'הזמנה ישירה מהקניון הווירטואלי'
                  : 'הזמנה ועדכון מלאי הבית'}
            </h3>
            <p className="mt-1 text-xs text-[#595959]">
              {activeProduct.name} · {activeProduct.storeName}
            </p>

            <div className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">
                    כמות ({activeProduct.unit})
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, activeProduct.stock)}
                    value={orderQty}
                    onChange={(e) => setOrderQty(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full rounded-lg border border-[#D4D4D0] px-3 py-2 font-mono-nums text-sm outline-none focus:border-[#1E6B4F]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">חדר יעד</label>
                  <select
                    value={orderRoom}
                    onChange={(e) => setOrderRoom(e.target.value)}
                    className="w-full rounded-lg border border-[#D4D4D0] bg-white px-3 py-2 text-sm outline-none focus:border-[#1E6B4F]"
                  >
                    <option value="סלון">סלון</option>
                    <option value="מטבח">מטבח</option>
                    <option value="חדר שינה ראשי">חדר שינה ראשי</option>
                    <option value="חדר רחצה">חדר רחצה</option>
                    <option value="כל הבית">כל הבית</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-[#E5E4DF] bg-[#FAF9F7] px-4 py-3 text-sm">
                <span className="text-[#595959]">סה״כ להזמנה:</span>
                <strong className="font-mono-nums text-lg text-[#1E6B4F]">
                  ₪{(activeProduct.price * orderQty).toLocaleString('he-IL')}
                </strong>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setActiveProduct(null)}
                className="btn-secondary px-4 py-2 text-xs"
              >
                ביטול
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-[#1E6B4F] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#16533D]"
              >
                {submitting
                  ? 'מעבד...'
                  : isResidentSelectOnly
                    ? 'שלח בקשת בחירה לקבלן'
                    : 'אשר הזמנה'}
              </button>
            </div>
          </form>
        </div>
      )}

      {onImportSupplierCatalog && (
        <SupplierCatalogUploader
          isOpen={showSupplierUploader}
          onClose={() => setShowSupplierUploader(false)}
          authUser={authUser}
          stores={stores}
          existingProducts={products}
          onRequestLogin={onRequestLogin}
          onImportItems={async (payload) => {
            const res = await onImportSupplierCatalog(payload);
            setPerfRefreshSignal((n) => n + 1);
            const summaryParts = [
              res.createdCount > 0 ? `נוספו ${res.createdCount} פריטים חדשים` : null,
              res.updatedCount > 0 ? `עודכנו ${res.updatedCount} פריטים` : null,
              res.outOfStockMarkedCount && res.outOfStockMarkedCount > 0
                ? `${res.outOfStockMarkedCount} פריטים סומנו כאזל מהמלאי`
                : null,
              res.notificationsCreated && res.notificationsCreated > 0
                ? `נשלחו ${res.notificationsCreated} התראות לדיירים`
                : null,
            ].filter(Boolean);
            setToast({
              type: 'ok',
              text:
                summaryParts.length > 0
                  ? `סנכרון ${res.storeName} הושלם: ${summaryParts.join(' · ')}.`
                  : `המלאי של ${res.storeName} מסונכרן (${res.totalInStore} פריטים).`,
            });
            return res;
          }}
        />
      )}

      {onImportRealProduct && (
        <RealStoreProductImporter
          isOpen={showRealStoreImporter}
          onClose={() => setShowRealStoreImporter(false)}
          authUser={authUser}
          stores={stores}
          onRequestLogin={onRequestLogin}
          onImportRealProduct={async (payload) => {
            const res = await onImportRealProduct(payload);
            setPerfRefreshSignal((n) => n + 1);
            setToast({
              type: 'ok',
              text: `הפריט האמיתי "${res.product.name}" נוסף בהצלחה אל ${res.store.name}${res.createdStore ? ' (נפתחה חנות חדשה בקניון)' : ''}.`,
            });
            return res;
          }}
        />
      )}
    </section>
  );
};
