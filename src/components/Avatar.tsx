import React, { useState } from 'react';

interface AvatarProps {
  src: string | null | undefined;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'h-9 w-9 text-xs',
  md: 'h-12 w-12 text-sm',
  lg: 'h-16 w-16 text-lg',
  xl: 'h-24 w-24 text-2xl',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return 'C';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const Avatar: React.FC<AvatarProps> = ({ src, name, size = 'md', className = '' }) => {
  const [failed, setFailed] = useState(false);

  const showFallback = !src || failed;

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-full border border-[var(--c-border-strong)] bg-gradient-to-br from-violet-600/80 via-fuchsia-600/70 to-rose-500/80 flex items-center justify-center font-display font-semibold text-white select-none ${SIZE_CLASSES[size]} ${className}`}
    >
      {!showFallback ? (
        <img
          src={src}
          alt={`${name} portrait`}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span aria-label={`${name} avatar`}>{getInitials(name)}</span>
      )}
    </div>
  );
};
