import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Compass,
  Download,
  FlipHorizontal,
  Layers,
  Maximize2,
  RotateCcw,
  RotateCw,
  Ruler,
  Scan,
  VideoOff,
  X,
} from 'lucide-react';
import type { FloorPlanPlacedItem, Product } from '../types';
import {
  buildProceduralFurnitureGroup,
  disposeThreeObject,
  parseProductDimensionsMeters,
} from '../utils/furniture3DModels';

interface AugmentedRealityPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  placedItems: FloorPlanPlacedItem[];
  allPlaceableProducts: Product[];
  initialProductId?: string | null;
  roomWidthCm: number;
  roomDepthCm: number;
  fallbackRoomImageUrl: string;
}

// Reusable math objects outside render loop (zero GC)
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();
const _floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hitPoint = new THREE.Vector3();

function detectSoftwareWebGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const AugmentedRealityPreviewModal: React.FC<AugmentedRealityPreviewModalProps> = ({
  isOpen,
  onClose,
  placedItems,
  allPlaceableProducts,
  initialProductId,
  roomWidthCm,
  roomDepthCm,
  fallbackRoomImageUrl,
}) => {
  const [cameraStatus, setCameraStatus] = useState<'starting' | 'active' | 'fallback'>('starting');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [viewMode, setViewMode] = useState<'single' | 'layout'>(
    initialProductId || placedItems.length <= 1 ? 'single' : 'layout'
  );
  const [selectedProductId, setSelectedProductId] = useState<string>(() => {
    if (initialProductId) return initialProductId;
    if (placedItems.length > 0) return placedItems[0].productId;
    return allPlaceableProducts[0]?.id ?? '';
  });

  // AR spatial calibration controls
  const [rotationDeg, setRotationDeg] = useState<number>(15);
  const [depthMeters, setDepthMeters] = useState<number>(2.8);
  const [floorTiltDeg, setFloorTiltDeg] = useState<number>(16);
  const [scaleFactor, setScaleFactor] = useState<number>(1.0);
  const [showFootprint, setShowFootprint] = useState<boolean>(true);
  const [gyroEnabled, setGyroEnabled] = useState<boolean>(false);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [xrSupported, setXrSupported] = useState<boolean>(false);
  const [xrNotice, setXrNotice] = useState<string | null>(null);
  const [snapshotFlash, setSnapshotFlash] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);

  // Mutable refs for live WebGL loop without tearing down canvas
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const anchorGroupRef = useRef<THREE.Group | null>(null);
  const modelRootRef = useRef<THREE.Group | null>(null);

  const targetStateRef = useRef({
    posX: 0,
    posZ: -2.8,
    rotYRad: (15 * Math.PI) / 180,
    scale: 1.0,
    tiltDeg: 16,
    gyroPitchRad: 0,
    gyroYawRad: 0,
  });

  const draggingRef = useRef<{
    active: boolean;
    offsetX: number;
    offsetZ: number;
  }>({ active: false, offsetX: 0, offsetZ: 0 });

  // Keep targetState synced with UI sliders
  useEffect(() => {
    targetStateRef.current.posZ = -depthMeters;
  }, [depthMeters]);

  useEffect(() => {
    targetStateRef.current.rotYRad = (rotationDeg * Math.PI) / 180;
  }, [rotationDeg]);

  useEffect(() => {
    targetStateRef.current.scale = scaleFactor;
  }, [scaleFactor]);

  useEffect(() => {
    targetStateRef.current.tiltDeg = floorTiltDeg;
  }, [floorTiltDeg]);

  // Reset initial selection when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setSnapshotFlash(null);
    setXrNotice(null);
    if (initialProductId) {
      setSelectedProductId(initialProductId);
      setViewMode('single');
    } else if (placedItems.length > 1) {
      setSelectedProductId(placedItems[0].productId);
      setViewMode('layout');
    } else if (placedItems.length === 1) {
      setSelectedProductId(placedItems[0].productId);
      setViewMode('single');
    } else if (allPlaceableProducts[0]) {
      setSelectedProductId(allPlaceableProducts[0].id);
      setViewMode('single');
    }
    targetStateRef.current.posX = 0;
    setDepthMeters(2.8);
    setRotationDeg(15);
    setScaleFactor(1.0);
  }, [isOpen, initialProductId, placedItems, allPlaceableProducts]);

  // Check WebXR immersive-ar capability
  useEffect(() => {
    if (!isOpen) return;
    const nav = navigator as Navigator & {
      xr?: { isSessionSupported?: (mode: string) => Promise<boolean> };
    };
    if (nav.xr?.isSessionSupported) {
      nav.xr
        .isSessionSupported('immersive-ar')
        .then((ok) => setXrSupported(Boolean(ok)))
        .catch(() => setXrSupported(false));
    } else {
      setXrSupported(false);
    }
  }, [isOpen]);

  // Start / Stop Mobile Room Camera stream
  const startCameraStream = useCallback(
    async (mode: 'environment' | 'user') => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraStatus('fallback');
        setCameraError('הדפדפן או סביבת התצוגה אינם תומכים בגישה למצלמה — מציג סימולציית חלל פעילה.');
        return;
      }

      setCameraStatus('starting');
      setCameraError(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraStatus('active');
      } catch {
        setCameraStatus('fallback');
        setCameraError('לא התקבלה הרשאת מצלמה או שלא זוהתה מצלמה פעילה — מוצגת סביבת החדר כרקע AR.');
      }
    },
    []
  );

  useEffect(() => {
    if (!isOpen) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      return;
    }
    startCameraStream(facingMode);
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [isOpen, facingMode, startCameraStream]);

  // Optional Mobile Gyroscope orientation tracking
  useEffect(() => {
    if (!isOpen || !gyroEnabled) {
      targetStateRef.current.gyroPitchRad = 0;
      targetStateRef.current.gyroYawRad = 0;
      return;
    }

    let baseAlpha: number | null = null;
    function onDeviceOrientation(e: DeviceOrientationEvent) {
      if (e.beta == null || e.alpha == null) return;
      if (baseAlpha === null) baseAlpha = e.alpha;
      const pitchOffset = THREE.MathUtils.clamp(((e.beta - 65) * Math.PI) / 180, -0.35, 0.35);
      let dAlpha = e.alpha - baseAlpha;
      if (dAlpha > 180) dAlpha -= 360;
      if (dAlpha < -180) dAlpha += 360;
      const yawOffset = THREE.MathUtils.clamp((dAlpha * Math.PI) / 180, -0.65, 0.65);
      targetStateRef.current.gyroPitchRad = pitchOffset;
      targetStateRef.current.gyroYawRad = yawOffset;
    }

    window.addEventListener('deviceorientation', onDeviceOrientation);
    return () => window.removeEventListener('deviceorientation', onDeviceOrientation);
  }, [isOpen, gyroEnabled]);

  const activeProduct = useMemo(
    () =>
      allPlaceableProducts.find((p) => p.id === selectedProductId) ??
      allPlaceableProducts[0] ??
      null,
    [allPlaceableProducts, selectedProductId]
  );

  const activeDims = useMemo(() => {
    if (!activeProduct) return { widthM: 1.6, depthM: 0.9, heightM: 0.8 };
    return parseProductDimensionsMeters(
      activeProduct.dimensions,
      activeProduct.category,
      activeProduct.name
    );
  }, [activeProduct]);

  // Build / Rebuild 3D furniture group when product, viewMode, or footprint toggle changes
  const rebuildFurnitureModels = useCallback(() => {
    const root = modelRootRef.current;
    if (!root) return;

    while (root.children.length > 0) {
      const child = root.children[0];
      root.remove(child);
      disposeThreeObject(child);
    }

    if (viewMode === 'layout' && placedItems.length > 0) {
      const centerX = roomWidthCm / 2;
      const centerY = roomDepthCm / 2;

      for (const item of placedItems) {
        const matchedProd = allPlaceableProducts.find((p) => p.id === item.productId);
        const prodSpec = matchedProd ?? {
          id: item.productId,
          name: item.name,
          category: 'ריהוט',
          dimensions: `${item.widthCm}×${item.depthCm}×78 ס"מ`,
          material: 'עץ ואריג',
          colorHex: item.colorHex,
        };
        const { group } = buildProceduralFurnitureGroup(prodSpec);
        const effW = item.rotationDeg === 90 ? item.depthCm : item.widthCm;
        const effH = item.rotationDeg === 90 ? item.widthCm : item.depthCm;
        const itemCenterXCm = item.xCm + effW / 2 - centerX;
        const itemCenterZCm = item.yCm + effH / 2 - centerY;
        group.position.set(itemCenterXCm / 100, 0, itemCenterZCm / 100);
        if (item.rotationDeg === 90) {
          group.rotation.y = Math.PI / 2;
        }
        const outline = group.getObjectByName('ar-footprint-outline');
        if (outline) outline.visible = showFootprint;
        root.add(group);
      }
    } else if (activeProduct) {
      const { group } = buildProceduralFurnitureGroup(activeProduct);
      const outline = group.getObjectByName('ar-footprint-outline');
      if (outline) outline.visible = showFootprint;
      root.add(group);
    }
  }, [viewMode, placedItems, allPlaceableProducts, roomWidthCm, roomDepthCm, activeProduct, showFootprint]);

  // Initialize Three.js AR Scene once when modal opens
  useEffect(() => {
    if (!isOpen) return;
    const mount = canvasMountRef.current;
    if (!mount) return;

    const isSoftwareGl = detectSoftwareWebGl();
    const width = Math.max(320, mount.clientWidth);
    const height = Math.max(240, mount.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    rendererRef.current = renderer;

    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    // Studio environment map for accurate metallic/wood specular response
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(52, width / height, 0.08, 60);
    // Eye-level mobile camera standing ~1.48m off the real floor
    camera.position.set(0, 1.48, 0);
    cameraRef.current = camera;

    // 3-point warm/cool lighting matching indoor daylight
    const hemiLight = new THREE.HemisphereLight(0xeef6ff, 0x7c6a56, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 2.2);
    keyLight.position.set(3.2, 5.5, 2.4);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 18;
    keyLight.shadow.camera.left = -4;
    keyLight.shadow.camera.right = 4;
    keyLight.shadow.camera.top = 4;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xd9ecff, 0.85);
    rimLight.position.set(-3.5, 3.2, -4.0);
    scene.add(rimLight);

    // Transparent floor shadow catcher so 3D furniture casts real-time shadows onto the user's real room floor
    const shadowCatcher = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.ShadowMaterial({ opacity: 0.34 })
    );
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.set(0, 0, -3);
    shadowCatcher.receiveShadow = true;
    scene.add(shadowCatcher);

    // Subtle AR calibration floor reticle (helps judge perspective on mobile)
    const reticleRing = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.21, 36),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
      })
    );
    reticleRing.rotation.x = -Math.PI / 2;
    reticleRing.position.y = 0.003;

    const anchorGroup = new THREE.Group();
    anchorGroup.position.set(0, 0, -targetStateRef.current.posZ * -1);
    anchorGroup.add(reticleRing);
    scene.add(anchorGroup);
    anchorGroupRef.current = anchorGroup;

    const modelRoot = new THREE.Group();
    anchorGroup.add(modelRoot);
    modelRootRef.current = modelRoot;

    rebuildFurnitureModels();

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const renderLoop = () => {
      if (disposed) return;
      const dt = Math.min(0.1, clock.getDelta());
      const t = targetStateRef.current;

      // Exponentially damp position, rotation, scale, and camera pitch
      anchorGroup.position.x = THREE.MathUtils.damp(anchorGroup.position.x, t.posX, 10, dt);
      anchorGroup.position.z = THREE.MathUtils.damp(anchorGroup.position.z, t.posZ, 10, dt);
      anchorGroup.rotation.y = THREE.MathUtils.damp(anchorGroup.rotation.y, t.rotYRad, 10, dt);
      const nextScale = THREE.MathUtils.damp(anchorGroup.scale.x, t.scale, 10, dt);
      anchorGroup.scale.setScalar(nextScale);

      const targetPitch = -THREE.MathUtils.degToRad(t.tiltDeg) + t.gyroPitchRad;
      camera.rotation.order = 'YXZ';
      camera.rotation.x = THREE.MathUtils.damp(camera.rotation.x, targetPitch, 9, dt);
      camera.rotation.y = THREE.MathUtils.damp(camera.rotation.y, t.gyroYawRad, 9, dt);

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(renderLoop);
      else frameId = requestAnimationFrame(renderLoop);
    };

    renderLoop();

    const onResize = () => {
      if (!mount || disposed) return;
      const w = Math.max(320, mount.clientWidth);
      const h = Math.max(240, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      if (modelRootRef.current) {
        disposeThreeObject(modelRootRef.current);
      }
      disposeThreeObject(shadowCatcher);
      disposeThreeObject(reticleRing);
      envTarget.dispose();
      renderer.dispose();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      anchorGroupRef.current = null;
      modelRootRef.current = null;
    };
  }, [isOpen]);

  // Rebuild models dynamically when selected product, viewMode, or footprint changes
  useEffect(() => {
    if (isOpen) {
      rebuildFurnitureModels();
    }
  }, [isOpen, rebuildFurnitureModels]);

  // Dragging directly on the AR viewport repositions the furniture on the real room floor plane
  function handleViewportPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    const mount = canvasMountRef.current;
    const cam = cameraRef.current;
    if (!mount || !cam) return;

    const rect = mount.getBoundingClientRect();
    _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_pointerNdc, cam);

    if (_raycaster.ray.intersectPlane(_floorPlane, _hitPoint)) {
      draggingRef.current = {
        active: true,
        offsetX: targetStateRef.current.posX - _hitPoint.x,
        offsetZ: targetStateRef.current.posZ - _hitPoint.z,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  }

  function handleViewportPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current.active) return;
    const mount = canvasMountRef.current;
    const cam = cameraRef.current;
    if (!mount || !cam) return;

    const rect = mount.getBoundingClientRect();
    _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_pointerNdc, cam);

    if (_raycaster.ray.intersectPlane(_floorPlane, _hitPoint)) {
      const clampedX = THREE.MathUtils.clamp(_hitPoint.x + draggingRef.current.offsetX, -3.5, 3.5);
      const clampedZ = THREE.MathUtils.clamp(_hitPoint.z + draggingRef.current.offsetZ, -6.5, -1.1);
      targetStateRef.current.posX = clampedX;
      targetStateRef.current.posZ = clampedZ;
      setDepthMeters(Number((-clampedZ).toFixed(2)));
    }
  }

  function handleViewportPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    draggingRef.current.active = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }

  async function handleToggleGyroscope() {
    if (gyroEnabled) {
      setGyroEnabled(false);
      return;
    }
    const devOrient = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof devOrient?.requestPermission === 'function') {
      try {
        const perm = await devOrient.requestPermission();
        if (perm !== 'granted') {
          setXrNotice('לא אושרה גישה לחיישן התנועה במכשיר.');
          return;
        }
      } catch {
        setXrNotice('לא ניתן להפעיל את חיישן התנועה במכשיר זה.');
        return;
      }
    }
    setGyroEnabled(true);
    setXrNotice('מעקב ג׳ירוסקופ פעיל — הזיזו את הנייד בעדינות לסריקת זוויות החדר.');
  }

  async function handleLaunchNativeWebXr() {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!renderer || !scene || !camera) return;

    const nav = navigator as Navigator & {
      xr?: {
        requestSession: (mode: string, init?: Record<string, unknown>) => Promise<XRSession>;
      };
    };
    if (!nav.xr) return;

    try {
      renderer.xr.enabled = true;
      const session = await nav.xr.requestSession('immersive-ar', {
        optionalFeatures: ['hit-test', 'local-floor'],
      });
      await renderer.xr.setSession(session);
      setXrNotice('מצב WebXR AR פעיל.');
    } catch {
      setXrNotice('הדפדפן לא איפשר הפעלת WebXR מלאה — ממשיך במצב מצלמת AR חיה.');
    }
  }

  function handleCaptureArSnapshot() {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const cam = cameraRef.current;
    const mount = canvasMountRef.current;
    if (!renderer || !scene || !cam || !mount) return;

    // Render synchronously right before extracting image buffer
    renderer.render(scene, cam);
    const glCanvas = renderer.domElement;

    const outCanvas = document.createElement('canvas');
    outCanvas.width = glCanvas.width;
    outCanvas.height = glCanvas.height;
    const ctx = outCanvas.getContext('2d')!;

    if (cameraStatus === 'active' && videoRef.current && videoRef.current.readyState >= 2) {
      const v = videoRef.current;
      const vAspect = v.videoWidth / Math.max(1, v.videoHeight);
      const cAspect = outCanvas.width / outCanvas.height;
      let sx = 0,
        sy = 0,
        sw = v.videoWidth,
        sh = v.videoHeight;
      if (vAspect > cAspect) {
        sw = v.videoHeight * cAspect;
        sx = (v.videoWidth - sw) / 2;
      } else {
        sh = v.videoWidth / cAspect;
        sy = (v.videoHeight - sh) / 2;
      }
      ctx.drawImage(v, sx, sy, sw, sh, 0, 0, outCanvas.width, outCanvas.height);
    } else {
      ctx.fillStyle = '#E8E3D9';
      ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);
    }

    ctx.drawImage(glCanvas, 0, 0, outCanvas.width, outCanvas.height);
    const dataUrl = outCanvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `myhome-ar-preview-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setSnapshotFlash('תמונת ה-AR נשמרה למכשיר בהצלחה.');
    setTimeout(() => setSnapshotFlash(null), 3200);
  }

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#0D171A] text-white"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ar-preview-title"
    >
      {/* Top Minimal Viewport Header Bar (no backdrop-blur over WebGL) */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 border-b border-white/15 bg-[#112025]/95 px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1E6B4F] text-white">
            <Scan className="h-4 w-4" />
          </span>
          <div>
            <h2 id="ar-preview-title" className="text-sm font-semibold text-white">
              תצוגת מציאות רבודה (AR) במצלמה חיה
            </h2>
            <p className="text-[11px] text-[#C8D8DC]">
              {viewMode === 'layout' && placedItems.length > 0
                ? `מערך ${placedItems.length} פריטי הריהוט מהתוכנית · קנה מידה ${Math.round(scaleFactor * 100)}%`
                : activeProduct
                ? `${activeProduct.name} (${Math.round(activeDims.widthM * 100)}×${Math.round(
                    activeDims.depthM * 100
                  )} ס״מ) · מרחק ${depthMeters.toFixed(1)} מ׳`
                : 'בחר פריט להצבה בחלל'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {xrSupported && (
            <button
              type="button"
              onClick={handleLaunchNativeWebXr}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#38BDF8]/50 bg-[#1E6B4F] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#14657A]"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span>WebXR AR</span>
            </button>
          )}

          {cameraStatus === 'active' ? (
            <button
              type="button"
              onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-[#1B3037] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#244049]"
            >
              <FlipHorizontal className="h-3.5 w-3.5" />
              <span>החלף מצלמה</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => startCameraStream(facingMode)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#38BDF8]/40 bg-[#1E6B4F] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#14657A]"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>הפעל מצלמה</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleCaptureArSnapshot}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#B45309] bg-[#B45309] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#92400E]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>צלם תמונת AR</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="סגור תצוגת מציאות רבודה"
            className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-[#1B3037] px-2.5 py-1.5 text-xs text-white hover:bg-[#283E46]"
          >
            <X className="h-4 w-4" />
            <span>סגור</span>
          </button>
        </div>
      </div>

      {/* Main AR Camera + Transparent Three.js Viewport */}
      <div
        className="relative flex-1 overflow-hidden bg-[#162328]"
        onPointerDown={handleViewportPointerDown}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={handleViewportPointerUp}
        onPointerCancel={handleViewportPointerUp}
      >
        {/* Layer 1: Live Mobile Room Camera OR Room Photo Fallback */}
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`absolute inset-0 h-full w-full object-cover ${
            cameraStatus === 'active' ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        />

        {cameraStatus !== 'active' && (
          <img
            src={fallbackRoomImageUrl}
            alt="רקע חלל לתצוגת AR"
            className="absolute inset-0 h-full w-full object-cover opacity-85"
          />
        )}

        {/* Layer 2: Dedicated Transparent Three.js WebGL Mount (100% unobstructed center) */}
        <div ref={canvasMountRef} className="absolute inset-0 cursor-grab active:cursor-grabbing" />

        {/* Subtle Non-Intrusive Top Status Toast (no backdrop-blur, no pulsating dots) */}
        {(cameraError || xrNotice || snapshotFlash) && (
          <div className="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2">
            <div className="flex items-center gap-2 rounded-lg border border-white/20 bg-[#101E22]/90 px-3.5 py-1.5 text-xs text-[#E8F1F2] shadow-md">
              {cameraStatus !== 'active' && !snapshotFlash && (
                <VideoOff className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
              )}
              <span>{snapshotFlash ?? xrNotice ?? cameraError}</span>
            </div>
          </div>
        )}

        {/* Collapsible Unified Bottom Control Dock */}
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex flex-col items-center px-3">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setDockCollapsed((v) => !v);
            }}
            className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-[#101E22]/92 px-3.5 py-1 text-[11px] font-medium text-white shadow-sm hover:bg-[#172C32]"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                <span>פתח פקדי AR</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span>הסתר פקדים לתצוגה נקייה</span>
              </>
            )}
          </button>

          {!dockCollapsed && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="pointer-events-auto w-full max-w-[940px] rounded-xl border border-white/20 bg-[#101E22]/94 p-3.5 shadow-xl"
            >
              {/* Row 1: Mode + Furniture Selector + Quick Toggles */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  {placedItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setViewMode(viewMode === 'layout' ? 'single' : 'layout')}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                        viewMode === 'layout'
                          ? 'border-[#38BDF8] bg-[#1E6B4F] text-white'
                          : 'border-white/20 bg-[#192D33] text-[#D7E4E7]'
                      }`}
                    >
                      <Layers className="h-3.5 w-3.5" />
                      <span>
                        {viewMode === 'layout'
                          ? `מערך התוכנית (${placedItems.length})`
                          : `הצג כל הפריטים (${placedItems.length})`}
                      </span>
                    </button>
                  )}

                  {viewMode === 'single' && (
                    <select
                      value={selectedProductId}
                      onChange={(e) => setSelectedProductId(e.target.value)}
                      className="max-w-[270px] rounded-lg border border-white/25 bg-[#182A30] px-3 py-1.5 text-xs text-white outline-none focus:border-[#38BDF8]"
                    >
                      {allPlaceableProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {p.storeName} (₪{p.price.toLocaleString('he-IL')})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowFootprint((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                      showFootprint
                        ? 'border-[#38BDF8]/60 bg-[#1E6B4F] text-white'
                        : 'border-white/20 bg-[#192D33] text-[#C8D8DC]'
                    }`}
                  >
                    <Ruler className="h-3.5 w-3.5" />
                    <span>מידות רצפה</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleGyroscope}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                      gyroEnabled
                        ? 'border-[#34D399] bg-[#1E4D36] text-white'
                        : 'border-white/20 bg-[#192D33] text-[#C8D8DC]'
                    }`}
                  >
                    <Compass className="h-3.5 w-3.5" />
                    <span>{gyroEnabled ? 'חיישן פעיל' : 'ג׳ירוסקופ'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      targetStateRef.current.posX = 0;
                      setDepthMeters(2.8);
                      setRotationDeg(15);
                      setFloorTiltDeg(16);
                      setScaleFactor(1.0);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-[#192D33] px-2.5 py-1.5 text-[11px] text-[#E2ECEE] hover:bg-[#233D45]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>איפוס מיקום</span>
                  </button>
                </div>
              </div>

              {/* Row 2: Spatial AR Calibration Sliders */}
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px] text-[#C8D8DC]">
                    <span className="flex items-center gap-1">
                      <RotateCw className="h-3 w-3" />
                      סיבוב הרהיט
                    </span>
                    <span className="font-mono-nums font-semibold text-white">{rotationDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={5}
                    value={rotationDeg}
                    onChange={(e) => setRotationDeg(Number(e.target.value))}
                    className="w-full accent-[#38BDF8]"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px] text-[#C8D8DC]">
                    <span>מרחק בחדר</span>
                    <span className="font-mono-nums font-semibold text-white">{depthMeters.toFixed(1)} מ׳</span>
                  </div>
                  <input
                    type="range"
                    min={1.2}
                    max={6.0}
                    step={0.1}
                    value={depthMeters}
                    onChange={(e) => setDepthMeters(Number(e.target.value))}
                    className="w-full accent-[#38BDF8]"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px] text-[#C8D8DC]">
                    <span>זווית מצלמה לרצפה</span>
                    <span className="font-mono-nums font-semibold text-white">{floorTiltDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={42}
                    step={1}
                    value={floorTiltDeg}
                    onChange={(e) => setFloorTiltDeg(Number(e.target.value))}
                    className="w-full accent-[#38BDF8]"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px] text-[#C8D8DC]">
                    <span>קנה מידה (1:1)</span>
                    <span className="font-mono-nums font-semibold text-white">
                      {Math.round(scaleFactor * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.6}
                    max={1.4}
                    step={0.05}
                    value={scaleFactor}
                    onChange={(e) => setScaleFactor(Number(e.target.value))}
                    className="w-full accent-[#38BDF8]"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
