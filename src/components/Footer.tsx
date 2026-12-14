import React from 'react';
import { EclipseLogo } from './EclipseLogo';

interface FooterProps {
  compact?: boolean;
}

export const Footer: React.FC<FooterProps> = ({ compact = false }) => {
  return (
    <footer
      className={`relative z-10 border-t border-white/10 bg-[#030406]/85 ${
        compact ? 'py-4 px-4 sm:px-6' : 'py-8 px-6'
      }`}
    >
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#F4EFE6]/55">
        <div className="flex items-center gap-2.5">
          <EclipseLogo className="w-4 h-4" />
          <span className="font-display font-semibold tracking-[0.14em] text-[#F4EFE6]/80">
            ECLIPTIC
          </span>
          <span aria-hidden="true" className="text-white/20">·</span>
          <span className="font-mono text-[11px] text-[#F4EFE6]/45">
            NASA Kepler Q1–Q17 DR24 Photometry
          </span>
        </div>

        <a
          href="https://github.com/0-pavand"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-[#F4EFE6]/65 hover:text-[#F4EFE6] transition-colors whitespace-nowrap"
        >
          <span>made by someone</span>
          <span className="emoji-apple" role="img" aria-label="heart">
            ❤️
          </span>
        </a>
      </div>
    </footer>
  );
};
