import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import {
  CURATED_TARGETS,
  KeplerTarget,
  PredictResponse,
  TargetArchetype,
  TransitParams,
  evaluateCleanTransit,
  generateTwoViewLightCurve,
  runDemoInference,
} from '../../lib/physics';
import { ProviderMode, predictTransit } from '../../lib/api';
import { FluxSonifier } from '../../lib/sonify';
import { EclipseStage3D } from '../three/EclipseStage3D';
import { DualPhotometryScope } from '../charts/DualPhotometryScope';

interface TransitVetterTabProps {
  targets: KeplerTarget[];
  selectedTargetId: string;
  onSelectTarget: (targetId: string) => void;
  providerMode: ProviderMode;
  customOverrideParams?: TransitParams | null;
  customOverrideName?: string | null;
  onClearCustomOverride?: () => void;
}

/** Crisp SVG semicircular probability gauge for CNN vs. Baseline Duel */
const ProbabilityGauge: React.FC<{
  title: string;
  subtitle: string;
  probability: number;
  accentColor: string;
}> = ({ title, subtitle, probability, accentColor }) => {
  const pct = Math.max(0, Math.min(100, probability * 100));
  const r = 42;
  const cx = 56;
  const cy = 54;
  const circumference = Math.PI * r; // semicircle arc length
  const dashOffset = circumference * (1 - pct / 100);

  return (
    <div className="border border-white/10 bg-[#07080C] p-3 flex flex-col items-center text-center">
      <div className="text-[11px] font-display font-semibold text-[#F4EFE6] leading-tight">
        {title}
      </div>
      <div className="text-[10px] font-mono text-[#F4EFE6]/45 mt-0.5 mb-1.5">
        {subtitle}
      </div>

      <svg viewBox="0 0 112 66" className="w-28 h-[66px] overflow-visible" aria-hidden="true">
        {/* Background track */}
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke="rgba(244,239,230,0.12)"
          strokeWidth="6"
          strokeLinecap="butt"
        />
        {/* Active probability arc */}
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke={accentColor}
          strokeWidth="6"
          strokeLinecap="butt"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 220ms cubic-bezier(0.16, 1, 0.3, 1)' }}
        />
        {/* 50% threshold tick */}
        <line
          x1={cx}
          y1={cy - r - 4}
          x2={cx}
          y2={cy - r + 4}
          stroke="rgba(244,239,230,0.35)"
          strokeWidth="1"
        />
        <text
          x={cx}
          y={cy - 6}
          textAnchor="middle"
          className="fill-[#F4EFE6] font-mono text-[16px] font-semibold tabular-nums"
        >
          {pct.toFixed(1)}%
        </text>
        <text
          x={cx}
          y={cy + 8}
          textAnchor="middle"
          className="fill-[#F4EFE6]/45 font-mono text-[8.5px]"
        >
          P(Planet)
        </text>
      </svg>
    </div>
  );
};

