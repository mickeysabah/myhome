import React, { useMemo, useRef, useState } from 'react';
import {
  Ruler,
  Upload,
  Eye,
  ArrowRightLeft,
  AlertCircle,
  CheckCircle2,
  MousePointerClick,
} from 'lucide-react';
import type {
  FloorPlanSpec,
  ProjectMode,
  RoomType,
  SmartMeasureResult,
} from '../types';

interface SmartMeasureToolProps {
  projectMode: ProjectMode;
  roomType: RoomType;
  plannerSourceKind: 'sample' | 'upload';
  plannerSamplePath: string;
  plannerUploadedDataUrl: string | null;
  onSyncMeasuredFloorPlan: (spec: FloorPlanSpec) => void;
}

export const SmartMeasureTool: React.FC<SmartMeasureToolProps> = ({
  projectMode,
  roomType,
  plannerSourceKind,
  plannerSamplePath,
  plannerUploadedDataUrl,
  onSyncMeasuredFloorPlan,
}) => {
  const [sourceMode, setSourceMode] = useState<'planner' | 'upload'>('planner');
  const [customUploadUrl, setCustomUploadUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncedMessage, setSyncedMessage] = useState<string | null>(null);
  const [result, setResult] = useState<SmartMeasureResult | null>(null);

  // Real-time overlay toggles & calibration multiplier
  const [showWallLengths, setShowWallLengths] = useState(true);
  const [showRoomAreas, setShowRoomAreas] = useState(true);
  const [calibrationPct, setCalibrationPct] = useState<number>(100);

  // Interactive 2-point live tape measure on the uploaded floor plan
  const [tapeMode, setTapeMode] = useState(false);
  const [tapeStart, setTapeStart] = useState<{ x: number; y: number } | null>(null);
  const [tapeEnd, setTapeEnd] = useState<{ x: number; y: number } | null>(null);
  const [tapeHover, setTapeHover] = useState<{ x: number; y: number } | null>(null);
  const imageWrapRef = useRef<HTMLDivElement | null>(null);

  const previewUrl =
    sourceMode === 'upload' && customUploadUrl
      ? customUploadUrl
      : plannerSourceKind === 'upload' && plannerUploadedDataUrl
        ? plannerUploadedDataUrl
        : plannerSamplePath;

  const scaleFactor = calibrationPct / 100;

  const calibrated = useMemo(() => {
    if (!result) return null;
    const widthCm = Math.round(result.overallWidthCm * scaleFactor);
    const depthCm = Math.round(result.overallDepthCm * scaleFactor);
    const totalAreaSqm = Number((result.totalAreaSqm * scaleFactor * scaleFactor).toFixed(1));

    const walls = result.walls.map((w) => ({
      ...w,
      lengthCm: Math.round(w.lengthCm * scaleFactor),
    }));
    const rooms = result.rooms.map((r) => ({
      ...r,
      widthCm: Math.round(r.widthCm * scaleFactor),
      depthCm: Math.round(r.depthCm * scaleFactor),
      areaSqm: Number((r.areaSqm * scaleFactor * scaleFactor).toFixed(1)),
    }));
    const openings = result.detectedOpenings.map((op) => ({
      ...op,
      offsetCm: Math.round(op.offsetCm * scaleFactor),
      widthCm: Math.round(op.widthCm * scaleFactor),
    }));

    return { widthCm, depthCm, totalAreaSqm, walls, rooms, openings };
  }, [result, scaleFactor]);

  // Real-time distance calculation for the interactive 2-point tape measure
  const manualTapeDistanceCm = useMemo(() => {
    const p1 = tapeStart;
    const p2 = tapeEnd ?? tapeHover;
    if (!p1 || !p2) return null;
    const refW = calibrated?.widthCm ?? 540;
    const refD = calibrated?.depthCm ?? 440;
    const dxCm = ((p2.x - p1.x) / 100) * refW;
    const dyCm = ((p2.y - p1.y) / 100) * refD;
    return Math.round(Math.hypot(dxCm, dyCm));
  }, [tapeStart, tapeEnd, tapeHover, calibrated]);

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSyncedMessage(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomUploadUrl(reader.result);
        setSourceMode('upload');
        setResult(null);
        setTapeStart(null);
        setTapeEnd(null);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleRunMeasure() {
    setLoading(true);
    setError(null);
    setSyncedMessage(null);
    try {
      let imageDataUrl: string | undefined;
      let sampleImagePath: string | undefined;
      if (sourceMode === 'upload' && customUploadUrl) {
        imageDataUrl = customUploadUrl;
      } else if (plannerSourceKind === 'upload' && plannerUploadedDataUrl) {
        imageDataUrl = plannerUploadedDataUrl;
      } else {
        sampleImagePath = plannerSamplePath;
      }

      const res = await fetch('/api/smart-measure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl,
          sampleImagePath,
          projectMode,
          roomType,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? 'שגיאה בביצוע המדידה החכמה.');
      }
      setResult(data.measurement);
      setCalibrationPct(100);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה במדידת התוכנית.');
    } finally {
      setLoading(false);
    }
  }

  function handleImageClickForTape(e: React.MouseEvent<HTMLDivElement>) {
    if (!tapeMode || !imageWrapRef.current) return;
    const rect = imageWrapRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));

    if (!tapeStart || tapeEnd) {
      setTapeStart({ x, y });
      setTapeEnd(null);
    } else {
      setTapeEnd({ x, y });
    }
  }

  function handleImageMoveForTape(e: React.MouseEvent<HTMLDivElement>) {
    if (!tapeMode || !tapeStart || tapeEnd || !imageWrapRef.current) return;
    const rect = imageWrapRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setTapeHover({ x, y });
  }

  function handleSyncToPlanner() {
    if (!result || !calibrated) return;
    const naturalWall = calibrated.openings.find((o) => o.type === 'window')?.wall ?? 'north';
    const nextSpec: FloorPlanSpec = {
      id: `fp-measured-${Date.now()}`,
      roomTitleHebrew:
        calibrated.rooms[0]?.nameHebrew
          ? `תוכנית מכוילת — ${calibrated.rooms[0].nameHebrew} (${calibrated.totalAreaSqm} מ״ר)`
          : `תוכנית מדודה (${calibrated.widthCm}×${calibrated.depthCm} ס״מ)`,
      roomWidthCm: calibrated.widthCm,
      roomDepthCm: calibrated.depthCm,
      naturalLightWall: naturalWall,
      scaleNoteHebrew: `מכויל אוטומטית ע״י Smart Measure (${calibrationPct}%) · שטח מדוד: ${calibrated.totalAreaSqm} מ״ר.`,
      openings: calibrated.openings,
    };
    onSyncMeasuredFloorPlan(nextSpec);
    setSyncedMessage(
      `המידות (${calibrated.widthCm}×${calibrated.depthCm} ס״מ · ${calibrated.totalAreaSqm} מ״ר) סונכרנו בהצלחה לתוכנית הריהוט למעלה.`
    );
  }

  return (
    <div id="smart-measure" className="mt-10 rounded-xl border border-[#C6D5D8] bg-white p-6 shadow-xs">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#E5EAEB] pb-5 lg:flex-row lg:items-end">
        <div className="max-w-xl">
          <div className="flex items-center gap-2 text-xs font-medium text-[#1E6B4F]">
            <Ruler className="h-4 w-4" />
            <span>Smart Measure · מדידת קירות ושטחים בזמן אמת</span>
          </div>
          <h3 className="font-display mt-1 text-xl font-medium text-[#222222] sm:text-2xl">
            מדידה חכמה וכיול קנה מידה מתמונת תוכנית
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#595959]">
            חישוב אוטומטי של אורכי קירות בסנטימטרים ושטחי חדרים במ״ר על גבי התוכנית שהועלתה, כולל שכבות מדידה חיות וסנכרון ישיר לסקאלת מתכנן הריהוט.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSourceMode('planner');
              setResult(null);
            }}
            className={`rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
              sourceMode === 'planner'
                ? 'border-[#1E6B4F] bg-[#EDF5F1] text-[#1E6B4F]'
                : 'border-[#DCDAD3] bg-white text-[#595959] hover:border-[#1E6B4F]'
            }`}
          >
            השתמש בתמונת המתכנן
          </button>

          <label className="btn-secondary cursor-pointer px-3.5 py-2 text-xs whitespace-nowrap">
            <Upload className="h-3.5 w-3.5 text-[#1E6B4F]" />
            <span>העלה שרטוט למדידה</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>

          <button
            type="button"
            disabled={loading}
            onClick={handleRunMeasure}
            className="btn-primary px-4 py-2 text-xs whitespace-nowrap"
          >
            {loading ? 'מודד קירות ושטחים...' : 'מדוד קירות ושטחים'}
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-[#E5A99C] bg-[#FFF4F1] px-4 py-3 text-xs text-[#9A3412]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {syncedMessage && (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-[#8AB89E] bg-[#EEF6F1] px-4 py-3 text-xs text-[#1E4D36]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{syncedMessage}</span>
        </div>
      )}

      {/* Workspace Grid */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Real-Time Dimension Overlay Canvas (7 cols) */}
        <div className="rounded-xl border border-[#E2E8EA] bg-[#FAFBFB] p-4 lg:col-span-7">
          {/* Live Overlay Controls Bar */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowWallLengths((v) => !v)}
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  showWallLengths
                    ? 'border-[#1E6B4F] bg-[#1E6B4F] text-white'
                    : 'border-[#DCDAD3] bg-white text-[#3C4F56]'
                }`}
              >
                <Eye className="h-3 w-3" />
                <span>אורכי קירות (ס״מ)</span>
              </button>
              <button
                type="button"
                onClick={() => setShowRoomAreas((v) => !v)}
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  showRoomAreas
                    ? 'border-[#2D6A4F] bg-[#2D6A4F] text-white'
                    : 'border-[#DCDAD3] bg-white text-[#3C4F56]'
                }`}
              >
                <Eye className="h-3 w-3" />
                <span>שטחי חדרים (מ״ר)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTapeMode((v) => !v);
                  setTapeStart(null);
                  setTapeEnd(null);
                  setTapeHover(null);
                }}
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  tapeMode
                    ? 'border-[#B45309] bg-[#B45309] text-white'
                    : 'border-[#DCDAD3] bg-white text-[#3C4F56]'
                }`}
              >
                <MousePointerClick className="h-3 w-3" />
                <span>{tapeMode ? 'סרגל מדידה פעיל (לחץ 2 נקודות)' : 'סרגל מדידה ידני'}</span>
              </button>
            </div>

            {manualTapeDistanceCm !== null && (
              <div className="rounded-lg border border-[#B45309]/40 bg-[#FDF7ED] px-2.5 py-1 font-mono-nums text-xs font-semibold text-[#92400E]">
                מדידה ידנית: {manualTapeDistanceCm} ס״מ
              </div>
            )}
          </div>

          {/* Image + SVG Dimension Overlay */}
          <div
            ref={imageWrapRef}
            onClick={handleImageClickForTape}
            onMouseMove={handleImageMoveForTape}
            className={`relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-[#DCDAD3] bg-[#ECE8DF] select-none ${
              tapeMode ? 'cursor-crosshair' : ''
            }`}
          >
            <img
              src={previewUrl}
              alt="תוכנית חדר למדידה חכמה"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />

            {calibrated && (
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 h-full w-full"
              >
                {/* Room Area Zones Overlay */}
                {showRoomAreas &&
                  calibrated.rooms.map((rm) => (
                    <g key={rm.id}>
                      <rect
                        x={rm.x}
                        y={rm.y}
                        width={rm.width}
                        height={rm.height}
                        fill="#2D6A4F"
                        fillOpacity="0.16"
                        stroke="#2D6A4F"
                        strokeWidth="0.45"
                        strokeDasharray="1.5 1"
                      />
                    </g>
                  ))}

                {/* Wall Length Dimension Lines */}
                {showWallLengths &&
                  calibrated.walls.map((w) => (
                    <g key={w.id}>
                      <line
                        x1={w.x1}
                        y1={w.y1}
                        x2={w.x2}
                        y2={w.y2}
                        stroke="#1E6B4F"
                        strokeWidth="0.7"
                      />
                      <circle cx={w.x1} cy={w.y1} r="1.1" fill="#1E6B4F" />
                      <circle cx={w.x2} cy={w.y2} r="1.1" fill="#1E6B4F" />
                    </g>
                  ))}

                {/* Manual 2-point interactive tape measure */}
                {tapeStart && (tapeEnd || tapeHover) && (
                  <g>
                    <line
                      x1={tapeStart.x}
                      y1={tapeStart.y}
                      x2={(tapeEnd ?? tapeHover)!.x}
                      y2={(tapeEnd ?? tapeHover)!.y}
                      stroke="#B45309"
                      strokeWidth="0.8"
                      strokeDasharray="1.8 1"
                    />
                    <circle cx={tapeStart.x} cy={tapeStart.y} r="1.3" fill="#B45309" />
                    <circle
                      cx={(tapeEnd ?? tapeHover)!.x}
                      cy={(tapeEnd ?? tapeHover)!.y}
                      r="1.3"
                      fill="#B45309"
                    />
                  </g>
                )}
              </svg>
            )}

            {/* Real-time Room Area Callout Labels */}
            {calibrated &&
              showRoomAreas &&
              calibrated.rooms.map((rm) => (
                <div
                  key={`rm-lbl-${rm.id}`}
                  style={{
                    left: `${rm.x + rm.width / 2}%`,
                    top: `${rm.y + rm.height / 2}%`,
                  }}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-md border border-[#2D6A4F] bg-white/95 px-2.5 py-1 text-center shadow-xs"
                >
                  <div className="text-[11px] font-semibold text-[#222222]">{rm.nameHebrew}</div>
                  <div className="font-mono-nums text-[11px] font-bold text-[#2D6A4F]">
                    {rm.areaSqm} מ״ר ({rm.widthCm}×{rm.depthCm})
                  </div>
                </div>
              ))}

            {/* Real-time Wall Length Callout Badges */}
            {calibrated &&
              showWallLengths &&
              calibrated.walls.map((w) => (
                <div
                  key={`w-lbl-${w.id}`}
                  style={{
                    left: `${(w.x1 + w.x2) / 2}%`,
                    top: `${(w.y1 + w.y2) / 2}%`,
                  }}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-md bg-[#1E6B4F] px-2 py-0.5 font-mono-nums text-[10px] font-semibold text-white shadow-xs whitespace-nowrap"
                >
                  {w.lengthCm} ס״מ
                </div>
              ))}

            {/* Manual Tape Distance Badge */}
            {tapeStart && (tapeEnd || tapeHover) && manualTapeDistanceCm !== null && (
              <div
                style={{
                  left: `${(tapeStart.x + (tapeEnd ?? tapeHover)!.x) / 2}%`,
                  top: `${(tapeStart.y + (tapeEnd ?? tapeHover)!.y) / 2}%`,
                }}
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-md bg-[#B45309] px-2 py-0.5 font-mono-nums text-[11px] font-bold text-white shadow"
              >
                {manualTapeDistanceCm} ס״מ
              </div>
            )}

            {/* Also render manual tape SVG even before AI analysis if user clicks tape tool */}
            {!calibrated && tapeStart && (tapeEnd || tapeHover) && (
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 h-full w-full"
              >
                <line
                  x1={tapeStart.x}
                  y1={tapeStart.y}
                  x2={(tapeEnd ?? tapeHover)!.x}
                  y2={(tapeEnd ?? tapeHover)!.y}
                  stroke="#B45309"
                  strokeWidth="0.8"
                />
                <circle cx={tapeStart.x} cy={tapeStart.y} r="1.3" fill="#B45309" />
                <circle
                  cx={(tapeEnd ?? tapeHover)!.x}
                  cy={(tapeEnd ?? tapeHover)!.y}
                  r="1.3"
                  fill="#B45309"
                />
              </svg>
            )}
          </div>
        </div>

        {/* Measured Readout, Calibration & Sync Column (5 cols) */}
        <div className="flex flex-col justify-between rounded-xl border border-[#E2E8EA] bg-[#FAF9F7] p-5 lg:col-span-5">
          {!calibrated || !result ? (
            <div className="my-auto py-8 text-center">
              <Ruler className="mx-auto h-7 w-7 text-[#1E6B4F]/50" />
              <div className="mt-2 text-sm font-medium text-[#222222]">
                ממתין להרצת Smart Measure
              </div>
              <p className="mx-auto mt-1 max-w-xs text-xs text-[#595959]">
                לחצו על ״מדוד קירות ושטחים״ כדי לחשב את אורכי הקירות והמ״ר מתמונת התוכנית ולכייל את מתכנן הריהוט.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Totals Strip */}
              <div className="grid grid-cols-3 gap-2 border-b border-[#E6E5E0] pb-4">
                <div className="rounded-lg border border-[#E6E5E0] bg-white p-2.5">
                  <div className="text-[11px] text-[#595959]">רוחב מדוד</div>
                  <div className="mt-0.5 font-mono-nums text-base font-bold text-[#222222]">
                    {calibrated.widthCm} ס״מ
                  </div>
                </div>
                <div className="rounded-lg border border-[#E6E5E0] bg-white p-2.5">
                  <div className="text-[11px] text-[#595959]">עומק מדוד</div>
                  <div className="mt-0.5 font-mono-nums text-base font-bold text-[#222222]">
                    {calibrated.depthCm} ס״מ
                  </div>
                </div>
                <div className="rounded-lg border border-[#B7D6C4] bg-[#EEF6F1] p-2.5">
                  <div className="text-[11px] text-[#1E4D36]">שטח כולל</div>
                  <div className="mt-0.5 font-mono-nums text-base font-bold text-[#2D6A4F]">
                    {calibrated.totalAreaSqm} מ״ר
                  </div>
                </div>
              </div>

              {/* Real-Time Calibration Factor Slider */}
              <div className="rounded-lg border border-[#D5E2E5] bg-[#EDF5F1] p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#1E6B4F]">כיול קנה מידה בזמן אמת</span>
                  <span className="font-mono-nums font-bold text-[#1E6B4F]">{calibrationPct}%</span>
                </div>
                <input
                  type="range"
                  min={75}
                  max={135}
                  value={calibrationPct}
                  onChange={(e) => setCalibrationPct(Number(e.target.value))}
                  aria-label="כיול קנה מידה באחוזים"
                  className="mt-2 w-full accent-[#1E6B4F]"
                />
                <div className="mt-1 text-[11px] text-[#4A5E65]">{result.calibrationNoteHebrew}</div>
              </div>

              {/* Wall Lengths List */}
              <div>
                <div className="mb-1.5 text-xs font-semibold text-[#222222]">
                  אורכי קירות מחושבים ({calibrated.walls.length})
                </div>
                <div className="max-h-36 divide-y divide-[#ECE8DF] overflow-y-auto rounded-lg border border-[#E6E5E0] bg-white">
                  {calibrated.walls.map((w) => (
                    <div key={w.id} className="flex items-center justify-between px-3 py-2 text-xs">
                      <span className="text-[#333333]">{w.labelHebrew}</span>
                      <span className="font-mono-nums font-semibold text-[#1E6B4F]">
                        {w.lengthCm} ס״מ
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Room Areas List */}
              <div>
                <div className="mb-1.5 text-xs font-semibold text-[#222222]">
                  שטחי חדרים מדודים ({calibrated.rooms.length})
                </div>
                <div className="divide-y divide-[#ECE8DF] rounded-lg border border-[#E6E5E0] bg-white">
                  {calibrated.rooms.map((rm) => (
                    <div key={rm.id} className="flex items-center justify-between px-3 py-2 text-xs">
                      <span className="text-[#333333]">
                        {rm.nameHebrew}{' '}
                        <span className="font-mono-nums text-[#6B7B80]">
                          ({rm.widthCm}×{rm.depthCm})
                        </span>
                      </span>
                      <span className="font-mono-nums font-semibold text-[#2D6A4F]">
                        {rm.areaSqm} מ״ר
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={handleSyncToPlanner}
                className="btn-primary w-full px-4 py-2.5 text-xs"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                <span>סנכרן מידות מדודות למתכנן הריהוט</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
