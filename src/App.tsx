import { useCallback, useState } from 'react';
import { AppView, Header, ObservatoryTabId } from './components/Header';
import { Footer } from './components/Footer';
import { Galaxy } from './components/Galaxy';
import { LandingView } from './components/landing/LandingView';
import { ObservatoryWorkspace } from './components/observatory/ObservatoryWorkspace';

const GALAXY_STAR_COLORS = ['#F4EFE6', '#F59E0B', '#22D3EE'];

function getInitialRoute(): { view: AppView; tab: ObservatoryTabId } {
  if (typeof window === 'undefined') {
    return { view: 'landing', tab: 'vetter' };
  }
  const params = new URLSearchParams(window.location.search);
  const autostart = params.get('autostart') === '1' || params.get('view') === 'observatory';
  const rawTab = params.get('tab');
  const validTabs: ObservatoryTabId[] = ['vetter', 'kepler90', 'diagnostics', 'pipeline'];
  const tab = validTabs.includes(rawTab as ObservatoryTabId)
    ? (rawTab as ObservatoryTabId)
    : 'vetter';

  return {
    view: autostart ? 'observatory' : 'landing',
    tab,
  };
}

export default function App() {
  const initial = getInitialRoute();
  const [view, setView] = useState<AppView>(initial.view);
  const [activeTab, setActiveTab] = useState<ObservatoryTabId>(initial.tab);
  const [selectedTargetId, setSelectedTargetId] = useState<string>('dr24-11442793-1');

  const handleNavigateView = useCallback((nextView: AppView, nextTab?: ObservatoryTabId) => {
    setView(nextView);
    if (nextTab) {
      setActiveTab(nextTab);
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const handleEnterObservatory = useCallback((targetId?: string, tab: ObservatoryTabId = 'vetter') => {
    if (targetId) {
      setSelectedTargetId(targetId);
    }
    setActiveTab(tab);
    setView('observatory');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  return (
    <div
      data-view={view}
      data-tab={activeTab}
      className="relative min-h-screen flex flex-col bg-[#030406] text-[#F4EFE6]"
    >
      <div
        className="fixed inset-0 w-full h-full z-[1] pointer-events-none"
        aria-hidden="true"
      >
        <Galaxy
          starColors={GALAXY_STAR_COLORS}
          density={0.9}
          glowIntensity={0.45}
          flareIntensity={0.65}
          twinkleIntensity={0.25}
          starSpeed={0.22}
          rotationSpeed={0.05}
          layers={4}
          opacity={0.55}
          disableAnimation={false}
          clickWarp={false}
          mouseRepulsion={true}
          repulsionStrength={1.2}
          dpr={1.5}
        />
      </div>

      <Header view={view} activeTab={activeTab} onNavigateView={handleNavigateView} />

      <main className="relative z-10 flex-1">
        {view === 'landing' ? (
          <LandingView onEnterObservatory={handleEnterObservatory} />
        ) : (
          <ObservatoryWorkspace
            activeTab={activeTab}
            onChangeTab={setActiveTab}
            initialTargetId={selectedTargetId}
          />
        )}
      </main>

      <Footer compact={view === 'observatory'} />
    </div>
  );
}
