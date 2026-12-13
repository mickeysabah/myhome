import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import {
  X,
  QrCode,
  Camera,
  CameraOff,
  Upload,
  CheckCircle2,
  Link2,
  Plus,
  Download,
  RefreshCw,
  AlertTriangle,
  ScanLine,
  PackageCheck,
  Search,
  Zap,
  ArrowUpLeft,
  Loader2,
} from 'lucide-react';
import type { Apartment, AuthUser, FloorPlanPlacedItem, Product } from '../types';

export interface QrLinkPayload {
  mode: 'link_existing' | 'place_new';
  targetInstanceId?: string;
  product: Product;
  widthCm: number;
  depthCm: number;
  price: number;
  dimensionsLabel: string;
  material: string;
  sku: string;
  qrCodePayload: string;
  qrSerialCode: string;
  alsoRegisterInventory: boolean;
}

interface QrInventoryScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  placedItems: FloorPlanPlacedItem[];
  selectedItem: FloorPlanPlacedItem | null;
  activeApartment: Apartment;
  authUser: AuthUser | null;
  onLinkToFloorPlan: (payload: QrLinkPayload) => Promise<string | void>;
}

interface ParsedQrMatch {
  rawCode: string;
  extractedProductId: string | null;
  matchedProduct: Product | null;
  syntheticProduct: Product;
  widthCm: number;
  depthCm: number;
  heightCm?: number;
  price: number;
  dimensionsLabel: string;
  material: string;
  sku: string;
  serialCode: string;
  matchConfidence: 'exact_catalog' | 'url_or_name' | 'custom_qr';
  syncedFromServer?: boolean;
}

function parseDimsFromText(dimensions: string, category: string): { widthCm: number; depthCm: number; heightCm?: number } {
  const nums = (dimensions.match(/\d+(?:\.\d+)?/g) ?? [])
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n) && n > 0);

  if (nums.length >= 2) {
    const w = Math.max(30, Math.min(420, Math.round(nums[0])));
    const d = Math.max(25, Math.min(320, Math.round(nums[1])));
    const h = nums.length >= 3 ? Math.round(nums[2]) : undefined;
    return { widthCm: w, depthCm: d, heightCm: h };
  }
  if (nums.length === 1) {
    const size = Math.max(35, Math.min(260, Math.round(nums[0])));
    return { widthCm: size, depthCm: size };
  }
  if (category === 'מטבח ונגרות') return { widthCm: 220, depthCm: 80, heightCm: 90 };
  if (category === 'תאורה') return { widthCm: 65, depthCm: 65, heightCm: 35 };
  return { widthCm: 160, depthCm: 90, heightCm: 78 };
}

export function buildProductQrString(product: Product, serialCode?: string): string {
  const dims = parseDimsFromText(product.dimensions, product.category);
  const serial = serialCode || `SN-${product.sku.replace(/[^A-Z0-9-]/gi, '').slice(0, 12)}-${new Date().getFullYear()}`;
  return [
    'MYHOME-QR',
    `ID:${product.id}`,
    `SKU:${product.sku}`,
    `W:${dims.widthCm}`,
    `D:${dims.depthCm}`,
    dims.heightCm ? `H:${dims.heightCm}` : '',
    product.price > 0 ? `P:${Math.round(product.price)}` : '',
    `SN:${serial}`,
  ]
    .filter(Boolean)
    .join('|');
}

