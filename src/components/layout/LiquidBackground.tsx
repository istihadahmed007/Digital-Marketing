'use client';

import React from 'react';

export type BackgroundVariant = 'silk-ribbon' | 'glass-wave' | 'ice-fluid';

interface LiquidBackgroundProps {
  initialVariant?: BackgroundVariant;
  className?: string;
  showSwitcher?: boolean;
}

export function LiquidBackground({
  className = '',
}: LiquidBackgroundProps) {
  return (
    <div
      className={`absolute inset-0 pointer-events-none overflow-hidden select-none z-0 bg-[#F7F9F8] dark:bg-[#0D1511] ${className}`}
      aria-hidden="true"
    />
  );
}
