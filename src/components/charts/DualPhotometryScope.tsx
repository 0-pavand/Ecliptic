import React, { useMemo, useState } from 'react';
import { PredictResponse, TransitParams, evaluateCleanTransit } from '../../lib/physics';

interface DualPhotometryScopeProps {
  globalView: number[];
  localView: number[];
  params: TransitParams;
  prediction: PredictResponse;
  currentPhase: number;
  onScrubPhase: (phase: number) => void;
}

/**
 * Dual-View Photometry Oscilloscope (AstroNet Instrument Input Inspector)
 *
 * 1. Global View (2,001 bins, phase -0.5 to +0.5) with +-0.5 secondary-eclipse
 *    detector markers, interactive scrub/hover cursor, and global saliency strip.
 * 2. Local View (201 bins, +-4 durations) with toggleable U-shape vs. V-shape
 *    morphology reference overlay and 1D CNN Saliency Heat-Ribbon.
 */
export const DualPhotometryScope: React.FC<DualPhotometryScopeProps> = ({
  globalView,
  localView,
  params,
  prediction,
  currentPhase,
  onScrubPhase,
}) => {
  const [showMorphOverlay, setShowMorphOverlay] = useState(true);
  const [showSaliency, setShowSaliency] = useState(true);
  const [hoverGlobalIdx, setHoverGlobalIdx] = useState<number | null>(null);
  const [hoverLocalIdx, setHoverLocalIdx] = useState<number | null>(null);

  const W = 780;
  const HGlobal = 152;
  const HLocal = 186;
  const padL = 44;
  const padR = 16;
  const padT = 18;
  const padB = 26;
  const plotW = W - padL - padR;

  const accent =
    prediction.label === 'PC'
      ? '#22D3EE'
      : prediction.label === 'AFP'
        ? '#F43F5E'
        : '#F59E0B';

  // Downsample 2001 global bins into 401 min-preserving polyline segments for sharp SVG rendering
  const globalSvg = useMemo(() => {
    const plotH = HGlobal - padT - padB;
    const yOf = (v: number) => padT + ((0.35 - v) / 1.5) * plotH;
    const stride = 5;
    const pts: string[] = [];

    for (let i = 0; i < globalView.length; i += stride) {
      let extreme = globalView[i];
      for (let j = i; j < Math.min(globalView.length, i + stride); j++) {
        if (Math.abs(globalView[j]) > Math.abs(extreme)) extreme = globalView[j];
      }
      const x = padL + (i / (globalView.length - 1)) * plotW;
      pts.push(`${x.toFixed(1)},${yOf(extreme).toFixed(1)}`);
    }

    // Saliency heat blocks (80 bins across global view)
    const salBlocks: Array<{ x: number; w: number; opacity: number }> = [];
    const blockCount = 80;
    const sal = prediction.saliency_global;
    for (let b = 0; b < blockCount; b++) {
      const start = Math.floor((b / blockCount) * sal.length);
      const end = Math.min(sal.length, Math.floor(((b + 1) / blockCount) * sal.length));
      let maxS = 0;
      for (let k = start; k < end; k++) {
        if (sal[k] > maxS) maxS = sal[k];
      }
      salBlocks.push({
        x: padL + (b / blockCount) * plotW,
        w: plotW / blockCount + 0.5,
        opacity: Math.max(0, (maxS - 0.12) * 0.42),
      });
    }

    return {
      path: `M ${pts.join(' L ')}`,
      zeroY: yOf(0),
      minY: yOf(-1),
      plotH,
      salBlocks,
    };
  }, [globalView, prediction.saliency_global, plotW]);

  // Local View (201 bins, +-4 transit durations) + U-shape & V-shape reference overlays
  const localSvg = useMemo(() => {
    const plotH = HLocal - padT - padB - 14; // reserve 14px at bottom for CNN Saliency Heat-Ribbon
    const yOf = (v: number) => padT + ((0.35 - v) / 1.55) * plotH;

    const points: Array<{ x: number; y: number; v: number }> = localView.map((v, i) => ({
      x: padL + (i / (localView.length - 1)) * plotW,
      y: yOf(v),
      v,
    }));

    const linePath = `M ${points.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' L ')}`;

    // Compute pure idealized U-shape (b=0.15) and V-shape (b=0.95) overlays on the exact +-4 duration window
    const durationPhase = Math.min(0.28, Math.max(0.004, params.tce_duration / (params.tce_period * 24)));
    const localSpan = Math.min(0.48, durationPhase * 4);
    const uPts: string[] = [];
    const vPts: string[] = [];

    for (let i = 0; i < localView.length; i += 2) {
      const frac = -1 + (2 * i) / (localView.length - 1);
      const phase = frac * localSpan;
      const x = padL + (i / (localView.length - 1)) * plotW;

      const uVal = -evaluateCleanTransit(phase, {
        ...params,
        impact_parameter: 0.12,
        secondary_eclipse: 0,
        archetype: 'planet',
      });
      const vVal = -evaluateCleanTransit(phase, {
        ...params,
        impact_parameter: 0.96,
        secondary_eclipse: 0,
        archetype: 'binary',
      });
      uPts.push(`${x.toFixed(1)},${yOf(uVal).toFixed(1)}`);
      vPts.push(`${x.toFixed(1)},${yOf(vVal).toFixed(1)}`);
    }

    // Saliency heat ribbon cells (67 columns across 201 bins)
    const ribbonCols = 67;
    const sal = prediction.saliency_local;
    const ribbon: Array<{ x: number; w: number; weight: number }> = [];
    for (let c = 0; c < ribbonCols; c++) {
      const start = Math.floor((c / ribbonCols) * sal.length);
      const end = Math.min(sal.length, Math.floor(((c + 1) / ribbonCols) * sal.length));
      let sum = 0;
      for (let k = start; k < end; k++) sum += sal[k];
      const weight = sum / Math.max(1, end - start);
      ribbon.push({
        x: padL + (c / ribbonCols) * plotW,
        w: plotW / ribbonCols + 0.5,
        weight,
      });
    }

    return {
      points,
      linePath,
      uPath: `M ${uPts.join(' L ')}`,
      vPath: `M ${vPts.join(' L ')}`,
      zeroY: yOf(0),
      minY: yOf(-1),
      plotH,
      ribbon,
    };
  }, [localView, params, prediction.saliency_local, plotW]);

  // Helper: map saliency [0..1] to calibrated observatory ramp (void -> amber -> cyan/crimson)
  const saliencyColor = (w: number) => {
    if (prediction.label === 'PC') {
      if (w > 0.65) return `rgba(34, 211, 238, ${(0.28 + w * 0.65).toFixed(2)})`;
      return `rgba(245, 158, 11, ${(w * 0.55).toFixed(2)})`;
    }
    if (w > 0.6) return `rgba(244, 63, 94, ${(0.3 + w * 0.65).toFixed(2)})`;
    return `rgba(245, 158, 11, ${(w * 0.58).toFixed(2)})`;
  };

  const phaseCursorX = padL + Math.max(0, Math.min(1, currentPhase + 0.5)) * plotW;

  const handleGlobalPointer = (e: React.MouseEvent<SVGSVGElement>, click = false) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const frac = Math.max(0, Math.min(1, (relX - padL) / plotW));
    const idx = Math.round(frac * (globalView.length - 1));
    setHoverGlobalIdx(idx);
    if (click) {
      onScrubPhase(Number((frac - 0.5).toFixed(4)));
    }
  };

  const handleLocalPointer = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const frac = Math.max(0, Math.min(1, (relX - padL) / plotW));
    setHoverLocalIdx(Math.round(frac * (localView.length - 1)));
  };

  return (
    <div className="space-y-3" data-testid="dual-photometry-scope">
      {/* Scope 1: Global View (2,001 bins) */}
      <section className="border border-white/10 bg-[#0A0C12] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 text-xs">
            <h3 className="font-display font-semibold text-[#F4EFE6]">
              Global View · 2,001 Bins
            </h3>
            <span aria-hidden="true" className="text-white/25">/</span>
            <span className="font-mono text-[11px] text-[#F4EFE6]/55">
              Full Orbit (−P/2 to +P/2)
            </span>
          </div>

          <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums">
            {hoverGlobalIdx !== null ? (
              <span className="text-[#F4EFE6]/80">
                Phase {((hoverGlobalIdx / (globalView.length - 1)) - 0.5).toFixed(3)} · Flux{' '}
                {globalView[hoverGlobalIdx]?.toFixed(3)}
              </span>
            ) : (
              <span className={prediction.secondary_detected ? 'text-[#F43F5E]' : 'text-[#F4EFE6]/50'}>
                {prediction.secondary_detected
                  ? `Secondary Eclipse Detected (${(prediction.secondary_depth_ratio * 100).toFixed(0)}%)`
                  : 'Phase ±0.5 Secondary Detector: Clear'}
              </span>
            )}
          </div>
        </div>

        <svg
          viewBox={`0 0 ${W} ${HGlobal}`}
          className="w-full h-[138px] block cursor-crosshair select-none"
          onMouseMove={(e) => handleGlobalPointer(e, false)}
          onClick={(e) => handleGlobalPointer(e, true)}
          onMouseLeave={() => setHoverGlobalIdx(null)}
          role="img"
          aria-label="Global 2001-bin phase-folded photometry oscilloscope"
        >
          {/* Optional Global Saliency wash */}
          {showSaliency &&
            globalSvg.salBlocks.map((b, idx) => (
              <rect
                key={idx}
                x={b.x}
                y={padT}
                width={b.w}
                height={globalSvg.plotH}
                fill={accent}
                fillOpacity={b.opacity}
              />
            ))}

          {/* Secondary eclipse detector zones at phase -0.5 and +0.5 */}
          <rect
            x={padL}
            y={padT}
            width={22}
            height={globalSvg.plotH}
            fill={prediction.secondary_detected ? 'rgba(244,63,94,0.16)' : 'rgba(245,158,11,0.06)'}
          />
          <rect
            x={padL + plotW - 22}
            y={padT}
            width={22}
            height={globalSvg.plotH}
            fill={prediction.secondary_detected ? 'rgba(244,63,94,0.16)' : 'rgba(245,158,11,0.06)'}
          />

          {/* Baseline & -1.0 horizontal hairlines */}
          <line x1={padL} y1={globalSvg.zeroY} x2={padL + plotW} y2={globalSvg.zeroY} stroke="rgba(244,239,230,0.18)" strokeDasharray="3 3" />
          <line x1={padL} y1={globalSvg.minY} x2={padL + plotW} y2={globalSvg.minY} stroke="rgba(244,239,230,0.09)" strokeDasharray="2 4" />

          {/* Phase ticks */}
          {[-0.5, -0.25, 0, 0.25, 0.5].map((tick) => {
            const x = padL + (tick + 0.5) * plotW;
            const isSec = Math.abs(tick) === 0.5;
            return (
              <g key={tick}>
                <line
                  x1={x}
                  y1={padT}
                  x2={x}
                  y2={padT + globalSvg.plotH}
                  stroke={isSec ? 'rgba(245,158,11,0.35)' : 'rgba(244,239,230,0.08)'}
                />
                <text
                  x={x}
                  y={HGlobal - 7}
                  textAnchor={tick === -0.5 ? 'start' : tick === 0.5 ? 'end' : 'middle'}
                  className="fill-[#F4EFE6]/45 font-mono text-[10px]"
                >
                  {isSec ? `${tick > 0 ? '+0.5 (Sec)' : '-0.5 (Sec)'}` : tick === 0 ? '0.0 (Primary)' : tick.toFixed(2)}
                </text>
              </g>
            );
          })}

          {/* Y axis labels */}
          <text x={padL - 8} y={globalSvg.zeroY + 3} textAnchor="end" className="fill-[#F4EFE6]/45 font-mono text-[9.5px]">0.0</text>
          <text x={padL - 8} y={globalSvg.minY + 3} textAnchor="end" className="fill-[#F4EFE6]/45 font-mono text-[9.5px]">-1.0</text>

          {/* Global binned light curve */}
          <path d={globalSvg.path} fill="none" stroke={accent} strokeWidth="1.45" strokeLinejoin="round" />

          {/* Live synced 3D orbit phase cursor */}
          <line
            x1={phaseCursorX}
            y1={padT}
            x2={phaseCursorX}
            y2={padT + globalSvg.plotH}
            stroke="#F4EFE6"
            strokeOpacity="0.65"
            strokeWidth="1"
          />
          <polygon
            points={`${phaseCursorX - 4},${padT} ${phaseCursorX + 4},${padT} ${phaseCursorX},${padT + 6}`}
            fill="#F4EFE6"
          />

          {/* Hover crosshair */}
          {hoverGlobalIdx !== null && (
            <line
              x1={padL + (hoverGlobalIdx / (globalView.length - 1)) * plotW}
              y1={padT}
              x2={padL + (hoverGlobalIdx / (globalView.length - 1)) * plotW}
              y2={padT + globalSvg.plotH}
              stroke="#F59E0B"
              strokeOpacity="0.55"
              strokeDasharray="2 2"
            />
          )}
        </svg>
      </section>

      {/* Scope 2: Local View (201 bins, +-4 durations) + Morphology Overlay + CNN Saliency Ribbon */}
      <section className="border border-white/10 bg-[#0A0C12] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 text-xs">
            <h3 className="font-display font-semibold text-[#F4EFE6]">
              Local View · 201 Bins
            </h3>
            <span aria-hidden="true" className="text-white/25">/</span>
            <span className="font-mono text-[11px] text-[#F4EFE6]/55">
              Transit Zoom (±4 Durations)
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMorphOverlay((v) => !v)}
              aria-pressed={showMorphOverlay}
              className={`px-2.5 py-1 text-[11px] font-mono border transition-colors whitespace-nowrap cursor-pointer ${
                showMorphOverlay
                  ? 'border-[#22D3EE]/50 bg-[#22D3EE]/10 text-[#22D3EE]'
                  : 'border-white/10 text-[#F4EFE6]/55 hover:text-[#F4EFE6]'
              }`}
            >
              U / V Overlay
            </button>
            <button
              type="button"
              onClick={() => setShowSaliency((v) => !v)}
              aria-pressed={showSaliency}
              className={`px-2.5 py-1 text-[11px] font-mono border transition-colors whitespace-nowrap cursor-pointer ${
                showSaliency
                  ? 'border-[#F59E0B]/50 bg-[#F59E0B]/10 text-[#F59E0B]'
                  : 'border-white/10 text-[#F4EFE6]/55 hover:text-[#F4EFE6]'
              }`}
            >
              CNN Saliency
            </button>
          </div>
        </div>

        <svg
          viewBox={`0 0 ${W} ${HLocal}`}
          className="w-full h-[170px] block cursor-crosshair select-none"
          onMouseMove={handleLocalPointer}
          onMouseLeave={() => setHoverLocalIdx(null)}
          role="img"
          aria-label="Local 201-bin zoomed transit curve with U/V morphology overlay and 1D CNN saliency heat-ribbon"
        >
          {/* Reference horizontal gridlines */}
          <line x1={padL} y1={localSvg.zeroY} x2={padL + plotW} y2={localSvg.zeroY} stroke="rgba(244,239,230,0.18)" strokeDasharray="3 3" />
          <line x1={padL} y1={localSvg.minY} x2={padL + plotW} y2={localSvg.minY} stroke="rgba(244,239,230,0.09)" strokeDasharray="2 4" />

          {/* Duration axis ticks (-4d, -2d, 0, +2d, +4d) */}
          {[-4, -2, 0, 2, 4].map((d) => {
            const x = padL + ((d + 4) / 8) * plotW;
            return (
              <g key={d}>
                <line
                  x1={x}
                  y1={padT}
                  x2={x}
                  y2={padT + localSvg.plotH}
                  stroke={d === 0 ? 'rgba(244,239,230,0.2)' : 'rgba(244,239,230,0.06)'}
                  strokeDasharray={d === 0 ? '2 3' : undefined}
                />
                <text
                  x={x}
                  y={HLocal - 5}
                  textAnchor={d === -4 ? 'start' : d === 4 ? 'end' : 'middle'}
                  className="fill-[#F4EFE6]/45 font-mono text-[10px]"
                >
                  {d === 0 ? '0 (Mid-Transit)' : `${d > 0 ? '+' : ''}${d} dur`}
                </text>
              </g>
            );
          })}

          <text x={padL - 8} y={localSvg.zeroY + 3} textAnchor="end" className="fill-[#F4EFE6]/45 font-mono text-[9.5px]">0.0</text>
          <text x={padL - 8} y={localSvg.minY + 3} textAnchor="end" className="fill-[#F4EFE6]/45 font-mono text-[9.5px]">-1.0</text>

          {/* Toggleable U-shape (Cyan dashed) vs V-shape (Crimson dashed) reference overlays */}
          {showMorphOverlay && (
            <g>
              <path
                d={localSvg.uPath}
                fill="none"
                stroke="#22D3EE"
                strokeOpacity="0.45"
                strokeWidth="1.2"
                strokeDasharray="4 3"
              />
              <path
                d={localSvg.vPath}
                fill="none"
                stroke="#F43F5E"
                strokeOpacity="0.45"
                strokeWidth="1.2"
                strokeDasharray="2 3"
              />
            </g>
          )}

          {/* Raw binned scatter points */}
          {localSvg.points.map((pt, idx) =>
            idx % 2 === 0 ? (
              <circle
                key={idx}
                cx={pt.x}
                cy={pt.y}
                r="1.45"
                fill="#F4EFE6"
                fillOpacity="0.48"
              />
            ) : null
          )}

          {/* Continuous local photometry trace */}
          <path d={localSvg.linePath} fill="none" stroke={accent} strokeWidth="1.7" strokeLinejoin="round" />

          {/* 1D CNN Saliency Heat-Ribbon directly beneath local curve */}
          {showSaliency && (
            <g>
              <text
                x={padL - 8}
                y={padT + localSvg.plotH + 11}
                textAnchor="end"
                className="fill-[#F59E0B]/75 font-mono text-[8.5px]"
              >
                SAL
              </text>
              {localSvg.ribbon.map((cell, idx) => (
                <rect
                  key={idx}
                  x={cell.x}
                  y={padT + localSvg.plotH + 3}
                  width={cell.w}
                  height={9}
                  fill={saliencyColor(cell.weight)}
                />
              ))}
            </g>
          )}

          {/* Hover inspector */}
          {hoverLocalIdx !== null && localSvg.points[hoverLocalIdx] && (
            <g>
              <line
                x1={localSvg.points[hoverLocalIdx].x}
                y1={padT}
                x2={localSvg.points[hoverLocalIdx].x}
                y2={padT + localSvg.plotH}
                stroke="#F59E0B"
                strokeOpacity="0.55"
                strokeDasharray="2 2"
              />
              <circle
                cx={localSvg.points[hoverLocalIdx].x}
                cy={localSvg.points[hoverLocalIdx].y}
                r="3.2"
                fill="#F59E0B"
              />
            </g>
          )}
        </svg>

        {/* Quiet legend & hover readout */}
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#F4EFE6]/55 tabular-nums">
          <div className="flex items-center gap-4">
            {showMorphOverlay && (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-[1.5px] bg-[#22D3EE]/70 inline-block" />
                  <span>U-template (b=0.12)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-[1.5px] bg-[#F43F5E]/70 inline-block" />
                  <span>V-template (b=0.96)</span>
                </span>
              </>
            )}
            {showSaliency && (
              <span className="text-[#F59E0B]/80">
                Heat-Ribbon: 1D CNN Gradient Attribution
              </span>
            )}
          </div>

          <div>
            {hoverLocalIdx !== null ? (
              <span className="text-[#F4EFE6]/85">
                Bin {hoverLocalIdx + 1}/201 · Flux {localView[hoverLocalIdx]?.toFixed(3)} · Saliency{' '}
                {((prediction.saliency_local[hoverLocalIdx] ?? 0) * 100).toFixed(0)}%
              </span>
            ) : (
              <span>Morphology U-Score: {(prediction.morphology_score * 100).toFixed(0)}%</span>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