function parseScannedQr(
  rawInput: string,
  products: Product[],
  serverProduct?: Product | null
): ParsedQrMatch {
  const raw = rawInput.trim().slice(0, 1200);
  let extractedId = '';
  let extractedSku = '';
  let extractedName = '';
  let extractedStore = '';
  let extractedMaterial = '';
  let extractedSerial = '';
  let extractedPrice = 0;
  let extractedW = 0;
  let extractedD = 0;
  let extractedH = 0;

  // 1. Try JSON QR format
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const obj = JSON.parse(raw) as Record<string, unknown>;
      if (typeof obj.productId === 'string') extractedId = obj.productId.trim();
      if (typeof obj.id === 'string' && !extractedId) extractedId = obj.id.trim();
      if (typeof obj.sku === 'string') extractedSku = obj.sku.trim();
      if (typeof obj.name === 'string') extractedName = obj.name.trim();
      if (typeof obj.storeName === 'string') extractedStore = obj.storeName.trim();
      if (typeof obj.material === 'string') extractedMaterial = obj.material.trim();
      if (typeof obj.serialCode === 'string') extractedSerial = obj.serialCode.trim();
      if (typeof obj.serial === 'string' && !extractedSerial) extractedSerial = obj.serial.trim();
      if (typeof obj.price === 'number' && Number.isFinite(obj.price)) extractedPrice = Math.max(0, Math.round(obj.price));
      if (typeof obj.widthCm === 'number' && Number.isFinite(obj.widthCm)) extractedW = Math.round(obj.widthCm);
      if (typeof obj.depthCm === 'number' && Number.isFinite(obj.depthCm)) extractedD = Math.round(obj.depthCm);
      if (typeof obj.heightCm === 'number' && Number.isFinite(obj.heightCm)) extractedH = Math.round(obj.heightCm);
      if (typeof obj.dimensions === 'string' && (!extractedW || !extractedD)) {
        const parsed = parseDimsFromText(obj.dimensions, 'ריהוט');
        extractedW = extractedW || parsed.widthCm;
        extractedD = extractedD || parsed.depthCm;
        extractedH = extractedH || (parsed.heightCm ?? 0);
      }
    } catch {
      // Fall through to pipe/URL/text parsing
    }
  }

  // 2. Try MYHOME-QR pipe format: MYHOME-QR|ID:...|SKU:...|W:228|D:95|H:83|P:3290|SN:...
  if (raw.toUpperCase().startsWith('MYHOME-QR|')) {
    const parts = raw.split('|').slice(1);
    for (const part of parts) {
      const colonIdx = part.indexOf(':');
      if (colonIdx <= 0) continue;
      const key = part.slice(0, colonIdx).trim().toUpperCase();
      const val = part.slice(colonIdx + 1).trim();
      if (key === 'ID' || key === 'PID' || key === 'PRODUCTID') extractedId = val;
      if (key === 'SKU') extractedSku = val;
      if (key === 'NAME') extractedName = val;
      if (key === 'MAT' || key === 'MATERIAL') extractedMaterial = val;
      if (key === 'SN' || key === 'SERIAL') extractedSerial = val;
      if (key === 'P' || key === 'PRICE') {
        const num = Number(val);
        if (Number.isFinite(num) && num >= 0) extractedPrice = Math.round(num);
      }
      if (key === 'W') extractedW = Number(val) || extractedW;
      if (key === 'D') extractedD = Number(val) || extractedD;
      if (key === 'H') extractedH = Number(val) || extractedH;
    }
  }

  // 3. Try URL query params or product paths (?productId=, ?id=, ?sku=, /products/<id>)
  let decodedQuery = raw.toLowerCase();
  try {
    const parsedUrl = new URL(raw);
    if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
      const qpId =
        parsedUrl.searchParams.get('productId') ??
        parsedUrl.searchParams.get('product_id') ??
        parsedUrl.searchParams.get('id') ??
        '';
      const qpSku = parsedUrl.searchParams.get('sku') ?? '';
      if (qpId && !extractedId) extractedId = qpId.trim();
      if (qpSku && !extractedSku) extractedSku = qpSku.trim();

      const pathMatch = /\/(?:products?|items?|p)\/([A-Za-z0-9_-]{2,80})/i.exec(parsedUrl.pathname);
      if (pathMatch?.[1] && !extractedId) {
        extractedId = pathMatch[1].trim();
      }
      const qParam = parsedUrl.searchParams.get('q') ?? '';
      decodedQuery = decodeURIComponent(`${qParam} ${parsedUrl.pathname}`).toLowerCase();
    }
  } catch {
    // Not a URL
  }

  // 4. Match against authoritative server product or local catalog
  const normRaw = raw.toLowerCase();
  let matched: Product | null = serverProduct ?? null;
  let confidence: ParsedQrMatch['matchConfidence'] = serverProduct ? 'exact_catalog' : 'custom_qr';

  if (!matched && extractedId) {
    matched = products.find((p) => p.id.toLowerCase() === extractedId.toLowerCase()) ?? null;
    if (matched) confidence = 'exact_catalog';
  }
  if (!matched && extractedSku) {
    matched = products.find((p) => p.sku.toLowerCase() === extractedSku.toLowerCase()) ?? null;
    if (matched) confidence = 'exact_catalog';
  }
  if (!matched) {
    matched =
      products.find(
        (p) =>
          p.id.toLowerCase() === normRaw ||
          p.sku.toLowerCase() === normRaw ||
          (normRaw.length >= 4 && p.sku.toLowerCase().includes(normRaw))
      ) ?? null;
    if (matched) confidence = 'exact_catalog';
  }
  if (!matched) {
    matched =
      products.find((p) => {
        if (p.externalUrl && p.externalUrl.toLowerCase() === normRaw) return true;
        const nameLower = p.name.toLowerCase();
        const modelTokens = nameLower.match(/[a-z\u00c0-\u024f]{4,}/g) ?? [];
        if (modelTokens.some((tok) => decodedQuery.includes(tok))) return true;
        if (extractedName && nameLower.includes(extractedName.toLowerCase())) return true;
        return decodedQuery.length >= 4 && nameLower.includes(decodedQuery);
      }) ?? null;
    if (matched) confidence = 'url_or_name';
  }

  if (matched) {
    const parsedDims = parseDimsFromText(matched.dimensions, matched.category);
    const finalW = extractedW > 20 ? Math.min(450, extractedW) : parsedDims.widthCm;
    const finalD = extractedD > 20 ? Math.min(350, extractedD) : parsedDims.depthCm;
    const finalH = extractedH > 0 ? extractedH : parsedDims.heightCm;
    const dimensionsLabel = finalH ? `${finalW}×${finalD}×${finalH} ס"מ` : `${finalW}×${finalD} ס"מ`;
    const finalPrice = matched.price > 0 ? matched.price : extractedPrice;

    return {
      rawCode: raw,
      extractedProductId: matched.id,
      matchedProduct: matched,
      syntheticProduct: matched,
      widthCm: finalW,
      depthCm: finalD,
      heightCm: finalH,
      price: finalPrice,
      dimensionsLabel,
      material: extractedMaterial || matched.material,
      sku: extractedSku || matched.sku,
      serialCode: extractedSerial || `QR-${matched.sku}`,
      matchConfidence: confidence,
      syncedFromServer: Boolean(serverProduct),
    };
  }

  // 5. Fallback: Physical furniture item from external QR with extracted or default dims
  const fallbackDims = parseDimsFromText(raw, 'ריהוט');
  const finalW = extractedW > 20 ? Math.min(450, extractedW) : fallbackDims.widthCm;
  const finalD = extractedD > 20 ? Math.min(350, extractedD) : fallbackDims.depthCm;
  const finalH = extractedH > 0 ? extractedH : fallbackDims.heightCm;
  const skuFallback = extractedSku || `QR-${raw.replace(/[^A-Z0-9]/gi, '').slice(0, 8).toUpperCase() || 'ITEM'}`;
  const dimsLabel = finalH ? `${finalW}×${finalD}×${finalH} ס"מ` : `${finalW}×${finalD} ס"מ`;

  const syntheticProduct: Product = {
    id: extractedId || `qr-custom-${Date.now()}`,
    sku: skuFallback,
    name: extractedName || `פריט פיזי נסרק (${skuFallback})`,
    storeId: 'store-qr-physical',
    storeName: extractedStore || 'פריט פיזי מאומת ב-QR',
    category: 'ריהוט',
    price: extractedPrice,
    unit: 'יחידה',
    stock: 1,
    leadTimeDays: 0,
    dimensions: dimsLabel,
    material: extractedMaterial || 'מפרט נסרק מתווית פיזית',
    colorHex: '#C5B8A5',
    suitableFor: ['contractor', 'renovation'],
    description: `פריט שנסרק ישירות מהשטח באמצעות קוד QR (${raw.slice(0, 80)}).`,
  };

  return {
    rawCode: raw,
    extractedProductId: extractedId || syntheticProduct.id,
    matchedProduct: null,
    syntheticProduct,
    widthCm: finalW,
    depthCm: finalD,
    heightCm: finalH,
    price: extractedPrice,
    dimensionsLabel: dimsLabel,
    material: syntheticProduct.material,
    sku: skuFallback,
    serialCode: extractedSerial || skuFallback,
    matchConfidence: 'custom_qr',
    syncedFromServer: false,
  };
}

