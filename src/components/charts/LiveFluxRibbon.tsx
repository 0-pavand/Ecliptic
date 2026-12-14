import React, { useEffect, useMemo, useRef } from 'react';
import { KeplerTarget, evaluateCleanTransit } from '../../lib/physics';
import { detectSoftwareWebGL } from '../../lib/webgl';

interface LiveFluxRibbonProps {
  target: KeplerTarget;
  phaseRef: React.MutableRefObject<number>;
}

/**
 * Live Flux Oscilloscope Ribbon synchronized directly with the 3D Hero Stage.
 * Renders the target's phase-folded light curve (-0.5 to +0.5) and updates the
 * live reticle marker + instantaneous flux readout directly via DOM refs so
 * synchronization stays smooth with zero 60Hz React state churn.
 */
export const LiveFluxRibbon: React.FC<LiveFluxRibbonProps> = ({ target, phaseRef }) => {
  const cursorLineRef = useRef<SVGLineElement>(null);
  const cursorDotRef = useRef<SVGCircleElement>(null);
  const cursorRingRef = useRef<SVGCircleElement>(null);
  const phaseReadoutRef = useRef<HTMLSpanElement>(null);
  const fluxReadoutRef = useRef<HTMLSpanElement>(null);

  const width = 1320;
  const height = 118;
  const padL = 44;
  const padR = 20;
  const padT = 14;
  const padB = 22;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const isSoftwareGl = useMemo(() => detectSoftwareWebGL(), []);

  // Build crisp polyline points from the target's 2001-bin global view (downsampled to 401 points for SVG speed)
  const { tracePath, areaPath, accentColor, labelName } = useMemo(() => {
    const gv = target.global_view;
    const step = 5; // 2001 / 5 => 401 points
    const pts: string[] = [];

    const yForFlux = (f: number) => {
      // Map normalized flux [+0.30 .. -1.15] onto [padT .. padT + plotH]
      const t = (0.3 - f) / 1.45;
      return padT + Math.max(0, Math.min(1, t)) * plotH;
    };

    for (let i = 0; i < gv.length; i += step) {
      // Preserve deepest value inside each 5-bin stride so sharp transits never vanish
      let chosen = gv[i];
      for (let j = i; j < Math.min(gv.length, i + step); j++) {
        if (gv[j] < chosen) chosen = gv[j];
      }
      const x = padL + (i / (gv.length - 1)) * plotW;
      const y = yForFlux(chosen);
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }

    const baseLineY = yForFlux(0);
    const trace = `M ${pts.join(' L ')}`;
    const area = `${trace} L ${(padL + plotW).toFixed(1)},${baseLineY.toFixed(1)} L ${padL.toFixed(1)},${baseLineY.toFixed(1)} Z`;

    const color =
      target.label === 'PC'
        ? '#22D3EE'
        : target.label === 'AFP'
          ? '#F43F5E'
          : '#F59E0B';

    const labelStr =
      target.label === 'PC'
        ? 'Smooth U-shaped dip → Planet'
        : target.label === 'AFP'
          ? 'Sharp V-shaped dip + second dip → Binary Star'
          : 'Sudden uneven spike → Spacecraft Glitch';

    return { tracePath: trace, areaPath: area, accentColor: color, labelName: labelStr };
  }, [target, plotW, plotH]);

  // Real-time lockstep loop reading phaseRef.current
  useEffect(() => {
    let rafId = 0;
    let lastDraw = 0;
    const minInterval = isSoftwareGl ? 70 : 16;

    const yForFlux = (f: number) => {
      const t = (0.3 - f) / 1.45;
      return padT + Math.max(0, Math.min(1, t)) * plotH;
    };

    const update = (ts: number) => {
      if (ts - lastDraw >= minInterval) {
        lastDraw = ts;
        const p = phaseRef.current; // [-0.5, +0.5]
        const normX = Math.max(0, Math.min(1, p + 0.5));
        const x = padL + normX * plotW;

        // Instantaneous clean flux from the exact physics model synchronized to 3D orbit
        const atten = evaluateCleanTransit(p, target.params);
        const normFlux = -atten;
        const y = yForFlux(normFlux);

        if (cursorLineRef.current) {
          cursorLineRef.current.setAttribute('x1', x.toFixed(1));
          cursorLineRef.current.setAttribute('x2', x.toFixed(1));
        }
        if (cursorDotRef.current) {
          cursorDotRef.current.setAttribute('cx', x.toFixed(1));
          cursorDotRef.current.setAttribute('cy', y.toFixed(1));
        }
        if (cursorRingRef.current) {
          cursorRingRef.current.setAttribute('cx', x.toFixed(1));
          cursorRingRef.current.setAttribute('cy', y.toFixed(1));
        }
        if (phaseReadoutRef.current) {
          phaseReadoutRef.current.textContent = `${p >= 0 ? '+' : ''}${p.toFixed(3)}`;
        }
        if (fluxReadoutRef.current) {
          const ppmDrop = Math.round(atten * target.depth_ppm);
          const relFlux = (1 - (atten * target.depth_ppm) / 1_000_000).toFixed(6);
          fluxReadoutRef.current.textContent = `${relFlux} (${ppmDrop > 5 ? `-${ppmDrop}` : '0'} ppm)`;
        }
      }
      rafId = window.requestAnimationFrame(update);
    };

    rafId = window.requestAnimationFrame(update);
    return () => window.cancelAnimationFrame(rafId);
  }, [target, phaseRef, plotW, plotH, isSoftwareGl]);

  const baseLineY = padT + (0.3 / 1.45) * plotH;
  const minLineY = padT + (1.3 / 1.45) * plotH;

  return (
    <div
      data-testid="live-flux-ribbon"
      className="border-t border-white/10 bg-[#07080C]/95 px-4 pt-3 pb-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5 text-[11px] font-mono tabular-nums">
        <div className="flex items-center gap-2 text-[#F4EFE6]/85">
          <span className="font-semibold text-[#F4EFE6]">Live Photometric Flux</span>
          <span aria-hidden="true" className="text-white/25">·</span>
          <span style={{ color: accentColor }}>{labelName}</span>
        </div>

        <div className="flex items-center gap-4 text-[#F4EFE6]/65">
          <span>
            Phase <span ref={phaseReadoutRef} className="text-[#F4EFE6]">+0.000</span>
          </span>
          <span>
            Rel. Flux <span ref={fluxReadoutRef} className="text-[#F4EFE6]">1.000000 (0 ppm)</span>
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-[112px] sm:h-[126px] block select-none"
        role="img"
        aria-label={`Live phase-folded flux curve for ${target.name}`}
      >
        <defs>
          <linearGradient id="liveFluxArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accentColor} stopOpacity="0.02" />
            <stop offset="100%" stopColor={accentColor} stopOpacity="0.18" />
          </linearGradient>
        </defs>

        {/* Subtle coordinate gridlines */}
        <line x1={padL} y1={baseLineY} x2={padL + plotW} y2={baseLineY} stroke="rgba(244,239,230,0.14)" strokeDasharray="3 3" />
        <line x1={padL} y1={minLineY} x2={padL + plotW} y2={minLineY} stroke="rgba(244,239,230,0.08)" strokeDasharray="2 4" />

        {/* Phase ticks: -0.5, -0.25, 0.0, +0.25, +0.5 */}
        {[-0.5, -0.25, 0, 0.25, 0.5].map((tick) => {
          const x = padL + (tick + 0.5) * plotW;
          const isZero = tick === 0;
          const isSec = Math.abs(tick) === 0.5;
          return (
            <g key={tick}>
              <line
                x1={x}
                y1={padT}
                x2={x}
                y2={padT + plotH}
                stroke={
                  isZero
                    ? 'rgba(244,239,230,0.2)'
                    : isSec && target.params.secondary_eclipse > 0.05
                      ? 'rgba(244,63,94,0.35)'
                      : 'rgba(244,239,230,0.06)'
                }
                strokeDasharray={isZero ? '2 3' : undefined}
              />
              <text
                x={x}
                y={height - 6}
                textAnchor={tick === -0.5 ? 'start' : tick === 0.5 ? 'end' : 'middle'}
                className="fill-[#F4EFE6]/45 font-mono text-[10px]"
              >
                {tick === 0 ? '0.0 (Transit)' : `${tick > 0 ? '+' : ''}${tick.toFixed(2)}`}
              </text>
            </g>
          );
        })}

        {/* Y-axis calibration labels */}
        <text x={padL - 8} y={baseLineY + 3} textAnchor="end" className="fill-[#F4EFE6]/45 font-mono text-[9.5px]">
          0.0
        </text>
        <text x={padL - 8} y={minLineY + 3} textAnchor="end" className="fill-[#F4EFE6]/45 font-mono text-[9.5px]">
          -1.0
        </text>

        {/* Secondary eclipse highlight callout for binary mode */}
        {target.params.secondary_eclipse > 0.05 && (
          <text
            x={padL + plotW - 4}
            y={padT + 10}
            textAnchor="end"
            className="fill-[#F43F5E] font-mono text-[9.5px]"
          >
            Secondary Dip (±0.5)
          </text>
        )}

        {/* Shaded dip fill + normalized curve */}
        <path d={areaPath} fill="url(#liveFluxArea)" />
        <path d={tracePath} fill="none" stroke={accentColor} strokeWidth="1.65" strokeLinejoin="round" />

        {/* Live orbital phase reticle cursor */}
        <line
          ref={cursorLineRef}
          x1={padL + plotW * 0.5}
          y1={padT}
          x2={padL + plotW * 0.5}
          y2={padT + plotH}
          stroke="#F4EFE6"
          strokeOpacity="0.45"
          strokeWidth="1"
        />
        <circle
          ref={cursorRingRef}
          cx={padL + plotW * 0.5}
          cy={baseLineY}
          r="7"
          fill="none"
          stroke={accentColor}
          strokeOpacity="0.65"
          strokeWidth="1"
        />
        <circle
          ref={cursorDotRef}
          cx={padL + plotW * 0.5}
          cy={baseLineY}
          r="3.2"
          fill="#F4EFE6"
          stroke={accentColor}
          strokeWidth="1.5"
        />
      </svg>
    </div>
  );
};
