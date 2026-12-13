import type {
  FloorPlanOpening,
  FloorPlanPlacedItem,
  FloorPlanSpec,
} from '../types';

export interface EffectiveItemBox {
  instanceId: string;
  name: string;
  role: 'sofa' | 'coffee_table' | 'dining_table' | 'chair' | 'bed' | 'storage' | 'rug' | 'lighting' | 'other';
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
}

export interface MeasuredPairClearance {
  itemA: EffectiveItemBox;
  itemB: EffectiveItemBox;
  gapCm: number;
  x1Cm: number;
  y1Cm: number;
  x2Cm: number;
  y2Cm: number;
  pairKind: 'sofa_coffee_table' | 'seating_table' | 'walkway_gap' | 'general';
  recommendedMinCm: number;
  recommendedMaxCm?: number;
  status: 'critical' | 'warning' | 'optimal';
}

export interface OpeningClearanceCheck {
  openingId: string;
  openingLabel: string;
  openingType: 'door' | 'window';
  wall: FloorPlanOpening['wall'];
  nearestItemId: string | null;
  nearestItemName: string | null;
  clearanceCm: number;
  recommendedMinCm: number;
  x1Cm: number;
  y1Cm: number;
  x2Cm: number;
  y2Cm: number;
  status: 'critical' | 'warning' | 'optimal';
}

export interface SpatialGeometrySummary {
  roomAreaSqm: number;
  occupiedAreaSqm: number;
  furnitureCoveragePct: number;
  minWalkwayClearanceCm: number;
  items: EffectiveItemBox[];
  pairClearances: MeasuredPairClearance[];
  openingChecks: OpeningClearanceCheck[];
  wallGaps: Array<{
    instanceId: string;
    name: string;
    northCm: number;
    southCm: number;
    westCm: number;
    eastCm: number;
  }>;
  tightBottleneckCount: number;
}

export function inferFurnitureRole(name: string): EffectiveItemBox['role'] {
  const n = name.toLowerCase();
  if (n.includes('שטיח') || n.includes('rug')) return 'rug';
  if (n.includes('ספה') || n.includes('ספת') || n.includes('sofa') || n.includes('שזלונג')) return 'sofa';
  if (n.includes('שולחן סלון') || n.includes('שולחן קפה') || n.includes('coffee')) return 'coffee_table';
  if (n.includes('שולחן אוכל') || n.includes('dining') || n.includes('מטבח')) return 'dining_table';
  if (n.includes('כורס') || n.includes('כיסא') || n.includes('chair') || n.includes('בר')) return 'chair';
  if (n.includes('מיטה') || n.includes('bed')) return 'bed';
  if (n.includes('ארון') || n.includes('מזנון') || n.includes('ספריי') || n.includes('שיד') || n.includes('קונסול')) return 'storage';
  if (n.includes('מנור') || n.includes('תאור') || n.includes('lamp')) return 'lighting';
  return 'other';
}

function closestPointsBetweenBoxes(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number }
): { gapCm: number; x1: number; y1: number; x2: number; y2: number } {
  const aRight = a.x + a.w;
  const aBottom = a.y + a.h;
  const bRight = b.x + b.w;
  const bBottom = b.y + b.h;

  // Horizontal separation
  let dx = 0;
  let x1 = Math.max(a.x, Math.min(aRight, (Math.max(a.x, b.x) + Math.min(aRight, bRight)) / 2));
  let x2 = x1;
  if (aRight < b.x) {
    dx = b.x - aRight;
    x1 = aRight;
    x2 = b.x;
  } else if (bRight < a.x) {
    dx = a.x - bRight;
    x1 = a.x;
    x2 = bRight;
  }

  // Vertical separation
  let dy = 0;
  let y1 = Math.max(a.y, Math.min(aBottom, (Math.max(a.y, b.y) + Math.min(aBottom, bBottom)) / 2));
  let y2 = y1;
  if (aBottom < b.y) {
    dy = b.y - aBottom;
    y1 = aBottom;
    y2 = b.y;
  } else if (bBottom < a.y) {
    dy = a.y - bBottom;
    y1 = a.y;
    y2 = bBottom;
  }

  const gapCm = Math.round(Math.hypot(dx, dy));
  return {
    gapCm,
    x1: Math.round(x1),
    y1: Math.round(y1),
    x2: Math.round(x2),
    y2: Math.round(y2),
  };
}

