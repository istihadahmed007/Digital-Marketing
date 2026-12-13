import React from 'react';

interface LogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  subtitle?: string;
}

export function Logo({
  className = '',
  size = 'md',
  showText = true,
  subtitle,
}: LogoProps) {
  const iconSizes = {
    sm: 'w-7 h-7',
    md: 'w-9 h-9',
    lg: 'w-11 h-11',
  };

  const textSizes = {
    sm: 'text-base',
    md: 'text-lg',
    lg: 'text-2xl',
  };

  return (
    <div className={`flex items-center gap-2.5 font-bold tracking-tight select-none ${className}`}>
      <div
        className={`${iconSizes[size]} rounded-xl bg-gradient-to-br from-[#1D4ED8] via-[#2563EB] to-[#0284C7] flex items-center justify-center shrink-0 shadow-sm ring-1 ring-white/40`}
      >
        <svg viewBox="0 0 28 28" className="w-5 h-5" fill="none" aria-hidden="true">
          <path
            d="M23.5 5.5L13.5 22.5L11.2 15.8L4.5 13.5L23.5 5.5Z"
            fill="#FFFFFF"
            fillOpacity="0.95"
            stroke="#BAE6FD"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M23.5 5.5L11.2 15.8"
            stroke="#1D4ED8"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {showText && (
        <div className="flex flex-col leading-tight">
          <div className="flex items-center gap-1.5">
            <span className={`${textSizes[size]} font-extrabold tracking-tight text-slate-900 dark:text-white`}>
              Azraq Trips
            </span>
            <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded-md bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-sky-300 border border-blue-200/80 dark:border-blue-800 tracking-wider">
              {subtitle || 'ERP'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