export const TransitVetterTab: React.FC<TransitVetterTabProps> = ({
  targets,
  selectedTargetId,
  onSelectTarget,
  providerMode,
  customOverrideParams,
  customOverrideName,
  onClearCustomOverride,
}) => {
  const activeTarget = useMemo(() => {
    return (
      targets.find((t) => t.id === selectedTargetId) ??
      CURATED_TARGETS.find((t) => t.id === selectedTargetId) ??
      targets[0]
    );
  }, [targets, selectedTargetId]);

  const [isCustomLab, setIsCustomLab] = useState(false);
  const [params, setParams] = useState<TransitParams>(activeTarget.params);
  const [playing, setPlaying] = useState(true);
  const [phaseDisplay, setPhaseDisplay] = useState(-0.06);
  const [sonifyActive, setSonifyActive] = useState(false);

  const phaseRef = useRef<number>(-0.06);
  const lastPhaseUiSync = useRef<number>(0);
  const sonifierRef = useRef<FluxSonifier | null>(null);

  // Sync parameters when curated target or Kepler-90 override changes
  useEffect(() => {
    if (customOverrideParams) {
      setParams(customOverrideParams);
      setIsCustomLab(true);
      phaseRef.current = -0.06;
      setPhaseDisplay(-0.06);
    } else if (activeTarget) {
      setParams(activeTarget.params);
      setIsCustomLab(false);
      phaseRef.current = -0.06;
      setPhaseDisplay(-0.06);
    }
  }, [activeTarget, customOverrideParams]);

  // Generate exact 2001 global + 201 local light curves
  const { globalView, localView } = useMemo(() => {
    if (!isCustomLab && activeTarget) {
      return {
        globalView: activeTarget.global_view,
        localView: activeTarget.local_view,
      };
    }
    const generated = generateTwoViewLightCurve(params);
    return {
      globalView: generated.global_view,
      localView: generated.local_view,
    };
  }, [isCustomLab, activeTarget, params]);

  // Immediate deterministic prediction + optional async live ONNX API / WASM inference
  const isRealTargetActive = Boolean(!isCustomLab && activeTarget?.is_real_dr24);

  const syncPrediction = useMemo(() => {
    const base = runDemoInference({
      global_view: globalView,
      local_view: localView,
      tce_period: params.tce_period,
      tce_duration: params.tce_duration,
      depth: params.depth_ppm,
    });
    if (isRealTargetActive && activeTarget?.precomputed_cnn_prob !== undefined) {
      const cnnProb = activeTarget.precomputed_cnn_prob;
      const baselineProb = activeTarget.precomputed_baseline_prob ?? base.baseline_prob;
      const label =
        cnnProb >= 0.5
          ? 'PC'
          : activeTarget.label === 'NTP' || base.label === 'NTP'
            ? 'NTP'
            : 'AFP';
      const verdict =
        label === 'PC'
          ? 'PLANET CANDIDATE'
          : label === 'NTP'
            ? 'NON-TRANSITING PHENOMENON'
            : 'ASTROPHYSICAL FALSE POSITIVE';
      return {
        ...base,
        cnn_prob: cnnProb,
        baseline_prob: baselineProb,
        label,
        verdict,
        precomputed_cnn_prob: cnnProb,
      } satisfies PredictResponse;
    }
    return base;
  }, [globalView, localView, params.tce_period, params.tce_duration, params.depth_ppm, isRealTargetActive, activeTarget]);

  const [prediction, setPrediction] = useState<PredictResponse>(syncPrediction);

  useEffect(() => {
    setPrediction(syncPrediction);
    if (providerMode !== 'live') return;

    let cancelled = false;
    predictTransit(
      {
        global_view: globalView,
        local_view: localView,
        tce_period: params.tce_period,
        tce_duration: params.tce_duration,
        depth: params.depth_ppm,
        precomputed_cnn_prob: isRealTargetActive ? activeTarget?.precomputed_cnn_prob : undefined,
        precomputed_baseline_prob: isRealTargetActive
          ? activeTarget?.precomputed_baseline_prob
          : undefined,
        expected_label: isRealTargetActive ? activeTarget?.label : undefined,
      },
      'live'
    ).then((res) => {
      if (!cancelled) setPrediction(res);
    });
    return () => {
      cancelled = true;
    };
  }, [
    syncPrediction,
    providerMode,
    globalView,
    localView,
    params.tce_period,
    params.tce_duration,
    params.depth_ppm,
    isRealTargetActive,
    activeTarget,
  ]);

  // Cleanup Web Audio sonifier on unmount
  useEffect(() => {
    return () => {
      sonifierRef.current?.stop();
    };
  }, []);

  const toggleSonify = () => {
    if (sonifyActive) {
      sonifierRef.current?.stop();
      setSonifyActive(false);
    } else {
      if (!sonifierRef.current) {
        sonifierRef.current = new FluxSonifier();
      }
      const ok = sonifierRef.current.start();
      setSonifyActive(ok);
      if (ok) {
        const atten = evaluateCleanTransit(phaseRef.current, params);
        sonifierRef.current.updateFlux(-atten);
      }
    }
  };

  // Throttled phase readout & live Web Audio flux tracking
  const handlePhaseAdvance = (nextPhase: number) => {
    if (sonifierRef.current?.isActive()) {
      const atten = evaluateCleanTransit(nextPhase, params);
      sonifierRef.current.updateFlux(-atten);
    }
    const now = performance.now();
    if (now - lastPhaseUiSync.current > 90) {
      lastPhaseUiSync.current = now;
      setPhaseDisplay(nextPhase);
    }
  };

  const handleManualScrub = (nextPhase: number) => {
    setPlaying(false);
    phaseRef.current = nextPhase;
    setPhaseDisplay(nextPhase);
    if (sonifierRef.current?.isActive()) {
      const atten = evaluateCleanTransit(nextPhase, params);
      sonifierRef.current.updateFlux(-atten);
    }
  };

  const updateSlider = <K extends keyof TransitParams>(key: K, value: TransitParams[K]) => {
    onClearCustomOverride?.();
    setIsCustomLab(true);
    setParams((prev) => {
      const next = { ...prev, [key]: value };
      // Automatically switch 3D scene to binary if secondary eclipse is dialed up or grazing b >= 0.85
      if (key === 'secondary_eclipse' && typeof value === 'number' && value > 0.08) {
        next.archetype = 'binary';
      } else if (key === 'impact_parameter' && typeof value === 'number' && value >= 0.86 && prev.archetype !== 'noise') {
        next.archetype = 'binary';
      } else if (
        (key === 'impact_parameter' || key === 'secondary_eclipse') &&
        next.secondary_eclipse <= 0.08 &&
        next.impact_parameter < 0.86 &&
        prev.archetype === 'binary'
      ) {
        next.archetype = 'planet';
      }
      return next;
    });
  };

  const setArchetype = (archetype: TargetArchetype) => {
    onClearCustomOverride?.();
    setIsCustomLab(true);
    setParams((prev) => ({
      ...prev,
      archetype,
      impact_parameter: archetype === 'binary' ? Math.max(0.84, prev.impact_parameter) : archetype === 'planet' ? Math.min(0.45, prev.impact_parameter) : prev.impact_parameter,
      secondary_eclipse: archetype === 'binary' ? Math.max(0.28, prev.secondary_eclipse) : 0,
    }));
  };

  const resetToTarget = () => {
    onClearCustomOverride?.();
    setIsCustomLab(false);
    setParams(activeTarget.params);
  };

  const verdictStyle =
    prediction.label === 'PC'
      ? {
          color: '#22D3EE',
          bg: 'bg-[#22D3EE]/10 border-[#22D3EE]/40 text-[#22D3EE]',
          Icon: CheckCircle2,
        }
      : prediction.label === 'AFP'
        ? {
            color: '#F43F5E',
            bg: 'bg-[#F43F5E]/10 border-[#F43F5E]/40 text-[#F43F5E]',
            Icon: XCircle,
          }
        : {
            color: '#F59E0B',
            bg: 'bg-[#F59E0B]/10 border-[#F59E0B]/40 text-[#F59E0B]',
            Icon: AlertTriangle,
          };

  const VerdictIcon = verdictStyle.Icon;
  const baselineFooled =
    prediction.baseline_prob >= 0.55 &&
    prediction.cnn_prob < 0.45 &&
    (prediction.label !== 'PC' || (isRealTargetActive && activeTarget?.label !== 'PC'));

  return (
    <div
      data-testid="transit-vetter-tab"
      className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start"
    >
      {/* LEFT RAIL: Curated Kepler Targets + Synthetic Transit Lab */}
      <aside className="xl:col-span-3 space-y-4">
        {/* Curated Kepler DR24 Archive */}
        <section className="border border-white/10 bg-[#0A0C12] p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-xs font-semibold tracking-wider uppercase text-[#F4EFE6]/80">
              Kepler DR24 Targets
            </h2>
            <span className="font-mono text-[10px] text-[#F4EFE6]/45 tabular-nums">
              {targets.length} TCEs
            </span>
          </div>

          <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-1" role="listbox" aria-label="Curated Kepler targets">
            {targets.map((target) => {
              const selected = !isCustomLab && target.id === activeTarget.id;
              const labelColor =
                target.label === 'PC'
                  ? 'text-[#22D3EE]'
                  : target.label === 'AFP'
                    ? 'text-[#F43F5E]'
                    : 'text-[#F59E0B]';
              return (
                <button
                  key={target.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onClearCustomOverride?.();
                    setIsCustomLab(false);
                    onSelectTarget(target.id);
                  }}
                  className={`w-full text-left px-3 py-2.5 border transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#22D3EE]/60 bg-[#0E141E]'
                      : 'border-white/8 bg-[#07080C] hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-xs font-semibold text-[#F4EFE6] truncate">
                      {target.name}
                    </span>
                    <span className={`font-mono text-[10px] font-semibold shrink-0 ${labelColor}`}>
                      {target.label}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 font-mono text-[10px] text-[#F4EFE6]/50 tabular-nums">
                    <span>KIC {target.kepid}</span>
                    <span aria-hidden="true">·</span>
                    <span>{target.tce_period.toFixed(2)}d</span>
                    <span aria-hidden="true">·</span>
                    <span>{target.depth_ppm.toLocaleString()} ppm</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Synthetic Transit Lab */}
        <section className="border border-white/10 bg-[#0A0C12] p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-[#F59E0B]" />
              <h2 className="font-display text-xs font-semibold tracking-wider uppercase text-[#F4EFE6]/85">
                Synthetic Transit Lab
              </h2>
            </div>
            {isCustomLab && (
              <button
                type="button"
                onClick={resetToTarget}
                className="inline-flex items-center gap-1 text-[10px] font-mono text-[#22D3EE] hover:text-[#F4EFE6] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>

          {/* Archetype quick-mode selector */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-[#030406] border border-white/10 mb-4">
            {(['planet', 'binary', 'noise'] as TargetArchetype[]).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={params.archetype === mode}
                onClick={() => setArchetype(mode)}
                className={`py-1 text-[10px] font-mono transition-colors cursor-pointer ${
                  params.archetype === mode
                    ? 'bg-[#141824] text-[#F4EFE6] border border-white/20'
                    : 'text-[#F4EFE6]/50 hover:text-[#F4EFE6]/80 border border-transparent'
                }`}
              >
                {mode === 'planet' ? 'Planet' : mode === 'binary' ? 'Binary' : 'Glitch'}
              </button>
            ))}
          </div>

          <div className="space-y-3.5 text-xs">
            {/* Period */}
            <div>
              <div className="flex justify-between font-mono text-[11px] mb-1 tabular-nums">
                <label htmlFor="slider-period" className="text-[#F4EFE6]/70">
                  Period (days)
                </label>
                <span className="text-[#F4EFE6]">{params.tce_period.toFixed(2)} d</span>
              </div>
              <input
                id="slider-period"
                type="range"
                min={1.2}
                max={320}
                step={0.5}
                value={params.tce_period}
                onChange={(e) => updateSlider('tce_period', Number(e.target.value))}
                className="w-full ecliptic-slider"
              />
            </div>

            {/* Duration */}
            <div>
              <div className="flex justify-between font-mono text-[11px] mb-1 tabular-nums">
                <label htmlFor="slider-duration" className="text-[#F4EFE6]/70">
                  Duration (hrs)
                </label>
                <span className="text-[#F4EFE6]">{params.tce_duration.toFixed(2)} hr</span>
              </div>
              <input
                id="slider-duration"
                type="range"
                min={1.0}
                max={14.0}
                step={0.1}
                value={params.tce_duration}
                onChange={(e) => updateSlider('tce_duration', Number(e.target.value))}
                className="w-full ecliptic-slider"
              />
            </div>

            {/* Depth */}
            <div>
              <div className="flex justify-between font-mono text-[11px] mb-1 tabular-nums">
                <label htmlFor="slider-depth" className="text-[#F4EFE6]/70">
                  Depth (ppm)
                </label>
                <span className="text-[#F4EFE6]">{Math.round(params.depth_ppm).toLocaleString()} ppm</span>
              </div>
              <input
                id="slider-depth"
                type="range"
                min={120}
                max={24000}
                step={40}
                value={params.depth_ppm}
                onChange={(e) => updateSlider('depth_ppm', Number(e.target.value))}
                className="w-full ecliptic-slider"
              />
            </div>

            {/* Impact Parameter b */}
            <div>
              <div className="flex justify-between font-mono text-[11px] mb-1 tabular-nums">
                <label htmlFor="slider-impact" className="text-[#F4EFE6]/70">
                  Impact Parameter b (U → V)
                </label>
                <span className={params.impact_parameter > 0.78 ? 'text-[#F43F5E]' : 'text-[#22D3EE]'}>
                  {params.impact_parameter.toFixed(2)}
                </span>
              </div>
              <input
                id="slider-impact"
                type="range"
                min={0.0}
                max={1.02}
                step={0.02}
                value={params.impact_parameter}
                onChange={(e) => updateSlider('impact_parameter', Number(e.target.value))}
                className="w-full ecliptic-slider"
              />
            </div>

            {/* Secondary Eclipse */}
            <div>
              <div className="flex justify-between font-mono text-[11px] mb-1 tabular-nums">
                <label htmlFor="slider-secondary" className="text-[#F4EFE6]/70">
                  Secondary Eclipse (±0.5)
                </label>
                <span className={params.secondary_eclipse > 0.08 ? 'text-[#F43F5E]' : 'text-[#F4EFE6]'}>
                  {(params.secondary_eclipse * 100).toFixed(0)}%
                </span>
              </div>
              <input
                id="slider-secondary"
                type="range"
                min={0.0}
                max={0.65}
                step={0.02}
                value={params.secondary_eclipse}
                onChange={(e) => updateSlider('secondary_eclipse', Number(e.target.value))}
                className="w-full ecliptic-slider"
              />
            </div>

            {/* Photon Noise */}
            <div>
              <div className="flex justify-between font-mono text-[11px] mb-1 tabular-nums">
                <label htmlFor="slider-noise" className="text-[#F4EFE6]/70">
                  Photon Noise
                </label>
                <span className="text-[#F4EFE6]">{(params.photon_noise * 100).toFixed(0)}%</span>
              </div>
              <input
                id="slider-noise"
                type="range"
                min={0.02}
                max={0.32}
                step={0.01}
                value={params.photon_noise}
                onChange={(e) => updateSlider('photon_noise', Number(e.target.value))}
                className="w-full ecliptic-slider"
              />
            </div>
          </div>
        </section>
      </aside>

      {/* CENTER STAGE: 3D Synchronized Eclipse Viewport + Dual-View Photometry Oscilloscope */}
      <div className="xl:col-span-6 space-y-3">
        <section className="border border-white/10 bg-[#0A0C12] overflow-hidden">
          {/* Viewport Top Header */}
          <div className="px-4 py-2.5 border-b border-white/10 bg-[#07080C] flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
            <div className="flex items-center gap-2">
              <span className="font-display font-semibold text-[#F4EFE6]">
                {customOverrideName
                  ? customOverrideName
                  : isCustomLab
                    ? 'Synthetic Transit Target'
                    : activeTarget.name}
              </span>
              <span aria-hidden="true" className="text-white/25">·</span>
              <span className="text-[#F4EFE6]/55">
                {params.archetype === 'binary'
                  ? 'Binary Star Eclipse'
                  : params.archetype === 'noise'
                    ? 'Pointing Drift Artifact'
                    : 'Star–Planet Transit'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleSonify}
                aria-pressed={sonifyActive}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 border text-[11px] transition-colors cursor-pointer ${
                  sonifyActive
                    ? 'border-[#22D3EE]/60 bg-[#22D3EE]/12 text-[#22D3EE]'
                    : 'border-white/15 text-[#F4EFE6]/75 hover:border-white/35 hover:text-[#F4EFE6]'
                }`}
              >
                {sonifyActive ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                <span>Sonify Flux</span>
              </button>
            </div>
          </div>

          {/* 3D Eclipse Viewport */}
          <div className="relative h-[250px] sm:h-[275px] w-full">
            <EclipseStage3D
              phaseRef={phaseRef}
              playing={playing}
              speed={0.07}
              archetype={params.archetype}
              impactParameter={params.impact_parameter}
              depthPpm={params.depth_ppm}
              secondaryEclipse={params.secondary_eclipse}
              enableZoom={true}
              onPhaseAdvance={handlePhaseAdvance}
              testId="vetter-eclipse-3d"
            />
            <div className="pointer-events-none absolute top-2.5 left-3 font-mono text-[10px] text-[#F4EFE6]/45 tabular-nums">
              b = {params.impact_parameter.toFixed(2)} · SEC = {(params.secondary_eclipse * 100).toFixed(0)}%
            </div>
          </div>

          {/* Phase Scrubber Control Bar (-0.5 to +0.5) */}
          <div className="px-4 py-2.5 border-t border-white/10 bg-[#07080C] flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              aria-label={playing ? 'Pause orbital phase' : 'Play orbital phase'}
              className="inline-flex items-center justify-center w-8 h-7 border border-white/15 text-[#F4EFE6]/85 hover:border-[#22D3EE] hover:text-[#22D3EE] transition-colors shrink-0 cursor-pointer"
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>

            <label htmlFor="phase-scrubber" className="font-mono text-[11px] text-[#F4EFE6]/55 shrink-0">
              Phase
            </label>
            <input
              id="phase-scrubber"
              type="range"
              min={-0.5}
              max={0.5}
              step={0.002}
              value={phaseDisplay}
              onChange={(e) => handleManualScrub(Number(e.target.value))}
              className="flex-1 ecliptic-slider"
            />
            <span className="font-mono text-[11px] text-[#F4EFE6] w-14 text-right tabular-nums shrink-0">
              {phaseDisplay >= 0 ? '+' : ''}
              {phaseDisplay.toFixed(3)}
            </span>
          </div>
        </section>

        {/* Dual-View Photometry Oscilloscope (2001 Global + 201 Local + Saliency) */}
        <DualPhotometryScope
          globalView={globalView}
          localView={localView}
          params={params}
          prediction={prediction}
          currentPhase={phaseDisplay}
          onScrubPhase={handleManualScrub}
        />
      </div>

      {/* RIGHT VERDICT PANEL: CNN vs. Baseline Duel */}
      <aside className="xl:col-span-3 space-y-4">
        <section
          data-testid="verdict-panel"
          className="border border-white/10 bg-[#0A0C12] p-4 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xs font-semibold tracking-wider uppercase text-[#F4EFE6]/80">
              Vetting Verdict Duel
            </h2>
            <span className="font-mono text-[10px] text-[#F4EFE6]/45 uppercase">
              {prediction.engine === 'onnx-web'
                ? `ONNX WASM${prediction.inference_ms ? ` · ${prediction.inference_ms.toFixed(1)} ms` : ''}`
                : prediction.source === 'live'
                  ? 'Live ONNX'
                  : 'Demo Engine'}
            </span>
          </div>

          {/* Classification Badge (Icon + Explicit Text, never hue-only) */}
          <div className={`border p-3 flex items-start gap-2.5 ${verdictStyle.bg}`}>
            <VerdictIcon className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-mono text-[11px] font-semibold tracking-wider">
                {prediction.verdict}
              </div>
              <div className="text-[11px] text-[#F4EFE6]/65 mt-0.5 font-mono">
                Predicted: {prediction.label}
                {isRealTargetActive && activeTarget ? ` · DR24 Truth: ${activeTarget.label}` : ''}
              </div>
            </div>
          </div>

          {/* Side-by-side Probability Gauges */}
          <div className="grid grid-cols-2 gap-2.5">
            <ProbabilityGauge
              title="Two-View 1D CNN"
              subtitle="ONNX Dual-Branch"
              probability={prediction.cnn_prob}
              accentColor={verdictStyle.color}
            />
            <ProbabilityGauge
              title="Tabular Baseline"
              subtitle="P, Dur, Depth Only"
              probability={prediction.baseline_prob}
              accentColor="#F59E0B"
            />
          </div>

          {/* Baseline-fooled diagnostic callout */}
          {baselineFooled && (
            <div className="border border-[#F59E0B]/35 bg-[#F59E0B]/8 p-3 text-xs text-[#F4EFE6]/85 leading-relaxed">
              <div className="font-mono text-[10px] text-[#F59E0B] font-semibold mb-1">
                BASELINE FOOLED BY SUMMARY STATS
              </div>
              Period, duration, and depth mimic a valid exoplanet (
              {(prediction.baseline_prob * 100).toFixed(0)}%), but the Two-View CNN rejects it (
              {(prediction.cnn_prob * 100).toFixed(0)}%) from light-curve morphology.
            </div>
          )}

          {/* Human-Readable Astrophysical Rationale */}
          <div className="border-t border-white/10 pt-3.5">
            <div className="font-mono text-[10px] text-[#F4EFE6]/45 uppercase tracking-wider mb-1.5">
              Astrophysical Rationale
            </div>
            <p className="text-xs leading-relaxed text-[#F4EFE6]/85">
              {prediction.rationale}
            </p>
          </div>

          {/* Calibrated Diagnostic Telemetry Table */}
          <div className="border-t border-white/10 pt-3.5 space-y-2 text-xs font-mono tabular-nums">
            <div className="flex justify-between">
              <span className="text-[#F4EFE6]/50">U-Shape Score</span>
              <span className="text-[#F4EFE6]">{(prediction.morphology_score * 100).toFixed(1)}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#F4EFE6]/50">Secondary (±0.5)</span>
              <span className={prediction.secondary_detected ? 'text-[#F43F5E]' : 'text-[#22D3EE]'}>
                {prediction.secondary_detected
                  ? `Detected (${(prediction.secondary_depth_ratio * 100).toFixed(0)}%)`
                  : 'None'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#F4EFE6]/50">Orbital Period</span>
              <span className="text-[#F4EFE6]">{params.tce_period.toFixed(3)} d</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#F4EFE6]/50">Transit Duration</span>
              <span className="text-[#F4EFE6]">{params.tce_duration.toFixed(2)} hr</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#F4EFE6]/50">Transit Depth</span>
              <span className="text-[#F4EFE6]">{Math.round(params.depth_ppm).toLocaleString()} ppm</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#F4EFE6]/50">CNN − Baseline Δ</span>
              <span className="text-[#F4EFE6]">
                {((prediction.cnn_prob - prediction.baseline_prob) * 100 >= 0 ? '+' : '')}
                {((prediction.cnn_prob - prediction.baseline_prob) * 100).toFixed(1)} pp
              </span>
            </div>
            {prediction.logit !== undefined && (
              <div className="flex justify-between">
                <span className="text-[#F4EFE6]/50">ONNX Raw Logit</span>
                <span className="text-[#F4EFE6]">{prediction.logit.toFixed(4)}</span>
              </div>
            )}
            {isRealTargetActive && activeTarget?.precomputed_cnn_prob !== undefined && (
              <div className="flex justify-between">
                <span className="text-[#F4EFE6]/50">Exported CNN Ref</span>
                <span className="text-[#22D3EE]">
                  {(activeTarget.precomputed_cnn_prob * 100).toFixed(2)}%
                </span>
              </div>
            )}
          </div>

          {/* Target Scientific Note */}
          {!isCustomLab && activeTarget && (
            <div className="border-t border-white/10 pt-3.5">
              <div className="font-mono text-[10px] text-[#F4EFE6]/45 uppercase tracking-wider mb-1">
                Archive Notes · KIC {activeTarget.kepid}
              </div>
              <p className="text-xs leading-relaxed text-[#F4EFE6]/65">
                {activeTarget.notes}
              </p>
            </div>
          )}
        </section>
      </aside>
    </div>
  );
};