function getOpeningAnchorBox(
  op: FloorPlanOpening,
  roomW: number,
  roomD: number
): { x: number; y: number; w: number; h: number } {
  switch (op.wall) {
    case 'north':
      return { x: op.offsetCm, y: 0, w: op.widthCm, h: 4 };
    case 'south':
      return { x: op.offsetCm, y: roomD - 4, w: op.widthCm, h: 4 };
    case 'west':
      return { x: 0, y: op.offsetCm, w: 4, h: op.widthCm };
    case 'east':
      return { x: roomW - 4, y: op.offsetCm, w: 4, h: op.widthCm };
  }
}

export function computeSpatialGeometry(
  floorPlan: FloorPlanSpec,
  placedItems: FloorPlanPlacedItem[]
): SpatialGeometrySummary {
  const roomW = Math.max(200, floorPlan.roomWidthCm);
  const roomD = Math.max(200, floorPlan.roomDepthCm);
  const roomAreaSqm = Number(((roomW * roomD) / 10000).toFixed(1));

  const items: EffectiveItemBox[] = placedItems.map((it) => {
    const w = it.rotationDeg === 90 ? it.depthCm : it.widthCm;
    const h = it.rotationDeg === 90 ? it.widthCm : it.depthCm;
    return {
      instanceId: it.instanceId,
      name: it.name,
      role: inferFurnitureRole(it.name),
      x: Math.round(it.xCm),
      y: Math.round(it.yCm),
      w: Math.round(w),
      h: Math.round(h),
      cx: Math.round(it.xCm + w / 2),
      cy: Math.round(it.yCm + h / 2),
    };
  });

  // Solid items (exclude rugs & ceiling lamps from physical walkway obstruction)
  const solidItems = items.filter((i) => i.role !== 'rug' && i.role !== 'lighting');

  const occupiedCm2 = solidItems.reduce((sum, it) => sum + it.w * it.h, 0);
  const occupiedAreaSqm = Number((occupiedCm2 / 10000).toFixed(1));
  const furnitureCoveragePct = Math.min(100, Math.round((occupiedCm2 / (roomW * roomD)) * 100));

  const pairClearances: MeasuredPairClearance[] = [];

  for (let i = 0; i < solidItems.length; i++) {
    for (let j = i + 1; j < solidItems.length; j++) {
      const a = solidItems[i];
      const b = solidItems[j];
      const dist = closestPointsBetweenBoxes(a, b);

      const isSofaCoffee =
        (a.role === 'sofa' && b.role === 'coffee_table') ||
        (b.role === 'sofa' && a.role === 'coffee_table');
      const isSeatingTable =
        (a.role === 'chair' && (b.role === 'coffee_table' || b.role === 'dining_table')) ||
        (b.role === 'chair' && (a.role === 'coffee_table' || a.role === 'dining_table'));

      if (isSofaCoffee) {
        const status: MeasuredPairClearance['status'] =
          dist.gapCm < 32 ? 'critical' : dist.gapCm < 38 || dist.gapCm > 58 ? 'warning' : 'optimal';
        pairClearances.push({
          itemA: a,
          itemB: b,
          gapCm: dist.gapCm,
          x1Cm: dist.x1,
          y1Cm: dist.y1,
          x2Cm: dist.x2,
          y2Cm: dist.y2,
          pairKind: 'sofa_coffee_table',
          recommendedMinCm: 38,
          recommendedMaxCm: 48,
          status,
        });
      } else if (isSeatingTable) {
        const status: MeasuredPairClearance['status'] =
          dist.gapCm < 30 ? 'critical' : dist.gapCm < 45 ? 'warning' : 'optimal';
        pairClearances.push({
          itemA: a,
          itemB: b,
          gapCm: dist.gapCm,
          x1Cm: dist.x1,
          y1Cm: dist.y1,
          x2Cm: dist.x2,
          y2Cm: dist.y2,
          pairKind: 'seating_table',
          recommendedMinCm: 45,
          status,
        });
      } else if (dist.gapCm <= 130) {
        const status: MeasuredPairClearance['status'] =
          dist.gapCm < 55 ? 'critical' : dist.gapCm < 80 ? 'warning' : 'optimal';
        pairClearances.push({
          itemA: a,
          itemB: b,
          gapCm: dist.gapCm,
          x1Cm: dist.x1,
          y1Cm: dist.y1,
          x2Cm: dist.x2,
          y2Cm: dist.y2,
          pairKind: 'walkway_gap',
          recommendedMinCm: 80,
          status,
        });
      }
    }
  }

  pairClearances.sort((a, b) => a.gapCm - b.gapCm);

  const openingChecks: OpeningClearanceCheck[] = floorPlan.openings.map((op) => {
    const opBox = getOpeningAnchorBox(op, roomW, roomD);
    const recommendedMinCm = op.type === 'door' ? Math.max(90, op.widthCm) : 55;
    let best: { item: EffectiveItemBox; dist: ReturnType<typeof closestPointsBetweenBoxes> } | null = null;

    for (const item of solidItems) {
      const dist = closestPointsBetweenBoxes(opBox, item);
      if (!best || dist.gapCm < best.dist.gapCm) {
        best = { item, dist };
      }
    }

    if (!best) {
      return {
        openingId: op.id,
        openingLabel: op.labelHebrew,
        openingType: op.type,
        wall: op.wall,
        nearestItemId: null,
        nearestItemName: null,
        clearanceCm: Math.min(roomW, roomD),
        recommendedMinCm,
        x1Cm: Math.round(opBox.x + opBox.w / 2),
        y1Cm: Math.round(opBox.y + opBox.h / 2),
        x2Cm: Math.round(opBox.x + opBox.w / 2),
        y2Cm: Math.round(opBox.y + opBox.h / 2),
        status: 'optimal',
      };
    }

    const status: OpeningClearanceCheck['status'] =
      best.dist.gapCm < Math.round(recommendedMinCm * 0.65)
        ? 'critical'
        : best.dist.gapCm < recommendedMinCm
          ? 'warning'
          : 'optimal';

    return {
      openingId: op.id,
      openingLabel: op.labelHebrew,
      openingType: op.type,
      wall: op.wall,
      nearestItemId: best.item.instanceId,
      nearestItemName: best.item.name,
      clearanceCm: best.dist.gapCm,
      recommendedMinCm,
      x1Cm: best.dist.x1,
      y1Cm: best.dist.y1,
      x2Cm: best.dist.x2,
      y2Cm: best.dist.y2,
      status,
    };
  });

  const wallGaps = solidItems.map((it) => ({
    instanceId: it.instanceId,
    name: it.name,
    northCm: Math.max(0, it.y),
    southCm: Math.max(0, roomD - (it.y + it.h)),
    westCm: Math.max(0, it.x),
    eastCm: Math.max(0, roomW - (it.x + it.w)),
  }));

  const walkwayCandidates = [
    ...pairClearances.filter((p) => p.pairKind === 'walkway_gap').map((p) => p.gapCm),
    ...openingChecks.filter((o) => o.openingType === 'door').map((o) => o.clearanceCm),
  ];
  const minWalkwayClearanceCm =
    walkwayCandidates.length > 0 ? Math.min(...walkwayCandidates) : Math.min(roomW, roomD);

  const tightBottleneckCount =
    pairClearances.filter((p) => p.status !== 'optimal').length +
    openingChecks.filter((o) => o.status !== 'optimal').length;

  return {
    roomAreaSqm,
    occupiedAreaSqm,
    furnitureCoveragePct,
    minWalkwayClearanceCm,
    items,
    pairClearances,
    openingChecks,
    wallGaps,
    tightBottleneckCount,
  };
}