export const QrInventoryScannerModal: React.FC<QrInventoryScannerModalProps> = ({
  isOpen,
  onClose,
  products,
  placedItems,
  selectedItem,
  activeApartment,
  authUser,
  onLinkToFloorPlan,
}) => {
  const [activeTab, setActiveTab] = useState<'camera' | 'labels' | 'linked'>('camera');
  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'active' | 'error'>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');

  const [manualInput, setManualInput] = useState('');
  const [scanResult, setScanResult] = useState<ParsedQrMatch | null>(null);
  const [editWidthCm, setEditWidthCm] = useState<number>(160);
  const [editDepthCm, setEditDepthCm] = useState<number>(90);
  const [editPrice, setEditPrice] = useState<number>(0);
  const [editMaterial, setEditMaterial] = useState<string>('');
  const [editSerial, setEditSerial] = useState<string>('');
  const [targetExistingId, setTargetExistingId] = useState<string>('');
  const [alsoRegisterInventory, setAlsoRegisterInventory] = useState<boolean>(false);
  const [autoInjectOnScan, setAutoInjectOnScan] = useState<boolean>(true);
  const [resolvingSpecs, setResolvingSpecs] = useState<boolean>(false);
  const [lastInjectedInstanceId, setLastInjectedInstanceId] = useState<string | null>(null);
  const [sessionInjectedCount, setSessionInjectedCount] = useState<number>(0);
  const [linking, setLinking] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Printable QR Label studio state
  const [labelSearch, setLabelSearch] = useState('');
  const [selectedLabelProductId, setSelectedLabelProductId] = useState<string>('');
  const [generatedQrDataUrl, setGeneratedQrDataUrl] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastDecodedRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const autoInjectRef = useRef<boolean>(autoInjectOnScan);
  autoInjectRef.current = autoInjectOnScan;

  const placeableCatalog = useMemo(
    () =>
      products.filter(
        (p) => p.category === 'ריהוט' || p.category === 'מטבח ונגרות' || p.category === 'תאורה'
      ),
    [products]
  );

  const filteredLabelCatalog = useMemo(() => {
    const q = labelSearch.trim().toLowerCase();
    if (!q) return placeableCatalog;
    return placeableCatalog.filter((p) =>
      `${p.name} ${p.sku} ${p.id} ${p.storeName} ${p.dimensions}`.toLowerCase().includes(q)
    );
  }, [placeableCatalog, labelSearch]);

  const selectedLabelProduct = useMemo(() => {
    return (
      placeableCatalog.find((p) => p.id === selectedLabelProductId) ??
      placeableCatalog.find((p) => p.storeId === 'store-ikea') ??
      placeableCatalog[0] ??
      null
    );
  }, [placeableCatalog, selectedLabelProductId]);

  const linkedPlacedItems = useMemo(
    () => placedItems.filter((it) => it.qrLinked),
    [placedItems]
  );

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraState('idle');
  }, []);

  const handleDecodedCode = useCallback(
    async (code: string) => {
      const cleaned = code.trim();
      if (!cleaned) return;
      const now = Date.now();
      if (lastDecodedRef.current.code === cleaned && now - lastDecodedRef.current.at < 2500) {
        return;
      }
      lastDecodedRef.current = { code: cleaned, at: now };
      setStatusMessage(null);
      setLastInjectedInstanceId(null);
      setResolvingSpecs(true);

      // Resolve authoritative live specs (price, stock, dimensions, material) from server DB
      let serverProduct: Product | null = null;
      try {
        const res = await fetch(`/api/products/lookup?code=${encodeURIComponent(cleaned)}`);
        if (res.ok) {
          const data = (await res.json()) as { matched?: boolean; product?: Product | null };
          if (data.matched && data.product) {
            serverProduct = data.product;
          }
        }
      } catch {
        // Fallback smoothly to client catalog
      } finally {
        setResolvingSpecs(false);
      }

      const parsed = parseScannedQr(cleaned, products, serverProduct);
      setScanResult(parsed);
      setEditWidthCm(parsed.widthCm);
      setEditDepthCm(parsed.depthCm);
      setEditPrice(parsed.price);
      setEditMaterial(parsed.material);
      setEditSerial(parsed.serialCode);

      // Suggest linking to an existing placed item if same productId or currently selected item
      const samePlaced = parsed.matchedProduct
        ? placedItems.find((it) => it.productId === parsed.matchedProduct!.id && !it.qrLinked) ??
          placedItems.find((it) => it.productId === parsed.matchedProduct!.id)
        : null;
      if (samePlaced) {
        setTargetExistingId(samePlaced.instanceId);
      } else if (selectedItem) {
        setTargetExistingId(selectedItem.instanceId);
      } else {
        setTargetExistingId('');
      }

      // Automatic direct injection into the current floor plan layout
      if (autoInjectRef.current) {
        setLinking(true);
        try {
          const createdId = await onLinkToFloorPlan({
            mode: 'place_new',
            product: parsed.matchedProduct ?? parsed.syntheticProduct,
            widthCm: parsed.widthCm,
            depthCm: parsed.depthCm,
            price: parsed.price,
            dimensionsLabel: parsed.dimensionsLabel,
            material: parsed.material,
            sku: parsed.sku,
            qrCodePayload: parsed.rawCode,
            qrSerialCode: parsed.serialCode,
            alsoRegisterInventory: false,
          });
          if (typeof createdId === 'string' && createdId) {
            setLastInjectedInstanceId(createdId);
            setTargetExistingId(createdId);
          }
          setSessionInjectedCount((c) => c + 1);
          setStatusMessage({
            type: 'ok',
            text: `זוהה מזהה מוצר ${parsed.extractedProductId ?? parsed.sku} והוזרק אוטומטית לתוכנית: "${parsed.syntheticProduct.name}" (${parsed.widthCm}×${parsed.depthCm} ס״מ · ₪${parsed.price.toLocaleString('he-IL')}).`,
          });
        } catch (err) {
          setStatusMessage({
            type: 'err',
            text: err instanceof Error ? err.message : 'שגיאה בהזרקה אוטומטית של הפריט לתוכנית החדר.',
          });
        } finally {
          setLinking(false);
        }
      }
    },
    [products, placedItems, selectedItem, onLinkToFloorPlan]
  );

  const startCamera = useCallback(async () => {
    stopCamera();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraState('error');
      setCameraError('הדפדפן או המסגרת הנוכחית אינם תומכים בגישה ישירה למצלמה. ניתן להעלות תמונת QR או לסרוק מתוויות הקטלוג.');
      return;
    }

    setCameraState('starting');
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;

      const video = videoRef.current;
      if (!video) {
        stopCamera();
        return;
      }
      video.srcObject = stream;
      video.setAttribute('playsinline', 'true');
      await video.play();
      setCameraState('active');

      // Optional native BarcodeDetector if browser supports it
      type BarcodeDetectorLike = {
        detect: (source: CanvasImageSource) => Promise<Array<{ rawValue?: string }>>;
      };
      const NativeDetector = (window as unknown as { BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike })
        .BarcodeDetector;
      let detector: BarcodeDetectorLike | null = null;
      if (NativeDetector) {
        try {
          detector = new NativeDetector({ formats: ['qr_code'] });
        } catch {
          detector = null;
        }
      }

      let frameCounter = 0;
      const scanFrame = async () => {
        if (!streamRef.current || !videoRef.current || !canvasRef.current) return;
        const vid = videoRef.current;
        if (vid.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA && vid.videoWidth > 0 && vid.videoHeight > 0) {
          frameCounter += 1;
          // Decode every 4th animation frame (~15fps) to keep CPU smooth
          if (frameCounter % 4 === 0) {
            const canvas = canvasRef.current;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              const targetW = Math.min(720, vid.videoWidth);
              const scale = targetW / vid.videoWidth;
              const targetH = Math.round(vid.videoHeight * scale);
              if (canvas.width !== targetW || canvas.height !== targetH) {
                canvas.width = targetW;
                canvas.height = targetH;
              }
              ctx.drawImage(vid, 0, 0, targetW, targetH);

              let foundCode: string | null = null;
              if (detector) {
                try {
                  const detections = await detector.detect(canvas);
                  if (detections?.[0]?.rawValue) {
                    foundCode = detections[0].rawValue;
                  }
                } catch {
                  // Fallback to jsQR
                }
              }
              if (!foundCode) {
                const imgData = ctx.getImageData(0, 0, targetW, targetH);
                const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
                  inversionAttempts: 'dontInvert',
                });
                if (decoded?.data) {
                  foundCode = decoded.data;
                }
              }

              if (foundCode) {
                void handleDecodedCode(foundCode);
              }
            }
          }
        }
        rafRef.current = requestAnimationFrame(() => {
          void scanFrame();
        });
      };

      rafRef.current = requestAnimationFrame(() => {
        void scanFrame();
      });
    } catch (err) {
      stopCamera();
      setCameraState('error');
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('denied') || msg.toLowerCase().includes('permission')) {
        setCameraError('הרשאת המצלמה נדחתה. אשרו גישה למצלמה בדפדפן, או העלו צילום של קוד ה-QR מהגלריה.');
      } else {
        setCameraError('לא נמצאה מצלמה זמינה במכשיר זה. ניתן להעלות תמונת QR, להזין מק״ט, או להפיק ולסרוק תוויות בלשונית "תוויות QR".');
      }
    }
  }, [facingMode, handleDecodedCode, stopCamera]);

  // Start/stop camera when modal opens or switches tab
  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }
    if (activeTab === 'camera') {
      void startCamera();
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [isOpen, activeTab, startCamera, stopCamera]);

  // Generate scannable QR image for selected catalog label
  useEffect(() => {
    if (!isOpen || !selectedLabelProduct) return;
    let cancelled = false;
    const qrText = buildProductQrString(selectedLabelProduct);
    QRCode.toDataURL(qrText, {
      width: 220,
      margin: 2,
      color: { dark: '#222222', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setGeneratedQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setGeneratedQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, selectedLabelProduct]);

  function handleUploadQrPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMessage(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const img = new Image();
      img.onload = () => {
        const off = document.createElement('canvas');
        const maxDim = 1000;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        off.width = Math.max(1, Math.round(img.width * scale));
        off.height = Math.max(1, Math.round(img.height * scale));
        const ctx = off.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, off.width, off.height);
        const imgData = ctx.getImageData(0, 0, off.width, off.height);
        const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (decoded?.data) {
          void handleDecodedCode(decoded.data);
        } else {
          setStatusMessage({
            type: 'err',
            text: 'לא זוהה קוד QR ברור בתמונה שהועלתה. נסו צילום קרוב וחד יותר של התווית.',
          });
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!manualInput.trim()) return;
    void handleDecodedCode(manualInput.trim());
  }

  async function handleConfirmLink(mode: 'link_existing' | 'place_new', overrideTargetId?: string) {
    if (!scanResult) return;
    setLinking(true);
    setStatusMessage(null);
    try {
      const safeW = Math.max(25, Math.min(450, Math.round(editWidthCm) || scanResult.widthCm));
      const safeD = Math.max(20, Math.min(350, Math.round(editDepthCm) || scanResult.depthCm));
      const safePrice = Math.max(0, Math.round(editPrice));
      const dimsText = scanResult.heightCm
        ? `${safeW}×${safeD}×${scanResult.heightCm} ס"מ`
        : `${safeW}×${safeD} ס"מ`;

      const targetId = overrideTargetId ?? (mode === 'link_existing' ? targetExistingId || undefined : undefined);

      const createdId = await onLinkToFloorPlan({
        mode,
        targetInstanceId: targetId,
        product: scanResult.matchedProduct ?? { ...scanResult.syntheticProduct, price: safePrice },
        widthCm: safeW,
        depthCm: safeD,
        price: safePrice,
        dimensionsLabel: dimsText,
        material: editMaterial.trim() || scanResult.material,
        sku: scanResult.sku,
        qrCodePayload: scanResult.rawCode,
        qrSerialCode: editSerial.trim() || scanResult.serialCode,
        alsoRegisterInventory: alsoRegisterInventory && Boolean(scanResult.matchedProduct && authUser),
      });

      if (mode === 'place_new') {
        if (typeof createdId === 'string' && createdId) {
          setLastInjectedInstanceId(createdId);
          setTargetExistingId(createdId);
        }
        setSessionInjectedCount((c) => c + 1);
      }

      setStatusMessage({
        type: 'ok',
        text:
          mode === 'link_existing'
            ? `מפרט הפריט "${scanResult.syntheticProduct.name}" עודכן בתוכנית (${safeW}×${safeD} ס״מ · ₪${safePrice.toLocaleString('he-IL')}).`
            : `הפריט "${scanResult.syntheticProduct.name}" הוזרק לתוכנית החדר עם מידות ${safeW}×${safeD} ס״מ ומחיר ₪${safePrice.toLocaleString('he-IL')}.`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'שגיאה בקישור הפריט לתוכנית החדר.',
      });
    } finally {
      setLinking(false);
    }
  }

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="סורק QR למלאי ריהוט פיזי"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#DCDAD3] bg-[#FAF9F7] shadow-2xl">
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E3DDD2] bg-white px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1E6B4F] text-white">
              <QrCode className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-xl font-medium text-[#222222]">
                סורק QR למלאי וקישור ריהוט פיזי לתוכנית
              </h3>
              <p className="text-xs text-[#595959]">
                סרקו קוד QR מתווית רהיט בשטח או באולם התצוגה לקישור מיידי של המידות, החומרים והמק״ט לתוכנית {activeApartment.title}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#DCDAD3] bg-white text-[#595959] transition-colors hover:border-[#1E6B4F] hover:text-[#222222]"
            aria-label="סגור סורק QR"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Clean Segmented Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3DDD2] bg-[#F5F2EB] px-6 py-2.5">
          <div className="inline-flex rounded-lg border border-[#D9D3C7] bg-white p-1">
            <button
              type="button"
              onClick={() => setActiveTab('camera')}
              className={`flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                activeTab === 'camera'
                  ? 'bg-[#1E6B4F] text-white'
                  : 'text-[#595959] hover:text-[#222222]'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              <span>סריקת מצלמה / תמונה</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('labels')}
              className={`flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                activeTab === 'labels'
                  ? 'bg-[#1E6B4F] text-white'
                  : 'text-[#595959] hover:text-[#222222]'
              }`}
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>תוויות QR להדפסה ובדיקה</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('linked')}
              className={`flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                activeTab === 'linked'
                  ? 'bg-[#1E6B4F] text-white'
                  : 'text-[#595959] hover:text-[#222222]'
              }`}
            >
              <PackageCheck className="h-3.5 w-3.5" />
              <span>פריטים מקושרים בתוכנית ({linkedPlacedItems.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#D9D3C7] bg-white px-3 py-1.5 text-xs font-medium text-[#222222] transition-colors hover:border-[#1E6B4F]">
              <input
                type="checkbox"
                checked={autoInjectOnScan}
                onChange={(e) => setAutoInjectOnScan(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-[#C6C2B8] accent-[#1E6B4F]"
              />
              <Zap className="h-3.5 w-3.5 text-[#1E6B4F]" />
              <span>הזרקה אוטומטית לתוכנית בסריקה</span>
            </label>
            <div className="text-xs text-[#595959]">
              מאמת: <strong className="text-[#222222]">{authUser?.name ?? 'מתכנן אורח'}</strong>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {statusMessage && (
            <div
              className={`mb-5 flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
                statusMessage.type === 'ok'
                  ? 'border-[#8AB89E] bg-[#EEF6F1] text-[#1E4D36]'
                  : 'border-[#E5A99C] bg-[#FFF4F1] text-[#9A3412]'
              }`}
            >
              {statusMessage.type === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              <span>{statusMessage.text}</span>
            </div>
          )}

          {activeTab === 'camera' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Camera Viewport + Upload / Manual Input (7 cols) */}
              <div className="space-y-4 lg:col-span-7">
                <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-[#DCDAD3] bg-[#222222]">
                  <video
                    ref={videoRef}
                    muted
                    playsInline
                    className={`h-full w-full object-cover ${cameraState === 'active' ? 'opacity-100' : 'opacity-0'}`}
                  />
                  <canvas ref={canvasRef} className="hidden" />

                  {/* Viewfinder Corners Overlay */}
                  {cameraState === 'active' && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="relative h-56 w-56">
                        <div className="absolute top-0 right-0 h-8 w-8 border-t-3 border-r-3 border-[#4ADE80]" />
                        <div className="absolute top-0 left-0 h-8 w-8 border-t-3 border-l-3 border-[#4ADE80]" />
                        <div className="absolute right-0 bottom-0 h-8 w-8 border-r-3 border-b-3 border-[#4ADE80]" />
                        <div className="absolute bottom-0 left-0 h-8 w-8 border-b-3 border-l-3 border-[#4ADE80]" />
                        <div className="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 bg-[#4ADE80]/80 shadow-[0_0_12px_rgba(74,222,128,0.85)]" />
                      </div>
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent px-4 py-3 text-center text-xs text-white">
                        כוונו את המצלמה לקוד ה-QR שעל הרהיט או על אריזת המוצר — הזיהוי מתבצע אוטומטית
                      </div>
                    </div>
                  )}

                  {cameraState === 'starting' && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-white/85">
                      <ScanLine className="h-8 w-8 text-[#4ADE80]" />
                      <span>מפעיל מצלמת מכשיר לסריקת QR...</span>
                    </div>
                  )}

                  {(cameraState === 'error' || cameraState === 'idle') && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-white">
                      <CameraOff className="h-9 w-9 text-[#D9B88C]" />
                      <div className="max-w-md text-xs leading-relaxed text-white/85">
                        {cameraError ?? 'המצלמה מושהה כרגע. לחצו להפעלת הסורק או העלו צילום של קוד QR.'}
                      </div>
                      <button
                        type="button"
                        onClick={() => void startCamera()}
                        className="btn-primary px-4 py-2 text-xs"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        <span>הפעל מצלמה שוב</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Camera Controls + Upload QR Photo */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                      className="btn-secondary px-3 py-2 text-xs whitespace-nowrap"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>החלף מצלמה ({facingMode === 'environment' ? 'אחורית' : 'קדמית'})</span>
                    </button>

                    <label className="btn-secondary cursor-pointer px-3 py-2 text-xs whitespace-nowrap">
                      <Upload className="h-3.5 w-3.5 text-[#1E6B4F]" />
                      <span>סרוק מקובץ תמונה של QR</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleUploadQrPhoto}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('labels')}
                    className="text-xs font-medium text-[#1E6B4F] underline underline-offset-2 hover:text-[#144935]"
                  >
                    אין תווית לידך? הפק וסרוק תווית מהקטלוג
                  </button>
                </div>

                {/* Manual QR / SKU / IKEA URL Entry */}
                <form
                  onSubmit={handleManualSubmit}
                  className="rounded-xl border border-[#DFD9CD] bg-white p-4"
                >
                  <label className="mb-1.5 block text-xs font-semibold text-[#222222]">
                    הזנה ידנית של קוד QR, מק״ט מוצר או קישור איקאה
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={manualInput}
                      onChange={(e) => setManualInput(e.target.value)}
                      placeholder="למשל: IK-KIVIK-3, AF-SF-240, קישור IKEA או מחרוזת MYHOME-QR"
                      className="flex-1 rounded-lg border border-[#DCDAD3] px-3 py-2 text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                    />
                    <button type="submit" className="btn-primary px-4 py-2 text-xs whitespace-nowrap">
                      <Search className="h-3.5 w-3.5" />
                      <span>זהה וקשר מפרט</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Right Column: Captured Spec Sheet & Floor Plan Link Controls (5 cols) */}
              <div className="rounded-xl border border-[#DFD9CD] bg-white p-5 lg:col-span-5">
                {!scanResult ? (
                  <div className="flex h-full flex-col items-center justify-center py-10 text-center">
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#DCE4E6] bg-[#F4FAF7] text-[#1E6B4F]">
                      <ScanLine className="h-7 w-7" />
                    </div>
                    <h4 className="mt-4 text-sm font-semibold text-[#222222]">ממתין לסריקת קוד QR של רהיט</h4>
                    <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-[#595959]">
                      מיד עם זיהוי ה-QR יוצגו כאן המידות המדויקות בס״מ, החומר, המק״ט והחנות — וניתן יהיה לקשר לפריט קיים או להציב אותו בתוכנית.
                    </p>

                    {/* Quick 1-click sample scans from real catalog */}
                    <div className="mt-6 w-full border-t border-[#ECE7DD] pt-4 text-right">
                      <div className="mb-2 text-[11px] font-semibold text-[#595959]">
                        דוגמאות סריקה מהירה מתוויות ריהוט אמיתיות:
                      </div>
                      <div className="space-y-1.5">
                        {placeableCatalog.slice(0, 3).map((prod) => (
                          <button
                            key={prod.id}
                            type="button"
                            onClick={() => void handleDecodedCode(buildProductQrString(prod))}
                            className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#E6E5E0] bg-[#FAF9F7] px-3 py-2 text-right text-xs transition-colors hover:border-[#1E6B4F] hover:bg-white"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-medium text-[#222222]">{prod.name}</div>
                              <div className="font-mono-nums text-[10px] text-[#595959]">
                                {prod.id} · {prod.dimensions} · ₪{prod.price.toLocaleString('he-IL')}
                              </div>
                            </div>
                            <span className="shrink-0 text-[11px] font-medium text-[#1E6B4F]">סרוק</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {resolvingSpecs && (
                      <div className="flex items-center gap-2 rounded-lg border border-[#C6D5D8] bg-[#F4F8F9] px-3 py-2 text-xs text-[#1E6B4F]">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>שולף מפרט חי, מחיר ומלאי מהשרת...</span>
                      </div>
                    )}

                    <div className="border-b border-[#ECE7DD] pb-3">
                      <div className="flex items-center justify-between gap-2 text-xs text-[#2D6A4F]">
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {scanResult.matchConfidence === 'exact_catalog'
                            ? 'מזהה מוצר אומת מול מלאי הקניון'
                            : scanResult.matchConfidence === 'url_or_name'
                              ? 'זוהה פריט תואם לפי קישור / דגם'
                              : 'נקלט מפרט פיזי חדש מתווית QR'}
                        </span>
                        <span className="font-mono-nums text-[#595959]">{scanResult.sku}</span>
                      </div>

                      <h4 className="mt-1.5 text-base font-semibold text-[#222222]">
                        {scanResult.syntheticProduct.name}
                      </h4>
                      <div className="mt-0.5 text-xs text-[#595959]">
                        {scanResult.syntheticProduct.storeName}
                        {scanResult.matchedProduct && (
                          <>
                            {' · '}
                            <span>מלאי: {scanResult.matchedProduct.stock} {scanResult.matchedProduct.unit}</span>
                            {scanResult.matchedProduct.leadTimeDays > 0 && (
                              <span> · אספקה {scanResult.matchedProduct.leadTimeDays} ימים</span>
                            )}
                          </>
                        )}
                      </div>

                      {/* Extracted Product ID & Key Spatial/Price Spec Grid */}
                      <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-[#E6E2D8] bg-[#FAF9F7] p-2.5 text-center">
                        <div>
                          <div className="text-[10px] text-[#595959]">מזהה מוצר (ID)</div>
                          <div dir="ltr" className="truncate font-mono-nums text-[11px] font-semibold text-[#222222]">
                            {scanResult.extractedProductId ?? scanResult.syntheticProduct.id}
                          </div>
                        </div>
                        <div className="border-x border-[#E6E2D8] px-1">
                          <div className="text-[10px] text-[#595959]">מידות בתוכנית</div>
                          <div className="font-mono-nums text-[11px] font-semibold text-[#1E6B4F]">
                            {editWidthCm}×{editDepthCm} ס״מ
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[#595959]">מחיר</div>
                          <div className="font-mono-nums text-[11px] font-bold text-[#222222]">
                            ₪{editPrice.toLocaleString('he-IL')}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Editable Captured Exact Dimensions, Price & Physical Specs */}
                    <div className="space-y-3">
                      <div className="grid grid-cols-3 gap-2.5">
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-[#595959]">
                            רוחב (ס״מ)
                          </label>
                          <input
                            type="number"
                            min={25}
                            max={450}
                            value={editWidthCm}
                            onChange={(e) => setEditWidthCm(Number(e.target.value) || 0)}
                            className="w-full rounded-lg border border-[#DCDAD3] px-2.5 py-1.5 font-mono-nums text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-[#595959]">
                            עומק (ס״מ)
                          </label>
                          <input
                            type="number"
                            min={20}
                            max={350}
                            value={editDepthCm}
                            onChange={(e) => setEditDepthCm(Number(e.target.value) || 0)}
                            className="w-full rounded-lg border border-[#DCDAD3] px-2.5 py-1.5 font-mono-nums text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-[#595959]">
                            מחיר (₪)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={500000}
                            value={editPrice}
                            onChange={(e) => setEditPrice(Math.max(0, Number(e.target.value) || 0))}
                            className="w-full rounded-lg border border-[#DCDAD3] px-2.5 py-1.5 font-mono-nums text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#595959]">
                          חומר ומפרט פיזי שנקלטו
                        </label>
                        <input
                          type="text"
                          value={editMaterial}
                          onChange={(e) => setEditMaterial(e.target.value)}
                          className="w-full rounded-lg border border-[#DCDAD3] px-3 py-1.5 text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#595959]">
                          קוד סידורי / תווית אצווה מהשטח
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={editSerial}
                          onChange={(e) => setEditSerial(e.target.value)}
                          className="w-full rounded-lg border border-[#DCDAD3] px-3 py-1.5 font-mono-nums text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                        />
                      </div>

                      {/* Optional Link to Existing Floor Plan Item */}
                      {placedItems.length > 0 && !lastInjectedInstanceId && (
                        <div className="rounded-lg border border-[#E5E0D6] bg-[#FAF9F7] p-3">
                          <label className="mb-1 block text-[11px] font-semibold text-[#222222]">
                            קשר לפריט שכבר מוקם בתוכנית (אופציונלי)
                          </label>
                          <select
                            value={targetExistingId}
                            onChange={(e) => setTargetExistingId(e.target.value)}
                            className="w-full rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-[#222222] outline-none focus:border-[#1E6B4F]"
                          >
                            <option value="">— בחר פריט קיים בתוכנית לקישור —</option>
                            {placedItems.map((it) => (
                              <option key={it.instanceId} value={it.instanceId}>
                                {it.name} ({it.widthCm}×{it.depthCm} ס״מ{it.qrLinked ? ' · מקושר' : ''})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {scanResult.matchedProduct && authUser && (
                        <label className="flex cursor-pointer items-center gap-2 text-xs text-[#3C4F56]">
                          <input
                            type="checkbox"
                            checked={alsoRegisterInventory}
                            onChange={(e) => setAlsoRegisterInventory(e.target.checked)}
                            className="h-4 w-4 rounded border-[#D4D2CB] accent-[#1E6B4F]"
                          />
                          <span>הזמן/עדכן גם במלאי הבית של {activeApartment.title}</span>
                        </label>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="space-y-2 border-t border-[#ECE7DD] pt-3">
                      {lastInjectedInstanceId ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              stopCamera();
                              onClose();
                            }}
                            className="btn-primary w-full justify-center py-2.5 text-xs"
                          >
                            <ArrowUpLeft className="h-4 w-4" />
                            <span>
                              צפה בפריט על תוכנית החדר ({sessionInjectedCount} הוזרקו בסשן זה)
                            </span>
                          </button>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={linking}
                              onClick={() => void handleConfirmLink('link_existing', lastInjectedInstanceId)}
                              className="btn-secondary justify-center py-2 text-[11px]"
                            >
                              <Link2 className="h-3.5 w-3.5" />
                              <span>עדכן מפרט שהוזרק</span>
                            </button>
                            <button
                              type="button"
                              disabled={linking}
                              onClick={() => void handleConfirmLink('place_new')}
                              className="btn-secondary justify-center py-2 text-[11px]"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>הוסף יחידה נוספת</span>
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={linking}
                            onClick={() => void handleConfirmLink('place_new')}
                            className="btn-primary w-full justify-center py-2.5 text-xs"
                          >
                            <Plus className="h-4 w-4" />
                            <span>{linking ? 'מזריק לתוכנית...' : 'הזרק מידות, מחיר ומפרט לתוכנית החדר'}</span>
                          </button>

                          {targetExistingId && (
                            <button
                              type="button"
                              disabled={linking}
                              onClick={() => void handleConfirmLink('link_existing')}
                              className="btn-warm w-full justify-center py-2 text-xs"
                            >
                              <Link2 className="h-3.5 w-3.5" />
                              <span>קשר לפריט הנבחר ועדכן מידות, מחיר ומפרט</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'labels' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Product Picker (7 cols) */}
              <div className="space-y-3 lg:col-span-7">
                <div className="relative">
                  <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7B80]" />
                  <input
                    type="search"
                    value={labelSearch}
                    onChange={(e) => setLabelSearch(e.target.value)}
                    placeholder="חפש פריט (למשל KIVIK, BESTÅ, ספה, שולחן) להפקת תווית QR..."
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white py-2 pr-9 pl-3 text-xs outline-none focus:border-[#1E6B4F]"
                  />
                </div>

                <div className="max-h-[400px] space-y-2 overflow-y-auto pl-1">
                  {filteredLabelCatalog.map((prod) => {
                    const isSelected = selectedLabelProduct?.id === prod.id;
                    return (
                      <button
                        key={prod.id}
                        type="button"
                        onClick={() => setSelectedLabelProductId(prod.id)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-right transition-colors ${
                          isSelected
                            ? 'border-[#1E6B4F] bg-[#EDF5F1]'
                            : 'border-[#E6E5E0] bg-white hover:border-[#1E6B4F]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-[#222222]">{prod.name}</div>
                          <div className="mt-0.5 text-[11px] text-[#595959]">
                            {prod.storeName} · <span className="font-mono-nums">{prod.sku}</span> · {prod.dimensions}
                          </div>
                        </div>
                        <span className="shrink-0 font-mono-nums text-xs font-semibold text-[#1E6B4F]">
                          ₪{prod.price.toLocaleString('he-IL')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Generated Printable QR Sticker Preview (5 cols) */}
              <div className="flex flex-col items-center justify-between rounded-xl border border-[#DFD9CD] bg-white p-6 text-center lg:col-span-5">
                {selectedLabelProduct ? (
                  <>
                    <div>
                      <div className="text-xs font-medium text-[#1E6B4F]">{selectedLabelProduct.storeName}</div>
                      <h4 className="mt-1 text-sm font-semibold text-[#222222]">{selectedLabelProduct.name}</h4>
                      <div className="mt-0.5 font-mono-nums text-xs text-[#595959]">
                        ID: {selectedLabelProduct.id} · {selectedLabelProduct.sku}
                      </div>
                      <div className="mt-0.5 font-mono-nums text-xs font-semibold text-[#1E6B4F]">
                        {selectedLabelProduct.dimensions} · ₪{selectedLabelProduct.price.toLocaleString('he-IL')}
                      </div>
                    </div>

                    <div className="my-5 rounded-xl border border-[#E6E5E0] bg-white p-3 shadow-2xs">
                      {generatedQrDataUrl ? (
                        <img
                          src={generatedQrDataUrl}
                          alt={`קוד QR עבור ${selectedLabelProduct.name}`}
                          className="h-48 w-48"
                        />
                      ) : (
                        <div className="flex h-48 w-48 items-center justify-center text-xs text-[#595959]">
                          מייצר קוד QR...
                        </div>
                      )}
                    </div>

                    <div className="w-full space-y-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('camera');
                          void handleDecodedCode(buildProductQrString(selectedLabelProduct));
                        }}
                        className="btn-primary w-full justify-center py-2.5 text-xs"
                      >
                        <ScanLine className="h-3.5 w-3.5" />
                        <span>סרוק תווית זו והזרק לתוכנית עכשיו</span>
                      </button>

                      {generatedQrDataUrl && (
                        <a
                          href={generatedQrDataUrl}
                          download={`qr-${selectedLabelProduct.sku}.png`}
                          className="btn-secondary flex w-full items-center justify-center py-2 text-xs"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>הורד תווית QR להדפסה (PNG)</span>
                        </a>
                      )}
                    </div>
                  </>
                ) : null}
              </div>
            </div>
          )}

          {activeTab === 'linked' && (
            <div>
              {linkedPlacedItems.length === 0 ? (
                <div className="rounded-xl border border-[#DFD9CD] bg-white p-10 text-center">
                  <QrCode className="mx-auto h-9 w-9 text-[#8A979B]" />
                  <p className="mt-3 text-sm font-medium text-[#222222]">
                    עדיין לא קושרו פריטים פיזיים באמצעות QR בתוכנית זו
                  </p>
                  <p className="mt-1 text-xs text-[#595959]">
                    עברו ללשונית הסריקה או לתוויות ה-QR כדי לקשר רהיט פיזי למיקום שלו בחדר.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('camera')}
                    className="btn-primary mt-4 px-4 py-2 text-xs"
                  >
                    פתח סורק QR
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {linkedPlacedItems.map((item) => (
                    <div
                      key={item.instanceId}
                      className="rounded-xl border border-[#C5DDD0] bg-white p-4 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1E4D36]">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>מקושר לרהיט פיזי מאומת ב-QR</span>
                          </div>
                          <h4 className="mt-1 text-sm font-semibold text-[#222222]">{item.name}</h4>
                          <div className="mt-0.5 text-xs text-[#595959]">
                            {item.storeName} · ID: <span className="font-mono-nums">{item.productId}</span> · מק״ט:{' '}
                            <span className="font-mono-nums">{item.sku ?? '—'}</span>
                          </div>
                        </div>
                        <div className="text-left">
                          <div className="font-mono-nums text-xs font-bold text-[#1E6B4F]">
                            {item.widthCm}×{item.depthCm} ס״מ
                          </div>
                          {item.price > 0 && (
                            <div className="font-mono-nums text-[11px] font-semibold text-[#222222]">
                              ₪{item.price.toLocaleString('he-IL')}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[#ECE7DD] pt-2.5 text-[11px] text-[#595959]">
                        <div>חומר: {item.material ?? 'לא צוין'}</div>
                        <div className="font-mono-nums">סריאלי: {item.qrSerialCode ?? '—'}</div>
                        <div>
                          מיקום בתוכנית:{' '}
                          <span className="font-mono-nums">
                            ({item.xCm}, {item.yCm} ס״מ)
                          </span>
                        </div>
                        <div>אומת ע״י: {item.qrVerifiedBy ?? 'מתכנן'}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
