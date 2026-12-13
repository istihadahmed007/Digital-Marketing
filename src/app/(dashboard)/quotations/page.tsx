'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  getQuotations,
  createQuotation,
  updateQuotationStatus,
} from '@/lib/actions/quotations';
import { getUnifiedCustomers } from '@/lib/actions/customers';
import { Quotation, QuotationItemType, QuotationStatus } from '@/lib/types/erp';
import { Contact } from '@/lib/types/crm';
import {
  FileSpreadsheet,
  Plus,
  Search,
  Send,
  Loader2,
  X,
  CheckCircle2,
  AlertCircle,
  Plane,
  Receipt,
  Trash2,
} from 'lucide-react';

interface DraftLine {
  item_type: QuotationItemType;
  description: string;
  quantity: number;
  unit_price: number;
  supplier_unit_cost: number;
  tax_rate: number;
}

function QuotationsWorkspaceInner() {
  const searchParams = useSearchParams();
  const preContactId = searchParams.get('contactId') || '';
  const preEnquiryId = searchParams.get('enquiryId') || '';
  const preTitle = searchParams.get('title') || '';

  const [workspaceId] = useState<string>(() =>
    typeof window !== 'undefined'
      ? localStorage.getItem('nexusmark_active_workspace') || 'ws-default'
      : 'ws-default'
  );

  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [customers, setCustomers] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<QuotationStatus | 'all'>('all');

  const [modalOpen, setModalOpen] = useState(Boolean(preContactId));
  const [contactId, setContactId] = useState(preContactId);
  const [enquiryId] = useState(preEnquiryId);
  const [title, setTitle] = useState(preTitle);
  const [currency, setCurrency] = useState('BDT');
  const [exchangeRate, setExchangeRate] = useState(1);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [validUntil, setValidUntil] = useState('');
  const [customerNotes, setCustomerNotes] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [items, setItems] = useState<DraftLine[]>([
    {
      item_type: 'tour_package',
      description: '',
      quantity: 1,
      unit_price: 0,
      supplier_unit_cost: 0,
      tax_rate: 0,
    },
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [qList, cRes] = await Promise.all([
      getQuotations(workspaceId, { search, status: statusFilter }),
      getUnifiedCustomers(workspaceId, { pageSize: 100 }),
    ]);
    setQuotations(qList);
    setCustomers(cRes.customers);
    setLoading(false);
  }, [workspaceId, search, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const subtotal = items.reduce((acc, it) => acc + (Number(it.quantity) || 0) * (Number(it.unit_price) || 0), 0);
  const taxTotal = items.reduce(
    (acc, it) =>
      acc + ((Number(it.quantity) || 0) * (Number(it.unit_price) || 0) * (Number(it.tax_rate) || 0)) / 100,
    0
  );
  const grandTotal = Math.max(0, subtotal - (Number(discountAmount) || 0) + taxTotal);

  const handleSave = async (sendImmediately: boolean) => {
    setError(null);
    if (!contactId) {
      setError('Please select a customer.');
      return;
    }
    if (!title.trim()) {
      setError('Quotation title is required.');
      return;
    }
    if (items.some((i) => !i.description.trim())) {
      setError('Each line item requires a description.');
      return;
    }

    setSaving(true);
    const res = await createQuotation(workspaceId, {
      contact_id: contactId,
      enquiry_id: enquiryId || null,
      title,
      currency,
      exchange_rate: exchangeRate,
      discount_amount: discountAmount,
      valid_until: validUntil || null,
      customer_notes: customerNotes,
      internal_notes: internalNotes,
      sendImmediately,
      items,
    });
    setSaving(false);

    if (!res.success) {
      setError(res.error || 'Could not create quotation.');
      return;
    }

    setModalOpen(false);
    setTitle('');
    setItems([
      {
        item_type: 'tour_package',
        description: '',
        quantity: 1,
        unit_price: 0,
        supplier_unit_cost: 0,
        tax_rate: 0,
      },
    ]);
    setFeedback(
      sendImmediately
        ? `Quotation ${res.quotation?.quote_number} created and sent to Customer Portal.`
        : `Draft quotation ${res.quotation?.quote_number} saved.`
    );
    await loadData();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Sales &amp; Quotations
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Prepare itemized travel and visa quotations in BDT or foreign currency, send to the Customer Portal, and convert into bookings or invoices.
          </p>
        </div>

        <button
          id="new-quotation-btn"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs rounded-xl erp-btn-primary cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Quotation</span>
        </button>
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

      {/* Search & Status Filters */}
      <div className="glass-panel p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by quote number or title..."
            className="w-full pl-9 pr-3 py-2 text-xs erp-input"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
          className="px-3 py-2 text-xs erp-input"
        >
          <option value="all">All Statuses</option>
          <option value="draft">Draft</option>
          <option value="sent">Sent to Customer</option>
          <option value="accepted">Accepted</option>
          <option value="converted">Converted</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {loading ? (
        <div className="glass-panel-opaque p-12 flex flex-col items-center justify-center gap-2">
          <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
          <p className="text-xs text-slate-500">Loading quotations...</p>
        </div>
      ) : quotations.length === 0 ? (
        <div className="glass-panel-opaque p-12 text-center space-y-3">
          <FileSpreadsheet className="w-8 h-8 text-blue-600 mx-auto" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">No quotations created yet</h2>
          <p className="text-xs text-slate-500">Build your first travel quotation with multi-item pricing and instant portal delivery.</p>
          <button
            onClick={() => setModalOpen(true)}
            className="px-4 py-2 text-xs rounded-xl erp-btn-primary cursor-pointer"
          >
            + Create Quotation
          </button>
        </div>
      ) : (
        <div className="glass-panel-opaque overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/70 text-slate-600 font-semibold">
              <tr>
                <th className="p-3.5">Quote #</th>
                <th className="p-3.5">Customer</th>
                <th className="p-3.5">Package / Title</th>
                <th className="p-3.5">Total Amount</th>
                <th className="p-3.5">Valid Until</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Contextual Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {quotations.map((q) => (
                <tr key={q.id} className="hover:bg-blue-50/30">
                  <td className="p-3.5 font-mono font-bold text-blue-700">{q.quote_number}</td>
                  <td className="p-3.5">
                    {q.contact ? (
                      <Link href={`/customers/${q.contact.id}`} className="font-bold hover:text-blue-700">
                        {q.contact.first_name} {q.contact.last_name}
                      </Link>
                    ) : (
                      <span>Customer</span>
                    )}
                  </td>
                  <td className="p-3.5 font-semibold text-slate-900 dark:text-white">{q.title}</td>
                  <td className="p-3.5 font-extrabold">
                    {q.currency === 'BDT' ? '৳' : `${q.currency} `}
                    {Number(q.total_amount).toLocaleString()}
                  </td>
                  <td className="p-3.5 text-slate-500">{q.valid_until || '—'}</td>
                  <td className="p-3.5">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-blue-50 text-blue-700">
                      {q.status}
                    </span>
                  </td>
                  <td className="p-3.5 text-right space-x-2">
                    {q.status === 'draft' && (
                      <button
                        onClick={async () => {
                          await updateQuotationStatus(workspaceId, q.id, 'sent');
                          setFeedback(`Quotation ${q.quote_number} sent to customer portal.`);
                          await loadData();
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg erp-btn-primary text-xs cursor-pointer"
                      >
                        <Send className="w-3 h-3" />
                        <span>Send</span>
                      </button>
                    )}
                    <Link
                      href={`/bookings?contactId=${q.contact_id}&quotationId=${q.id}&title=${encodeURIComponent(q.title)}&amount=${q.total_amount}&currency=${q.currency}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg erp-btn-secondary text-xs"
                    >
                      <Plane className="w-3 h-3 text-blue-600" />
                      <span>To Booking</span>
                    </Link>
                    <Link
                      href={`/invoices?contactId=${q.contact_id}&quotationId=${q.id}&title=${encodeURIComponent(q.title)}&amount=${q.total_amount}&currency=${q.currency}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg erp-btn-secondary text-xs"
                    >
                      <Receipt className="w-3 h-3 text-emerald-600" />
                      <span>To Invoice</span>
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* New Quotation Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
          <div className="w-full max-w-3xl glass-panel-opaque p-6 max-h-[92vh] overflow-y-auto space-y-5 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Create Travel / Visa Quotation
              </h2>
              <button onClick={() => setModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block font-semibold mb-1">Customer <span className="text-rose-600">*</span></label>
                <select
                  value={contactId}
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
                <label className="block font-semibold mb-1">Quotation Title <span className="text-rose-600">*</span></label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. 5D/4N Dubai Family Holiday + Tourist Visa"
                  className="w-full px-3 py-2 erp-input"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Currency</label>
                  <select
                    value={currency}
                    onChange={(e) => {
                      const next = e.target.value;
                      setCurrency(next);
                      if (next === 'BDT') setExchangeRate(1);
                      else if (next === 'USD') setExchangeRate(122);
                    }}
                    className="w-full px-3 py-2 erp-input"
                  >
                    <option value="BDT">BDT (৳)</option>
                    <option value="USD">USD ($)</option>
                    <option value="SAR">SAR</option>
                    <option value="AED">AED</option>
                    <option value="EUR">EUR</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">BDT Rate</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={exchangeRate}
                    onChange={(e) => setExchangeRate(Number(e.target.value) || 1)}
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Valid Until</label>
                <input
                  type="date"
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                  className="w-full px-3 py-2 erp-input"
                />
              </div>
            </div>

            {/* Line Items */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 dark:text-slate-100">Quotation Line Items</span>
                <button
                  type="button"
                  onClick={() =>
                    setItems((prev) => [
                      ...prev,
                      {
                        item_type: 'service',
                        description: '',
                        quantity: 1,
                        unit_price: 0,
                        supplier_unit_cost: 0,
                        tax_rate: 0,
                      },
                    ])
                  }
                  className="text-blue-700 font-bold hover:underline cursor-pointer"
                >
                  + Add Line Item
                </button>
              </div>

              {items.map((line, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50/80 dark:bg-slate-800/40 p-2.5 rounded-xl">
                  <select
                    value={line.item_type}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((it, i) => (i === idx ? { ...it, item_type: e.target.value as any } : it))
                      )
                    }
                    className="col-span-3 sm:col-span-2 px-2 py-1.5 erp-input"
                  >
                    <option value="flight">Flight</option>
                    <option value="hotel">Hotel</option>
                    <option value="tour_package">Package</option>
                    <option value="visa">Visa</option>
                    <option value="transfer">Transfer</option>
                    <option value="service">Service</option>
                  </select>
                  <input
                    type="text"
                    value={line.description}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((it, i) => (i === idx ? { ...it, description: e.target.value } : it))
                      )
                    }
                    placeholder="Service description"
                    className="col-span-9 sm:col-span-4 px-2.5 py-1.5 erp-input"
                  />
                  <input
                    type="number"
                    min="1"
                    value={line.quantity}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((it, i) => (i === idx ? { ...it, quantity: Number(e.target.value) } : it))
                      )
                    }
                    placeholder="Qty"
                    className="col-span-3 sm:col-span-1 px-2 py-1.5 erp-input"
                  />
                  <input
                    type="number"
                    min="0"
                    value={line.unit_price}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((it, i) => (i === idx ? { ...it, unit_price: Number(e.target.value) } : it))
                      )
                    }
                    placeholder="Customer Price"
                    className="col-span-4 sm:col-span-2 px-2 py-1.5 erp-input"
                  />
                  <input
                    type="number"
                    min="0"
                    value={line.supplier_unit_cost}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((it, i) => (i === idx ? { ...it, supplier_unit_cost: Number(e.target.value) } : it))
                      )
                    }
                    placeholder="Supplier Cost (Internal)"
                    className="col-span-4 sm:col-span-2 px-2 py-1.5 erp-input"
                    title="Internal supplier cost (never shown to customer)"
                  />
                  <button
                    type="button"
                    disabled={items.length <= 1}
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer flex justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block font-semibold mb-1">Customer-Visible Notes / Inclusions</label>
                <textarea
                  rows={2}
                  value={customerNotes}
                  onChange={(e) => setCustomerNotes(e.target.value)}
                  placeholder="Breakfast included, airport pickup, visa fees..."
                  className="w-full px-3 py-2 erp-input"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Internal Staff Notes (Hidden from Customer)</label>
                <textarea
                  rows={2}
                  value={internalNotes}
                  onChange={(e) => setInternalNotes(e.target.value)}
                  placeholder="Private supplier margin or fare hold deadline..."
                  className="w-full px-3 py-2 erp-input"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <label className="font-semibold">Discount:</label>
                <input
                  type="number"
                  min="0"
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(Number(e.target.value) || 0)}
                  className="w-28 px-2.5 py-1.5 erp-input"
                />
                <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Total: {currency} {grandTotal.toLocaleString()}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl erp-btn-secondary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave(false)}
                  className="px-4 py-2 rounded-xl erp-btn-secondary cursor-pointer"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave(true)}
                  className="px-5 py-2 rounded-xl erp-btn-primary inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>Save &amp; Send to Customer</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function QuotationsPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-xs text-slate-500">Loading quotations...</div>}>
      <QuotationsWorkspaceInner />
    </Suspense>
  );
}
