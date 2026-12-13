import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Compass,
  Eye,
  EyeOff,
  Footprints,
  Move,
  RefreshCw,
  Ruler,
  ShieldCheck,
  Sparkles,
  Target,
} from 'lucide-react';
import type {
  FloorPlanPlacedItem,
  FloorPlanSpec,
  ProjectMode,
  RoomType,
  SpatialAuditReport,
  SpatialBottleneck,
  SpatialBottleneckCategory,
  SpatialTrafficPath,
} from '../types';
import { computeSpatialGeometry } from '../utils/spatialGeometry';

interface AISpatialAuditorProps {
  floorPlan: FloorPlanSpec;
  placedItems: FloorPlanPlacedItem[];
  roomType: RoomType;
  projectMode: ProjectMode;
  auditReport: SpatialAuditReport | null;
  onAuditCompleted: (report: SpatialAuditReport) => void;
  showOverlay: boolean;
  onToggleOverlay: () => void;
  selectedBottleneckId: string | null;
  onSelectBottleneck: (bottleneck: SpatialBottleneck | null) => void;
  onApplySuggestedMove: (
    instanceId: string,
    targetXCm: number,
    targetYCm: number,
    titleHebrew: string
  ) => void;
}

const CATEGORY_LABELS: Record<SpatialBottleneckCategory, string> = {
  sofa_table: 'ספה ↔ שולחן קפה',
  walkway: 'מעבר ראשי',
  door_swing: 'רדיוס פתיחת דלת',
  seating_pullout: 'שליפת כיסאות וישיבה',
  window_access: 'גישה לחלון ואור טבעי',
  zone_crowding: 'צפיפות אזורית',
};

const ERGONOMIC_BENCHMARKS = [
  { label: 'ספה ↔ שולחן סלון', range: '38–48 ס״מ', note: 'טווח הושטת יד ונוחות רגליים' },
  { label: 'מעבר תנועה ראשי', range: '90+ ס״מ', note: 'מעבר דו-כיווני ללא הפרעה' },
  { label: 'שליפת כיסא אוכל', range: '90 ס״מ', note: 'ישיבה ומעבר מאחורי הסועד' },
  { label: 'רדיוס דלת כניסה', range: '90+ ס״מ', note: 'פתיחה מלאה ללא התנגשות' },
];

