'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  getUnifiedCustomers,
  createOrUpdateUnifiedCustomer,
  DuplicateCandidate,
} from '@/lib/actions/customers';
import { exportContactsCsv, archiveContact } from '@/lib/actions/contacts';
import { Contact } from '@/lib/types/crm';
import { CustomerSegment } from '@/lib/types/erp';
import {
  Users,
  Search,
  Plus,
  Download,
  UploadCloud,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Flame,
  Clock,
  AlertTriangle,
  CheckCircle2,
  X,
  ExternalLink,
  Archive,
} from 'lucide-react';

function CustomersDirectoryInner() {
  const searchParams = useSearchParams();
  const initialSearch = searchParams.get('search') || '';

  const [workspaceId] = useState<string>(() =>
    typeof window !== 'undefined'
      ? localStorage.getItem('nexusmark_active_workspace') || 'ws-default'
      : 'ws-default'
  );

  const [customers, setCustomers] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Filters & Sorting
  const [search, setSearch] = useState(initialSearch);
  const [segment, setSegment] = useState<CustomerSegment | 'all'>('all');
  const [lifecycleStage, setLifecycleStage] = useState('all');
  const [followupFilter, setFollowupFilter] = useState<'all' | 'due_today' | 'overdue' | 'scheduled'>('all');
  const [sortBy, setSortBy] = useState<'created_at' | 'lead_score' | 'first_name' | 'next_followup_at'>('created_at');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Form Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Contact | null>(null);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Form Fields
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [passportNumber, setPassportNumber] = useState('');
  const [passportExpiry, setPassportExpiry] = useState('');
  const [nationality, setNationality] = useState('Bangladeshi');
  const [city, setCity] = useState('Dhaka');
  const [country, setCountry] = useState('Bangladesh');
  const [preferredCurrency, setPreferredCurrency] = useState('BDT');
  const [customerSegment, setCustomerSegment] = useState<CustomerSegment>('individual');
  const [stageField, setStageField] = useState<Contact['lifecycle_stage']>('customer');
  const [consentField, setConsentField] = useState<Contact['consent_status']>('opted_in');
  const [nextFollowupAt, setNextFollowupAt] = useState('');
  const [portalEnabled, setPortalEnabled] = useState(true);
  const [tagsInput, setTagsInput] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    const res = await getUnifiedCustomers(workspaceId, {
      search,
      segment,
      lifecycleStage,
      followupFilter,
      sortBy,
      sortOrder,
      page,
      pageSize: 25,
    });
    setCustomers(res.customers);
    setTotalCount(res.totalCount);
    setTotalPages(res.totalPages);
    setLoading(false);
  }, [workspaceId, search, segment, lifecycleStage, followupFilter, sortBy, sortOrder, page]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openModal = (contact?: Contact) => {
    setFormError(null);
    setDuplicates([]);
    if (contact) {
      setEditing(contact);
      setFirstName(contact.first_name || '');
      setLastName(contact.last_name || '');
      setEmail(contact.email || '');
      setPhone(contact.phone || '');
      setPassportNumber(contact.passport_number || '');
      setPassportExpiry(contact.passport_expiry || '');
      setNationality(contact.nationality || 'Bangladeshi');
      setCity(contact.city || '');
      setCountry(contact.country || 'Bangladesh');
      setPreferredCurrency(contact.preferred_currency || 'BDT');
      setCustomerSegment((contact.customer_segment as CustomerSegment) || 'individual');
      setStageField(contact.lifecycle_stage || 'customer');
      setConsentField(contact.consent_status || 'opted_in');
      setNextFollowupAt(contact.next_followup_at ? contact.next_followup_at.slice(0, 16) : '');
      setPortalEnabled(contact.portal_enabled ?? true);
      setTagsInput((contact.tags || []).join(', '));
    } else {
      setEditing(null);
      setFirstName('');
      setLastName('');
      setEmail('');
      setPhone('');
      setPassportNumber('');
      setPassportExpiry('');
      setNationality('Bangladeshi');
      setCity('Dhaka');
      setCountry('Bangladesh');
      setPreferredCurrency('BDT');
      setCustomerSegment('individual');
      setStageField('customer');
      setConsentField('opted_in');
      setNextFollowupAt('');
      setPortalEnabled(true);
      setTagsInput('');
    }
    setModalOpen(true);
  };

  const handleSave = async (allowDuplicateOverride = false) => {
    setFormError(null);
    if (!firstName.trim()) {
      setFormError('First name is required.');
      return;
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError('A valid email address is required.');
      return;
    }

    setSaving(true);
    const res = await createOrUpdateUnifiedCustomer(workspaceId, {
      id: editing?.id,
      first_name: firstName,
      last_name: lastName,
      email,
      phone,
      passport_number: passportNumber || undefined,
      passport_expiry: passportExpiry || undefined,
      nationality,
      city,
      country,
      preferred_currency: preferredCurrency,
      customer_segment: customerSegment,
      lifecycle_stage: stageField,
      lead_status: stageField === 'customer' ? 'customer' : 'qualified',
      consent_status: consentField,
      next_followup_at: nextFollowupAt ? new Date(nextFollowupAt).toISOString() : null,
      portal_enabled: portalEnabled,
      tags: tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      allowDuplicateOverride,
    });
    setSaving(false);

    if (!res.success) {
      if (res.duplicates && res.duplicates.length > 0) {
        setDuplicates(res.duplicates);
      }
      setFormError(res.error || 'Could not save customer profile.');
      return;
    }

    setModalOpen(false);
    setDuplicates([]);
    setFeedback(
      editing
        ? `Updated customer profile for ${res.customer?.first_name}.`
        : `Created unified customer profile for ${res.customer?.first_name}.`
    );
    await loadData();
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const csv = await exportContactsCsv(workspaceId, { search });
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `azraq_customers_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Customers
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Single unified customer directory connecting enquiries, bookings, visas, invoices, follow-up reminders, and portal access.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={handleExport}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs rounded-xl erp-btn-secondary cursor-pointer"
          >
            {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            <span>Export CSV</span>
          </button>

          <Link
            href="/contacts/import"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs rounded-xl erp-btn-secondary"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>Import CSV</span>
          </Link>

          <button
            id="new-customer-btn"
            onClick={() => openModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs rounded-xl erp-btn-primary cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Customer</span>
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

      {/* Search, Filters & Sorting */}
      <div className="glass-panel p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, email, phone, or passport..."
              className="w-full pl-9 pr-3 py-2 text-xs erp-input"
            />
          </div>

          <select
            aria-label="Customer Segment"
            value={segment}
            onChange={(e) => {
              setSegment(e.target.value as any);
              setPage(1);
            }}
            className="px-3 py-2 text-xs erp-input"
          >
            <option value="all">All Segments</option>
            <option value="individual">Individual Traveller</option>
            <option value="family">Family</option>
            <option value="vip">VIP Traveller</option>
            <option value="corporate">Corporate Account</option>
            <option value="group">Group Tour</option>
            <option value="agency">Sub-Agency</option>
          </select>

          <select
            aria-label="Lifecycle Stage"
            value={lifecycleStage}
            onChange={(e) => {
              setLifecycleStage(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs erp-input"
          >
            <option value="all">All Stages</option>
            <option value="customer">Active Customer</option>
            <option value="opportunity">Opportunity</option>
            <option value="sql">Sales Qualified</option>
            <option value="lead">Lead</option>
          </select>

          <select
            aria-label="Follow-up Reminder Filter"
            value={followupFilter}
            onChange={(e) => {
              setFollowupFilter(e.target.value as any);
              setPage(1);
            }}
            className="px-3 py-2 text-xs erp-input"
          >
            <option value="all">All Follow-ups</option>
            <option value="overdue">Follow-up Overdue</option>
            <option value="due_today">Due Today</option>
            <option value="scheduled">Has Scheduled Follow-up</option>
          </select>

          <select
            aria-label="Sort Customers"
            value={`${sortBy}:${sortOrder}`}
            onChange={(e) => {
              const [field, ord] = e.target.value.split(':') as any;
              setSortBy(field);
              setSortOrder(ord);
            }}
            className="px-3 py-2 text-xs erp-input"
          >
            <option value="created_at:desc">Newest First</option>
            <option value="created_at:asc">Oldest First</option>
            <option value="lead_score:desc">Highest Lead Score</option>
            <option value="first_name:asc">Name (A–Z)</option>
            <option value="next_followup_at:asc">Next Follow-up Date</option>
          </select>
        </div>
      </div>

      {/* Customers Table */}
      {loading ? (
        <div className="glass-panel-opaque p-14 flex flex-col items-center justify-center gap-2">
          <Loader2 className="w-7 h-7 text-blue-600 animate-spin" />
          <p className="text-xs text-slate-500">Loading unified customer profiles...</p>
        </div>
      ) : customers.length === 0 ? (
        <div className="glass-panel-opaque p-12 text-center space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 mx-auto flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">No customers match your current view</h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Add your first customer profile or import your existing traveller CSV list. Duplicate emails, phones, and passports are automatically detected.
          </p>
          <button
            onClick={() => openModal()}
            className="px-4 py-2 text-xs rounded-xl erp-btn-primary cursor-pointer"
          >
            + Add Customer
          </button>
        </div>
      ) : (
        <div className="glass-panel-opaque overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/70 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                <tr>
                  <th className="p-3.5">Customer</th>
                  <th className="p-3.5">Passport / Nationality</th>
                  <th className="p-3.5">Segment</th>
                  <th className="p-3.5">Score</th>
                  <th className="p-3.5">Follow-up</th>
                  <th className="p-3.5">Portal</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-blue-50/35 dark:hover:bg-slate-800/40 transition">
                    <td className="p-3.5">
                      <Link
                        href={`/customers/${c.id}`}
                        className="font-bold text-slate-900 dark:text-white hover:text-blue-700 inline-flex items-center gap-1"
                      >
                        <span>{c.first_name} {c.last_name}</span>
                        <ExternalLink className="w-3 h-3 text-slate-400" />
                      </Link>
                      <p className="text-[11px] text-slate-500 font-mono">{c.email}</p>
                      {c.phone && <p className="text-[11px] text-slate-500">{c.phone}</p>}
                    </td>

                    <td className="p-3.5">
                      {c.passport_number ? (
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 block">
                          {c.passport_number}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                      <span className="text-[11px] text-slate-500">{c.nationality || c.country || ''}</span>
                    </td>

                    <td className="p-3.5">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-sky-300 capitalize">
                        {c.customer_segment || 'individual'}
                      </span>
                    </td>

                    <td className="p-3.5">
                      <span className="inline-flex items-center gap-1 font-bold text-slate-700 dark:text-slate-200">
                        <Flame className="w-3.5 h-3.5 text-amber-500" />
                        {c.lead_score || 0}
                      </span>
                    </td>

                    <td className="p-3.5">
                      {c.next_followup_at ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md">
                          <Clock className="w-3 h-3" />
                          {new Date(c.next_followup_at).toLocaleDateString()}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    <td className="p-3.5">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                          c.portal_enabled
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {c.portal_enabled ? 'Enabled' : 'Off'}
                      </span>
                    </td>

                    <td className="p-3.5 text-right space-x-2.5">
                      <Link
                        href={`/customers/${c.id}`}
                        className="text-blue-700 dark:text-sky-400 font-semibold hover:underline"
                      >
                        360° Profile
                      </Link>
                      <button
                        onClick={() => openModal(c)}
                        className="text-slate-600 hover:text-slate-900 font-semibold cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        onClick={async () => {
                          if (confirm(`Archive customer ${c.first_name}?`)) {
                            await archiveContact(workspaceId, c.id, true);
                            await loadData();
                          }
                        }}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Archive"
                      >
                        <Archive className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="p-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
            <span>
              Showing {customers.length} of {totalCount} customer records
            </span>
            {totalPages > 1 && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="p-1.5 rounded-lg erp-btn-secondary disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span>
                  Page {page} of {totalPages}
                </span>
                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  className="p-1.5 rounded-lg erp-btn-secondary disabled:opacity-40"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Unified Customer Modal with Duplicate Detection */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
          <div className="w-full max-w-2xl glass-panel-opaque p-6 max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {editing ? 'Edit Customer Profile' : 'Add Unified Customer Profile'}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
                {duplicates.length > 0 && (
                  <div className="pl-6 space-y-1.5">
                    {duplicates.map((dup) => (
                      <div key={dup.existingContact.id} className="flex items-center justify-between bg-white p-2 rounded-lg border border-amber-200">
                        <span>
                          <strong>{dup.existingContact.first_name} {dup.existingContact.last_name}</strong> ({dup.existingContact.email}) — matched {dup.matchReasons.join(', ')}
                        </span>
                        <Link
                          href={`/customers/${dup.existingContact.id}`}
                          className="text-blue-700 font-bold hover:underline"
                        >
                          Open Existing Profile →
                        </Link>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => handleSave(true)}
                      className="text-xs font-bold text-amber-800 underline cursor-pointer"
                    >
                      Save anyway (confirm distinct traveller sharing family phone/email)
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div>
                <label className="block font-semibold mb-1">First Name <span className="text-rose-600">*</span></label>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="e.g. Farhana"
                  className="w-full px-3 py-2 erp-input"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Last Name</label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="e.g. Karim"
                  className="w-full px-3 py-2 erp-input"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Email Address <span className="text-rose-600">*</span></label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="customer@example.com"
                  className="w-full px-3 py-2 erp-input"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Phone / WhatsApp</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+880 17XXXXXXXX"
                  className="w-full px-3 py-2 erp-input"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Passport Number</label>
                <input
                  type="text"
                  value={passportNumber}
                  onChange={(e) => setPassportNumber(e.target.value)}
                  placeholder="e.g. A01234567"
                  className="w-full px-3 py-2 erp-input uppercase"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Passport Expiry Date</label>
                <input
                  type="date"
                  value={passportExpiry}
                  onChange={(e) => setPassportExpiry(e.target.value)}
                  className="w-full px-3 py-2 erp-input"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Nationality</label>
                <input
                  type="text"
                  value={nationality}
                  onChange={(e) => setNationality(e.target.value)}
                  placeholder="Bangladeshi"
                  className="w-full px-3 py-2 erp-input"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Customer Segment</label>
                <select
                  value={customerSegment}
                  onChange={(e) => setCustomerSegment(e.target.value as CustomerSegment)}
                  className="w-full px-3 py-2 erp-input"
                >
                  <option value="individual">Individual Traveller</option>
                  <option value="family">Family</option>
                  <option value="vip">VIP Traveller</option>
                  <option value="corporate">Corporate Account</option>
                  <option value="group">Group Tour</option>
                  <option value="agency">Sub-Agency</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">City &amp; Country</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Dhaka"
                    className="px-3 py-2 erp-input"
                  />
                  <input
                    type="text"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="Bangladesh"
                    className="px-3 py-2 erp-input"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Preferred Currency</label>
                <select
                  value={preferredCurrency}
                  onChange={(e) => setPreferredCurrency(e.target.value)}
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
                <label className="block font-semibold mb-1">Lifecycle Stage</label>
                <select
                  value={stageField}
                  onChange={(e) => setStageField(e.target.value as any)}
                  className="w-full px-3 py-2 erp-input"
                >
                  <option value="customer">Customer</option>
                  <option value="opportunity">Opportunity</option>
                  <option value="sql">Sales Qualified Lead</option>
                  <option value="lead">New Lead</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Marketing Email Consent</label>
                <select
                  value={consentField}
                  onChange={(e) => setConsentField(e.target.value as any)}
                  className="w-full px-3 py-2 erp-input"
                >
                  <option value="opted_in">Opted In (Verified)</option>
                  <option value="pending">Pending</option>
                  <option value="opted_out">Opted Out</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Next Follow-up Reminder</label>
                <input
                  type="datetime-local"
                  value={nextFollowupAt}
                  onChange={(e) => setNextFollowupAt(e.target.value)}
                  className="w-full px-3 py-2 erp-input"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Tags (comma separated)</label>
                <input
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="umrah, dubai, corporate"
                  className="w-full px-3 py-2 erp-input"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={portalEnabled}
                onChange={(e) => setPortalEnabled(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>Enable Customer Self-Service Portal access for this customer</span>
            </label>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs rounded-xl erp-btn-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(false)}
                className="px-5 py-2 text-xs rounded-xl erp-btn-primary inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{editing ? 'Save Changes' : 'Create Customer'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CustomersPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-xs text-slate-500">Loading customers...</div>}>
      <CustomersDirectoryInner />
    </Suspense>
  );
}
