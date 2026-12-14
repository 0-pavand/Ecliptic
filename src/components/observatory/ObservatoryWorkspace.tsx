import React, { useEffect, useState } from 'react';
import { Activity, Cpu, Layers, Orbit } from 'lucide-react';
import { CURATED_TARGETS, Kepler90Planet, KeplerTarget, TransitParams } from '../../lib/physics';
import {
  ArtifactStatus,
  HealthResponse,
  ProviderMode,
  checkHealth,
  fetchTargets,
  getArtifactStatus,
  getConfiguredApiBaseUrl,
  subscribeArtifactStatus,
} from '../../lib/api';
import { ObservatoryTabId } from '../Header';
import { TransitVetterTab } from './TransitVetterTab';
import { Kepler90Tab } from './Kepler90Tab';
import { DiagnosticsTab } from './DiagnosticsTab';
import { PipelineTab } from './PipelineTab';

interface ObservatoryWorkspaceProps {
  activeTab: ObservatoryTabId;
  onChangeTab: (tab: ObservatoryTabId) => void;
  initialTargetId: string;
}

const TABS: Array<{ id: ObservatoryTabId; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'vetter', label: 'Transit Vetter', Icon: Activity },
  { id: 'kepler90', label: 'Kepler-90 System', Icon: Orbit },
  { id: 'diagnostics', label: 'Model Diagnostics', Icon: Cpu },
  { id: 'pipeline', label: 'Pipeline & Physics', Icon: Layers },
];

