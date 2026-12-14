import React from 'react';
import { DealStage, LeadStatus, LifecycleStage, TaskPriority, TaskStatus } from '@/lib/types/crm';

interface StatusBadgeProps {
  status: LeadStatus | LifecycleStage | DealStage | TaskPriority | TaskStatus | string;
  type?: 'lead_status' | 'lifecycle_stage' | 'deal_stage' | 'priority' | 'task_status' | 'tag';
}

export function StatusBadge({ status, type = 'lead_status' }: StatusBadgeProps) {
  const getBadgeStyle = () => {
    switch (status) {
      // Deal stages
      case 'closed_won':
        return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
      case 'closed_lost':
        return 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300 border-rose-200 dark:border-rose-800';
      case 'proposal':
      case 'negotiation':
        return 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 border-amber-200 dark:border-amber-800';
      case 'qualified':
      case 'sql':
      case 'opportunity':
        return 'bg-[#EBF7D8] text-[#2E5A14] dark:bg-[#233B17] dark:text-[#9AE635] border-[#D4E8B6] dark:border-[#375C24]';
      case 'lead':
      case 'mql':
      case 'new':
        return 'bg-[#E4F5EC] text-[#166534] dark:bg-[#173625] dark:text-[#6EE7B7] border-[#C6EBD4] dark:border-[#225436]';
      case 'contacted':
      case 'in_progress':
        return 'bg-[#F2F5F3] text-[#142E22] dark:bg-white/[0.08] dark:text-[#EDF3EF] border-[#D3DCD6] dark:border-white/15';
      case 'completed':
      case 'customer':
        return 'bg-[#E4F5F2] text-[#0F766E] dark:bg-[#14332E] dark:text-[#5EEAD4] border-[#C2E8E1] dark:border-[#1E4D45]';
      case 'unqualified':
      case 'cancelled':
        return 'bg-[#F2F5F3] text-[#6E7D75] dark:bg-white/[0.06] dark:text-[#8BA396] border-[#E5EAE7] dark:border-white/10';
      // Priority
      case 'urgent':
        return 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border-rose-300 dark:border-rose-800 font-semibold';
      case 'high':
        return 'bg-orange-50 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300 border-orange-200 dark:border-orange-800';
      case 'medium':
        return 'bg-[#FEF3DC] text-[#B45309] dark:bg-[#3A2B12] dark:text-[#FCD34D] border-[#F8DFAB] dark:border-[#5C441D]';
      case 'low':
        return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700';
      default:
        return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700';
    }
  };

  const formatText = (text: string) => {
    return text.replace(/_/g, ' ');
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium capitalize border ${getBadgeStyle()}`}
    >
      {formatText(status)}
    </span>
  );
}
