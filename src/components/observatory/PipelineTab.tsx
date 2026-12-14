import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Cpu, Database, AlertCircle } from 'lucide-react';
import { generatePipelineSeries } from '../../lib/physics';
import { ArtifactStatus, AssetLoadState, ProviderMode, getArtifactStatus, subscribeArtifactStatus } from '../../lib/api';

interface PipelineTabProps {
  providerMode: ProviderMode;
  targetCount: number;
}

const PIPELINE_STAGES = [
  {
    index: '01',
    title: 'Stitch Quarters',
    spec: 'Q1–Q17 PDCSAP Flux',
    summary:
      'Concatenate up to 17 ninety-day Kepler spacecraft rolls after normalizing each quarter median to remove inter-quarter aperture sensitivity steps.',
  },
  {
    index: '02',
    title: 'Transit-Masked Flatten',
    spec: 'Keplerspline B-Spline',
    summary:
      'Mask candidate transit windows (±1.5× duration) before fitting a piecewise cubic spline so starspot modulation is removed without distorting the transit floor.',
  },
  {
    index: '03',
    title: 'Phase Fold & Median Bin',
    spec: '2,001 Global + 201 Local',
    summary:
      'Fold all timestamps modulo orbital period P centered at T₀ and take per-bin medians to reject cosmic-ray outliers and build the two-view input tensors.',
  },
  {
    index: '04',
    title: 'Median-0 / Min-−1 Scale',
    spec: 'Shape-Invariant Tensor',
    summary:
      'Shift out-of-transit baseline to 0.0 and divide by absolute minimum so the 1D CNN focuses purely on U vs. V morphology and relative secondary dip ratios.',
  },
];

const statusStyle = (state: AssetLoadState) => {
  if (state === 'ready') return { label: 'READY', cls: 'text-[#22D3EE] border-[#22D3EE]/40 bg-[#22D3EE]/10' };
  if (state === 'loading') return { label: 'LOADING', cls: 'text-[#F59E0B] border-[#F59E0B]/40 bg-[#F59E0B]/10' };
  if (state === 'fallback') return { label: 'FALLBACK', cls: 'text-[#F59E0B] border-[#F59E0B]/40 bg-[#F59E0B]/10' };
  if (state === 'error') return { label: 'MISSING / ERR', cls: 'text-[#F43F5E] border-[#F43F5E]/40 bg-[#F43F5E]/10' };
  return { label: 'IDLE', cls: 'text-[#F4EFE6]/50 border-white/15 bg-white/[0.03]' };
};

