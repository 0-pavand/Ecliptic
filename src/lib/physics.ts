/**
 * ECLIPTIC Photometry Physics & AstroNet Two-View 1D CNN Simulation Engine
 *
 * Implements limb-darkened exoplanet transit modeling, grazing/eclipsing binary
 * morphology (U-shape -> V-shape + secondary eclipse), instrumental momentum-dump
 * glitches (NTP), AstroNet Global (2001) + Local (201) phase-folded binning &
 * Median-0 / Min--1 normalization, and dual-model (CNN vs. Tabular Baseline)
 * vetting predictions with per-bin saliency attribution.
 */

export type ClassificationLabel = 'PC' | 'AFP' | 'NTP';

export type VerdictText =
  | 'PLANET CANDIDATE'
  | 'ASTROPHYSICAL FALSE POSITIVE'
  | 'NON-TRANSITING PHENOMENON';

export type TargetArchetype = 'planet' | 'binary' | 'noise';

export interface TransitParams {
  tce_period: number; // Orbital period in days (0.8 - 350)
  tce_duration: number; // Transit duration in hours (0.8 - 18)
  depth_ppm: number; // Primary transit depth in ppm (80 - 25000)
  impact_parameter: number; // b in [0, 1.05]: 0 = equatorial U-shape, >0.82 = grazing V-shape
  secondary_eclipse: number; // Relative secondary depth at phase +-0.5 in [0, 0.7]
  photon_noise: number; // Relative noise amplitude in [0.01, 0.35]
  archetype: TargetArchetype;
  seed?: number;
}

export interface KeplerTarget {
  id: string;
  kepid: number;
  tce_plnt_num?: number;
  name: string;
  subtitle: string;
  label: ClassificationLabel;
  tce_period: number;
  tce_duration: number;
  depth_ppm: number;
  raw_depth_ppm?: number;
  stellar_radius_solar: number;
  stellar_teff_k: number;
  snr: number;
  params: TransitParams;
  global_view: number[]; // Length 2001
  local_view: number[]; // Length 201
  precomputed_cnn_prob?: number;
  precomputed_baseline_prob?: number;
  is_real_dr24?: boolean;
  notes: string;
}

export interface PredictRequest {
  global_view: number[];
  local_view: number[];
  tce_period: number;
  tce_duration: number;
  depth: number; // depth in ppm
  precomputed_cnn_prob?: number;
  precomputed_baseline_prob?: number;
  expected_label?: ClassificationLabel;
}

export interface PredictResponse {
  cnn_prob: number;
  baseline_prob: number;
  verdict: VerdictText;
  label: ClassificationLabel;
  saliency_local: number[]; // Length 201, [0..1]
  saliency_global: number[]; // Length 2001, [0..1]
  rationale: string;
  morphology_score: number; // 0 = sharp V / glitch, 1 = crisp flat-bottomed U
  secondary_detected: boolean;
  secondary_depth_ratio: number;
  source: 'live' | 'demo';
  engine?: 'onnx-web' | 'fastapi' | 'demo-sim';
  logit?: number;
  inference_ms?: number;
  precomputed_cnn_prob?: number;
}

export interface RocPoint {
  fpr: number;
  tpr: number;
}

export interface PrPoint {
  recall: number;
  precision: number;
}

export interface FalsePositiveSpecimen {
  id: string;
  kepid: number;
  title: string;
  category: 'Grazing Binary (V-Shape)' | 'Detached Binary (Secondary Dip)' | 'Centroid Offset Blend' | 'Momentum Dump (NTP)';
  period_days: number;
  depth_ppm: number;
  cnn_prob: number;
  baseline_prob: number;
  local_curve: number[];
  note: string;
}

export interface ModelMetricsResponse {
  split_strategy: string;
  dataset: string;
  n_tces: number;
  n_unique_stars: number;
  cnn_roc_auc: number;
  baseline_roc_auc: number;
  cnn_pr_auc: number;
  baseline_pr_auc: number | null;
  cnn_roc: RocPoint[];
  baseline_roc: RocPoint[];
  cnn_pr: PrPoint[];
  baseline_pr: PrPoint[];
  confusion_matrix: {
    labels: ['PC', 'AFP', 'NTP'];
    matrix: number[][];
    title?: string;
    subtitle?: string;
  };
  false_positives: FalsePositiveSpecimen[];
  source: 'live' | 'demo';
  artifact_loaded?: boolean;
}

export interface Kepler90Planet {
  designation: string;
  letter: string;
  period_days: number;
  radius_earth: number;
  semi_major_au: number;
  orbit_radius_3d: number;
  depth_ppm: number;
  duration_hrs: number;
  discovered_by: string;
  highlight?: boolean;
  color: string;
  description: string;
}

export const GLOBAL_BINS = 2001;
export const LOCAL_BINS = 201;

