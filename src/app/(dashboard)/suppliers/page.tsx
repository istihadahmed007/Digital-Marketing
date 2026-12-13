'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { getSuppliers, createOrUpdateSupplier } from '@/lib/actions/suppliers';
import { Supplier, SupplierCategory } from '@/lib/types/erp';
import {
  Building2,
  Plus,
  Search,
  Loader2,
  X,
  CheckCircle2,
  AlertCircle,
  Star,
  BookOpenCheck,
} from 'lucide-react';

export default function SuppliersPage() {
  const [workspaceId] = useState<string>(() =>
    typeof window !== 'undefined'
      ? localStorage.getItem('nexusmark_active_workspace') || 'ws-default'
      : 'ws-default'
  );

  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<SupplierCategory | 'all'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<SupplierCategory>('airline');
  const [contactPerson, setContactPerson] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('Dhaka');
  const [country, setCountry] = useState('Bangladesh');
  const [defaultCurrency, setDefaultCurrency] = useState('BDT');
  const [paymentTerms, setPaymentTerms] = useState(15);
  const [bankDetails, setBankDetails] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    const list = await getSuppliers(workspaceId, {
      search,
      category: categoryFilter,
    });
    setSuppliers(list);
    setLoading(false);
  }, [workspaceId, search, categoryFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openModal = (s?: Supplier) => {
    setError(null);
    if (s) {
      setEditing(s);
      setName(s.name);
      setCategory(s.category);
      setContactPerson(s.contact_person || '');
      setEmail(s.email || '');
      setPhone(s.phone || '');
      setCity(s.city || '');
      setCountry(s.country || 'Bangladesh');
      setDefaultCurrency(s.default_currency || 'BDT');
      setPaymentTerms(s.payment_terms_days ?? 15);
      setBankDetails(s.bank_details || '');
      setNotes(s.notes || '');
    } else {
      setEditing(null);
      setName('');
      setCategory('airline');
      setContactPerson('');
      setEmail('');
      setPhone('');
      setCity('Dhaka');
      setCountry('Bangladesh');
      setDefaultCurrency('BDT');
      setPaymentTerms(15);
      setBankDetails('');
      setNotes('');
    }
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Supplier name is required.');
      return;
    }
    setSaving(true);
    const res = await createOrUpdateSupplier(workspaceId, {
      id: editing?.id,
      name,
      category,
      contact_person: contactPerson,
      email,
      phone,
      city,
      country,
      default_currency: defaultCurrency,
      payment_terms_days: paymentTerms,
      bank_details: bankDetails,
      notes,
    });
    setSaving(false);
    if (!res.success) {
      setError(res.error || 'Could not save supplier.');
      return;
    }
    setModalOpen(false);
    setFeedback(editing ? `Updated supplier ${name}.` : `Added supplier ${name}.`);
    await loadData();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Suppliers
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Internal directory of airlines, GDS consolidators, hotels, tour operators, and visa agents (strictly hidden from Customer Portal).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/accounting?tab=payables"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs rounded-xl erp-btn-secondary"
          >
            <BookOpenCheck className="w-3.5 h-3.5 text-blue-600" />
            <span>Supplier Payables (AP)</span>
          </Link>
          <button
            id="new-supplier-btn"
            onClick={() => openModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs rounded-xl erp-btn-primary cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Supplier</span>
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

      <div className="glass-panel p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search supplier name, contact person, or email..."
            className="w-full pl-9 pr-3 py-2 text-xs erp-input"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as any)}
          className="px-3 py-2 text-xs erp-input"
        >
          <option value="all">All Categories</option>
          <option value="airline">Airline</option>
          <option value="gds_consolidator">GDS / Ticket Consolidator</option>
          <option value="hotel">Hotel / Resort</option>
          <option value="tour_operator">Tour Operator / DMC</option>
          <option value="visa_agent">Visa Processing Agent</option>
          <option value="transport">Transport Provider</option>
          <option value="insurance">Travel Insurance</option>
        </select>
      </div>

      {loading ? (
        <div className="glass-panel-opaque p-12 flex flex-col items-center justify-center gap-2">
          <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
          <p className="text-xs text-slate-500">Loading suppliers...</p>
        </div>
      ) : suppliers.length === 0 ? (
        <div className="glass-panel-opaque p-12 text-center space-y-3">
          <Building2 className="w-8 h-8 text-blue-600 mx-auto" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">No suppliers added yet</h2>
          <p className="text-xs text-slate-500">Add your airline, hotel, DMC, and visa partners to track booking costs and accounts payable.</p>
          <button onClick={() => openModal()} className="px-4 py-2 text-xs rounded-xl erp-btn-primary cursor-pointer">
            + Add Supplier
          </button>
        </div>
      ) : (
        <div className="glass-panel-opaque overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/70 text-slate-600 font-semibold">
              <tr>
                <th className="p-3.5">Supplier</th>
                <th className="p-3.5">Category</th>
                <th className="p-3.5">Contact Person</th>
                <th className="p-3.5">Location</th>
                <th className="p-3.5">Terms &amp; Currency</th>
                <th className="p-3.5">Rating</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {suppliers.map((s) => (
                <tr key={s.id} className="hover:bg-blue-50/30">
                  <td className="p-3.5">
                    <span className="font-bold text-slate-900 dark:text-white block">{s.name}</span>
                    {s.email && <span className="text-[11px] font-mono text-slate-500">{s.email}</span>}
                  </td>
                  <td className="p-3.5 capitalize font-semibold text-blue-700">
                    {s.category.replace('_', ' ')}
                  </td>
                  <td className="p-3.5">
                    <span>{s.contact_person || '—'}</span>
                    {s.phone && <span className="block text-[11px] text-slate-500">{s.phone}</span>}
                  </td>
                  <td className="p-3.5 text-slate-600">
                    {[s.city, s.country].filter(Boolean).join(', ') || '—'}
                  </td>
                  <td className="p-3.5">
                    <span className="font-semibold">{s.default_currency}</span> • Net {s.payment_terms_days}d
                  </td>
                  <td className="p-3.5">
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-600">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      {s.rating || '5.0'}
                    </span>
                  </td>
                  <td className="p-3.5 text-right">
                    <button
                      onClick={() => openModal(s)}
                      className="text-blue-700 font-semibold hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
          <div className="w-full max-w-xl glass-panel-opaque p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {editing ? 'Edit Supplier' : 'Add Supplier Partner'}
              </h2>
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

            <form onSubmit={handleSave} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Supplier Name *</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Emirates Consolidator BD"
                    className="w-full px-3 py-2 erp-input"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Category *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as SupplierCategory)}
                    className="w-full px-3 py-2 erp-input"
                  >
                    <option value="airline">Airline</option>
                    <option value="gds_consolidator">GDS / Ticket Consolidator</option>
                    <option value="hotel">Hotel / Resort</option>
                    <option value="tour_operator">Tour Operator / DMC</option>
                    <option value="visa_agent">Visa Processing Agent</option>
                    <option value="transport">Transport Provider</option>
                    <option value="insurance">Travel Insurance</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Contact Person</label>
                  <input
                    type="text"
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    placeholder="Account Manager"
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="reservations@supplier.com"
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Phone</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+880..."
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold mb-1">Currency</label>
                    <select
                      value={defaultCurrency}
                      onChange={(e) => setDefaultCurrency(e.target.value)}
                      className="w-full px-2.5 py-2 erp-input"
                    >
                      <option value="BDT">BDT</option>
                      <option value="USD">USD</option>
                      <option value="SAR">SAR</option>
                      <option value="AED">AED</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Terms (Days)</label>
                    <input
                      type="number"
                      min={0}
                      value={paymentTerms}
                      onChange={(e) => setPaymentTerms(Number(e.target.value) || 0)}
                      className="w-full px-2.5 py-2 erp-input"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold mb-1">City</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Country</label>
                  <input
                    type="text"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Bank / Settlement Details</label>
                <input
                  type="text"
                  value={bankDetails}
                  onChange={(e) => setBankDetails(e.target.value)}
                  placeholder="Bank name, A/C number, routing..."
                  className="w-full px-3 py-2 erp-input"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Internal Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 erp-input"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl erp-btn-secondary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl erp-btn-primary inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{editing ? 'Update Supplier' : 'Save Supplier'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
