'use client';

import React from 'react';
import { Loader2 } from 'lucide-react';

export interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  icon?: React.ReactNode;
  children?: React.ReactNode;
}

export function GlassButton({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  children,
  className = '',
  disabled,
  ...props
}: GlassButtonProps) {
  const sizeClasses = {
    sm: 'px-3 py-1.5 text-xs rounded-lg gap-1.5',
    md: 'px-4 py-2 text-[13px] font-medium rounded-lg gap-2',
    lg: 'px-5 py-2.5 text-sm font-medium rounded-xl gap-2',
  }[size];

  const variantClasses = {
    primary:
      'bg-[#142E22] hover:bg-[#1C3D2D] text-white dark:bg-[#9AE635] dark:hover:bg-[#8CD827] dark:text-[#0E2218] focus-visible:ring-2 focus-visible:ring-[#142E22]/30',
    secondary:
      'bg-white hover:bg-[#F7F9F8] text-[#111C16] dark:bg-[#16231C] dark:hover:bg-[#1C2D24] dark:text-white border border-[#E5EAE7] dark:border-white/12 focus-visible:ring-2 focus-visible:ring-[#142E22]/20',
    ghost:
      'bg-transparent hover:bg-[#F2F5F3] dark:hover:bg-white/[0.08] text-[#4A5951] hover:text-[#111C16] dark:text-[#A7BDB1] dark:hover:text-white',
    danger:
      'bg-[#DC2626] hover:bg-[#B91C1C] text-white focus-visible:ring-2 focus-visible:ring-rose-400',
  }[variant];

  return (
    <button
      disabled={disabled || loading}
      className={`ui-button ui-button-${size} ui-${variant} inline-flex items-center justify-center font-medium cursor-pointer transition-colors duration-150 select-none disabled:opacity-50 disabled:cursor-not-allowed ${sizeClasses} ${variantClasses} ${className}`}
      {...props}
    >
      {loading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
      ) : icon ? (
        <span className="shrink-0">{icon}</span>
      ) : null}
      {children}
    </button>
  );
}
