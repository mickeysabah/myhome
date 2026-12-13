import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Upload,
  RotateCw,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  GripVertical,
  Plus,
  Send,
  ShoppingBag,
  Zap,
  ToggleRight,
  Lightbulb,
  Eye,
  EyeOff,
  MousePointerClick,
  Wifi,
  WifiOff,
  X,
  Camera,
  ExternalLink,
  FileImage,
  QrCode,
  Activity,
} from 'lucide-react';
import { SmartMeasureTool } from './SmartMeasureTool';
import { AISpatialAuditor } from './AISpatialAuditor';
import { DesignSuggestionWidget } from './DesignSuggestionWidget';
import { AugmentedRealityPreviewModal } from './AugmentedRealityPreviewModal';
import { QrInventoryScannerModal, type QrLinkPayload } from './QrInventoryScannerModal';
import type {
  AnnotationPresenceUser,
  Apartment,
  AuthUser,
  ElectricalAnnotationKind,
  FloorPlanAnnotation,
  FloorPlanOpening,
  FloorPlanPlacedItem,
  FloorPlanSpec,
  Product,
  ProjectMode,
  RoomType,
  SpatialAuditReport,
  SpatialBottleneck,
  WallSide,
} from '../types';

interface SmartRoomPlannerProps {
  products: Product[];
  projectMode: ProjectMode;
  activeApartment: Apartment;
  remainingBudget: number;
  authUser: AuthUser | null;
  authToken?: string | null;
  onRequestLogin: () => void;
  onOrderProduct: (productId: string, quantity: number, room: string) => Promise<void>;
  onCreateChange: (payload: {
    apartmentId: string;
    changeType: string;
    title: string;
    description: string;
    storeName: string;
    estimatedCost: number;
  }) => Promise<void>;
  pendingProductToPlace?: Product | null;
  onClearPendingProduct?: () => void;
}

interface ElectricalPreset {
  subtype: string;
  kind: ElectricalAnnotationKind;
  label: string;
  shortLabel: string;
  defaultHeightCm: number;
  defaultCircuit: string;
  description: string;
}

const ELECTRICAL_PRESETS: ElectricalPreset[] = [
  {
    subtype: 'standard_outlet',
    kind: 'outlet',
    label: 'שקע כוח בודד',
    shortLabel: 'שקע כוח',
    defaultHeightCm: 30,
    defaultCircuit: 'C1',
    description: 'שקע שירות סטנדרטי · גובה 30 ס״מ',
  },
  {
    subtype: 'network_outlet',
    kind: 'outlet',
    label: 'שקע כפול + תקשורת TV',
    shortLabel: 'שקע כפול/TV',
    defaultHeightCm: 45,
    defaultCircuit: 'C2',
    description: 'שקע כוח כפול + רשת · גובה 45 ס״מ',
  },
  {
    subtype: 'waterproof_outlet',
    kind: 'outlet',
    label: 'שקע מוגן מים / אי מטבח',
    shortLabel: 'שקע אי/מוגן',
    defaultHeightCm: 95,
    defaultCircuit: 'C3',
    description: 'שקע מעל משטח עבודה · גובה 95 ס״מ',
  },
  {
    subtype: 'single_switch',
    kind: 'switch',
    label: 'מפסק תאורה ראשי',
    shortLabel: 'מפסק ראשי',
    defaultHeightCm: 110,
    defaultCircuit: 'L1',
    description: 'מפסק הדלקה בכניסה · גובה 110 ס״מ',
  },
  {
    subtype: 'dimmer_switch',
    kind: 'switch',
    label: 'מפסק מחליף / דימר',
    shortLabel: 'מפסק דימר',
    defaultHeightCm: 110,
    defaultCircuit: 'L2',
    description: 'עמעם תאורה דו-כיווני · גובה 110 ס״מ',
  },
  {
    subtype: 'ceiling_light',
    kind: 'lighting',
    label: 'נקודת מאור תקרה',
    shortLabel: 'מאור תקרה',
    defaultHeightCm: 265,
    defaultCircuit: 'L1',
    description: 'נקודת תאורה מרכזית · תקרה 265 ס״מ',
  },
  {
    subtype: 'wall_sconce',
    kind: 'lighting',
    label: 'גוף תאורת קיר / ספוט',
    shortLabel: 'תאורת קיר',
    defaultHeightCm: 210,
    defaultCircuit: 'L3',
    description: 'אפלייט או ספוט שקוע · גובה 210 ס״מ',
  },
];

const KIND_STYLE: Record<
  ElectricalAnnotationKind,
  {
    titleHe: string;
    stroke: string;
    bg: string;
    border: string;
    text: string;
    badgeBg: string;
  }
> = {
  outlet: {
    titleHe: 'שקע חשמל',
    stroke: '#B45309',
    bg: '#FEF6E7',
    border: '#D97706',
    text: '#92400E',
    badgeBg: '#FDE6C4',
  },
  switch: {
    titleHe: 'מפסק תאורה',
    stroke: '#1E6B4F',
    bg: '#EBF4F6',
    border: '#1E6B4F',
    text: '#1E6B4F',
    badgeBg: '#D5E7EB',
  },
  lighting: {
    titleHe: 'נקודת תאורה',
    stroke: '#2D6A4F',
    bg: '#ECF6F0',
    border: '#2D6A4F',
    text: '#1E4D36',
    badgeBg: '#CFE7D8',
  },
};

const DEFAULT_FLOOR_PLAN: FloorPlanSpec = {
  id: 'fp-default',
  roomTitleHebrew: 'תוכנית סלון ופינת אירוח בקנה מידה',
  roomWidthCm: 540,
  roomDepthCm: 440,
  naturalLightWall: 'north',
  scaleNoteHebrew: 'קנה מידה אדריכלי 1:50 · רשת עזר 50 ס״מ · שמירת מפתחי דלתות (90 ס״מ) וחלון (200 ס״מ).',
  openings: [
    {
      id: 'op-win-1',
      type: 'window',
      wall: 'north',
      offsetCm: 170,
      widthCm: 200,
      swingInside: false,
      labelHebrew: 'ויטרינה מרכזית (200 ס״מ)',
    },
    {
      id: 'op-door-1',
      type: 'door',
      wall: 'east',
      offsetCm: 40,
      widthCm: 90,
      swingInside: true,
      labelHebrew: 'דלת כניסה (90 ס״מ)',
    },
    {
      id: 'op-win-2',
      type: 'window',
      wall: 'west',
      offsetCm: 130,
      widthCm: 140,
      swingInside: false,
      labelHebrew: 'חלון מערבי (140 ס״מ)',
    },
  ],
};

const SAMPLE_PLAN_IMAGES = [
  {
    id: 'sp-sketch',
    label: 'סקיצה אדריכלית',
    path: '/src/assets/images/sketch_apartment_sample_1796038260211.jpg',
  },
  {
    id: 'sp-photo',
    label: 'צילום דירה ריקה',
    path: '/src/assets/images/photo_empty_renovation_1796038260910.jpg',
  },
];

function parseProductFootprintCm(dimensions: string, category: string): { widthCm: number; depthCm: number } {
  const nums = dimensions.match(/\d+/g)?.map(Number) ?? [];
  if (nums.length >= 2) {
    return {
      widthCm: Math.max(40, Math.min(420, nums[0])),
      depthCm: Math.max(40, Math.min(320, nums[1])),
    };
  }
  if (nums.length === 1) {
    const size = Math.max(40, Math.min(200, nums[0]));
    return { widthCm: size, depthCm: size };
  }
  if (category === 'תאורה') return { widthCm: 55, depthCm: 55 };
  return { widthCm: 140, depthCm: 80 };
}

