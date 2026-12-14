import React from 'react';

export interface GlassBadgeProps {
  children: React.ReactNode;
  variant?: 'primary' | 'success' | 'warning' | 'neutral' | 'accent';
  size?: 'sm' | 'md';
  dot?: boolean;
  className?: string;
}

export function GlassBadge({
  children,
  variant = 'primary',
  size = 'md',
  dot = false,
  className = '',
}: GlassBadgeProps) {
  const sizeClass = size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs';

  const variantStyles = {
    primary: {
      wrap: 'bg-[#EBF7D8] text-[#2E5A14] dark:bg-[#233B17] dark:text-[#9AE635] border border-[#D4E8B6] dark:border-[#375C24]',
      dot: 'bg-[#2E5A14] dark:bg-[#9AE635]',
    },
    success: {
      wrap: 'bg-[#E6F6EC] dark:bg-[#153522] text-[#15803D] dark:text-[#4ADE80] border border-[#C6EBD4] dark:border-[#225436]',
      dot: 'bg-[#16A34A]',
    },
    warning: {
      wrap: 'bg-[#FEF3DC] dark:bg-[#3A2B12] text-[#B45309] dark:text-[#FCD34D] border border-[#F8DFAB] dark:border-[#5C441D]',
      dot: 'bg-[#D97706]',
    },
    neutral: {
      wrap: 'bg-[#F2F5F3] dark:bg-white/[0.08] text-[#4A5951] dark:text-[#A7BDB1] border border-[#E5EAE7] dark:border-white/12',
      dot: 'bg-[#6E7D75]',
    },
    accent: {
      wrap: 'bg-[#142E22] text-[#9AE635] border border-[#1E4231]',
      dot: 'bg-[#9AE635]',
    },
  }[variant];

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-medium rounded-md select-none ${sizeClass} ${variantStyles.wrap} ${className}`}
    >
      {dot && <span className={`w-1.5 h-1.5 rounded-full ${variantStyles.dot} shrink-0`} />}
      <span>{children}</span>
    </span>
  );
}
