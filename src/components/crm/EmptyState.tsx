'use client';

import React from 'react';
import Link from 'next/link';
import {
  Building2,
  TrendingUp,
  Clock,
  Users,
  Search,
  CheckCircle2,
  AlertCircle,
  FileText,
  Inbox,
  FolderOpen,
} from 'lucide-react';

type LucideIcon = React.ComponentType<{ className?: string; size?: number | string; strokeWidth?: number }>;

const ICON_MAP: Record<string, LucideIcon> = {
  building: Building2,
  trending: TrendingUp,
  clock: Clock,
  users: Users,
  search: Search,
  check: CheckCircle2,
  alert: AlertCircle,
  file: FileText,
  inbox: Inbox,
  folder: FolderOpen,
};

interface EmptyStateProps {
  icon?: LucideIcon;
  iconName?: string;
  title: string;
  description: string;
  actionLabel?: string;
  actionText?: string;
  actionHref?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  secondaryActionHref?: string;
  onSecondaryAction?: () => void;
}

export function EmptyState({
  icon,
  iconName,
  title,
  description,
  actionLabel,
  actionText,
  actionHref,
  onAction,
  secondaryActionLabel,
  secondaryActionHref,
  onSecondaryAction,
}: EmptyStateProps) {
  const primaryLabel = actionLabel || actionText;
  const ResolvedIcon = (iconName ? ICON_MAP[iconName] : icon) || Inbox;

  return (
    <div className="flex flex-col items-center justify-center p-8 sm:p-12 text-center rounded-2xl border border-dashed border-[#D3DCD6] dark:border-white/15 bg-white dark:bg-[#16231C] my-6">
      <div className="w-12 h-12 rounded-xl bg-[#EBF7D8] dark:bg-[#233B17] flex items-center justify-center text-[#2E5A14] dark:text-[#9AE635] mb-4">
        <ResolvedIcon className="w-6 h-6" strokeWidth={1.5} />
      </div>
      <h3 className="text-base font-semibold text-[#111C16] dark:text-white mb-1.5">{title}</h3>
      <p className="text-xs text-[#6E7D75] dark:text-[#8BA396] max-w-md mb-6 leading-relaxed">
        {description}
      </p>

      <div className="flex flex-wrap items-center justify-center gap-3">
        {primaryLabel && actionHref && (
          <Link
            href={actionHref}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-[#142E22] hover:bg-[#1C3D2D] text-white dark:bg-[#9AE635] dark:hover:bg-[#8CD827] dark:text-[#0E2218] transition-colors cursor-pointer"
          >
            {primaryLabel}
          </Link>
        )}
        {primaryLabel && !actionHref && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-[#142E22] hover:bg-[#1C3D2D] text-white dark:bg-[#9AE635] dark:hover:bg-[#8CD827] dark:text-[#0E2218] transition-colors cursor-pointer"
          >
            {primaryLabel}
          </button>
        )}
        {secondaryActionLabel && secondaryActionHref && (
          <Link
            href={secondaryActionHref}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-white dark:bg-[#16231C] border border-[#E5EAE7] dark:border-white/12 hover:bg-[#F7F9F8] text-[#111C16] dark:text-[#EDF3EF] transition-colors cursor-pointer"
          >
            {secondaryActionLabel}
          </Link>
        )}
        {secondaryActionLabel && !secondaryActionHref && onSecondaryAction && (
          <button
            type="button"
            onClick={onSecondaryAction}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-white dark:bg-[#16231C] border border-[#E5EAE7] dark:border-white/12 hover:bg-[#F7F9F8] text-[#111C16] dark:text-[#EDF3EF] transition-colors cursor-pointer"
          >
            {secondaryActionLabel}
          </button>
        )}
      </div>
    </div>
  );
}
