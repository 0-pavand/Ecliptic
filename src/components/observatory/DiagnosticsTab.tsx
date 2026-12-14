import React, { useEffect, useState } from 'react';
import {
  FalsePositiveSpecimen,
  ModelMetricsResponse,
  buildDemoMetrics,
} from '../../lib/physics';
import { ProviderMode, fetchMetrics } from '../../lib/api';

interface DiagnosticsTabProps {
  providerMode: ProviderMode;
}

/** Mini oscilloscope SVG for False-Positive Gallery specimens */
const MiniCurveSparkline: React.FC<{ data: number[]; color: string }> = ({ data, color }) => {
  const w = 220;
  const h = 68;
  const pts = data
    .filter((_, idx) => idx % 2 === 0)
    .map((v, idx, arr) => {
      const x = 6 + (idx / (arr.length - 1)) * (w - 12);
      const y = 10 + ((0.35 - v) / 1.5) * (h - 20);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-16 block bg-[#030406] border border-white/8" aria-hidden="true">
      <line x1="6" y1={10 + (0.35 / 1.5) * (h - 20)} x2={w - 6} y2={10 + (0.35 / 1.5) * (h - 20)} stroke="rgba(244,239,230,0.14)" strokeDasharray="2 3" />
      <polyline fill="none" stroke={color} strokeWidth="1.5" points={pts} />
    </svg>
  );
};

export const DiagnosticsTab: React.FC<DiagnosticsTabProps> = ({ providerMode }) => {
  const [metrics, setMetrics] = useState<ModelMetricsResponse>(() => buildDemoMetrics());

  useEffect(() => {
    let cancelled = false;
    fetchMetrics(providerMode).then((data) => {
      if (!cancelled) setMetrics(data);
    });
    return () => {
      cancelled = true;
    };
  }, [providerMode]);

  // Helper to convert [0..1] curves to SVG coordinates
  const chartW = 580;
  const chartH = 240;
  const padL = 44;
  const padR = 18;
  const padT = 16;
  const padB = 34;
  const pW = chartW - padL - padR;
  const pH = chartH - padT - padB;

  const toPath = (pts: Array<{ x: number; y: number }>) =>
    'M ' +
    pts
      .map((pt) => `${(padL + pt.x * pW).toFixed(1)},${(padT + (1 - pt.y) * pH).toFixed(1)}`)
      .join(' L ');

  const rocCnnPath = toPath(metrics.cnn_roc.map((p) => ({ x: p.fpr, y: p.tpr })));
  const rocBasePath = toPath(metrics.baseline_roc.map((p) => ({ x: p.fpr, y: p.tpr })));
  const prCnnPath = toPath(metrics.cnn_pr.map((p) => ({ x: p.recall, y: p.precision })));
  const prBasePath =
    metrics.baseline_pr.length > 0
      ? toPath(metrics.baseline_pr.map((p) => ({ x: p.recall, y: p.precision })))
      : null;
  const pcPrevalence =
    metrics.cnn_pr.find((p) => p.recall >= 0.99)?.precision ?? metrics.cnn_pr[0]?.precision ?? null;

  return (
    <div data-testid="diagnostics-tab" className="space-y-5">
      {/* Evaluation Contract KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-mono tabular-nums">
        <div className="border border-white/10 bg-[#0A0C12] p-4">
          <div className="text-[10px] uppercase tracking-wider text-[#F4EFE6]/50">
            Two-View CNN ROC-AUC
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-[#22D3EE]">
            {metrics.cnn_roc_auc.toFixed(4)}
          </div>
          <div className="mt-1 text-[11px] text-[#F4EFE6]/55">
            +{((metrics.cnn_roc_auc - metrics.baseline_roc_auc) * 100).toFixed(2)} pts vs Baseline
          </div>
        </div>

        <div className="border border-white/10 bg-[#0A0C12] p-4">
          <div className="text-[10px] uppercase tracking-wider text-[#F4EFE6]/50">
            Tabular Baseline ROC-AUC
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-[#F59E0B]">
            {metrics.baseline_roc_auc.toFixed(4)}
          </div>
          <div className="mt-1 text-[11px] text-[#F4EFE6]/55">
            HistGradientBoosting (P, Dur, Depth)
          </div>
        </div>

        <div className="border border-white/10 bg-[#0A0C12] p-4">
          <div className="text-[10px] uppercase tracking-wider text-[#F4EFE6]/50">
            Planet (PC) PR-AUC
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-[#22D3EE]">
            {metrics.cnn_pr_auc.toFixed(4)}
          </div>
          <div className="mt-1 text-[11px] text-[#F4EFE6]/55">
            {metrics.baseline_pr_auc !== null
              ? `Baseline PR-AUC: ${metrics.baseline_pr_auc.toFixed(4)}`
              : pcPrevalence !== null
                ? `Holdout PC Prevalence: ${(pcPrevalence * 100).toFixed(1)}%`
                : 'Exported from eval_metrics.json'}
          </div>
        </div>

        <div className="border border-white/10 bg-[#0A0C12] p-4">
          <div className="text-[10px] uppercase tracking-wider text-[#F4EFE6]/50">
            {metrics.artifact_loaded ? 'Holdout Evaluation Split' : 'Leak-Free Split'}
          </div>
          <div className="mt-1.5 text-lg font-semibold text-[#F4EFE6]">
            {metrics.n_tces.toLocaleString()} {metrics.artifact_loaded ? 'Test Samples' : 'TCEs'}
          </div>
          <div className="mt-1 text-[11px] text-[#F4EFE6]/55">
            {metrics.artifact_loaded
              ? 'eval_metrics.json · GroupShuffleSplit'
              : `GroupShuffleSplit · ${metrics.n_unique_stars.toLocaleString()} stars`}
          </div>
        </div>
      </section>

      {/* ROC-AUC & Precision-Recall Curves */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Star-Grouped ROC Curve */}
        <section className="border border-white/10 bg-[#0A0C12] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#F4EFE6]">
                Star-Grouped ROC Curve (by kepid)
              </h2>
              <p className="text-xs text-[#F4EFE6]/55">
                Zero star leakage between train and holdout splits
              </p>
            </div>
            <div className="flex items-center gap-3 font-mono text-[11px]">
              <span className="text-[#22D3EE]">— CNN ({metrics.cnn_roc_auc.toFixed(4)})</span>
              <span className="text-[#F59E0B]">-- Baseline ({metrics.baseline_roc_auc.toFixed(4)})</span>
            </div>
          </div>

          <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-56 block" role="img" aria-label="ROC AUC comparison curve">
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const x = padL + t * pW;
              const y = padT + (1 - t) * pH;
              return (
                <g key={t}>
                  <line x1={padL} y1={y} x2={padL + pW} y2={y} stroke="rgba(244,239,230,0.08)" />
                  <line x1={x} y1={padT} x2={x} y2={padT + pH} stroke="rgba(244,239,230,0.08)" />
                  <text x={padL - 8} y={y + 3} textAnchor="end" className="fill-[#F4EFE6]/45 font-mono text-[9.5px]">
                    {t.toFixed(2)}
                  </text>
                  <text x={x} y={chartH - 14} textAnchor="middle" className="fill-[#F4EFE6]/45 font-mono text-[9.5px]">
                    {t.toFixed(2)}
                  </text>
                </g>
              );
            })}

            {/* Chance diagonal */}
            <line
              x1={padL}
              y1={padT + pH}
              x2={padL + pW}
              y2={padT}
              stroke="rgba(244,239,230,0.18)"
              strokeDasharray="3 4"
            />

            {/* Curves */}
            <path d={rocBasePath} fill="none" stroke="#F59E0B" strokeWidth="1.7" strokeDasharray="5 3" />
            <path d={rocCnnPath} fill="none" stroke="#22D3EE" strokeWidth="2.2" />

            <text x={padL + pW / 2} y={chartH - 2} textAnchor="middle" className="fill-[#F4EFE6]/55 font-mono text-[9.5px]">
              False Positive Rate
            </text>
          </svg>
        </section>

        {/* Precision-Recall Curve for Planet (PC) Class */}
        <section className="border border-white/10 bg-[#0A0C12] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#F4EFE6]">
                Precision–Recall Curve (Planet Candidate Class)
              </h2>
              <p className="text-xs text-[#F4EFE6]/55">
                {metrics.artifact_loaded && pcPrevalence !== null
                  ? `${metrics.n_tces} holdout TCEs · ${(pcPrevalence * 100).toFixed(1)}% PC prevalence`
                  : 'Critical under class imbalance (~23% PC prevalence in DR24)'}
              </p>
            </div>
            <div className="flex items-center gap-3 font-mono text-[11px]">
              <span className="text-[#22D3EE]">— CNN ({metrics.cnn_pr_auc.toFixed(4)})</span>
              {metrics.baseline_pr_auc !== null ? (
                <span className="text-[#F59E0B]">-- Baseline ({metrics.baseline_pr_auc.toFixed(4)})</span>
              ) : pcPrevalence !== null ? (
                <span className="text-[#F59E0B]/80">-- Chance ({pcPrevalence.toFixed(3)})</span>
              ) : null}
            </div>
          </div>

          <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-56 block" role="img" aria-label="Precision Recall curve for Planet class">
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const x = padL + t * pW;
              const y = padT + (1 - t) * pH;
              return (
                <g key={t}>
                  <line x1={padL} y1={y} x2={padL + pW} y2={y} stroke="rgba(244,239,230,0.08)" />
                  <line x1={x} y1={padT} x2={x} y2={padT + pH} stroke="rgba(244,239,230,0.08)" />
                  <text x={padL - 8} y={y + 3} textAnchor="end" className="fill-[#F4EFE6]/45 font-mono text-[9.5px]">
                    {t.toFixed(2)}
                  </text>
                  <text x={x} y={chartH - 14} textAnchor="middle" className="fill-[#F4EFE6]/45 font-mono text-[9.5px]">
                    {t.toFixed(2)}
                  </text>
                </g>
              );
            })}

            {prBasePath ? (
              <path d={prBasePath} fill="none" stroke="#F59E0B" strokeWidth="1.7" strokeDasharray="5 3" />
            ) : pcPrevalence !== null ? (
              <line
                x1={padL}
                y1={padT + (1 - pcPrevalence) * pH}
                x2={padL + pW}
                y2={padT + (1 - pcPrevalence) * pH}
                stroke="#F59E0B"
                strokeOpacity="0.65"
                strokeWidth="1.4"
                strokeDasharray="5 3"
              />
            ) : null}
            <path d={prCnnPath} fill="none" stroke="#22D3EE" strokeWidth="2.2" />

            <text x={padL + pW / 2} y={chartH - 2} textAnchor="middle" className="fill-[#F4EFE6]/55 font-mono text-[9.5px]">
              Recall (Planet Candidate)
            </text>
          </svg>
        </section>
      </div>

      {/* Dual-Branch 1D CNN Architecture Diagram + Confusion Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Dual-Branch AstroNet 1D CNN Architecture */}
        <section className="lg:col-span-8 border border-white/10 bg-[#0A0C12] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#F4EFE6]">
                Dual-Branch 1D CNN Architecture (AstroNet)
              </h2>
              <p className="text-xs text-[#F4EFE6]/55">
                Parallel multi-scale 1D convolutional towers fused before fully-connected vetting head
              </p>
            </div>
            <span className="font-mono text-[10px] text-[#F4EFE6]/45">
              {metrics.artifact_loaded
                ? 'ONNX Model Active · /model/astronet.onnx'
                : 'Physics Simulator · Demo Metrics'}
            </span>
          </div>

          <div className="overflow-x-auto">
            <svg viewBox="0 0 760 220" className="w-full min-w-[620px] h-52 block" role="img" aria-label="Dual-branch 1D CNN architecture diagram">
              {/* Branch 1: Global View (2001) */}
              <rect x="10" y="24" width="122" height="58" fill="#07080C" stroke="#F59E0B" strokeOpacity="0.65" />
              <text x="71" y="48" textAnchor="middle" className="fill-[#F59E0B] font-mono text-[11px] font-semibold">Global View</text>
              <text x="71" y="66" textAnchor="middle" className="fill-[#F4EFE6]/65 font-mono text-[10px]">2,001 × 1 bins</text>

              <line x1="132" y1="53" x2="162" y2="53" stroke="rgba(244,239,230,0.35)" />

              <rect x="162" y="24" width="116" height="58" fill="#07080C" stroke="rgba(244,239,230,0.22)" />
              <text x="220" y="47" textAnchor="middle" className="fill-[#F4EFE6] font-mono text-[10.5px]">Conv1D × 2</text>
              <text x="220" y="64" textAnchor="middle" className="fill-[#F4EFE6]/50 font-mono text-[9.5px]">16→32ch · MaxPool</text>

              <line x1="278" y1="53" x2="306" y2="53" stroke="rgba(244,239,230,0.35)" />

              <rect x="306" y="24" width="122" height="58" fill="#07080C" stroke="rgba(244,239,230,0.22)" />
              <text x="367" y="47" textAnchor="middle" className="fill-[#F4EFE6] font-mono text-[10.5px]">Conv1D × 3</text>
              <text x="367" y="64" textAnchor="middle" className="fill-[#F4EFE6]/50 font-mono text-[9.5px]">64→256ch · MaxPool</text>

              {/* Branch 2: Local View (201) */}
              <rect x="10" y="132" width="122" height="58" fill="#07080C" stroke="#22D3EE" strokeOpacity="0.7" />
              <text x="71" y="156" textAnchor="middle" className="fill-[#22D3EE] font-mono text-[11px] font-semibold">Local View</text>
              <text x="71" y="174" textAnchor="middle" className="fill-[#F4EFE6]/65 font-mono text-[10px]">201 × 1 bins</text>

              <line x1="132" y1="161" x2="162" y2="161" stroke="rgba(244,239,230,0.35)" />

              <rect x="162" y="132" width="116" height="58" fill="#07080C" stroke="rgba(244,239,230,0.22)" />
              <text x="220" y="155" textAnchor="middle" className="fill-[#F4EFE6] font-mono text-[10.5px]">Conv1D × 2</text>
              <text x="220" y="172" textAnchor="middle" className="fill-[#F4EFE6]/50 font-mono text-[9.5px]">16ch · k=5 · Pool</text>

              <line x1="278" y1="161" x2="306" y2="161" stroke="rgba(244,239,230,0.35)" />

              <rect x="306" y="132" width="122" height="58" fill="#07080C" stroke="rgba(244,239,230,0.22)" />
              <text x="367" y="155" textAnchor="middle" className="fill-[#F4EFE6] font-mono text-[10.5px]">Conv1D × 2</text>
              <text x="367" y="172" textAnchor="middle" className="fill-[#F4EFE6]/50 font-mono text-[9.5px]">32ch · U/V Ingress</text>

              {/* Merge lines into Concat */}
              <path d="M 428 53 L 456 53 L 456 107 L 478 107" fill="none" stroke="#F59E0B" strokeOpacity="0.65" />
              <path d="M 428 161 L 456 161 L 456 107 L 478 107" fill="none" stroke="#22D3EE" strokeOpacity="0.7" />

              {/* Concat */}
              <rect x="478" y="78" width="76" height="58" fill="#0E141E" stroke="#F4EFE6" strokeOpacity="0.35" />
              <text x="516" y="104" textAnchor="middle" className="fill-[#F4EFE6] font-mono text-[10.5px] font-semibold">Concat</text>
              <text x="516" y="121" textAnchor="middle" className="fill-[#F4EFE6]/50 font-mono text-[9px]">Flatten</text>

              <line x1="554" y1="107" x2="578" y2="107" stroke="rgba(244,239,230,0.4)" />

              {/* Dense Head */}
              <rect x="578" y="78" width="82" height="58" fill="#07080C" stroke="rgba(244,239,230,0.25)" />
              <text x="619" y="103" textAnchor="middle" className="fill-[#F4EFE6] font-mono text-[10.5px]">Dense × 4</text>
              <text x="619" y="120" textAnchor="middle" className="fill-[#F4EFE6]/50 font-mono text-[9px]">512 · ReLU</text>

              <line x1="660" y1="107" x2="682" y2="107" stroke="rgba(244,239,230,0.4)" />

              {/* Sigmoid Output */}
              <rect x="682" y="78" width="70" height="58" fill="#0E141E" stroke="#22D3EE" />
              <text x="717" y="103" textAnchor="middle" className="fill-[#22D3EE] font-mono text-[10.5px] font-semibold">Sigmoid</text>
              <text x="717" y="120" textAnchor="middle" className="fill-[#F4EFE6]/70 font-mono text-[9.5px]">P(PC)</text>
            </svg>
          </div>
        </section>

        {/* Confusion Matrix */}
        <section className="lg:col-span-4 border border-white/10 bg-[#0A0C12] p-5">
          <h2 className="font-display text-sm font-semibold text-[#F4EFE6]">
            {metrics.confusion_matrix.title ?? 'Holdout Confusion Matrix'}
          </h2>
          <p className="text-xs text-[#F4EFE6]/55 mt-0.5 mb-4">
            {metrics.confusion_matrix.subtitle ?? 'Rows = True DR24 Label · Cols = Predicted'}
          </p>

          <div className="grid grid-cols-4 gap-1.5 font-mono text-xs tabular-nums text-center">
            <div />
            {metrics.confusion_matrix.labels.map((lbl) => (
              <div key={lbl} className="py-1 text-[10px] text-[#F4EFE6]/50">
                Pred {lbl}
              </div>
            ))}

            {metrics.confusion_matrix.matrix.map((row, rIdx) => (
              <React.Fragment key={metrics.confusion_matrix.labels[rIdx]}>
                <div className="py-3 text-[10px] text-[#F4EFE6]/55 flex items-center justify-end pr-2">
                  True {metrics.confusion_matrix.labels[rIdx]}
                </div>
                {row.map((val, cIdx) => {
                  const isDiag = rIdx === cIdx;
                  return (
                    <div
                      key={cIdx}
                      className={`py-3 border ${
                        isDiag
                          ? rIdx === 0
                            ? 'border-[#22D3EE]/45 bg-[#22D3EE]/12 text-[#22D3EE] font-semibold'
                            : 'border-white/25 bg-white/[0.06] text-[#F4EFE6] font-semibold'
                          : 'border-white/8 bg-[#07080C] text-[#F4EFE6]/55'
                      }`}
                    >
                      {val}
                    </div>
                  );
                })}
              </React.Fragment>
            ))}
          </div>
        </section>
      </div>

      {/* False-Positive Gallery */}
      <section className="border border-white/10 bg-[#0A0C12] p-5">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#F4EFE6]">
              False-Positive &amp; Label-Noise Gallery
            </h2>
            <p className="text-xs text-[#F4EFE6]/55 mt-0.5">
              Real-world failure modes where summary statistics pass as planets while 1D CNN shape vetting rejects them
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {metrics.false_positives.map((item: FalsePositiveSpecimen) => {
            const isNtp = item.category.includes('NTP');
            const strokeColor = isNtp ? '#F59E0B' : '#F43F5E';
            return (
              <article
                key={item.id}
                className="border border-white/10 bg-[#07080C] p-3.5 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="font-mono text-[10px] mb-1" style={{ color: strokeColor }}>
                    {item.category}
                  </div>
                  <h3 className="font-display text-xs font-semibold text-[#F4EFE6]">
                    {item.title}
                  </h3>
                  <div className="mt-1 font-mono text-[10px] text-[#F4EFE6]/45 tabular-nums">
                    P = {item.period_days.toFixed(2)} d · Depth = {item.depth_ppm.toLocaleString()} ppm
                  </div>
                </div>

                <MiniCurveSparkline data={item.local_curve} color={strokeColor} />

                <div className="flex items-center justify-between font-mono text-[11px] tabular-nums border-y border-white/8 py-1.5">
                  <span className="text-[#22D3EE]">
                    CNN: {(item.cnn_prob * 100).toFixed(0)}%
                  </span>
                  <span className="text-[#F59E0B]">
                    Base: {(item.baseline_prob * 100).toFixed(0)}%
                  </span>
                </div>

                <p className="text-[11px] leading-relaxed text-[#F4EFE6]/65">
                  {item.note}
                </p>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
};
