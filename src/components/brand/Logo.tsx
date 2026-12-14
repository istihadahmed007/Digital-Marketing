import React from 'react';

interface LogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  subtitle?: string;
  variant?: 'light' | 'dark';
}

export function Logo({
  className = '',
  size = 'md',
  showText = true,
  subtitle = 'Operations',
  variant = 'light',
}: LogoProps) {
  const iconSizes = {
    sm: 'w-7 h-7',
    md: 'w-9 h-9',
    lg: 'w-11 h-11',
  };

  const textSizes = {
    sm: 'text-sm',
    md: 'text-base',
    lg: 'text-xl',
  };

  const isDark = variant === 'dark';

  return (
    <div className={`flex items-center gap-2.5 select-none ${className}`}>
      <div
        className={`${iconSizes[size]} rounded-full bg-[#9AE635] flex items-center justify-center shrink-0`}
      >
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" aria-hidden="true">
          <path
            d="M4 17L10 7L14 13L20 7"
            stroke="#0F2418"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="20" cy="7" r="1.75" fill="#0F2418" />
        </svg>
      </div>

      {showText && (
        <div className="flex flex-col leading-tight min-w-0">
          <span
            className={`${textSizes[size]} font-semibold tracking-tight truncate ${
              isDark ? 'text-white' : 'text-[#111C16] dark:text-white'
            }`}
          >
            NexusERP
          </span>
          <span
            className={`text-[11px] truncate ${
              isDark ? 'text-[#9BB2A5]' : 'text-[#526058] dark:text-[#9BB2A5]'
            }`}
          >
            {subtitle}
          </span>
        </div>
      )}
    </div>
  );
}