interface CmRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function rectsOverlap(a: CmRect, b: CmRect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function pointInRect(px: number, py: number, r: CmRect): boolean {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

function getOpeningClearanceRect(op: FloorPlanOpening, roomW: number, roomD: number): CmRect {
  const depth = op.type === 'door' ? op.widthCm : 45;
  switch (op.wall) {
    case 'north':
      return { x: op.offsetCm, y: 0, w: op.widthCm, h: depth };
    case 'south':
      return { x: op.offsetCm, y: roomD - depth, w: op.widthCm, h: depth };
    case 'west':
      return { x: 0, y: op.offsetCm, w: depth, h: op.widthCm };
    case 'east':
      return { x: roomW - depth, y: op.offsetCm, w: depth, h: op.widthCm };
  }
}

function ElectricalSymbolSvg({ kind, stroke }: { kind: ElectricalAnnotationKind; stroke: string }) {
  if (kind === 'outlet') {
    return (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
        <path d="M5 17 A7 7 0 0 1 19 17" fill="none" stroke={stroke} strokeWidth="2.1" strokeLinecap="round" />
        <line x1="9" y1="6" x2="9" y2="11" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
        <line x1="15" y1="6" x2="15" y2="11" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
        <line x1="4" y1="17.5" x2="20" y2="17.5" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'switch') {
    return (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
        <circle cx="8" cy="16" r="3.2" fill="none" stroke={stroke} strokeWidth="2" />
        <line x1="10.2" y1="13.5" x2="17.5" y2="5.5" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
        <line x1="15" y1="5" x2="19.5" y2="9" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <circle cx="12" cy="12" r="5" fill="none" stroke={stroke} strokeWidth="2" />
      <line x1="8.5" y1="8.5" x2="15.5" y2="15.5" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
      <line x1="15.5" y1="8.5" x2="8.5" y2="15.5" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
      <line x1="12" y1="3" x2="12" y2="5.2" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
      <line x1="12" y1="18.8" x2="12" y2="21" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
      <line x1="3" y1="12" x2="5.2" y2="12" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
      <line x1="18.8" y1="12" x2="21" y2="12" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export const SmartRoomPlanner: React.FC<SmartRoomPlannerProps> = ({
  products,
  projectMode,
  activeApartment,
  remainingBudget,
  authUser,
  authToken = null,
  onRequestLogin,
  onOrderProduct,
  onCreateChange,
  pendingProductToPlace = null,
  onClearPendingProduct,
}) => {
  const [floorPlan, setFloorPlan] = useState<FloorPlanSpec>(DEFAULT_FLOOR_PLAN);
  const [placedItems, setPlacedItems] = useState<FloorPlanPlacedItem[]>([]);
  const [selectedInstanceId, setSelectedInstanceId] = useState<string | null>(null);
  const [catalogTab, setCatalogTab] = useState<'furniture' | 'electrical'>('furniture');
  const [paletteCategory, setPaletteCategory] = useState<string>('הכל');
  const [ikeaOnly, setIkeaOnly] = useState<boolean>(false);
  const [paletteSearch, setPaletteSearch] = useState<string>('');

  // Real-time Electrical Annotation Layer state
  const [annotations, setAnnotations] = useState<FloorPlanAnnotation[]>([]);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [showAnnotationLayer, setShowAnnotationLayer] = useState(true);
  const [armedPreset, setArmedPreset] = useState<ElectricalPreset | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [presenceUsers, setPresenceUsers] = useState<AnnotationPresenceUser[]>([]);

  // Image source & generation state
  const [sourceKind, setSourceKind] = useState<'sample' | 'upload'>('sample');
  const [samplePath, setSamplePath] = useState<string>(SAMPLE_PLAN_IMAGES[0].path);
  const [uploadedDataUrl, setUploadedDataUrl] = useState<string | null>(null);
  const [uploadedPlanName, setUploadedPlanName] = useState<string | null>(null);
  const [roomType, setRoomType] = useState<RoomType>('living');
  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [submittingAction, setSubmittingAction] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [arModalOpen, setArModalOpen] = useState(false);
  const [arInitialProductId, setArInitialProductId] = useState<string | null>(null);
  const [qrScannerOpen, setQrScannerOpen] = useState(false);

  // AI Spatial Auditor overlay state
  const [spatialAuditReport, setSpatialAuditReport] = useState<SpatialAuditReport | null>(null);
  const [showSpatialOverlay, setShowSpatialOverlay] = useState<boolean>(true);
  const [selectedBottleneckId, setSelectedBottleneckId] = useState<string | null>(null);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeDragAnnIdRef = useRef<string | null>(null);
  const lastAnnEmitAtRef = useRef<number>(0);

  const dragStateRef = useRef<{
    instanceId: string;
    startClientX: number;
    startClientY: number;
    origXCm: number;
    origYCm: number;
    effW: number;
    effH: number;
  } | null>(null);

  const annDragStateRef = useRef<{
    annotationId: string;
    startClientX: number;
    startClientY: number;
    origXCm: number;
    origYCm: number;
  } | null>(null);

  const ikeaCount = useMemo(
    () =>
      products.filter(
        (p) =>
          p.storeId === 'store-ikea' &&
          p.suitableFor.includes(projectMode) &&
          (p.category === 'ריהוט' || p.category === 'מטבח ונגרות' || p.category === 'תאורה')
      ).length,
    [products, projectMode]
  );

  const placeableProducts = useMemo(() => {
    const q = paletteSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (!p.suitableFor.includes(projectMode)) return false;
      if (p.category !== 'ריהוט' && p.category !== 'מטבח ונגרות' && p.category !== 'תאורה') return false;
      if (ikeaOnly && p.storeId !== 'store-ikea') return false;
      if (paletteCategory !== 'הכל' && p.category !== paletteCategory) return false;
      if (q) {
        const hay = `${p.name} ${p.storeName} ${p.sku} ${p.dimensions}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, projectMode, paletteCategory, ikeaOnly, paletteSearch]);

  // Real-time WebSocket connection & initial REST fallback per activeApartment.id
  useEffect(() => {
    let unmounted = false;
    const aptId = activeApartment.id;
    const displayName = authUser?.name ?? 'מתכנן אורח';
    const userRole = authUser?.role ?? 'guest';

    setSelectedAnnotationId(null);

    // Fetch initial annotations cleanly via REST immediately
    fetch(`/api/apartments/${encodeURIComponent(aptId)}/annotations`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!unmounted && data?.annotations) {
          setAnnotations(data.annotations);
        }
      })
      .catch(() => {
        // Ignore transient initial fetch failure; WS init will sync
      });

    function connectWs(attempt = 0) {
      if (unmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const qs = new URLSearchParams({
        apartmentId: aptId,
        name: displayName,
        role: userRole,
      });
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/annotations?${qs.toString()}`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!unmounted) setWsConnected(true);
      };

      ws.onmessage = (evt) => {
        if (unmounted) return;
        try {
          const msg = JSON.parse(evt.data as string) as {
            type?: string;
            annotations?: FloorPlanAnnotation[];
            annotation?: FloorPlanAnnotation;
            id?: string;
            presence?: AnnotationPresenceUser[];
          };

          if (msg.type === 'annotations:init') {
            if (Array.isArray(msg.annotations)) {
              setAnnotations(msg.annotations);
            }
            if (Array.isArray(msg.presence)) {
              setPresenceUsers(msg.presence);
            }
          } else if (msg.type === 'presence:update' && Array.isArray(msg.presence)) {
            setPresenceUsers(msg.presence);
          } else if (msg.type === 'annotation:created' && msg.annotation) {
            const incoming = msg.annotation;
            setAnnotations((prev) => {
              if (prev.some((a) => a.id === incoming.id)) return prev;
              return [...prev, incoming];
            });
          } else if (msg.type === 'annotation:updated' && msg.annotation) {
            const incoming = msg.annotation;
            if (activeDragAnnIdRef.current === incoming.id) return;
            setAnnotations((prev) =>
              prev.map((a) => (a.id === incoming.id ? { ...a, ...incoming } : a))
            );
          } else if (msg.type === 'annotation:deleted' && msg.id) {
            setAnnotations((prev) => prev.filter((a) => a.id !== msg.id));
            setSelectedAnnotationId((cur) => (cur === msg.id ? null : cur));
          }
        } catch {
          // Ignore malformed WS frames
        }
      };

      ws.onclose = () => {
        if (unmounted) return;
        setWsConnected(false);
        const delayMs = Math.min(5000, 600 * Math.pow(1.6, attempt));
        reconnectTimerRef.current = setTimeout(() => connectWs(attempt + 1), delayMs);
      };
    }

    connectWs(0);

    return () => {
      unmounted = true;
      setWsConnected(false);
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [activeApartment.id, authUser?.name, authUser?.role]);

  // Escape key exits armed click-to-place mode
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && armedPreset) {
        setArmedPreset(null);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [armedPreset]);

  const sendAnnotationPatch = useCallback(
    (patch: Partial<FloorPlanAnnotation> & { id: string }, persist: boolean) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'annotation:update', annotation: patch, persist }));
      } else if (persist) {
        void fetch(`/api/annotations/${encodeURIComponent(patch.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
      }
    },
    []
  );

  // Pointer-based smooth dragging of furniture items AND electrical annotation labels on the floor plan
  useEffect(() => {
    function handlePointerMove(e: PointerEvent) {
      const box = canvasRef.current?.getBoundingClientRect();
      if (!box || box.width === 0 || box.height === 0) return;

      // 1) Furniture dragging (10cm snap)
      const ds = dragStateRef.current;
      if (ds) {
        const dxPx = e.clientX - ds.startClientX;
        const dyPx = e.clientY - ds.startClientY;
        const dxCm = (dxPx / box.width) * floorPlan.roomWidthCm;
        const dyCm = (dyPx / box.height) * floorPlan.roomDepthCm;

        const snap = (val: number) => Math.round(val / 10) * 10;
        const nextX = Math.max(0, Math.min(floorPlan.roomWidthCm - ds.effW, snap(ds.origXCm + dxCm)));
        const nextY = Math.max(0, Math.min(floorPlan.roomDepthCm - ds.effH, snap(ds.origYCm + dyCm)));

        setPlacedItems((prev) =>
          prev.map((it) => (it.instanceId === ds.instanceId ? { ...it, xCm: nextX, yCm: nextY } : it))
        );
      }

      // 2) Electrical annotation label dragging (5cm snap + throttled real-time WS broadcast)
      const ads = annDragStateRef.current;
      if (ads) {
        const dxPx = e.clientX - ads.startClientX;
        const dyPx = e.clientY - ads.startClientY;
        const dxCm = (dxPx / box.width) * floorPlan.roomWidthCm;
        const dyCm = (dyPx / box.height) * floorPlan.roomDepthCm;

        const snap5 = (val: number) => Math.round(val / 5) * 5;
        const nextX = Math.max(10, Math.min(floorPlan.roomWidthCm - 10, snap5(ads.origXCm + dxCm)));
        const nextY = Math.max(10, Math.min(floorPlan.roomDepthCm - 10, snap5(ads.origYCm + dyCm)));

        setAnnotations((prev) =>
          prev.map((a) => (a.id === ads.annotationId ? { ...a, xCm: nextX, yCm: nextY } : a))
        );

        const now = Date.now();
        if (now - lastAnnEmitAtRef.current >= 45) {
          lastAnnEmitAtRef.current = now;
          sendAnnotationPatch({ id: ads.annotationId, xCm: nextX, yCm: nextY }, false);
        }
      }
    }

    function handlePointerUp() {
      dragStateRef.current = null;
      const ads = annDragStateRef.current;
      if (ads) {
        const finishedId = ads.annotationId;
        annDragStateRef.current = null;
        activeDragAnnIdRef.current = null;
        setAnnotations((prev) => {
          const finalAnn = prev.find((a) => a.id === finishedId);
          if (finalAnn) {
            sendAnnotationPatch(
              { id: finalAnn.id, xCm: finalAnn.xCm, yCm: finalAnn.yCm },
              true
            );
          }
          return prev;
        });
      }
    }

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [floorPlan.roomWidthCm, floorPlan.roomDepthCm, sendAnnotationPatch]);

  function addAnnotationAtCoords(preset: ElectricalPreset, rawXCm?: number, rawYCm?: number) {
    const snap5 = (val: number) => Math.round(val / 5) * 5;
    const defaultX = Math.round(floorPlan.roomWidthCm / 2);
    const defaultY = Math.round(floorPlan.roomDepthCm / 2);

    const xCm = Math.max(15, Math.min(floorPlan.roomWidthCm - 15, snap5(rawXCm ?? defaultX)));
    const yCm = Math.max(15, Math.min(floorPlan.roomDepthCm - 15, snap5(rawYCm ?? defaultY)));

    const newAnn: FloorPlanAnnotation = {
      id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      apartmentId: activeApartment.id,
      kind: preset.kind,
      subtype: preset.subtype,
      label: preset.label,
      xCm,
      yCm,
      heightCm: preset.defaultHeightCm,
      circuitCode: preset.defaultCircuit,
      updatedByName: authUser?.name ?? 'מתכנן אורח',
      updatedByRole: authUser?.role ?? 'guest',
      updatedAt: new Date().toISOString(),
    };

    // Optimistic add + server sync
    setShowAnnotationLayer(true);
    setAnnotations((prev) => [...prev, newAnn]);
    setSelectedAnnotationId(newAnn.id);
    setSelectedInstanceId(null);
    setFeedback(null);

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'annotation:create', annotation: newAnn }));
    } else {
      void fetch(`/api/apartments/${encodeURIComponent(activeApartment.id)}/annotations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newAnn),
      });
    }
  }

  function handleUpdateSelectedAnnotation(
    id: string,
    patch: Partial<Pick<FloorPlanAnnotation, 'label' | 'heightCm' | 'circuitCode' | 'xCm' | 'yCm'>>
  ) {
    setAnnotations((prev) =>
      prev.map((a) => (a.id === id ? { ...a, ...patch } : a))
    );
    sendAnnotationPatch({ id, ...patch }, true);
  }

  function handleDeleteAnnotation(id: string) {
    setAnnotations((prev) => prev.filter((a) => a.id !== id));
    if (selectedAnnotationId === id) setSelectedAnnotationId(null);

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'annotation:delete', id }));
    } else {
      void fetch(`/api/annotations/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }
  }

  function trackPlannerPlacement(productId: string, source: 'drag_drop' | 'mall_send' | 'qr_scan') {
    if (!productId || productId.startsWith('qr-custom-')) return;
    void fetch('/api/analytics/planner-placement', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId,
        apartmentId: activeApartment.id,
        roomType,
        source,
      }),
    }).catch(() => {});
  }

  function addProductAtCoords(
    product: Product,
    rawXCm?: number,
    rawYCm?: number,
    source: 'drag_drop' | 'mall_send' = 'drag_drop'
  ) {
    const fp = parseProductFootprintCm(product.dimensions, product.category);
    const widthCm = Math.min(fp.widthCm, floorPlan.roomWidthCm - 20);
    const depthCm = Math.min(fp.depthCm, floorPlan.roomDepthCm - 20);

    const snap = (val: number) => Math.round(val / 10) * 10;
    const defaultX = Math.round((floorPlan.roomWidthCm - widthCm) / 2);
    const defaultY = Math.round((floorPlan.roomDepthCm - depthCm) / 2);

    const xCm = Math.max(0, Math.min(floorPlan.roomWidthCm - widthCm, snap(rawXCm ?? defaultX)));
    const yCm = Math.max(0, Math.min(floorPlan.roomDepthCm - depthCm, snap(rawYCm ?? defaultY)));

    const instanceId = `fp-item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newItem: FloorPlanPlacedItem = {
      instanceId,
      productId: product.id,
      name: product.name,
      storeName: product.storeName,
      price: product.price,
      unit: product.unit,
      widthCm,
      depthCm,
      xCm,
      yCm,
      rotationDeg: 0,
      colorHex: product.colorHex,
      sku: product.sku,
      material: product.material,
      dimensionsLabel: product.dimensions,
    };

    setPlacedItems((prev) => [...prev, newItem]);
    setSelectedInstanceId(instanceId);
    setSelectedAnnotationId(null);
    setFeedback(null);
    trackPlannerPlacement(product.id, source);
  }

  function findClearQrPlacement(widthCm: number, depthCm: number): { xCm: number; yCm: number } {
    const roomW = floorPlan.roomWidthCm;
    const roomD = floorPlan.roomDepthCm;
    const maxX = Math.max(0, roomW - widthCm);
    const maxY = Math.max(0, roomD - depthCm);
    const centerX = Math.round(maxX / 2);
    const centerY = Math.round(maxY / 2);

    const doorRects = floorPlan.openings
      .filter((op) => op.type === 'door')
      .map((op) => {
        const r = op.widthCm;
        if (op.wall === 'north') return { x: op.offsetCm, y: 0, w: r, h: r };
        if (op.wall === 'south') return { x: op.offsetCm, y: roomD - r, w: r, h: r };
        if (op.wall === 'west') return { x: 0, y: op.offsetCm, w: r, h: r };
        return { x: roomW - r, y: op.offsetCm, w: r, h: r };
      });

    const overlapsRect = (
      ax: number,
      ay: number,
      aw: number,
      ah: number,
      bx: number,
      by: number,
      bw: number,
      bh: number,
      pad = 0
    ) => ax < bx + bw + pad && ax + aw + pad > bx && ay < by + bh + pad && ay + ah + pad > by;

    const existingRects = placedItems.map((it) => ({
      x: it.xCm,
      y: it.yCm,
      w: it.rotationDeg === 90 ? it.depthCm : it.widthCm,
      h: it.rotationDeg === 90 ? it.widthCm : it.depthCm,
    }));

    let best: { xCm: number; yCm: number; score: number } | null = null;
    const step = 20;
    for (let y = 10; y <= maxY; y += step) {
      for (let x = 10; x <= maxX; x += step) {
        const hitsDoor = doorRects.some((dr) => overlapsRect(x, y, widthCm, depthCm, dr.x, dr.y, dr.w, dr.h, 8));
        if (hitsDoor) continue;
        const hitsItem = existingRects.some((er) => overlapsRect(x, y, widthCm, depthCm, er.x, er.y, er.w, er.h, 15));
        if (hitsItem) continue;
        const dist = Math.hypot(x - centerX, y - centerY);
        if (!best || dist < best.score) {
          best = { xCm: x, yCm: y, score: dist };
        }
      }
    }

    if (best) return { xCm: best.xCm, yCm: best.yCm };
    const cascadeOffset = (placedItems.length % 5) * 20;
    return {
      xCm: Math.max(0, Math.min(maxX, centerX + cascadeOffset)),
      yCm: Math.max(0, Math.min(maxY, centerY + cascadeOffset)),
    };
  }

  async function handleQrLinkToFloorPlan(payload: QrLinkPayload): Promise<string> {
    const verifiedBy = authUser ? `${authUser.name}` : 'מתכנן אורח';
    const scannedAt = new Date().toISOString();
    let resultInstanceId = payload.targetInstanceId ?? '';

    if (payload.mode === 'link_existing' && payload.targetInstanceId) {
      setPlacedItems((prev) =>
        prev.map((it) => {
          if (it.instanceId !== payload.targetInstanceId) return it;
          const effW = it.rotationDeg === 90 ? payload.depthCm : payload.widthCm;
          const effH = it.rotationDeg === 90 ? payload.widthCm : payload.depthCm;
          return {
            ...it,
            productId: payload.product.id,
            name: payload.product.name,
            storeName: payload.product.storeName,
            price: payload.price >= 0 ? payload.price : payload.product.price || it.price,
            widthCm: payload.widthCm,
            depthCm: payload.depthCm,
            xCm: Math.max(0, Math.min(floorPlan.roomWidthCm - effW, it.xCm)),
            yCm: Math.max(0, Math.min(floorPlan.roomDepthCm - effH, it.yCm)),
            sku: payload.sku,
            material: payload.material,
            dimensionsLabel: payload.dimensionsLabel,
            qrLinked: true,
            qrCodePayload: payload.qrCodePayload,
            qrSerialCode: payload.qrSerialCode,
            qrScannedAt: scannedAt,
            qrVerifiedBy: verifiedBy,
          };
        })
      );
      setSelectedInstanceId(payload.targetInstanceId);
      setSelectedAnnotationId(null);
      resultInstanceId = payload.targetInstanceId;
    } else {
      const instanceId = `item-qr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const widthCm = Math.min(payload.widthCm, Math.max(40, floorPlan.roomWidthCm - 20));
      const depthCm = Math.min(payload.depthCm, Math.max(40, floorPlan.roomDepthCm - 20));
      const { xCm, yCm } = findClearQrPlacement(widthCm, depthCm);

      const newItem: FloorPlanPlacedItem = {
        instanceId,
        productId: payload.product.id,
        name: payload.product.name,
        storeName: payload.product.storeName,
        price: payload.price >= 0 ? payload.price : payload.product.price,
        unit: payload.product.unit,
        widthCm,
        depthCm,
        xCm,
        yCm,
        rotationDeg: 0,
        colorHex: payload.product.colorHex,
        sku: payload.sku,
        material: payload.material,
        dimensionsLabel: payload.dimensionsLabel,
        qrLinked: true,
        qrCodePayload: payload.qrCodePayload,
        qrSerialCode: payload.qrSerialCode,
        qrScannedAt: scannedAt,
        qrVerifiedBy: verifiedBy,
      };
      setPlacedItems((prev) => [...prev, newItem]);
      setSelectedInstanceId(instanceId);
      setSelectedAnnotationId(null);
      resultInstanceId = instanceId;
    }

    trackPlannerPlacement(payload.product.id, 'qr_scan');

    if (payload.alsoRegisterInventory && authUser && !payload.product.id.startsWith('qr-custom-')) {
      await onOrderProduct(payload.product.id, 1, floorPlan.roomTitleHebrew);
    }

    const finalPrice = payload.price >= 0 ? payload.price : payload.product.price;
    setFeedback({
      type: 'ok',
      text: `פריט "${payload.product.name}" (מזהה ${payload.product.id} · ${payload.dimensionsLabel} · ₪${finalPrice.toLocaleString('he-IL')}) הוזרק ב-QR ישירות לתוכנית החדר.`,
    });
    return resultInstanceId;
  }

  useEffect(() => {
    if (!pendingProductToPlace) return;
    setCatalogTab('furniture');
    setArmedPreset(null);
    addProductAtCoords(pendingProductToPlace);
    setFeedback({
      type: 'ok',
      text: `הפריט "${pendingProductToPlace.name}" מוקם במרכז התוכנית — ניתן לגרור ולסובב אותו בחופשיות.`,
    });
    onClearPendingProduct?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingProductToPlace]);

  function handleCanvasDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    const payload = e.dataTransfer.getData('text/plain');
    const box = canvasRef.current?.getBoundingClientRect();
    if (!payload || !box) return;

    const relX = (e.clientX - box.left) / box.width;
    const relY = (e.clientY - box.top) / box.height;

    // Handle electrical annotation drop
    if (payload.startsWith('annotation:')) {
      const subtype = payload.slice('annotation:'.length);
      const preset = ELECTRICAL_PRESETS.find((p) => p.subtype === subtype);
      if (!preset) return;
      addAnnotationAtCoords(preset, relX * floorPlan.roomWidthCm, relY * floorPlan.roomDepthCm);
      return;
    }

    // Handle furniture product drop
    const product = products.find((p) => p.id === payload);
    if (!product) return;
    const fp = parseProductFootprintCm(product.dimensions, product.category);
    const dropXCm = relX * floorPlan.roomWidthCm - fp.widthCm / 2;
    const dropYCm = relY * floorPlan.roomDepthCm - fp.depthCm / 2;

    addProductAtCoords(product, dropXCm, dropYCm);
  }

  function handleCanvasClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!armedPreset) return;
    const box = canvasRef.current?.getBoundingClientRect();
    if (!box) return;
    const relX = (e.clientX - box.left) / box.width;
    const relY = (e.clientY - box.top) / box.height;
    addAnnotationAtCoords(
      armedPreset,
      relX * floorPlan.roomWidthCm,
      relY * floorPlan.roomDepthCm
    );
  }

  function handleRotateItem(instanceId: string) {
    setPlacedItems((prev) =>
      prev.map((it) => {
        if (it.instanceId !== instanceId) return it;
        const nextRot: 0 | 90 = it.rotationDeg === 0 ? 90 : 0;
        const effW = nextRot === 90 ? it.depthCm : it.widthCm;
        const effH = nextRot === 90 ? it.widthCm : it.depthCm;
        return {
          ...it,
          rotationDeg: nextRot,
          xCm: Math.max(0, Math.min(floorPlan.roomWidthCm - effW, it.xCm)),
          yCm: Math.max(0, Math.min(floorPlan.roomDepthCm - effH, it.yCm)),
        };
      })
    );
  }

  function handleRemoveItem(instanceId: string) {
    setPlacedItems((prev) => prev.filter((it) => it.instanceId !== instanceId));
    if (selectedInstanceId === instanceId) setSelectedInstanceId(null);
  }

  function handleUploadPlanImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedDataUrl(reader.result);
        setUploadedPlanName(file.name);
        setSourceKind('upload');
        setFeedback(null);
      }
    };
    reader.readAsDataURL(file);
  }

  function handlePlaceSuggestedProduct(product: Product) {
    const fp = parseProductFootprintCm(product.dimensions, product.category);
    const widthCm = Math.min(fp.widthCm, floorPlan.roomWidthCm - 20);
    const depthCm = Math.min(fp.depthCm, floorPlan.roomDepthCm - 20);
    const { xCm, yCm } = findClearQrPlacement(widthCm, depthCm);
    addProductAtCoords(product, xCm, yCm, 'drag_drop');
    setFeedback({
      type: 'ok',
      text: `הפריט הטרנדי "${product.name}" (${widthCm}×${depthCm} ס״מ) מוקם בתוכנית החדר במיקום פנוי.`,
    });
  }

  async function handleGenerateFloorPlan() {
    setGeneratingPlan(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/floor-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl: sourceKind === 'upload' ? uploadedDataUrl : undefined,
          sampleImagePath: sourceKind === 'sample' ? samplePath : undefined,
          projectMode,
          roomType,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? 'שגיאה ביצירת תוכנית הקומה.');
      }
      setFloorPlan(data.floorPlan);
      setPlacedItems([]);
      setSelectedInstanceId(null);
      setFeedback({
        type: 'ok',
        text: `תוכנית הקומה הופקה בקנה מידה (${data.floorPlan.roomWidthCm}×${data.floorPlan.roomDepthCm} ס"מ) עם ${data.floorPlan.openings.length} דלתות וחלונות נעולים.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'שגיאה ביצירת תוכנית הקומה מהתמונה.',
      });
    } finally {
      setGeneratingPlan(false);
    }
  }

  // Evaluate opening clearance collisions per placed furniture item
  const itemConflicts = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const item of placedItems) {
      const effW = item.rotationDeg === 90 ? item.depthCm : item.widthCm;
      const effH = item.rotationDeg === 90 ? item.widthCm : item.depthCm;
      const itemRect: CmRect = { x: item.xCm, y: item.yCm, w: effW, h: effH };
      const hits: string[] = [];

      for (const op of floorPlan.openings) {
        const opRect = getOpeningClearanceRect(op, floorPlan.roomWidthCm, floorPlan.roomDepthCm);
        if (rectsOverlap(itemRect, opRect)) {
          hits.push(
            op.type === 'door'
              ? `חוסם את רדיוס פתיחת ${op.labelHebrew}`
              : `חוסם מרווח אור ל${op.labelHebrew}`
          );
        }
      }
      if (hits.length > 0) map.set(item.instanceId, hits);
    }
    return map;
  }, [placedItems, floorPlan]);

  // Evaluate door/window conflict warnings for electrical switches & outlets
  const annotationWarnings = useMemo(() => {
    const map = new Map<string, string>();
    for (const ann of annotations) {
      if (ann.kind === 'lighting' && ann.heightCm >= 220) continue;
      for (const op of floorPlan.openings) {
        if (op.type === 'door') {
          const opRect = getOpeningClearanceRect(op, floorPlan.roomWidthCm, floorPlan.roomDepthCm);
          if (pointInRect(ann.xCm, ann.yCm, opRect)) {
            map.set(ann.id, `ממוקם בתוך רדיוס פתיחת ${op.labelHebrew}`);
            break;
          }
        }
      }
    }
    return map;
  }, [annotations, floorPlan]);

  const totalPlanCost = useMemo(
    () => placedItems.reduce((sum, it) => sum + it.price, 0),
    [placedItems]
  );

  const selectedItem = useMemo(
    () => placedItems.find((it) => it.instanceId === selectedInstanceId) ?? null,
    [placedItems, selectedInstanceId]
  );

  const selectedAnnotation = useMemo(
    () => annotations.find((a) => a.id === selectedAnnotationId) ?? null,
    [annotations, selectedAnnotationId]
  );

  const annotationCounts = useMemo(() => {
    let outlets = 0;
    let switches = 0;
    let lighting = 0;
    for (const a of annotations) {
      if (a.kind === 'outlet') outlets += 1;
      else if (a.kind === 'switch') switches += 1;
      else if (a.kind === 'lighting') lighting += 1;
    }
    return { outlets, switches, lighting };
  }, [annotations]);

  async function handleOrderPlacedItems() {
    if (placedItems.length === 0) return;
    if (!authUser) {
      onRequestLogin();
      return;
    }
    setSubmittingAction(true);
    setFeedback(null);
    try {
      const roomLabel =
        roomType === 'kitchen'
          ? 'מטבח'
          : roomType === 'bedroom'
            ? 'חדר שינה ראשי'
            : roomType === 'bathroom'
              ? 'חדר רחצה'
              : 'סלון';
      for (const it of placedItems) {
        await onOrderProduct(it.productId, 1, roomLabel);
      }
      setFeedback({
        type: 'ok',
        text: `${placedItems.length} הפריטים מהתוכנית הוזמנו עבור ${activeApartment.title} ועודכנו במלאי הבית.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'שגיאה בהזמנת הפריטים מהתוכנית.',
      });
    } finally {
      setSubmittingAction(false);
    }
  }

  async function handleSubmitLayoutAsChange() {
    if (placedItems.length === 0) return;
    if (!authUser) {
      onRequestLogin();
      return;
    }
    setSubmittingAction(true);
    setFeedback(null);
    try {
      const itemSummary = placedItems
        .map((it) => `${it.name} (${it.widthCm}×${it.depthCm} ס"מ במיקום ${it.xCm},${it.yCm})`)
        .join(' · ');
      await onCreateChange({
        apartmentId: activeApartment.id,
        changeType: 'בחירת סט ריהוט',
        title: `תכנית העמדת ריהוט בקנה מידה — ${floorPlan.roomTitleHebrew}`,
        description: `מידות חדר ${floorPlan.roomWidthCm}×${floorPlan.roomDepthCm} ס"מ, שמירה על ${floorPlan.openings.length} פתחים. פריטים: ${itemSummary}`,
        storeName: 'קניון myhome',
        estimatedCost: totalPlanCost,
      });
      setFeedback({
        type: 'ok',
        text: 'תוכנית העמדת הריהוט נשלחה כבקשת שינוי רשמית לפורטל הקבלנים.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'שגיאה בשליחת התוכנית.',
      });
    } finally {
      setSubmittingAction(false);
    }
  }

  async function handleSubmitElectricalPlanAsChange() {
    if (annotations.length === 0) return;
    if (!authUser) {
      onRequestLogin();
      return;
    }
    setSubmittingAction(true);
    setFeedback(null);
    try {
      const summary = annotations
        .map(
          (a) =>
            `${a.label} [${KIND_STYLE[a.kind].titleHe}] (X:${a.xCm}, Y:${a.yCm}, גובה:${a.heightCm} ס"מ${a.circuitCode ? `, מעגל ${a.circuitCode}` : ''})`
        )
        .join(' · ');
      const estimatedCost = annotations.length * 480;
      await onCreateChange({
        apartmentId: activeApartment.id,
        changeType: 'הזזת נקודת תאורה וחשמל',
        title: `תוכנית נקודות חשמל, מפסקים ותאורה (${annotations.length} נקודות)`,
        description: `קנה מידה ${floorPlan.roomWidthCm}×${floorPlan.roomDepthCm} ס"מ · ${summary}`,
        storeName: 'תכנון חשמל קבלן',
        estimatedCost,
      });
      setFeedback({
        type: 'ok',
        text: `תוכנית ${annotations.length} נקודות החשמל, המפסקים והתאורה נשלחה לאישור הקבלן בפורטל.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'שגיאה בשליחת תוכנית החשמל.',
      });
    } finally {
      setSubmittingAction(false);
    }
  }

  // Helper to render opening geometry in SVG centimeter coordinate space
  function renderOpeningSvg(op: FloorPlanOpening) {
    const W = floorPlan.roomWidthCm;
    const D = floorPlan.roomDepthCm;
    const strokeW = 6;

    if (op.type === 'window') {
      if (op.wall === 'north') {
        return (
          <g key={op.id}>
            <rect x={op.offsetCm} y={0} width={op.widthCm} height={45} fill="#E0F2FE" fillOpacity="0.45" />
            <line x1={op.offsetCm} y1={4} x2={op.offsetCm + op.widthCm} y2={4} stroke="#0F766E" strokeWidth={strokeW + 4} />
            <line x1={op.offsetCm} y1={10} x2={op.offsetCm + op.widthCm} y2={10} stroke="#FFFFFF" strokeWidth={2.5} />
          </g>
        );
      }
      if (op.wall === 'south') {
        return (
          <g key={op.id}>
            <rect x={op.offsetCm} y={D - 45} width={op.widthCm} height={45} fill="#E0F2FE" fillOpacity="0.45" />
            <line x1={op.offsetCm} y1={D - 4} x2={op.offsetCm + op.widthCm} y2={D - 4} stroke="#0F766E" strokeWidth={strokeW + 4} />
          </g>
        );
      }
      if (op.wall === 'west') {
        return (
          <g key={op.id}>
            <rect x={0} y={op.offsetCm} width={45} height={op.widthCm} fill="#E0F2FE" fillOpacity="0.45" />
            <line x1={4} y1={op.offsetCm} x2={4} y2={op.offsetCm + op.widthCm} stroke="#0F766E" strokeWidth={strokeW + 4} />
          </g>
        );
      }
      return (
        <g key={op.id}>
          <rect x={W - 45} y={op.offsetCm} width={45} height={op.widthCm} fill="#E0F2FE" fillOpacity="0.45" />
          <line x1={W - 4} y1={op.offsetCm} x2={W - 4} y2={op.offsetCm + op.widthCm} stroke="#0F766E" strokeWidth={strokeW + 4} />
        </g>
      );
    }

    // Door with architectural 90-deg swing arc at exact widthCm radius
    const r = op.widthCm;
    if (op.wall === 'north') {
      const hx = op.offsetCm;
      return (
        <g key={op.id}>
          <rect x={hx} y={0} width={r} height={r} fill="#FEF3C7" fillOpacity="0.35" />
          <line x1={hx} y1={0} x2={hx} y2={r} stroke="#B45309" strokeWidth={4} />
          <path d={`M ${hx} ${r} A ${r} ${r} 0 0 0 ${hx + r} 0`} fill="none" stroke="#B45309" strokeWidth={2.5} strokeDasharray="8 6" />
        </g>
      );
    }
    if (op.wall === 'south') {
      const hx = op.offsetCm;
      return (
        <g key={op.id}>
          <rect x={hx} y={D - r} width={r} height={r} fill="#FEF3C7" fillOpacity="0.35" />
          <line x1={hx} y1={D} x2={hx} y2={D - r} stroke="#B45309" strokeWidth={4} />
          <path d={`M ${hx} ${D - r} A ${r} ${r} 0 0 1 ${hx + r} ${D}`} fill="none" stroke="#B45309" strokeWidth={2.5} strokeDasharray="8 6" />
        </g>
      );
    }
    if (op.wall === 'west') {
      const hy = op.offsetCm;
      return (
        <g key={op.id}>
          <rect x={0} y={hy} width={r} height={r} fill="#FEF3C7" fillOpacity="0.35" />
          <line x1={0} y1={hy} x2={r} y2={hy} stroke="#B45309" strokeWidth={4} />
          <path d={`M ${r} ${hy} A ${r} ${r} 0 0 1 0 ${hy + r}`} fill="none" stroke="#B45309" strokeWidth={2.5} strokeDasharray="8 6" />
        </g>
      );
    }
    // East wall
    const hy = op.offsetCm;
    return (
      <g key={op.id}>
        <rect x={W - r} y={hy} width={r} height={r} fill="#FEF3C7" fillOpacity="0.35" />
        <line x1={W} y1={hy} x2={W - r} y2={hy} stroke="#B45309" strokeWidth={4} />
        <path d={`M ${W - r} ${hy} A ${r} ${r} 0 0 0 ${W} ${hy + r}`} fill="none" stroke="#B45309" strokeWidth={2.5} strokeDasharray="8 6" />
      </g>
    );
  }

  const gridLinesX = useMemo(() => {
    const arr: number[] = [];
    for (let x = 50; x < floorPlan.roomWidthCm; x += 50) arr.push(x);
    return arr;
  }, [floorPlan.roomWidthCm]);

  const gridLinesY = useMemo(() => {
    const arr: number[] = [];
    for (let y = 50; y < floorPlan.roomDepthCm; y += 50) arr.push(y);
    return arr;
  }, [floorPlan.roomDepthCm]);

  const wallLabelHe: Record<WallSide, string> = {
    north: 'צפון (קיר עליון)',
    south: 'דרום (קיר תחתון)',
    east: 'מזרח (קיר ימין)',
    west: 'מערב (קיר שמאל)',
  };

  return (
    <section id="room-planner" className="bg-drafting-paper border-t border-[#E6E5E0] py-10 sm:py-16">
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6">
        {/* Section Header */}
        <div className="flex flex-col justify-between gap-4 border-b border-[#E6E5E0] pb-5 sm:gap-6 sm:pb-6 lg:flex-row lg:items-end">
          <div className="max-w-xl">
            <div className="flex items-center gap-2 text-xs font-medium text-[#1E6B4F]">
              <Compass className="h-4 w-4 shrink-0" />
              <span>Smart Room Planner · תכנון ריהוט ונקודות חשמל בקנה מידה 1:50</span>
            </div>
            <h2 className="font-display mt-1 text-2xl font-medium text-[#222222] sm:text-3xl">
              מתכנן החדר החכם
            </h2>
            <p className="mt-1.5 text-sm text-[#595959]">
              גרירה והצבה של רהיטים ותוויות חשמל, מפסקים וגופי תאורה בזמן אמת על גבי תוכנית הקומה.
            </p>
          </div>

          {/* Floor Plan Source Controls */}
          <div className="flex w-full flex-wrap items-end gap-2 sm:gap-2.5 lg:w-auto">
            <div className="w-full sm:w-auto">
              <label className="mb-1 block text-xs text-[#595959]">סוג חלל</label>
              <select
                value={roomType}
                onChange={(e) => setRoomType(e.target.value as RoomType)}
                className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs text-[#222222] outline-none transition-colors focus:border-[#1E6B4F] sm:w-auto"
              >
                <option value="living">סלון ופינת אירוח</option>
                <option value="kitchen">מטבח ופינת אוכל</option>
                <option value="bedroom">חדר שינה ראשי</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {SAMPLE_PLAN_IMAGES.map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => {
                    setSamplePath(sp.path);
                    setSourceKind('sample');
                  }}
                  className={`rounded-lg border px-2.5 py-2 text-xs font-medium whitespace-nowrap transition-all sm:px-3 ${
                    sourceKind === 'sample' && samplePath === sp.path
                      ? 'border-[#1E6B4F] bg-[#1E6B4F] text-white shadow-xs'
                      : 'border-[#DCDAD3] bg-white text-[#333333] hover:border-[#1E6B4F] hover:text-[#1E6B4F]'
                  }`}
                >
                  {sp.label}
                </button>
              ))}
            </div>

            <label className="btn-secondary cursor-pointer px-3 py-2 text-xs whitespace-nowrap">
              <Upload className="h-3.5 w-3.5 text-[#1E6B4F]" />
              <span>{sourceKind === 'upload' ? 'תמונה הועלתה' : 'העלה תמונת חדר'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleUploadPlanImage}
                className="hidden"
              />
            </label>

            {activeApartment.floorPlanImageUrl && (
              <button
                type="button"
                onClick={() => {
                  setUploadedDataUrl(activeApartment.floorPlanImageUrl ?? null);
                  setUploadedPlanName(activeApartment.floorPlanFileName ?? `תוכנית ${activeApartment.title}`);
                  setSourceKind('upload');
                  setFeedback({
                    type: 'ok',
                    text: `תוכנית הדירה מהקבלן (${activeApartment.title}) נטענה — לחץ על "הפק תוכנית קומה" לניתוח מפתחים בקנה מידה.`,
                  });
                }}
                className="btn-warm px-3 py-2 text-xs whitespace-nowrap"
              >
                <FileImage className="h-3.5 w-3.5" />
                <span>טען תוכנית דירה מהקבלן</span>
              </button>
            )}

            <button
              type="button"
              disabled={generatingPlan}
              onClick={handleGenerateFloorPlan}
              className="btn-primary w-full px-4 py-2.5 text-xs sm:w-auto sm:py-2 sm:whitespace-nowrap"
            >
              {generatingPlan ? 'מודד פתחים ומייצר תוכנית...' : 'הפק תוכנית קומה מהתמונה'}
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`mt-5 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm shadow-2xs ${
              feedback.type === 'ok'
                ? 'border-[#8AB89E] bg-[#EEF6F1] text-[#1E4D36]'
                : 'border-[#E5A99C] bg-[#FFF4F1] text-[#9A3412]'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
        )}

        {/* 12-Col Planner Workspace */}
        <div className="mt-6 grid grid-cols-1 items-start gap-6 sm:mt-8 sm:gap-8 lg:grid-cols-12">
          {/* Left Sidebar (4 cols): Toolbox + Design Suggestion Widget */}
          <aside className="lg:col-span-4">
          <div className="rounded-xl border border-[#E6E5E0] bg-white p-4 shadow-xs sm:p-5">
            {/* Dedicated QR Inventory Scanner Module Launcher */}
            <div className="mb-4 rounded-xl border border-[#C6DCD1] bg-[#F3F8F5] p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1E6B4F]">
                    <QrCode className="h-4 w-4 shrink-0" />
                    <span>מודול סורק QR למלאי (QR Inventory Scanner)</span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#4A5E56]">
                    סריקת קוד QR במצלמה לשליפה אוטומטית של מזהה המוצר, מידות, מחיר ומפרט ישירות לתוכנית החדר.
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <div className="font-mono-nums text-[11px] text-[#355246]">
                  {placedItems.filter((it) => it.qrLinked).length > 0 ? (
                    <>
                      <strong>{placedItems.filter((it) => it.qrLinked).length}</strong> פריטי QR בתוכנית ·{' '}
                      <strong>
                        ₪
                        {placedItems
                          .filter((it) => it.qrLinked)
                          .reduce((sum, it) => sum + it.price, 0)
                          .toLocaleString('he-IL')}
                      </strong>
                    </>
                  ) : (
                    <span>מוכן לסריקה והזרקה מיידית</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setQrScannerOpen(true)}
                  className="btn-primary w-full px-3 py-2 text-xs sm:w-auto sm:py-1.5 sm:whitespace-nowrap"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>פתח סורק מצלמה QR</span>
                </button>
              </div>
            </div>

            {/* Toolbox Mode Switcher */}
            <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#E6E5E0] bg-[#FAF9F7] p-1">
              <button
                type="button"
                onClick={() => setCatalogTab('electrical')}
                className={`flex items-center justify-center gap-1 rounded-md px-2 py-2 text-[11px] font-medium transition-all sm:gap-1.5 sm:px-2.5 sm:text-xs sm:whitespace-nowrap ${
                  catalogTab === 'electrical'
                    ? 'bg-[#1E6B4F] text-white shadow-xs'
                    : 'text-[#595959] hover:text-[#222222]'
                }`}
              >
                <Zap className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">חשמל ותאורה ({annotations.length})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCatalogTab('furniture');
                  setArmedPreset(null);
                }}
                className={`flex items-center justify-center gap-1 rounded-md px-2 py-2 text-[11px] font-medium transition-all sm:gap-1.5 sm:px-2.5 sm:text-xs sm:whitespace-nowrap ${
                  catalogTab === 'furniture'
                    ? 'bg-[#1E6B4F] text-white shadow-xs'
                    : 'text-[#595959] hover:text-[#222222]'
                }`}
              >
                <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">ריהוט מהקניון ({placeableProducts.length})</span>
              </button>
            </div>

            {catalogTab === 'electrical' ? (
              <div className="mt-4">
                <div className="flex items-center justify-between border-b border-[#ECE8DF] pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#222222]">שכבת תוויות חשמל ותאורה</h3>
                    <p className="text-[11px] text-[#595959]">
                      גרור תווית אל התוכנית או לחץ לסימון מיידי בקליק
                    </p>
                  </div>
                  <span className="font-mono-nums text-xs font-medium text-[#1E6B4F]">
                    {annotations.length} נקודות
                  </span>
                </div>

                {/* Live Summary Counters */}
                <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px]">
                  <div className="rounded border border-[#EBD6B2] bg-[#FEF9EE] px-2 py-1.5">
                    <div className="text-[#92400E]">שקעים</div>
                    <div className="font-mono-nums text-sm font-bold text-[#B45309]">
                      {annotationCounts.outlets}
                    </div>
                  </div>
                  <div className="rounded border border-[#C6D5D8] bg-[#F1F7F8] px-2 py-1.5">
                    <div className="text-[#1E6B4F]">מפסקים</div>
                    <div className="font-mono-nums text-sm font-bold text-[#1E6B4F]">
                      {annotationCounts.switches}
                    </div>
                  </div>
                  <div className="rounded border border-[#C5DDD0] bg-[#EFF7F2] px-2 py-1.5">
                    <div className="text-[#1E4D36]">תאורה</div>
                    <div className="font-mono-nums text-sm font-bold text-[#2D6A4F]">
                      {annotationCounts.lighting}
                    </div>
                  </div>
                </div>

                {/* Draggable + Click-to-Arm Electrical Presets */}
                <div className="mt-3 max-h-[380px] space-y-2 overflow-y-auto pl-1">
                  {ELECTRICAL_PRESETS.map((preset) => {
                    const style = KIND_STYLE[preset.kind];
                    const isArmed = armedPreset?.subtype === preset.subtype;
                    return (
                      <div
                        key={preset.subtype}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('text/plain', `annotation:${preset.subtype}`);
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        className={`flex cursor-grab items-center justify-between gap-2 rounded-md border p-2.5 transition-all active:cursor-grabbing ${
                          isArmed
                            ? 'border-[#1E6B4F] bg-[#EDF5F1] ring-1 ring-[#1E6B4F]/25'
                            : 'border-[#E6E5E0] bg-[#FAF9F7] hover:border-[#1E6B4F]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <GripVertical className="h-4 w-4 shrink-0 text-[#8A9499]" />
                          <span
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded border"
                            style={{
                              backgroundColor: style.bg,
                              borderColor: style.border,
                            }}
                          >
                            <ElectricalSymbolSvg kind={preset.kind} stroke={style.stroke} />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-[#222222]">
                              {preset.label}
                            </div>
                            <div className="truncate text-[11px] text-[#595959]">
                              {preset.description}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setArmedPreset(isArmed ? null : preset)}
                          className={`flex shrink-0 items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                            isArmed
                              ? 'border-[#1E6B4F] bg-[#1E6B4F] text-white'
                              : 'border-[#C6D5D8] bg-white text-[#1E6B4F] hover:bg-[#1E6B4F] hover:text-white'
                          }`}
                        >
                          <MousePointerClick className="h-3 w-3" />
                          <span>{isArmed ? 'פעיל' : 'סמן'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Placed Electrical Points List */}
                {annotations.length > 0 && (
                  <div className="mt-4 border-t border-[#ECE8DF] pt-3">
                    <div className="mb-2 text-xs font-semibold text-[#222222]">
                      נקודות מסומנות בדירה ({activeApartment.title})
                    </div>
                    <div className="max-h-[150px] space-y-1.5 overflow-y-auto pl-1">
                      {annotations.map((ann) => {
                        const style = KIND_STYLE[ann.kind];
                        const isSel = selectedAnnotationId === ann.id;
                        return (
                          <button
                            key={ann.id}
                            type="button"
                            onClick={() => {
                              setSelectedAnnotationId(ann.id);
                              setSelectedInstanceId(null);
                              setShowAnnotationLayer(true);
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded border px-2.5 py-1.5 text-right text-[11px] transition-colors ${
                              isSel
                                ? 'border-[#1E6B4F] bg-[#F1F7F8]'
                                : 'border-[#E6E2D8] bg-white hover:border-[#1E6B4F]/60'
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: style.stroke }}
                              />
                              <span className="truncate font-medium text-[#222222]">{ann.label}</span>
                            </span>
                            <span className="font-mono-nums shrink-0 text-[#595959]">
                              {ann.xCm},{ann.yCm} · ג׳ {ann.heightCm}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4">
                <div className="flex items-center justify-between border-b border-[#ECE8DF] pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#222222]">פריטי איקאה והקניון לגרירה</h3>
                    <p className="text-[11px] text-[#595959]">גרור פריט אמיתי בקנה מידה אל תוכנית החדר</p>
                  </div>
                  <span className="font-mono-nums text-xs text-[#0D4A59]">{placeableProducts.length} פריטים</span>
                </div>

                {/* Real IKEA Filter Toggle + Quick Search */}
                <div className="mt-3 space-y-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIkeaOnly(false)}
                      className={`rounded-md border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                        !ikeaOnly
                          ? 'border-[#0D4A59] bg-[#0D4A59] text-white'
                          : 'border-[#DCDAD3] bg-white text-[#595959] hover:border-[#0D4A59]'
                      }`}
                    >
                      כל חנויות הקניון
                    </button>
                    <button
                      type="button"
                      onClick={() => setIkeaOnly(true)}
                      className={`rounded-md border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                        ikeaOnly
                          ? 'border-[#0058A3] bg-[#0058A3] text-[#FFDB00]'
                          : 'border-[#B8CFE4] bg-[#EEF5FC] text-[#0058A3] hover:border-[#0058A3]'
                      }`}
                    >
                      IKEA איקאה בלבד ({ikeaCount})
                    </button>
                  </div>

                  <input
                    type="search"
                    value={paletteSearch}
                    onChange={(e) => setPaletteSearch(e.target.value)}
                    placeholder="חפש דגם (למשל KIVIK, BILLY, MALM, ספה)..."
                    className="w-full rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-[#222222] outline-none focus:border-[#0D4A59]"
                  />
                </div>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {['הכל', 'ריהוט', 'מטבח ונגרות', 'תאורה'].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setPaletteCategory(cat)}
                      className={`rounded px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                        paletteCategory === cat
                          ? 'bg-[#222222] text-white'
                          : 'border border-[#E6E5E0] bg-[#FAF9F7] text-[#595959] hover:border-[#0D4A59]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="mt-3 max-h-[430px] space-y-2 overflow-y-auto pl-1">
                  {placeableProducts.map((product) => {
                    const fp = parseProductFootprintCm(product.dimensions, product.category);
                    const isIkea = product.storeId === 'store-ikea';
                    return (
                      <div
                        key={product.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('text/plain', product.id);
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        className={`flex cursor-grab items-center justify-between gap-2 rounded-md border p-2.5 transition-colors active:cursor-grabbing ${
                          isIkea
                            ? 'border-[#C5D8EC] bg-[#F6FAFE] hover:border-[#0058A3]'
                            : 'border-[#E6E5E0] bg-[#FAF9F7] hover:border-[#0D4A59]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <GripVertical className="h-4 w-4 shrink-0 text-[#8A9499]" />
                          <span
                            className="h-6 w-6 shrink-0 rounded-xs border border-black/15"
                            style={{ backgroundColor: product.colorHex }}
                          />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-[#222222]">{product.name}</div>
                            <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-[#595959]">
                              <span className="font-mono-nums">
                                {fp.widthCm}×{fp.depthCm} ס״מ · ₪{product.price.toLocaleString('he-IL')}
                              </span>
                              {product.externalUrl && (
                                <a
                                  href={product.externalUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-0.5 text-[10px] font-medium text-[#0058A3] hover:underline"
                                >
                                  <ExternalLink className="h-2.5 w-2.5" />
                                  <span>{isIkea ? 'IKEA' : 'קישור'}</span>
                                </a>
                              )}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => addProductAtCoords(product)}
                          className="flex shrink-0 items-center gap-1 rounded border border-[#0D4A59]/40 bg-white px-2 py-1 text-[11px] font-medium text-[#0D4A59] transition-colors hover:bg-[#0D4A59] hover:text-white"
                        >
                          <Plus className="h-3 w-3" />
                          <span>הוסף</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <DesignSuggestionWidget
            products={products}
            placedItems={placedItems}
            sourceKind={sourceKind}
            uploadedDataUrl={uploadedDataUrl}
            samplePath={samplePath}
            sourceLabelHebrew={
              sourceKind === 'upload'
                ? uploadedPlanName ?? 'תוכנית קומה שהועלתה'
                : SAMPLE_PLAN_IMAGES.find((sp) => sp.path === samplePath)?.label ?? 'תמונת חלל לדוגמה'
            }
            roomType={roomType}
            projectMode={projectMode}
            roomWidthCm={floorPlan.roomWidthCm}
            roomDepthCm={floorPlan.roomDepthCm}
            floorPlanId={floorPlan.id}
            floorPlanDetectedStyle={floorPlan.architecturalStyle}
            authToken={authToken}
            onPlaceProduct={handlePlaceSuggestedProduct}
          />
          </aside>

          {/* Interactive Architectural Floor Plan + Real-time Annotation Layer (8 cols) */}
          <div className="rounded-xl border border-[#E6E5E0] bg-white p-3.5 shadow-xs sm:p-5 lg:col-span-8">
            {/* Floor Plan Status Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECE8DF] pb-4">
              <div>
                <div className="text-sm font-semibold text-[#222222]">{floorPlan.roomTitleHebrew}</div>
                <div className="mt-0.5 text-xs text-[#595959]">
                  מידות חדר:{' '}
                  <strong className="font-mono-nums text-[#1E6B4F]">
                    {floorPlan.roomWidthCm} × {floorPlan.roomDepthCm} ס״מ
                  </strong>{' '}
                  · אור טבעי מכיוון {wallLabelHe[floorPlan.naturalLightWall]}
                </div>
              </div>

              {/* Real-time Sync & Presence + Layer Visibility */}
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                    wsConnected
                      ? 'border-[#8AB89E] bg-[#EEF6F1] text-[#1E4D36]'
                      : 'border-[#E5C9A8] bg-[#FDF7ED] text-[#92400E]'
                  }`}
                >
                  {wsConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
                  <span>
                    {wsConnected
                      ? `סנכרון חי · ${Math.max(1, presenceUsers.length)} מחוברים`
                      : 'מתחבר לסנכרון חי...'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setQrScannerOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#1E6B4F]/45 bg-[#EEF7F3] px-2.5 py-1 text-[11px] font-medium text-[#1E6B4F] whitespace-nowrap transition-colors hover:border-[#1E6B4F] hover:bg-[#1E6B4F] hover:text-white"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  <span>סורק QR למלאי</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setArInitialProductId(selectedItem?.productId ?? null);
                    setArModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#B45309]/45 bg-[#FDF7ED] px-2.5 py-1 text-[11px] font-medium text-[#92400E] whitespace-nowrap transition-colors hover:border-[#B45309] hover:bg-[#FCEFD9]"
                >
                  <Camera className="h-3.5 w-3.5 text-[#B45309]" />
                  <span>תצוגת AR במצלמה</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    document.getElementById('spatial-auditor')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#1E6B4F]/45 bg-[#EEF7F3] px-2.5 py-1 text-[11px] font-semibold text-[#1E6B4F] whitespace-nowrap transition-colors hover:border-[#1E6B4F] hover:bg-[#1E6B4F] hover:text-white"
                >
                  <Activity className="h-3.5 w-3.5" />
                  <span>
                    {spatialAuditReport
                      ? `בקר מרחב AI (${spatialAuditReport.overallScore})`
                      : 'בקר מרחב AI'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowAnnotationLayer((v) => !v)}
                  className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    showAnnotationLayer
                      ? 'border-[#1E6B4F] bg-[#1E6B4F] text-white'
                      : 'border-[#D6D0C4] bg-white text-[#595959] hover:border-[#1E6B4F]'
                  }`}
                >
                  {showAnnotationLayer ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  <span>שכבת חשמל ({annotations.length})</span>
                </button>
              </div>
            </div>

            {/* Quick Click-to-Place Electrical Bar */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#E6E2D8] bg-[#FAF9F7] px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="ml-1 text-[11px] font-semibold text-[#3C4F56]">סימון מהיר על התוכנית:</span>
                <button
                  type="button"
                  onClick={() => {
                    const preset = ELECTRICAL_PRESETS[0];
                    setArmedPreset(armedPreset?.subtype === preset.subtype ? null : preset);
                  }}
                  className={`flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    armedPreset?.kind === 'outlet'
                      ? 'border-[#B45309] bg-[#B45309] text-white'
                      : 'border-[#D97706]/40 bg-white text-[#92400E] hover:bg-[#FEF6E7]'
                  }`}
                >
                  <Zap className="h-3 w-3" />
                  <span>שקע חשמל</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const preset = ELECTRICAL_PRESETS[3];
                    setArmedPreset(armedPreset?.subtype === preset.subtype ? null : preset);
                  }}
                  className={`flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    armedPreset?.kind === 'switch'
                      ? 'border-[#1E6B4F] bg-[#1E6B4F] text-white'
                      : 'border-[#1E6B4F]/40 bg-white text-[#1E6B4F] hover:bg-[#EBF4F6]'
                  }`}
                >
                  <ToggleRight className="h-3 w-3" />
                  <span>מפסק תאורה</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const preset = ELECTRICAL_PRESETS[5];
                    setArmedPreset(armedPreset?.subtype === preset.subtype ? null : preset);
                  }}
                  className={`flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    armedPreset?.kind === 'lighting'
                      ? 'border-[#2D6A4F] bg-[#2D6A4F] text-white'
                      : 'border-[#2D6A4F]/40 bg-white text-[#1E4D36] hover:bg-[#ECF6F0]'
                  }`}
                >
                  <Lightbulb className="h-3 w-3" />
                  <span>גוף תאורה</span>
                </button>
              </div>

              {armedPreset ? (
                <div className="flex items-center gap-2 text-[11px] font-medium text-[#1E6B4F]">
                  <span>מצב לחיצה פעיל: {armedPreset.label}</span>
                  <button
                    type="button"
                    onClick={() => setArmedPreset(null)}
                    className="flex items-center gap-0.5 rounded border border-[#C6D5D8] bg-white px-2 py-0.5 text-[11px] text-[#595959] hover:text-[#222222]"
                  >
                    <X className="h-3 w-3" />
                    <span>סיום</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#595959]">
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block h-2.5 w-3 bg-[#0F766E]" />
                    חלון
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block h-2.5 w-3 bg-[#B45309]" />
                    דלת
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#B45309]" />
                    שקע
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#1E6B4F]" />
                    מפסק
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#2D6A4F]" />
                    תאורה
                  </span>
                </div>
              )}
            </div>

            {/* Dimension Top Ruler */}
            <div className="mt-4 flex items-center justify-between px-4 font-mono-nums text-[11px] text-[#595959]">
              <span>0 ס״מ</span>
              <span>רוחב קיר: {floorPlan.roomWidthCm} ס״מ</span>
              <span>{floorPlan.roomWidthCm} ס״מ</span>
            </div>

            {/* Scaled Dropzone & SVG Architectural Plan */}
            <div className="mt-1 flex items-center justify-center rounded-xl bg-[#FAF9F7] p-2 sm:p-4">
              <div
                ref={canvasRef}
                onClick={handleCanvasClick}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                }}
                onDrop={handleCanvasDrop}
                style={{
                  aspectRatio: `${floorPlan.roomWidthCm} / ${floorPlan.roomDepthCm}`,
                }}
                className={`relative w-full max-w-[680px] touch-none select-none overflow-hidden rounded-lg border-4 border-[#222222] bg-white shadow-xs ${
                  armedPreset ? 'cursor-crosshair ring-2 ring-[#1E6B4F]/40' : ''
                }`}
              >
                <svg
                  viewBox={`0 0 ${floorPlan.roomWidthCm} ${floorPlan.roomDepthCm}`}
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                >
                  {/* 50cm Architectural Grid */}
                  {gridLinesX.map((gx) => (
                    <line
                      key={`gx-${gx}`}
                      x1={gx}
                      y1={0}
                      x2={gx}
                      y2={floorPlan.roomDepthCm}
                      stroke="#ECEAE4"
                      strokeWidth="1.5"
                    />
                  ))}
                  {gridLinesY.map((gy) => (
                    <line
                      key={`gy-${gy}`}
                      x1={0}
                      y1={gy}
                      x2={floorPlan.roomWidthCm}
                      y2={gy}
                      stroke="#ECEAE4"
                      strokeWidth="1.5"
                    />
                  ))}

                  {/* Doors & Windows rendered at true architectural cm scale */}
                  {floorPlan.openings.map((op) => renderOpeningSvg(op))}

                  {/* AI Spatial Auditor Traffic Patterns & Bottleneck Dimension Overlay */}
                  {spatialAuditReport && showSpatialOverlay && (
                    <g>
                      {spatialAuditReport.trafficPatterns.map((tp) => {
                        if (tp.points.length < 2) return null;
                        const strokeColor =
                          tp.status === 'clear'
                            ? '#1E6B4F'
                            : tp.status === 'blocked'
                              ? '#B91C1C'
                              : '#D97706';
                        const ptsAttr = tp.points.map((pt) => `${pt.xCm},${pt.yCm}`).join(' ');
                        const lastPt = tp.points[tp.points.length - 1];
                        return (
                          <g key={`tp-svg-${tp.id}`}>
                            <polyline
                              points={ptsAttr}
                              fill="none"
                              stroke={strokeColor}
                              strokeWidth="5"
                              strokeDasharray="12 8"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              opacity="0.72"
                            />
                            <circle
                              cx={tp.points[0].xCm}
                              cy={tp.points[0].yCm}
                              r="6"
                              fill={strokeColor}
                              opacity="0.85"
                            />
                            <circle
                              cx={lastPt.xCm}
                              cy={lastPt.yCm}
                              r="7"
                              fill="#FFFFFF"
                              stroke={strokeColor}
                              strokeWidth="3.5"
                            />
                          </g>
                        );
                      })}

                      {spatialAuditReport.bottlenecks
                        .filter((bn) => bn.severity !== 'optimal' || bn.id === selectedBottleneckId)
                        .map((bn) => {
                          const isSelected = bn.id === selectedBottleneckId;
                          const color =
                            bn.severity === 'critical'
                              ? '#B91C1C'
                              : bn.severity === 'warning'
                                ? '#D97706'
                                : '#1E6B4F';
                          const midX = (bn.x1Cm + bn.x2Cm) / 2;
                          const midY = (bn.y1Cm + bn.y2Cm) / 2;
                          return (
                            <g key={`bn-svg-${bn.id}`}>
                              <line
                                x1={bn.x1Cm}
                                y1={bn.y1Cm}
                                x2={bn.x2Cm}
                                y2={bn.y2Cm}
                                stroke={color}
                                strokeWidth={isSelected ? '6' : '3.5'}
                                strokeDasharray={isSelected ? undefined : '6 4'}
                              />
                              <circle cx={bn.x1Cm} cy={bn.y1Cm} r={isSelected ? '7' : '4.5'} fill={color} />
                              <circle cx={bn.x2Cm} cy={bn.y2Cm} r={isSelected ? '7' : '4.5'} fill={color} />
                              <rect
                                x={midX - 28}
                                y={midY - 11}
                                width="56"
                                height="22"
                                rx="6"
                                fill={color}
                              />
                              <text
                                x={midX}
                                y={midY + 4}
                                textAnchor="middle"
                                fill="#FFFFFF"
                                fontSize="12"
                                fontWeight="700"
                              >
                                {bn.measuredCm}cm
                              </text>
                            </g>
                          );
                        })}
                    </g>
                  )}
                </svg>

                {/* Placed Draggable Furniture Pieces */}
                {placedItems.map((item) => {
                  const effW = item.rotationDeg === 90 ? item.depthCm : item.widthCm;
                  const effH = item.rotationDeg === 90 ? item.widthCm : item.depthCm;
                  const conflicts = itemConflicts.get(item.instanceId) ?? [];
                  const isSelected = selectedInstanceId === item.instanceId;

                  return (
                    <div
                      key={item.instanceId}
                      onClick={(e) => e.stopPropagation()}
                      onPointerDown={(e) => {
                        if (armedPreset) return;
                        e.stopPropagation();
                        setSelectedInstanceId(item.instanceId);
                        setSelectedAnnotationId(null);
                        dragStateRef.current = {
                          instanceId: item.instanceId,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origXCm: item.xCm,
                          origYCm: item.yCm,
                          effW,
                          effH,
                        };
                      }}
                      style={{
                        left: `${(item.xCm / floorPlan.roomWidthCm) * 100}%`,
                        top: `${(item.yCm / floorPlan.roomDepthCm) * 100}%`,
                        width: `${(effW / floorPlan.roomWidthCm) * 100}%`,
                        height: `${(effH / floorPlan.roomDepthCm) * 100}%`,
                        backgroundColor: conflicts.length > 0 ? '#FFF1F0' : `${item.colorHex}CC`,
                      }}
                      className={`absolute flex touch-none cursor-move flex-col items-center justify-center border-2 p-1 text-center transition-shadow ${
                        conflicts.length > 0
                          ? 'border-[#B91C1C] text-[#7F1D1D]'
                          : isSelected
                            ? 'border-[#1E6B4F] text-[#222222] shadow-md ring-2 ring-[#1E6B4F]/25'
                            : 'border-[#222222]/70 text-[#222222]'
                      }`}
                    >
                      {item.qrLinked && (
                        <span
                          title={`מאומת ב-QR · ${item.qrSerialCode ?? item.sku ?? ''}`}
                          className="absolute top-0.5 right-0.5 flex items-center gap-0.5 rounded bg-[#1E6B4F] px-1 py-0.2 text-[8px] font-bold text-white"
                        >
                          <QrCode className="h-2.5 w-2.5" />
                          <span>QR</span>
                        </span>
                      )}
                      <span className="line-clamp-2 text-[10px] font-semibold leading-tight drop-shadow-[0_1px_1px_rgba(255,255,255,0.85)]">
                        {item.name}
                      </span>
                      <span className="mt-0.5 font-mono-nums text-[9px] font-medium opacity-85">
                        {effW}×{effH} ס״מ
                      </span>
                      {item.qrLinked && item.price > 0 && effH >= 55 && (
                        <span className="font-mono-nums text-[8px] font-semibold text-[#1E4D36]">
                          ₪{item.price.toLocaleString('he-IL')}
                        </span>
                      )}
                    </div>
                  );
                })}

                {/* Real-Time Draggable Electrical Outlets, Switches & Lighting Annotation Layer */}
                {showAnnotationLayer &&
                  annotations.map((ann) => {
                    const style = KIND_STYLE[ann.kind];
                    const isSelected = selectedAnnotationId === ann.id;
                    const warning = annotationWarnings.get(ann.id);

                    return (
                      <div
                        key={ann.id}
                        onClick={(e) => e.stopPropagation()}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setSelectedAnnotationId(ann.id);
                          setSelectedInstanceId(null);
                          activeDragAnnIdRef.current = ann.id;
                          annDragStateRef.current = {
                            annotationId: ann.id,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            origXCm: ann.xCm,
                            origYCm: ann.yCm,
                          };
                        }}
                        style={{
                          left: `${(ann.xCm / floorPlan.roomWidthCm) * 100}%`,
                          top: `${(ann.yCm / floorPlan.roomDepthCm) * 100}%`,
                          borderColor: warning ? '#B91C1C' : style.border,
                          backgroundColor: warning ? '#FEF2F2' : style.bg,
                          color: warning ? '#991B1B' : style.text,
                        }}
                        className={`group absolute z-20 flex -translate-x-1/2 -translate-y-1/2 touch-none cursor-grab items-center gap-1 rounded-md border px-1.5 py-0.5 shadow-sm transition-shadow active:cursor-grabbing ${
                          isSelected ? 'z-30 ring-2 ring-[#1E6B4F]/40 shadow-md' : 'hover:shadow'
                        }`}
                        title={`${ann.label} (${ann.xCm}, ${ann.yCm} ס"מ · גובה ${ann.heightCm} ס"מ)`}
                      >
                        <ElectricalSymbolSvg kind={ann.kind} stroke={warning ? '#B91C1C' : style.stroke} />
                        <span className="max-w-[115px] truncate text-[10px] font-semibold leading-tight">
                          {ann.label}
                        </span>
                        <span
                          className="font-mono-nums rounded px-1 text-[9px] font-medium"
                          style={{ backgroundColor: warning ? '#FECACA' : style.badgeBg }}
                        >
                          {ann.heightCm}
                        </span>
                      </div>
                    );
                  })}

                {placedItems.length === 0 && annotations.length === 0 && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="rounded-md border border-dashed border-[#1E6B4F]/40 bg-white/90 px-4 py-2.5 text-center text-xs text-[#595959]">
                      גררו לכאן פריט ריהוט או תווית חשמל ותאורה, או הפעילו סימון בקליק מהסרגל העליון
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Context Inspector: Electrical Annotation OR Selected Furniture OR Scale Note */}
            <div className="mt-4 border-t border-[#ECE8DF] pt-4 text-xs">
              {selectedAnnotation ? (
                <div className="rounded-md border border-[#C6D5D8] bg-[#F4F8F9] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ElectricalSymbolSvg
                        kind={selectedAnnotation.kind}
                        stroke={KIND_STYLE[selectedAnnotation.kind].stroke}
                      />
                      <span className="font-semibold text-[#222222]">
                        עריכת {KIND_STYLE[selectedAnnotation.kind].titleHe}
                      </span>
                      <span className="font-mono-nums text-[11px] text-[#595959]">
                        מיקום בתוכנית: ({selectedAnnotation.xCm}, {selectedAnnotation.yCm} ס״מ) · עודכן ע״י{' '}
                        {selectedAnnotation.updatedByName}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteAnnotation(selectedAnnotation.id)}
                      className="flex items-center gap-1 rounded border border-[#E5A99C] bg-[#FFF4F1] px-2.5 py-1 text-xs font-medium text-[#9A3412] transition-colors hover:bg-[#FFE8E2]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>הסר נקודה</span>
                    </button>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-12">
                    <div className="sm:col-span-6">
                      <label className="mb-1 block text-[11px] font-medium text-[#595959]">
                        תווית תיאור הנקודה
                      </label>
                      <input
                        type="text"
                        value={selectedAnnotation.label}
                        onChange={(e) =>
                          handleUpdateSelectedAnnotation(selectedAnnotation.id, {
                            label: e.target.value,
                          })
                        }
                        className="w-full rounded border border-[#C6D5D8] bg-white px-2.5 py-1.5 text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-[11px] font-medium text-[#595959]">
                        גובה התקנה (ס״מ)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={350}
                        step={5}
                        value={selectedAnnotation.heightCm}
                        onChange={(e) =>
                          handleUpdateSelectedAnnotation(selectedAnnotation.id, {
                            heightCm: Math.max(0, Math.min(350, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-full rounded border border-[#C6D5D8] bg-white px-2.5 py-1.5 font-mono-nums text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-[11px] font-medium text-[#595959]">
                        מעגל / הדלקה
                      </label>
                      <input
                        type="text"
                        value={selectedAnnotation.circuitCode ?? ''}
                        placeholder="לדוגמה L1 / C2"
                        onChange={(e) =>
                          handleUpdateSelectedAnnotation(selectedAnnotation.id, {
                            circuitCode: e.target.value,
                          })
                        }
                        className="w-full rounded border border-[#C6D5D8] bg-white px-2.5 py-1.5 font-mono-nums text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                      />
                    </div>
                  </div>

                  {annotationWarnings.get(selectedAnnotation.id) && (
                    <div className="mt-2.5 flex items-center gap-1.5 text-xs font-medium text-[#B91C1C]">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>{annotationWarnings.get(selectedAnnotation.id)} — מומלץ לגרור מחוץ לרדיוס הדלת</span>
                    </div>
                  )}
                </div>
              ) : selectedItem ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-semibold text-[#222222]">נבחר: {selectedItem.name}</span>
                      <span className="font-mono-nums text-[#595959]">
                        מיקום: ({selectedItem.xCm}, {selectedItem.yCm} ס״מ) · מידה: {selectedItem.widthCm}×{selectedItem.depthCm} ס״מ
                      </span>
                      <button
                        type="button"
                        onClick={() => setQrScannerOpen(true)}
                        className="flex items-center gap-1 rounded border border-[#1E6B4F]/45 bg-[#EEF7F3] px-2.5 py-1 text-xs font-medium text-[#1E6B4F] hover:bg-[#1E6B4F] hover:text-white"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        <span>{selectedItem.qrLinked ? 'עדכן קישור QR פיזי' : 'קשר פריט פיזי ב-QR'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setArInitialProductId(selectedItem.productId);
                          setArModalOpen(true);
                        }}
                        className="flex items-center gap-1 rounded border border-[#1E6B4F]/45 bg-[#EDF5F1] px-2.5 py-1 text-xs font-medium text-[#1E6B4F] hover:bg-[#1E6B4F] hover:text-white"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        <span>הקרן ב-AR בחדר</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRotateItem(selectedItem.instanceId)}
                        className="flex items-center gap-1 rounded border border-[#D6D0C4] bg-white px-2.5 py-1 text-xs font-medium text-[#222222] hover:border-[#1E6B4F]"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                        <span>סובב 90°</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(selectedItem.instanceId)}
                        className="flex items-center gap-1 rounded border border-[#E5A99C] bg-[#FFF4F1] px-2.5 py-1 text-xs font-medium text-[#9A3412] hover:bg-[#FFE8E2]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>הסר מהתוכנית</span>
                      </button>
                    </div>
                  </div>
                  {selectedItem.qrLinked && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[#E6E1D7] pt-2 text-[11px] text-[#1E4D36]">
                      <span className="font-semibold">הוזרק ומאומת ב-QR</span>
                      <span>
                        מזהה: <strong dir="ltr" className="font-mono-nums">{selectedItem.productId}</strong>
                      </span>
                      {selectedItem.price > 0 && (
                        <span>
                          מחיר: <strong className="font-mono-nums">₪{selectedItem.price.toLocaleString('he-IL')}</strong>
                        </span>
                      )}
                      {selectedItem.sku && (
                        <span>
                          מק״ט: <strong className="font-mono-nums">{selectedItem.sku}</strong>
                        </span>
                      )}
                      {selectedItem.qrSerialCode && (
                        <span>
                          סידורי: <strong className="font-mono-nums">{selectedItem.qrSerialCode}</strong>
                        </span>
                      )}
                      {selectedItem.material && <span>חומר: {selectedItem.material}</span>}
                      {selectedItem.qrVerifiedBy && <span>אומת ע״י: {selectedItem.qrVerifiedBy}</span>}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[#595959]">
                  <span>{floorPlan.scaleNoteHebrew}</span>
                  {itemConflicts.size > 0 && (
                    <span className="flex items-center gap-1.5 font-medium text-[#B45309]">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>זוהתה חפיפה של {itemConflicts.size} פריטים עם מפתחי דלת/חלון</span>
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Floor Plan Summary & Procurement Actions */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#C9D8DC] bg-[#EDF5F1] p-4">
              <div className="flex flex-wrap items-center gap-5 text-xs">
                <div>
                  <span className="text-[#4A5E65]">פריטי ריהוט: </span>
                  <strong className="font-mono-nums text-[#222222]">{placedItems.length}</strong>
                </div>
                <div>
                  <span className="text-[#4A5E65]">נקודות חשמל/תאורה: </span>
                  <strong className="font-mono-nums text-[#1E6B4F]">{annotations.length}</strong>
                </div>
                <div>
                  <span className="text-[#4A5E65]">עלות ריהוט: </span>
                  <strong className="font-mono-nums text-base text-[#1E6B4F]">
                    ₪{totalPlanCost.toLocaleString('he-IL')}
                  </strong>
                </div>
                <div>
                  <span className="text-[#4A5E65]">יתרה בדירה: </span>
                  <strong
                    className={`font-mono-nums ${
                      totalPlanCost <= remainingBudget ? 'text-[#2D6A4F]' : 'text-[#9A3412]'
                    }`}
                  >
                    ₪{remainingBudget.toLocaleString('he-IL')}
                  </strong>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQrScannerOpen(true)}
                  className="btn-secondary px-3.5 py-2 text-xs whitespace-nowrap"
                >
                  <QrCode className="h-3.5 w-3.5 text-[#1E6B4F]" />
                  <span>סרוק QR לרהיט פיזי</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setArInitialProductId(selectedItem?.productId ?? null);
                    setArModalOpen(true);
                  }}
                  className="btn-secondary px-3.5 py-2 text-xs whitespace-nowrap"
                >
                  <Camera className="h-3.5 w-3.5 text-[#1E6B4F]" />
                  <span>תצוגה מקדימה במציאות רבודה (AR)</span>
                </button>
                <button
                  type="button"
                  disabled={annotations.length === 0 || submittingAction}
                  onClick={handleSubmitElectricalPlanAsChange}
                  className="btn-warm px-3.5 py-2 text-xs whitespace-nowrap"
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>שלח תוכנית חשמל לקבלן</span>
                </button>
                <button
                  type="button"
                  disabled={placedItems.length === 0 || submittingAction}
                  onClick={handleSubmitLayoutAsChange}
                  className="btn-secondary px-3.5 py-2 text-xs whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>שלח ריהוט לקבלן</span>
                </button>
                <button
                  type="button"
                  disabled={placedItems.length === 0 || submittingAction}
                  onClick={handleOrderPlacedItems}
                  className="btn-primary px-4 py-2 text-xs whitespace-nowrap"
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  <span>{submittingAction ? 'מבצע פעולה...' : 'רכוש פריטים מהתוכנית'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <AISpatialAuditor
          floorPlan={floorPlan}
          placedItems={placedItems}
          roomType={roomType}
          projectMode={projectMode}
          auditReport={spatialAuditReport}
          onAuditCompleted={(report) => {
            setSpatialAuditReport(report);
            setShowSpatialOverlay(true);
          }}
          showOverlay={showSpatialOverlay}
          onToggleOverlay={() => setShowSpatialOverlay((v) => !v)}
          selectedBottleneckId={selectedBottleneckId}
          onSelectBottleneck={(bn: SpatialBottleneck | null) => {
            setSelectedBottleneckId(bn?.id ?? null);
            if (bn) {
              setShowSpatialOverlay(true);
              if (bn.involvedInstanceIds[0]) {
                setSelectedInstanceId(bn.involvedInstanceIds[0]);
                setSelectedAnnotationId(null);
              }
              canvasRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          }}
          onApplySuggestedMove={(instanceId, targetXCm, targetYCm, titleHebrew) => {
            setPlacedItems((prev) =>
              prev.map((it) => {
                if (it.instanceId !== instanceId) return it;
                const effW = it.rotationDeg === 90 ? it.depthCm : it.widthCm;
                const effH = it.rotationDeg === 90 ? it.widthCm : it.depthCm;
                return {
                  ...it,
                  xCm: Math.max(0, Math.min(floorPlan.roomWidthCm - effW, Math.round(targetXCm))),
                  yCm: Math.max(0, Math.min(floorPlan.roomDepthCm - effH, Math.round(targetYCm))),
                };
              })
            );
            setSelectedInstanceId(instanceId);
            setFeedback({
              type: 'ok',
              text: `המיקום עודכן אוטומטית לשיפור "${titleHebrew}" — ניתן לרענן את הביקורת המרחבית לבדיקת הציון החדש.`,
            });
            canvasRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }}
        />

        <SmartMeasureTool
          projectMode={projectMode}
          roomType={roomType}
          plannerSourceKind={sourceKind}
          plannerSamplePath={samplePath}
          plannerUploadedDataUrl={uploadedDataUrl}
          onSyncMeasuredFloorPlan={(measuredSpec) => {
            setFloorPlan(measuredSpec);
            setPlacedItems((prev) =>
              prev.map((it) => {
                const effW = it.rotationDeg === 90 ? it.depthCm : it.widthCm;
                const effH = it.rotationDeg === 90 ? it.widthCm : it.depthCm;
                return {
                  ...it,
                  xCm: Math.max(0, Math.min(measuredSpec.roomWidthCm - effW, it.xCm)),
                  yCm: Math.max(0, Math.min(measuredSpec.roomDepthCm - effH, it.yCm)),
                };
              })
            );
            setAnnotations((prev) =>
              prev.map((ann) => ({
                ...ann,
                xCm: Math.max(15, Math.min(measuredSpec.roomWidthCm - 15, ann.xCm)),
                yCm: Math.max(15, Math.min(measuredSpec.roomDepthCm - 15, ann.yCm)),
              }))
            );
            setFeedback({
              type: 'ok',
              text: `מידות Smart Measure (${measuredSpec.roomWidthCm}×${measuredSpec.roomDepthCm} ס"מ) סונכרנו לתוכנית החדר בקנה מידה מדויק.`,
            });
          }}
        />

        <AugmentedRealityPreviewModal
          isOpen={arModalOpen}
          onClose={() => setArModalOpen(false)}
          placedItems={placedItems}
          allPlaceableProducts={placeableProducts}
          initialProductId={arInitialProductId}
          roomWidthCm={floorPlan.roomWidthCm}
          roomDepthCm={floorPlan.roomDepthCm}
          fallbackRoomImageUrl={
            sourceKind === 'upload' && uploadedDataUrl
              ? uploadedDataUrl
              : '/src/assets/images/photo_empty_renovation_1796038260910.jpg'
          }
        />

        <QrInventoryScannerModal
          isOpen={qrScannerOpen}
          onClose={() => setQrScannerOpen(false)}
          products={products}
          placedItems={placedItems}
          selectedItem={selectedItem}
          activeApartment={activeApartment}
          authUser={authUser}
          onLinkToFloorPlan={handleQrLinkToFloorPlan}
        />
      </div>
    </section>
  );
};
