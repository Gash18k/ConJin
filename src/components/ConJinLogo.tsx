import React from 'react';

interface ConJinLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'h-7 w-7 rounded-lg',
  md: 'h-9 w-9 rounded-xl',
  lg: 'h-16 w-16 rounded-[1.35rem]',
};

export const ConJinLogo: React.FC<ConJinLogoProps> = ({ size = 'md', className = '' }) => {
  const uid = React.useId();
  const gradId = `conjin-grad-${uid}`;

  return (
    <span
      className={`inline-flex items-center justify-center overflow-hidden shrink-0 shadow-sm ${SIZE_CLASSES[size]} ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" fill="none" className="h-full w-full">
        <defs>
          <linearGradient id={gradId} x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#7C3AED" />
            <stop offset="52%" stopColor="#C026D3" />
            <stop offset="100%" stopColor="#F43F5E" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="18" fill={`url(#${gradId})`} />
        {/* Interlocking C-arc */}
        <path
          d="M34 18.5C24.5 18.5 17 24.7 17 32.5C17 40.3 24.5 46.5 34 46.5"
          stroke="white"
          strokeWidth="5.2"
          strokeLinecap="round"
        />
        {/* Interlocking J-hook + spark node */}
        <path
          d="M41.5 23.5V37.5C41.5 43.2 37.3 47 31.8 47"
          stroke="white"
          strokeOpacity="0.92"
          strokeWidth="5.2"
          strokeLinecap="round"
        />
        <circle cx="41.5" cy="16.5" r="3.4" fill="#FDE68A" />
      </svg>
    </span>
  );
};
