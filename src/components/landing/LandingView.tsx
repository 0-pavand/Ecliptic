import React, { useEffect, useMemo, useRef, useState } from 'react';
import Lenis from 'lenis';
import { ArrowRight, Play, Pause } from 'lucide-react';
import { CURATED_TARGETS, KeplerTarget, runDemoInference } from '@/lib/physics';
import { EclipseStage3D } from '@/components/three/EclipseStage3D';
import { LiveFluxRibbon } from '@/components/charts/LiveFluxRibbon';
import { ObservatoryTabId } from '@/components/Header';
import { IlluminatedHero } from '@/components/ui/illuminated-hero';
import { ParallaxLayer } from '@/components/ui/parallax-layer';

interface LandingViewProps {
  onEnterObservatory: (targetId?: string, tab?: ObservatoryTabId) => void;
}

const HERO_PRESETS: Array<{
  id: string;
  title: string;
  subtitle: string;
  callout: string;
  shortTag: 'PC' | 'AFP' | 'NTP';
}> = [
  {
    id: 'kepler-90i',
    title: 'Kepler-90i',
    subtitle: 'Real Planet',
    callout: 'Smooth U-shaped dip → Planet',
    shortTag: 'PC',
  },
  {
    id: 'kepler-22b',
    title: 'Kepler-22b',
    subtitle: 'Real Planet',
    callout: 'Smooth U-shaped dip → Planet',
    shortTag: 'PC',
  },
  {
    id: 'eb-grazing',
    title: 'Eclipsing Binary',
    subtitle: 'False Alarm · 2 Stars',
    callout: 'Sharp V-shaped dip + second dip → Binary Star',
    shortTag: 'AFP',
  },
  {
    id: 'ntp-glitch',
    title: 'Instrument Noise',
    subtitle: 'False Alarm · Glitch',
    callout: 'Sudden uneven spike → Spacecraft Glitch',
    shortTag: 'NTP',
  },
];