/** Deterministic Mulberry32 PRNG */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianNoise(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

/**
 * Evaluate idealized normalized transit attenuation deltaF in [0, 1] at orbital phase in [-0.5, 0.5].
 * Uses an analytic limb-darkened chord overlap approximation parameterized by impact parameter b:
 * - Low b (0.0 - 0.5): crisp ingress/egress with flat limb-darkened U-bottom.
 * - High b (0.80 - 1.05): grazing chord producing a sharp V-shaped cusp.
 */
export function evaluateCleanTransit(phase: number, params: TransitParams): number {
  // Wrap phase to [-0.5, 0.5]
  let p = ((phase + 0.5) % 1 + 1) % 1 - 0.5;

  const durationPhase = Math.min(0.28, Math.max(0.004, params.tce_duration / (params.tce_period * 24)));
  const halfDur = durationPhase * 0.5;

  if (params.archetype === 'noise') {
    // Instrumental momentum-dump / thermal ramp / step glitch near phase 0
    const u = p / halfDur;
    if (Math.abs(u) > 3.5) {
      // Low-frequency baseline drift
      return 0.08 * Math.sin(p * Math.PI * 6);
    }
    // Sharp asymmetric downward spike followed by exponential recovery overshoot
    const spike = u >= -0.35 && u <= 0.15
      ? Math.exp(-Math.pow((u + 0.08) / 0.14, 2))
      : 0;
    const ramp = u > 0.15
      ? -0.32 * Math.exp(-(u - 0.15) * 1.3) + 0.18 * Math.exp(-(u - 0.15) * 0.45)
      : 0.12 * Math.exp(-Math.pow((u + 0.85) / 0.5, 2));
    return Math.max(-0.4, Math.min(1.0, spike * 0.95 + ramp));
  }

  // Primary transit at phase = 0
  const b = Math.max(0, Math.min(1.05, params.impact_parameter));
  let primaryAtten = 0;

  if (Math.abs(p) < halfDur) {
    const x = Math.abs(p) / halfDur; // 0 at center, 1 at contact points
    // Smoothness / steepness controlled by impact parameter b:
    // At b=0.1 -> flat bottom (power ~ 6-8), at b=0.9 -> sharp V-shape (power ~ 1.15)
    const vFactor = Math.max(0, Math.min(1, (b - 0.45) / 0.55));
    const uPower = 7.5 * (1 - vFactor) + 1.12 * vFactor;

    // Quadratic limb darkening (u1=0.42, u2=0.22 for G-type star)
    const chord = Math.sqrt(Math.max(0, 1 - x * x));
    const rProjected = Math.min(1, Math.sqrt(b * b + (1 - b * b) * x * x));
    const mu = Math.sqrt(Math.max(0, 1 - rProjected * rProjected));
    const limbProfile = 1 - 0.36 * (1 - mu) - 0.18 * (1 - mu) * (1 - mu);

    const boxProfile = Math.max(0, 1 - Math.pow(x, uPower));
    const vShape = Math.max(0, 1 - Math.pow(x, 1.08));

    // Blend limb-darkened U-box and sharp grazing V-profile
    const rawShape = (1 - vFactor) * (boxProfile * (0.78 + 0.22 * limbProfile) * Math.min(1, chord * 2.8))
      + vFactor * vShape;
    primaryAtten = Math.max(0, Math.min(1, rawShape));
  }

  // Secondary eclipse at phase = +-0.5 (for eclipsing binaries)
  let secondaryAtten = 0;
  if (params.secondary_eclipse > 0.005) {
    const distFromHalf = 0.5 - Math.abs(p);
    const secHalfDur = halfDur * 0.94;
    if (distFromHalf < secHalfDur) {
      const xs = distFromHalf / secHalfDur;
      const secShape = Math.max(0, 1 - Math.pow(xs, 1.35));
      secondaryAtten = params.secondary_eclipse * secShape;
    }
  }

  // Subtle ellipsoidal variation for close eclipsing binaries
  const ellipsoidal = params.archetype === 'binary' && params.secondary_eclipse > 0.08
    ? 0.045 * (1 - Math.cos(4 * Math.PI * p)) * 0.5
    : 0;

  return Math.min(1.15, primaryAtten + secondaryAtten + ellipsoidal);
}

/** Compute exact median of an array */
export function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) * 0.5
    : sorted[mid];
}

/**
 * Normalize flux vector to AstroNet convention:
 * median = 0.0, minimum transit depth = -1.0
 */
export function normalizeAstroNetView(rawFlux: number[]): number[] {
  const med = computeMedian(rawFlux);
  const shifted = rawFlux.map((v) => v - med);
  let minVal = 0;
  for (let i = 0; i < shifted.length; i++) {
    if (shifted[i] < minVal) minVal = shifted[i];
  }
  const scale = Math.abs(minVal) > 1e-6 ? Math.abs(minVal) : 1;
  return shifted.map((v) => Number((v / scale).toFixed(5)));
}

/**
 * Generate the AstroNet Two-View representation:
 * - global_view: 2001 bins spanning full orbit phase [-0.5, +0.5]
 * - local_view:  201 bins spanning [-4 * duration, +4 * duration] around transit center
 */
