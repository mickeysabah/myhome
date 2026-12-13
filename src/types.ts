export type ProjectMode = 'contractor' | 'renovation';
export type UserRole = 'resident' | 'contractor' | 'supplier' | 'guest_shopper';
export type ResidentAccessMode = 'purchase_and_select' | 'select_only' | 'view_only';

export type StoreCategory =
  | 'ריהוט וחדרי שינה'
  | 'מטבחים ונגרות'
  | 'ריצוף וחיפוי'
  | 'תאורה'
  | 'דלתות וחלונות'
  | 'רשתות וכל-בו לבית';

export type RoomType = 'living' | 'kitchen' | 'bedroom' | 'bathroom';
export type LightingPreset = 'morning_east' | 'noon_south' | 'sunset_west' | 'warm_evening';

export type InventoryStatus = 'installed' | 'in_transit' | 'ordered' | 'pending_approval';
export type ChangeStatus = 'pending' | 'approved' | 'revision_requested' | 'rejected';
export type ProcurementStatus = 'not_ordered' | 'ordered_from_store' | 'delivered_to_site' | 'installed';

export type DesignStyleAttribute =
  | 'modern_minimalist'
  | 'bohemian'
  | 'industrial'
  | 'scandinavian'
  | 'mediterranean'
  | 'warm_contemporary';

export type PalettePreference =
  | 'warm_neutrals'
  | 'airy_light'
  | 'earthy_organic'
  | 'monochrome_contrast';

export type MaterialPreference =
  | 'natural_oak'
  | 'travertine_stone'
  | 'linen_boucle'
  | 'smoked_metal'
  | 'terrazzo_microcement';

export interface DesignProfile {
  styles: DesignStyleAttribute[];
  palettePreference?: PalettePreference;
  preferredMaterials: MaterialPreference[];
  preferredRoomType?: RoomType;
  preferredLighting?: LightingPreset;
  notes?: string;
  updatedAt: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  apartmentId?: string;
  companyName?: string;
  storeId?: string;
  storeName?: string;
  profession?: string;
  designProfile?: DesignProfile;
}

export interface Store {
  id: string;
  name: string;
  category: StoreCategory;
  specialty: string;
  floorZone: string;
  leadDesigner: string;
  description: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  storeId: string;
  storeName: string;
  category: string;
  tags?: string[];
  price: number;
  unit: string;
  stock: number;
  leadTimeDays: number;
  dimensions: string;
  material: string;
  colorHex: string;
  suitableFor: ProjectMode[];
  imageUrl?: string;
  externalUrl?: string;
  description: string;
  comparisonGroup?: string;
  comparisonLabel?: string;
}

export interface DesignSetItem {
  productId: string;
  productName: string;
  storeName: string;
  quantity: number;
  unitPrice: number;
}

export interface DesignSet {
  id: string;
  name: string;
  subtitle: string;
  styleLabel: string;
  totalPrice: number;
  imageUrl: string;
  suitableFor: ProjectMode[];
  roomFocus: string;
  wallColorHex: string;
  floorMaterial: string;
  items: DesignSetItem[];
}

export interface Apartment {
  id: string;
  title: string;
  projectName: string;
  type: ProjectMode;
  residentName: string;
  contractorName: string;
  budgetLimit: number;
  cutoffDate: string;
  areaSqm: number;
  roomsCount: number;
  residentAccessMode?: ResidentAccessMode;
  assignedBuyerEmail?: string;
  floorPlanImageUrl?: string;
  floorPlanFileName?: string;
  floorPlanNotes?: string;
}

export interface GuestOrder {
  id: string;
  userId: string;
  customerName: string;
  room: string;
  itemName: string;
  storeName: string;
  quantity: number;
  totalPrice: number;
  createdAt: string;
}

export interface JsonImportSummary {
  importedStores: number;
  importedProducts: number;
  importedSets: number;
  importedApartments: number;
  importedInventory: number;
  skipped: number;
  message: string;
}

export interface HomeInventoryItem {
  id: string;
  apartmentId: string;
  room: string;
  productId: string;
  productName: string;
  sku: string;
  storeName: string;
  category: string;
  quantity: number;
  unitPrice: number;
  status: InventoryStatus;
  updatedAt: string;
}