export const LandingView: React.FC<LandingViewProps> = ({ onEnterObservatory }) => {
  const [selectedPresetId, setSelectedPresetId] = useState<string>('kepler-90i');
  const [playing, setPlaying] = useState<boolean>(true);
  const [activeStoryStep, setActiveStoryStep] = useState<number>(0);

  // Start slightly before primary transit (-0.075) so user immediately witnesses the live transit dip
  const phaseRef = useRef<number>(-0.075);
  const lenisRef = useRef<Lenis | null>(null);
  const stageSectionRef = useRef<HTMLElement | null>(null);

  const activeTarget: KeplerTarget = useMemo(() => {
    return CURATED_TARGETS.find((t) => t.id === selectedPresetId) ?? CURATED_TARGETS[0];
  }, [selectedPresetId]);

  const activePrediction = useMemo(() => {
    return runDemoInference({
      global_view: activeTarget.global_view,
      local_view: activeTarget.local_view,
      tce_period: activeTarget.tce_period,
      tce_duration: activeTarget.tce_duration,
      depth: activeTarget.depth_ppm,
    });
  }, [activeTarget]);

  // Lenis inertial smooth scrolling on Landing view (respects prefers-reduced-motion)
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const lenis = new Lenis({
      duration: 1.05,
      smoothWheel: true,
      wheelMultiplier: 0.9,
    });
    lenisRef.current = lenis;

    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = window.requestAnimationFrame(raf);
    };
    rafId = window.requestAnimationFrame(raf);

    return () => {
      window.cancelAnimationFrame(rafId);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  const handleSelectPreset = (id: string) => {
    setSelectedPresetId(id);
    // Position phase just ahead of primary transit so the user immediately sees the new morphology dip
    phaseRef.current = id === 'eb-grazing' ? -0.05 : -0.075;
  };

  const handleScrollToSimulator = () => {
    const target = stageSectionRef.current;
    if (!target) return;
    if (lenisRef.current) {
      lenisRef.current.scrollTo(target, { offset: -64, duration: 1.15 });
    } else {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const verdictAccent =
    activePrediction.label === 'PC'
      ? 'text-[#22D3EE]'
      : activePrediction.label === 'AFP'
        ? 'text-[#F43F5E]'
        : 'text-[#F59E0B]';

  const activePreset = HERO_PRESETS.find((p) => p.id === selectedPresetId) ?? HERO_PRESETS[0];

  return (
    <div className="min-h-screen bg-transparent text-[#F4EFE6]">
      {/* SPACIOUS ILLUMINATED HERO SECTION */}
      <IlluminatedHero
        eyebrow="NASA Kepler Light Curves"
        highlight="Real Worlds, Not Illusions."
        subcopy="When a planet crosses in front of a star, the star dims slightly. ECLIPTIC's neural network reads the shape of that dip to spot real planets and filter out false alarms."
        scrollCueLabel="Scroll to Live Transit Simulator"
        onScrollCueClick={handleScrollToSimulator}
        actions={
          <>
            <button
              type="button"
              onClick={() => onEnterObservatory(activeTarget.id, 'vetter')}
              className="inline-flex items-center gap-2 px-6 py-3 text-xs font-semibold tracking-wide bg-[#F4EFE6] text-[#030406] hover:bg-[#F59E0B] transition-colors cursor-pointer"
            >
              <span>Inspect {activeTarget.name} in Observatory</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onEnterObservatory('kepler-90i', 'kepler90')}
              className="inline-flex items-center gap-2 px-5 py-3 text-xs font-medium border border-white/15 bg-[#07080C]/85 text-[#F4EFE6]/85 hover:border-[#F59E0B]/50 hover:text-[#F4EFE6] transition-colors cursor-pointer"
            >
              <span>Explore Kepler-90 Orrery</span>
            </button>
          </>
        }
      />

      {/* DEDICATED 3D ORBIT SIMULATOR & LIVE PHOTOMETRIC FLUX STAGE */}
      <section
        id="transit-stage"
        ref={stageSectionRef}
        className="relative mt-8 md:mt-16 pb-16 md:pb-24 border-b border-white/10"
      >
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6">
          <ParallaxLayer speed={-14} className="mb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="font-mono text-[11px] tracking-[0.16em] uppercase text-[#F59E0B] mb-1.5">
                Live Transit Simulator
              </p>
              <h2 className="font-display font-semibold text-xl sm:text-2xl tracking-[-0.015em] text-[#F4EFE6]">
                Watch how dip shape separates planets from false alarms
              </h2>
            </div>
            <p className="font-mono text-xs text-[#F4EFE6]/55">
              Switch presets below to compare real transits against eclipsing binaries
            </p>
          </ParallaxLayer>

          <ParallaxLayer speed={-20} scaleRange={[0.985, 1]}>
            {/* INTERACTIVE 3D ECLIPSE HERO STAGE + SYNCHRONIZED LIVE FLUX RIBBON */}
            <div className="border border-white/12 bg-[#0A0C12]/95 overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
              {/* Clean Stage Top Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-white/10 bg-[#07080C]/95 text-xs font-mono tabular-nums">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-display text-sm text-[#F4EFE6] font-semibold">
                    {activePreset.title}
                  </span>
                  <span aria-hidden="true" className="text-white/25">·</span>
                  <span className="text-[#F4EFE6]/60">{activePreset.subtitle}</span>
                </div>

                <div className="flex items-center gap-4">
                  <span className={verdictAccent}>
                    CNN {(activePrediction.cnn_prob * 100).toFixed(1)}% · {activePrediction.verdict}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPlaying((p) => !p)}
                    aria-label={playing ? 'Pause transit orbit' : 'Play transit orbit'}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-white/15 text-[#F4EFE6]/80 hover:border-white/35 hover:text-[#F4EFE6] transition-colors cursor-pointer"
                  >
                    {playing ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                    <span>{playing ? 'Pause' : 'Play'}</span>
                  </button>
                </div>
              </div>

              {/* 3D WebGL Viewport (enableZoom=false so scroll is never hijacked) */}
              <div className="relative h-[320px] sm:h-[360px] lg:h-[390px] w-full">
                <EclipseStage3D
                  phaseRef={phaseRef}
                  playing={playing}
                  speed={0.075}
                  archetype={activeTarget.params.archetype}
                  impactParameter={activeTarget.params.impact_parameter}
                  depthPpm={activeTarget.depth_ppm}
                  secondaryEclipse={activeTarget.params.secondary_eclipse}
                  enableZoom={false}
                  testId="hero-eclipse-3d"
                />

                <div className="pointer-events-none absolute top-3 left-4 font-mono text-[10px] tracking-wider uppercase text-[#F4EFE6]/40">
                  Drag to orbit
                </div>
              </div>

              {/* Live Flux Oscilloscope Ribbon synchronized to the 3D orbit */}
              <LiveFluxRibbon target={activeTarget} phaseRef={phaseRef} />
            </div>

            {/* Interactive Self-Explanatory Quick-Switch Controls right below the stage */}
            <div className="mt-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div
                role="group"
                aria-label="Hero target quick-switch presets"
                className="grid grid-cols-2 sm:flex sm:flex-wrap items-stretch gap-2"
              >
                {HERO_PRESETS.map((preset) => {
                  const isSelected = preset.id === selectedPresetId;
                  const activeBorder =
                    preset.shortTag === 'PC'
                      ? 'border-[#22D3EE] bg-[#22D3EE]/12 text-[#F4EFE6]'
                      : preset.shortTag === 'AFP'
                        ? 'border-[#F43F5E] bg-[#F43F5E]/12 text-[#F4EFE6]'
                        : 'border-[#F59E0B] bg-[#F59E0B]/12 text-[#F4EFE6]';
                  const subAccent =
                    preset.shortTag === 'PC'
                      ? 'text-[#22D3EE]'
                      : preset.shortTag === 'AFP'
                        ? 'text-[#F43F5E]'
                        : 'text-[#F59E0B]';
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => handleSelectPreset(preset.id)}
                      className={`px-3.5 py-2 text-left border transition-colors whitespace-nowrap cursor-pointer flex flex-col justify-center ${
                        isSelected
                          ? activeBorder
                          : 'border-white/12 bg-[#0A0C12]/90 text-[#F4EFE6]/80 hover:border-white/30 hover:text-[#F4EFE6]'
                      }`}
                    >
                      <span className="font-display text-xs font-semibold leading-tight">
                        {preset.title}
                      </span>
                      <span
                        className={`font-mono text-[10px] mt-0.5 leading-tight ${
                          isSelected ? subAccent : 'text-[#F4EFE6]/50'
                        }`}
                      >
                        {preset.subtitle}
                      </span>
                    </button>
                  );
                })}
              </div>

              <p className={`text-xs sm:text-[13px] font-mono ${verdictAccent}`}>
                {activePreset.callout}
              </p>
            </div>
          </ParallaxLayer>
        </div>
      </section>

      {/* SCROLL STORY: WHY SHAPE BEATS SUMMARY STATS */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-6 py-20 lg:py-24">
        <ParallaxLayer speed={-12} className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div>
            <p className="font-mono text-xs text-[#F59E0B] mb-2">Photometric Vetting Architecture</p>
            <h2
              className="font-display font-bold text-2xl sm:text-3xl lg:text-4xl tracking-[-0.02em] text-[#F4EFE6]"
              style={{ textWrap: 'balance' }}
            >
              Why Shape Beats Summary Stats
            </h2>
          </div>
          <p className="text-sm text-[#F4EFE6]/65 max-w-lg leading-relaxed">
            Twin stars can mimic a planet&apos;s orbit and depth. Reading the actual dip shape
            reveals what summary numbers miss.
          </p>
        </ParallaxLayer>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Card 1: Clean the Starlight */}
          <ParallaxLayer speed={-10} className="h-full">
            <article
              onMouseEnter={() => setActiveStoryStep(0)}
              className={`h-full border p-6 bg-[#0A0C12]/95 transition-colors flex flex-col justify-between ${
                activeStoryStep === 0 ? 'border-[#F59E0B]/55' : 'border-white/10'
              }`}
            >
              <div>
                <div className="flex items-center justify-between text-xs font-mono text-[#F4EFE6]/45 mb-4">
                  <span>01</span>
                  <span className="text-[#F59E0B] border border-[#F59E0B]/30 bg-[#F59E0B]/8 px-2 py-0.5 text-[10px]">
                    B-Spline Detrend
                  </span>
                </div>

                <h3 className="font-display text-lg font-semibold text-[#F4EFE6] mb-2">
                  Clean the Starlight
                </h3>
                <p className="text-sm text-[#F4EFE6]/70 leading-relaxed mb-6">
                  Stars naturally flicker. We flatten out that stellar wobble while protecting the
                  planet&apos;s dip.
                </p>
              </div>

              {/* Clean instrument SVG diagram */}
              <div className="border border-white/10 bg-[#030406] p-3">
                <svg viewBox="0 0 320 96" className="w-full h-24 block" aria-hidden="true">
                  {/* Masked transit window highlight */}
                  <rect x="142" y="8" width="36" height="80" fill="rgba(34,211,238,0.1)" />
                  <line x1="160" y1="8" x2="160" y2="88" stroke="rgba(34,211,238,0.3)" strokeDasharray="2 2" />
                  {/* Raw wavy stellar rotation curve */}
                  <path
                    d="M 8 34 Q 55 14, 100 38 T 148 44 L 154 74 L 166 74 L 172 44 Q 220 20, 265 40 T 312 30"
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="1.5"
                    strokeOpacity="0.65"
                  />
                  {/* Flattened cyan output */}
                  <path
                    d="M 8 48 L 148 48 L 154 78 L 166 78 L 172 48 L 312 48"
                    fill="none"
                    stroke="#22D3EE"
                    strokeWidth="1.8"
                  />
                  <text x="12" y="18" className="fill-[#F59E0B]/80 font-mono text-[9px]">Raw + Starspots</text>
                  <text x="200" y="84" className="fill-[#22D3EE] font-mono text-[9px]">Transit-Masked Flat</text>
                </svg>
              </div>
            </article>
          </ParallaxLayer>

          {/* Card 2: Zoom In Two Ways */}
          <ParallaxLayer speed={-18} className="h-full">
            <article
              onMouseEnter={() => setActiveStoryStep(1)}
              className={`h-full border p-6 bg-[#0A0C12]/95 transition-colors flex flex-col justify-between ${
                activeStoryStep === 1 ? 'border-[#22D3EE]/55' : 'border-white/10'
              }`}
            >
              <div>
                <div className="flex items-center justify-between text-xs font-mono text-[#F4EFE6]/45 mb-4">
                  <span>02</span>
                  <span className="text-[#22D3EE] border border-[#22D3EE]/30 bg-[#22D3EE]/8 px-2 py-0.5 text-[10px]">
                    2,001 + 201 Bins
                  </span>
                </div>

                <h3 className="font-display text-lg font-semibold text-[#F4EFE6] mb-2">
                  Zoom In Two Ways
                </h3>
                <p className="text-sm text-[#F4EFE6]/70 leading-relaxed mb-6">
                  We stack years of orbits into one full-orbit view and one zoomed-in transit view.
                </p>
              </div>

              <div className="border border-white/10 bg-[#030406] p-3">
                <svg viewBox="0 0 320 96" className="w-full h-24 block" aria-hidden="true">
                  {/* Global top track */}
                  <text x="10" y="14" className="fill-[#F4EFE6]/50 font-mono text-[8.5px]">GLOBAL (2001)</text>
                  <path
                    d="M 10 24 L 22 36 L 34 24 L 150 24 L 160 44 L 170 24 L 286 24 L 298 36 L 310 24"
                    fill="none"
                    stroke="#F4EFE6"
                    strokeOpacity="0.65"
                    strokeWidth="1.35"
                  />
                  <rect x="142" y="18" width="36" height="30" fill="none" stroke="#22D3EE" strokeWidth="1" strokeDasharray="2 2" />
                  {/* Zoom guide lines */}
                  <line x1="142" y1="48" x2="70" y2="60" stroke="#22D3EE" strokeOpacity="0.35" />
                  <line x1="178" y1="48" x2="250" y2="60" stroke="#22D3EE" strokeOpacity="0.35" />
                  {/* Local bottom zoomed U-profile */}
                  <text x="10" y="72" className="fill-[#22D3EE] font-mono text-[8.5px]">LOCAL (201)</text>
                  <path
                    d="M 70 64 L 122 64 C 130 64, 132 86, 146 86 L 174 86 C 188 86, 190 64, 198 64 L 250 64"
                    fill="none"
                    stroke="#22D3EE"
                    strokeWidth="1.9"
                  />
                </svg>
              </div>
            </article>
          </ParallaxLayer>

          {/* Card 3: Shape Beats Numbers */}
          <ParallaxLayer speed={-26} className="h-full">
            <article
              onMouseEnter={() => setActiveStoryStep(2)}
              className={`h-full border p-6 bg-[#0A0C12]/95 transition-colors flex flex-col justify-between ${
                activeStoryStep === 2 ? 'border-[#F43F5E]/55' : 'border-white/10'
              }`}
            >
              <div>
                <div className="flex items-center justify-between text-xs font-mono text-[#F4EFE6]/45 mb-4">
                  <span>03</span>
                  <span className="text-[#F43F5E] border border-[#F43F5E]/30 bg-[#F43F5E]/8 px-2 py-0.5 text-[10px]">
                    CNN vs. Baseline
                  </span>
                </div>

                <h3 className="font-display text-lg font-semibold text-[#F4EFE6] mb-2">
                  Shape Beats Numbers
                </h3>
                <p className="text-sm text-[#F4EFE6]/70 leading-relaxed mb-6">
                  Simple stats get fooled by twin stars. Our 1D CNN sees the U-shape vs. V-shape
                  directly.
                </p>
              </div>

              <div className="border border-white/10 bg-[#030406] p-3">
                <svg viewBox="0 0 320 96" className="w-full h-24 block" aria-hidden="true">
                  {/* U-shape planet (left) */}
                  <path
                    d="M 18 24 L 46 24 C 52 24, 54 70, 64 70 L 96 70 C 106 70, 108 24, 114 24 L 142 24"
                    fill="none"
                    stroke="#22D3EE"
                    strokeWidth="1.9"
                  />
                  <text x="80" y="88" textAnchor="middle" className="fill-[#22D3EE] font-mono text-[9px]">
                    U-Shape · Planet (PC)
                  </text>

                  <line x1="160" y1="12" x2="160" y2="86" stroke="rgba(244,239,230,0.12)" />

                  {/* V-shape grazing binary (right) */}
                  <path
                    d="M 178 24 L 204 24 L 240 72 L 276 24 L 302 24"
                    fill="none"
                    stroke="#F43F5E"
                    strokeWidth="1.9"
                  />
                  <text x="240" y="88" textAnchor="middle" className="fill-[#F43F5E] font-mono text-[9px]">
                    V-Shape · Binary (AFP)
                  </text>
                </svg>
              </div>
            </article>
          </ParallaxLayer>
        </div>

        {/* Bottom CTA Strip into Observatory */}
        <ParallaxLayer speed={-10} className="mt-12">
          <div className="border border-white/10 bg-[#0A0C12]/95 p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div>
              <h3 className="font-display text-xl font-semibold text-[#F4EFE6]">
                Ready to vet real Kepler targets or sculpt synthetic transits?
              </h3>
              <p className="text-sm text-[#F4EFE6]/60 mt-1">
                Open the 4-tab Observatory Workspace to inspect 2,001-bin photometry, sonify light
                curves, explore the 8-planet Kepler-90 orrery, and audit star-grouped ROC-AUC curves.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onEnterObservatory('kepler-90i', 'vetter')}
              className="inline-flex items-center gap-2 px-5 py-3 text-xs font-semibold tracking-wide bg-[#F4EFE6] text-[#030406] hover:bg-[#22D3EE] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Enter Observatory</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </ParallaxLayer>
      </section>
    </div>
  );
};