export function generateTwoViewLightCurve(params: TransitParams): {
  global_view: number[];
  local_view: number[];
} {
  const seed = params.seed ?? Math.round(
    params.tce_period * 137 +
    params.tce_duration * 97 +
    params.depth_ppm * 3 +
    params.impact_parameter * 1000 +
    params.secondary_eclipse * 500
  );
  const rngGlobal = createRng(seed);
  const rngLocal = createRng(seed ^ 0x9e3779b9);

  // Depth-dependent realistic SNR scaling (fainter transits like Kepler-90i have higher relative scatter)
  const depthFactor = Math.min(1.8, Math.max(0.35, Math.sqrt(450 / Math.max(80, params.depth_ppm))));
  const effectiveNoise = params.photon_noise * (0.65 + 0.35 * depthFactor);

  const rawGlobal: number[] = new Array(GLOBAL_BINS);
  for (let i = 0; i < GLOBAL_BINS; i++) {
    const phase = -0.5 + i / (GLOBAL_BINS - 1);
    const atten = evaluateCleanTransit(phase, params);
    const noise = gaussianNoise(rngGlobal) * effectiveNoise * 0.62;
    rawGlobal[i] = 1.0 - atten + noise;
  }

  const durationPhase = Math.min(0.28, Math.max(0.004, params.tce_duration / (params.tce_period * 24)));
  const localSpan = Math.min(0.48, durationPhase * 4); // +-4 durations

  const rawLocal: number[] = new Array(LOCAL_BINS);
  for (let i = 0; i < LOCAL_BINS; i++) {
    const frac = -1 + (2 * i) / (LOCAL_BINS - 1); // [-1, 1]
    const phase = frac * localSpan;
    const atten = evaluateCleanTransit(phase, params);
    const noise = gaussianNoise(rngLocal) * effectiveNoise * 0.55;
    rawLocal[i] = 1.0 - atten + noise;
  }

  return {
    global_view: normalizeAstroNetView(rawGlobal),
    local_view: normalizeAstroNetView(rawLocal),
  };
}

/**
 * Analyze local + global views to extract morphological features, simulate the
 * AstroNet Two-View 1D CNN vs. HistGradientBoosting Baseline duel, and generate
 * per-bin saliency maps.
 */