export interface TenantChangeRequest {
  id: string;
  apartmentId: string;
  apartmentTitle: string;
  residentName: string;
  changeType: string;
  title: string;
  description: string;
  storeName: string;
  estimatedCost: number;
  status: ChangeStatus;
  procurementStatus: ProcurementStatus;
  contractorNote: string;
  visualizationId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ArchitecturalOpening {
  type: 'window' | 'door';
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  frameMaterial: string;
}

export interface StructuralLine {
  label: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface LightingAnalysis {
  naturalLightSourceX: number;
  naturalLightSourceY: number;
  beamAngleDeg: number;
  kelvinTemp: number;
  shadowDirectionHebrew: string;
  recommendationHebrew: string;
}

export interface RecommendedMaterials {
  wallColorHex: string;
  wallFinishHebrew: string;
  floorColorHex: string;
  floorPattern: 'stone' | 'wood' | 'terrazzo' | 'concrete';
  floorMaterialHebrew: string;
  ceilingColorHex: string;
}

export interface FurniturePlacement {
  itemNameHebrew: string;
  category: 'sofa' | 'table' | 'chair' | 'lamp' | 'cabinet' | 'rug';
  x: number;
  y: number;
  width: number;
  height: number;
  noteHebrew: string;
}

export interface VisualizationResult {
  id: string;
  apartmentId?: string;
  title: string;
  sourceImageUrl?: string;
  projectMode: ProjectMode;
  roomType: RoomType;
  lightingPreset: LightingPreset;
  selectedSetId?: string;
  roomSummaryHebrew: string;
  structuralLines: StructuralLine[];
  preservedOpenings: ArchitecturalOpening[];
  lightingAnalysis: LightingAnalysis;
  recommendedMaterials: RecommendedMaterials;
  furniturePlacements: FurniturePlacement[];
  createdAt: string;
}

export type NotificationType = 'price_drop' | 'back_in_stock';

export interface FavoriteEntry {
  id: string;
  userId: string;
  apartmentId?: string;
  kind: 'product' | 'set';
  itemId: string;
  itemName: string;
  savedPrice: number;
  savedStock: number;
  createdAt: string;
}

export interface ResidentNotification {
  id: string;
  userId: string;
  apartmentId?: string;
  type: NotificationType;
  productId: string;
  productName: string;
  storeName: string;
  oldValue: number;
  newValue: number;
  setNames: string[];
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface StyleColorSwatch {
  hex: string;
  nameHebrew: string;
  roleHebrew: string;
  percentage: number;
}

export interface StyleSetRecommendation {
  setId: string;
  matchScore: number;
  architecturalMatchScore: number;
  paletteMatchScore: number;
  reasonHebrew: string;
  paletteHarmonyNoteHebrew: string;
  highlightedProductIds: string[];
}

export interface StyleProductRecommendation {
  productId: string;
  matchScore: number;
  matchedPaletteHex: string;
  reasonHebrew: string;
  placementTipHebrew: string;
}

export interface StyleMatchResult {
  detectedStyleHebrew: string;
  architecturalVibeHebrew: string;
  styleSummaryHebrew: string;
  architecturalElementsHebrew: string[];
  colorPalette: StyleColorSwatch[];
  recommendations: StyleSetRecommendation[];
  matchedProducts: StyleProductRecommendation[];
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface SearchGroundedInsight {
  summaryHebrew: string;
  highlights: string[];
  sources: GroundingSource[];
  searchQueries: string[];
  fetchedAt: string;
}

export interface RealStoreProductCandidate {
  tempId: string;
  name: string;
  storeName: string;
  category: 'ריהוט' | 'ריצוף וחיפוי' | 'מטבח ונגרות' | 'תאורה' | 'דלתות וחלונות';
  price: number;
  unit: string;
  dimensions: string;
  material: string;
  colorHex: string;
  sku: string;
  description: string;
  externalUrl?: string;
  sourceTitle?: string;
}

export interface RealStoreDiscoveryResult {
  items: RealStoreProductCandidate[];
  sources: GroundingSource[];
  searchQueries: string[];
  fetchedAt: string;
}

export type WallSide = 'north' | 'south' | 'east' | 'west';

export interface FloorPlanOpening {
  id: string;
  type: 'door' | 'window';
  wall: WallSide;
  offsetCm: number;
  widthCm: number;
  swingInside?: boolean;
  labelHebrew: string;
}

export interface FloorPlanArchitecturalStyle {
  styleKey: string;
  styleNameHebrew: string;
  styleNameEnglish: string;
  architecturalCuesHebrew: string;
  paletteHex: string[];
  recommendedMaterialsHebrew: string[];
}

export interface DesignSuggestionItem {
  productId: string;
  compatibilityScore: number;
  trendScore: number;
  wishlistCount: number;
  plannerCount: number;
  reasonHebrew: string;
  fitNoteHebrew: string;
}

export interface FloorPlanDesignSuggestionsResult {
  detectedStyle: FloorPlanArchitecturalStyle;
  suggestions: DesignSuggestionItem[];
  analyzedAt: string;
  sourceLabelHebrew: string;
}

export interface FloorPlanSpec {
  id: string;
  roomTitleHebrew: string;
  roomWidthCm: number;
  roomDepthCm: number;
  naturalLightWall: WallSide;
  scaleNoteHebrew: string;
  openings: FloorPlanOpening[];
  architecturalStyle?: FloorPlanArchitecturalStyle;
}

export interface FloorPlanPlacedItem {
  instanceId: string;
  productId: string;
  name: string;
  storeName: string;
  price: number;
  unit: string;
  widthCm: number;
  depthCm: number;
  xCm: number;
  yCm: number;
  rotationDeg: 0 | 90;
  colorHex: string;
  sku?: string;
  material?: string;
  dimensionsLabel?: string;
  qrLinked?: boolean;
  qrCodePayload?: string;
  qrSerialCode?: string;
  qrScannedAt?: string;
  qrVerifiedBy?: string;
}

export interface MeasuredWallSegment {
  id: string;
  labelHebrew: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  lengthCm: number;
  wallSide?: WallSide;
}

export interface MeasuredRoomRegion {
  id: string;
  nameHebrew: string;
  x: number;
  y: number;
  width: number;
  height: number;
  widthCm: number;
  depthCm: number;
  areaSqm: number;
}

export interface SmartMeasureResult {
  id: string;
  overallWidthCm: number;
  overallDepthCm: number;
  totalAreaSqm: number;
  calibrationNoteHebrew: string;
  walls: MeasuredWallSegment[];
  rooms: MeasuredRoomRegion[];
  detectedOpenings: FloorPlanOpening[];
}

export type ElectricalAnnotationKind = 'outlet' | 'switch' | 'lighting';

export interface FloorPlanAnnotation {
  id: string;
  apartmentId: string;
  kind: ElectricalAnnotationKind;
  subtype: string;
  label: string;
  xCm: number;
  yCm: number;
  heightCm: number;
  circuitCode?: string;
  updatedByName: string;
  updatedByRole: UserRole | 'guest';
  updatedAt: string;
}

export interface AnnotationPresenceUser {
  clientId: string;
  name: string;
  role: UserRole | 'guest';
  colorHex: string;
}

export type ProjectMilestoneCategory =
  | 'construction'
  | 'tenant_deadline'
  | 'delivery'
  | 'inspection'
  | 'handover';

export type ProjectMilestoneAudience = 'both' | 'resident' | 'contractor';

export type ProjectMilestoneStatus = 'scheduled' | 'in_progress' | 'completed' | 'delayed';

export interface ProjectMilestone {
  id: string;
  apartmentId: string;
  title: string;
  description: string;
  category: ProjectMilestoneCategory;
  audience: ProjectMilestoneAudience;
  status: ProjectMilestoneStatus;
  date: string; // YYYY-MM-DD
  startTime?: string; // HH:MM
  endTime?: string; // HH:MM
  location?: string;
  reminderHours: number;
  residentConfirmed?: boolean;
  createdByName: string;
  createdByRole: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface PlannerPlacementEvent {
  id: string;
  productId: string;
  storeId: string;
  apartmentId?: string;
  roomType: RoomType;
  source: 'drag_drop' | 'mall_send' | 'qr_scan';
  actorName?: string;
  createdAt: string;
}

export interface SupplierProductPerformance {
  productId: string;
  sku: string;
  name: string;
  storeId: string;
  storeName: string;
  category: string;
  material: string;
  price: number;
  unit: string;
  stock: number;
  leadTimeDays: number;
  wishlistCount: number;
  plannerCount: number;
  topRoomType: RoomType | null;
  ordersCount: number;
  orderedUnits: number;
  engagementScore: number;
  conversionRatePct: number;
  stockAlert: 'out_of_stock_demand' | 'low_stock_hot' | 'healthy';
  recommendedRestockUnits: number;
}

export interface InventoryPerformanceTrendPoint {
  dateKey: string;
  labelHebrew: string;
  wishlistAdds: number;
  plannerClicks: number;
  totalActions: number;
}

export interface InventoryPerformanceActivityItem {
  id: string;
  kind: 'wishlist' | 'planner';
  productId: string;
  productName: string;
  storeName: string;
  detailHebrew: string;
  createdAt: string;
}

export interface InventoryPerformanceReport {
  scopeStoreId: string;
  scopeStoreName: string;
  generatedAt: string;
  totalProducts: number;
  totalWishlistAdds: number;
  totalPlannerPlacements: number;
  totalOrderedUnits: number;
  stockAlertCount: number;
  roomBreakdown: Array<{ roomType: RoomType; labelHebrew: string; count: number }>;
  categoryBreakdown: Array<{
    category: string;
    wishlistCount: number;
    plannerCount: number;
    productCount: number;
  }>;
  activityTrend: InventoryPerformanceTrendPoint[];
  items: SupplierProductPerformance[];
  recentActivity: InventoryPerformanceActivityItem[];
}

export interface BatchProductUpdatePayload {
  productIds: string[];
  priceUpdate?: {
    mode: 'set' | 'percent' | 'delta';
    value: number;
  };
  stockUpdate?: {
    mode: 'set' | 'delta';
    value: number;
  };
}

export interface BatchProductUpdateResult {
  ok: boolean;
  updatedCount: number;
  notificationsCreated: number;
  updatedProducts: Product[];
}

export type SpatialBottleneckSeverity = 'critical' | 'warning' | 'optimal';

export type SpatialBottleneckCategory =
  | 'sofa_table'
  | 'walkway'
  | 'door_swing'
  | 'seating_pullout'
  | 'window_access'
  | 'zone_crowding';

export interface SpatialBottleneck {
  id: string;
  severity: SpatialBottleneckSeverity;
  category: SpatialBottleneckCategory;
  titleHebrew: string;
  measuredCm: number;
  recommendedMinCm: number;
  recommendedMaxCm?: number;
  guidelineRefHebrew: string;
  explanationHebrew: string;
  fixActionHebrew: string;
  involvedInstanceIds: string[];
  x1Cm: number;
  y1Cm: number;
  x2Cm: number;
  y2Cm: number;
  suggestedMove?: {
    instanceId: string;
    targetXCm: number;
    targetYCm: number;
  };
}

export interface SpatialTrafficPath {
  id: string;
  nameHebrew: string;
  status: 'clear' | 'constricted' | 'blocked';
  minWidthCm: number;
  recommendedWidthCm: number;
  noteHebrew: string;
  points: Array<{ xCm: number; yCm: number }>;
}

export interface SpatialAuditReport {
  overallScore: number;
  flowGradeHebrew: string;
  executiveSummaryHebrew: string;
  metrics: {
    primaryWalkwayMinCm: number;
    furnitureCoveragePct: number;
    circulationScore: number;
    ergonomicsScore: number;
    daylightAccessScore: number;
  };
  bottlenecks: SpatialBottleneck[];
  trafficPatterns: SpatialTrafficPath[];
  ergonomicWinsHebrew: string[];
  generatedAt: string;
}

export interface MallSnapshot {
  stores: Store[];
  products: Product[];
  designSets: DesignSet[];
  apartments: Apartment[];
  homeInventory: HomeInventoryItem[];
  changeRequests: TenantChangeRequest[];
  visualizations: VisualizationResult[];
  milestones: ProjectMilestone[];
}
