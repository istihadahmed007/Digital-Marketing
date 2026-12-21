'use client';

import { useActiveWorkspaceId } from '@/components/dashboard/ActiveWorkspace';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  FileText,
  Download,
  Printer,
  Loader2,
  Plane,
  Stamp,
  DollarSign,
  TrendingUp,
  Search,
  Globe,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import {
  getErpReportsData,
  ErpAnalyticsReport,
  OverviewDateRange,
} from '@/lib/actions/erp-overview';
import { getMarketingDashboardMetrics } from '@/lib/actions/dashboard';
import { MarketingDashboardData } from '@/lib/types/dashboard';

export default function ReportsPage() {
  const workspaceId = useActiveWorkspaceId();

  const [dateRange, setDateRange] = useState<OverviewDateRange>('30d');
  const [erpReport, setErpReport] = useState<ErpAnalyticsReport | null>(null);
  const [mktReport, setMktReport] = useState<MarketingDashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = async (range: OverviewDateRange) => {
    setLoading(true);
    try {
      const mktRange = range === '7d' ? '7d' : range === '90d' ? '90d' : '30d';
      const [erp, mkt] = await Promise.all([
        getErpReportsData(workspaceId, range),
        getMarketingDashboardMetrics(workspaceId, mktRange, 'all').catch(() => null),
      ]);
      setErpReport(erp);
      setMktReport(mkt);
    } catch (err) {
      setErpReport(null);
      setMktReport(null);
      console.error('Failed to load reports:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(dateRange);
  }, [workspaceId, dateRange]);

  const formatBdt = (n: number) => `BDT ${Math.round(n || 0).toLocaleString('en-US')}`;

  const handleExportCsv = () => {
    if (!erpReport) return;
    const rows = [
      ['Section', 'Metric', 'Value'],
      ['Period', 'Date Range', erpReport.dateRangeLabel],
      ['Bookings', 'Total Bookings', String(erpReport.bookingSummary.totalBookings)],
      ['Bookings', 'Confirmed Bookings', String(erpReport.bookingSummary.confirmedCount)],
      ['Bookings', 'Total Selling (BDT)', String(erpReport.bookingSummary.totalSellingBdt)],
      ['Bookings', 'Supplier Cost (BDT)', String(erpReport.bookingSummary.totalSupplierCostBdt)],
      ['Bookings', 'Gross Profit (BDT)', String(erpReport.bookingSummary.grossProfitBdt)],
      ['Visas', 'Total Applications', String(erpReport.visaSummary.totalApplications)],
      ['Visas', 'Pending Applications', String(erpReport.visaSummary.pendingCount)],
      ['Visas', 'Approved Applications', String(erpReport.visaSummary.approvedCount)],
      ['Visas', 'Service Revenue (BDT)', String(erpReport.visaSummary.totalServiceFeesBdt)],
      ['Quotations', 'Total Quotes', String(erpReport.quotationSummary.totalQuotes)],
      ['Quotations', 'Accepted Quotes', String(erpReport.quotationSummary.acceptedCount)],
      ['Finance', 'Total Billed (BDT)', String(erpReport.financeSummary.totalBilledBdt)],
      ['Finance', 'Total Collected (BDT)', String(erpReport.financeSummary.totalCollectedBdt)],
      ['Finance', 'Outstanding Receivables (BDT)', String(erpReport.financeSummary.outstandingReceivablesBdt)],
      ['Finance', 'Overdue Receivables (BDT)', String(erpReport.financeSummary.overdueReceivablesBdt)],
      ['Finance', 'Operating Expenses (BDT)', String(erpReport.financeSummary.totalExpensesBdt)],
      ['Finance', 'Unpaid Supplier Payables (BDT)', String(erpReport.financeSummary.unpaidSupplierPayablesBdt)],
    ];

    const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `azraq-erp-report-${dateRange}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-bold rounded-full bg-[#EBF7D8] text-[#2E5A14] border border-[#E5EAE7]">
            <FileText className="w-3.5 h-3.5" />
            Azraq Trips Analytics &amp; Reports
          </span>
          <h1 className="text-2xl font-bold text-[#111C16] mt-1.5">Reports</h1>
          <p className="text-sm text-[#526058] mt-0.5">Review bookings, visas and financial results by date.</p>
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
                onClick={() => setDateRange(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  dateRange === opt.id ? 'bg-[#142E22] text-white' : 'text-[#526058] hover:text-[#111C16]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            onClick={() => loadData(dateRange)}
            className="p-2 rounded-xl bg-white border border-slate-200 text-[#526058] hover:text-[#142E22] cursor-pointer"
            title="Refresh reports"
          >
            <RefreshCw className="w-4 h-4" />
          </button>

          <button
            onClick={handleExportCsv}
            disabled={!erpReport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-white border border-slate-200 text-[#111C16] hover:bg-[#EBF7D8] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#2E5A14]" />
            Export CSV
          </button>

          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-[#142E22] hover:bg-[#1C3D2D] text-white cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / PDF
          </button>
        </div>
      </div>

      {!loading && !erpReport ? (
        <p role="alert">Could not load reports. <button onClick={() => loadData(dateRange)}>Retry</button></p>
      ) : loading || !erpReport ? (
        <div className="flex flex-col items-center justify-center p-20 glass-panel rounded-2xl">
          <Loader2 className="w-8 h-8 text-[#2E5A14] animate-spin mb-3" />
          <p className="text-xs text-[#526058]">Compiling verified business analytics...</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Financial & Receivables Summary */}
          <div className="glass-panel-opaque rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#111C16] flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-[#2E5A14]" />
                Financial &amp; Receivables Summary ({erpReport.dateRangeLabel})
              </h2>
              <Link
                href="/accounting"
                className="text-xs font-semibold text-[#2E5A14] hover:underline flex items-center gap-1"
              >
                Full P&amp;L &amp; Cash-Flow Ledger <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-[11px] font-semibold text-[#526058]">Total Billed</span>
                <p className="text-base font-bold text-[#111C16] mt-1">
                  {formatBdt(erpReport.financeSummary.totalBilledBdt)}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
                <span className="text-[11px] font-semibold text-emerald-700">Collected</span>
                <p className="text-base font-bold text-emerald-800 mt-1">
                  {formatBdt(erpReport.financeSummary.totalCollectedBdt)}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200">
                <span className="text-[11px] font-semibold text-amber-800">Open Receivables</span>
                <p className="text-base font-bold text-amber-900 mt-1">
                  {formatBdt(erpReport.financeSummary.outstandingReceivablesBdt)}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200">
                <span className="text-[11px] font-semibold text-rose-700">Overdue AR</span>
                <p className="text-base font-bold text-rose-800 mt-1">
                  {formatBdt(erpReport.financeSummary.overdueReceivablesBdt)}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-[11px] font-semibold text-[#526058]">Expenses</span>
                <p className="text-base font-bold text-[#111C16] mt-1">
                  {formatBdt(erpReport.financeSummary.totalExpensesBdt)}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#EBF7D8] border border-[#E5EAE7]">
                <span className="text-[11px] font-semibold text-[#2E5A14]">Supplier Payables</span>
                <p className="text-base font-bold text-[#2E5A14] mt-1">
                  {formatBdt(erpReport.financeSummary.unpaidSupplierPayablesBdt)}
                </p>
              </div>
            </div>
          </div>

          {/* Travel Bookings Profitability & Visa Pipeline */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Booking Profitability */}
            <div className="glass-panel-opaque rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#111C16] flex items-center gap-2">
                  <Plane className="w-4 h-4 text-[#2E5A14]" />
                  Booking Profitability ({erpReport.dateRangeLabel})
                </h2>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Margin: {erpReport.bookingSummary.marginPercent}%
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[#526058]">Selling Value</span>
                  <p className="text-sm font-bold text-[#111C16] mt-1">
                    {formatBdt(erpReport.bookingSummary.totalSellingBdt)}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[#526058]">Supplier Cost</span>
                  <p className="text-sm font-bold text-[#111C16] mt-1">
                    {formatBdt(erpReport.bookingSummary.totalSupplierCostBdt)}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <span className="text-emerald-700">Gross Profit</span>
                  <p className="text-sm font-bold text-emerald-800 mt-1">
                    {formatBdt(erpReport.bookingSummary.grossProfitBdt)}
                  </p>
                </div>
              </div>

              {erpReport.bookingSummary.byType.length === 0 ? (
                <p className="text-xs text-[#526058] py-4 text-center">
                  No booking records in this date window.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {erpReport.bookingSummary.byType.map((row) => (
                    <div key={row.type} className="py-2.5 flex items-center justify-between">
                      <span className="font-semibold capitalize text-[#111C16]">
                        {row.type.replace(/_/g, ' ')} ({row.count})
                      </span>
                      <span className="font-mono text-[#526058]">
                        Rev {formatBdt(row.revenueBdt)} • Profit{' '}
                        <strong className="text-emerald-700">{formatBdt(row.profitBdt)}</strong>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Visa & Quotation Pipeline */}
            <div className="glass-panel-opaque rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#111C16] flex items-center gap-2">
                  <Stamp className="w-4 h-4 text-[#2E5A14]" />
                  Visa &amp; Quotation Performance
                </h2>
                <span className="text-xs font-semibold text-[#2E5A14]">
                  Quote Acceptance: {erpReport.quotationSummary.conversionRate}%
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[#526058]">Visas Filed</span>
                  <p className="text-sm font-bold text-[#111C16] mt-1">
                    {erpReport.visaSummary.totalApplications} ({erpReport.visaSummary.pendingCount} pending)
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <span className="text-emerald-700">Visas Approved</span>
                  <p className="text-sm font-bold text-emerald-800 mt-1">
                    {erpReport.visaSummary.approvedCount}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#EBF7D8] border border-[#E5EAE7]">
                  <span className="text-[#2E5A14]">Visa Service Fees</span>
                  <p className="text-sm font-bold text-[#2E5A14] mt-1">
                    {formatBdt(erpReport.visaSummary.totalServiceFeesBdt)}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#526058]">
                  Applications by Stage
                </span>
                {erpReport.visaSummary.byStage.length === 0 ? (
                  <p className="text-xs text-[#526058]">No visa applications recorded yet.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {erpReport.visaSummary.byStage.map((st) => (
                      <span
                        key={st.stage}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 text-xs font-medium text-[#111C16]"
                      >
                        {st.stage.replace(/_/g, ' ')}: <strong>{st.count}</strong>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Real Marketing Telemetry Section (GA4 & Search Console) */}
          {!mktReport && <p role="alert">Marketing data unavailable.</p>}
          {mktReport && (
            <div className="glass-panel-opaque rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#111C16] flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#2E5A14]" />
                  Marketing Telemetry (Real Provider Data Only)
                </h2>
                <Link
                  href="/marketing"
                  className="text-xs font-semibold text-[#2E5A14] hover:underline flex items-center gap-1"
                >
                  Marketing Hub <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="flex items-center justify-between font-semibold text-[#111C16]">
                    <span className="flex items-center gap-1.5">
                      <Globe className="w-4 h-4 text-[#2E5A14]" />
                      Google Analytics 4
                    </span>
                    <span className="uppercase text-[10px] font-bold text-[#2E5A14]">
                      {mktReport.websiteSessions.status}
                    </span>
                  </div>
                  {mktReport.websiteSessions.status === 'connected' ? (
                    <p className="text-lg font-bold text-[#111C16]">
                      {mktReport.websiteSessions.value.totalSessions.toLocaleString()} sessions
                    </p>
                  ) : (
                    <p className="text-[#526058]">{mktReport.websiteSessions.statusMessage}</p>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="flex items-center justify-between font-semibold text-[#111C16]">
                    <span className="flex items-center gap-1.5">
                      <Search className="w-4 h-4 text-[#2E5A14]" />
                      Google Search Console
                    </span>
                    <span className="uppercase text-[10px] font-bold text-[#2E5A14]">
                      {mktReport.organicSearch.status}
                    </span>
                  </div>
                  {mktReport.organicSearch.status === 'connected' ? (
                    <p className="text-lg font-bold text-[#111C16]">
                      {mktReport.organicSearch.value.clicks.toLocaleString()} clicks /{' '}
                      {mktReport.organicSearch.value.impressions.toLocaleString()} impressions
                    </p>
                  ) : (
                    <p className="text-[#526058]">{mktReport.organicSearch.statusMessage}</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
