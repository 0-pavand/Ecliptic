import React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ParallaxLayer } from '@/components/ui/parallax-layer';

export interface IlluminatedHeroProps {
  eyebrow?: string;
  highlight?: string;
  subcopy?: string;
  actions?: React.ReactNode;
  scrollCueLabel?: string;
  onScrollCueClick?: () => void;
  children?: React.ReactNode;
  className?: string;
}

export const IlluminatedHero: React.FC<IlluminatedHeroProps> = ({
  eyebrow = 'NASA Kepler Light Curves',
  highlight = 'Real Worlds, Not Illusions.',
  subcopy = "When a planet crosses in front of a star, the star dims slightly. ECLIPTIC's neural network reads the shape of that dip to spot real planets and filter out false alarms.",
  actions,
  scrollCueLabel = 'Scroll to Live Transit Simulator',
  onScrollCueClick,
  children,
  className,
}) => {
  return (
    <section
      className={cn(
        'relative overflow-x-clip border-b border-white/10 observatory-grid',
        className
      )}
    >
      {/* Hidden SVG Optical Glow Filter (#glow-4) — zero layout footprint */}
      <svg
        width="0"
        height="0"
        aria-hidden="true"
        focusable="false"
        className="absolute pointer-events-none"
      >
        <defs>
          <filter id="glow-4" x="-30%" y="-80%" width="160%" height="260%">
            <feGaussianBlur stdDeviation="4" result="blurTight" />
            <feGaussianBlur stdDeviation="14" result="blurWide" />
            <feColorMatrix
              in="blurWide"
              type="matrix"
              values="
                1 0 0 0 0.96
                0 0.72 0 0 0.45
                0 0 0.25 0 0.04
                0 0 0 0.62 0
              "
              result="warmAmberGlow"
            />
            <feColorMatrix
              in="blurTight"
              type="matrix"
              values="
                1 0 0 0 0.96
                0 0.9 0 0 0.78
                0 0 0.65 0 0.42
                0 0 0 0.75 0
              "
              result="starlightCoreGlow"
            />
            <feMerge>
              <feMergeNode in="warmAmberGlow" />
              <feMergeNode in="starlightCoreGlow" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
      </svg>

      {/* Parallax Solar-Amber Illuminated Corona (pointer-events-none, transparent over Galaxy) */}
      <ParallaxLayer
        decorative
        speed={48}
        className="absolute top-0 inset-x-0 flex justify-center"
      >
        <div
          className="w-[min(1080px,98vw)] h-[380px] animate-onloadbgt relative left-1/2 -translate-x-1/2"
          style={{
            background:
              'radial-gradient(ellipse 62% 60% at 50% 10%, rgba(245, 158, 11, 0.24) 0%, rgba(244, 239, 230, 0.09) 34%, rgba(245, 158, 11, 0.03) 62%, transparent 78%)',
          }}
        />
      </ParallaxLayer>

      {/* Precision Hairline Solar Aperture Beam */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[min(620px,82vw)] h-[1px] opacity-85"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(245, 158, 11, 0.42) 22%, rgba(244, 239, 230, 0.94) 50%, rgba(245, 158, 11, 0.42) 78%, transparent 100%)',
        }}
      />

      {/* Parallax Lower Horizon Reflection Glow */}
      <ParallaxLayer
        decorative
        speed={28}
        className="absolute bottom-0 inset-x-0 flex justify-center"
      >
        <div
          className="w-[min(1140px,96vw)] h-[240px] animate-onloadbgb relative left-1/2 -translate-x-1/2"
          style={{
            background:
              'radial-gradient(ellipse 66% 58% at 50% 100%, rgba(245, 158, 11, 0.12) 0%, rgba(34, 211, 238, 0.04) 46%, transparent 76%)',
          }}
        />
      </ParallaxLayer>

      {/* Spacious Above-the-Fold Hero Block */}
      <div className="relative z-10 max-w-[1440px] mx-auto px-4 sm:px-6">
        <ParallaxLayer
          speed={-24}
          className="py-24 md:py-32 min-h-[75vh] flex flex-col items-center justify-center text-center"
        >
          <div className="animate-onloadopacity flex flex-col items-center max-w-3xl mx-auto">
            <div className="inline-flex items-center gap-3 font-mono text-[11px] sm:text-xs tracking-[0.2em] uppercase text-[#F59E0B] mb-5">
              <span className="h-[1px] w-8 bg-[#F59E0B]/45" aria-hidden="true" />
              <span>{eyebrow}</span>
              <span className="h-[1px] w-8 bg-[#F59E0B]/45" aria-hidden="true" />
            </div>

            <h1
              className="relative font-display font-bold text-4xl sm:text-6xl lg:text-[68px] leading-[1.04] tracking-[-0.028em] select-none"
              style={{ textWrap: 'balance' }}
            >
              {/* Illuminated optical bloom underlayer via SVG #glow-4 */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 text-[#F59E0B]/70 opacity-85"
                style={{ filter: 'url(#glow-4)' }}
              >
                {highlight}
              </span>
              {/* Razor-sharp warm starlight foreground text */}
              <span className="relative bg-gradient-to-b from-[#FFFDF8] via-[#F4EFE6] to-[#F5C16C] bg-clip-text text-transparent">
                {highlight}
              </span>
            </h1>

            <p className="mt-6 text-base sm:text-lg leading-relaxed text-[#F4EFE6]/78 max-w-2xl">
              {subcopy}
            </p>

            {actions ? (
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
                {actions}
              </div>
            ) : null}

            {onScrollCueClick ? (
              <button
                type="button"
                onClick={onScrollCueClick}
                className="mt-14 inline-flex flex-col items-center gap-2 text-[11px] font-mono tracking-[0.16em] uppercase text-[#F4EFE6]/50 hover:text-[#F59E0B] transition-colors cursor-pointer group"
              >
                <span>{scrollCueLabel}</span>
                <span className="flex h-7 w-7 items-center justify-center border border-white/15 group-hover:border-[#F59E0B]/50 transition-colors">
                  <ChevronDown className="w-3.5 h-3.5" />
                </span>
              </button>
            ) : null}
          </div>
        </ParallaxLayer>

        {children}
      </div>
    </section>
  );
};
