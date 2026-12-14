import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, Cpu, Pause, Play } from 'lucide-react';
import {
  KEPLER_90_PLANETS,
  Kepler90Planet,
  KeplerTarget,
  PredictResponse,
  TransitParams,
  generateTwoViewLightCurve,
  runDemoInference,
} from '../../lib/physics';
import { ProviderMode, predictTransit } from '../../lib/api';
import { Kepler90Orrery3D } from '../three/Kepler90Orrery3D';
import { DualPhotometryScope } from '../charts/DualPhotometryScope';

interface Kepler90TabProps {
  targets: KeplerTarget[];
  providerMode: ProviderMode;
  onLoadPlanetInVetter: (planet: Kepler90Planet) => void;
  onLoadDr24TargetInVetter?: (targetId: string) => void;
}

export const Kepler90Tab: React.FC<Kepler90TabProps> = ({
  targets,
  providerMode,
  onLoadPlanetInVetter,
  onLoadDr24TargetInVetter,
}) => {
  const kepler90Dr24Target = useMemo(
    () => targets.find((t) => t.kepid === 11442793) ?? null,
    [targets]
  );

  // Default to real DR24 Kepler-90h when exported target is present, otherwise Kepler-90i
  const [selectedPlanet, setSelectedPlanet] = useState<Kepler90Planet>(
    () => KEPLER_90_PLANETS.find((p) => p.letter === 'i') ?? KEPLER_90_PLANETS[2]
  );
  const [playing, setPlaying] = useState(true);
  const [phaseDisplay, setPhaseDisplay] = useState(0);
  const [manualPhaseVersion, setManualPhaseVersion] = useState(0);

  const selectedPhaseRef = useRef<number>(0);
  const lastPhaseUiSync = useRef<number>(0);

  const kepler90i = KEPLER_90_PLANETS.find((p) => p.letter === 'i')!;
  const kepler90h = KEPLER_90_PLANETS.find((p) => p.letter === 'h')!;

  const isRealDr24Selection = Boolean(
    kepler90Dr24Target?.is_real_dr24 && selectedPlanet.letter === 'h'
  );

  const activeParams: TransitParams = useMemo(() => {
    if (isRealDr24Selection && kepler90Dr24Target) {
      return kepler90Dr24Target.params;
    }
    return {
      tce_period: selectedPlanet.period_days,
      tce_duration: selectedPlanet.duration_hrs,
      depth_ppm: selectedPlanet.depth_ppm,
      impact_parameter: 0.28,
      secondary_eclipse: 0,
      photon_noise: selectedPlanet.depth_ppm < 300 ? 0.1 : 0.045,
      archetype: 'planet',
      seed: Math.round(selectedPlanet.period_days * 1000),
    };
  }, [isRealDr24Selection, kepler90Dr24Target, selectedPlanet]);

  const { globalView, localView } = useMemo(() => {
    if (isRealDr24Selection && kepler90Dr24Target) {
      return {
        globalView: kepler90Dr24Target.global_view,
        localView: kepler90Dr24Target.local_view,
      };
    }
    const generated = generateTwoViewLightCurve(activeParams);
    return {
      globalView: generated.global_view,
      localView: generated.local_view,
    };
  }, [isRealDr24Selection, kepler90Dr24Target, activeParams]);

  const syncPrediction = useMemo(() => {
    return runDemoInference({
      global_view: globalView,
      local_view: localView,
      tce_period: activeParams.tce_period,
      tce_duration: activeParams.tce_duration,
      depth: activeParams.depth_ppm,
      precomputed_cnn_prob: isRealDr24Selection ? kepler90Dr24Target?.precomputed_cnn_prob : undefined,
      precomputed_baseline_prob: isRealDr24Selection
        ? kepler90Dr24Target?.precomputed_baseline_prob
        : undefined,
      expected_label: isRealDr24Selection ? kepler90Dr24Target?.label : 'PC',
    });
  }, [globalView, localView, activeParams, isRealDr24Selection, kepler90Dr24Target]);

  const [prediction, setPrediction] = useState<PredictResponse>(syncPrediction);

  useEffect(() => {
    setPrediction(syncPrediction);
    if (providerMode !== 'live') return;

    let cancelled = false;
    predictTransit(
      {
        global_view: globalView,
        local_view: localView,
        tce_period: activeParams.tce_period,
        tce_duration: activeParams.tce_duration,
        depth: activeParams.depth_ppm,
        precomputed_cnn_prob: isRealDr24Selection
          ? kepler90Dr24Target?.precomputed_cnn_prob
          : undefined,
        precomputed_baseline_prob: isRealDr24Selection
          ? kepler90Dr24Target?.precomputed_baseline_prob
          : undefined,
        expected_label: isRealDr24Selection ? kepler90Dr24Target?.label : 'PC',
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
    activeParams.tce_period,
    activeParams.tce_duration,
    activeParams.depth_ppm,
    isRealDr24Selection,
    kepler90Dr24Target,
  ]);

  const handlePhaseAdvance = (nextPhase: number) => {
    const now = performance.now();
    if (now - lastPhaseUiSync.current > 90) {
      lastPhaseUiSync.current = now;
      setPhaseDisplay(nextPhase);
    }
  };

  const handleScrubPhase = (nextPhase: number) => {
    setPlaying(false);
    selectedPhaseRef.current = nextPhase;
    setPhaseDisplay(nextPhase);
    setManualPhaseVersion((v) => v + 1);
  };

  const handleOpenInVetter = (planet: Kepler90Planet) => {
    if (planet.letter === 'h' && kepler90Dr24Target && onLoadDr24TargetInVetter) {
      onLoadDr24TargetInVetter(kepler90Dr24Target.id);
      return;
    }
    onLoadPlanetInVetter(planet);
  };

  return (
    <div data-testid="kepler90-tab" className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* 3D Interactive 8-Planet Orrery */}
        <section className="lg:col-span-8 border border-white/10 bg-[#0A0C12] overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-white/10 bg-[#07080C] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-mono">
              <span className="font-display font-semibold text-sm text-[#F4EFE6]">
                Kepler-90 System · KIC 11442793
              </span>
              <span aria-hidden="true" className="text-white/25">/</span>
              <span className="text-[#F4EFE6]/55">8 Compact Worlds Inside 1.01 AU</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono border border-white/15 text-[#F4EFE6]/80 hover:border-white/35 hover:text-[#F4EFE6] transition-colors cursor-pointer"
              >
                {playing ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                <span>{playing ? 'Pause Orbits' : 'Resume Orbits'}</span>
              </button>
              {kepler90Dr24Target?.is_real_dr24 && (
                <button
                  type="button"
                  onClick={() => setSelectedPlanet(kepler90h)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono border transition-colors cursor-pointer ${
                    selectedPlanet.letter === 'h'
                      ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]'
                      : 'border-white/15 text-[#F4EFE6]/80 hover:border-[#F59E0B]/50 hover:text-[#F59E0B]'
                  }`}
                >
                  <Cpu className="w-3 h-3" />
                  <span>Inspect Real DR24 TCE (90h)</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleOpenInVetter(kepler90i)}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold bg-[#22D3EE] text-[#030406] hover:bg-[#F4EFE6] transition-colors cursor-pointer"
              >
                <span>Load Kepler-90i into Vetter</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="relative h-[400px] sm:h-[450px] w-full">
            <Kepler90Orrery3D
              selectedLetter={selectedPlanet.letter}
              onSelectPlanet={setSelectedPlanet}
              playing={playing}
              selectedPhaseRef={selectedPhaseRef}
              manualPhaseVersion={manualPhaseVersion}
              onSelectedPhaseAdvance={handlePhaseAdvance}
            />
            <div className="pointer-events-none absolute top-3 left-4 font-mono text-[10px] text-[#F4EFE6]/45">
              <div>DRAG TO ORBIT · SCROLL TO ZOOM · CLICK ANY PLANET</div>
              <div className="text-[#22D3EE]/80 mt-0.5">
                SYNCED SCOPE: {selectedPlanet.designation.toUpperCase()} · PHASE{' '}
                {phaseDisplay >= 0 ? '+' : ''}
                {phaseDisplay.toFixed(3)}
              </div>
            </div>
          </div>
        </section>

        {/* Right Inspector: Selected Planet Telemetry + Real KIC 11442793 ONNX Scores */}
        <aside className="lg:col-span-4 border border-white/10 bg-[#0A0C12] p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] text-[#F59E0B]">
                Selected Body
              </span>
              {isRealDr24Selection ? (
                <span className="font-mono text-[10px] text-[#22D3EE] border border-[#22D3EE]/40 bg-[#22D3EE]/10 px-2 py-0.5">
                  REAL DR24 LIGHT CURVE
                </span>
              ) : selectedPlanet.highlight ? (
                <span className="font-mono text-[10px] text-[#22D3EE] border border-[#22D3EE]/40 bg-[#22D3EE]/10 px-2 py-0.5">
                  AI DISCOVERY (2018)
                </span>
              ) : null}
            </div>

            <div>
              <h2 className="font-display text-2xl font-bold text-[#F4EFE6]">
                {selectedPlanet.designation}
              </h2>
              <p className="font-mono text-xs text-[#F4EFE6]/50 mt-1">
                {selectedPlanet.discovered_by}
              </p>
            </div>

            <p className="text-sm text-[#F4EFE6]/75 leading-relaxed">
              {selectedPlanet.description}
            </p>

            {/* Live ONNX & Baseline Prediction Strip for Selected Body */}
            <div className="border border-white/12 bg-[#07080C] p-3 space-y-2.5 font-mono tabular-nums">
              <div className="flex items-center justify-between text-[10px] uppercase tracking-wider">
                <span className="text-[#F4EFE6]/55">
                  {prediction.source === 'live' ? 'AstroNet ONNX (Live)' : 'Physics Sim'}
                </span>
                <span className="inline-flex items-center gap-1 text-[#22D3EE]">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>{prediction.label}</span>
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="border border-white/8 bg-[#030406] p-2">
                  <div className="text-[10px] text-[#F4EFE6]/45">CNN P(Planet)</div>
                  <div className="text-base font-semibold text-[#22D3EE]">
                    {(prediction.cnn_prob * 100).toFixed(1)}%
                  </div>
                </div>
                <div className="border border-white/8 bg-[#030406] p-2">
                  <div className="text-[10px] text-[#F4EFE6]/45">Baseline (HGB)</div>
                  <div className="text-base font-semibold text-[#F59E0B]">
                    {(prediction.baseline_prob * 100).toFixed(1)}%
                  </div>
                </div>
              </div>
              {isRealDr24Selection && kepler90Dr24Target?.precomputed_cnn_prob !== undefined && (
                <div className="text-[10px] text-[#F4EFE6]/55 flex justify-between">
                  <span>Exported kepler_targets.json</span>
                  <span>
                    CNN {(kepler90Dr24Target.precomputed_cnn_prob * 100).toFixed(2)}% · HGB{' '}
                    {((kepler90Dr24Target.precomputed_baseline_prob ?? 0) * 100).toFixed(2)}%
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-white/10 font-mono tabular-nums">
              <div className="border border-white/8 bg-[#07080C] p-2.5">
                <div className="text-[10px] text-[#F4EFE6]/45">Orbital Period</div>
                <div className="text-base font-semibold text-[#F4EFE6] mt-0.5">
                  {activeParams.tce_period.toFixed(2)}
                  <span className="text-xs text-[#F4EFE6]/50 ml-1">d</span>
                </div>
              </div>
              <div className="border border-white/8 bg-[#07080C] p-2.5">
                <div className="text-[10px] text-[#F4EFE6]/45">Transit Depth</div>
                <div className="text-base font-semibold text-[#22D3EE] mt-0.5">
                  {Math.round(activeParams.depth_ppm).toLocaleString()}
                  <span className="text-xs text-[#F4EFE6]/50 ml-1">ppm</span>
                </div>
              </div>
              <div className="border border-white/8 bg-[#07080C] p-2.5">
                <div className="text-[10px] text-[#F4EFE6]/45">Planet Radius</div>
                <div className="text-base font-semibold text-[#F4EFE6] mt-0.5">
                  {selectedPlanet.radius_earth.toFixed(2)}
                  <span className="text-xs text-[#F4EFE6]/50 ml-1">R⊕</span>
                </div>
              </div>
              <div className="border border-white/8 bg-[#07080C] p-2.5">
                <div className="text-[10px] text-[#F4EFE6]/45">Duration</div>
                <div className="text-base font-semibold text-[#F4EFE6] mt-0.5">
                  {activeParams.tce_duration.toFixed(2)}
                  <span className="text-xs text-[#F4EFE6]/50 ml-1">hr</span>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2.5 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={() => handleOpenInVetter(selectedPlanet)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#F4EFE6] text-[#030406] hover:bg-[#22D3EE] transition-colors cursor-pointer"
            >
              <span>
                Load {isRealDr24Selection ? 'Real DR24 Kepler-90h' : selectedPlanet.designation} in Vetter
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <p className="text-[11px] font-mono text-[#F4EFE6]/45 text-center">
              Host star: KIC 11442793 · 1.20 R☉ · T<sub>eff</sub> = 6,080 K · 2,840 ly
            </p>
          </div>
        </aside>
      </div>

      {/* Synced Dual-View Photometry Oscilloscope for Selected Kepler-90 Planet / Real DR24 TCE */}
      <div className="border border-white/10 bg-[#0A0C12] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#F4EFE6]">
              Synchronized Two-View Photometry · {selectedPlanet.designation}
              {isRealDr24Selection ? ' (NASA DR24 KIC 11442793 TCE #1)' : ' (Kepler-90 Model Curve)'}
            </h3>
            <p className="text-xs text-[#F4EFE6]/55">
              {isRealDr24Selection
                ? 'Rendering actual exported 2,001-bin global and 201-bin local DR24 photometry from kepler_targets.json.'
                : 'Click or scrub the Global View below to align the 3D planet transit phase in the orrery above.'}
            </p>
          </div>
          <span className="font-mono text-[11px] text-[#22D3EE] tabular-nums">
            CNN {(prediction.cnn_prob * 100).toFixed(1)}% · Base {(prediction.baseline_prob * 100).toFixed(1)}%
          </span>
        </div>

        <DualPhotometryScope
          globalView={globalView}
          localView={localView}
          params={activeParams}
          prediction={prediction}
          currentPhase={phaseDisplay}
          onScrubPhase={handleScrubPhase}
        />
      </div>

      {/* 8-Planet Tabular Architecture Matrix */}
      <section className="border border-white/10 bg-[#0A0C12] overflow-x-auto">
        <table className="w-full text-left border-collapse font-mono text-xs tabular-nums">
          <thead>
            <tr className="border-b border-white/10 bg-[#07080C] text-[10px] uppercase tracking-wider text-[#F4EFE6]/50">
              <th className="py-2.5 px-4">Planet</th>
              <th className="py-2.5 px-4">Period (d)</th>
              <th className="py-2.5 px-4">Semi-Major (AU)</th>
              <th className="py-2.5 px-4">Radius (R⊕)</th>
              <th className="py-2.5 px-4">Duration (hr)</th>
              <th className="py-2.5 px-4">Transit Depth</th>
              <th className="py-2.5 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {KEPLER_90_PLANETS.map((planet) => {
              const active = planet.letter === selectedPlanet.letter;
              const isDr24Row = Boolean(kepler90Dr24Target?.is_real_dr24 && planet.letter === 'h');
              return (
                <tr
                  key={planet.letter}
                  onClick={() => setSelectedPlanet(planet)}
                  className={`border-b border-white/6 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#22D3EE]/10 text-[#F4EFE6]'
                      : planet.highlight
                        ? 'bg-[#22D3EE]/5 hover:bg-[#22D3EE]/10 text-[#F4EFE6]'
                        : 'hover:bg-white/[0.03] text-[#F4EFE6]/75'
                  }`}
                >
                  <td className="py-2.5 px-4 font-display font-semibold">
                    <span className={planet.highlight ? 'text-[#22D3EE]' : 'text-[#F4EFE6]'}>
                      {planet.designation}
                    </span>
                    {planet.highlight && (
                      <span className="ml-2 font-mono text-[10px] text-[#22D3EE]">
                        · AstroNet 8th Planet
                      </span>
                    )}
                    {isDr24Row && (
                      <span className="ml-2 font-mono text-[10px] text-[#F59E0B]">
                        · Exported DR24 TCE
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4">
                    {(isDr24Row && kepler90Dr24Target ? kepler90Dr24Target.tce_period : planet.period_days).toFixed(3)}
                  </td>
                  <td className="py-2.5 px-4">{planet.semi_major_au.toFixed(3)}</td>
                  <td className="py-2.5 px-4">{planet.radius_earth.toFixed(2)}</td>
                  <td className="py-2.5 px-4">
                    {(isDr24Row && kepler90Dr24Target ? kepler90Dr24Target.tce_duration : planet.duration_hrs).toFixed(2)}
                  </td>
                  <td className="py-2.5 px-4">
                    {(isDr24Row && kepler90Dr24Target ? kepler90Dr24Target.depth_ppm : planet.depth_ppm).toLocaleString()} ppm
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenInVetter(planet);
                      }}
                      className="text-[11px] text-[#22D3EE] hover:text-[#F4EFE6] underline underline-offset-4 cursor-pointer"
                    >
                      Vet Curve
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
};
