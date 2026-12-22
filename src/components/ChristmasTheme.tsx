import React, { useMemo } from 'react';

/**
 * Automatically active every year from December 1 through January 2 (inclusive).
 * Turns off automatically on January 3.
 */
export const isChristmasSeasonActive = (date: Date = new Date()): boolean => {
  const month = date.getMonth(); // 0 = Jan, 11 = Dec
  const day = date.getDate();
  return month === 11 || (month === 0 && day <= 2);
};

interface SantaHatProps {
  className?: string;
}

/**
 * Crisp inline SVG Santa hat sized to perch playfully on the navbar church logo.
 */
export const SantaHat: React.FC<SantaHatProps> = ({ className = '' }) => {
  return (
    <svg
      viewBox="0 0 64 52"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      {/* Hat red body */}
      <path
        d="M8 38C10 21 20 8 36 8C46 8 52 15 55 24C51 22 46 21 43 23C43 27 45 31 46 38H8Z"
        fill="url(#santaHatRed)"
        stroke="#7F1D1D"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      {/* Subtle fabric fold highlight */}
      <path
        d="M17 31C20 19 27 13 37 12"
        stroke="#FCA5A5"
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity="0.55"
      />
      {/* Drooping tail */}
      <path
        d="M44 13C51 15 56 22 57 31L49 29C48 23 45 19 40 16L44 13Z"
        fill="#B91C1C"
      />
      {/* Pom-pom */}
      <circle cx="55.5" cy="31.5" r="5.5" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" />
      <circle cx="54" cy="29.8" r="1.6" fill="#F8FAFC" />
      {/* Fluffy white brim */}
      <path
        d="M6 39C6 34.5 9.5 32 14 32H43C47.5 32 50 34.8 50 39C50 43.2 46.8 45.5 42 45.5H13.5C9 45.5 6 43 6 39Z"
        fill="#FFFFFF"
        stroke="#CBD5E1"
        strokeWidth="1.2"
      />
      {/* Brim soft shadow */}
      <path
        d="M10 42.5H44"
        stroke="#E2E8F0"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <defs>
        <linearGradient id="santaHatRed" x1="12" y1="8" x2="48" y2="38" gradientUnits="userSpaceOnUse">
          <stop stopColor="#EF4444" />
          <stop offset="0.55" stopColor="#DC2626" />
          <stop offset="1" stopColor="#991B1B" />
        </linearGradient>
      </defs>
    </svg>
  );
};

/**
 * Delicate twinkling fairy lights string rendered along the bottom edge of the navbar.
 */
export const ChristmasLightsStrip: React.FC = () => {
  const bulbs = useMemo(() => {
    const colors = [
      { bg: '#EF4444', glow: 'rgba(239, 68, 68, 0.85)' },   // Crimson
      { bg: '#FACC15', glow: 'rgba(250, 204, 21, 0.85)' },  // Warm gold
      { bg: '#22C55E', glow: 'rgba(34, 197, 94, 0.85)' },   // Pine green
      { bg: '#FFFFFF', glow: 'rgba(255, 255, 255, 0.9)' },  // Snow white
    ];
    return Array.from({ length: 28 }, (_, i) => ({
      id: i,
      color: colors[i % colors.length],
      delay: `${(i % 4) * 0.45}s`,
      duration: `${1.8 + (i % 3) * 0.55}s`,
    }));
  }, []);

  return (
    <div
      aria-hidden="true"
      className="christmas-lights-strip pointer-events-none relative w-full h-3.5 overflow-hidden bg-transparent select-none"
    >
      {/* Thin dark wire */}
      <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-emerald-950/80 via-slate-800/80 to-emerald-950/80" />
      <div className="flex items-start justify-around w-full h-full px-1">
        {bulbs.map((bulb) => (
          <div key={bulb.id} className="flex flex-col items-center">
            <span className="w-[3px] h-[3px] bg-emerald-900 rounded-b-[1px]" />
            <span
              className="christmas-bulb w-[6px] h-[8px] rounded-full"
              style={{
                backgroundColor: bulb.color.bg,
                boxShadow: `0 0 6px 1px ${bulb.color.glow}`,
                animationDelay: bulb.delay,
                animationDuration: bulb.duration,
              }}
            />
          </div>
        ))}
      </div>
    </div>
  );
};

interface SnowFlakeConfig {
  id: number;
  left: string;
  size: string;
  opacity: number;
  duration: string;
  delay: string;
  drift: string;
  symbol: string;
}

/**
 * Lightweight, pointer-events-none falling snow overlay for the entire layout.
 */
export const ChristmasSnowOverlay: React.FC = () => {
  const flakes = useMemo<SnowFlakeConfig[]>(() => {
    // Deterministic pseudo-random distribution so snowflakes stay stable across re-renders
    const items: SnowFlakeConfig[] = [];
    const symbols = ['❄', '❅', '•', '•', '✦', '•'];
    const count = 28;
    for (let i = 0; i < count; i++) {
      const seed = (i * 9301 + 49297) % 233280;
      const r1 = seed / 233280;
      const r2 = ((i * 4231 + 17389) % 233280) / 233280;
      const r3 = ((i * 7919 + 104729) % 233280) / 233280;
      const isDot = symbols[i % symbols.length] === '•';
      items.push({
        id: i,
        left: `${(i * (100 / count) + r1 * 2.5).toFixed(2)}%`,
        size: isDot ? `${(4 + r2 * 4.5).toFixed(1)}px` : `${(10 + r2 * 9).toFixed(1)}px`,
        opacity: Number((0.45 + r3 * 0.45).toFixed(2)),
        duration: `${(11 + r2 * 13).toFixed(1)}s`,
        delay: `${(-r1 * 20).toFixed(1)}s`,
        drift: `${((r3 - 0.5) * 60).toFixed(0)}px`,
        symbol: symbols[i % symbols.length],
      });
    }
    return items;
  }, []);

  return (
    <div
      aria-hidden="true"
      className="christmas-snow-layer fixed inset-0 pointer-events-none z-40 overflow-hidden select-none"
    >
      {flakes.map((f) => (
        <span
          key={f.id}
          className="christmas-flake absolute top-0 leading-none text-white"
          style={
            {
              left: f.left,
              fontSize: f.size,
              opacity: f.opacity,
              animationDuration: f.duration,
              animationDelay: f.delay,
              textShadow: '0 0 4px rgba(148, 163, 184, 0.75), 0 0 2px rgba(255, 255, 255, 0.95)',
              '--snow-drift': f.drift,
            } as React.CSSProperties
          }
        >
          {f.symbol}
        </span>
      ))}
    </div>
  );
};
