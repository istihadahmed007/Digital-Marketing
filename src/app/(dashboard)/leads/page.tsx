'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  getCustomerEnquiries,
  assignAndUpdateEnquiry,
  getUnifiedCustomers,
} from '@/lib/actions/customers';
import { getWorkspaceMembers } from '@/lib/actions/workspaces';
import { CustomerEnquiry } from '@/lib/types/erp';
import { Contact, WorkspaceMember } from '@/lib/types/crm';
import {
  UserCheck,
  Search,
  Loader2,
  Flame,
  Briefcase,
  CheckSquare,
  Building2,
  FileInput,
  ArrowRight,
  Clock,
  CheckCircle2,
} from 'lucide-react';

import {useSearchParams} from 'next/navigation';
export default function LeadsPage(){return <React.Suspense><RouteContent/></React.Suspense>}
function LeadsAndCrmPage() {
 const searchParams=useSearchParams();
  const [workspaceId] = useState<string>(() =>
    typeof window !== 'undefined'
      ? localStorage.getItem('nexusmark_active_workspace') || 'ws-default'
      : 'ws-default'
  );

  const [tab, setTab] = useState<'enquiries' | 'leads'> (searchParams.get('tab')==='enquiries'?'enquiries':'leads');
  const [enquiries, setEnquiries] = useState<CustomerEnquiry[]>([]);
  const [leads, setLeads] = useState<Contact[]>([]);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [enqRes, leadRes, memRes] = await Promise.all([
      getCustomerEnquiries(workspaceId, { status: statusFilter, search }),
      getUnifiedCustomers(workspaceId, { search, pageSize: 50 }),
      getWorkspaceMembers(workspaceId),
    ]);
    setEnquiries(enqRes);
    setLeads(leadRes.customers.filter((c) => c.lifecycle_stage !== 'customer' || c.lead_status !== 'customer'));
    setMembers(memRes.filter((m) => m.role !== 'customer'));
    setLoading(false);
  }, [workspaceId, statusFilter, search]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleAssignEnquiry = async (enquiryId: string, assignedUserId: string) => {
    const res = await assignAndUpdateEnquiry(workspaceId, enquiryId, {
      assigned_to: assignedUserId || null,
      status: assignedUserId ? 'assigned' : 'new',
    });
    if (res.success) {
      setFeedback('Enquiry assigned and team member notified.');
      await loadAll();
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Contextual CRM Sub-Tools */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Leads</h1>
          <p className="text-xs text-slate-500 mt-0.5">Assign enquiries and track the next step for each lead.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link href="/deals" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl erp-btn-secondary">
            <Briefcase className="w-3.5 h-3.5 text-[#2E5A14]" />
            <span>Sales Pipeline</span>
          </Link>
          <Link href="/tasks" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl erp-btn-secondary">
            <CheckSquare className="w-3.5 h-3.5 text-[#2E5A14]" />
            <span>Follow-up Tasks</span>
          </Link>
          <Link href="/companies" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl erp-btn-secondary">
            <Building2 className="w-3.5 h-3.5 text-[#2E5A14]" />
            <span>Corporate Accounts</span>
          </Link>
          <Link href="/forms" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl erp-btn-secondary">
            <FileInput className="w-3.5 h-3.5 text-[#2E5A14]" />
            <span>Website Forms</span>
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

      {/* Tabs & Search */}
      <div className="glass-panel p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setTab('enquiries')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
              tab === 'enquiries' ? 'bg-[#142E22] text-white' : 'erp-btn-secondary'
            }`}
          >
            Travel Enquiries ({enquiries.length})
          </button>
          <button
            onClick={() => setTab('leads')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
              tab === 'leads' ? 'bg-[#142E22] text-white' : 'erp-btn-secondary'
            }`}
          >
            Active Leads ({leads.length})
          </button>
        </div>

        <div className="flex items-center gap-2 flex-1 max-w-md">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search enquiries, destinations, or leads..."
              className="w-full pl-9 pr-3 py-2 text-xs erp-input"
            />
          </div>
          {tab === 'enquiries' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs erp-input"
            >
              <option value="all">All Statuses</option>
              <option value="new">New</option>
              <option value="assigned">Assigned</option>
              <option value="quoted">Quoted</option>
              <option value="converted">Converted</option>
            </select>
          )}
        </div>
      </div>

      {loading ? (
        <div className="glass-panel-opaque p-12 flex flex-col items-center justify-center gap-2">
          <Loader2 className="w-6 h-6 text-[#2E5A14] animate-spin" />
          <p className="text-xs text-slate-500">Loading CRM enquiries and leads...</p>
        </div>
      ) : tab === 'enquiries' ? (
        enquiries.length === 0 ? (
          <div className="glass-panel-opaque p-12 text-center space-y-2">
            <UserCheck className="w-7 h-7 text-[#2E5A14] mx-auto" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">No travel enquiries yet</h2>
            <p className="text-xs text-slate-500">
              Enquiries submitted via the Customer Portal or website forms appear here automatically.
            </p>
          </div>
        ) : (
          <div className="glass-panel-opaque overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/70 text-slate-600 font-semibold">
                <tr>
                  <th className="p-3.5">Enquiry</th>
                  <th className="p-3.5">Customer</th>
                  <th className="p-3.5">Service &amp; Destination</th>
                  <th className="p-3.5">Dates &amp; Pax</th>
                  <th className="p-3.5">Assigned Employee</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5 text-right">Next Step</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {enquiries.map((enq) => (
                  <tr key={enq.id} className="hover:bg-[#EBF7D8]">
                    <td className="p-3.5 font-mono font-bold text-[#2E5A14]">
                      {enq.enquiry_number}
                      <span className="block text-[10px] font-sans font-normal text-slate-400">
                        {new Date(enq.created_at).toLocaleDateString()}
                      </span>
                    </td>
                    <td className="p-3.5">
                      {enq.contact_id ? (
                        <Link href={`/customers/${enq.contact_id}`} className="font-bold hover:text-[#142E22]">
                          {enq.customer_name}
                        </Link>
                      ) : (
                        <span className="font-bold">{enq.customer_name}</span>
                      )}
                      <span className="block text-[11px] text-slate-500">{enq.customer_email}</span>
                    </td>
                    <td className="p-3.5">
                      <span className="font-semibold capitalize">{enq.service_type.replace('_', ' ')}</span>
                      <span className="block text-slate-600">{enq.destination}</span>
                    </td>
                    <td className="p-3.5 text-slate-600">
                      {enq.travel_start_date || 'Flexible'} • {enq.adults}A
                      {enq.children > 0 ? ` + ${enq.children}C` : ''}
                    </td>
                    <td className="p-3.5">
                      <select
                        aria-label="Assign Employee"
                        value={enq.assigned_to || ''}
                        onChange={(e) => handleAssignEnquiry(enq.id, e.target.value)}
                        className="px-2.5 py-1.5 erp-input text-xs"
                      >
                        <option value="">Unassigned</option>
                        {members.map((m) => (
                          <option key={m.user_id} value={m.user_id}>
                            {m.display_name || m.email || `${m.role} (${m.user_id.slice(0, 6)})`}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-3.5">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#EBF7D8] text-[#2E5A14] capitalize">
                        {enq.status}
                      </span>
                    </td>
                    <td className="p-3.5 text-right">
                      {enq.contact_id && (
                        <Link
                          href={`/quotations?contactId=${enq.contact_id}&enquiryId=${enq.id}&title=${encodeURIComponent(`${enq.service_type.replace('_', ' ')} - ${enq.destination}`)}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg erp-btn-primary text-xs"
                        >
                          <span>Create Quote</span>
                          <ArrowRight className="w-3 h-3" />
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : leads.length === 0 ? (
        <div className="glass-panel-opaque p-12 text-center text-xs text-slate-500">
          No open leads found. Add a new lead or capture leads from your enquiry forms.
        </div>
      ) : (
        <div className="glass-panel-opaque overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/70 text-slate-600 font-semibold">
              <tr>
                <th className="p-3.5">Lead</th>
                <th className="p-3.5">Lead Score</th>
                <th className="p-3.5">Stage</th>
                <th className="p-3.5">Source</th>
                <th className="p-3.5">Follow-up Reminder</th>
                <th className="p-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {leads.map((lead) => (
                <tr key={lead.id} className="hover:bg-[#EBF7D8]">
                  <td className="p-3.5">
                    <Link href={`/customers/${lead.id}`} className="font-bold text-slate-900 dark:text-white hover:text-[#142E22]">
                      {lead.first_name} {lead.last_name}
                    </Link>
                    <span className="block text-[11px] text-slate-500 font-mono">{lead.email}</span>
                  </td>
                  <td className="p-3.5">
                    <span className="inline-flex items-center gap-1 font-bold">
                      <Flame className="w-3.5 h-3.5 text-amber-500" />
                      {lead.lead_score || 0} pts
                    </span>
                  </td>
                  <td className="p-3.5 uppercase font-bold text-[11px] text-[#2E5A14]">
                    {lead.lifecycle_stage}
                  </td>
                  <td className="p-3.5 capitalize text-slate-600">
                    {(lead.source || 'direct').replace('_', ' ')}
                  </td>
                  <td className="p-3.5">
                    {lead.next_followup_at ? (
                      <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                        <Clock className="w-3.5 h-3.5" />
                        {new Date(lead.next_followup_at).toLocaleDateString()}
                      </span>
                    ) : (
                      <span className="text-slate-400">Not scheduled</span>
                    )}
                  </td>
                  <td className="p-3.5 text-right">
                    <Link
                      href={`/quotations?contactId=${lead.id}`}
                      className="px-3 py-1.5 rounded-lg erp-btn-secondary font-semibold"
                    >
                      Prepare Quote
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function RouteContent(){return <LeadsAndCrmPage key={useSearchParams().toString()} />}
