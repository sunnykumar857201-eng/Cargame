import React from 'react';

interface SpeedometerProps {
  speedKmh: number;
  nitro: number;
  isNitroActive: boolean;
}

export const Speedometer: React.FC<SpeedometerProps> = ({
  speedKmh,
  nitro,
  isNitroActive,
}) => {
  const maxSpeed = 320;
  const clamped = Math.min(maxSpeed, Math.max(0, speedKmh));
  const ratio = clamped / maxSpeed;

  // 240-degree arc gauge
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const arcFraction = 240 / 360;
  const arcLength = circumference * arcFraction;
  const dashOffset = arcLength * (1 - ratio);

  const gear =
    speedKmh < 35 ? 1 : speedKmh < 75 ? 2 : speedKmh < 120 ? 3 : speedKmh < 170 ? 4 : speedKmh < 225 ? 5 : 6;

  return (
    <div
      className="relative flex flex-col items-center justify-center w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-[#0b0f19]/88 border border-white/15 shadow-lg pointer-events-none select-none"
      aria-label={`Speedometer: ${speedKmh} kilometers per hour`}
    >
      <svg
        viewBox="0 0 110 110"
        className="w-full h-full -rotate-[210deg]"
        aria-hidden="true"
      >
        {/* Background track */}
        <circle
          cx="55"
          cy="55"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${arcLength} ${circumference}`}
        />
        {/* Active speed arc */}
        <circle
          cx="55"
          cy="55"
          r={radius}
          fill="none"
          stroke={isNitroActive ? '#38bdf8' : speedKmh > 190 ? '#ef4444' : '#f59e0b'}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${arcLength} ${circumference}`}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 60ms linear, stroke 150ms ease' }}
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
        <span className="font-mono-hud text-2xl sm:text-3xl font-bold leading-none text-white tracking-tight">
          {speedKmh}
        </span>
        <span className="text-[10px] font-semibold tracking-wider text-slate-300 mt-0.5">
          km/h
        </span>
        <div className="flex items-center gap-1.5 mt-1 text-[10px] font-mono-hud text-slate-300">
          <span>G{gear}</span>
          <span aria-hidden="true">·</span>
          <span className={isNitroActive ? 'text-sky-400 font-bold' : 'text-amber-400'}>
            N2O {nitro}%
          </span>
        </div>
      </div>
    </div>
  );
};