export function runDemoInference(req: PredictRequest): PredictResponse {
  const { global_view, local_view, tce_period, tce_duration, depth } = req;
  const nLocal = local_view.length;
  const nGlobal = global_view.length;
  const midL = Math.floor(nLocal / 2);

  // 1. Measure transit center depth & wing asymmetry (catches NTP glitches)
  const coreSlice = local_view.slice(midL - 4, midL + 5);
  const coreMin = Math.min(...coreSlice);
  const coreMean = coreSlice.reduce((s, v) => s + v, 0) / Math.max(1, coreSlice.length);

  // Measure left/right symmetry across inner transit window
  let asymSum = 0;
  let asymCount = 0;
  for (let k = 1; k <= 26 && midL - k >= 0 && midL + k < nLocal; k++) {
    asymSum += Math.abs(local_view[midL - k] - local_view[midL + k]);
    asymCount++;
  }
  const asymmetry = asymCount > 0 ? asymSum / asymCount : 0;

  // Measure out-of-transit scatter & positive overshoot (momentum dumps bounce above 0)
  const ootLeft = local_view.slice(0, 35);
  const ootRight = local_view.slice(nLocal - 35);
  const ootAll = [...ootLeft, ...ootRight];
  const ootStd = Math.sqrt(
    ootAll.reduce((s, v) => s + v * v, 0) / Math.max(1, ootAll.length)
  );
  const maxOvershoot = Math.max(...local_view.slice(midL - 30, midL + 31));

  // 2. Measure U-shape flatness vs. V-shape sharpness inside the transit chord
  // Local view spans +-4 durations => transit itself is roughly [-0.5, +0.5] duration => ~25 bins wide (midL +- 12)
  const halfTransitBins = Math.max(6, Math.round(nLocal / 16));
  const innerQuarter = Math.max(2, Math.round(halfTransitBins * 0.42));
  const shoulderIdx = Math.max(4, Math.round(halfTransitBins * 0.72));

  const centerDepth = Math.abs(
    local_view.slice(midL - 2, midL + 3).reduce((s, v) => s + v, 0) / 5
  );
  const midFlatLeft = Math.abs(local_view[midL - innerQuarter] ?? 0);
  const midFlatRight = Math.abs(local_view[midL + innerQuarter] ?? 0);
  const midFlatRatio = centerDepth > 0.05 ? ((midFlatLeft + midFlatRight) * 0.5) / centerDepth : 0;

  const shoulderLeft = Math.abs(local_view[midL - shoulderIdx] ?? 0);
  const shoulderRight = Math.abs(local_view[midL + shoulderIdx] ?? 0);
  const shoulderRatio = centerDepth > 0.05 ? ((shoulderLeft + shoulderRight) * 0.5) / centerDepth : 0;

  // U-shape keeps high depth (~0.82-0.98) at 42% of half-duration; V-shape drops linearly (~0.52-0.66)
  const uFlatness = Math.max(0, Math.min(1, (midFlatRatio - 0.56) / 0.34));
  const ingressSteepness = Math.max(0, Math.min(1, (shoulderRatio - 0.30) / 0.45));
  const morphologyScore = Math.max(0, Math.min(1, 0.72 * uFlatness + 0.28 * ingressSteepness));

  // 3. Detect secondary eclipse near phase +-0.5 in Global View (edges of 2001-bin array)
  const edgeWidth = Math.max(12, Math.round(nGlobal * 0.025));
  const edgeSlice = [
    ...global_view.slice(0, edgeWidth),
    ...global_view.slice(nGlobal - edgeWidth),
  ];
  const edgeSorted = [...edgeSlice].sort((a, b) => a - b);
  // Take average of deepest 8 bins near +-0.5 to resist single-bin photon noise spikes
  const secSamples = edgeSorted.slice(0, 8);
  const secondaryDip = Math.abs(
    Math.min(0, secSamples.reduce((s, v) => s + v, 0) / Math.max(1, secSamples.length))
  );
  // Estimate noise floor from quiet mid-orbit regions (phase -0.32..-0.18 and +0.18..+0.32)
  const quietSlice = [
    ...global_view.slice(Math.round(nGlobal * 0.18), Math.round(nGlobal * 0.32)),
    ...global_view.slice(Math.round(nGlobal * 0.68), Math.round(nGlobal * 0.82)),
  ];
  const quietStd = Math.sqrt(
    quietSlice.reduce((s, v) => s + v * v, 0) / Math.max(1, quietSlice.length)
  );
  const secondarySnr = secondaryDip / Math.max(0.03, quietStd);
  const secondaryDetected = secondaryDip > 0.11 && secondarySnr > 2.35;

  // 4. Detect NTP (non-transiting instrumental noise / asymmetric glitch / very weak SNR)
  const isNtpArtifact =
    (asymmetry > 0.20 && maxOvershoot > 0.18) ||
    (maxOvershoot > 0.26 && Math.abs(coreMean) < 0.68) ||
    (ootStd > 0.36 && Math.abs(coreMin) < 0.95);

  // 5. Compute Two-View 1D CNN Probability
  let cnnLogit = 1.65;
  // Reward U-shape flatness, penalize V-shape
  cnnLogit += (morphologyScore - 0.45) * 4.4;
  // Heavily penalize secondary eclipse at phase +-0.5
  if (secondaryDetected) {
    cnnLogit -= 3.8 + secondaryDip * 5.2;
  } else if (secondaryDip > 0.08 && secondarySnr > 1.8) {
    cnnLogit -= 1.2;
  }
  // Penalize high asymmetry / overshoot (NTP)
  if (isNtpArtifact) {
    cnnLogit -= 4.8 + asymmetry * 3.0;
  } else {
    cnnLogit -= Math.max(0, asymmetry - 0.12) * 3.5;
  }
  // Very deep eclipses (> 20,000 ppm) strongly suggest stellar companion (eclipsing binary)
  if (depth > 18000) {
    cnnLogit -= ((depth - 18000) / 10000) * 1.9;
  }
  // Slight penalty for extreme photon noise lowering confidence
  cnnLogit -= Math.max(0, ootStd - 0.22) * 2.4;

  const cnnProb = Number((1 / (1 + Math.exp(-cnnLogit))).toFixed(4));

  // 6. Compute Tabular HistGradientBoosting Baseline Probability (ONLY sees period, duration, depth!)
  // Crucially, it CANNOT see U vs V shape, secondary eclipses, or asymmetric instrumental glitches.
  let baseLogit = 0.25;
  // Reasonable planet-like period (1 - 300d)
  if (tce_period >= 1.2 && tce_period <= 320) baseLogit += 0.85;
  else baseLogit -= 0.7;
  // Reasonable transit duration (1.2 - 14 hrs)
  if (tce_duration >= 1.2 && tce_duration <= 14.5) baseLogit += 0.75;
  else baseLogit -= 0.6;
  // Planet-like depth range (100 - 14,000 ppm) looks very plausible to a tabular model!
  if (depth >= 120 && depth <= 9500) baseLogit += 1.05;
  else if (depth > 9500 && depth <= 18000) baseLogit += 0.15;
  else if (depth > 18000) baseLogit -= 1.4;
  else baseLogit -= 0.5;
  // Duty cycle sanity (duration / period)
  const dutyCycle = tce_duration / (tce_period * 24);
  if (dutyCycle > 0.12) baseLogit -= 1.3;
  // Notice: Kepler-90i has a shallow 210 ppm depth that tabular models often under-score slightly
  if (depth < 300) baseLogit -= 0.55;

  const baselineProb = Number(Math.max(0.04, Math.min(0.95, 1 / (1 + Math.exp(-baseLogit)))).toFixed(4));

  // 7. Determine Verdict & Human-Readable Astrophysical Rationale
  let label: ClassificationLabel;
  let verdict: VerdictText;
  let rationale: string;

  if (isNtpArtifact && !secondaryDetected) {
    label = 'NTP';
    verdict = 'NON-TRANSITING PHENOMENON';
    rationale =
      'Asymmetric flux discontinuity with post-event recovery overshoot detected near phase 0; consistent with a spacecraft momentum dump or thermal ramp rather than a periodic occultation.';
  } else if (cnnProb >= 0.58) {
    label = 'PC';
    verdict = 'PLANET CANDIDATE';
    if (morphologyScore >= 0.62) {
      rationale =
        'Flat-bottomed U-shaped ingress and egress with symmetric limb-darkened floor and zero secondary eclipse at phase ±0.5.';
    } else {
      rationale =
        'Symmetric periodic occultation with no secondary eclipse at phase ±0.5; mild limb curvature consistent with a mid-impact planetary transit.';
    }
  } else {
    label = 'AFP';
    verdict = 'ASTROPHYSICAL FALSE POSITIVE';
    if (secondaryDetected && morphologyScore < 0.45) {
      rationale = `V-shaped grazing primary dip combined with a ${(secondaryDip * 100).toFixed(0)}% secondary eclipse at phase ±0.5; strong eclipsing binary signature.`;
    } else if (secondaryDetected) {
      rationale = `Secondary eclipse (${(secondaryDip * 100).toFixed(0)}% of primary depth) detected at orbital phase ±0.5, indicating a luminous stellar companion.`;
    } else if (morphologyScore < 0.45) {
      rationale =
        'Sharp V-shaped grazing transit profile with high impact parameter (b > 0.8) and no flat bottom, typical of a grazing eclipsing binary or diluted background blend.';
    } else {
      rationale =
        'Transit depth and ingress morphology deviate from a clean planetary occultation; elevated false-positive likelihood from stellar companion or centroid blend.';
    }
  }

  // 8. Compute 1D CNN Saliency Heat-Ribbons (Local 201 & Global 2001)
  const saliencyLocal: number[] = new Array(nLocal).fill(0);
  for (let i = 0; i < nLocal; i++) {
    const distFromCenter = Math.abs(i - midL);
    let sal = 0.05;
    if (label === 'PC') {
      // Highlights crisp ingress/egress shoulders and flat transit floor
      const shoulderPeak =
        Math.exp(-Math.pow((distFromCenter - halfTransitBins * 0.78) / 4.2, 2)) * 0.92;
      const floorSupport =
        Math.exp(-Math.pow(distFromCenter / (halfTransitBins * 0.65), 2)) * 0.65;
      sal = Math.max(shoulderPeak, floorSupport);
    } else if (label === 'AFP') {
      // Highlights sharp V-cusp center and steep grazing flanks
      const cuspPeak = Math.exp(-Math.pow(distFromCenter / 4.5, 2)) * 0.98;
      const flankWeight = Math.exp(-Math.pow((distFromCenter - halfTransitBins * 0.45) / 5.0, 2)) * 0.62;
      sal = Math.max(cuspPeak, flankWeight);
    } else {
      // NTP highlights asymmetric spike + post-event recovery overshoot
      const offsetCenter = i - (midL + 4);
      const glitchPeak = Math.exp(-Math.pow(offsetCenter / 9.0, 2)) * 0.95;
      const reboundPeak = Math.exp(-Math.pow((i - (midL + 18)) / 7.5, 2)) * 0.72;
      sal = Math.max(glitchPeak, reboundPeak);
    }
    // Modulate slightly by local flux gradient magnitude
    const grad = i > 0 && i < nLocal - 1 ? Math.abs(local_view[i + 1] - local_view[i - 1]) : 0;
    saliencyLocal[i] = Number(Math.min(1, Math.max(0.04, sal + grad * 0.25)).toFixed(4));
  }

  const saliencyGlobal: number[] = new Array(nGlobal).fill(0);
  const midG = Math.floor(nGlobal / 2);
  for (let i = 0; i < nGlobal; i++) {
    const distCenter = Math.abs(i - midG);
    const distEdge = Math.min(i, nGlobal - 1 - i);
    const primarySal = Math.exp(-Math.pow(distCenter / 38, 2)) * 0.88;
    const secondarySal = secondaryDetected
      ? Math.exp(-Math.pow(distEdge / 42, 2)) * 0.98
      : Math.exp(-Math.pow(distEdge / 26, 2)) * 0.22;
    saliencyGlobal[i] = Number(Math.min(1, Math.max(0.03, Math.max(primarySal, secondarySal))).toFixed(4));
  }

  return {
    cnn_prob: cnnProb,
    baseline_prob: baselineProb,
    verdict,
    label,
    saliency_local: saliencyLocal,
    saliency_global: saliencyGlobal,
    rationale,
    morphology_score: Number(morphologyScore.toFixed(3)),
    secondary_detected: secondaryDetected,
    secondary_depth_ratio: Number(secondaryDip.toFixed(3)),
    source: 'demo',
  };
}

