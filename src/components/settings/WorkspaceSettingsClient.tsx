'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Building2,
  ShieldCheck,
  Users,
  Calendar,
  Save,
  UserPlus,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Plug,
  Stamp,
} from 'lucide-react';
import { Workspace, WorkspaceMember, WorkspaceRole } from '@/lib/types/crm';
import {
  updateWorkspaceProfile,
  updateWorkspaceMemberRole,
  toggleWorkspaceMemberActive,
  addWorkspaceMemberByEmail,
} from '@/lib/actions/workspaces';

const ROLE_OPTIONS: Array<{ value: WorkspaceRole; label: string }> = [
  { value: 'owner', label: 'Owner' },
  { value: 'admin', label: 'Administrator' },
  { value: 'sales', label: 'Sales Employee' },
  { value: 'travel_consultant', label: 'Travel Consultant' },
  { value: 'visa_officer', label: 'Visa Officer' },
  { value: 'accountant', label: 'Accountant' },
  { value: 'marketing', label: 'Marketing Employee' },
  { value: 'customer', label: 'Customer (Portal Only)' },
];

interface WorkspaceSettingsClientProps {
  currentWorkspace: Workspace;
  members: WorkspaceMember[];
}

export function WorkspaceSettingsClient({
  currentWorkspace,
  members: initialMembers,
}: WorkspaceSettingsClientProps) {
  const [workspace, setWorkspace] = useState<Workspace>(currentWorkspace);
  const [members, setMembers] = useState<WorkspaceMember[]>(initialMembers);

  const [name, setName] = useState(currentWorkspace.name || '');
  const [businessEmail, setBusinessEmail] = useState(currentWorkspace.business_email || '');
  const [businessPhone, setBusinessPhone] = useState(currentWorkspace.business_phone || '');
  const [businessAddress, setBusinessAddress] = useState(currentWorkspace.business_address || '');
  const [defaultCurrency, setDefaultCurrency] = useState(
    currentWorkspace.default_currency || 'BDT'
  );
  const [timezone, setTimezone] = useState(currentWorkspace.timezone || 'Asia/Dhaka');

  const [savingProfile, setSavingProfile] = useState(false);
  const [addingMember, setAddingMember] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newRole, setNewRole] = useState<WorkspaceRole>('travel_consultant');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const notify = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 5000);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await updateWorkspaceProfile(workspace.id, {
        name,
        business_email: businessEmail,
        business_phone: businessPhone,
        business_address: businessAddress,
        default_currency: defaultCurrency,
        timezone,
      });
      if (res.success && res.workspace) {
        setWorkspace(res.workspace);
        notify('success', 'Business settings updated successfully.');
      } else {
        notify('error', res.error || 'Failed to update settings.');
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRoleChange = async (memberId: string, role: WorkspaceRole) => {
    const res = await updateWorkspaceMemberRole(workspace.id, memberId, role);
    if (res.success) {
      setMembers((prev) => prev.map((m) => (m.id === memberId ? { ...m, role } : m)));
      notify('success', 'Employee role updated.');
    } else {
      notify('error', res.error || 'Failed to update role.');
    }
  };

  const handleToggleActive = async (member: WorkspaceMember) => {
    const nextActive = member.is_active === false;
    const res = await toggleWorkspaceMemberActive(workspace.id, member.id, nextActive);
    if (res.success) {
      setMembers((prev) =>
        prev.map((m) => (m.id === member.id ? { ...m, is_active: nextActive } : m))
      );
      notify('success', nextActive ? 'Member activated.' : 'Member deactivated.');
    } else {
      notify('error', res.error || 'Failed to update status.');
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingMember(true);
    try {
      const res = await addWorkspaceMemberByEmail(workspace.id, {
        email: newEmail,
        role: newRole,
        display_name: newDisplayName,
      });
      if (res.success && res.member) {
        setMembers((prev) => {
          const exists = prev.some((m) => m.id === res.member!.id);
          return exists
            ? prev.map((m) => (m.id === res.member!.id ? res.member! : m))
            : [...prev, res.member!];
        });
        setNewEmail('');
        setNewDisplayName('');
        notify('success', 'Team member role saved.');
      } else {
        notify('error', res.error || 'Unable to assign employee.');
      }
    } finally {
      setAddingMember(false);
    }
  };

  return (
    <div className="max-w-5xl space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="pb-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#111C16]">
            Settings, Team &amp; Security Controls
          </h1>
          <p className="text-xs text-[#526058] mt-1">
            Manage Azraq Trips business profile, employee roles &amp; permissions, and tenant security.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/visas"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-white border border-slate-200 text-[#111C16] hover:bg-[#EBF7D8]"
          >
            <Stamp className="w-3.5 h-3.5 text-[#2E5A14]" />
            Visa Stages
          </Link>
          <Link
            href="/integrations"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-[#142E22] text-white hover:bg-[#1C3D2D]"
          >
            <Plug className="w-3.5 h-3.5" />
            Integrations
            <ExternalLink className="w-3 h-3" />
          </Link>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border flex items-center gap-2 text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Business Profile Form */}
      <form onSubmit={handleSaveProfile} className="p-6 rounded-2xl glass-panel-opaque space-y-4">
        <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
          <div className="w-10 h-10 rounded-xl bg-[#EBF7D8] border border-[#E5EAE7] flex items-center justify-center text-[#2E5A14]">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#111C16]">Business Profile &amp; Defaults</h2>
            <p className="text-xs text-[#526058] font-mono">
              Workspace ID: {workspace.id} • Slug: {workspace.slug}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-[#111C16] mb-1">
              Business Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Azraq Trips"
              className="erp-input"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#111C16] mb-1">Official Contact Email</label>
            <input
              type="email"
              value={businessEmail}
              onChange={(e) => setBusinessEmail(e.target.value)}
              placeholder="hello@azraqtrips.com"
              className="erp-input"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#111C16] mb-1">Business Phone</label>
            <input
              type="text"
              value={businessPhone}
              onChange={(e) => setBusinessPhone(e.target.value)}
              placeholder="+880 17..."
              className="erp-input"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#111C16] mb-1">Office Address</label>
            <input
              type="text"
              value={businessAddress}
              onChange={(e) => setBusinessAddress(e.target.value)}
              placeholder="Dhaka, Bangladesh"
              className="erp-input"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#111C16] mb-1">Default Ledger Currency</label>
            <select
              value={defaultCurrency}
              onChange={(e) => setDefaultCurrency(e.target.value)}
              className="erp-input"
            >
              <option value="BDT">BDT — Bangladeshi Taka</option>
              <option value="USD">USD — US Dollar</option>
              <option value="SAR">SAR — Saudi Riyal</option>
              <option value="AED">AED — UAE Dirham</option>
              <option value="EUR">EUR — Euro</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-[#111C16] mb-1">Operational Timezone</label>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="erp-input"
            >
              <option value="Asia/Dhaka">Asia/Dhaka (UTC+6)</option>
              <option value="UTC">UTC</option>
              <option value="Asia/Riyadh">Asia/Riyadh</option>
              <option value="Asia/Dubai">Asia/Dubai</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
          <span className="text-[#526058] flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-[#2E5A14]" />
            Created {new Date(workspace.created_at).toLocaleDateString()}
          </span>

          <button
            type="submit"
            disabled={savingProfile}
            className="erp-btn-primary inline-flex items-center gap-1.5"
          >
            {savingProfile ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save Business Settings
          </button>
        </div>
      </form>

      {/* Team Members & RBAC */}
      <div className="p-6 rounded-2xl glass-panel-opaque space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#2E5A14]" />
            <h3 className="text-base font-bold text-[#111C16]">
              Team Members &amp; Role Permissions ({members.length})
            </h3>
          </div>
        </div>

        {/* Add Registered Employee Form */}
        <form
          onSubmit={handleAddMember}
          className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 md:grid-cols-4 gap-3 items-end text-xs"
        >
          <div>
            <label className="block font-semibold text-[#111C16] mb-1">
              Employee Email <span className="text-rose-500">*</span>
            </label>
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="staff@azraqtrips.com"
              className="erp-input"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#111C16] mb-1">Display Name</label>
            <input
              type="text"
              value={newDisplayName}
              onChange={(e) => setNewDisplayName(e.target.value)}
              placeholder="Consultant Name"
              className="erp-input"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#111C16] mb-1">Role</label>
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as WorkspaceRole)}
              className="erp-input"
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={addingMember}
            className="erp-btn-primary inline-flex items-center justify-center gap-1.5"
          >
            {addingMember ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <UserPlus className="w-3.5 h-3.5" />
            )}
            Assign Role
          </button>
        </form>

        <div className="divide-y divide-slate-100">
          {members.map((member) => (
            <div
              key={member.id}
              className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
            >
              <div>
                <p className="font-semibold text-[#111C16]">
                  {member.display_name || member.email || 'Team Member'}{' '}
                  {member.is_active === false && (
                    <span className="ml-2 px-2 py-0.5 text-[10px] rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                      Inactive
                    </span>
                  )}
                </p>
                <p className="text-[11px] text-[#526058] font-mono">
                  {member.email || member.user_id} • Joined{' '}
                  {new Date(member.created_at).toLocaleDateString()}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={member.role}
                  onChange={(e) => handleRoleChange(member.id, e.target.value as WorkspaceRole)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#111C16]"
                >
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                  <option value="member">Legacy Member</option>
                </select>

                <button
                  type="button"
                  onClick={() => handleToggleActive(member)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                    member.is_active === false
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-rose-50 hover:text-rose-700'
                  }`}
                >
                  {member.is_active === false ? 'Activate' : 'Deactivate'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Security & Isolation Status */}
      <div className="p-6 rounded-2xl glass-panel space-y-3">
        <div className="flex items-center gap-2 text-emerald-700">
          <ShieldCheck className="w-5 h-5 text-emerald-600" />
          <h3 className="text-sm font-bold text-[#111C16]">
            Row Level Security (RLS) &amp; Customer Portal Isolation Active
          </h3>
        </div>
        <p className="text-xs text-[#526058] leading-relaxed">
          All ERP tables enforce workspace staff isolation via{' '}
          <code className="bg-[#EBF7D8] border border-[#E5EAE7] px-1.5 py-0.5 rounded font-mono text-[#2E5A14]">
            public.is_workspace_member(workspace_id)
          </code>{' '}
          (explicitly excluding customer accounts and inactive members), financial role checks via{' '}
          <code className="bg-[#EBF7D8] border border-[#E5EAE7] px-1.5 py-0.5 rounded font-mono text-[#2E5A14]">
            public.has_workspace_role(...)
          </code>
          , and strict record-level isolation for Customer Portal users via{' '}
          <code className="bg-[#EBF7D8] border border-[#E5EAE7] px-1.5 py-0.5 rounded font-mono text-[#2E5A14]">
            public.is_portal_customer_of_contact(contact_id)
          </code>
          .
        </p>
      </div>
    </div>
  );
}
