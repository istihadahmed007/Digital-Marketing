'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Search,
  Bell,
  ChevronDown,
  User,
  LogOut,
  CheckCheck,
  ExternalLink,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import {
  getInternalNotifications,
  markInternalNotificationRead,
} from '@/lib/actions/notifications';
import { ErpNotification } from '@/lib/types/erp';

interface HeaderProps {
  userEmail?: string;
  workspaceName?: string;
  workspaceId?: string;
  userRole?: string;
}

export function Header({
  userEmail = 'staff@azraqtrips.com',
  workspaceName = 'Azraq Trips',
  workspaceId = 'ws-default',
  userRole = 'owner',
}: HeaderProps) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<ErpNotification[]>([]);

  const loadNotifications = useCallback(async () => {
    const items = await getInternalNotifications(workspaceId);
    setNotifications(items);
  }, [workspaceId]);

  useEffect(() => {
    let active = true;
    getInternalNotifications(workspaceId).then((items) => {
      if (active) setNotifications(items);
    });
    return () => {
      active = false;
    };
  }, [workspaceId]);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const getInitials = (email: string) => {
    if (!email) return 'AT';
    const parts = email.split('@')[0].split(/[._-]/);
    if (parts.length >= 2 && parts[0][0] && parts[1][0]) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return email.substring(0, 2).toUpperCase();
  };

  const handleSignOut = async () => {
    const supabase = createClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    router.push('/login');
    router.refresh();
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/customers?search=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  const handleMarkRead = async (notif: ErpNotification) => {
    if (!notif.is_read) {
      await markInternalNotificationRead(workspaceId, notif.id);
      await loadNotifications();
    }
    if (notif.action_url) {
      setNotificationsOpen(false);
      router.push(notif.action_url);
    }
  };

  return (
    <header className="w-full flex items-center justify-between gap-4 px-5 md:px-7 py-3 select-none z-20">
      {/* Global ERP Search */}
      <form onSubmit={handleSearchSubmit} className="relative flex-1 max-w-md">
        <div className="relative flex items-center">
          <Search className="absolute left-3.5 w-4 h-4 text-slate-400 pointer-events-none" />
          <input
            id="erp-global-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search customers, bookings, passport, or phone..."
            className="w-full pl-10 pr-4 py-2 text-xs rounded-xl bg-white/90 dark:bg-slate-900/80 border border-blue-100 dark:border-slate-700 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 shadow-2xs transition-all"
          />
        </div>
      </form>

      {/* Right Controls: Customer Portal Link, Real Notifications & User Menu */}
      <div className="flex items-center gap-2.5">
        <Link
          href="/portal"
          className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-blue-700 dark:text-sky-300 bg-blue-50/80 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800 hover:bg-blue-100/80 transition"
        >
          <span>Customer Portal</span>
          <ExternalLink className="w-3 h-3" />
        </Link>

        {/* Real Database Notifications Dropdown */}
        <div className="relative">
          <button
            id="erp-notifications-button"
            onClick={() => {
              const next = !notificationsOpen;
              setNotificationsOpen(next);
              if (next) loadNotifications();
            }}
            className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 hover:bg-white/80 dark:hover:bg-slate-800 border border-transparent hover:border-blue-100 transition-all cursor-pointer relative"
            title="Notifications"
            aria-label="Notifications"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {notificationsOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setNotificationsOpen(false)} />
              <div className="absolute right-0 mt-2 w-80 glass-panel-opaque p-3 rounded-2xl shadow-xl z-40">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    Business Notifications
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {unreadCount} unread
                  </span>
                </div>

                {notifications.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">
                    No notifications yet. Live alerts for enquiries, visas, invoices, and workflows appear here.
                  </div>
                ) : (
                  <div className="py-2 space-y-1.5 max-h-72 overflow-y-auto">
                    {notifications.map((notif) => (
                      <button
                        key={notif.id}
                        onClick={() => handleMarkRead(notif)}
                        className={`w-full text-left p-2.5 rounded-xl transition cursor-pointer flex items-start justify-between gap-2 ${
                          notif.is_read
                            ? 'bg-slate-50/70 dark:bg-slate-800/30 text-slate-600 dark:text-slate-400'
                            : 'bg-blue-50/80 dark:bg-blue-950/40 text-slate-900 dark:text-white border border-blue-200/60 dark:border-blue-800'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{notif.title}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                            {notif.message}
                          </p>
                          <span className="text-[10px] text-slate-400 mt-1 block">
                            {new Date(notif.created_at).toLocaleString()}
                          </span>
                        </div>
                        {!notif.is_read && (
                          <CheckCheck className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* User Profile Avatar & Role Badge */}
        <div className="relative">
          <button
            id="erp-user-menu-button"
            onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
            className="flex items-center gap-2 p-1 pr-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-blue-100 dark:border-slate-800 hover:border-blue-300 transition-all cursor-pointer"
          >
            <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-blue-700 to-sky-500 flex items-center justify-center text-white text-xs font-bold">
              {getInitials(userEmail)}
            </div>
            <div className="hidden lg:flex flex-col items-start leading-none">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 max-w-28 truncate">
                {workspaceName}
              </span>
              <span className="text-[10px] text-blue-600 dark:text-sky-400 font-semibold capitalize mt-0.5">
                {userRole.replace('_', ' ')}
              </span>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {profileDropdownOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setProfileDropdownOpen(false)} />
              <div className="absolute right-0 mt-2 w-60 glass-panel-opaque p-2 rounded-2xl shadow-xl z-40">
                <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 mb-1">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {userEmail}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {workspaceName} • <span className="capitalize font-semibold text-blue-600">{userRole.replace('_', ' ')}</span>
                  </p>
                </div>
                <button
                  onClick={() => {
                    setProfileDropdownOpen(false);
                    router.push('/settings/workspace');
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800 rounded-xl transition cursor-pointer"
                >
                  <User className="w-3.5 h-3.5 text-blue-600" />
                  <span>Settings &amp; Team Roles</span>
                </button>
                <button
                  onClick={handleSignOut}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl transition cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