/** Build a full KeplerTarget record from parameters */
function buildTarget(config: Omit<KeplerTarget, 'global_view' | 'local_view'>): KeplerTarget {
  const { global_view, local_view } = generateTwoViewLightCurve(config.params);
  return {
    ...config,
    global_view,
    local_view,
  };
}

/** Curated NASA Kepler Q1–Q17 DR24 archive targets */
export const CURATED_TARGETS: KeplerTarget[] = [
  buildTarget({
    id: 'kepler-90i',
    kepid: 11442793,
    name: 'Kepler-90i',
    subtitle: 'KIC 11442793 · 8th Planet Discovery',
    label: 'PC',
    tce_period: 14.4491,
    tce_duration: 2.71,
    depth_ppm: 215,
    stellar_radius_solar: 1.2,
    stellar_teff_k: 6080,
    snr: 9.4,
    params: {
      tce_period: 14.4491,
      tce_duration: 2.71,
      depth_ppm: 215,
      impact_parameter: 0.26,
      secondary_eclipse: 0,
      photon_noise: 0.11,
      archetype: 'planet',
      seed: 11442793,
    },
    notes:
      'Super-Earth (1.32 R⊕) discovered via AstroNet neural vetting inside the compact 8-planet Kepler-90 system. Low SNR (~9.4) but unmistakable flat-bottomed U-profile.',
  }),
  buildTarget({
    id: 'kepler-22b',
    kepid: 10593626,
    name: 'Kepler-22b',
    subtitle: 'KIC 10593626 · Habitable-Zone Super-Earth',
    label: 'PC',
    tce_period: 289.8623,
    tce_duration: 7.41,
    depth_ppm: 492,
    stellar_radius_solar: 0.979,
    stellar_teff_k: 5518,
    snr: 18.6,
    params: {
      tce_period: 289.8623,
      tce_duration: 7.41,
      depth_ppm: 492,
      impact_parameter: 0.18,
      secondary_eclipse: 0,
      photon_noise: 0.065,
      archetype: 'planet',
      seed: 10593626,
    },
    notes:
      'First confirmed habitable-zone planet around a Sun-like G-type star. Crisp limb-darkened ingress/egress with wide flat bottom and clean baseline.',
  }),
  buildTarget({
    id: 'kepler-8b',
    kepid: 6922244,
    name: 'Kepler-8b',
    subtitle: 'KIC 6922244 · Inflated Hot Jupiter',
    label: 'PC',
    tce_period: 3.5225,
    tce_duration: 3.19,
    depth_ppm: 9420,
    stellar_radius_solar: 1.486,
    stellar_teff_k: 6213,
    snr: 142.0,
    params: {
      tce_period: 3.5225,
      tce_duration: 3.19,
      depth_ppm: 9420,
      impact_parameter: 0.34,
      secondary_eclipse: 0,
      photon_noise: 0.03,
      archetype: 'planet',
      seed: 6922244,
    },
    notes:
      'High-SNR inflated gas giant (1.42 RJ) orbiting an F-type host star. Textbook high-precision U-shaped transit curve.',
  }),
  buildTarget({
    id: 'eb-grazing',
    kepid: 8410637,
    name: 'KIC 8410637 (EB)',
    subtitle: 'Grazing Eclipsing Binary · AFP',
    label: 'AFP',
    tce_period: 6.4182,
    tce_duration: 3.65,
    depth_ppm: 4820,
    stellar_radius_solar: 1.34,
    stellar_teff_k: 5890,
    snr: 61.2,
    params: {
      tce_period: 6.4182,
      tce_duration: 3.65,
      depth_ppm: 4820,
      impact_parameter: 0.92,
      secondary_eclipse: 0.34,
      photon_noise: 0.045,
      archetype: 'binary',
      seed: 8410637,
    },
    notes:
      'Period, duration, and depth mimic a Saturn-sized planet—fooling tabular baselines—yet the local V-shape cusp and global phase ±0.5 secondary eclipse expose a binary star.',
  }),
  buildTarget({
    id: 'eb-detached',
    kepid: 10206340,
    name: 'KIC 10206340 (EB)',
    subtitle: 'Detached Binary + Secondary Dip · AFP',
    label: 'AFP',
    tce_period: 4.5643,
    tce_duration: 4.12,
    depth_ppm: 7650,
    stellar_radius_solar: 1.15,
    stellar_teff_k: 5720,
    snr: 84.5,
    params: {
      tce_period: 4.5643,
      tce_duration: 4.12,
      depth_ppm: 7650,
      impact_parameter: 0.84,
      secondary_eclipse: 0.52,
      photon_noise: 0.04,
      archetype: 'binary',
      seed: 10206340,
    },
    notes:
      'Classic detached eclipsing binary with a prominent 52%-depth secondary occultation at phase ±0.5 captured by the 2,001-bin Global View branch.',
  }),
  buildTarget({
    id: 'ntp-glitch',
    kepid: 7512982,
    name: 'KIC 7512982 (Glitch)',
    subtitle: 'Momentum Dump Artifact · NTP',
    label: 'NTP',
    tce_period: 9.812,
    tce_duration: 2.35,
    depth_ppm: 640,
    stellar_radius_solar: 1.02,
    stellar_teff_k: 5640,
    snr: 11.8,
    params: {
      tce_period: 9.812,
      tce_duration: 2.35,
      depth_ppm: 640,
      impact_parameter: 0.5,
      secondary_eclipse: 0,
      photon_noise: 0.14,
      archetype: 'noise',
      seed: 7512982,
    },
    notes:
      'Non-transiting instrumental artifact triggered by Kepler reaction-wheel desaturation and thermal ramp recovery. Summary stats look planet-like, but the asymmetric recovery tail exposes noise.',
  }),
];