export const ObservatoryWorkspace: React.FC<ObservatoryWorkspaceProps> = ({
  activeTab,
  onChangeTab,
  initialTargetId,
}) => {
  const [providerMode, setProviderMode] = useState<ProviderMode>('live');
  const [health, setHealth] = useState<HealthResponse>({
    status: 'ok',
    engine: 'ONNX Runtime Web (WASM)',
    source: 'live',
  });
  const [artifactStatus, setArtifactStatus] = useState<ArtifactStatus>(() => getArtifactStatus());
  const [targets, setTargets] = useState<KeplerTarget[]>(CURATED_TARGETS);
  const [apiWarning, setApiWarning] = useState<string | null>(null);

  const [selectedTargetId, setSelectedTargetId] = useState<string>(initialTargetId);
  const [customOverrideParams, setCustomOverrideParams] = useState<TransitParams | null>(null);
  const [customOverrideName, setCustomOverrideName] = useState<string | null>(null);

  useEffect(() => {
    setSelectedTargetId(initialTargetId);
  }, [initialTargetId]);

  useEffect(() => {
    return subscribeArtifactStatus(setArtifactStatus);
  }, []);

  useEffect(() => {
    let cancelled = false;
    checkHealth(providerMode).then((h) => {
      if (!cancelled) setHealth(h);
    });
    fetchTargets(providerMode).then((res) => {
      if (!cancelled) {
        setTargets(res.targets);
        setApiWarning(res.warning ?? null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [providerMode]);

  const handleLoadKepler90Planet = (planet: Kepler90Planet) => {
    if (planet.letter === 'i') {
      setCustomOverrideParams(null);
      setCustomOverrideName(null);
      setSelectedTargetId('kepler-90i');
    } else {
      setCustomOverrideName(`${planet.designation} · KIC 11442793`);
      setCustomOverrideParams({
        tce_period: planet.period_days,
        tce_duration: planet.duration_hrs,
        depth_ppm: planet.depth_ppm,
        impact_parameter: 0.28,
        secondary_eclipse: 0,
        photon_noise: planet.depth_ppm < 300 ? 0.1 : 0.045,
        archetype: 'planet',
        seed: Math.round(planet.period_days * 1000),
      });
    }
    onChangeTab('vetter');
  };

  const handleLoadDr24TargetInVetter = (targetId: string) => {
    setCustomOverrideParams(null);
    setCustomOverrideName(null);
    setSelectedTargetId(targetId);
    onChangeTab('vetter');
  };

  const configuredBaseUrl = getConfiguredApiBaseUrl();

  const sourceSummary =
    providerMode === 'demo'
      ? 'Source: Built-in Kepler Physics Simulator'
      : configuredBaseUrl
        ? health.status === 'ok'
          ? `Connected: ${configuredBaseUrl}`
          : 'Remote API Fallback → ONNX Web'
        : artifactStatus.onnxModel === 'ready' && artifactStatus.keplerTargets === 'ready'
          ? `ONNX Web Ready · ${targets.length} DR24 TCEs (2001+201)`
          : artifactStatus.onnxModel === 'loading' || artifactStatus.keplerTargets === 'loading'
            ? 'Loading astronet.onnx & DR24 artifacts...'
            : 'ONNX Artifact Fallback Active';

  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-transparent text-[#F4EFE6] observatory-grid">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-4">
        {/* Observatory Top Control Bar: 4 Tabs (Left) + Provider Toggle (Top-Right) */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-white/10 pb-3.5">
          {/* 4 Workspace Tabs */}
          <div
            role="tablist"
            aria-label="Observatory workspace views"
            className="flex items-center gap-1 overflow-x-auto pb-1 lg:pb-0"
          >
            {TABS.map(({ id, label, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onChangeTab(id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-[#22D3EE]/55 bg-[#0A0C12] text-[#F4EFE6]'
                      : 'border-transparent text-[#F4EFE6]/60 hover:text-[#F4EFE6] hover:bg-[#0A0C12]/60'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#22D3EE]' : 'text-[#F4EFE6]/45'}`} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {/* Top-Right Provider Toggle: ONNX Model (DR24) / Physics Sim */}
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <span className="font-mono text-[11px] text-[#F4EFE6]/55 hidden sm:inline">
              {sourceSummary}
            </span>

            <div
              role="group"
              aria-label="Inference provider toggle"
              className="inline-flex border border-white/15 bg-[#07080C] p-0.5"
            >
              <button
                type="button"
                aria-pressed={providerMode === 'live'}
                onClick={() => setProviderMode('live')}
                className={`px-3 py-1.5 text-[11px] font-mono transition-colors whitespace-nowrap cursor-pointer ${
                  providerMode === 'live'
                    ? 'bg-[#141A26] text-[#22D3EE] border border-[#22D3EE]/40'
                    : 'text-[#F4EFE6]/55 hover:text-[#F4EFE6] border border-transparent'
                }`}
              >
                ONNX Model (DR24)
              </button>
              <button
                type="button"
                aria-pressed={providerMode === 'demo'}
                onClick={() => setProviderMode('demo')}
                className={`px-3 py-1.5 text-[11px] font-mono transition-colors whitespace-nowrap cursor-pointer ${
                  providerMode === 'demo'
                    ? 'bg-[#141A26] text-[#F59E0B] border border-[#F59E0B]/40'
                    : 'text-[#F4EFE6]/55 hover:text-[#F4EFE6] border border-transparent'
                }`}
              >
                Physics Sim
              </button>
            </div>
          </div>
        </div>

        {/* Non-blocking info notice when exported artifacts are unavailable */}
        {providerMode === 'live' && apiWarning && (
          <div className="border border-[#F59E0B]/35 bg-[#0A0C12] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#F4EFE6]/80">
            <span>
              <strong className="text-[#F59E0B]">ONNX Artifacts:</strong> {apiWarning}
            </span>
            <button
              type="button"
              onClick={() => setProviderMode('demo')}
              className="text-[#22D3EE] hover:text-[#F4EFE6] underline underline-offset-4 cursor-pointer"
            >
              Switch to Physics Sim
            </button>
          </div>
        )}

        {/* Active Tab View */}
        {activeTab === 'vetter' && (
          <TransitVetterTab
            targets={targets}
            selectedTargetId={selectedTargetId}
            onSelectTarget={(id) => {
              setCustomOverrideParams(null);
              setCustomOverrideName(null);
              setSelectedTargetId(id);
            }}
            providerMode={providerMode}
            customOverrideParams={customOverrideParams}
            customOverrideName={customOverrideName}
            onClearCustomOverride={() => {
              setCustomOverrideParams(null);
              setCustomOverrideName(null);
            }}
          />
        )}

        {activeTab === 'kepler90' && (
          <Kepler90Tab
            targets={targets}
            providerMode={providerMode}
            onLoadPlanetInVetter={handleLoadKepler90Planet}
            onLoadDr24TargetInVetter={handleLoadDr24TargetInVetter}
          />
        )}

        {activeTab === 'diagnostics' && <DiagnosticsTab providerMode={providerMode} />}

        {activeTab === 'pipeline' && (
          <PipelineTab providerMode={providerMode} targetCount={targets.length} />
        )}
      </div>
    </div>
  );
};
