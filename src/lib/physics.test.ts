import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURATED_TARGETS,
  GLOBAL_BINS,
  LOCAL_BINS,
  KEPLER_90_PLANETS,
  computeMedian,
  evaluateCleanTransit,
  generatePipelineSeries,
  generateTwoViewLightCurve,
  runDemoInference,
} from './physics';

test('AstroNet two-view generator produces exact 2001 global and 201 local bins normalized to median ~0 and min -1', () => {
  const { global_view, local_view } = generateTwoViewLightCurve({
    tce_period: 14.45,
    tce_duration: 2.71,
    depth_ppm: 215,
    impact_parameter: 0.25,
    secondary_eclipse: 0,
    photon_noise: 0.05,
    archetype: 'planet',
    seed: 42,
  });

  assert.equal(global_view.length, GLOBAL_BINS);
  assert.equal(local_view.length, LOCAL_BINS);

  assert.ok(Math.abs(computeMedian(global_view)) < 0.02, 'Global median should be near 0');
  assert.ok(Math.abs(computeMedian(local_view)) < 0.02, 'Local median should be near 0');

  const minLocal = Math.min(...local_view);
  assert.ok(Math.abs(minLocal + 1.0) < 0.001, `Local minimum should be -1.0, got ${minLocal}`);
});

test('Impact parameter b morphs transit curve from flat-bottomed U-shape to sharp V-shape', () => {
  const baseParams = {
    tce_period: 10,
    tce_duration: 4,
    depth_ppm: 2500,
    secondary_eclipse: 0,
    photon_noise: 0,
    archetype: 'planet' as const,
  };

  // Evaluate at 50% of half-duration (where U-shape stays deep and V-shape drops significantly)
  const durationPhase = baseParams.tce_duration / (baseParams.tce_period * 24);
  const offsetPhase = durationPhase * 0.25;

  const uDepthCenter = evaluateCleanTransit(0, { ...baseParams, impact_parameter: 0.15 });
  const uDepthMid = evaluateCleanTransit(offsetPhase, { ...baseParams, impact_parameter: 0.15 });

  const vDepthCenter = evaluateCleanTransit(0, { ...baseParams, impact_parameter: 0.95 });
  const vDepthMid = evaluateCleanTransit(offsetPhase, { ...baseParams, impact_parameter: 0.95 });

  const uFlatRatio = uDepthMid / uDepthCenter;
  const vFlatRatio = vDepthMid / vDepthCenter;

  assert.ok(uFlatRatio > 0.85, `Low-b transit should stay flat-bottomed (>0.85), got ${uFlatRatio}`);
  assert.ok(vFlatRatio < 0.62, `High-b grazing transit should be V-shaped (<0.62), got ${vFlatRatio}`);
});

test('Two-View 1D CNN correctly vets curated planets, eclipsing binaries, and NTP glitches while Baseline is fooled by binaries', () => {
  const kepler90i = CURATED_TARGETS.find((t) => t.id === 'kepler-90i')!;
  const kepler22b = CURATED_TARGETS.find((t) => t.id === 'kepler-22b')!;
  const ebGrazing = CURATED_TARGETS.find((t) => t.id === 'eb-grazing')!;
  const ntpGlitch = CURATED_TARGETS.find((t) => t.id === 'ntp-glitch')!;

  const res90i = runDemoInference({
    global_view: kepler90i.global_view,
    local_view: kepler90i.local_view,
    tce_period: kepler90i.tce_period,
    tce_duration: kepler90i.tce_duration,
    depth: kepler90i.depth_ppm,
  });
  assert.equal(res90i.verdict, 'PLANET CANDIDATE');
  assert.ok(res90i.cnn_prob > 0.75, `Kepler-90i CNN prob should be >0.75, got ${res90i.cnn_prob}`);
  assert.equal(res90i.saliency_local.length, LOCAL_BINS);
  assert.equal(res90i.saliency_global.length, GLOBAL_BINS);

  const res22b = runDemoInference({
    global_view: kepler22b.global_view,
    local_view: kepler22b.local_view,
    tce_period: kepler22b.tce_period,
    tce_duration: kepler22b.tce_duration,
    depth: kepler22b.depth_ppm,
  });
  assert.equal(res22b.verdict, 'PLANET CANDIDATE');
  assert.ok(res22b.cnn_prob > 0.85);

  const resEb = runDemoInference({
    global_view: ebGrazing.global_view,
    local_view: ebGrazing.local_view,
    tce_period: ebGrazing.tce_period,
    tce_duration: ebGrazing.tce_duration,
    depth: ebGrazing.depth_ppm,
  });
  assert.equal(resEb.verdict, 'ASTROPHYSICAL FALSE POSITIVE');
  assert.equal(resEb.secondary_detected, true);
  assert.ok(resEb.cnn_prob < 0.25, `EB CNN prob should be <0.25, got ${resEb.cnn_prob}`);
  assert.ok(resEb.baseline_prob > 0.65, `Tabular baseline should be fooled (>0.65), got ${resEb.baseline_prob}`);

  const resNtp = runDemoInference({
    global_view: ntpGlitch.global_view,
    local_view: ntpGlitch.local_view,
    tce_period: ntpGlitch.tce_period,
    tce_duration: ntpGlitch.tce_duration,
    depth: ntpGlitch.depth_ppm,
  });
  assert.equal(resNtp.verdict, 'NON-TRANSITING PHENOMENON');
  assert.ok(resNtp.cnn_prob < 0.25);
});

test('Kepler-90 catalog contains all 8 planets in ascending period order with Kepler-90i highlighted', () => {
  assert.equal(KEPLER_90_PLANETS.length, 8);
  assert.deepEqual(
    KEPLER_90_PLANETS.map((p) => p.letter),
    ['b', 'c', 'i', 'd', 'e', 'f', 'g', 'h']
  );
  for (let i = 1; i < KEPLER_90_PLANETS.length; i++) {
    assert.ok(KEPLER_90_PLANETS[i].period_days > KEPLER_90_PLANETS[i - 1].period_days);
  }
  const p90i = KEPLER_90_PLANETS.find((p) => p.letter === 'i');
  assert.equal(p90i?.highlight, true);
});

test('Pipeline transit-masked flattening removes stellar variability while preserving transit depth', () => {
  const series = generatePipelineSeries();
  assert.equal(series.time_days.length, series.raw_flux.length);
  assert.equal(series.time_days.length, series.flattened_flux.length);

  const rawRange = Math.max(...series.raw_flux) - Math.min(...series.raw_flux);
  const flatRange = Math.max(...series.flattened_flux) - Math.min(...series.flattened_flux);

  assert.ok(rawRange > flatRange * 2.0, 'Flattened flux should dramatically reduce baseline drift range');
  assert.ok(Math.min(...series.flattened_flux) < 0.994, 'Flattened flux must preserve periodic transit dips');
});