/** Kepler-90 8-Planet System Catalog (KIC 11442793) */
export const KEPLER_90_PLANETS: Kepler90Planet[] = [
  {
    designation: 'Kepler-90b',
    letter: 'b',
    period_days: 7.008,
    radius_earth: 1.31,
    semi_major_au: 0.074,
    orbit_radius_3d: 2.15,
    depth_ppm: 185,
    duration_hrs: 2.38,
    discovered_by: 'Kepler Science Team (2013)',
    color: '#94A3B8',
    description: 'Innermost rocky super-Earth locked near a 5:4 orbital resonance with Kepler-90c.',
  },
  {
    designation: 'Kepler-90c',
    letter: 'c',
    period_days: 8.719,
    radius_earth: 1.19,
    semi_major_au: 0.089,
    orbit_radius_3d: 2.75,
    depth_ppm: 155,
    duration_hrs: 2.52,
    discovered_by: 'Kepler Science Team (2013)',
    color: '#A1A1AA',
    description: 'Compact terrestrial world orbiting every 8.72 days inside the hot inner system.',
  },
  {
    designation: 'Kepler-90i',
    letter: 'i',
    period_days: 14.449,
    radius_earth: 1.32,
    semi_major_au: 0.107,
    orbit_radius_3d: 3.45,
    depth_ppm: 215,
    duration_hrs: 2.71,
    discovered_by: 'AstroNet 1D CNN (Shallue & Vanderburg, 2018)',
    highlight: true,
    color: '#22D3EE',
    description:
      'The 8th planet making Kepler-90 tie our Solar System. Faint 215 ppm transit recovered by Two-View 1D CNN vetting.',
  },
  {
    designation: 'Kepler-90d',
    letter: 'd',
    period_days: 59.737,
    radius_earth: 2.88,
    semi_major_au: 0.32,
    orbit_radius_3d: 4.45,
    depth_ppm: 612,
    duration_hrs: 5.18,
    discovered_by: 'Kepler Science Team (2013)',
    color: '#CBD5E1',
    description: 'Mini-Neptune transitioning the system from inner rocky planets to volatile-rich sub-Neptunes.',
  },
  {
    designation: 'Kepler-90e',
    letter: 'e',
    period_days: 91.939,
    radius_earth: 2.67,
    semi_major_au: 0.42,
    orbit_radius_3d: 5.35,
    depth_ppm: 540,
    duration_hrs: 6.02,
    discovered_by: 'Kepler Science Team (2013)',
    color: '#93C5FD',
    description: 'Sub-Neptune in near-resonance with neighboring planets d and f.',
  },
  {
    designation: 'Kepler-90f',
    letter: 'f',
    period_days: 124.914,
    radius_earth: 2.89,
    semi_major_au: 0.48,
    orbit_radius_3d: 6.25,
    depth_ppm: 635,
    duration_hrs: 6.95,
    discovered_by: 'Kepler Science Team (2013)',
    color: '#7DD3FC',
    description: 'Temperate sub-Neptune completing an orbit every 124.9 days.',
  },
  {
    designation: 'Kepler-90g',
    letter: 'g',
    period_days: 210.607,
    radius_earth: 8.13,
    semi_major_au: 0.71,
    orbit_radius_3d: 7.45,
    depth_ppm: 4820,
    duration_hrs: 12.14,
    discovered_by: 'Kepler Science Team (2013)',
    color: '#F59E0B',
    description: 'Saturn-class gas giant exhibiting strong transit timing variations (TTVs) with Kepler-90h.',
  },
  {
    designation: 'Kepler-90h',
    letter: 'h',
    period_days: 331.601,
    radius_earth: 11.32,
    semi_major_au: 1.01,
    orbit_radius_3d: 8.85,
    depth_ppm: 8950,
    duration_hrs: 14.8,
    discovered_by: 'Kepler Science Team (2013)',
    color: '#D97706',
    description: 'Jupiter-sized outer giant orbiting at ~1.01 AU—an entire 8-planet system packed within Earth’s orbit.',
  },
];

