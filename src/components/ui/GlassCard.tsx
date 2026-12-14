import React from 'react';

export interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  preview3D?: boolean;
  opaque?: boolean;
  accent?: 'default' | 'primary' | 'subtle';
  className?: string;
}

export function GlassCard({
  children,
  preview3D = false,
  opaque = false,
  accent = 'default',
  className = '',
  ...props
}: GlassCardProps) {
  const baseClass = opaque ? 'glass-panel-opaque' : 'glass-panel';
  const motionClass = preview3D ? 'hover:border-[#B8C7BE] transition-colors' : 'glass-panel-stable';

  const accentBorder =
    accent === 'primary'
      ? 'border-[#142E22]/30 dark:border-[#9AE635]/40'
      : accent === 'subtle'
      ? 'border-[#EFF3F1] dark:border-white/8'
      : 'border-[#E5EAE7] dark:border-white/10';

  return (
    <div
      className={`${baseClass} ${motionClass} ${accentBorder} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
