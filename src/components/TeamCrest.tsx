import React, { useId } from 'react';
import { Nation } from '../data/nations';

interface TeamCrestProps {
  nation: Nation;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-4 h-4',
  sm: 'w-5 h-5',
  md: 'w-8 h-8',
  lg: 'w-11 h-11'
};

export const TeamCrest: React.FC<TeamCrestProps> = ({
  nation,
  size = 'sm',
  className = ''
}) => {
  const clipId = useId();
  if (nation.id === 'rainbow_nation_26') {
    const dim = SIZE_MAP[size];
    return (
      <svg
        viewBox="0 0 40 44"
        className={`inline-block shrink-0 ${dim} ${className}`}
        aria-label="Rainbow Nation 26 Crest"
      >
        <defs>
          <clipPath id={clipId}>
            <path d="M4 5 L36 5 L36 22 C36 32 27 38 20 41 C13 38 4 32 4 22 Z" />
          </clipPath>
        </defs>
        {/* Feature 1: Athletic Gold-Trimmed Emerald Shield */}
        <path
          d="M4 5 L36 5 L36 22 C36 32 27 38 20 41 C13 38 4 32 4 22 Z"
          fill="#0a2e23"
          stroke="#f6d66a"
          strokeWidth="2.5"
        />
        {/* Feature 2: 3 Rising Diagonal Speed Stripes (Emerald / Gold / Crimson) */}
        <g clipPath={`url(#${clipId})`}>
          <polygon points="-2,34 42,14 42,20 -2,40" fill="#10b981" />
          <polygon points="-2,40 42,20 42,26 -2,46" fill="#f6d66a" />
          <polygon points="-2,46 42,26 42,32 -2,52" fill="#ef4444" />
        </g>
        {/* Feature 3: 3 Gold Summit Stars */}
        <g fill="#f6d66a">
          <polygon points="11,9 12,11.6 14.8,11.6 12.6,13.3 13.4,16 11,14.4 8.6,16 9.4,13.3 7.2,11.6 10,11.6" />
          <polygon points="20,7.5 21.2,10.5 24.4,10.5 21.8,12.4 22.8,15.5 20,13.6 17.2,15.5 18.2,12.4 15.6,10.5 18.8,10.5" />
          <polygon points="29,9 30,11.6 32.8,11.6 30.6,13.3 31.4,16 29,14.4 26.6,16 27.4,13.3 25.2,11.6 28,11.6" />
        </g>
      </svg>
    );
  }

  if (nation.division === 'club' || nation.division === 'schoolboy') {
    if (size === 'md' || size === 'lg') {
      return (
        <span
          className={`inline-flex items-center justify-center rounded-md border border-black/30 font-display font-extrabold shrink-0 ${
            size === 'lg' ? 'w-11 h-11 text-sm' : 'w-8 h-8 text-xs'
          } ${className}`}
          style={{
            backgroundColor: nation.color,
            color: nation.color.toLowerCase() === '#ececec' ? '#111111' : '#ffffff'
          }}
        >
          {nation.code}
        </span>
      );
    }
  }

  const textSize =
    size === 'lg'
      ? 'text-3xl'
      : size === 'md'
      ? 'text-xl'
      : size === 'xs'
      ? 'text-xs'
      : 'text-base';

  return (
    <span className={`inline-block leading-none shrink-0 ${textSize} ${className}`} aria-hidden="true">
      {nation.flag}
    </span>
  );
};
