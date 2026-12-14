import React from 'react';

export interface GlassTabItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  badge?: string | number;
}

export interface GlassTabsProps {
  tabs: GlassTabItem[];
  activeTab: string;
  onChange: (id: string) => void;
  className?: string;
}

export function GlassTabs({
  tabs,
  activeTab,
  onChange,
  className = '',
}: GlassTabsProps) {
  return (
    <div
      role="tablist"
      className={`inline-flex p-1 bg-[#F2F5F3] dark:bg-[#111B16] rounded-xl border border-[#E5EAE7] dark:border-white/10 ${className}`}
    >
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={`flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors duration-150 cursor-pointer select-none ${
              isActive
                ? 'bg-[#142E22] text-white dark:bg-[#9AE635] dark:text-[#0E2218]'
                : 'text-[#4A5951] dark:text-[#A7BDB1] hover:text-[#111C16] dark:hover:text-white hover:bg-white/70 dark:hover:bg-white/[0.06]'
            }`}
          >
            {tab.icon && <span className="w-3.5 h-3.5 shrink-0">{tab.icon}</span>}
            <span>{tab.label}</span>
            {tab.badge !== undefined && (
              <span
                className={`px-1.5 py-0.5 rounded-md text-[11px] font-mono tabular-nums ${
                  isActive
                    ? 'bg-white/15 text-white dark:bg-[#0E2218]/15 dark:text-[#0E2218]'
                    : 'bg-[#E5EAE7] text-[#4A5951] dark:bg-white/10 dark:text-[#A7BDB1]'
                }`}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
