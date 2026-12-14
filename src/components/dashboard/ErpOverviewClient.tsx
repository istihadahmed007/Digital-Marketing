'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  Users,
  MessageSquarePlus,
  Target,
  Plane,
  Stamp,
  Calendar,
  TrendingUp,
  FileWarning,
  Wallet,
  CheckSquare,
  Activity,
  ArrowRight,
  Loader2,
  Building2,
  Landmark,
  UserCog,
  Filter,
  Plus,
  Receipt,
  ChevronDown,
} from 'lucide-react';
import { ErpOverviewSnapshot } from '@/lib/types/erp';
import {
  getErpOverviewSnapshot,
  OverviewDateRange,
} from '@/lib/actions/erp-overview';

interface ErpOverviewClientProps {
  initialSnapshot: ErpOverviewSnapshot;
  workspaceId: string;
  workspaceName?: string;
}

type ModuleFilter = 'all' | 'crm' | 'operations' | 'finance';
type StatusFilter = 'all' | 'active' | 'pending';

interface KpiCardDef {
  id: string;
  module: Exclude<ModuleFilter, 'all'>;
  label: string;
  value: string | number;
  meta: string;
  href: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  iconBg: string;
  iconColor: string;
}

export function ErpOverviewClient({
  initialSnapshot,
  workspaceId,
  workspaceName = 'NexusERP',
}: ErpOverviewClientProps) {
  const [snapshot, setSnapshot] = useState<ErpOverviewSnapshot>(initialSnapshot);
  const [range, setRange] = useState<OverviewDateRange>('30d');
  const [moduleFilter, setModuleFilter] = useState<ModuleFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const handleApplyFilters = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLoading(true);
    try {
      const effectiveRange: OverviewDateRange =
        fromDate || toDate ? 'custom' : range;
      const updated = await getErpOverviewSnapshot(workspaceId, effectiveRange, {
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        statusFilter,
      });
      setSnapshot(updated);
    } finally {
      setLoading(false);
    }
  };

  const handlePeriodSelect = async (newRange: OverviewDateRange) => {
    setRange(newRange);
    if (newRange !== 'custom') {
      setFromDate('');
      setToDate('');
      setLoading(true);
      try {
        const updated = await getErpOverviewSnapshot(workspaceId, newRange, {
          statusFilter,
        });
        setSnapshot(updated);
      } finally {
        setLoading(false);
      }
    }
  };

  const formatBdt = (value: number) =>
    `৳${Math.round(Number(value || 0)).toLocaleString('en-US')}`;

  const formattedRefreshedAt = useMemo(() => {
    const raw = snapshot.refreshedAt;
    if (!raw) return 'Just now';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return 'Just now';
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`;
  }, [snapshot.refreshedAt]);

  const kpiCards: KpiCardDef[] = [
    {
      id: 'customers',
      module: 'crm',
      label: 'Total customers',
      value: snapshot.totalCustomers.toLocaleString('en-US'),
      meta: 'Unified CRM profiles',
      href: '/customers',
      icon: Users,
      iconBg: 'bg-[#EBF7D8] dark:bg-[#233B17]',
      iconColor: 'text-[#2E5A14] dark:text-[#9AE635]',
    },
    {
      id: 'leads',
      module: 'crm',
      label: 'Active leads',
      value: snapshot.activeLeads.toLocaleString('en-US'),
      meta: 'Open sales pipeline',
      href: '/leads',
      icon: Target,
      iconBg: 'bg-[#E4F5EC] dark:bg-[#173625]',
      iconColor: 'text-[#166534] dark:text-[#6EE7B7]',
    },
    {
      id: 'enquiries',
      module: 'crm',
      label: 'New enquiries',
      value: snapshot.newEnquiries.toLocaleString('en-US'),
      meta: snapshot.dateRange,
      href: '/leads',
      icon: MessageSquarePlus,
      iconBg: 'bg-[#E6F2FB] dark:bg-[#152D40]',
      iconColor: 'text-[#0369A1] dark:text-[#7DD3FC]',
    },
    {
      id: 'bookings',
      module: 'operations',
      label: 'Confirmed bookings',
      value: snapshot.confirmedBookings.toLocaleString('en-US'),
      meta: 'Confirmed & ticketed',
      href: '/bookings',
      icon: Plane,
      iconBg: 'bg-[#142E22] dark:bg-[#1F4735]',
      iconColor: 'text-[#9AE635]',
    },
    {
      id: 'visas',
      module: 'operations',
      label: 'Pending visas',
      value: snapshot.pendingVisaApplications.toLocaleString('en-US'),
      meta: 'In review & processing',
      href: '/visas',
      icon: Stamp,
      iconBg: 'bg-[#FEF3DC] dark:bg-[#3A2B12]',
      iconColor: 'text-[#B45309] dark:text-[#FCD34D]',
    },
    {
      id: 'revenue',
      module: 'finance',
      label: 'Monthly revenue',
      value: formatBdt(snapshot.monthlyRevenueBdt),
      meta: 'Billed in period',
      href: '/invoices',
      icon: TrendingUp,
      iconBg: 'bg-[#E6F6EC] dark:bg-[#153522]',
      iconColor: 'text-[#15803D] dark:text-[#4ADE80]',
    },
    {
      id: 'receivables',
      module: 'finance',
      label: 'Accounts receivable',
      value: formatBdt(snapshot.outstandingInvoicesAmountBdt),
      meta: `${snapshot.outstandingInvoicesCount} open invoices`,
      href: '/invoices',
      icon: FileWarning,
      iconBg: 'bg-[#FDECEC] dark:bg-[#3B1B1B]',
      iconColor: 'text-[#B91C1C] dark:text-[#FCA5A5]',
    },
    {
      id: 'payables',
      module: 'finance',
      label: 'Accounts payable',
      value: formatBdt(snapshot.accountsPayableBdt),
      meta: `${snapshot.accountsPayableCount} open supplier bills`,
      href: '/suppliers',
      icon: Building2,
      iconBg: 'bg-[#FEEEE3] dark:bg-[#3A2214]',
      iconColor: 'text-[#C2410C] dark:text-[#FDBA74]',
    },
    {
      id: 'expenses',
      module: 'finance',
      label: 'Monthly expenses',
      value: formatBdt(snapshot.monthlyExpensesBdt),
      meta: 'Operating spend',
      href: '/expenses',
      icon: Wallet,
      iconBg: 'bg-[#F0F2F1] dark:bg-white/[0.08]',
      iconColor: 'text-[#3F4D46] dark:text-[#CBD5CE]',
    },
    {
      id: 'cash',
      module: 'finance',
      label: 'Cash & bank balance',
      value: formatBdt(snapshot.cashBankBalanceBdt),
      meta: `${snapshot.cashBankAccountsCount} active accounts`,
      href: '/accounting',
      icon: Landmark,
      iconBg: 'bg-[#E4F5F2] dark:bg-[#14332E]',
      iconColor: 'text-[#0F766E] dark:text-[#5EEAD4]',
    },
    {
      id: 'tasks',
      module: 'operations',
      label: 'Pending tasks',
      value: snapshot.pendingTasksCount.toLocaleString('en-US'),
      meta: 'Follow-ups & operations',
      href: '/tasks',
      icon: CheckSquare,
      iconBg: 'bg-[#EDF0FA] dark:bg-[#1E243D]',
      iconColor: 'text-[#3730A3] dark:text-[#A5B4FC]',
    },
    {
      id: 'staff',
      module: 'operations',
      label: 'Active staff',
      value: snapshot.activeStaffCount.toLocaleString('en-US'),
      meta: 'Workspace team members',
      href: '/settings/workspace',
      icon: UserCog,
      iconBg: 'bg-[#EBF7D8] dark:bg-[#233B17]',
      iconColor: 'text-[#2E5A14] dark:text-[#9AE635]',
    },
  ];

  const visibleKpis =
    moduleFilter === 'all'
      ? kpiCards
      : kpiCards.filter((card) => card.module === moduleFilter);

  return (
    <div className="py-5 space-y-5">
      {/* Green Welcome Header Banner */}
      <section className="rounded-2xl bg-[#142E22] px-6 py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border border-[#1E4231]">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-white truncate">
            {workspaceName} Operations
          </h1>
          <p className="text-[13px] text-[#B7C9BF] mt-1">
            Live metrics across customers, bookings, finance, and staff
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            href="/bookings"
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white text-[13px] font-medium transition-colors"
          >
            <Plus className="w-4 h-4 text-[#D3E0D9]" strokeWidth={1.5} />
            <span>New booking</span>
          </Link>
          <Link
            href="/invoices"
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg bg-[#9AE635] hover:bg-[#8CD827] text-[#0E2218] text-[13px] font-medium transition-colors"
          >
            <Receipt className="w-4 h-4 text-[#0E2218]" strokeWidth={1.5} />
            <span>New invoice</span>
          </Link>
        </div>
      </section>

      {/* Filter Toolbar */}
      <form
        onSubmit={handleApplyFilters}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-center"
      >
        <div className="relative">
          <select
            aria-label="Period"
            value={range}
            onChange={(e) => handlePeriodSelect(e.target.value as OverviewDateRange)}
            className="w-full h-9 pl-3 pr-8 rounded-lg bg-white dark:bg-[#16231C] border border-[#E5EAE7] dark:border-white/12 text-[13px] text-[#111C16] dark:text-white appearance-none focus:outline-hidden focus:ring-2 focus:ring-[#142E22]/15 focus:border-[#142E22] cursor-pointer"
          >
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
            <option value="month">This month</option>
            <option value="custom">Custom range</option>
          </select>
          <ChevronDown
            className="w-4 h-4 text-[#6E7D75] pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
            strokeWidth={1.5}
          />
        </div>

        <div className="relative">
          <select
            aria-label="Module"
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value as ModuleFilter)}
            className="w-full h-9 pl-3 pr-8 rounded-lg bg-white dark:bg-[#16231C] border border-[#E5EAE7] dark:border-white/12 text-[13px] text-[#111C16] dark:text-white appearance-none focus:outline-hidden focus:ring-2 focus:ring-[#142E22]/15 focus:border-[#142E22] cursor-pointer"
          >
            <option value="all">All modules</option>
            <option value="crm">Customers &amp; leads</option>
            <option value="operations">Operations &amp; staff</option>
            <option value="finance">Finance &amp; cash</option>
          </select>
          <ChevronDown
            className="w-4 h-4 text-[#6E7D75] pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
            strokeWidth={1.5}
          />
        </div>

        <div className="relative">
          <select
            aria-label="Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="w-full h-9 pl-3 pr-8 rounded-lg bg-white dark:bg-[#16231C] border border-[#E5EAE7] dark:border-white/12 text-[13px] text-[#111C16] dark:text-white appearance-none focus:outline-hidden focus:ring-2 focus:ring-[#142E22]/15 focus:border-[#142E22] cursor-pointer"
          >
            <option value="all">All statuses</option>
            <option value="active">Confirmed / active</option>
            <option value="pending">Pending / due</option>
          </select>
          <ChevronDown
            className="w-4 h-4 text-[#6E7D75] pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
            strokeWidth={1.5}
          />
        </div>

        <input
          type="date"
          aria-label="From date"
          value={fromDate}
          onChange={(e) => {
            setFromDate(e.target.value);
            setRange('custom');
          }}
          className="w-full h-9 px-3 rounded-lg bg-white dark:bg-[#16231C] border border-[#E5EAE7] dark:border-white/12 text-[13px] text-[#111C16] dark:text-white tabular-nums focus:outline-hidden focus:ring-2 focus:ring-[#142E22]/15 focus:border-[#142E22]"
        />

        <input
          type="date"
          aria-label="To date"
          value={toDate}
          onChange={(e) => {
            setToDate(e.target.value);
            setRange('custom');
          }}
          className="w-full h-9 px-3 rounded-lg bg-white dark:bg-[#16231C] border border-[#E5EAE7] dark:border-white/12 text-[13px] text-[#111C16] dark:text-white tabular-nums focus:outline-hidden focus:ring-2 focus:ring-[#142E22]/15 focus:border-[#142E22]"
        />

        <button
          type="submit"
          disabled={loading}
          className="w-full h-9 px-4 rounded-lg bg-[#142E22] hover:bg-[#1C3D2D] text-white text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
          ) : (
            <Filter className="w-4 h-4" strokeWidth={1.5} />
          )}
          <span>Apply</span>
        </button>
      </form>

      {/* Section Subheader */}
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 pt-1">
        <h2 className="text-base font-semibold text-[#111C16] dark:text-white">
          Dashboard
        </h2>
        <p className="text-[12px] font-mono text-[#6E7D75] dark:text-[#8BA396] tabular-nums">
          Last refreshed {formattedRefreshedAt}
        </p>
      </div>

      {/* Responsive 3x4 Grid of 12 KPI Cards */}
      <section
        aria-label="Key performance indicators"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        {visibleKpis.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.id}
              href={card.href}
              className="group bg-white dark:bg-[#16231C] border border-[#E5EAE7] dark:border-white/10 rounded-2xl p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:border-[#B8C7BE] dark:hover:border-white/25 transition-colors flex flex-col justify-between"
            >
              <div className="flex items-start justify-between gap-3">
                <span className="text-[13px] font-medium text-[#526058] dark:text-[#A7BDB1]">
                  {card.label}
                </span>
                <span
                  className={`w-9 h-9 rounded-xl ${card.iconBg} flex items-center justify-center shrink-0`}
                >
                  <Icon className={`w-[18px] h-[18px] ${card.iconColor}`} strokeWidth={1.5} />
                </span>
              </div>

              <div className="mt-3">
                <p className="text-2xl sm:text-[26px] font-semibold tracking-tight text-[#111C16] dark:text-white tabular-nums leading-tight">
                  {card.value}
                </p>
                <p className="text-[12px] text-[#6E7D75] dark:text-[#8BA396] mt-1 truncate">
                  {card.meta}
                </p>
              </div>
            </Link>
          );
        })}
      </section>

      {/* Operational Lists: Upcoming Travel Dates & Recent Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-1">
        {/* Upcoming Travel Dates */}
        <section className="bg-white dark:bg-[#16231C] border border-[#E5EAE7] dark:border-white/10 rounded-2xl p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-[#111C16] dark:text-white flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#526058] dark:text-[#9AE635]" strokeWidth={1.5} />
              <span>Upcoming travel dates</span>
            </h2>
            <Link
              href="/bookings"
              className="text-xs font-medium text-[#142E22] dark:text-[#9AE635] hover:underline flex items-center gap-1"
            >
              <span>All bookings</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
            </Link>
          </div>

          {snapshot.upcomingTravelDates.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6E7D75] border border-dashed border-[#E5EAE7] dark:border-white/12 rounded-xl">
              No upcoming travel departures scheduled
            </div>
          ) : (
            <div className="divide-y divide-[#EFF3F1] dark:divide-white/10">
              {snapshot.upcomingTravelDates.map((item) => (
                <div
                  key={item.bookingId}
                  className="py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[#111C16] dark:text-white truncate">
                      {item.customerName} — {item.destination}
                    </p>
                    <p className="text-[11px] text-[#6E7D75] dark:text-[#8BA396] font-mono mt-0.5">
                      {item.bookingReference} • {item.bookingType}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-medium text-[#111C16] dark:text-white tabular-nums block">
                      {new Date(item.travelStartDate).toLocaleDateString()}
                    </span>
                    <span className="inline-block mt-0.5 px-2 py-0.5 text-[11px] rounded-md bg-[#EBF7D8] dark:bg-[#233B17] text-[#2E5A14] dark:text-[#9AE635] capitalize">
                      {item.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Activities */}
        <section className="bg-white dark:bg-[#16231C] border border-[#E5EAE7] dark:border-white/10 rounded-2xl p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-[#111C16] dark:text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#526058] dark:text-[#9AE635]" strokeWidth={1.5} />
              <span>Recent activities</span>
            </h2>
            <Link
              href="/customers"
              className="text-xs font-medium text-[#142E22] dark:text-[#9AE635] hover:underline flex items-center gap-1"
            >
              <span>Customer profiles</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
            </Link>
          </div>

          {snapshot.recentActivities.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6E7D75] border border-dashed border-[#E5EAE7] dark:border-white/12 rounded-xl">
              No recent workspace activities recorded
            </div>
          ) : (
            <div className="divide-y divide-[#EFF3F1] dark:divide-white/10">
              {snapshot.recentActivities.map((act) => (
                <div key={act.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-[#111C16] dark:text-white truncate">
                      {act.title}
                    </p>
                    {act.description && (
                      <p className="text-[11px] text-[#6E7D75] dark:text-[#8BA396] line-clamp-1 mt-0.5">
                        {act.description}
                      </p>
                    )}
                  </div>
                  <div className="text-right shrink-0 text-[11px] text-[#6E7D75] dark:text-[#8BA396]">
                    <span className="px-2 py-0.5 rounded-md bg-[#F2F5F3] dark:bg-white/[0.08] font-mono text-[10px]">
                      {act.type}
                    </span>
                    <div className="mt-1 tabular-nums">
                      {new Date(act.created_at).toLocaleDateString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
