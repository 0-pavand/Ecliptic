import React from 'react';

interface EclipseLogoProps {
  className?: string;
}

/** Custom geometric optical-photometry eclipse logo mark */
export const EclipseLogo: React.FC<EclipseLogoProps> = ({ className = 'w-6 h-6' }) => {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Instrument reticle crosshairs */}
      <line x1="16" y1="1.5" x2="16" y2="5.5" stroke="#F4EFE6" strokeOpacity="0.4" strokeWidth="1" />
      <line x1="16" y1="26.5" x2="16" y2="30.5" stroke="#F4EFE6" strokeOpacity="0.4" strokeWidth="1" />
      <line x1="1.5" y1="16" x2="5.5" y2="16" stroke="#F4EFE6" strokeOpacity="0.4" strokeWidth="1" />
      <line x1="26.5" y1="16" x2="30.5" y2="16" stroke="#F4EFE6" strokeOpacity="0.4" strokeWidth="1" />

      {/* Outer G-type solar photosphere ring */}
      <circle cx="16" cy="16" r="10.5" stroke="#F59E0B" strokeWidth="1.5" />

      {/* Luminous solar limb crescent */}
      <path
        d="M16 5.5A10.5 10.5 0 1 0 26.5 16"
        stroke="#FDE68A"
        strokeWidth="1.75"
        strokeLinecap="round"
      />

      {/* Occulting exoplanet disk */}
      <circle cx="18.6" cy="14.2" r="5.4" fill="#030406" stroke="#22D3EE" strokeWidth="1.25" />

      {/* Transit chord hairline */}
      <line x1="6.5" y1="14.2" x2="25.5" y2="14.2" stroke="#22D3EE" strokeOpacity="0.35" strokeWidth="0.75" strokeDasharray="2 2" />
    </svg>
  );
};
