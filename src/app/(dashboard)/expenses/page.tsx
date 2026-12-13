'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  getExpenses,
  recordExpense,
  getBankCashAccounts,
} from '@/lib/actions/accounting';
import { Expense, ExpenseCategory, BankCashAccount } from '@/lib/types/erp';
import {
  Wallet,
  Plus,
  Search,
  Loader2,
  X,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

export default function ExpensesPage() {
  const [workspaceId] = useState<string>(() =>
    typeof window !== 'undefined'
      ? localStorage.getItem('nexusmark_active_workspace') || 'ws-default'
      : 'ws-default'
  );

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [banks, setBanks] = useState<BankCashAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | 'all'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [category, setCategory] = useState<ExpenseCategory>('operations');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState(0);
  const [currency, setCurrency] = useState('BDT');
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentStatus, setPaymentStatus] = useState<'paid' | 'unpaid'>('paid');
  const [bankId, setBankId] = useState('');
  const [description, setDescription] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [expList, bankList] = await Promise.all([
      getExpenses(workspaceId, { category: categoryFilter, search }),
      getBankCashAccounts(workspaceId),
    ]);
    setExpenses(expList);
    setBanks(bankList);
    if (bankList[0] && !bankId) setBankId(bankList[0].id);
    setLoading(false);
  }, [workspaceId, categoryFilter, search, bankId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totalExpensesBdt = expenses.reduce(
    (s, e) => s + Number(e.amount || 0) * Number(e.exchange_rate || 1),
    0
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const res = await recordExpense(workspaceId, {
      category,
      title,
      description,
      amount,
      currency,
      expense_date: expenseDate,
      payment_status: paymentStatus,
      bank_account_id: bankId || null,
    });
    setSaving(false);
    if (!res.success) {
      setError(res.error || 'Could not record expense.');
      return;
    }
    setModalOpen(false);
    setTitle('');
    setAmount(0);
    setDescription('');
    setFeedback(`Expense ${res.expense?.expense_number} recorded and posted to General Ledger.`);
    await loadData();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Expenses
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Track business operating expenses in BDT with automatic double-entry General Ledger posting.
          </p>
        </div>

        <button
          id="new-expense-btn"
          onClick={() => {
            setError(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs rounded-xl erp-btn-primary cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Record Expense</span>
        </button>
      </div>

      <div className="glass-panel p-4 flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-600">Total Filtered Operating Expenses (BDT)</span>
        <span className="text-lg font-extrabold text-slate-900 dark:text-white">
          ৳{totalExpensesBdt.toLocaleString()}
        </span>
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

      <div className="glass-panel p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search expense title or number..."
            className="w-full pl-9 pr-3 py-2 text-xs erp-input"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as any)}
          className="px-3 py-2 text-xs erp-input"
        >
          <option value="all">All Categories</option>
          <option value="operations">Office &amp; Operations</option>
          <option value="rent_utilities">Rent &amp; Utilities</option>
          <option value="salaries">Salaries &amp; Commissions</option>
          <option value="marketing">Marketing &amp; Ads</option>
          <option value="software">Software &amp; GDS Fees</option>
          <option value="bank_charges">Bank &amp; Gateway Charges</option>
        </select>
      </div>

      {loading ? (
        <div className="glass-panel-opaque p-12 flex flex-col items-center justify-center gap-2">
          <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
          <p className="text-xs text-slate-500">Loading expenses...</p>
        </div>
      ) : expenses.length === 0 ? (
        <div className="glass-panel-opaque p-12 text-center space-y-3">
          <Wallet className="w-8 h-8 text-blue-600 mx-auto" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">No expenses recorded yet</h2>
          <p className="text-xs text-slate-500">Record rent, salaries, marketing, or office expenses to track monthly cash flow and P&amp;L accurately.</p>
          <button onClick={() => setModalOpen(true)} className="px-4 py-2 text-xs rounded-xl erp-btn-primary cursor-pointer">
            + Record Expense
          </button>
        </div>
      ) : (
        <div className="glass-panel-opaque overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/70 text-slate-600 font-semibold">
              <tr>
                <th className="p-3.5">Expense #</th>
                <th className="p-3.5">Date</th>
                <th className="p-3.5">Title</th>
                <th className="p-3.5">Category</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {expenses.map((exp) => (
                <tr key={exp.id} className="hover:bg-blue-50/30">
                  <td className="p-3.5 font-mono font-bold text-blue-700">{exp.expense_number}</td>
                  <td className="p-3.5">{exp.expense_date}</td>
                  <td className="p-3.5 font-semibold text-slate-900 dark:text-white">{exp.title}</td>
                  <td className="p-3.5 capitalize">{exp.category.replace('_', ' ')}</td>
                  <td className="p-3.5">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-50 text-emerald-700">
                      {exp.payment_status}
                    </span>
                  </td>
                  <td className="p-3.5 text-right font-extrabold">
                    {exp.currency === 'BDT' ? '৳' : `${exp.currency} `}
                    {Number(exp.amount).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
          <div className="w-full max-w-md glass-panel-opaque p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold">Record Operating Expense</h2>
              <button onClick={() => setModalOpen(false)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                <span>{error}</span>
              </div>
            )}
            <form onSubmit={handleSave} className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Expense Title *</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Banani Office Rent - December"
                  className="w-full px-3 py-2 erp-input"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold mb-1">Category *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    className="w-full px-3 py-2 erp-input"
                  >
                    <option value="operations">Operations</option>
                    <option value="rent_utilities">Rent &amp; Utilities</option>
                    <option value="salaries">Salaries</option>
                    <option value="marketing">Marketing</option>
                    <option value="software">Software</option>
                    <option value="bank_charges">Bank Charges</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Expense Date *</label>
                  <input
                    type="date"
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="w-full px-3 py-2 erp-input"
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold mb-1">Amount (BDT) *</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={amount || ''}
                    onChange={(e) => setAmount(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 erp-input"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Payment Status</label>
                  <select
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as any)}
                    className="w-full px-3 py-2 erp-input"
                  >
                    <option value="paid">Paid Immediately</option>
                    <option value="unpaid">Unpaid (Accrued AP)</option>
                  </select>
                </div>
              </div>
              {paymentStatus === 'paid' && (
                <div>
                  <label className="block font-semibold mb-1">Paid From Cash / Bank Register</label>
                  <select
                    value={bankId}
                    onChange={(e) => setBankId(e.target.value)}
                    className="w-full px-3 py-2 erp-input"
                  >
                    {banks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-semibold mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 erp-input"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl erp-btn-secondary cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl erp-btn-primary cursor-pointer">
                  {saving ? 'Posting...' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