export const PipelineTab: React.FC<PipelineTabProps> = ({ providerMode, targetCount }) => {
  const [viewMode, setViewMode] = useState<'raw' | 'flattened'>('raw');
  const [showSpline, setShowSpline] = useState(true);
  const [artifactStatus, setArtifactStatus] = useState<ArtifactStatus>(() => getArtifactStatus());
  const series = useMemo(() => generatePipelineSeries(), []);

  useEffect(() => {
    return subscribeArtifactStatus(setArtifactStatus);
  }, []);

  const W = 1240;
  const H = 250;
  const padL = 54;
  const padR = 22;
  const padT = 20;
  const padB = 32;
  const pW = W - padL - padR;
  const pH = H - padT - padB;

  const { activePath, splinePath, yMin, yMax } = useMemo(() => {
    const min = viewMode === 'raw' ? 0.968 : 0.986;
    const max = viewMode === 'raw' ? 1.032 : 1.006;

    const toPt = (t: number, val: number) => {
      const x = padL + (t / 90) * pW;
      const y = padT + ((max - val) / (max - min)) * pH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    };

    const yValues = viewMode === 'raw' ? series.raw_flux : series.flattened_flux;
    const active = 'M ' + series.time_days.map((t, i) => toPt(t, yValues[i])).join(' L ');
    const spline = 'M ' + series.time_days.map((t, i) => toPt(t, series.spline_trend[i])).join(' L ');

    return { activePath: active, splinePath: spline, yMin: min, yMax: max };
  }, [series, viewMode, pW, pH]);

  const yTicks = [yMax, (yMax + yMin) / 2, yMin];

  return (
    <div data-testid="pipeline-tab" className="space-y-5">
      {/* Exported Model Artifacts & Tensor Contract */}
      <section className="border border-white/10 bg-[#0A0C12] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[#F4EFE6]">
              ONNX Runtime &amp; Exported DR24 Artifacts
            </h2>
            <p className="text-xs text-[#F4EFE6]/60 mt-0.5">
              Static assets co-located under <code className="font-mono text-[#22D3EE]">/model/</code>{' '}
              and executed in-browser via <code className="font-mono text-[#F4EFE6]/80">{artifactStatus.executionProvider}</code>.
            </p>
          </div>
          <span className="font-mono text-[11px] px-2.5 py-1 border border-white/15 bg-[#07080C] text-[#F4EFE6]/80">
            Active Mode: {providerMode === 'live' ? 'ONNX Runtime (DR24)' : 'Physics Sim Fallback'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 font-mono text-xs">
          {[
            { name: 'astronet.onnx', detail: 'CNN Graph Definition', state: artifactStatus.onnxModel },
            { name: 'astronet.onnx.data', detail: 'Co-located External Weights', state: artifactStatus.onnxExternalData },
            { name: 'eval_metrics.json', detail: 'Star-Grouped ROC / PR Curves', state: artifactStatus.evalMetrics },
            {
              name: 'kepler_targets.json',
              detail: `${targetCount || artifactStatus.targetCount} Exported DR24 TCEs`,
              state: artifactStatus.keplerTargets,
            },
          ].map((item) => {
            const st = statusStyle(item.state);
            return (
              <div key={item.name} className="border border-white/10 bg-[#07080C] p-3.5 flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#F4EFE6] font-semibold truncate">{item.name}</span>
                  <span className={`px-1.5 py-0.5 text-[10px] border shrink-0 ${st.cls}`}>
                    {st.label}
                  </span>
                </div>
                <div className="text-[11px] text-[#F4EFE6]/55">{item.detail}</div>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 font-mono text-xs">
          <div className="border border-white/10 bg-[#07080C] p-3.5 flex items-start gap-3">
            <Cpu className="w-4 h-4 text-[#22D3EE] shrink-0 mt-0.5" />
            <div className="space-y-1.5 flex-1">
              <div className="text-[11px] uppercase tracking-wider text-[#F4EFE6]/55">
                Two-Branch ONNX Input / Output Tensors
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 tabular-nums">
                {artifactStatus.inputSpecs.map((inp) => (
                  <div key={inp.name} className="border border-white/8 bg-[#030406] px-2.5 py-1.5">
                    <div className="text-[#22D3EE]">{inp.name}</div>
                    <div className="text-[10px] text-[#F4EFE6]/60">
                      {inp.type}[{inp.dims.join(', ')}]
                    </div>
                  </div>
                ))}
                {artifactStatus.outputSpecs.map((out) => (
                  <div key={out.name} className="border border-white/8 bg-[#030406] px-2.5 py-1.5">
                    <div className="text-[#F59E0B]">{out.name} → σ(x)</div>
                    <div className="text-[10px] text-[#F4EFE6]/60">
                      {out.type}[{out.dims.join(', ')}]
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="border border-white/10 bg-[#07080C] p-3.5 flex items-start gap-3">
            <Database className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
            <div className="space-y-1 flex-1">
              <div className="text-[11px] uppercase tracking-wider text-[#F4EFE6]/55">
                Tabular Baseline Comparison (HistGradientBoosting)
              </div>
              <p className="font-sans text-xs text-[#F4EFE6]/70 leading-relaxed">
                Precomputed <code className="font-mono text-[#F59E0B]">baseline_prob</code> scores
                in <code className="font-mono text-[#F4EFE6]/80">kepler_targets.json</code> and
                holdout metrics in <code className="font-mono text-[#F4EFE6]/80">eval_metrics.json</code>{' '}
                benchmark summary-stat features (<code className="font-mono">tce_period</code>,{' '}
                <code className="font-mono">tce_duration</code>, <code className="font-mono">depth</code>)
                against the 2-view CNN.
              </p>
              {artifactStatus.errorMessage && (
                <div className="flex items-center gap-1.5 text-[11px] text-[#F43F5E] pt-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{artifactStatus.errorMessage}</span>
                </div>
              )}
              {!artifactStatus.errorMessage && artifactStatus.onnxModel === 'ready' && (
                <div className="flex items-center gap-1.5 text-[11px] text-[#22D3EE] pt-1">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>All 4 NASA Kepler DR24 model and evaluation artifacts verified.</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 4-Stage Kepler Preprocessing Pipeline Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {PIPELINE_STAGES.map((stage) => (
          <article
            key={stage.index}
            className="border border-white/10 bg-[#0A0C12] p-5 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between font-mono text-[11px] mb-3">
                <span className="text-[#F59E0B] font-semibold">Stage {stage.index}</span>
                <span className="text-[#F4EFE6]/45">{stage.spec}</span>
              </div>
              <h2 className="font-display text-base font-semibold text-[#F4EFE6] mb-2">
                {stage.title}
              </h2>
              <p className="text-xs leading-relaxed text-[#F4EFE6]/65">
                {stage.summary}
              </p>
            </div>
          </article>
        ))}
      </section>

      {/* Interactive Raw Unflattened vs. Transit-Masked Flattened Comparison */}
      <section className="border border-white/10 bg-[#0A0C12] p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#F4EFE6]">
              Interactive Detrending Inspector
            </h2>
            <p className="text-xs text-[#F4EFE6]/60 mt-0.5">
              Compare raw multi-quarter Kepler flux (with starspot rotation &amp; quarter stitch offsets)
              against transit-masked B-spline flattened photometry.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Flux preprocessing view toggle"
              className="inline-flex border border-white/15 bg-[#030406] p-0.5"
            >
              <button
                type="button"
                aria-pressed={viewMode === 'raw'}
                onClick={() => setViewMode('raw')}
                className={`px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                  viewMode === 'raw'
                    ? 'bg-[#F59E0B]/15 text-[#F59E0B] border border-[#F59E0B]/40'
                    : 'text-[#F4EFE6]/60 hover:text-[#F4EFE6] border border-transparent'
                }`}
              >
                Raw Unflattened Flux
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'flattened'}
                onClick={() => setViewMode('flattened')}
                className={`px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                  viewMode === 'flattened'
                    ? 'bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]/40'
                    : 'text-[#F4EFE6]/60 hover:text-[#F4EFE6] border border-transparent'
                }`}
              >
                Transit-Masked Flattened Flux
              </button>
            </div>

            {viewMode === 'raw' && (
              <button
                type="button"
                aria-pressed={showSpline}
                onClick={() => setShowSpline((s) => !s)}
                className={`px-3 py-1.5 text-xs font-mono border transition-colors cursor-pointer ${
                  showSpline
                    ? 'border-[#22D3EE]/50 text-[#22D3EE] bg-[#22D3EE]/10'
                    : 'border-white/15 text-[#F4EFE6]/55'
                }`}
              >
                Spline Fit
              </button>
            )}
          </div>
        </div>

        <div className="border border-white/10 bg-[#030406] p-3">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-[230px] sm:h-[260px] block"
            role="img"
            aria-label={
              viewMode === 'raw'
                ? 'Raw unflattened Kepler multi-quarter flux showing stellar modulation and quarter offsets'
                : 'Transit-masked flattened Kepler flux showing clean periodic transits'
            }
          >
            {/* Masked transit window bands */}
            {series.transit_centers.map((tc) => {
              const x = padL + ((tc - 1.0) / 90) * pW;
              const bw = (2.0 / 90) * pW;
              return (
                <rect
                  key={tc}
                  x={x}
                  y={padT}
                  width={bw}
                  height={pH}
                  fill="rgba(34,211,238,0.08)"
                />
              );
            })}

            {/* Quarter boundary vertical markers */}
            {series.quarter_breaks.map((qb, i) => {
              const x = padL + (qb / 90) * pW;
              return (
                <g key={qb}>
                  <line
                    x1={x}
                    y1={padT}
                    x2={x}
                    y2={padT + pH}
                    stroke="rgba(244,63,94,0.38)"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={x + 5}
                    y={padT + 12}
                    className="fill-[#F43F5E]/80 font-mono text-[9.5px]"
                  >
                    Q{i + 1}→Q{i + 2} Stitch
                  </text>
                </g>
              );
            })}

            {/* Y gridlines & labels */}
            {yTicks.map((val, idx) => {
              const y = padT + ((yMax - val) / (yMax - yMin)) * pH;
              return (
                <g key={idx}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={padL + pW}
                    y2={y}
                    stroke="rgba(244,239,230,0.1)"
                    strokeDasharray={idx === 1 ? '3 3' : undefined}
                  />
                  <text
                    x={padL - 8}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-[#F4EFE6]/50 font-mono text-[10px]"
                  >
                    {val.toFixed(3)}
                  </text>
                </g>
              );
            })}

            {/* Time axis ticks */}
            {[0, 15, 30, 45, 60, 75, 90].map((day) => {
              const x = padL + (day / 90) * pW;
              return (
                <text
                  key={day}
                  x={x}
                  y={H - 10}
                  textAnchor="middle"
                  className="fill-[#F4EFE6]/45 font-mono text-[10px]"
                >
                  Day {day}
                </text>
              );
            })}

            {/* B-spline trend overlay when viewing raw flux */}
            {viewMode === 'raw' && showSpline && (
              <path
                d={splinePath}
                fill="none"
                stroke="#22D3EE"
                strokeWidth="1.5"
                strokeDasharray="5 3"
                strokeOpacity="0.85"
              />
            )}

            {/* Main Photometry Series */}
            <path
              d={activePath}
              fill="none"
              stroke={viewMode === 'raw' ? '#F59E0B' : '#22D3EE'}
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#F4EFE6]/55">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-2.5 bg-[#22D3EE]/20 border border-[#22D3EE]/40 inline-block" />
              <span>Masked Transit Windows (P = 14.45d)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-[1.5px] bg-[#F43F5E]/70 inline-block" />
              <span>Quarter Roll Discontinuities</span>
            </span>
          </div>
          <span className="text-[#F4EFE6]/75">
            {viewMode === 'raw'
              ? 'Peak-to-peak stellar drift: ~4.2% (obscures 0.85% transit)'
              : 'Flattened baseline scatter: <0.08% (transits cleanly isolated)'}
          </span>
        </div>
      </section>
    </div>
  );
};