/** Star-grouped (GroupShuffleSplit by kepid) model evaluation metrics */
export function buildDemoMetrics(): ModelMetricsResponse {
  const eb1 = generateTwoViewLightCurve({
    tce_period: 6.42,
    tce_duration: 3.65,
    depth_ppm: 4820,
    impact_parameter: 0.92,
    secondary_eclipse: 0.34,
    photon_noise: 0.045,
    archetype: 'binary',
    seed: 101,
  }).local_view;

  const eb2 = generateTwoViewLightCurve({
    tce_period: 4.56,
    tce_duration: 4.12,
    depth_ppm: 7650,
    impact_parameter: 0.85,
    secondary_eclipse: 0.52,
    photon_noise: 0.04,
    archetype: 'binary',
    seed: 202,
  }).local_view;

  const eb3 = generateTwoViewLightCurve({
    tce_period: 11.2,
    tce_duration: 5.1,
    depth_ppm: 1850,
    impact_parameter: 0.96,
    secondary_eclipse: 0.16,
    photon_noise: 0.075,
    archetype: 'binary',
    seed: 303,
  }).local_view;

  const ntp1 = generateTwoViewLightCurve({
    tce_period: 9.81,
    tce_duration: 2.35,
    depth_ppm: 640,
    impact_parameter: 0.5,
    secondary_eclipse: 0,
    photon_noise: 0.13,
    archetype: 'noise',
    seed: 404,
  }).local_view;

  return {
    split_strategy: 'GroupShuffleSplit by kepid (80% Train / 10% Val / 10% Holdout)',
    dataset: 'NASA Kepler Q1–Q17 DR24 Autovetter TCEs',
    n_tces: 15737,
    n_unique_stars: 11642,
    cnn_roc_auc: 0.986,
    baseline_roc_auc: 0.874,
    cnn_pr_auc: 0.958,
    baseline_pr_auc: 0.742,
    cnn_roc: [
      { fpr: 0.0, tpr: 0.0 },
      { fpr: 0.005, tpr: 0.71 },
      { fpr: 0.012, tpr: 0.84 },
      { fpr: 0.025, tpr: 0.915 },
      { fpr: 0.05, tpr: 0.954 },
      { fpr: 0.09, tpr: 0.976 },
      { fpr: 0.15, tpr: 0.988 },
      { fpr: 0.25, tpr: 0.994 },
      { fpr: 0.45, tpr: 0.998 },
      { fpr: 0.75, tpr: 0.999 },
      { fpr: 1.0, tpr: 1.0 },
    ],
    baseline_roc: [
      { fpr: 0.0, tpr: 0.0 },
      { fpr: 0.02, tpr: 0.34 },
      { fpr: 0.05, tpr: 0.56 },
      { fpr: 0.1, tpr: 0.69 },
      { fpr: 0.18, tpr: 0.79 },
      { fpr: 0.28, tpr: 0.86 },
      { fpr: 0.42, tpr: 0.915 },
      { fpr: 0.6, tpr: 0.955 },
      { fpr: 0.8, tpr: 0.982 },
      { fpr: 1.0, tpr: 1.0 },
    ],
    cnn_pr: [
      { recall: 0.0, precision: 1.0 },
      { recall: 0.2, precision: 0.996 },
      { recall: 0.45, precision: 0.991 },
      { recall: 0.65, precision: 0.982 },
      { recall: 0.8, precision: 0.964 },
      { recall: 0.88, precision: 0.941 },
      { recall: 0.93, precision: 0.895 },
      { recall: 0.965, precision: 0.81 },
      { recall: 0.99, precision: 0.62 },
      { recall: 1.0, precision: 0.23 },
    ],
    baseline_pr: [
      { recall: 0.0, precision: 0.96 },
      { recall: 0.2, precision: 0.88 },
      { recall: 0.4, precision: 0.81 },
      { recall: 0.58, precision: 0.75 },
      { recall: 0.72, precision: 0.68 },
      { recall: 0.84, precision: 0.57 },
      { recall: 0.92, precision: 0.43 },
      { recall: 0.97, precision: 0.31 },
      { recall: 1.0, precision: 0.23 },
    ],
    confusion_matrix: {
      labels: ['PC', 'AFP', 'NTP'],
      matrix: [
        [341, 14, 5],
        [18, 912, 24],
        [4, 21, 235],
      ],
    },
    false_positives: [
      {
        id: 'fp-1',
        kepid: 8410637,
        title: 'KIC 8410637 · Grazing Binary',
        category: 'Grazing Binary (V-Shape)',
        period_days: 6.42,
        depth_ppm: 4820,
        cnn_prob: 0.04,
        baseline_prob: 0.81,
        local_curve: eb1,
        note: 'High impact parameter (b=0.92) removes the flat bottom. Tabular features look identical to a hot Saturn.',
      },
      {
        id: 'fp-2',
        kepid: 10206340,
        title: 'KIC 10206340 · Detached Binary',
        category: 'Detached Binary (Secondary Dip)',
        period_days: 4.56,
        depth_ppm: 7650,
        cnn_prob: 0.02,
        baseline_prob: 0.76,
        local_curve: eb2,
        note: 'Global 2,001-bin branch catches the phase ±0.5 secondary eclipse invisible to local-only or summary classifiers.',
      },
      {
        id: 'fp-3',
        kepid: 9772531,
        title: 'KIC 9772531 · Diluted Background EB',
        category: 'Centroid Offset Blend',
        period_days: 11.2,
        depth_ppm: 1850,
        cnn_prob: 0.11,
        baseline_prob: 0.84,
        local_curve: eb3,
        note: 'Third-light dilution shrinks an eclipsing binary depth to 1,850 ppm, leaving a telltale V-shaped grazing ingress.',
      },
      {
        id: 'fp-4',
        kepid: 7512982,
        title: 'KIC 7512982 · Momentum Dump',
        category: 'Momentum Dump (NTP)',
        period_days: 9.81,
        depth_ppm: 640,
        cnn_prob: 0.03,
        baseline_prob: 0.78,
        local_curve: ntp1,
        note: 'DR24 label noise note: spacecraft desaturation spikes occasionally align on harmonics; asymmetric tail flags NTP.',
      },
    ],
    source: 'demo',
  };
}

