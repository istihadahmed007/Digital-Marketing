'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  getInvoices,
  createCustomerInvoice,
  recordCustomerPayment,
  getPaymentsAndReceipts,
  issueCustomerRefund,
  getBankCashAccounts,
} from '@/lib/actions/accounting';
import { getUnifiedCustomers } from '@/lib/actions/customers';
import {
  Invoice,
  InvoiceStatus,
  Payment,
  PaymentMethod,
  Receipt as ReceiptRecord,
  RefundRecord,
  BankCashAccount,
} from '@/lib/types/erp';
import { Contact } from '@/lib/types/crm';
import {
  Receipt,
  Plus,
  Search,
  Loader2,
  X,
  CheckCircle2,
  AlertCircle,
  CreditCard,
  Printer,
  RotateCcw,
  Trash2,
} from 'lucide-react';

function InvoicesAndPaymentsInner() {
  const searchParams = useSearchParams();
  const preContactId = searchParams.get('contactId') || '';
  const preBookingId = searchParams.get('bookingId') || '';
  const preVisaId = searchParams.get('visaId') || '';
  const preQuotationId = searchParams.get('quotationId') || '';
  const preTitle = searchParams.get('title') || '';
  const preAmount = Number(searchParams.get('amount') || 0);
  const preCurrency = searchParams.get('currency') || 'BDT';

  const [workspaceId] = useState<string>(() =>
    typeof window !== 'undefined'
      ? localStorage.getItem('nexusmark_active_workspace') || 'ws-default'
      : 'ws-default'
  );

  const [tab, setTab] = useState<'invoices' | 'payments' | 'receipts' | 'refunds'> (searchParams.get('tab')==='payments'?'payments':searchParams.get('tab')==='receipts'?'receipts':searchParams.get('tab')==='refunds'?'refunds':'invoices');
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [banks, setBanks] = useState<BankCashAccount[]>([]);
  const [customers, setCustomers] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<InvoiceStatus | 'all'>('all');

  // Create Invoice Modal
  const [invModalOpen, setInvModalOpen] = useState(Boolean(preContactId));
  const [contactId, setContactId] = useState(preContactId);
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date(Date.now() + 7 * 86400000);
    return d.toISOString().slice(0, 10);
  });
  const [currency, setCurrency] = useState(preCurrency);
  const [exchangeRate, setExchangeRate] = useState(preCurrency === 'BDT' ? 1 : Number(searchParams.get('exchangeRate')) || 1);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [customerNotes, setCustomerNotes] = useState('');
  const [items, setItems] = useState<Array<{ description: string; quantity: number; unit_price: number; tax_rate: number }>>([
    {
      description: preTitle || 'Travel / Visa Service',
      quantity: 1,
      unit_price: preAmount || 0,
      tax_rate: 0,
    },
  ]);

  // Record Payment Modal (with deterministic per-modal idempotency key for duplicate click protection!)
  const [payInvoice, setPayInvoice] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('bank_transfer');
  const [payBankId, setPayBankId] = useState('');
  const [payRef, setPayRef] = useState('');
  const [payIdempotencyKey, setPayIdempotencyKey] = useState('');

  // Refund Modal
  const [refundPayment, setRefundPayment] = useState<Payment | null>(null);
  const [refundAmount, setRefundAmount] = useState(0);
  const [refundReason, setRefundReason] = useState('');
  const [refundIdempKey, setRefundIdempKey] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [postingError, setPostingError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [invList, prRes, bankList, custRes] = await Promise.all([
      getInvoices(workspaceId, { search, status: statusFilter }),
      getPaymentsAndReceipts(workspaceId),
      getBankCashAccounts(workspaceId),
      getUnifiedCustomers(workspaceId, { pageSize: 100 }),
    ]);
    setInvoices(invList);
    setPayments(prRes.payments);
    setReceipts(prRes.receipts);
    setRefunds(prRes.refunds);
    const activeBanks = bankList.filter(b => b.is_active);
    setBanks(activeBanks);
    setPayBankId(id => activeBanks.some(b => b.id === id) ? id : activeBanks[0]?.id || '');
    setCustomers(custRes.customers);
    setLoading(false);
  }, [workspaceId, search, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const closeInvoice = () => {
    setInvModalOpen(false);
    if (preContactId) window.history.replaceState(null, '', '/invoices');
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const res = await createCustomerInvoice(workspaceId, {
      contact_id: contactId,
      booking_id: preBookingId || null,
      visa_application_id: preVisaId || null,
      quotation_id: preQuotationId || null,
      due_date: dueDate,
      currency,
      exchange_rate: exchangeRate,
      discount_amount: discountAmount,
      customer_notes: customerNotes,
      issueImmediately: true,
      items,
    });
    setSaving(false);
    if (!res.success) {
      if (res.invoice) {
        closeInvoice();
        setFeedback(null);
        setPostingError(res.error || 'Review the saved record before retrying.');
        await loadData();
        return;
      }
      setError(res.error || 'Failed to create invoice.');
      return;
    }
    closeInvoice();
    setFeedback(`Invoice ${res.invoice?.invoice_number} issued and posted to Accounts Receivable.`);
    await loadData();
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInvoice) return;
    setError(null);
    setSaving(true);
    const res = await recordCustomerPayment(workspaceId, {
      invoice_id: payInvoice.id,
      bank_account_id: payBankId || null,
      amount: payAmount,
      payment_method: payMethod,
      reference_number: payRef,
      idempotency_key: payIdempotencyKey,
    });
    setSaving(false);
    if (!res.success) {
      if (res.payment) {
        setPayInvoice(null);
        setFeedback(null);
        setPostingError(res.error || 'Review the saved record before retrying.');
        await loadData();
        return;
      }
      setError(res.error || 'Payment failed.');
      return;
    }
    setPayInvoice(null);
    setFeedback(
      `Payment ${res.payment?.payment_number} recorded and official receipt ${res.receipt?.receipt_number} generated.`
    );
    await loadData();
  };

  const handleRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundPayment) return;
    setError(null);
    setSaving(true);
    const res = await issueCustomerRefund(workspaceId, {
      payment_id: refundPayment.id,
      amount: refundAmount,
      reason: refundReason,
      idempotency_key: refundIdempKey,
    });
    setSaving(false);
    if (!res.success) {
      setError(res.error || 'Refund failed.');
      return;
    }
    setRefundPayment(null);
    setFeedback(`Refund ${res.refund?.refund_number} processed and posted to General Ledger.`);
    await loadData();
  };

  const totalOutstandingBdt = invoices
    .filter((i) => i.status !== 'void')
    .reduce((acc, i) => acc + Number(i.balance_due || 0) * Number(i.exchange_rate || 1), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Invoices &amp; payments</h1>
          <p className="text-xs text-slate-500 mt-0.5">Create invoices, record payments and check outstanding balances.</p>
        </div>

        <button
          id="new-invoice-btn"
          onClick={() => {
            setError(null);
            setContactId('');
            setCustomerNotes('');
            setCurrency('BDT');
            setExchangeRate(1);
            setDiscountAmount(0);
            setDueDate(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
            setItems([{ description: '', quantity: 1, unit_price: 0, tax_rate: 0 }]);
            setInvModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs rounded-xl erp-btn-primary cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Create Invoice</span>
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="glass-panel p-4">
          <span className="text-[11px] font-semibold text-slate-500">Invoices Issued</span>
          <p className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">{invoices.length}</p>
        </div>
        <div className="glass-panel p-4">
          <span className="text-[11px] font-semibold text-slate-500">Outstanding Receivables</span>
          <p className="text-xl font-extrabold text-rose-600 mt-0.5">
            ৳{totalOutstandingBdt.toLocaleString()}
          </p>
        </div>
        <div className="glass-panel p-4">
          <span className="text-[11px] font-semibold text-slate-500">Receipts Generated</span>
          <p className="text-xl font-extrabold text-emerald-600 mt-0.5">{receipts.length}</p>
        </div>
        <div className="glass-panel p-4">
          <span className="text-[11px] font-semibold text-slate-500">Processed Refunds</span>
          <p className="text-xl font-extrabold text-slate-700 dark:text-slate-200 mt-0.5">{refunds.length}</p>
        </div>
      </div>

      {postingError && <div role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{postingError}</div>}
      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            {feedback}
          </span>
          <button onClick={() => setFeedback(null)} className="font-bold">✕</button>
        </div>
      )}

      {/* Tabs & Filters */}
      <div className="glass-panel p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: 'invoices', label: `Invoices (${invoices.length})` },
            { key: 'payments', label: `Payments (${payments.filter((p) => p.direction === 'inbound').length})` },
            { key: 'receipts', label: `Receipts (${receipts.length})` },
            { key: 'refunds', label: `Refunds (${refunds.length})` },
          ].map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key as any)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                tab === t.key ? 'bg-[#142E22] text-white' : 'erp-btn-secondary'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'invoices' && (
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Invoice #..."
                className="pl-9 pr-3 py-1.5 text-xs erp-input"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-1.5 text-xs erp-input"
            >
              <option value="all">All Statuses</option>
              <option value="issued">Issued</option>
              <option value="partially_paid">Partially Paid</option>
              <option value="paid">Paid</option>
              <option value="overdue">Overdue</option>
            </select>
          </div>
        )}
      </div>

      {loading ? (
        <div className="glass-panel-opaque p-12 flex flex-col items-center justify-center gap-2">
          <Loader2 className="w-6 h-6 text-[#2E5A14] animate-spin" />
          <p className="text-xs text-slate-500">Loading billing ledger...</p>
        </div>
      ) : tab === 'invoices' ? (
        invoices.length === 0 ? (
          <div className="glass-panel-opaque p-12 text-center space-y-3">
            <Receipt className="w-8 h-8 text-[#2E5A14] mx-auto" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">No invoices found</h2>
            <p className="text-xs text-slate-500">Create your first customer invoice to post automatically to Accounts Receivable and Revenue.</p>
          </div>
        ) : (
          <div className="glass-panel-opaque overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/70 text-slate-600 font-semibold">
                <tr>
                  <th className="p-3.5">Invoice #</th>
                  <th className="p-3.5">Customer</th>
                  <th className="p-3.5">Issue / Due</th>
                  <th className="p-3.5">Total</th>
                  <th className="p-3.5">Paid</th>
                  <th className="p-3.5">Balance Due</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-[#EBF7D8]">
                    <td className="p-3.5 font-mono font-bold text-[#2E5A14]">{inv.invoice_number}</td>
                    <td className="p-3.5">
                      {inv.contact ? (
                        <Link href={`/customers/${inv.contact.id}`} className="font-bold hover:text-[#142E22]">
                          {inv.contact.first_name} {inv.contact.last_name}
                        </Link>
                      ) : (
                        <span>Customer</span>
                      )}
                    </td>
                    <td className="p-3.5 text-slate-600">
                      {inv.issue_date} → {inv.due_date}
                    </td>
                    <td className="p-3.5 font-bold">
                      {inv.currency} {Number(inv.total_amount).toLocaleString()}
                    </td>
                    <td className="p-3.5 text-emerald-700 font-semibold">
                      {inv.currency} {Number(inv.amount_paid).toLocaleString()}
                    </td>
                    <td className="p-3.5 font-extrabold text-rose-600">
                      {inv.currency} {Number(inv.balance_due).toLocaleString()}
                    </td>
                    <td className="p-3.5">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-[#EBF7D8] text-[#2E5A14]">
                        {inv.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="p-3.5 text-right space-x-2">
                      {Number(inv.balance_due) > 0 && ['issued', 'partially_paid', 'overdue'].includes(inv.status) && (
                        <button
                          onClick={() => {
                            setError(null);
                            setPayRef('');
                            setError(null);
                            setPayInvoice(inv);
                            setPayAmount(Number(inv.balance_due));
                            setPayIdempotencyKey(`pay_${inv.id}_${Date.now()}`);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg erp-btn-primary text-xs cursor-pointer"
                        >
                          <CreditCard className="w-3 h-3" />
                          <span>Record Payment</span>
                        </button>
                      )}
                      <button
                        onClick={() => window.print()}
                        className="p-1.5 rounded-lg erp-btn-secondary cursor-pointer"
                        title="Print Invoice"
                      >
                        <Printer className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : tab === 'payments' ? (
        <div className="glass-panel-opaque overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/70 text-slate-600 font-semibold">
              <tr>
                <th className="p-3.5">Payment #</th>
                <th className="p-3.5">Date</th>
                <th className="p-3.5">Method &amp; Ref</th>
                <th className="p-3.5">Amount</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Refund</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payments
                .filter((p) => p.direction === 'inbound')
                .map((p) => (
                  <tr key={p.id}>
                    <td className="p-3.5 font-mono font-bold text-[#2E5A14]">{p.payment_number}</td>
                    <td className="p-3.5">{p.payment_date}</td>
                    <td className="p-3.5 capitalize">
                      {p.payment_method.replace('_', ' ')}
                      {p.reference_number ? ` (${p.reference_number})` : ''}
                    </td>
                    <td className="p-3.5 font-extrabold">
                      {p.currency} {Number(p.amount).toLocaleString()}
                    </td>
                    <td className="p-3.5 uppercase text-[11px] font-bold text-emerald-700">{p.status}</td>
                    <td className="p-3.5 text-right">
                      {p.status === 'completed' && (
                        <button
                          onClick={() => {
                            setError(null);
                            setRefundPayment(p);
                            setRefundAmount(Number(p.amount));
                            setRefundReason('');
                            setRefundIdempKey(`rfd_${p.id}_${Date.now()}`);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg erp-btn-secondary text-rose-600 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Issue Refund</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ) : tab === 'receipts' ? (
        <div className="glass-panel-opaque overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/70 text-slate-600 font-semibold">
              <tr>
                <th className="p-3.5">Receipt #</th>
                <th className="p-3.5">Issued At</th>
                <th className="p-3.5">Payment Method</th>
                <th className="p-3.5">Amount</th>
                <th className="p-3.5 text-right">Print</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {receipts.map((r) => (
                <tr key={r.id}>
                  <td className="p-3.5 font-mono font-bold text-emerald-700">{r.receipt_number}</td>
                  <td className="p-3.5">{new Date(r.issued_at).toLocaleString()}</td>
                  <td className="p-3.5 capitalize">{r.payment_method.replace('_', ' ')}</td>
                  <td className="p-3.5 font-extrabold">
                    {r.currency} {Number(r.amount).toLocaleString()}
                  </td>
                  <td className="p-3.5 text-right">
                    <button onClick={() => window.print()} className="p-1.5 rounded-lg erp-btn-secondary cursor-pointer">
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="glass-panel-opaque overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/70 text-slate-600 font-semibold">
              <tr>
                <th className="p-3.5">Refund #</th>
                <th className="p-3.5">Date</th>
                <th className="p-3.5">Reason</th>
                <th className="p-3.5">Amount</th>
                <th className="p-3.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {refunds.map((rf) => (
                <tr key={rf.id}>
                  <td className="p-3.5 font-mono font-bold text-rose-700">{rf.refund_number}</td>
                  <td className="p-3.5">{rf.refund_date}</td>
                  <td className="p-3.5">{rf.reason}</td>
                  <td className="p-3.5 font-extrabold">
                    {rf.currency} {Number(rf.amount).toLocaleString()}
                  </td>
                  <td className="p-3.5 uppercase text-[11px] font-bold">{rf.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Invoice Modal */}
      {invModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50">
          <div className="w-full max-w-2xl glass-panel-opaque p-6 max-h-[90vh] overflow-y-auto space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Create Customer Invoice</h2>
              <button onClick={() => closeInvoice()} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                <span>{error}</span>
              </div>
            )}
            <form onSubmit={handleCreateInvoice} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Customer *</label>
                  <select
                    disabled={Boolean(preBookingId)} value={contactId}
                    onChange={(e) => setContactId(e.target.value)}
                    className="w-full px-3 py-2 erp-input"
                    required
                  >
                    <option value="">Select Customer...</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.first_name} {c.last_name} ({c.email})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Due Date *</label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 erp-input"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Currency</label>
                  <select
                    disabled={Boolean(preBookingId)} value={currency}
                    onChange={(e) => {
                      setCurrency(e.target.value);
                      if (e.target.value === 'BDT') setExchangeRate(1);
                    }}
                    className="w-full px-3 py-2 erp-input"
                  >
                    <option value="BDT">BDT (৳)</option>
                    <option value="USD">USD ($)</option>
                    <option value="SAR">SAR</option>
                    <option value="AED">AED</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">BDT Exchange Rate</label>
                  <input
                    type="number"
                    step="0.0001" min="0.0001"
                    disabled={Boolean(preBookingId) || currency === 'BDT'}
                    value={exchangeRate}
                    onChange={(e) => setExchangeRate(Number(e.target.value) || 1)}
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold">Invoice Line Items</span>
                  <button
                    type="button"
                    onClick={() =>
                      setItems((prev) => [...prev, { description: '', quantity: 1, unit_price: 0, tax_rate: 0 }])
                    }
                    className="text-[#2E5A14] font-bold hover:underline cursor-pointer"
                  >
                    + Add Line
                  </button>
                </div>
                {items.map((it, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={it.description}
                      onChange={(e) =>
                        setItems((prev) => prev.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))
                      }
                      placeholder="Description"
                      className="col-span-6 px-2.5 py-1.5 erp-input"
                      required
                    />
                    <input
                      type="number"
                      min="1"
                      value={it.quantity}
                      onChange={(e) =>
                        setItems((prev) => prev.map((x, i) => (i === idx ? { ...x, quantity: Number(e.target.value) } : x)))
                      }
                      className="col-span-2 px-2 py-1.5 erp-input"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01" value={it.unit_price}
                      onChange={(e) =>
                        setItems((prev) => prev.map((x, i) => (i === idx ? { ...x, unit_price: Number(e.target.value) } : x)))
                      }
                      placeholder="Unit Price"
                      className="col-span-3 px-2 py-1.5 erp-input"
                      required
                    />
                    <button
                      type="button"
                      disabled={items.length <= 1}
                      onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 text-slate-400 hover:text-rose-600 flex justify-center items-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Discount</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01" value={discountAmount}
                    onChange={(e) => setDiscountAmount(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Customer Notes</label>
                  <input
                    type="text"
                    value={customerNotes}
                    onChange={(e) => setCustomerNotes(e.target.value)}
                    placeholder="Bank details / payment instructions"
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => closeInvoice()} className="px-4 py-2 rounded-xl erp-btn-secondary cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl erp-btn-primary cursor-pointer">
                  {saving ? 'Posting...' : 'Issue Invoice & Post to Ledger'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Payment Modal */}
      {payInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50">
          <div className="w-full max-w-md glass-panel-opaque p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Record Payment — {payInvoice.invoice_number}
              </h2>
              <button onClick={() => setPayInvoice(null)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">{error}</div>
            )}
            <form onSubmit={handleRecordPayment} className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Amount ({payInvoice.currency}) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01" max={payInvoice.balance_due}
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 erp-input"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Deposit Into Cash / Bank Register *</label>
                <select
                  required value={payBankId}
                  onChange={(e) => setPayBankId(e.target.value)}
                  className="w-full px-3 py-2 erp-input"
                >
                  {banks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.currency})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Payment Method *</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 erp-input"
                >
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="cash">Cash</option>
                  <option value="bkash">bKash</option>
                  <option value="nagad">Nagad</option>
                  <option value="card">Debit / Credit Card</option>
                  <option value="cheque">Cheque</option>
                  <option value="online_gateway">Online Gateway</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Transaction / Reference #</label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="TRX / Cheque #"
                  className="w-full px-3 py-2 erp-input"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPayInvoice(null)} className="px-4 py-2 rounded-xl erp-btn-secondary cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl erp-btn-primary cursor-pointer">
                  {saving ? 'Recording...' : 'Confirm Payment & Generate Receipt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Issue Refund Modal */}
      {refundPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50">
          <div className="w-full max-w-md glass-panel-opaque p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Issue Audited Refund — {refundPayment.payment_number}
              </h2>
              <button onClick={() => setRefundPayment(null)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">{error}</div>
            )}
            <form onSubmit={handleRefund} className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Refund Amount ({refundPayment.currency}) *</label>
                <input
                  type="number"
                  step="0.01"
                  max={refundPayment.amount}
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 erp-input"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Reason for Refund *</label>
                <textarea
                  rows={2}
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="Flight cancelled by airline / visa declined..."
                  className="w-full px-3 py-2 erp-input"
                  required
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRefundPayment(null)} className="px-4 py-2 rounded-xl erp-btn-secondary cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-rose-600 text-white font-semibold cursor-pointer">
                  {saving ? 'Processing...' : 'Confirm & Post Refund'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function InvoicesPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-xs text-slate-500">Loading invoices...</div>}>
      <RouteContent />
    </Suspense>
  );
}

function RouteContent(){return <InvoicesAndPaymentsInner key={useSearchParams().toString()} />}
