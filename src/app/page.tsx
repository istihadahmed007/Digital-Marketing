import React from 'react';
import Link from 'next/link';
import { Logo } from '@/components/brand/Logo';
import {
  Plane,
  Stamp,
  FileSpreadsheet,
  Receipt,
  BookOpenCheck,
  Users,
  Workflow,
  Megaphone,
  ArrowRight,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';

export default function HomePage() {
  return (
    <div className="ui-page public-home min-h-screen flex flex-col text-slate-900 dark:text-slate-100 font-sans">
      {/* Top Navigation */}
      <header className="glass-header sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap gap-3 items-center justify-between">
          <Logo size="md" subtitle="Platform" />

          <nav className="hidden md:flex items-center gap-6 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <a href="#modules" className="hover:text-[#142E22] dark:hover:text-[#9AE635] transition-colors">
              ERP Modules
            </a>
            <a href="#portal" className="hover:text-[#142E22] dark:hover:text-[#9AE635] transition-colors">
              Customer Portal
            </a>
            <Link href="/portal/enquiry" className="hover:text-[#142E22] dark:hover:text-[#9AE635] transition-colors">
              Request Travel Quote
            </Link>
          </nav>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/portal"
              className="px-3.5 py-2 text-xs font-semibold rounded-xl erp-btn-secondary transition"
            >
              Customer Portal
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs rounded-xl erp-btn-primary glass-button-press"
            >
              <span>Staff ERP Login</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Main Hero: Clean, Authoritative, Customer-Friendly */}
      <main className="flex-1">
        <section className="py-16 md:py-24 px-4 sm:px-6">
          <div className="max-w-5xl mx-auto text-center space-y-6">
            <p className="text-xs font-medium text-[#2E5A14] dark:text-[#9AE635]">
              NexusERP Operations &amp; Customer Service Platform
            </p>

            <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-[#111C16] dark:text-white leading-tight max-w-4xl mx-auto">
              One unified platform for travel bookings, visa processing, accounting, and customer care
            </h1>

            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl mx-auto leading-relaxed">
              Manage every customer enquiry, quotation, flight and tour itinerary, visa application, BDT double-entry ledger, marketing campaign, and automated follow-up in one reliable workspace.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link
                id="home-open-erp-btn"
                href="/dashboard"
                className="inline-flex items-center gap-2 px-6 py-3 text-sm rounded-xl erp-btn-primary glass-button-press"
              >
                <span>Open Internal ERP Dashboard</span>
                <ArrowRight className="w-4 h-4" />
              </Link>

              <Link
                id="home-open-portal-btn"
                href="/portal"
                className="inline-flex items-center gap-2 px-6 py-3 text-sm rounded-xl erp-btn-secondary"
              >
                <Smartphone className="w-4 h-4 text-[#2E5A14]" />
                <span>Open Customer Self-Service Portal</span>
              </Link>
            </div>
          </div>
        </section>

        {/* Two Separate User Experiences Section */}
        <section id="portal" className="py-10 px-4 sm:px-6">
          <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="glass-panel-opaque p-7 space-y-4">
              <div className="w-10 h-10 rounded-xl bg-[#EBF7D8] dark:bg-[#1F3A2A] text-[#2E5A14] dark:text-[#9AE635] flex items-center justify-center">
                <BookOpenCheck className="w-5 h-5" />
              </div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Internal ERP Dashboard for Owners &amp; Staff
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Role-based workspace for Owners, Administrators, Sales, Travel Consultants, Visa Officers, Accountants, and Marketing teams—complete with supplier profitability, double-entry BDT accounting, AI assistant, and durable workflow automation.
              </p>
              <div className="pt-1">
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2E5A14] dark:text-[#9AE635] hover:underline"
                >
                  <span>Go to Staff Dashboard</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            <div className="glass-panel-opaque p-7 space-y-4">
              <div className="w-10 h-10 rounded-xl bg-[#EBF7D8] dark:bg-[#1F3A2A] text-[#2E5A14] dark:text-[#9AE635] flex items-center justify-center">
                <Smartphone className="w-5 h-5" />
              </div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Mobile-First Customer Self-Service Portal
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Travellers can submit enquiries, request and accept quotations, check confirmed bookings and upcoming travel dates, track visa stages, upload required documents, and download invoices and payment receipts securely.
              </p>
              <div className="flex items-center gap-4 pt-1">
                <Link
                  href="/portal"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2E5A14] dark:text-[#9AE635] hover:underline"
                >
                  <span>Visit Customer Portal</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  href="/portal/enquiry"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:underline"
                >
                  <span>Submit Travel Enquiry</span>
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Core ERP Capabilities Grid */}
        <section id="modules" className="py-14 px-4 sm:px-6">
          <div className="max-w-6xl mx-auto space-y-8">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Integrated Business Operations
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
                Single authoritative PostgreSQL database—no duplicate customer, booking, invoice, or payment records.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  icon: Users,
                  title: 'Unified CRM & Customers',
                  desc: 'One customer profile connecting enquiries, lead scoring, follow-ups, bookings, visas, and billing.',
                  href: '/customers',
                },
                {
                  icon: FileSpreadsheet,
                  title: 'Sales & Quotations',
                  desc: 'Multi-currency travel quotes with BDT conversion and one-click booking or invoice creation.',
                  href: '/quotations',
                },
                {
                  icon: Plane,
                  title: 'Travel Bookings',
                  desc: 'Flights, hotels, Umrah & tour packages, passenger manifests, itineraries, and booking profitability.',
                  href: '/bookings',
                },
                {
                  icon: Stamp,
                  title: 'Visa Processing',
                  desc: 'Configurable visa workflow stages, required document checklists, timelines, and customer alerts.',
                  href: '/visas',
                },
                {
                  icon: Receipt,
                  title: 'Invoices & Receipts',
                  desc: 'Customer invoices, duplicate-protected payments, official receipts, refunds, and supplier payables.',
                  href: '/invoices',
                },
                {
                  icon: BookOpenCheck,
                  title: 'Double-Entry Accounting',
                  desc: 'Chart of accounts, balanced journal entries, general ledger, cash/bank reconciliation, P&L, and cash-flow.',
                  href: '/accounting',
                },
                {
                  icon: Megaphone,
                  title: 'Marketing & SEO',
                  desc: 'Opt-in email campaigns, customer segments, GA4, Search Console, SEO audits, and content calendar.',
                  href: '/marketing',
                },
                {
                  icon: Workflow,
                  title: 'Durable Automation & AI',
                  desc: '12 ready travel workflows with Asia/Dhaka schedules, checkpoint delays, retries, and grounded AI assistant.',
                  href: '/automations',
                },
              ].map((mod) => {
                const Icon = mod.icon;
                return (
                  <Link
                    key={mod.title}
                    href={mod.href}
                    className="glass-panel p-5 space-y-2.5 preview-tile-3d block"
                  >
                    <div className="w-9 h-9 rounded-xl bg-[#EBF7D8] dark:bg-[#1F3A2A] text-[#2E5A14] dark:text-[#9AE635] flex items-center justify-center">
                      <Icon className="w-4 h-4" />
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {mod.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {mod.desc}
                    </p>
                  </Link>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                PostgreSQL Row-Level Security &amp; 8-Role Access Control
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#2E5A14]" />
                Default Currency: BDT (Multi-Currency Enabled) • Timezone: Asia/Dhaka
              </span>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#E5EAE7] dark:border-slate-800 py-6 px-4 sm:px-6 glass-header">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <Logo size="sm" subtitle="ERP" />
          <p>© {new Date().getFullYear()} Azraq Trips. All business data protected by tenant &amp; customer isolation.</p>
          <div className="flex items-center gap-4 font-semibold">
            <Link href="/portal" className="hover:text-[#142E22]">
              Customer Portal
            </Link>
            <Link href="/portal/enquiry" className="hover:text-[#142E22]">
              Travel Enquiry
            </Link>
            <Link href="/dashboard" className="hover:text-[#142E22]">
              Staff ERP
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
