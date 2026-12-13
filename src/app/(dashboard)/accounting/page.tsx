'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  getChartOfAccountsWithBalances,
  createCustomAccount,
  getJournalEntries,
  postJournalEntry,
  getBankCashAccounts,
  createBankCashAccount,
  getSupplierPayables,
  recordSupplierPayableBill,
  settleSupplierPayable,
  getInvoices,
  getPaymentsAndReceipts,
  reconcilePaymentTransaction,
  getFinancialReports,
} from '@/lib/actions/accounting';
import { getSuppliers } from '@/lib/actions/suppliers';
import {
  AccountType,
  ChartOfAccount,
  JournalEntry,
  BankCashAccount,
  SupplierPayable,
  Supplier,
  Invoice,
  Payment,
  ProfitAndLossReport,
  CashFlowReport,
} from '@/lib/types/erp';
import {
  Plus,
  Loader2,
  CheckCircle2,
  AlertCircle,
  X,
  CheckCheck,
  Trash2,
} from 'lucide-react';

type AccountingTab = 'coa' | 'journal' | 'arap' | 'reconciliation' | 'statements';

function AccountingWorkspaceInner() {
  const searchParams = useSearchParams();
  const initialTab =
    searchParams.get('tab') === 'payables'
      ? 'arap'
      : ((searchParams.get('tab') as AccountingTab) || 'coa');

  const [workspaceId] = useState<string>(() =>
    typeof window !== 'undefined'
      ? localStorage.getItem('nexusmark_active_workspace') || 'ws-default'
      : 'ws-default'
  );

  const [tab, setTab] = useState<AccountingTab>(initialTab);
  const [accounts, setAccounts] = useState<ChartOfAccount[]>([]);
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [banks, setBanks] = useState<BankCashAccount[]>([]);
  const [payables, setPayables] = useState<SupplierPayable[]>([]);
  const [receivables, setReceivables] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [pnl, setPnl] = useState<ProfitAndLossReport | null>(null);
  const [cashFlow, setCashFlow] = useState<CashFlowReport | null>(null);
  const [loading, setLoading] = useState(true);

  const [periodStart, setPeriodStart] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [periodEnd, setPeriodEnd] = useState(() => new Date().toISOString().slice(0, 10));

  // Manual Journal Entry Modal
  const [jeModalOpen, setJeModalOpen] = useState(false);
  const [jeDesc, setJeDesc] = useState('');
  const [jeLines, setJeLines] = useState<Array<{ account_id: string; debit: number; credit: number }>>([
    { account_id: '', debit: 0, credit: 0 },
    { account_id: '', debit: 0, credit: 0 },
  ]);

  // Add Account Modal
  const [accModalOpen, setAccModalOpen] = useState(false);
  const [accCode, setAccCode] = useState('');
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<AccountType>('expense');

  // Add Bank/Cash Account Modal
  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [bankNameInput, setBankNameInput] = useState('');
  const [bankType, setBankType] = useState<'bank' | 'cash' | 'mobile_banking'>('bank');
  const [bankOpening, setBankOpening] = useState(0);

  // Record Supplier Payable Bill Modal
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [billSupplierId, setBillSupplierId] = useState('');
  const [billDueDate, setBillDueDate] = useState(() => new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10));
  const [billAmount, setBillAmount] = useState(0);
  const [billNotes, setBillNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [coa, jeList, bankList, apList, invList, prRes, supList, reports] = await Promise.all([
      getChartOfAccountsWithBalances(workspaceId),
      getJournalEntries(workspaceId),
      getBankCashAccounts(workspaceId),
      getSupplierPayables(workspaceId),
      getInvoices(workspaceId),
      getPaymentsAndReceipts(workspaceId),
      getSuppliers(workspaceId),
      getFinancialReports(workspaceId, periodStart, periodEnd),
    ]);
    setAccounts(coa);
    setEntries(jeList);
    setBanks(bankList);
    setPayables(apList);
    setReceivables(invList.filter((i) => Number(i.balance_due) > 0 && i.status !== 'void'));
    setPayments(prRes.payments);
    setSuppliers(supList);
    setPnl(reports.profitAndLoss);
    setCashFlow(reports.cashFlow);
    setLoading(false);
  }, [workspaceId, periodStart, periodEnd]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const jeTotalDebit = jeLines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const jeTotalCredit = jeLines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  const isJeBalanced = Math.round(jeTotalDebit * 100) === Math.round(jeTotalCredit * 100) && jeTotalDebit > 0;

  const handlePostJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const res = await postJournalEntry(workspaceId, {
      description: jeDesc,
      lines: jeLines,
    });
    setSaving(false);
    if (!res.success) {
      setError(res.error || 'Journal entry rejected.');
      return;
    }
    setJeModalOpen(false);
    setJeDesc('');
    setFeedback(`Balanced journal entry ${res.entry?.entry_number} posted to General Ledger.`);
    await loadAll();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Double-Entry Accounting Ledger
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Authoritative BDT General Ledger with Chart of Accounts, balanced Journal Entries, Customer Receivables (AR), Supplier Payables (AP), Bank Reconciliation, and P&amp;L / Cash-Flow statements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            onClick={() => {
              setError(null);
              setAccModalOpen(true);
            }}
            className="px-3 py-2 rounded-xl erp-btn-secondary cursor-pointer"
          >
            + GL Account
          </button>
          <button
            onClick={() => {
              setError(null);
              setBankModalOpen(true);
            }}
            className="px-3 py-2 rounded-xl erp-btn-secondary cursor-pointer"
          >
            + Cash / Bank Register
          </button>
          <button
            onClick={() => {
              setError(null);
              setBillModalOpen(true);
            }}
            className="px-3 py-2 rounded-xl erp-btn-secondary cursor-pointer"
          >
            + Supplier Payable Bill
          </button>
          <button
            id="new-journal-entry-btn"
            onClick={() => {
              setError(null);
              setJeModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl erp-btn-primary cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Post Journal Entry</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            {feedback}
          </span>
          <button onClick={() => setFeedback(null)} className="font-bold">✕</button>
        </div>
      )}

      {/* Accounting Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {[
          { key: 'coa', label: `Chart of Accounts (${accounts.length})` },
          { key: 'journal', label: `General Ledger & Journals (${entries.length})` },
          { key: 'arap', label: `Receivables (AR) & Payables (AP)` },
          { key: 'reconciliation', label: `Cash, Bank & Reconciliation (${banks.length})` },
          { key: 'statements', label: `P&L and Cash-Flow Reports` },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key as AccountingTab)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 cursor-pointer ${
              tab === t.key ? 'bg-blue-600 text-white' : 'erp-btn-secondary'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="glass-panel-opaque p-12 flex flex-col items-center justify-center gap-2">
          <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
          <p className="text-xs text-slate-500">Loading General Ledger...</p>
        </div>
      ) : tab === 'coa' ? (
        <div className="glass-panel-opaque overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/70 text-slate-600 font-semibold">
              <tr>
                <th className="p-3.5">Code</th>
                <th className="p-3.5">Account Name</th>
                <th className="p-3.5">Type</th>
                <th className="p-3.5">Subtype</th>
                <th className="p-3.5 text-right">Ledger Balance (BDT)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {accounts.map((acc) => (
                <tr key={acc.id} className="hover:bg-blue-50/30">
                  <td className="p-3.5 font-mono font-bold text-blue-700">{acc.code}</td>
                  <td className="p-3.5 font-semibold text-slate-900 dark:text-white">{acc.name}</td>
                  <td className="p-3.5 uppercase text-[10px] font-bold text-slate-600">{acc.account_type}</td>
                  <td className="p-3.5 capitalize text-slate-500">{acc.subtype.replace('_', ' ')}</td>
                  <td className="p-3.5 text-right font-mono font-bold">
                    ৳{Number(acc.balance_bdt || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : tab === 'journal' ? (
        <div className="space-y-3">
          {entries.length === 0 ? (
            <div className="glass-panel-opaque p-10 text-center text-xs text-slate-500">
              No journal entries posted yet. Invoices, payments, refunds, expenses, and manual journals automatically post balanced entries here.
            </div>
          ) : (
            entries.map((je) => (
              <div key={je.id} className="glass-panel-opaque p-4 space-y-2.5 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <div>
                    <span className="font-mono font-bold text-blue-700">{je.entry_number}</span>
                    <span className="mx-2 text-slate-300">•</span>
                    <span className="font-bold text-slate-900 dark:text-white">{je.description}</span>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-slate-500">
                    <span>{je.entry_date}</span>
                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold uppercase">
                      Balanced: {je.currency} {Number(je.total_debit).toLocaleString()}
                    </span>
                  </div>
                </div>
                <table className="w-full text-left">
                  <thead className="text-[11px] text-slate-400">
                    <tr>
                      <th className="py-1">Account</th>
                      <th className="py-1 text-right">Debit (BDT)</th>
                      <th className="py-1 text-right">Credit (BDT)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {(je.lines || []).map((l) => (
                      <tr key={l.id}>
                        <td className="py-1.5 font-medium">
                          {l.account_code ? `${l.account_code} — ` : ''}
                          {l.account_name || l.description}
                        </td>
                        <td className="py-1.5 text-right font-mono">
                          {l.base_debit_bdt > 0 ? `৳${Number(l.base_debit_bdt).toLocaleString()}` : '—'}
                        </td>
                        <td className="py-1.5 text-right font-mono">
                          {l.base_credit_bdt > 0 ? `৳${Number(l.base_credit_bdt).toLocaleString()}` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))
          )}
        </div>
      ) : tab === 'arap' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
          <div className="glass-panel-opaque p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Customer Accounts Receivable ({receivables.length} Open)
            </h2>
            {receivables.length === 0 ? (
              <p className="text-slate-500 py-4">No outstanding customer receivables.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {receivables.map((inv) => (
                  <div key={inv.id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <span className="font-mono font-bold text-blue-700">{inv.invoice_number}</span>
                      <p className="text-slate-500">Due: {inv.due_date}</p>
                    </div>
                    <span className="font-extrabold text-rose-600">
                      {inv.currency} {Number(inv.balance_due).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="glass-panel-opaque p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Supplier Accounts Payable ({payables.filter((p) => p.balance_due > 0).length} Open)
            </h2>
            {payables.length === 0 ? (
              <p className="text-slate-500 py-4">No supplier payable bills recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {payables.map((bill) => (
                  <div key={bill.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold text-blue-700">{bill.bill_number}</span>
                      <p className="text-slate-500">
                        {bill.supplier?.name || 'Supplier'} • Due {bill.due_date}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold">
                        {bill.currency} {Number(bill.balance_due).toLocaleString()}
                      </span>
                      {bill.balance_due > 0 && (
                        <button
                          onClick={async () => {
                            const res = await settleSupplierPayable(workspaceId, {
                              payable_id: bill.id,
                              amount: Number(bill.balance_due),
                              payment_method: 'bank_transfer',
                              idempotency_key: `spay_${bill.id}_${Date.now()}`,
                            });
                            if (res.success) {
                              setFeedback(`Settled supplier bill ${bill.bill_number}.`);
                              await loadAll();
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg erp-btn-primary text-xs cursor-pointer"
                        >
                          Pay Bill
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : tab === 'reconciliation' ? (
        <div className="space-y-6 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {banks.map((b) => (
              <div key={b.id} className="glass-panel-opaque p-5 space-y-1.5">
                <span className="text-[10px] uppercase font-bold text-blue-700">{b.account_type.replace('_', ' ')}</span>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{b.name}</h3>
                <p className="text-lg font-extrabold text-emerald-700">
                  {b.currency} {Number(b.current_balance).toLocaleString()}
                </p>
              </div>
            ))}
          </div>

          <div className="glass-panel-opaque p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Bank &amp; Cash Transaction Reconciliation
            </h2>
            {payments.length === 0 ? (
              <p className="text-slate-500 py-4">No payment transactions awaiting reconciliation.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <span className="font-mono font-bold text-blue-700">{p.payment_number}</span>
                      <span className="mx-2 text-slate-300">•</span>
                      <span className="uppercase font-semibold">{p.direction}</span>
                      <span className="text-slate-500"> ({p.payment_date})</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold">
                        {p.currency} {Number(p.amount).toLocaleString()}
                      </span>
                      {p.is_reconciled ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                          <CheckCheck className="w-3.5 h-3.5" /> Reconciled
                        </span>
                      ) : (
                        <button
                          onClick={async () => {
                            await reconcilePaymentTransaction(workspaceId, p.id);
                            setFeedback(`Reconciled transaction ${p.payment_number}.`);
                            await loadAll();
                          }}
                          className="px-2.5 py-1 rounded-lg erp-btn-secondary cursor-pointer"
                        >
                          Mark Reconciled
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-5 text-xs">
          <div className="glass-panel p-4 flex flex-wrap items-center gap-3">
            <span className="font-bold">Financial Period:</span>
            <input
              type="date"
              value={periodStart}
              onChange={(e) => setPeriodStart(e.target.value)}
              className="px-3 py-1.5 erp-input"
            />
            <span>to</span>
            <input
              type="date"
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
              className="px-3 py-1.5 erp-input"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {pnl && (
              <div className="glass-panel-opaque p-6 space-y-3">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Profit &amp; Loss Statement (BDT)
                </h2>
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <div className="flex justify-between font-bold">
                    <span>Total Revenue</span>
                    <span className="text-emerald-700">৳{pnl.totalRevenueBdt.toLocaleString()}</span>
                  </div>
                  {pnl.revenueLines.map((r) => (
                    <div key={r.code} className="flex justify-between text-slate-500 pl-3">
                      <span>{r.code} — {r.name}</span>
                      <span>৳{r.amountBdt.toLocaleString()}</span>
                    </div>
                  ))}
                  <div className="flex justify-between font-bold pt-2">
                    <span>Cost of Bookings (Supplier COGS)</span>
                    <span>৳{pnl.totalCogsBdt.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between font-extrabold text-blue-700 pt-2 border-t border-slate-100">
                    <span>Gross Profit</span>
                    <span>৳{pnl.grossProfitBdt.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between font-bold pt-2">
                    <span>Operating Expenses</span>
                    <span>৳{pnl.totalOperatingExpensesBdt.toLocaleString()}</span>
                  </div>
                  {pnl.operatingExpenseLines.map((e) => (
                    <div key={e.code} className="flex justify-between text-slate-500 pl-3">
                      <span>{e.code} — {e.name}</span>
                      <span>৳{e.amountBdt.toLocaleString()}</span>
                    </div>
                  ))}
                  <div className="flex justify-between text-sm font-extrabold pt-3 border-t border-slate-200">
                    <span>Net Profit / (Loss)</span>
                    <span className={pnl.netProfitBdt >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
                      ৳{pnl.netProfitBdt.toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {cashFlow && (
              <div className="glass-panel-opaque p-6 space-y-3">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Cash-Flow Statement (BDT)
                </h2>
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="flex justify-between">
                    <span>Opening Cash &amp; Bank</span>
                    <span className="font-mono font-semibold">৳{cashFlow.openingCashBdt.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700">
                    <span>+ Inbound Customer Collections</span>
                    <span className="font-mono font-semibold">৳{cashFlow.inboundCustomerPaymentsBdt.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-rose-600">
                    <span>- Customer Refunds</span>
                    <span className="font-mono font-semibold">৳{cashFlow.outboundRefundsBdt.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-rose-600">
                    <span>- Supplier Bill Settlements</span>
                    <span className="font-mono font-semibold">৳{cashFlow.outboundSupplierPaymentsBdt.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-rose-600">
                    <span>- Paid Operating Expenses</span>
                    <span className="font-mono font-semibold">৳{cashFlow.outboundExpensesBdt.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between font-bold pt-2 border-t border-slate-100">
                    <span>Net Period Cash Movement</span>
                    <span>৳{cashFlow.netCashMovementBdt.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-sm font-extrabold text-blue-700 pt-2 border-t border-slate-200">
                    <span>Current Closing Cash &amp; Bank Balance</span>
                    <span>৳{cashFlow.closingCashBdt.toLocaleString()}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Manual Double-Entry Journal Modal */}
      {jeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
          <div className="w-full max-w-2xl glass-panel-opaque p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold">Post Balanced Journal Entry</h2>
              <button onClick={() => setJeModalOpen(false)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                <span>{error}</span>
              </div>
            )}
            <form onSubmit={handlePostJournal} className="space-y-3.5">
              <div>
                <label className="block font-semibold mb-1">Journal Narration / Description *</label>
                <input
                  type="text"
                  value={jeDesc}
                  onChange={(e) => setJeDesc(e.target.value)}
                  placeholder="e.g. Owner capital injection / Period adjustment"
                  className="w-full px-3 py-2 erp-input"
                  required
                />
              </div>

              <div className="space-y-2">
                {jeLines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={line.account_id}
                      onChange={(e) =>
                        setJeLines((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, account_id: e.target.value } : x))
                        )
                      }
                      className="col-span-6 px-2.5 py-2 erp-input"
                      required
                    >
                      <option value="">Select Account...</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.code} — {a.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={line.debit || ''}
                      onChange={(e) =>
                        setJeLines((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, debit: Number(e.target.value) || 0, credit: 0 } : x
                          )
                        )
                      }
                      placeholder="Debit (BDT)"
                      className="col-span-3 px-2.5 py-2 erp-input"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={line.credit || ''}
                      onChange={(e) =>
                        setJeLines((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, credit: Number(e.target.value) || 0, debit: 0 } : x
                          )
                        )
                      }
                      placeholder="Credit (BDT)"
                      className="col-span-2 px-2.5 py-2 erp-input"
                    />
                    <button
                      type="button"
                      disabled={jeLines.length <= 2}
                      onClick={() => setJeLines((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 text-slate-400 hover:text-rose-600 flex justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setJeLines((prev) => [...prev, { account_id: '', debit: 0, credit: 0 }])}
                  className="text-blue-700 font-bold hover:underline cursor-pointer"
                >
                  + Add Journal Line
                </button>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                <span className={`font-bold ${isJeBalanced ? 'text-emerald-700' : 'text-rose-600'}`}>
                  Debit: ৳{jeTotalDebit.toFixed(2)} | Credit: ৳{jeTotalCredit.toFixed(2)}{' '}
                  {isJeBalanced ? '(Balanced)' : '(Unbalanced)'}
                </span>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setJeModalOpen(false)} className="px-4 py-2 rounded-xl erp-btn-secondary cursor-pointer">
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving || !isJeBalanced}
                    className="px-5 py-2 rounded-xl erp-btn-primary disabled:opacity-45 cursor-pointer"
                  >
                    Post Entry
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Custom GL Account Modal */}
      {accModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
          <div className="w-full max-w-md glass-panel-opaque p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="text-base font-bold">Add Chart of Accounts Ledger</h2>
              <button onClick={() => setAccModalOpen(false)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSaving(true);
                const res = await createCustomAccount(workspaceId, {
                  code: accCode,
                  name: accName,
                  account_type: accType,
                });
                setSaving(false);
                if (res.success) {
                  setAccModalOpen(false);
                  setAccCode('');
                  setAccName('');
                  setFeedback('Added custom ledger account.');
                  await loadAll();
                } else {
                  setError(res.error || 'Failed');
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block font-semibold mb-1">Account Code *</label>
                <input
                  type="text"
                  value={accCode}
                  onChange={(e) => setAccCode(e.target.value)}
                  placeholder="e.g. 5500"
                  className="w-full px-3 py-2 erp-input"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Account Name *</label>
                <input
                  type="text"
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder="e.g. Embassy Courier & Visa Handling"
                  className="w-full px-3 py-2 erp-input"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Account Type *</label>
                <select
                  value={accType}
                  onChange={(e) => setAccType(e.target.value as AccountType)}
                  className="w-full px-3 py-2 erp-input"
                >
                  <option value="asset">Asset</option>
                  <option value="liability">Liability</option>
                  <option value="equity">Equity</option>
                  <option value="revenue">Revenue</option>
                  <option value="expense">Expense</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAccModalOpen(false)} className="px-4 py-2 rounded-xl erp-btn-secondary cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl erp-btn-primary cursor-pointer">
                  Save Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Bank / Cash Account Modal */}
      {bankModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
          <div className="w-full max-w-md glass-panel-opaque p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="text-base font-bold">Add Cash / Bank Register</h2>
              <button onClick={() => setBankModalOpen(false)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSaving(true);
                const res = await createBankCashAccount(workspaceId, {
                  name: bankNameInput,
                  account_type: bankType,
                  opening_balance: bankOpening,
                });
                setSaving(false);
                if (res.success) {
                  setBankModalOpen(false);
                  setBankNameInput('');
                  setBankOpening(0);
                  setFeedback('Cash/Bank register created.');
                  await loadAll();
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block font-semibold mb-1">Register Name *</label>
                <input
                  type="text"
                  value={bankNameInput}
                  onChange={(e) => setBankNameInput(e.target.value)}
                  placeholder="e.g. BRAC Bank Corporate BDT / bKash Merchant"
                  className="w-full px-3 py-2 erp-input"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Type</label>
                <select
                  value={bankType}
                  onChange={(e) => setBankType(e.target.value as any)}
                  className="w-full px-3 py-2 erp-input"
                >
                  <option value="bank">Bank Account</option>
                  <option value="cash">Cash Desk</option>
                  <option value="mobile_banking">Mobile Banking (bKash / Nagad)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Opening Balance (BDT)</label>
                <input
                  type="number"
                  min="0"
                  value={bankOpening}
                  onChange={(e) => setBankOpening(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 erp-input"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setBankModalOpen(false)} className="px-4 py-2 rounded-xl erp-btn-secondary cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl erp-btn-primary cursor-pointer">
                  Save Register
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Supplier Payable Bill Modal */}
      {billModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
          <div className="w-full max-w-md glass-panel-opaque p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="text-base font-bold">Record Supplier Payable Bill (AP)</h2>
              <button onClick={() => setBillModalOpen(false)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSaving(true);
                const res = await recordSupplierPayableBill(workspaceId, {
                  supplier_id: billSupplierId,
                  due_date: billDueDate,
                  total_amount: billAmount,
                  notes: billNotes,
                });
                setSaving(false);
                if (res.success) {
                  setBillModalOpen(false);
                  setBillAmount(0);
                  setFeedback(`Recorded supplier bill ${res.payable?.bill_number} and posted COGS/AP journal.`);
                  await loadAll();
                } else {
                  setError(res.error || 'Failed');
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block font-semibold mb-1">Supplier *</label>
                <select
                  value={billSupplierId}
                  onChange={(e) => setBillSupplierId(e.target.value)}
                  className="w-full px-3 py-2 erp-input"
                  required
                >
                  <option value="">Select Supplier...</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Due Date *</label>
                <input
                  type="date"
                  value={billDueDate}
                  onChange={(e) => setBillDueDate(e.target.value)}
                  className="w-full px-3 py-2 erp-input"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Bill Amount (BDT) *</label>
                <input
                  type="number"
                  min="1"
                  value={billAmount || ''}
                  onChange={(e) => setBillAmount(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 erp-input"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Notes</label>
                <input
                  type="text"
                  value={billNotes}
                  onChange={(e) => setBillNotes(e.target.value)}
                  placeholder="Ticket settlement batch..."
                  className="w-full px-3 py-2 erp-input"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setBillModalOpen(false)} className="px-4 py-2 rounded-xl erp-btn-secondary cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl erp-btn-primary cursor-pointer">
                  Save Supplier Bill
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AccountingPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-xs text-slate-500">Loading accounting ledger...</div>}>
      <AccountingWorkspaceInner />
    </Suspense>
  );
}
