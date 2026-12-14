'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Logo } from '@/components/brand/Logo';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';
import { Workspace, WorkspaceRole } from '@/lib/types/crm';
import { AiAssistantModal } from '@/components/ai/AiAssistantModal';
import { createClient } from '@/lib/supabase/client';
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
  CheckSquare,
  Menu,
  X,
  Bot,
  ExternalLink,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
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
  const router = useRouter();
  const [showAiModal, setShowAiModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const handleLogout = async () => {
    const supabase = createClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setMobileMenuOpen(false);
    router.push('/login');
    router.refresh();
  };

  const navGroups = [
    {
      label: 'Workspace',
      items: [
        {
          label: 'Dashboard',
          href: '/dashboard',
          icon: LayoutDashboard,
          active: pathname === '/dashboard',
        },
      ],
    },
    {
      label: 'CRM & sales',
      items: [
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
            pathname.startsWith('/forms'),
        },
        {
          label: 'Quotations',
          href: '/quotations',
          icon: FileSpreadsheet,
          active: pathname.startsWith('/quotations'),
        },
      ],
    },
    {
      label: 'Operations',
      items: [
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
          label: 'Tasks',
          href: '/tasks',
          icon: CheckSquare,
          active: pathname.startsWith('/tasks'),
        },
      ],
    },
    {
      label: 'Finance',
      items: [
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
      ],
    },
    {
      label: 'Growth & system',
      items: [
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
      ],
    },
  ];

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
          className="overflow-y-auto flex-1 pr-0.5 space-y-4"
        >
          {navGroups.map((group) => (
            <div key={group.label}>
              {!isCollapsed && (
                <p className="px-2.5 mb-1.5 text-[11px] font-medium text-[#8BA396]">
                  {group.label}
                </p>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = item.active;

                  return (
                    <Link
                      key={item.label}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      title={isCollapsed ? item.label : undefined}
                      className={`group flex items-center ${
                        isCollapsed ? 'justify-center px-2' : 'gap-2.5 px-2.5'
                      } h-9 rounded-lg text-[13px] transition-colors duration-150 cursor-pointer ${
                        isActive
                          ? 'bg-[#9AE635] text-[#0E2218] font-medium'
                          : 'text-[#D3E0D9] hover:text-white hover:bg-white/[0.07] font-normal'
                      }`}
                    >
                      <span className="w-5 flex items-center justify-center shrink-0">
                        <Icon
                          strokeWidth={1.5}
                          className={`w-4 h-4 transition-colors ${
                            isActive
                              ? 'text-[#0E2218]'
                              : 'text-[#9BB2A5] group-hover:text-white'
                          }`}
                        />
                      </span>
                      {!isCollapsed && <span className="truncate">{item.label}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      {/* Bottom Controls: Portal, AI Assistant, Collapse, Logout */}
      <div className="pt-3 mt-2 border-t border-white/10 space-y-1.5 shrink-0">
        {!isCollapsed && (
          <div className="grid grid-cols-2 gap-1.5">
            <Link
              href="/portal"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center justify-center gap-1.5 h-8 px-2 rounded-lg text-[12px] font-medium text-[#D3E0D9] bg-white/[0.05] border border-white/10 hover:bg-white/[0.1] hover:text-white transition-colors"
            >
              <span>Portal</span>
              <ExternalLink className="w-3 h-3 text-[#9BB2A5]" />
            </Link>
            <button
              id="sidebar-ai-assistant-btn"
              type="button"
              onClick={() => {
                setShowAiModal(true);
                setMobileMenuOpen(false);
              }}
              className="flex items-center justify-center gap-1.5 h-8 px-2 rounded-lg text-[12px] font-medium text-[#D3E0D9] bg-white/[0.05] border border-white/10 hover:bg-white/[0.1] hover:text-white transition-colors cursor-pointer"
            >
              <Bot className="w-3.5 h-3.5 text-[#9AE635]" />
              <span>Assistant</span>
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          className={`hidden md:flex items-center ${
            isCollapsed ? 'justify-center px-2' : 'justify-center gap-2 px-3'
          } w-full h-9 rounded-lg text-[13px] font-medium text-[#D3E0D9] bg-white/[0.05] border border-white/10 hover:bg-white/[0.1] hover:text-white transition-colors cursor-pointer`}
          title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {isCollapsed ? (
            <PanelLeftOpen className="w-4 h-4 text-[#9BB2A5]" strokeWidth={1.5} />
          ) : (
            <>
              <PanelLeftClose className="w-4 h-4 text-[#9BB2A5]" strokeWidth={1.5} />
              <span>Collapse</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleLogout}
          title={isCollapsed ? 'Logout' : undefined}
          className={`flex items-center ${
            isCollapsed ? 'justify-center px-2' : 'justify-center gap-2 px-3'
          } w-full h-9 rounded-lg text-[13px] font-medium text-[#D3E0D9] bg-white/[0.05] border border-white/10 hover:bg-white/[0.1] hover:text-white transition-colors cursor-pointer`}
        >
          <LogOut className="w-4 h-4 text-[#9BB2A5]" strokeWidth={1.5} />
          {!isCollapsed && <span>Logout</span>}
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
            className="p-2 rounded-lg bg-white/10 text-[#9AE635] cursor-pointer"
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

      {/* Desktop Persistent Dark Forest-Green Sidebar */}
      <aside
        className={`hidden md:flex ${
          collapsed ? 'md:w-[76px]' : 'md:w-64'
        } flex-col h-full shrink-0 select-none p-2.5 pr-2 transition-[width] duration-200`}
      >
        <div className="w-full h-full rounded-2xl bg-[#142E22] border border-white/10 shadow-[0_2px_8px_rgba(10,25,18,0.12)] overflow-hidden flex flex-col justify-between">
          {renderNavContent(collapsed)}
        </div>
      </aside>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-[#0A1811]/60 transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[86vw] bg-[#142E22] h-full flex flex-col z-10 shadow-2xl border-r border-white/10">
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
