'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  Bell,
  ChevronDown,
  User,
  LogOut,
  CheckCheck,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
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
  userEmail = 'staff@nexuserp.com',
  workspaceName = 'Digi ERP',
  workspaceId = 'ws-default',
  userRole = 'owner',
}: HeaderProps) {
  const router = useRouter();
  const pathname = usePathname();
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
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        getInternalNotifications(workspaceId).then((items) => {
          if (active) setNotifications(items);
        });
      }
    }, 30000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [workspaceId]);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const getInitials = (email: string) => {
    if (!email) return 'NE';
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
    <header className="w-full h-16 flex items-center justify-between gap-2 px-4 sm:px-6 border-b border-[#E5EAE7] dark:border-white/10 bg-white dark:bg-[#111B16] select-none z-20 shrink-0">
      <div className="az-identity">
        <strong>{workspaceName}</strong>
        <span>{pathname === '/dashboard' ? 'Operations dashboard' : 'ERP workspace'}</span>
      </div>
      <form onSubmit={handleSearchSubmit} className="relative flex-1 max-w-md min-w-0">
        <div className="relative flex items-center">
          <Search
            className="absolute left-3.5 w-4 h-4 text-[#6E7D75] pointer-events-none"
            strokeWidth={1.5}
          />
          <input
            id="erp-global-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search customers"
            aria-label="Search customers"
            className="w-full h-9 pl-9 pr-4 text-sm rounded-xl bg-[#F7F9F8] dark:bg-white/[0.06] border border-[#E5EAE7] dark:border-white/10 text-[#111C16] dark:text-white placeholder-[#6E7D75] focus:outline-hidden focus:ring-2 focus:ring-[#142E22]/15 focus:border-[#142E22] dark:focus:border-[#9AE635] transition-colors"
          />
        </div>
      </form>

      {/* Right Controls: Refresh, Notifications, User Profile */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => router.refresh()}
          className="w-9 h-9 rounded-lg flex items-center justify-center text-[#526058] dark:text-[#A7BDB1] hover:text-[#111C16] dark:hover:text-white hover:bg-[#F2F5F3] dark:hover:bg-white/[0.08] border border-[#E5EAE7] dark:border-white/10 transition-colors cursor-pointer"
          title="Refresh page"
          aria-label="Refresh page"
        >
          <RefreshCw className="w-4 h-4" strokeWidth={1.5} />
        </button>

        {/* Real Database Notifications Dropdown */}
        <div className="relative">
          <button
            id="erp-notifications-button"
            type="button"
            onClick={() => {
              const next = !notificationsOpen;
              setNotificationsOpen(next);
              if (next) loadNotifications();
            }}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#526058] dark:text-[#A7BDB1] hover:text-[#111C16] dark:hover:text-white hover:bg-[#F2F5F3] dark:hover:bg-white/[0.08] border border-[#E5EAE7] dark:border-white/10 transition-colors cursor-pointer relative"
            title="Notifications"
            aria-label="Notifications"
          >
            <Bell className="w-4 h-4" strokeWidth={1.5} />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-[#142E22] text-[#9AE635] text-xs font-semibold flex items-center justify-center tabular-nums">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {notificationsOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setNotificationsOpen(false)} />
              <div className="absolute -right-16 sm:right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white dark:bg-[#16231C] border border-[#E5EAE7] dark:border-white/12 p-3 rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.08)] z-40">
                <div className="flex items-center justify-between pb-2 border-b border-[#E5EAE7] dark:border-white/10">
                  <span className="text-sm font-medium text-[#111C16] dark:text-white">
                    Notifications
                  </span>
                  <span className="text-xs font-mono text-[#6E7D75] tabular-nums">
                    {unreadCount} unread
                  </span>
                </div>

                {notifications.length === 0 ? (
                  <div className="py-6 text-center text-xs text-[#6E7D75]">
                    No notifications yet
                  </div>
                ) : (
                  <div className="py-2 space-y-1.5 max-h-72 overflow-y-auto">
                    {notifications.map((notif) => (
                      <button
                        key={notif.id}
                        type="button"
                        onClick={() => handleMarkRead(notif)}
                        className={`w-full text-left p-2.5 rounded-xl transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                          notif.is_read
                            ? 'bg-[#F7F9F8] dark:bg-white/[0.04] text-[#526058] dark:text-[#A7BDB1]'
                            : 'bg-[#F1F8E9] dark:bg-[#1D3A2A] text-[#111C16] dark:text-white border border-[#DCE8CC] dark:border-white/15'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{notif.title}</p>
                          <p className="text-xs text-[#526058] dark:text-[#A7BDB1] line-clamp-2 mt-0.5">
                            {notif.message}
                          </p>
                          <span className="text-xs font-mono text-[#6E7D75] mt-1 block">
                            {new Date(notif.created_at).toLocaleString()}
                          </span>
                        </div>
                        {!notif.is_read && (
                          <CheckCheck className="w-3.5 h-3.5 text-[#142E22] dark:text-[#9AE635] shrink-0 mt-0.5" />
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
            id="erp-user-menu-button" aria-label="Account menu" aria-expanded={profileDropdownOpen}
            type="button"
            onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
            className="flex items-center gap-2 h-9 pl-1.5 pr-2.5 rounded-lg bg-[#F7F9F8] dark:bg-white/[0.06] border border-[#E5EAE7] dark:border-white/10 hover:border-[#C5D1CA] transition-colors cursor-pointer"
          >
            <div className="w-6 h-6 rounded-full bg-[#142E22] flex items-center justify-center text-[#9AE635] text-xs font-semibold">
              {getInitials(userEmail)}
            </div>
            <div className="hidden lg:flex flex-col items-start leading-none">
              <span className="text-sm font-medium text-[#111C16] dark:text-white max-w-28 truncate">
                {workspaceName}
              </span>
              <span className="text-xs text-[#526058] dark:text-[#9BB2A5] capitalize mt-0.5">
                {userRole.replace('_', ' ')}
              </span>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-[#6E7D75]" strokeWidth={1.5} />
          </button>

          {profileDropdownOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setProfileDropdownOpen(false)} />
              <div className="absolute right-0 mt-2 w-60 bg-white dark:bg-[#16231C] border border-[#E5EAE7] dark:border-white/12 p-2 rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.08)] z-40">
                <div className="px-3 py-2 border-b border-[#E5EAE7] dark:border-white/10 mb-1">
                  <p className="text-sm font-medium text-[#111C16] dark:text-white truncate">
                    {userEmail}
                  </p>
                  <p className="text-xs text-[#526058] dark:text-[#9BB2A5] truncate mt-0.5">
                    {workspaceName} • <span className="capitalize">{userRole.replace('_', ' ')}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setProfileDropdownOpen(false);
                    router.push('/settings/workspace');
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-[#111C16] dark:text-[#EDF3EF] hover:bg-[#F2F5F3] dark:hover:bg-white/[0.08] rounded-xl transition-colors cursor-pointer"
                >
                  <User className="w-3.5 h-3.5 text-[#526058]" strokeWidth={1.5} />
                  <span>Settings &amp; Team Roles</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProfileDropdownOpen(false);
                    router.push('/portal');
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-[#111C16] dark:text-[#EDF3EF] hover:bg-[#F2F5F3] dark:hover:bg-white/[0.08] rounded-xl transition-colors cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#526058]" strokeWidth={1.5} />
                  <span>Customer Portal</span>
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-[#DC2626] hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-xl transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" strokeWidth={1.5} />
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
