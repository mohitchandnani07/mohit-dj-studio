import React from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  showText = true,
  className = '',
}) => {
  const dim = size === 'sm' ? 32 : size === 'lg' ? 68 : 40;

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <div
        className="relative flex items-center justify-center rounded-2xl bg-gradient-to-br from-[#200c3a] via-[#0e091a] to-[#080810] p-1.5 border border-purple-400/30 shadow-[0_0_20px_rgba(168,85,247,0.38)]"
        style={{ width: dim + 8, height: dim + 8 }}
      >
        <svg
          width={dim}
          height={dim}
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-label="MOHIT DJ STUDIO Headphones and Waveform Logo"
        >
          <defs>
            <linearGradient id="mohitNeonGrad" x1="6" y1="8" x2="58" y2="56" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ff2e63" />
              <stop offset="50%" stopColor="#a855f7" />
              <stop offset="100%" stopColor="#00d4ff" />
            </linearGradient>
            <linearGradient id="mohitWaveGrad" x1="16" y1="36" x2="48" y2="36" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#00d4ff" />
              <stop offset="50%" stopColor="#ff2e63" />
              <stop offset="100%" stopColor="#a855f7" />
            </linearGradient>
          </defs>
          {/* Headphone headband */}
          <path
            d="M12 35V30C12 18.954 20.954 10 32 10C43.046 10 52 18.954 52 30V35"
            stroke="url(#mohitNeonGrad)"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          {/* Left earcup */}
          <rect
            x="7"
            y="31"
            width="9.5"
            height="19"
            rx="4.75"
            fill="#140c24"
            stroke="#ff2e63"
            strokeWidth="2.6"
          />
          {/* Right earcup */}
          <rect
            x="47.5"
            y="31"
            width="9.5"
            height="19"
            rx="4.75"
            fill="#140c24"
            stroke="#00d4ff"
            strokeWidth="2.6"
          />
          {/* Central neon audio waveform */}
          <path
            d="M19.5 39H23L25.5 30L29.5 47L33.5 23L37 44L39.5 34L41.5 39H44.5"
            stroke="url(#mohitWaveGrad)"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {showText && (
        <div className="leading-tight">
          <div className="flex items-center gap-1.5">
            <span className="font-extrabold tracking-wide text-sm sm:text-base bg-gradient-to-r from-white via-purple-100 to-cyan-200 bg-clip-text text-transparent">
              MOHIT DJ STUDIO
            </span>
          </div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-fuchsia-300/80">
            MIXER &amp; BASS ENGINE
          </p>
        </div>
      )}
    </div>
  );
};
