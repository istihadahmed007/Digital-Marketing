'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Logo } from '@/components/brand/Logo';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';
import { Workspace } from '@/lib/types/crm';
import { AiAssistantModal } from '@/components/ai/AiAssistantModal';

import {
  ChevronDown,
  LayoutDashboard,
  Users,
  UserCheck,
  Plane,
  Receipt,
  BookOpenCheck,
  Building2,
  Megaphone,
  Workflow,
  BarChart3,
  Settings,
  Menu,
  X,
  Bot,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';

import type { ErpPermission } from '@/lib/security/auth-context';

const sections: [string, typeof Users, [string, string, ErpPermission?][]][] = [
  [
    'Overview',
    LayoutDashboard,
    [
      ['Executive dashboard', '/dashboard', 'overview:read'],
      ['My dashboard', '/desk/mine', 'overview:read'],
      ['Calendar', '/calendar', 'marketing:read'],
      ['Notifications', '/desk/notifications', 'overview:read'],
    ],
  ],
  [
    'Sales & CRM',
    Users,
    [
      ['Enquiries', '/leads?tab=enquiries', 'crm:read'],
      ['Leads', '/leads', 'crm:read'],
      ['Sales pipeline', '/deals', 'crm:read'],
      ['Customers', '/customers', 'customers:read'],
      ['Companies', '/companies', 'crm:read'],
      ['Quotations', '/quotations', 'quotations:read'],
      ['Follow-ups & tasks', '/tasks'],
    ],
  ],
  [
    'Travel Operations',
    Plane,
    [
      ['All bookings', '/bookings', 'bookings:read'],
      ['Air ticketing', '/bookings?type=flight', 'bookings:read'],
      ['Visa processing', '/visas', 'visas:read'],
      ['Hotel booking', '/bookings?type=hotel', 'bookings:read'],
      ['Tour packages', '/bookings?type=tour_package', 'bookings:read'],
      ['Umrah packages', '/bookings?type=umrah_package', 'bookings:read'],
      ['Group departures', '/desk/groups', 'bookings:read'],
      ['Travel insurance', '/desk/insurance', 'bookings:read'],
      ['Ticket reissues', '/desk/reissues', 'bookings:read'],
      ['Customer refunds', '/invoices?tab=refunds', 'payments:read'],
    ],
  ],
  [
    'Finance & Accounting',
    BookOpenCheck,
    [
      ['Invoices', '/invoices', 'invoices:read'],
      ['Payments', '/invoices?tab=payments', 'payments:read'],
      ['Money receipts', '/invoices?tab=receipts', 'payments:read'],
      ['Suppliers', '/suppliers', 'suppliers:read'],
      ['Customer ledger', '/desk/customers', 'accounting:read'],
      ['Supplier ledger', '/desk/suppliers', 'accounting:read'],
      ['Receivables & payables', '/accounting?tab=arap', 'accounting:read'],
      ['Cash & bank', '/accounting?tab=reconciliation', 'accounting:read'],
      ['Expenses', '/expenses', 'expenses:read'],
      ['Chart of accounts', '/accounting', 'accounting:read'],
      ['Journal entries', '/accounting?tab=journal', 'accounting:read'],
      ['Trial balance', '/desk/trial', 'accounting:read'],
      ['Balance sheet', '/desk/balance', 'accounting:read'],
    ],
  ],
  [
    'Human Resources',
    UserCheck,
    [
      'Employees',
      'Attendance',
      'Leave',
      'Payroll',
      'Commission',
      'Performance',
    ].map((name) => [name, '/desk/' + name.toLowerCase(), 'settings:manage']),
  ],
  [
    'Marketing',
    Megaphone,
    [
      ['Marketing tools', '/marketing', 'marketing:read'],
      ['Email campaigns', '/campaigns', 'marketing:read'],
      ['WhatsApp drafts', '/desk/whatsapp', 'marketing:write'],
      ['Social accounts', '/social-accounts', 'marketing:read'],
      ['Social marketing', '/social-marketing', 'marketing:read'],
      ['Marketing analytics', '/seo/analytics', 'marketing:read'],
      ['Content studio', '/ai-studio', 'marketing:read'],
    ],
  ],
  [
    'Business Intelligence',
    BarChart3,
    [
      ['Sales reports', '/reports', 'reports:read'],
      ['Profit & cash flow', '/accounting?tab=statements', 'accounting:read'],
      ['Customer activity', '/desk/activity', 'accounting:read'],
      ['Employee reports', '/desk/staff', 'settings:manage'],
      ['AI insights', '/ai-tools', 'ai:query'],
    ],
  ],
  [
    'Customer Portal',
    Receipt,
    [
      ['Customer portal', '/portal'],
      ['New enquiry', '/portal/enquiry'],
    ],
  ],
  [
    'Agent / B2B Portal',
    Building2,
    [
      ['Agent accounts', '/desk/agents', 'settings:manage'],
      ['Agent requests', '/desk/requests', 'settings:manage'],
      ['Agent portal', '/agent', 'settings:manage'],
    ],
  ],
  ['Automation', Workflow, [['Workflows', '/automations', 'automations:read'], ['Azraq Chat', '/automations/chat', 'automations:read']]],
  [
    'Administration',
    Settings,
    [
      ['Company & users', '/settings/workspace', 'settings:read'],
      ['Branches', '/desk/branches', 'settings:manage'],
      ['Audit logs', '/desk/audit', 'settings:manage'],
      ['Register export', '/desk/export', 'settings:manage'],
      ['Integrations', '/integrations', 'settings:read'],
    ],
  ],
];

interface SidebarProps {
  workspaces: Workspace[];
  currentWorkspaceId?: string;
  permissions: ErpPermission[];
}

export function Sidebar({
  workspaces,
  currentWorkspaceId,
  permissions,
}: SidebarProps) {
  const pathname = usePathname();
  const [showAiModal, setShowAiModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCompact] = useState(true);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const [opened, setOpened] = useState<string | null>(null);
  const navGroups = sections
    .map(([label, icon, links]) => ({
      label,
      icon,
      items: links
        .filter(
          ([, , permission]) => !permission || permissions.includes(permission),
        )
        .map(([label, href]) => ({ label, href })),
    }))
    .filter((g) => g.items.length);
  const query = useSearchParams();
  const links = navGroups.flatMap((group) => group.items);
  const current =
    links.find(({ href }) => {
      const [path, params] = href.split('?');
      return (
        path === pathname &&
        params &&
        Array.from(new URLSearchParams(params)).every(
          ([key, value]) => query.get(key) === value,
        )
      );
    }) ??
    links.find(
      ({ href }) => href === pathname || pathname.startsWith(href + '/'),
    );
  const active = navGroups.find(
    (group) => current && group.items.includes(current),
  )?.label;
  const renderNavContent = (isCollapsed: boolean) => (
    <div className="flex flex-col h-full justify-between p-3">
      <div className="flex flex-col min-h-0 flex-1">
        {/* Brand Header */}
        <div
          className={`px-1.5 pt-1 pb-3 flex items-center ${
            isCollapsed ? 'justify-center' : 'justify-between'
          } shrink-0`}
        >
          <Link
            href="/dashboard"
            onClick={() => setMobileMenuOpen(false)}
            className="transition-opacity hover:opacity-90 flex items-center"
          >
            <Logo size="md" variant="dark" showText={!isCollapsed} />
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="md:hidden p-1.5 rounded-lg text-[#9BB2A5] hover:text-white cursor-pointer"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Workspace Switcher */}
        <div className="mb-3 shrink-0">
          <WorkspaceSwitcher
            workspaces={workspaces}
            currentWorkspaceId={currentWorkspaceId}
            compact={isCollapsed}
          />
        </div>

        {/* Grouped ERP Navigation */}
        <nav
          aria-label="ERP Main Navigation"
          className="digi-nav overflow-y-auto flex-1"
        >
          {navGroups.map(({ label, icon: Icon, items }) => {
            const expanded =
              !isCollapsed &&
              (opened ?? active ?? navGroups[0]?.label) === label;
            return (
              <div key={label} data-current={active === label}>
                <button
                  type="button"
                  title={label}
                  aria-label={label}
                  aria-expanded={expanded}
                  className={`flex items-center w-full justify-center rounded-xl gap-2 py-2 px-1 text-sm ${isCollapsed ? 'text-slate-900' : 'text-white'} ${active === label ? 'bg-white/30' : ''}`}
                  onClick={() => {
                    if (isCollapsed) setCompact(false);
                    setOpened(expanded ? '' : label);
                  }}
                >
                  <Icon size={18} strokeWidth={1.6} className="shrink-0" />
                  {!isCollapsed && (
                    <>
                      <span className="flex-1 text-left">{label}</span>
                      <ChevronDown
                        size={15}
                        aria-hidden="true"
                        className="digi-caret"
                      />
                    </>
                  )}
                </button>
                {expanded &&
                  items.map((item) => (
                    <Link
                      prefetch={false}
                      key={item.href}
                      href={item.href}
                      aria-current={item === current ? 'page' : undefined}
                      onClick={() => setMobileMenuOpen(false)}
                      className="digi-nav-link"
                    >
                      {item.label}
                    </Link>
                  ))}
              </div>
            );
          })}
        </nav>
      </div>

      {/* Bottom Controls: Portal, AI Assistant, Collapse, Logout */}
      <div className="digi-tools pt-3 mt-2 border-t border-white/10 space-y-1.5 shrink-0">
        <div>
          <button
            id="sidebar-ai-assistant-btn"
            title="Assistant"
            aria-label="Assistant"
            type="button"
            onClick={() => {
              setShowAiModal(true);
              setMobileMenuOpen(false);
            }}
            className="w-full flex items-center justify-center gap-2 h-10 px-2 rounded-lg text-sm font-medium text-[#D3E0D9] bg-white/[0.05] border border-white/10 hover:bg-white/[0.1] hover:text-white transition-colors cursor-pointer"
          >
            <Bot className="w-3.5 h-3.5 text-[#d7dcff]" />
            {!isCollapsed && <span>Assistant</span>}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setCompact(!collapsed)}
          className={`hidden md:flex items-center ${
            isCollapsed ? 'justify-center px-2' : 'justify-center gap-2 px-3'
          } w-full h-10 rounded-lg text-sm font-medium text-[#D3E0D9] bg-white/[0.05] border border-white/10 hover:bg-white/[0.1] hover:text-white transition-colors cursor-pointer`}
          title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {isCollapsed ? (
            <PanelLeftOpen
              className="w-4 h-4 text-[#9BB2A5]"
              strokeWidth={1.5}
            />
          ) : (
            <>
              <PanelLeftClose
                className="w-4 h-4 text-[#9BB2A5]"
                strokeWidth={1.5}
              />
              <span>Collapse</span>
            </>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Top Header Bar (< md) */}
      <div className="md:hidden flex items-center justify-between px-4 py-3 bg-[#142E22] border-b border-white/10 w-full shrink-0">
        <Link href="/dashboard">
          <Logo size="sm" variant="dark" />
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAiModal(true)}
            className="p-2 rounded-lg bg-white/10 text-[#d7dcff] cursor-pointer"
            title="AI Business Assistant"
            aria-label="Open AI Business Assistant"
          >
            <Bot className="w-4 h-4" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 rounded-lg bg-white/10 border border-white/15 text-white cursor-pointer"
            aria-label="Open Navigation Menu"
          >
            <Menu className="w-5 h-5" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* Desktop sidebar */}
      <aside
        data-compact={collapsed}
        className={`hidden md:flex ${
          collapsed ? 'md:w-[76px]' : 'md:w-64'
        } flex-col h-full shrink-0 select-none relative z-30 p-2.5 pr-2 transition-[width] duration-200`}
      >
        <div className="w-full h-full rounded-2xl bg-[#142E22] border border-white/10 shadow-[0_2px_8px_rgba(10,25,18,0.12)] flex flex-col justify-between">
          {renderNavContent(collapsed)}
        </div>
      </aside>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-[#0A1811]/60 transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="digi-drawer relative w-72 max-w-[86vw] bg-[#142E22] h-full flex flex-col z-10 shadow-2xl border-r border-white/10">
            {renderNavContent(false)}
          </div>
        </div>
      )}

      {/* Grounded AI Business Assistant Modal */}
      <AiAssistantModal
        isOpen={showAiModal}
        onClose={() => setShowAiModal(false)}
        workspaceId={currentWorkspaceId}
      />
    </>
  );
}
