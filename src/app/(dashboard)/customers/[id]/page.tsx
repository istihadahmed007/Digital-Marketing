'use client';

import { aging, isIssued } from '@/lib/receivables';
import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  getUnifiedCustomer360,
  addBusinessDocument,
  createOrUpdateUnifiedCustomer,
  UnifiedCustomer360Profile,
} from '@/lib/actions/customers';
import { ActivityTimeline } from '@/components/crm/ActivityTimeline';
import {
  ArrowLeft,
  Plane,
  Stamp,
  FileSpreadsheet,
  Receipt,
  FolderOpen,
  Clock,
  Loader2,
  Plus,
  ExternalLink,
  Shield,
  CheckCircle2,
  Mail,
  Phone,
} from 'lucide-react';

export default function Customer360ProfilePage() {
  const params = useParams<{ id: string }>();
  const contactId = params?.id || '';

  const [workspaceId] = useState<string>(() =>
    typeof window !== 'undefined'
      ? localStorage.getItem('nexusmark_active_workspace') || 'ws-default'
      : 'ws-default'
  );

  const [profile, setProfile] = useState<UnifiedCustomer360Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<
    'timeline' | 'bookings' | 'visas' | 'quotations' | 'billing' | 'documents'
  >('timeline');

  // Attachment Form
  const [docTitle, setDocTitle] = useState('');
  const [docCategory, setDocCategory] = useState<
    'passport' | 'ticket' | 'hotel_voucher' | 'visa_copy' | 'itinerary' | 'general'
  >('ticket');
  const [docFileName, setDocFileName] = useState('');
  const [docUrl, setDocUrl] = useState('');
  const [docVisibility, setDocVisibility] = useState<'customer' | 'internal'>('customer');
  const [savingDoc, setSavingDoc] = useState(false);

  // Follow-up Reminder Quick Setter
  const [followupDate, setFollowupDate] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const load360 = useCallback(async () => {
    if (!contactId) return;
    setLoading(true);
    const res = await getUnifiedCustomer360(workspaceId, contactId);
    setProfile(res);
    if (res?.customer.next_followup_at) {
      setFollowupDate(res.customer.next_followup_at.slice(0, 16));
    }
    setLoading(false);
  }, [workspaceId, contactId]);

  useEffect(() => {
    load360();
  }, [load360]);

  const handleScheduleFollowup = async () => {
    if (!profile) return;
    const res = await createOrUpdateUnifiedCustomer(workspaceId, {
      id: profile.customer.id,
      first_name: profile.customer.first_name,
      last_name: profile.customer.last_name,
      email: profile.customer.email,
      phone: profile.customer.phone || undefined,
      next_followup_at: followupDate ? new Date(followupDate).toISOString() : null,
      allowDuplicateOverride: true,
    });
    if (res.success) {
      setFeedback('Follow-up reminder updated and linked task scheduled.');
      await load360();
    }
  };

  const handleAddAttachment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSavingDoc(true);
    const res = await addBusinessDocument(workspaceId, {
      contact_id: profile.customer.id,
      title: docTitle,
      category: docCategory,
      file_name: docFileName || `${docCategory}.pdf`,
      file_url: docUrl,
      visibility: docVisibility,
    });
    setSavingDoc(false);
    if (res.success) {
      setDocTitle('');
      setDocFileName('');
      setDocUrl('');
      setFeedback(
        docVisibility === 'customer'
          ? 'Document saved and shared with customer portal.'
          : 'Private internal document attached.'
      );
      await load360();
    }
  };

  if (loading) {
    return (
      <div className="glass-panel-opaque p-14 flex flex-col items-center justify-center gap-2">
        <Loader2 className="w-7 h-7 text-[#2E5A14] animate-spin" />
        <p className="text-xs text-slate-500">Loading 360° customer profile...</p>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="glass-panel-opaque p-10 text-center space-y-3">
        <p className="text-sm font-bold text-slate-900">Customer Not Found</p>
        <Link href="/customers" className="text-xs font-bold text-[#2E5A14] hover:underline">
          ← Return to Customers Directory
        </Link>
      </div>
    );
  }

  const { customer } = profile;
  const totalInvoicedBdt = profile.invoices
    .filter(isIssued)
    .reduce((acc, i) => acc + Number(i.total_amount || 0) * Number(i.exchange_rate || 1), 0);
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Dhaka' }).format(new Date());
  const buckets = aging(profile.invoices, today);
  const outstandingBdt = buckets.reduce((sum, item) => sum + item.amount, 0);

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Link
          href="/customers"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#142E22]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Customers</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/quotations?contactId=${customer.id}`}
            className="px-3 py-1.5 text-xs rounded-xl erp-btn-secondary"
          >
            + New Quotation
          </Link>
          <Link
            href={`/bookings?contactId=${customer.id}`}
            className="px-3 py-1.5 text-xs rounded-xl erp-btn-secondary"
          >
            + New Booking
          </Link>
          <Link
            href={`/visas?contactId=${customer.id}`}
            className="px-3 py-1.5 text-xs rounded-xl erp-btn-secondary"
          >
            + New Visa
          </Link>
          <Link
            href={`/invoices?contactId=${customer.id}`}
            className="px-3 py-1.5 text-xs rounded-xl erp-btn-primary"
          >
            + Create Invoice
          </Link>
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

      {/* Unified Customer Summary Card */}
      <div className="glass-panel-opaque p-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#142E22] text-white font-bold text-base flex items-center justify-center">
              {customer.first_name.charAt(0)}
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                {customer.first_name} {customer.last_name}
              </h1>
              <p className="text-xs text-slate-500 capitalize">
                {customer.customer_segment || 'individual'} • Score: {customer.lead_score || 0}/100
              </p>
            </div>
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1 pt-1">
            <p className="flex items-center gap-2">
              <Mail className="w-3.5 h-3.5 text-slate-400" />
              <span className="font-mono">{customer.email}</span>
            </p>
            {customer.phone && (
              <p className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-slate-400" />
                <span>{customer.phone}</span>
              </p>
            )}
            {customer.passport_number && (
              <p className="text-xs">
                Passport: <strong className="font-mono">{customer.passport_number}</strong>
                {customer.passport_expiry ? ` (Exp: ${customer.passport_expiry})` : ''}
              </p>
            )}
          </div>
        </div>

        {/* Financial & Activity Totals */}
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
            <span className="text-slate-500">Total Billed (BDT)</span>
            <p className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
              ৳{totalInvoicedBdt.toLocaleString()}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
            <span className="text-slate-500">Receivable Due</span>
            <p className="text-base font-extrabold text-rose-600 mt-0.5">
              ৳{outstandingBdt.toLocaleString()}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
            <span className="text-slate-500">Travel Bookings</span>
            <p className="text-base font-extrabold text-[#2E5A14] mt-0.5">
              {profile.bookings.length}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
            <span className="text-slate-500">Visa Applications</span>
            <p className="text-base font-extrabold text-[#2E5A14] mt-0.5">
              {profile.visas.length}
            </p>
          </div>
        </div>

        {/* Follow-up Reminder Scheduler */}
        <div className="p-4 rounded-xl bg-[#EBF7D8] dark:bg-slate-800/50 border border-[#E5EAE7] dark:border-slate-700 space-y-2.5 text-xs">
          <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
            <Clock className="w-3.5 h-3.5 text-[#2E5A14]" />
            <span>Follow-up Reminder</span>
          </div>
          <input
            type="datetime-local"
            value={followupDate}
            onChange={(e) => setFollowupDate(e.target.value)}
            className="w-full px-2.5 py-1.5 erp-input text-xs"
          />
          <button
            onClick={handleScheduleFollowup}
            className="w-full py-1.5 rounded-lg erp-btn-primary text-xs cursor-pointer"
          >
            Save Reminder &amp; Task
          </button>
        </div>
      </div>

      {outstandingBdt > 0 && (
        <section aria-label="Receivables aging" className="rounded-2xl border border-slate-200 dark:border-slate-700 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Outstanding by due date · BDT</h2>
            <button className="text-sm font-semibold underline underline-offset-4" onClick={() => setActiveTab('billing')}>
              Review invoices
            </button>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {buckets.map(({ label, amount }, index) => (
              <div key={label} className={index && amount ? 'rounded-xl bg-amber-50 text-amber-950 p-3' : 'rounded-xl bg-slate-100 text-slate-800 p-3'}>
                <dt className="text-xs">{label}</dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">৳{amount.toLocaleString('en-BD')}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {/* Unified Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {[
          { key: 'timeline', label: `Activity & Notes (${profile.activities.length})`, icon: Clock },
          { key: 'bookings', label: `Bookings (${profile.bookings.length})`, icon: Plane },
          { key: 'visas', label: `Visas (${profile.visas.length})`, icon: Stamp },
          { key: 'quotations', label: `Quotations (${profile.quotations.length})`, icon: FileSpreadsheet },
          { key: 'billing', label: `Invoices & Receipts (${profile.invoices.length})`, icon: Receipt },
          { key: 'documents', label: `Attachments (${profile.documents.length})`, icon: FolderOpen },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setActiveTab(t.key as any)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 cursor-pointer transition ${
                active
                  ? 'bg-[#142E22] text-white'
                  : 'bg-white/85 dark:bg-slate-900 text-slate-600 border border-[#E5EAE7] dark:border-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {activeTab === 'timeline' && (
        <ActivityTimeline
          workspaceId={workspaceId}
          contactId={customer.id}
          activities={profile.activities}
        />
      )}

      {activeTab === 'bookings' && (
        <div className="glass-panel-opaque p-5 space-y-3 text-xs">
          {profile.bookings.length === 0 ? (
            <p className="text-slate-500 py-6 text-center">No travel bookings recorded for this customer yet.</p>
          ) : (
            profile.bookings.map((b) => (
              <div key={b.id} className="p-3.5 rounded-xl border border-slate-200/70 flex items-center justify-between">
                <div>
                  <span className="font-mono font-bold text-[#2E5A14]">{b.booking_reference}</span>
                  <p className="font-bold text-slate-900 dark:text-white">{b.title} — {b.destination}</p>
                  <p className="text-slate-500">Travel: {b.travel_start_date} • Status: {b.status}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold">{b.currency} {Number(b.customer_price).toLocaleString()}</p>
                  <p className="text-[11px] text-emerald-700">
                    Profit: {b.currency} {(Number(b.customer_price) - Number(b.supplier_cost)).toLocaleString()}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'visas' && (
        <div className="glass-panel-opaque p-5 space-y-3 text-xs">
          {profile.visas.length === 0 ? (
            <p className="text-slate-500 py-6 text-center">No visa applications recorded for this customer yet.</p>
          ) : (
            profile.visas.map((v) => (
              <div key={v.id} className="p-3.5 rounded-xl border border-slate-200/70 flex items-center justify-between">
                <div>
                  <span className="font-mono font-bold text-[#2E5A14]">{v.application_reference}</span>
                  <p className="font-bold text-slate-900 dark:text-white">
                    {v.country} ({v.visa_category}) — {v.applicant_name}
                  </p>
                  <p className="text-slate-500 capitalize">Stage: {v.current_stage.replace(/_/g, ' ')}</p>
                </div>
                <span className="px-2.5 py-1 rounded-full font-bold bg-[#EBF7D8] text-[#2E5A14] capitalize">
                  {v.status.replace(/_/g, ' ')}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'quotations' && (
        <div className="glass-panel-opaque p-5 space-y-3 text-xs">
          {profile.quotations.length === 0 ? (
            <p className="text-slate-500 py-6 text-center">No quotations generated for this customer yet.</p>
          ) : (
            profile.quotations.map((q) => (
              <div key={q.id} className="p-3.5 rounded-xl border border-slate-200/70 flex items-center justify-between">
                <div>
                  <span className="font-mono font-bold text-[#2E5A14]">{q.quote_number}</span>
                  <p className="font-bold text-slate-900 dark:text-white">{q.title}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold">{q.currency} {Number(q.total_amount).toLocaleString()}</p>
                  <span className="uppercase text-[10px] font-bold text-[#2E5A14]">{q.status}</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'billing' && (
        <div className="glass-panel-opaque p-5 space-y-3 text-xs">
          {profile.invoices.length === 0 ? (
            <p className="text-slate-500 py-6 text-center">No invoices created for this customer yet.</p>
          ) : (
            profile.invoices.map((inv) => (
              <div key={inv.id} className="p-3.5 rounded-xl border border-slate-200/70 flex items-center justify-between">
                <div>
                  <span className="font-mono font-bold text-[#2E5A14]">{inv.invoice_number} · Due {inv.due_date}</span>
                  <p className="text-slate-500">Issued: {inv.issue_date} • Due: {inv.due_date}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold">{inv.currency} {Number(inv.total_amount).toLocaleString()}</p>
                  <p className="text-[11px] text-slate-500">
                    Balance: {inv.currency} {Number(inv.balance_due).toLocaleString()} ({inv.status})
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'documents' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-xs">
          <div className="lg:col-span-2 glass-panel-opaque p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Customer Attachments &amp; Travel Documents
            </h2>
            {profile.documents.length === 0 ? (
              <p className="text-slate-500 py-6">No documents attached yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {profile.documents.map((doc) => (
                  <div key={doc.id} className="py-3 flex items-center justify-between">
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">{doc.title}</p>
                      <p className="text-[11px] text-slate-500">
                        {doc.category} • {doc.file_name}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase inline-flex items-center gap-1 ${
                          doc.visibility === 'customer'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        <Shield className="w-3 h-3" />
                        {doc.visibility === 'customer' ? 'Shared on Portal' : 'Private Staff Only'}
                      </span>
                      <a
                        href={doc.file_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg erp-btn-secondary inline-flex items-center gap-1"
                      >
                        <span>Open</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="glass-panel-opaque p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Attach Document
            </h3>
            <form onSubmit={handleAddAttachment} className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Title *</label>
                <input
                  type="text"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="e.g. Flight E-Ticket DAC-DXB"
                  className="w-full px-3 py-2 erp-input"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Category</label>
                <select
                  value={docCategory}
                  onChange={(e) => setDocCategory(e.target.value as any)}
                  className="w-full px-3 py-2 erp-input"
                >
                  <option value="ticket">Flight E-Ticket</option>
                  <option value="hotel_voucher">Hotel Voucher</option>
                  <option value="itinerary">Tour Itinerary</option>
                  <option value="visa_copy">Approved Visa Copy</option>
                  <option value="passport">Passport Scan</option>
                  <option value="general">Internal Note / File</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Document Visibility *</label>
                <select
                  value={docVisibility}
                  onChange={(e) => setDocVisibility(e.target.value as any)}
                  className="w-full px-3 py-2 erp-input"
                >
                  <option value="customer">Share with Customer Portal</option>
                  <option value="internal">Internal Staff Only (Hidden from Customer)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">File Name</label>
                <input
                  type="text"
                  value={docFileName}
                  onChange={(e) => setDocFileName(e.target.value)}
                  placeholder="eticket.pdf"
                  className="w-full px-3 py-2 erp-input"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Document URL *</label>
                <input
                  type="url"
                  value={docUrl}
                  onChange={(e) => setDocUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 erp-input"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={savingDoc}
                className="w-full py-2 rounded-xl erp-btn-primary inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {savingDoc ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                <span>Save Attachment</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
