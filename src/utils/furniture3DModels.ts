import * as THREE from 'three';
import type { Product } from '../types';

export interface FurnitureDimensionsMeters {
  widthM: number;
  depthM: number;
  heightM: number;
}

export function parseProductDimensionsMeters(
  dimensions: string,
  category: string,
  name: string
): FurnitureDimensionsMeters {
  const nums = dimensions.match(/\d+(\.\d+)?/g)?.map(Number) ?? [];
  const lower = name.toLowerCase();

  let wCm = nums[0] ?? 140;
  let dCm = nums[1] ?? (nums[0] ? nums[0] : 80);
  let hCm = nums[2] ?? 78;

  if (nums.length === 1) {
    wCm = nums[0];
    dCm = nums[0];
    hCm = category === 'תאורה' ? 42 : 75;
  } else if (nums.length === 2) {
    if (lower.includes('שטיח')) {
      hCm = 2;
    } else if (lower.includes('מטבח') || lower.includes('אי')) {
      hCm = 90;
    } else if (lower.includes('דלת')) {
      hCm = nums[1];
      dCm = 8;
    } else {
      hCm = category === 'תאורה' ? 35 : 76;
    }
  }

  return {
    widthM: Math.max(0.28, Math.min(4.6, wCm / 100)),
    depthM: Math.max(0.28, Math.min(3.5, dCm / 100)),
    heightM: Math.max(0.02, Math.min(2.7, hCm / 100)),
  };
}

