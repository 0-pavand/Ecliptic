<div align="center">
  <img width="840" alt="ECLIPTIC Navigation Logo" src="public/brand/ecliptic-logo-nav.png" />
</div>

# ECLIPTIC — Exoplanet Transit Vetting Observatory

**ECLIPTIC** is an interactive exoplanet transit observatory and in-browser AI light-curve classifier powered by a Two-View 1D CNN (**AstroNet** architecture) trained on **NASA Kepler Q1–Q17 DR24** photometry and executed client-side via **ONNX Runtime Web (WASM)**.

---

## Key Capabilities

- **In-Browser ONNX Runtime Inference (`onnxruntime-web/wasm`):**
  - Runs `astronet.onnx` + co-located external weights `astronet.onnx.data` directly in the browser with no backend required.
  - Evaluates phase-folded `global_view` (`float32[batch, 2001]`) and `local_view` (`float32[batch, 201]`) tensors to predict `logit` → `σ(logit) = P(Planet Candidate)`.
  - Supports an optional remote FastAPI + ONNX endpoint via `VITE_API_BASE_URL` or switching to the built-in deterministic **Physics Sim** fallback.
- **Landing Simulator (`/`):**
  - WebGL starfield backdrop, 3D synchronized transit stage (`EclipseStage3D`), and live photometric flux ribbon (`LiveFluxRibbon`) comparing real exoplanets (`Kepler-90i`, `Kepler-22b`) against eclipsing binaries and spacecraft momentum-dump glitches.
- **4-Tab Observatory Workspace (`/?view=observatory`):**
  1. **Transit Vetter (`?tab=vetter`):** Inspect 13 exported NASA Kepler DR24 TCEs (`kepler_targets.json`) or sculpt synthetic transits (period, duration, depth, impact parameter *b*, secondary eclipse, photon noise), sonify flux in real time via Web Audio, and compare Two-View CNN predictions against the `HistGradientBoosting` tabular baseline.
  2. **Kepler-90 System (`?tab=kepler90`):** Interactive 3D 8-planet orrery (`Kepler90Orrery3D`) synchronized with `DualPhotometryScope`, including live ONNX & baseline telemetry for the exported `KIC 11442793` DR24 TCE (`Kepler-90h`) and AstroNet discovery `Kepler-90i`.
  3. **Model Diagnostics (`?tab=diagnostics`):** Real holdout metrics from `eval_metrics.json` (`121` test samples, CNN ROC-AUC `0.9142` vs. Baseline ROC-AUC `0.9092`, Planet PR-AUC `0.9082`), ROC/PR curves, 13-TCE verification matrix, and DR24 false-positive gallery.
  4. **Pipeline & Physics (`?tab=pipeline`):** Live verification badges for all 4 exported artifacts, ONNX input/output tensor specs, and an interactive multi-quarter raw vs. transit-masked B-spline detrending inspector.

---

## Project Structure

```text
public/
├── brand/                         # ECLIPTIC favicon (1024x1024) & horizontal navbar logo
├── model/                         # Co-located exported DR24 model & evaluation artifacts
│   ├── astronet.onnx              # Dual-branch 1D CNN ONNX graph
│   ├── astronet.onnx.data         # External ONNX weights (must stay alongside astronet.onnx)
│   ├── eval_metrics.json          # Star-grouped holdout ROC-AUC & PR-AUC curves
│   └── kepler_targets.json        # 13 exported NASA Kepler DR24 TCEs with baseline scores
└── ort/                           # ONNX Runtime Web WASM binary & loader served at /ort/
src/
├── components/
│   ├── charts/                    # DualPhotometryScope & LiveFluxRibbon
│   ├── landing/                   # Plain-English landing view & 3D transit showcase
│   ├── observatory/               # TransitVetterTab, Kepler90Tab, DiagnosticsTab, PipelineTab
│   └── three/                     # EclipseStage3D, Kepler90Orrery3D, StarShader
└── lib/
    ├── api.ts                     # Cached ONNX Web session, artifact loader & API client
    ├── physics.ts                 # Kepler transit modeling, 2-view binning & physics fallback
    ├── physics.test.ts            # Unit tests for normalization, U/V morphology & pipeline
    ├── sonify.ts                  # Web Audio API flux sonification
    └── webgl.ts                   # WebGL capability & visibility helpers
```

---

## Run Locally

**Prerequisites:** Node.js (or Bun)

1. Install dependencies:
   ```bash
   npm install
   # or: bun install
   ```
2. *(Optional)* Copy `.env.example` to `.env` if you want to configure `VITE_API_BASE_URL` for a remote FastAPI backend (leave empty to use in-browser ONNX Runtime Web + `/model/` artifacts).
3. Start the development server (`http://localhost:3000/`):
   ```bash
   npm run dev
   ```

## Build & Verify

```bash
# TypeScript check
npx tsc --noEmit

# Physics & binning unit tests
npx tsx --test src/lib/physics.test.ts

# Production build (outputs dist/ with dist/model/ and dist/ort/)
npm run build

# Preview production bundle locally
npm run preview
```
