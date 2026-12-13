'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Logo } from '@/components/brand/Logo';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';
import { Workspace, WorkspaceRole } from '@/lib/types/crm';
import { AiAssistantModal } from '@/components/ai/AiAssistantModal';
import {
  LayoutDashboard,
  Users,
  UserCheck,
  FileSpreadsheet,
  Plane,
  Stamp,
  Receipt,
  BookOpenCheck,
  Wallet,
  Building2,
  Megaphone,
  Workflow,
  BarChart3,
  Settings,
  Menu,
  X,
  Sparkles,
  ExternalLink,
} from 'lucide-react';

interface SidebarProps {
  workspaces: Workspace[];
  currentWorkspaceId?: string;
  userEmail?: string;
  userRole?: WorkspaceRole;
}

export function Sidebar({
  workspaces,
  currentWorkspaceId,
}: SidebarProps) {
  const pathname = usePathname();
  const [showAiModal, setShowAiModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Canonical 14-item Azraq Trips Business Automation ERP Navigation
  const navItems = [
    {
      label: 'Overview',
      href: '/dashboard',
      icon: LayoutDashboard,
      active: pathname === '/dashboard',
    },
    {
      label: 'Customers',
      href: '/customers',
      icon: Users,
      active: pathname.startsWith('/customers') || pathname.startsWith('/contacts'),
    },
    {
      label: 'Leads & CRM',
      href: '/leads',
      icon: UserCheck,
      active:
        pathname.startsWith('/leads') ||
        pathname.startsWith('/deals') ||
        pathname.startsWith('/companies') ||
        pathname.startsWith('/tasks') ||
        pathname.startsWith('/forms'),
    },
    {
      label: 'Sales & Quotations',
      href: '/quotations',
      icon: FileSpreadsheet,
      active: pathname.startsWith('/quotations'),
    },
    {
      label: 'Travel Bookings',
      href: '/bookings',
      icon: Plane,
      active: pathname.startsWith('/bookings'),
    },
    {
      label: 'Visa Management',
      href: '/visas',
      icon: Stamp,
      active: pathname.startsWith('/visas'),
    },
    {
      label: 'Invoices & Payments',
      href: '/invoices',
      icon: Receipt,
      active: pathname.startsWith('/invoices'),
    },
    {
      label: 'Accounting',
      href: '/accounting',
      icon: BookOpenCheck,
      active: pathname.startsWith('/accounting'),
    },
    {
      label: 'Expenses',
      href: '/expenses',
      icon: Wallet,
      active: pathname.startsWith('/expenses'),
    },
    {
      label: 'Suppliers',
      href: '/suppliers',
      icon: Building2,
      active: pathname.startsWith('/suppliers'),
    },
    {
      label: 'Marketing',
      href: '/marketing',
      icon: Megaphone,
      active:
        pathname.startsWith('/marketing') ||
        pathname.startsWith('/campaigns') ||
        pathname.startsWith('/calendar') ||
        pathname.startsWith('/seo') ||
        pathname.startsWith('/ai-studio') ||
        pathname.startsWith('/ai-tools') ||
        pathname.startsWith('/shorts') ||
        pathname.startsWith('/social-accounts') ||
        pathname.startsWith('/social-marketing'),
    },
    {
      label: 'Automation',
      href: '/automations',
      icon: Workflow,
      active: pathname.startsWith('/automations'),
    },
    {
      label: 'Reports',
      href: '/reports',
      icon: BarChart3,
      active: pathname.startsWith('/reports') || pathname.startsWith('/analytics'),
    },
    {
      label: 'Settings',
      href: '/settings/workspace',
      icon: Settings,
      active: pathname.startsWith('/settings') || pathname.startsWith('/integrations'),
    },
  ];

  const renderNavContent = () => (
    <div className="flex flex-col h-full justify-between p-3.5">
      <div className="flex flex-col min-h-0 flex-1">
        {/* Brand Header */}
        <div className="px-2.5 pt-1.5 pb-4 flex items-center justify-between shrink-0">
          <Link
            href="/dashboard"
            onClick={() => setMobileMenuOpen(false)}
            className="transition-opacity hover:opacity-90 flex items-center gap-2"
          >
            <Logo size="md" />
          </Link>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="md:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-900 cursor-pointer"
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
          />
        </div>

        {/* Main 14-item ERP Navigation */}
        <nav
          aria-label="ERP Main Navigation"
          className="space-y-0.5 overflow-y-auto flex-1 pr-1"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.active;

            return (
              <Link
                key={item.label}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`group flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all duration-150 cursor-pointer ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/20'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-blue-50/70 dark:hover:bg-slate-800/50'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 transition-colors ${
                    isActive
                      ? 'text-white'
                      : 'text-slate-400 group-hover:text-blue-600 dark:text-slate-400 dark:group-hover:text-sky-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Bottom Quick Utilities: Customer Portal Link & AI Business Assistant */}
      <div className="pt-3 mt-2 border-t border-blue-100 dark:border-slate-800 space-y-1.5 shrink-0">
        <Link
          href="/portal"
          onClick={() => setMobileMenuOpen(false)}
          className="flex items-center justify-between w-full px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-blue-700 hover:bg-sky-50/80 dark:hover:bg-slate-800 transition"
        >
          <span>Customer Portal</span>
          <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
        </Link>

        <button
          id="sidebar-ai-assistant-btn"
          onClick={() => {
            setShowAiModal(true);
            setMobileMenuOpen(false);
          }}
          className="flex items-center justify-center gap-2 w-full py-2.5 px-3 text-xs font-bold rounded-xl erp-btn-primary glass-button-press cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5 text-sky-200" />
          <span>AI Business Assistant</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Top Header Bar (< md) */}
      <div className="md:hidden flex items-center justify-between px-4 py-3 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl border-b border-blue-100 dark:border-slate-800 w-full shrink-0">
        <Link href="/dashboard">
          <Logo size="sm" />
        </Link>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowAiModal(true)}
            className="p-2 rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-sky-300 cursor-pointer"
            title="AI Business Assistant"
            aria-label="Open AI Business Assistant"
          >
            <Sparkles className="w-4 h-4" />
          </button>
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white cursor-pointer"
            aria-label="Open Navigation Menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Desktop Persistent Sidebar */}
      <aside className="hidden md:flex md:w-64 flex-col h-full shrink-0 select-none p-3 pl-3.5">
        <div className="w-full h-full rounded-2xl bg-white/88 dark:bg-slate-900/88 backdrop-blur-2xl border border-blue-100/90 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col justify-between">
          {renderNavContent()}
        </div>
      </aside>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[86vw] bg-white dark:bg-slate-900 h-full flex flex-col z-10 shadow-2xl p-1.5">
            {renderNavContent()}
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
