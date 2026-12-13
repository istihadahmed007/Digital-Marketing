'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  getVisaApplications,
  createVisaApplication,
  advanceVisaApplicationStage,
  getVisaWorkflowStages,
  saveVisaWorkflowStages,
} from '@/lib/actions/visas';
import { getUnifiedCustomers } from '@/lib/actions/customers';
import { getSuppliers } from '@/lib/actions/suppliers';
import {
  VisaApplication,
  VisaCategory,
  VisaApplicationStatus,
  VisaWorkflowStageConfig,
  Supplier,
} from '@/lib/types/erp';
import { Contact } from '@/lib/types/crm';
import {
  Stamp,
  Plus,
  Search,
  Loader2,
  X,
  CheckCircle2,
  AlertCircle,
  Settings2,
  ClipboardCheck,
  Receipt,
  Trash2,
} from 'lucide-react';

function VisaManagementInner() {
  const searchParams = useSearchParams();
  const preContactId = searchParams.get('contactId') || '';

  const [workspaceId] = useState<string>(() =>
    typeof window !== 'undefined'
      ? localStorage.getItem('nexusmark_active_workspace') || 'ws-default'
      : 'ws-default'
  );

  const [visas, setVisas] = useState<VisaApplication[]>([]);
  const [stages, setStages] = useState<VisaWorkflowStageConfig[]>([]);
  const [customers, setCustomers] = useState<Contact[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<VisaApplicationStatus | 'all'>('all');
  const [stageFilter, setStageFilter] = useState('all');

  // Create Visa Modal
  const [modalOpen, setModalOpen] = useState(Boolean(preContactId));
  const [contactId, setContactId] = useState(preContactId);
  const [supplierId, setSupplierId] = useState('');
  const [country, setCountry] = useState('');
  const [visaCategory, setVisaCategory] = useState<VisaCategory>('tourist');
  const [applicantName, setApplicantName] = useState('');
  const [passportNumber, setPassportNumber] = useState('');
  const [passportExpiry, setPassportExpiry] = useState('');
  const [intendedTravelDate, setIntendedTravelDate] = useState('');
  const [expectedDecisionDate, setExpectedDecisionDate] = useState('');
  const [embassyFee, setEmbassyFee] = useState(0);
  const [serviceCharge, setServiceCharge] = useState(0);
  const [supplierCost, setSupplierCost] = useState(0);
  const [customerNotes, setCustomerNotes] = useState('');
  const [internalNotes, setInternalNotes] = useState('');

  // Checklist & Stage Drawer
  const [selectedVisa, setSelectedVisa] = useState<VisaApplication | null>(null);
  const [nextStage, setNextStage] = useState('');
  const [stageNote, setStageNote] = useState('');

  // Configurable Workflow Stages Modal
  const [stagesModalOpen, setStagesModalOpen] = useState(false);
  const [editableStages, setEditableStages] = useState<VisaWorkflowStageConfig[]>([]);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [visaList, stageCfg, custRes, supList] = await Promise.all([
      getVisaApplications(workspaceId, {
        search,
        status: statusFilter,
        stage: stageFilter,
      }),
      getVisaWorkflowStages(workspaceId),
      getUnifiedCustomers(workspaceId, { pageSize: 100 }),
      getSuppliers(workspaceId, { category: 'visa_agent' }),
    ]);
    setVisas(visaList);
    setStages(stageCfg);
    setEditableStages(stageCfg);
    setCustomers(custRes.customers);
    setSuppliers(supList);
    setLoading(false);
  }, [workspaceId, search, statusFilter, stageFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateVisa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const res = await createVisaApplication(workspaceId, {
      contact_id: contactId,
      supplier_id: supplierId || null,
      country,
      visa_category: visaCategory,
      applicant_name: applicantName,
      passport_number: passportNumber,
      passport_expiry: passportExpiry || null,
      intended_travel_date: intendedTravelDate || null,
      expected_decision_date: expectedDecisionDate || null,
      embassy_fee: embassyFee,
      service_charge: serviceCharge,
      supplier_cost: supplierCost,
      customer_notes: customerNotes,
      internal_notes: internalNotes,
    });
    setSaving(false);
    if (!res.success) {
      setError(res.error || 'Could not create visa application.');
      return;
    }
    setModalOpen(false);
    setFeedback(`Visa application ${res.visa?.application_reference} registered.`);
    await loadData();
  };

  const handleUpdateVisaStage = async () => {
    if (!selectedVisa) return;
    setSaving(true);
    const res = await advanceVisaApplicationStage(workspaceId, selectedVisa.id, {
      next_stage: nextStage || selectedVisa.current_stage,
      note: stageNote,
      is_customer_visible: true,
      document_checklist: selectedVisa.document_checklist,
    });
    setSaving(false);
    if (res.success) {
      setSelectedVisa(null);
      setStageNote('');
      setFeedback('Visa stage & checklist updated. Customer notified on portal.');
      await loadData();
    }
  };

  const handleSaveCustomStages = async () => {
    setSaving(true);
    const res = await saveVisaWorkflowStages(workspaceId, editableStages);
    setSaving(false);
    if (res.success) {
      setStagesModalOpen(false);
      setFeedback('Configurable visa workflow stages updated.');
      await loadData();
    } else {
      setError(res.error || 'Failed to update stages');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Visa Management
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Track visa applications across configurable workflow stages, verify document checklists, manage embassy &amp; service charges, and notify applicants automatically.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setStagesModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs rounded-xl erp-btn-secondary cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5 text-blue-600" />
            <span>Configure Stages</span>
          </button>
          <button
            id="new-visa-btn"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs rounded-xl erp-btn-primary cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Visa Application</span>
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

      {/* Search & Filters */}
      <div className="glass-panel p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="relative sm:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search application ref, applicant, passport, or country..."
            className="w-full pl-9 pr-3 py-2 text-xs erp-input"
          />
        </div>
        <select
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value)}
          className="px-3 py-2 text-xs erp-input"
        >
          <option value="all">All Workflow Stages</option>
          {stages.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
          className="px-3 py-2 text-xs erp-input"
        >
          <option value="all">All Statuses</option>
          <option value="pending_documents">Pending Documents</option>
          <option value="in_review">In Review</option>
          <option value="submitted">Submitted</option>
          <option value="processing">Processing</option>
          <option value="approved">Approved</option>
          <option value="delivered">Delivered</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {loading ? (
        <div className="glass-panel-opaque p-12 flex flex-col items-center justify-center gap-2">
          <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
          <p className="text-xs text-slate-500">Loading visa applications...</p>
        </div>
      ) : visas.length === 0 ? (
        <div className="glass-panel-opaque p-12 text-center space-y-3">
          <Stamp className="w-8 h-8 text-blue-600 mx-auto" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">No visa applications yet</h2>
          <p className="text-xs text-slate-500">Open your first visa application with automated document checklist tracking and customer notifications.</p>
          <button onClick={() => setModalOpen(true)} className="px-4 py-2 text-xs rounded-xl erp-btn-primary cursor-pointer">
            + New Visa Application
          </button>
        </div>
      ) : (
        <div className="glass-panel-opaque overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/70 text-slate-600 font-semibold">
              <tr>
                <th className="p-3.5">Ref / Applicant</th>
                <th className="p-3.5">Country &amp; Category</th>
                <th className="p-3.5">Passport</th>
                <th className="p-3.5">Checklist</th>
                <th className="p-3.5">Current Stage</th>
                <th className="p-3.5">Total Fee</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visas.map((v) => {
                const docsTotal = v.document_checklist?.length || 0;
                const docsVerified = (v.document_checklist || []).filter((d) => d.verified || d.received).length;
                return (
                  <tr key={v.id} className="hover:bg-blue-50/30">
                    <td className="p-3.5">
                      <span className="font-mono font-bold text-blue-700 block">{v.application_reference}</span>
                      <span className="font-semibold text-slate-900 dark:text-white">{v.applicant_name}</span>
                    </td>
                    <td className="p-3.5">
                      <span className="font-bold block">{v.country}</span>
                      <span className="text-[11px] text-slate-500 capitalize">{v.visa_category.replace('_', ' ')}</span>
                    </td>
                    <td className="p-3.5 font-mono">
                      {v.passport_number}
                      {v.passport_expiry && (
                        <span className="block text-[10px] font-sans text-slate-400">Exp: {v.passport_expiry}</span>
                      )}
                    </td>
                    <td className="p-3.5">
                      <span className="font-semibold text-slate-700">
                        {docsVerified}/{docsTotal} docs
                      </span>
                    </td>
                    <td className="p-3.5">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 capitalize">
                        {v.current_stage.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="p-3.5">
                      <span className="font-extrabold">
                        {v.currency === 'BDT' ? '৳' : `${v.currency} `}
                        {Number(v.total_fee).toLocaleString()}
                      </span>
                      <span className="block text-[10px] uppercase text-slate-500">{v.payment_status}</span>
                    </td>
                    <td className="p-3.5 text-right space-x-2">
                      <button
                        onClick={() => {
                          setSelectedVisa(v);
                          setNextStage(v.current_stage);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg erp-btn-primary text-xs cursor-pointer"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        <span>Checklist &amp; Stage</span>
                      </button>
                      <Link
                        href={`/invoices?contactId=${v.contact_id}&visaId=${v.id}&title=${encodeURIComponent(`${v.application_reference} - ${v.country} Visa`)}&amount=${v.total_fee}&currency=${v.currency}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg erp-btn-secondary text-xs"
                      >
                        <Receipt className="w-3 h-3 text-emerald-600" />
                        <span>Invoice</span>
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Visa Application Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
          <div className="w-full max-w-2xl glass-panel-opaque p-6 max-h-[90vh] overflow-y-auto space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                New Visa Application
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

            <form onSubmit={handleCreateVisa} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Customer *</label>
                  <select
                    value={contactId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      setContactId(cid);
                      const c = customers.find((x) => x.id === cid);
                      if (c) {
                        setApplicantName(`${c.first_name} ${c.last_name}`.trim());
                        if (c.passport_number) setPassportNumber(c.passport_number);
                        if (c.passport_expiry) setPassportExpiry(c.passport_expiry);
                      }
                    }}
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
                  <label className="block font-semibold mb-1">Destination Country *</label>
                  <input
                    type="text"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="e.g. United Arab Emirates / Schengen / UK"
                    className="w-full px-3 py-2 erp-input"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Visa Category *</label>
                  <select
                    value={visaCategory}
                    onChange={(e) => setVisaCategory(e.target.value as VisaCategory)}
                    className="w-full px-3 py-2 erp-input"
                  >
                    <option value="tourist">Tourist Visa</option>
                    <option value="business">Business Visa</option>
                    <option value="umrah_hajj">Umrah / Hajj Visa</option>
                    <option value="student">Student Visa</option>
                    <option value="medical">Medical Visa</option>
                    <option value="work">Work Visa</option>
                    <option value="family">Family Visit</option>
                    <option value="transit">Transit Visa</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Applicant Full Name *</label>
                  <input
                    type="text"
                    value={applicantName}
                    onChange={(e) => setApplicantName(e.target.value)}
                    className="w-full px-3 py-2 erp-input"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Passport Number *</label>
                  <input
                    type="text"
                    value={passportNumber}
                    onChange={(e) => setPassportNumber(e.target.value)}
                    placeholder="A01234567"
                    className="w-full px-3 py-2 erp-input uppercase"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Passport Expiry</label>
                  <input
                    type="date"
                    value={passportExpiry}
                    onChange={(e) => setPassportExpiry(e.target.value)}
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Intended Travel Date</label>
                  <input
                    type="date"
                    value={intendedTravelDate}
                    onChange={(e) => setIntendedTravelDate(e.target.value)}
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Expected Decision Date</label>
                  <input
                    type="date"
                    value={expectedDecisionDate}
                    onChange={(e) => setExpectedDecisionDate(e.target.value)}
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Embassy Fee (BDT)</label>
                  <input
                    type="number"
                    min="0"
                    value={embassyFee}
                    onChange={(e) => setEmbassyFee(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Azraq Service Charge (BDT)</label>
                  <input
                    type="number"
                    min="0"
                    value={serviceCharge}
                    onChange={(e) => setServiceCharge(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Visa Agent / Supplier (Internal)</label>
                  <select
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className="w-full px-3 py-2 erp-input"
                  >
                    <option value="">Direct Embassy Processing</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Internal Agent Cost (BDT)</label>
                  <input
                    type="number"
                    min="0"
                    value={supplierCost}
                    onChange={(e) => setSupplierCost(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Customer Instructions</label>
                  <textarea
                    rows={2}
                    value={customerNotes}
                    onChange={(e) => setCustomerNotes(e.target.value)}
                    placeholder="Bring original passport before Thursday..."
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Internal Staff Notes</label>
                  <textarea
                    rows={2}
                    value={internalNotes}
                    onChange={(e) => setInternalNotes(e.target.value)}
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                <span className="font-bold text-slate-900 dark:text-white">
                  Total Customer Charge: ৳{(embassyFee + serviceCharge).toLocaleString()}
                </span>
                <div className="flex items-center gap-2">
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
                    <span>Create Visa Record</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Checklist & Stage Progression Modal */}
      {selectedVisa && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
          <div className="w-full max-w-2xl glass-panel-opaque p-6 max-h-[90vh] overflow-y-auto space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <span className="font-mono font-bold text-blue-700">{selectedVisa.application_reference}</span>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {selectedVisa.country} Visa — {selectedVisa.applicant_name}
                </h2>
              </div>
              <button onClick={() => setSelectedVisa(null)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="font-bold text-slate-800 dark:text-slate-200">Required Document Checklist</p>
              {(selectedVisa.document_checklist || []).map((item, idx) => (
                <div
                  key={item.id}
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 flex items-center justify-between gap-2"
                >
                  <span className="font-medium">{item.name}</span>
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.received}
                        onChange={(e) => {
                          const next = [...selectedVisa.document_checklist];
                          next[idx] = { ...next[idx], received: e.target.checked };
                          setSelectedVisa({ ...selectedVisa, document_checklist: next });
                        }}
                      />
                      <span>Received</span>
                    </label>
                    <label className="inline-flex items-center gap-1 cursor-pointer text-emerald-700 font-semibold">
                      <input
                        type="checkbox"
                        checked={item.verified}
                        onChange={(e) => {
                          const next = [...selectedVisa.document_checklist];
                          next[idx] = {
                            ...next[idx],
                            received: e.target.checked ? true : next[idx].received,
                            verified: e.target.checked,
                          };
                          setSelectedVisa({ ...selectedVisa, document_checklist: next });
                        }}
                      />
                      <span>Verified</span>
                    </label>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block font-semibold mb-1">Workflow Stage</label>
                <select
                  value={nextStage}
                  onChange={(e) => setNextStage(e.target.value)}
                  className="w-full px-3 py-2 erp-input"
                >
                  {stages.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Timeline Update Note (Sent to Customer)</label>
                <input
                  type="text"
                  value={stageNote}
                  onChange={(e) => setStageNote(e.target.value)}
                  placeholder="e.g. Submitted passport to VFS Global Dhaka"
                  className="w-full px-3 py-2 erp-input"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setSelectedVisa(null)}
                className="px-4 py-2 rounded-xl erp-btn-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                disabled={saving}
                onClick={handleUpdateVisaStage}
                className="px-5 py-2 rounded-xl erp-btn-primary inline-flex items-center gap-1.5 cursor-pointer"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Save &amp; Notify Customer</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Configurable Visa Workflow Stages Modal */}
      {stagesModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
          <div className="w-full max-w-lg glass-panel-opaque p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Configure Visa Workflow Stages
              </h2>
              <button onClick={() => setStagesModalOpen(false)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto">
              {editableStages.map((s, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="w-6 text-slate-400 font-bold">{idx + 1}.</span>
                  <input
                    type="text"
                    value={s.label}
                    onChange={(e) =>
                      setEditableStages((prev) =>
                        prev.map((st, i) =>
                          i === idx
                            ? {
                                ...st,
                                label: e.target.value,
                                key: st.key || e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
                              }
                            : st
                        )
                      )
                    }
                    className="flex-1 px-3 py-1.5 erp-input"
                  />
                  <button
                    type="button"
                    disabled={editableStages.length <= 2}
                    onClick={() => setEditableStages((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                setEditableStages((prev) => [
                  ...prev,
                  { key: `stage_${prev.length + 1}`, label: 'New Visa Stage', order: prev.length + 1 },
                ])
              }
              className="text-blue-700 font-bold hover:underline cursor-pointer"
            >
              + Add Custom Stage
            </button>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => setStagesModalOpen(false)}
                className="px-4 py-2 rounded-xl erp-btn-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                disabled={saving}
                onClick={handleSaveCustomStages}
                className="px-5 py-2 rounded-xl erp-btn-primary cursor-pointer"
              >
                Save Workflow Stages
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function VisaManagementPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-xs text-slate-500">Loading visa applications...</div>}>
      <VisaManagementInner />
    </Suspense>
  );
}
