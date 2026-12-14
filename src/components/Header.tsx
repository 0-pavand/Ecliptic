import React from 'react';
import { ArrowUpRight, Github } from 'lucide-react';
import { EclipseLogo } from './EclipseLogo';

export type AppView = 'landing' | 'observatory';
export type ObservatoryTabId = 'vetter' | 'kepler90' | 'diagnostics' | 'pipeline';

interface HeaderProps {
  view: AppView;
  activeTab: ObservatoryTabId;
  onNavigateView: (view: AppView, tab?: ObservatoryTabId) => void;
}

/**
 * Minimal hairline top navigation bar following a strict 3-zone single-row contract:
 * [Geometric Eclipse Logo + ECLIPTIC] — [View Links + GitHub] — [Primary Action]
 */
export const Header: React.FC<HeaderProps> = ({ view, activeTab, onNavigateView }) => {
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#030406]/95">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-6">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigateView('landing')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 group focus-visible:outline-2 focus-visible:outline-[#22D3EE] focus-visible:outline-offset-4 cursor-pointer"
        >
          <EclipseLogo className="w-6 h-6 transition-transform duration-200 group-hover:scale-105" />
          <span className="font-display text-sm font-semibold tracking-[0.2em] text-[#F4EFE6]">
            ECLIPTIC
          </span>
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-xs font-medium text-[#F4EFE6]/65"
        >
          <button
            type="button"
            onClick={() => onNavigateView('landing')}
            className={`whitespace-nowrap shrink-0 py-1 border-b transition-colors cursor-pointer ${
              view === 'landing'
                ? 'text-[#F4EFE6] border-[#F59E0B]'
                : 'border-transparent hover:text-[#F4EFE6]'
            }`}
          >
            Overview
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('observatory', 'vetter')}
            className={`whitespace-nowrap shrink-0 py-1 border-b transition-colors cursor-pointer ${
              view === 'observatory' && activeTab === 'vetter'
                ? 'text-[#F4EFE6] border-[#22D3EE]'
                : 'border-transparent hover:text-[#F4EFE6]'
            }`}
          >
            Transit Vetter
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('observatory', 'kepler90')}
            className={`whitespace-nowrap shrink-0 py-1 border-b transition-colors cursor-pointer ${
              view === 'observatory' && activeTab === 'kepler90'
                ? 'text-[#F4EFE6] border-[#22D3EE]'
                : 'border-transparent hover:text-[#F4EFE6]'
            }`}
          >
            Kepler-90
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('observatory', 'diagnostics')}
            className={`whitespace-nowrap shrink-0 py-1 border-b transition-colors cursor-pointer ${
              view === 'observatory' && activeTab === 'diagnostics'
                ? 'text-[#F4EFE6] border-[#22D3EE]'
                : 'border-transparent hover:text-[#F4EFE6]'
            }`}
          >
            Diagnostics
          </button>
          <a
            href="https://github.com/0-pavand"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 py-1 text-[#F4EFE6]/65 hover:text-[#F4EFE6] transition-colors"
          >
            <Github className="w-3.5 h-3.5" />
            <span>GitHub</span>
          </a>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          {view === 'landing' ? (
            <button
              type="button"
              onClick={() => onNavigateView('observatory', 'vetter')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold tracking-wide bg-[#F4EFE6] text-[#030406] hover:bg-[#22D3EE] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Enter Observatory</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigateView('landing')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium border border-white/15 text-[#F4EFE6]/85 hover:border-white/35 hover:text-[#F4EFE6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Landing View</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
