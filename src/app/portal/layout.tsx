import React from 'react';
import Link from 'next/link';
import { Logo } from '@/components/brand/Logo';
import { Plane, UserCircle2, MessageSquarePlus } from 'lucide-react';

export default function CustomerPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="ui-page min-h-screen flex flex-col bg-[#F7F9F8] dark:bg-[#0D1511] text-[#111C16] dark:text-[#EDF3EF] font-sans">
      {/* Customer-Friendly Top Bar (Separate from Internal ERP) */}
      <header className="glass-header sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <Link href="/portal" className="flex items-center gap-2">
            <Logo size="sm" subtitle="Customer Portal" />
          </Link>

          <nav className="flex flex-wrap items-center gap-2 sm:gap-3">
            <Link
              href="/portal/enquiry"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl erp-btn-secondary"
            >
              <MessageSquarePlus className="w-3.5 h-3.5 text-[#2E5A14]" />
              <span>New Enquiry</span>
            </Link>
            <Link
              href="/portal/account"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl erp-btn-primary glass-button-press"
            >
              <UserCircle2 className="w-3.5 h-3.5" />
              <span>My Trips &amp; Visas</span>
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10">
        {children}
      </main>

      <footer className="border-t border-[#E5EAE7] dark:border-slate-800 py-5 px-4 sm:px-6 glass-header mt-auto">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <Plane className="w-3.5 h-3.5 text-[#2E5A14]" />
            <span>Azraq Trips Customer Self-Service Portal • Secure Traveller Access</span>
          </div>
          <div className="flex items-center gap-4 font-semibold">
            <Link href="/portal/enquiry" className="hover:text-[#142E22]">
              Request Quotation
            </Link>
            <Link href="/portal/account" className="hover:text-[#142E22]">
              My Account
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
