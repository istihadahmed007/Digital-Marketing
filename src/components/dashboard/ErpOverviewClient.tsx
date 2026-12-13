'use client';

import React, { useState } from 'react';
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
  AlertTriangle,
  Activity,
  ArrowRight,
  RefreshCw,
  Loader2,
  BarChart3,
} from 'lucide-react';
import { ErpOverviewSnapshot } from '@/lib/types/erp';
import {
  getErpOverviewSnapshot,
  OverviewDateRange,
} from '@/lib/actions/erp-overview';

interface ErpOverviewClientProps {
  initialSnapshot: ErpOverviewSnapshot;
  workspaceId: string;
}

export function ErpOverviewClient({
  initialSnapshot,
  workspaceId,
}: ErpOverviewClientProps) {
  const [snapshot, setSnapshot] = useState<ErpOverviewSnapshot>(initialSnapshot);
  const [range, setRange] = useState<OverviewDateRange>('30d');
  const [loading, setLoading] = useState(false);

  const handleRangeChange = async (newRange: OverviewDateRange) => {
    setRange(newRange);
    setLoading(true);
    try {
      const updated = await getErpOverviewSnapshot(workspaceId, newRange);
      setSnapshot(updated);
    } finally {
      setLoading(false);
    }
  };

  const formatBdt = (value: number) =>
    `BDT ${Math.round(Number(value || 0)).toLocaleString('en-US')}`;

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
            Azraq Trips ERP • Business Overview
          </span>
          <h1 className="text-2xl font-bold text-[#17364A] mt-1.5">
            Operations &amp; Financial Snapshot
          </h1>
          <p className="text-sm text-[#526D7D] mt-0.5">
            Real-time database metrics across customers, travel bookings, visa processing, finance, and automation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-xl bg-white border border-slate-200 shadow-xs">
            {(
              [
                { id: '7d', label: '7D' },
                { id: '30d', label: '30D' },
                { id: '90d', label: '90D' },
                { id: 'month', label: 'This Month' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                onClick={() => handleRangeChange(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  range === opt.id
                    ? 'bg-blue-700 text-white'
                    : 'text-[#526D7D] hover:text-[#17364A]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            onClick={() => handleRangeChange(range)}
            disabled={loading}
            className="p-2 rounded-xl bg-white border border-slate-200 text-[#526D7D] hover:text-blue-700 cursor-pointer"
            title="Refresh overview"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          </button>

          <Link
            href="/reports"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Business Reports
          </Link>
        </div>
      </div>

      {/* Primary KPI Grid — 10 Core Database Counters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <Link href="/customers" className="glass-panel rounded-2xl p-4 hover:border-blue-300 transition">
          <div className="flex items-center justify-between text-xs font-semibold text-[#526D7D]">
            <span>Total Customers</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-[#17364A] mt-2">{snapshot.totalCustomers}</p>
          <p className="text-[11px] text-[#526D7D] mt-1">Unified CRM profiles</p>
        </Link>

        <Link href="/leads" className="glass-panel rounded-2xl p-4 hover:border-blue-300 transition">
          <div className="flex items-center justify-between text-xs font-semibold text-[#526D7D]">
            <span>New Enquiries</span>
            <MessageSquarePlus className="w-4 h-4 text-sky-600" />
          </div>
          <p className="text-2xl font-bold text-sky-700 mt-2">{snapshot.newEnquiries}</p>
          <p className="text-[11px] text-[#526D7D] mt-1">{snapshot.dateRange}</p>
        </Link>

        <Link href="/leads" className="glass-panel rounded-2xl p-4 hover:border-blue-300 transition">
          <div className="flex items-center justify-between text-xs font-semibold text-[#526D7D]">
            <span>Active Leads</span>
            <Target className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-bold text-[#17364A] mt-2">{snapshot.activeLeads}</p>
          <p className="text-[11px] text-[#526D7D] mt-1">Open pipeline</p>
        </Link>

        <Link href="/bookings" className="glass-panel rounded-2xl p-4 hover:border-blue-300 transition">
          <div className="flex items-center justify-between text-xs font-semibold text-[#526D7D]">
            <span>Confirmed Bookings</span>
            <Plane className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-blue-700 mt-2">{snapshot.confirmedBookings}</p>
          <p className="text-[11px] text-[#526D7D] mt-1">Confirmed &amp; ticketed</p>
        </Link>

        <Link href="/visas" className="glass-panel rounded-2xl p-4 hover:border-blue-300 transition">
          <div className="flex items-center justify-between text-xs font-semibold text-[#526D7D]">
            <span>Pending Visas</span>
            <Stamp className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-amber-700 mt-2">{snapshot.pendingVisaApplications}</p>
          <p className="text-[11px] text-[#526D7D] mt-1">In progress / submitted</p>
        </Link>

        <Link href="/invoices" className="glass-panel rounded-2xl p-4 hover:border-blue-300 transition">
          <div className="flex items-center justify-between text-xs font-semibold text-[#526D7D]">
            <span>Monthly Revenue</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-xl font-bold text-emerald-700 mt-2">
            {formatBdt(snapshot.monthlyRevenueBdt)}
          </p>
          <p className="text-[11px] text-[#526D7D] mt-1">Billed this month</p>
        </Link>

        <Link href="/invoices" className="glass-panel rounded-2xl p-4 hover:border-blue-300 transition">
          <div className="flex items-center justify-between text-xs font-semibold text-[#526D7D]">
            <span>Outstanding Invoices</span>
            <FileWarning className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-xl font-bold text-[#17364A] mt-2">
            {formatBdt(snapshot.outstandingInvoicesAmountBdt)}
          </p>
          <p className="text-[11px] text-[#526D7D] mt-1">
            {snapshot.outstandingInvoicesCount} open receivables
          </p>
        </Link>

        <Link href="/expenses" className="glass-panel rounded-2xl p-4 hover:border-blue-300 transition">
          <div className="flex items-center justify-between text-xs font-semibold text-[#526D7D]">
            <span>Monthly Expenses</span>
            <Wallet className="w-4 h-4 text-slate-600" />
          </div>
          <p className="text-xl font-bold text-[#17364A] mt-2">
            {formatBdt(snapshot.monthlyExpensesBdt)}
          </p>
          <p className="text-[11px] text-[#526D7D] mt-1">Operating expenses MTD</p>
        </Link>

        <Link href="/tasks" className="glass-panel rounded-2xl p-4 hover:border-blue-300 transition">
          <div className="flex items-center justify-between text-xs font-semibold text-[#526D7D]">
            <span>Pending Tasks</span>
            <CheckSquare className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-[#17364A] mt-2">{snapshot.pendingTasksCount}</p>
          <p className="text-[11px] text-[#526D7D] mt-1">Follow-ups &amp; operations</p>
        </Link>

        <Link href="/automations" className="glass-panel rounded-2xl p-4 hover:border-rose-300 transition">
          <div className="flex items-center justify-between text-xs font-semibold text-[#526D7D]">
            <span>Automation Failures</span>
            <AlertTriangle
              className={`w-4 h-4 ${
                snapshot.automationFailuresCount > 0 ? 'text-rose-600' : 'text-emerald-600'
              }`}
            />
          </div>
          <p
            className={`text-2xl font-bold mt-2 ${
              snapshot.automationFailuresCount > 0 ? 'text-rose-600' : 'text-emerald-600'
            }`}
          >
            {snapshot.automationFailuresCount}
          </p>
          <p className="text-[11px] text-[#526D7D] mt-1">{snapshot.dateRange}</p>
        </Link>
      </div>

      {/* Upcoming Travel Dates & Recent Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upcoming Travel Dates */}
        <div className="glass-panel-opaque rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#17364A] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-600" />
              Upcoming Travel Dates
            </h2>
            <Link
              href="/bookings"
              className="text-xs font-semibold text-blue-700 hover:underline flex items-center gap-1"
            >
              All Bookings <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {snapshot.upcomingTravelDates.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#526D7D] border border-dashed border-slate-200 rounded-xl">
              No upcoming travel departures scheduled yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {snapshot.upcomingTravelDates.map((item) => (
                <div
                  key={item.bookingId}
                  className="py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#17364A] truncate">
                      {item.customerName} — {item.destination}
                    </p>
                    <p className="text-[11px] text-[#526D7D] font-mono">
                      {item.bookingReference} • {item.bookingType}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-semibold text-blue-700 block">
                      {new Date(item.travelStartDate).toLocaleDateString()}
                    </span>
                    <span className="inline-block px-2 py-0.5 text-[10px] rounded-full bg-blue-50 text-blue-700 capitalize">
                      {item.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Activities */}
        <div className="glass-panel-opaque rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#17364A] flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-600" />
              Recent Activities
            </h2>
            <Link
              href="/customers"
              className="text-xs font-semibold text-blue-700 hover:underline flex items-center gap-1"
            >
              Customer Profiles <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {snapshot.recentActivities.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#526D7D] border border-dashed border-slate-200 rounded-xl">
              No recent workspace activities recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {snapshot.recentActivities.map((act) => (
                <div key={act.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#17364A] truncate">{act.title}</p>
                    {act.description && (
                      <p className="text-[11px] text-[#526D7D] line-clamp-1">{act.description}</p>
                    )}
                  </div>
                  <div className="text-right shrink-0 text-[11px] text-[#526D7D]">
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 font-mono text-[10px] uppercase">
                      {act.type}
                    </span>
                    <div className="mt-0.5">
                      {new Date(act.created_at).toLocaleDateString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