function createWoodCanvasTexture(baseHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  const baseColor = new THREE.Color(baseHex);
  const dark = baseColor.clone().multiplyScalar(0.84).getStyle();
  const light = baseColor.clone().lerp(new THREE.Color('#FFFFFF'), 0.14).getStyle();

  for (let i = 0; i < 64; i++) {
    const y = (i / 64) * 256;
    ctx.strokeStyle = i % 2 === 0 ? dark : light;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 1.5 + (i % 3);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, y + Math.sin(i) * 4, 170, y - Math.cos(i) * 4, 256, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createFabricCanvasTexture(baseHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 128);

  const c = new THREE.Color(baseHex);
  ctx.fillStyle = c.clone().multiplyScalar(0.9).getStyle();
  for (let y = 0; y < 128; y += 4) {
    ctx.fillRect(0, y, 128, 1);
  }
  ctx.fillStyle = c.clone().lerp(new THREE.Color('#FFFFFF'), 0.12).getStyle();
  for (let x = 0; x < 128; x += 4) {
    ctx.fillRect(x, 0, 1, 128);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

function createStoneCanvasTexture(baseHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  const c = new THREE.Color(baseHex);
  const vein = c.clone().multiplyScalar(0.86).getStyle();
  for (let i = 0; i < 24; i++) {
    ctx.strokeStyle = vein;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 1 + (i % 2);
    ctx.beginPath();
    ctx.moveTo((i * 23) % 256, 0);
    ctx.quadraticCurveTo(128 + Math.sin(i) * 40, 128, ((i * 47) % 256), 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 16, 128, 128, 122);
  grad.addColorStop(0, 'rgba(10, 18, 22, 0.52)');
  grad.addColorStop(0.65, 'rgba(10, 18, 22, 0.22)');
  grad.addColorStop(1, 'rgba(10, 18, 22, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRoundedBoxGeometry(w: number, h: number, d: number, radius = 0.03): THREE.BufferGeometry {
  const r = Math.min(radius, w * 0.25, h * 0.25, d * 0.25);
  const shape = new THREE.Shape();
  const hw = w / 2 - r;
  const hd = d / 2 - r;

  shape.moveTo(-hw, -hd - r);
  shape.lineTo(hw, -hd - r);
  shape.quadraticCurveTo(hw + r, -hd - r, hw + r, -hd);
  shape.lineTo(hw + r, hd);
  shape.quadraticCurveTo(hw + r, hd + r, hw, hd + r);
  shape.lineTo(-hw, hd + r);
  shape.quadraticCurveTo(-hw - r, hd + r, -hw - r, hd);
  shape.lineTo(-hw - r, -hd);
  shape.quadraticCurveTo(-hw - r, -hd - r, -hw, -hd - r);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, h - r * 0.6),
    bevelEnabled: true,
    bevelThickness: r * 0.3,
    bevelSize: r * 0.3,
    bevelSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    const offsetY = -geo.boundingBox.min.y;
    geo.translate(0, offsetY, 0);
  }
  geo.computeVertexNormals();
  return geo;
}

function enableShadows(group: THREE.Object3D): void {
  group.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

export function buildProceduralFurnitureGroup(
  product: Pick<Product, 'id' | 'name' | 'category' | 'dimensions' | 'material' | 'colorHex'>
): { group: THREE.Group; dims: FurnitureDimensionsMeters } {
  const dims = parseProductDimensionsMeters(product.dimensions, product.category, product.name);
  const { widthM: W, depthM: D, heightM: H } = dims;
  const group = new THREE.Group();
  group.name = `furniture-${product.id}`;

  const name = product.name;
  const baseColor = product.colorHex || '#C9A87C';

  // Common materials
  const oakMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#B99265'),
    map: createWoodCanvasTexture('#B99265'),
    roughness: 0.55,
    metalness: 0.04,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#272B30'),
    roughness: 0.25,
    metalness: 0.85,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#C8A252'),
    roughness: 0.22,
    metalness: 0.92,
  });

  // 1. SOFA / LOVESEAT
  if (name.includes('ספ') || name.includes('ספה')) {
    const legH = 0.14;
    const baseH = 0.16;
    const armW = Math.min(0.22, W * 0.12);
    const backD = Math.min(0.22, D * 0.24);
    const fabricMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(baseColor),
      map: createFabricCanvasTexture(baseColor),
      roughness: 0.88,
      metalness: 0.0,
    });
    const pillowAccent = new THREE.Color(baseColor).lerp(new THREE.Color('#0F4C5C'), 0.22);
    const pillowMat = new THREE.MeshStandardMaterial({
      color: pillowAccent,
      roughness: 0.9,
      metalness: 0.0,
    });

    // 4 tapered oak legs
    const legGeo = new THREE.CylinderGeometry(0.025, 0.016, legH, 12);
    const legOffsets = [
      [-W / 2 + 0.08, legH / 2, -D / 2 + 0.08],
      [W / 2 - 0.08, legH / 2, -D / 2 + 0.08],
      [-W / 2 + 0.08, legH / 2, D / 2 - 0.08],
      [W / 2 - 0.08, legH / 2, D / 2 - 0.08],
    ];
    legOffsets.forEach(([lx, ly, lz]) => {
      const leg = new THREE.Mesh(legGeo, oakMat);
      leg.position.set(lx, ly, lz);
      group.add(leg);
    });

    // Timber plinth + upholstered deck
    const deck = new THREE.Mesh(createRoundedBoxGeometry(W - 0.04, baseH, D - 0.04, 0.025), oakMat);
    deck.position.y = legH;
    group.add(deck);

    // Seat cushions (3 or 2 depending on width)
    const cushionCount = W > 2.0 ? 3 : 2;
    const innerW = W - armW * 2;
    const seatW = (innerW - 0.03 * (cushionCount - 1)) / cushionCount;
    const seatH = 0.16;
    for (let i = 0; i < cushionCount; i++) {
      const cx = -innerW / 2 + seatW / 2 + i * (seatW + 0.03);
      const cushion = new THREE.Mesh(
        createRoundedBoxGeometry(seatW, seatH, D - backD - 0.04, 0.035),
        fabricMat
      );
      cushion.position.set(cx, legH + baseH - 0.02, backD * 0.45);
      group.add(cushion);
    }

    // Backrest + armrests
    const backH = Math.max(0.45, H - legH);
    const back = new THREE.Mesh(createRoundedBoxGeometry(W, backH, backD, 0.04), fabricMat);
    back.position.set(0, legH + baseH * 0.4, -D / 2 + backD / 2 + 0.01);
    group.add(back);

    const armH = Math.max(0.36, backH * 0.72);
    [-1, 1].forEach((side) => {
      const arm = new THREE.Mesh(createRoundedBoxGeometry(armW, armH, D - 0.04, 0.035), fabricMat);
      arm.position.set(side * (W / 2 - armW / 2), legH + baseH * 0.4, 0);
      group.add(arm);

      // Decorative throw pillow
      const pillow = new THREE.Mesh(createRoundedBoxGeometry(0.36, 0.34, 0.11, 0.04), pillowMat);
      pillow.position.set(
        side * (innerW / 2 - 0.22),
        legH + baseH + seatH * 0.65,
        -D / 2 + backD + 0.12
      );
      pillow.rotation.x = -0.22;
      pillow.rotation.z = side * -0.14;
      group.add(pillow);
    });
  }
  // 2. ARMCHAIR
  else if (name.includes('כורס')) {
    const legH = 0.18;
    const fabricMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(baseColor),
      map: createFabricCanvasTexture(baseColor),
      roughness: 0.9,
      metalness: 0.0,
    });
    const legGeo = new THREE.CylinderGeometry(0.022, 0.014, legH, 12);
    [
      [-W * 0.36, legH / 2, -D * 0.34],
      [W * 0.36, legH / 2, -D * 0.34],
      [-W * 0.36, legH / 2, D * 0.34],
      [W * 0.36, legH / 2, D * 0.34],
    ].forEach(([lx, ly, lz]) => {
      const leg = new THREE.Mesh(legGeo, oakMat);
      leg.position.set(lx, ly, lz);
      group.add(leg);
    });

    const seat = new THREE.Mesh(createRoundedBoxGeometry(W * 0.82, 0.22, D * 0.8, 0.06), fabricMat);
    seat.position.set(0, legH, 0.04);
    group.add(seat);

    const back = new THREE.Mesh(createRoundedBoxGeometry(W * 0.84, H - legH, 0.2, 0.06), fabricMat);
    back.position.set(0, legH + 0.04, -D * 0.3);
    group.add(back);

    [-1, 1].forEach((side) => {
      const arm = new THREE.Mesh(createRoundedBoxGeometry(0.15, H * 0.45, D * 0.72, 0.04), fabricMat);
      arm.position.set(side * (W * 0.41), legH + 0.06, 0);
      group.add(arm);
    });
  }
  // 3. BED
  else if (name.includes('מיטה')) {
    const legH = 0.12;
    const frameH = 0.24;
    const woodMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(baseColor),
      map: createWoodCanvasTexture(baseColor),
      roughness: 0.58,
      metalness: 0.05,
    });
    const mattressMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#F5F3EE'),
      roughness: 0.85,
    });
    const duvetMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#DFD9CE'),
      map: createFabricCanvasTexture('#DFD9CE'),
      roughness: 0.9,
    });

    const legGeo = new THREE.CylinderGeometry(0.03, 0.022, legH, 12);
    [
      [-W / 2 + 0.08, legH / 2, -D / 2 + 0.08],
      [W / 2 - 0.08, legH / 2, -D / 2 + 0.08],
      [-W / 2 + 0.08, legH / 2, D / 2 - 0.08],
      [W / 2 - 0.08, legH / 2, D / 2 - 0.08],
    ].forEach(([lx, ly, lz]) => {
      const leg = new THREE.Mesh(legGeo, woodMat);
      leg.position.set(lx, ly, lz);
      group.add(leg);
    });

    const frame = new THREE.Mesh(createRoundedBoxGeometry(W, frameH, D, 0.02), woodMat);
    frame.position.y = legH;
    group.add(frame);

    const headboard = new THREE.Mesh(createRoundedBoxGeometry(W + 0.04, H - legH, 0.12, 0.03), duvetMat);
    headboard.position.set(0, legH, -D / 2 + 0.06);
    group.add(headboard);

    const mattress = new THREE.Mesh(createRoundedBoxGeometry(W - 0.08, 0.22, D - 0.16, 0.04), mattressMat);
    mattress.position.set(0, legH + frameH * 0.72, 0.04);
    group.add(mattress);

    const duvet = new THREE.Mesh(createRoundedBoxGeometry(W - 0.04, 0.09, D * 0.62, 0.04), duvetMat);
    duvet.position.set(0, legH + frameH * 0.72 + 0.17, D * 0.16);
    group.add(duvet);

    [-1, 1].forEach((side) => {
      const pillow = new THREE.Mesh(createRoundedBoxGeometry(W * 0.36, 0.12, 0.42, 0.05), mattressMat);
      pillow.position.set(side * (W * 0.22), legH + frameH * 0.72 + 0.21, -D / 2 + 0.38);
      pillow.rotation.x = 0.18;
      group.add(pillow);
    });
  }
  // 4. TABLES (Dining Table or Coffee Table)
  else if (name.includes('שולחן')) {
    const isCoffee = name.includes('סלון') || H < 0.5;
    const isStone = name.includes('טרוורטין') || name.includes('אבן') || name.includes('שיש');
    const topMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(baseColor),
      map: isStone ? createStoneCanvasTexture(baseColor) : createWoodCanvasTexture(baseColor),
      roughness: isStone ? 0.42 : 0.48,
      metalness: 0.04,
    });

    if (isCoffee && isStone) {
      const topH = 0.06;
      const colH = Math.max(0.2, H - topH);
      const top = new THREE.Mesh(createRoundedBoxGeometry(W, topH, D, 0.08), topMat);
      top.position.y = colH;
      group.add(top);

      [-1, 1].forEach((side) => {
        const pedestal = new THREE.Mesh(
          new THREE.CylinderGeometry(D * 0.22, D * 0.24, colH, 24),
          topMat
        );
        pedestal.position.set(side * (W * 0.26), colH / 2, 0);
        group.add(pedestal);
      });
    } else {
      const topH = 0.045;
      const legH = Math.max(0.25, H - topH);
      const top = new THREE.Mesh(createRoundedBoxGeometry(W, topH, D, 0.025), topMat);
      top.position.y = legH;
      group.add(top);

      const apron = new THREE.Mesh(new THREE.BoxGeometry(W - 0.16, 0.05, D - 0.16), topMat);
      apron.position.y = legH - 0.025;
      group.add(apron);

      const legGeo = new THREE.CylinderGeometry(0.03, 0.018, legH, 14);
      [
        [-W / 2 + 0.11, legH / 2, -D / 2 + 0.11, 0.06, 0.06],
        [W / 2 - 0.11, legH / 2, -D / 2 + 0.11, -0.06, 0.06],
        [-W / 2 + 0.11, legH / 2, D / 2 - 0.11, 0.06, -0.06],
        [W / 2 - 0.11, legH / 2, D / 2 - 0.11, -0.06, -0.06],
      ].forEach(([lx, ly, lz, rz, rx]) => {
        const leg = new THREE.Mesh(legGeo, topMat);
        leg.position.set(lx, ly, lz);
        leg.rotation.z = rz;
        leg.rotation.x = rx;
        group.add(leg);
      });
    }
  }
  // 5. CHAIRS & BARSTOOLS
  else if (name.includes('כיסא') || name.includes('שרפרף')) {
    const seatH = name.includes('בר') ? 0.65 : 0.45;
    const seatMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(baseColor),
      map: createWoodCanvasTexture(baseColor),
      roughness: 0.55,
    });
    const legGeo = new THREE.CylinderGeometry(0.018, 0.012, seatH, 10);
    [
      [-W * 0.36, seatH / 2, -D * 0.36],
      [W * 0.36, seatH / 2, -D * 0.36],
      [-W * 0.36, seatH / 2, D * 0.36],
      [W * 0.36, seatH / 2, D * 0.36],
    ].forEach(([lx, ly, lz]) => {
      const leg = new THREE.Mesh(legGeo, seatMat);
      leg.position.set(lx, ly, lz);
      group.add(leg);
    });

    const seat = new THREE.Mesh(createRoundedBoxGeometry(W * 0.88, 0.045, D * 0.86, 0.03), seatMat);
    seat.position.y = seatH;
    group.add(seat);

    const back = new THREE.Mesh(createRoundedBoxGeometry(W * 0.88, H - seatH, 0.04, 0.02), seatMat);
    back.position.set(0, seatH + 0.02, -D * 0.4);
    group.add(back);

    if (name.includes('בר')) {
      const ring = new THREE.Mesh(new THREE.BoxGeometry(W * 0.72, 0.02, D * 0.72), darkMetalMat);
      ring.position.y = 0.22;
      group.add(ring);
    }
  }
  // 6. RUGS
  else if (name.includes('שטיח')) {
    const rugMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(baseColor),
      map: createFabricCanvasTexture(baseColor),
      roughness: 0.95,
      metalness: 0.0,
    });
    const borderMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(baseColor).multiplyScalar(0.86),
      roughness: 0.95,
    });
    const rug = new THREE.Mesh(new THREE.BoxGeometry(W, 0.018, D), rugMat);
    rug.position.y = 0.009;
    group.add(rug);

    [-1, 1].forEach((side) => {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(W, 0.021, 0.06), borderMat);
      trim.position.set(0, 0.0105, side * (D / 2 - 0.03));
      group.add(trim);
    });
  }
  // 7. LIGHTING FIXTURES (Floor/Ceiling AR Stand Projection)
  else if (product.category === 'תאורה' || name.includes('מנור') || name.includes('תאורה')) {
    const isLinear = name.includes('לינאר');
    const fixtureMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(baseColor),
      roughness: isLinear ? 0.38 : 0.24,
      metalness: 0.85,
    });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FFF3D1'),
      emissive: new THREE.Color('#FFCF70'),
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });

    // Subtle floor target ring + suspension stand at realistic 2.15m room height
    const floorRing = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.17, 32), darkMetalMat);
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = 0.005;
    group.add(floorRing);

    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.65, 8), darkMetalMat);
    cable.position.y = 1.95;
    group.add(cable);

    if (isLinear) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(W, 0.045, 0.055), fixtureMat);
      bar.position.y = 1.62;
      group.add(bar);

      const diffuser = new THREE.Mesh(new THREE.BoxGeometry(W - 0.04, 0.014, 0.04), bulbMat);
      diffuser.position.y = 1.595;
      group.add(diffuser);
    } else {
      const domePoints = [
        new THREE.Vector2(0.01, 0.26),
        new THREE.Vector2(0.08, 0.25),
        new THREE.Vector2(0.18, 0.16),
        new THREE.Vector2(W * 0.48, 0.0),
      ];
      const domeGeo = new THREE.LatheGeometry(domePoints, 28);
      const dome = new THREE.Mesh(domeGeo, fixtureMat);
      dome.position.y = 1.52;
      group.add(dome);

      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 16), bulbMat);
      bulb.position.y = 1.54;
      group.add(bulb);
    }
  }
  // 8. CABINETS, CONSOLES, SIDEBOARDS, KITCHENS, ISLANDS, NIGHTSTANDS
  else {
    const bodyMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(baseColor),
      map: createWoodCanvasTexture(baseColor),
      roughness: 0.5,
      metalness: 0.08,
    });
    const topStoneMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#EAE5DC'),
      map: createStoneCanvasTexture('#EAE5DC'),
      roughness: 0.35,
      metalness: 0.05,
    });

    const kickH = 0.09;
    const bodyH = Math.max(0.32, H - kickH - 0.03);

    const kick = new THREE.Mesh(new THREE.BoxGeometry(W - 0.06, kickH, D - 0.06), darkMetalMat);
    kick.position.y = kickH / 2;
    group.add(kick);

    const body = new THREE.Mesh(createRoundedBoxGeometry(W, bodyH, D - 0.02, 0.015), bodyMat);
    body.position.y = kickH;
    group.add(body);

    const counter = new THREE.Mesh(createRoundedBoxGeometry(W + 0.02, 0.035, D + 0.02, 0.01), topStoneMat);
    counter.position.y = kickH + bodyH;
    group.add(counter);

    const doorCols = Math.max(2, Math.min(6, Math.round(W / 0.55)));
    const doorW = (W - 0.06) / doorCols;
    for (let i = 0; i < doorCols; i++) {
      const dx = -W / 2 + 0.03 + doorW / 2 + i * doorW;
      const door = new THREE.Mesh(
        new THREE.BoxGeometry(doorW - 0.015, bodyH - 0.04, 0.018),
        bodyMat
      );
      door.position.set(dx, kickH + bodyH / 2, D / 2);
      group.add(door);

      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.14, 0.02), brassMat);
      handle.position.set(dx + (i % 2 === 0 ? doorW * 0.34 : -doorW * 0.34), kickH + bodyH * 0.58, D / 2 + 0.016);
      group.add(handle);
    }
  }

  // Ground contact shadow plane under every furniture group
  const shadowTex = createContactShadowTexture();
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 1.24, D * 1.24),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.004;
  shadowPlane.name = 'contact-shadow';
  group.add(shadowPlane);

  // Subtle AR scale footprint ring (toggleable via group userData)
  const outlinePoints = [
    new THREE.Vector3(-W / 2, 0.008, -D / 2),
    new THREE.Vector3(W / 2, 0.008, -D / 2),
    new THREE.Vector3(W / 2, 0.008, D / 2),
    new THREE.Vector3(-W / 2, 0.008, D / 2),
    new THREE.Vector3(-W / 2, 0.008, -D / 2),
  ];
  const outlineGeo = new THREE.BufferGeometry().setFromPoints(outlinePoints);
  const outlineMat = new THREE.LineBasicMaterial({
    color: 0x0f4c5c,
    transparent: true,
    opacity: 0.72,
  });
  const outline = new THREE.Line(outlineGeo, outlineMat);
  outline.name = 'ar-footprint-outline';
  group.add(outline);

  enableShadows(group);
  // Contact shadow should not cast shadows itself
  shadowPlane.castShadow = false;
  shadowPlane.receiveShadow = false;

  return { group, dims };
}

export function disposeThreeObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (mat) {
      const mats = Array.isArray(mat) ? mat : [mat];
      mats.forEach((m) => {
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.normalMap?.dispose();
        std.roughnessMap?.dispose();
        m.dispose();
      });
    }
  });
}