/**
 * Generate Raw Unflattened vs. Transit-Masked Flattened multi-quarter flux
 * for Tab 4 (Pipeline & Physics).
 */
export interface PipelineTimeSeries {
  time_days: number[];
  raw_flux: number[];
  spline_trend: number[];
  flattened_flux: number[];
  transit_centers: number[];
  quarter_breaks: number[];
}

export function generatePipelineSeries(): PipelineTimeSeries {
  const nPoints = 360;
  const maxDays = 90; // ~1 Kepler quarter + stitch transition
  const period = 14.45;
  const firstTransit = 7.2;
  const transitHalfDurDays = 0.7;
  const transitDepth = 0.0085; // Scaled for clear visual legibility against 2.2% stellar spot modulation

  const rng = createRng(20260401);
  const time_days: number[] = [];
  const raw_flux: number[] = [];
  const spline_trend: number[] = [];
  const flattened_flux: number[] = [];
  const transit_centers: number[] = [];
  const quarter_breaks = [30, 60];

  for (let tc = firstTransit; tc < maxDays; tc += period) {
    transit_centers.push(Number(tc.toFixed(2)));
  }

  for (let i = 0; i < nPoints; i++) {
    const t = (i / (nPoints - 1)) * maxDays;
    time_days.push(Number(t.toFixed(2)));

    // Stellar rotation (starspots) + slow thermal drift + quarter stitch offsets
    const starspot =
      0.014 * Math.sin((2 * Math.PI * t) / 19.5) +
      0.007 * Math.cos((2 * Math.PI * t) / 9.2 + 0.8);
    const quarterOffset = t > 60 ? 0.011 : t > 30 ? -0.009 : 0.0;
    const trend = 1.0 + starspot + quarterOffset;

    // Periodic U-shaped transits
    let dip = 0;
    for (const tc of transit_centers) {
      const dt = Math.abs(t - tc);
      if (dt < transitHalfDurDays) {
        const u = dt / transitHalfDurDays;
        dip = transitDepth * Math.max(0, 1 - Math.pow(u, 5.0));
      }
    }

    const noise = gaussianNoise(rng) * 0.00075;
    const raw = trend - dip + noise;
    // Transit-masked B-spline recovers the true stellar baseline without bending into the transit!
    const flat = raw / trend;

    raw_flux.push(Number(raw.toFixed(5)));
    spline_trend.push(Number(trend.toFixed(5)));
    flattened_flux.push(Number(flat.toFixed(5)));
  }

  return {
    time_days,
    raw_flux,
    spline_trend,
    flattened_flux,
    transit_centers,
    quarter_breaks,
  };
}