export const AISpatialAuditor: React.FC<AISpatialAuditorProps> = ({
  floorPlan,
  placedItems,
  roomType,
  projectMode,
  auditReport,
  onAuditCompleted,
  showOverlay,
  onToggleOverlay,
  selectedBottleneckId,
  onSelectBottleneck,
  onApplySuggestedMove,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [severityFilter, setSeverityFilter] = useState<'all' | 'issues' | 'optimal'>('all');
  const [auditedSignature, setAuditedSignature] = useState<string | null>(null);

  const liveGeometry = useMemo(
    () => computeSpatialGeometry(floorPlan, placedItems),
    [floorPlan, placedItems]
  );

  const currentSignature = useMemo(() => {
    const itemsSig = placedItems
      .map((i) => `${i.instanceId}:${i.xCm},${i.yCm},${i.rotationDeg}`)
      .sort()
      .join('|');
    return `${floorPlan.roomWidthCm}x${floorPlan.roomDepthCm}|${roomType}|${itemsSig}`;
  }, [floorPlan.roomWidthCm, floorPlan.roomDepthCm, roomType, placedItems]);

  const layoutChangedSinceAudit =
    Boolean(auditReport) && auditedSignature !== null && auditedSignature !== currentSignature;

  async function handleRunAudit() {
    if (placedItems.length === 0) {
      setError('יש להציב לפחות פריט ריהוט אחד על תוכנית החדר כדי להפעיל את בקר המרחב.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/room-planner/spatial-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          floorPlan,
          placedItems,
          roomType,
          projectMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? 'שגיאה בביצוע הביקורת המרחבית.');
      }
      onAuditCompleted(data.audit as SpatialAuditReport);
      setAuditedSignature(currentSignature);
      onSelectBottleneck(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בהפעלת בקר המרחב (AI).');
    } finally {
      setLoading(false);
    }
  }

  const filteredBottlenecks = useMemo(() => {
    if (!auditReport) return [];
    if (severityFilter === 'issues') {
      return auditReport.bottlenecks.filter((b) => b.severity !== 'optimal');
    }
    if (severityFilter === 'optimal') {
      return auditReport.bottlenecks.filter((b) => b.severity === 'optimal');
    }
    return auditReport.bottlenecks;
  }, [auditReport, severityFilter]);

  const issueCount = useMemo(
    () => (auditReport ? auditReport.bottlenecks.filter((b) => b.severity !== 'optimal').length : 0),
    [auditReport]
  );

  function trafficStatusMeta(status: SpatialTrafficPath['status']) {
    if (status === 'clear') {
      return {
        label: 'מעבר חופשי',
        border: 'border-[#B9DBC6]',
        bg: 'bg-[#EEF7F2]',
        text: 'text-[#1E4D36]',
        dot: 'bg-[#1E6B4F]',
      };
    }
    if (status === 'blocked') {
      return {
        label: 'נתיב חסום',
        border: 'border-[#E9B4AA]',
        bg: 'bg-[#FFF3F1]',
        text: 'text-[#9A3412]',
        dot: 'bg-[#B91C1C]',
      };
    }
    return {
      label: 'מעבר צר',
      border: 'border-[#EBD6B2]',
      bg: 'bg-[#FEF9EE]',
      text: 'text-[#92400E]',
      dot: 'bg-[#D97706]',
    };
  }

  function scoreColor(score: number): string {
    if (score >= 82) return 'text-[#1E6B4F]';
    if (score >= 65) return 'text-[#B45309]';
    return 'text-[#B91C1C]';
  }

  function barColor(score: number): string {
    if (score >= 82) return 'bg-[#1E6B4F]';
    if (score >= 65) return 'bg-[#D97706]';
    return 'bg-[#B91C1C]';
  }

  return (
    <div
      id="spatial-auditor"
      className="mt-6 rounded-2xl border border-[#E2E1DC] bg-white p-4 shadow-xs sm:mt-8 sm:p-6"
    >
      {/* Header Row */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#EAE9E5] pb-4 sm:pb-5 lg:flex-row lg:items-end">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1E6B4F]">
            <Activity className="h-4 w-4 shrink-0" />
            <span>AI Spatial Auditor · ביקורת זרימה, ארגונומיה וצווארי בקבוק</span>
          </div>
          <h3 className="font-display mt-1 text-xl font-medium text-[#222222] sm:text-2xl">
            בקר מרחב אדריכלי לתוכנית החדר
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#595959]">
            מנתח את המרווחים בסנטימטרים בין רהיטים, פתחים ומסלולי תנועה לפי תקני ארגונומיה אדריכליים (Neufert / NKBA) ומאתר צווארי בקבוק עם הצעות הזזה מיידיות.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          {auditReport && (
            <button
              type="button"
              onClick={onToggleOverlay}
              className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors sm:w-auto sm:whitespace-nowrap ${
                showOverlay
                  ? 'border-[#1E6B4F] bg-[#EEF7F3] text-[#1E6B4F]'
                  : 'border-[#DCDAD3] bg-white text-[#595959] hover:border-[#1E6B4F]'
              }`}
            >
              {showOverlay ? <Eye className="h-3.5 w-3.5 shrink-0" /> : <EyeOff className="h-3.5 w-3.5 shrink-0" />}
              <span>{showOverlay ? 'שכבת זרימה בתוכנית: פעילה' : 'הצג שכבת זרימה בתוכנית'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={loading || placedItems.length === 0}
            onClick={() => void handleRunAudit()}
            className="btn-primary w-full px-4 py-2.5 text-xs disabled:opacity-55 sm:w-auto sm:py-2 sm:whitespace-nowrap"
          >
            {loading ? (
              <>
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                <span>מבצע ניתוח ארגונומי עמוק...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {auditReport ? 'רענן ביקורת מרחבית (AI)' : 'הפעל ביקורת מרחבית עמוקה (AI)'}
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Live Deterministic Geometric Telemetry Strip */}
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[#EAE8E1] bg-[#FAF9F7] px-4 py-3">
          <div className="text-[11px] text-[#595959]">שטח חדר כולל</div>
          <div className="mt-0.5 font-mono-nums text-lg font-bold text-[#222222]">
            {liveGeometry.roomAreaSqm} מ״ר
          </div>
          <div className="font-mono-nums text-[10px] text-[#7A7973]">
            {floorPlan.roomWidthCm}×{floorPlan.roomDepthCm} ס״מ
          </div>
        </div>

        <div className="rounded-xl border border-[#EAE8E1] bg-[#FAF9F7] px-4 py-3">
          <div className="text-[11px] text-[#595959]">תפוסת ריהוט ברצפה</div>
          <div
            className={`mt-0.5 font-mono-nums text-lg font-bold ${
              liveGeometry.furnitureCoveragePct > 60
                ? 'text-[#B91C1C]'
                : liveGeometry.furnitureCoveragePct >= 30
                  ? 'text-[#1E6B4F]'
                  : 'text-[#222222]'
            }`}
          >
            {liveGeometry.furnitureCoveragePct}%
          </div>
          <div className="text-[10px] text-[#7A7973]">טווח מאוזן: 35%–55%</div>
        </div>

        <div className="rounded-xl border border-[#EAE8E1] bg-[#FAF9F7] px-4 py-3">
          <div className="text-[11px] text-[#595959]">מרווח מעבר צר ביותר</div>
          <div
            className={`mt-0.5 font-mono-nums text-lg font-bold ${
              placedItems.length === 0
                ? 'text-[#7A7973]'
                : liveGeometry.minWalkwayClearanceCm < 60
                  ? 'text-[#B91C1C]'
                  : liveGeometry.minWalkwayClearanceCm < 85
                    ? 'text-[#B45309]'
                    : 'text-[#1E6B4F]'
            }`}
          >
            {placedItems.length > 0 ? `${liveGeometry.minWalkwayClearanceCm} ס״מ` : '—'}
          </div>
          <div className="text-[10px] text-[#7A7973]">תקן מעבר ראשי: 90+ ס״מ</div>
        </div>

        <div className="rounded-xl border border-[#EAE8E1] bg-[#FAF9F7] px-4 py-3">
          <div className="text-[11px] text-[#595959]">התרעות גיאומטריה חיות</div>
          <div
            className={`mt-0.5 font-mono-nums text-lg font-bold ${
              liveGeometry.tightBottleneckCount > 0 ? 'text-[#B45309]' : 'text-[#1E6B4F]'
            }`}
          >
            {liveGeometry.tightBottleneckCount}
          </div>
          <div className="text-[10px] text-[#7A7973]">
            {placedItems.length} פריטים נבדקים בזמן אמת
          </div>
        </div>
      </div>

      {layoutChangedSinceAudit && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EBD6B2] bg-[#FEF9EE] px-4 py-2.5 text-xs text-[#92400E]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>פריסת הריהוט בתוכנית עודכנה מאז הביקורת האחרונה — רעננו את הביקורת לקבלת ציונים מעודכנים.</span>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleRunAudit()}
            className="font-semibold text-[#1E6B4F] underline hover:text-[#144B37]"
          >
            רענן עכשיו
          </button>
        </div>
      )}

      {error && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#E5A99C] bg-[#FFF4F1] px-4 py-3 text-xs text-[#9A3412]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Pre-Audit Benchmarks & Instant Geometry Preview */}
      {!auditReport ? (
        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="rounded-xl border border-[#EAE8E1] bg-[#FAF9F7] p-4 lg:col-span-7">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#222222]">
              <Ruler className="h-4 w-4 text-[#1E6B4F]" />
              <span>תקני ארגונומיה וזרימה הנבדקים בביקורת</span>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {ERGONOMIC_BENCHMARKS.map((bm) => (
                <div
                  key={bm.label}
                  className="rounded-lg border border-[#E6E4DC] bg-white px-3 py-2.5"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-[#222222]">{bm.label}</span>
                    <span className="font-mono-nums text-xs font-bold text-[#1E6B4F]">
                      {bm.range}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#595959]">{bm.note}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[#EAE8E1] bg-white p-4 lg:col-span-5">
            <div className="text-xs font-semibold text-[#222222]">
              מדידות מרווח מיידיות מהפריסה הנוכחית
            </div>
            {liveGeometry.pairClearances.length === 0 && placedItems.length === 0 ? (
              <p className="mt-2 text-xs leading-relaxed text-[#595959]">
                גררו רהיטים מהקטלוג אל תוכנית החדר למעלה, ולאחר מכן לחצו על ״הפעל ביקורת מרחבית עמוקה (AI)״ למיפוי מסלולי תנועה וצווארי בקבוק.
              </p>
            ) : liveGeometry.pairClearances.length === 0 ? (
              <p className="mt-2 text-xs leading-relaxed text-[#595959]">
                מוצב כרגע פריט אחד בתוכנית. ניתן להריץ כבר עכשיו ביקורת מרווח מול פתחים ודלתות, או להוסיף פריטים נוספים (למשל שולחן סלון וכורסה) לניתוח מלא.
              </p>
            ) : (
              <div className="mt-2.5 space-y-2">
                {liveGeometry.pairClearances.slice(0, 4).map((pair) => (
                  <div
                    key={`${pair.itemA.instanceId}-${pair.itemB.instanceId}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#EAE8E1] bg-[#FAF9F7] px-3 py-2 text-[11px]"
                  >
                    <span className="truncate text-[#333333]">
                      {pair.itemA.name} ↔ {pair.itemB.name}
                    </span>
                    <span
                      className={`font-mono-nums shrink-0 font-bold ${
                        pair.status === 'critical'
                          ? 'text-[#B91C1C]'
                          : pair.status === 'warning'
                            ? 'text-[#B45309]'
                            : 'text-[#1E6B4F]'
                      }`}
                    >
                      {pair.gapCm} ס״מ
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Full AI Spatial Audit Report */
        <div className="mt-6 space-y-6">
          {/* Executive Score + Sub-Scores */}
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-[#DCE6DF] bg-[#F7FAF8] p-4 sm:gap-5 sm:p-5 lg:grid-cols-12">
            <div className="flex flex-col items-start gap-3 sm:flex-row sm:gap-4 lg:col-span-7">
              <div className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-2xl border border-[#DCE6DF] bg-white shadow-2xs">
                <span
                  className={`font-mono-nums text-2xl font-bold leading-none ${scoreColor(
                    auditReport.overallScore
                  )}`}
                >
                  {auditReport.overallScore}
                </span>
                <span className="mt-1 text-[10px] font-medium text-[#595959]">מתוך 100</span>
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#1E6B4F]">
                  {auditReport.flowGradeHebrew}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#2F3331]">
                  {auditReport.executiveSummaryHebrew}
                </p>
              </div>
            </div>

            <div className="space-y-2.5 border-t border-[#DCE6DF] pt-4 lg:col-span-5 lg:border-t-0 lg:border-r lg:pt-0 lg:pr-5">
              {[
                { label: 'זרימת תנועה ומעברים', val: auditReport.metrics.circulationScore },
                { label: 'ארגונומיה ומרחקי שימוש', val: auditReport.metrics.ergonomicsScore },
                { label: 'גישה לאור טבעי ופתחים', val: auditReport.metrics.daylightAccessScore },
              ].map((m) => (
                <div key={m.label} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[#333333]">{m.label}</span>
                    <span className={`font-mono-nums font-bold ${scoreColor(m.val)}`}>
                      {m.val}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-sm bg-[#E4E9E6]">
                    <div
                      className={`h-full transition-all duration-300 ${barColor(m.val)}`}
                      style={{ width: `${m.val}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 2-Column Deep Insights: Flow Bottlenecks + Traffic Patterns */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Flow Bottlenecks & Ergonomic Clearances (7 cols) */}
            <div className="space-y-3 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#222222]">
                  <Target className="h-4 w-4 text-[#1E6B4F]" />
                  <span>
                    צווארי בקבוק ומרווחים ארגונומיים ({auditReport.bottlenecks.length})
                  </span>
                </div>

                <div className="inline-flex flex-wrap rounded-lg border border-[#DCDAD3] bg-[#FAF9F7] p-0.5 text-[11px]">
                  {[
                    { id: 'all' as const, label: `הכל (${auditReport.bottlenecks.length})` },
                    { id: 'issues' as const, label: `דרוש תיקון (${issueCount})` },
                    {
                      id: 'optimal' as const,
                      label: `תקין (${auditReport.bottlenecks.length - issueCount})`,
                    },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSeverityFilter(tab.id)}
                      className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                        severityFilter === tab.id
                          ? 'bg-[#1E6B4F] text-white'
                          : 'text-[#595959] hover:text-[#222222]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredBottlenecks.length === 0 ? (
                <div className="rounded-xl border border-[#EAE8E1] bg-[#FAF9F7] p-5 text-center text-xs text-[#595959]">
                  אין ממצאים בקטגוריה שנבחרה.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredBottlenecks.map((bn) => {
                    const isSelected = selectedBottleneckId === bn.id;
                    const sevStyle =
                      bn.severity === 'critical'
                        ? {
                            border: 'border-[#E6B3AA]',
                            accent: 'bg-[#B91C1C]',
                            badgeText: 'text-[#9A3412]',
                            label: 'צוואר בקבוק קריטי',
                          }
                        : bn.severity === 'warning'
                          ? {
                              border: 'border-[#E8CFA1]',
                              accent: 'bg-[#D97706]',
                              badgeText: 'text-[#92400E]',
                              label: 'מרווח טעון שיפור',
                            }
                          : {
                              border: 'border-[#B9DBC6]',
                              accent: 'bg-[#1E6B4F]',
                              badgeText: 'text-[#1E4D36]',
                              label: 'מרווח ארגונומי תקין',
                            };

                    return (
                      <div
                        key={bn.id}
                        className={`rounded-xl border bg-white p-4 transition-all ${
                          isSelected
                            ? 'border-[#1E6B4F] ring-1 ring-[#1E6B4F]/30 shadow-sm'
                            : `${sevStyle.border} hover:border-[#1E6B4F]/60`
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <span className={`inline-block h-2 w-2 rounded-full ${sevStyle.accent}`} />
                              <span className={`font-semibold ${sevStyle.badgeText}`}>
                                {sevStyle.label}
                              </span>
                              <span className="text-[#8A8880]">·</span>
                              <span className="text-[#595959]">
                                {CATEGORY_LABELS[bn.category]}
                              </span>
                            </div>
                            <h4 className="mt-1 text-sm font-semibold text-[#222222]">
                              {bn.titleHebrew}
                            </h4>
                          </div>

                          <div className="rounded-lg border border-[#EAE8E1] bg-[#FAF9F7] px-2.5 py-1.5 text-left">
                            <div className="font-mono-nums text-xs font-bold text-[#222222]">
                              נמדד: {bn.measuredCm} ס״מ
                            </div>
                            <div className="font-mono-nums text-[10px] text-[#595959]">
                              תקן:{' '}
                              {bn.recommendedMaxCm
                                ? `${bn.recommendedMinCm}–${bn.recommendedMaxCm} ס״מ`
                                : `${bn.recommendedMinCm}+ ס״מ`}
                            </div>
                          </div>
                        </div>

                        <p className="mt-2 text-xs leading-relaxed text-[#444440]">
                          {bn.explanationHebrew}
                        </p>

                        <div className="mt-2 rounded-lg bg-[#FAF9F7] px-3 py-2 text-[11px] text-[#333333]">
                          <div className="font-medium text-[#595959]">{bn.guidelineRefHebrew}</div>
                          <div className="mt-0.5 font-semibold text-[#1E6B4F]">
                            המלצת תיקון: {bn.fixActionHebrew}
                          </div>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectBottleneck(isSelected ? null : bn)}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11px] font-medium transition-colors ${
                              isSelected
                                ? 'border-[#1E6B4F] bg-[#1E6B4F] text-white'
                                : 'border-[#DCDAD3] bg-white text-[#333333] hover:border-[#1E6B4F] hover:text-[#1E6B4F]'
                            }`}
                          >
                            <Compass className="h-3.5 w-3.5" />
                            <span>{isSelected ? 'מודגש על התוכנית' : 'סמן מיקום בתוכנית'}</span>
                          </button>

                          {bn.suggestedMove && bn.severity !== 'optimal' && (
                            <button
                              type="button"
                              onClick={() =>
                                onApplySuggestedMove(
                                  bn.suggestedMove!.instanceId,
                                  bn.suggestedMove!.targetXCm,
                                  bn.suggestedMove!.targetYCm,
                                  bn.titleHebrew
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E6B4F] bg-[#EEF7F3] px-3 py-1.5 text-[11px] font-semibold text-[#1E6B4F] transition-colors hover:bg-[#1E6B4F] hover:text-white"
                            >
                              <Move className="h-3.5 w-3.5" />
                              <span>החל תיקון מיקום אוטומטי</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Traffic Patterns & Ergonomic Strengths (5 cols) */}
            <div className="space-y-4 lg:col-span-5">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-[#222222]">
                  <Footprints className="h-4 w-4 text-[#1E6B4F]" />
                  <span>דפוסי תנועה וזרימה בחלל ({auditReport.trafficPatterns.length})</span>
                </div>

                <div className="mt-3 space-y-2.5">
                  {auditReport.trafficPatterns.map((tp) => {
                    const meta = trafficStatusMeta(tp.status);
                    return (
                      <div
                        key={tp.id}
                        className={`rounded-xl border p-3.5 ${meta.border} ${meta.bg}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${meta.dot}`} />
                            <span className="text-xs font-semibold text-[#222222]">
                              {tp.nameHebrew}
                            </span>
                          </div>
                          <span className={`shrink-0 text-[11px] font-semibold ${meta.text}`}>
                            {meta.label}
                          </span>
                        </div>

                        <div className="mt-2 flex items-center justify-between text-[11px] text-[#444440]">
                          <span>רוחב צר ביותר בציר:</span>
                          <span className="font-mono-nums font-bold text-[#222222]">
                            {tp.minWidthCm} ס״מ{' '}
                            <span className="font-normal text-[#595959]">
                              (תקן {tp.recommendedWidthCm} ס״מ)
                            </span>
                          </span>
                        </div>

                        <p className="mt-1.5 text-[11px] leading-relaxed text-[#444440]">
                          {tp.noteHebrew}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {auditReport.ergonomicWinsHebrew.length > 0 && (
                <div className="rounded-xl border border-[#DCE6DF] bg-[#F7FAF8] p-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1E4D36]">
                    <ShieldCheck className="h-4 w-4 text-[#1E6B4F]" />
                    <span>חוזקות ארגונומיות בפריסה הנוכחית</span>
                  </div>
                  <ul className="mt-2.5 space-y-1.5 text-xs text-[#2F3A34]">
                    {auditReport.ergonomicWinsHebrew.map((win, idx) => (
                      <li key={`win-${idx}`} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1E6B4F]" />
                        <span>{win}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
