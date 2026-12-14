import React from 'react';
import Link from 'next/link';
import {
  Plane,
  Stamp,
  FileText,
  Receipt,
  Download,
  CalendarClock,
  ArrowRight,
  ShieldCheck,
  MessageSquare,
} from 'lucide-react';

export default function CustomerPortalHomePage() {
  return (
    <div className="space-y-10">
      {/* Traveller Hero */}
      <section className="glass-panel-opaque p-6 sm:p-10 space-y-5">
        <div className="max-w-2xl space-y-3">
          <span className="text-xs font-bold uppercase tracking-wider text-[#2E5A14] dark:text-[#9AE635]">
            Welcome to Azraq Trips
          </span>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
            Plan your journey, track your visa, and access all your travel documents in one place.
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Submit a travel or visa enquiry in under a minute, or sign in to review quotations, confirmed itineraries, visa application stages, payment status, and downloadable tickets or receipts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Link
            id="portal-request-quote-btn"
            href="/portal/enquiry?quote=1"
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm rounded-xl erp-btn-primary glass-button-press"
          >
            <span>Request a Travel Quotation</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            id="portal-signin-btn"
            href="/portal/account"
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm rounded-xl erp-btn-secondary"
          >
            <span>View My Bookings &amp; Visa Status</span>
          </Link>
        </div>
      </section>

      {/* Quick Service Cards */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          What would you like to do today?
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            {
              icon: Plane,
              title: 'Flights, Hotels & Tour Packages',
              desc: 'Request custom itineraries or check confirmed flight PNRs, hotel vouchers, and upcoming departure dates.',
              href: '/portal/enquiry?service=tour_package',
              cta: 'Submit Travel Enquiry',
            },
            {
              icon: Stamp,
              title: 'Visa Application Tracking',
              desc: 'Follow your visa processing stage in real time, review required document checklists, and upload passport scans.',
              href: '/portal/account?tab=visas',
              cta: 'Track Visa Progress',
            },
            {
              icon: FileText,
              title: 'Quotations & Proposals',
              desc: 'Review itemized travel quotations in BDT or foreign currency and approve your preferred package online.',
              href: '/portal/account?tab=quotations',
              cta: 'View My Quotations',
            },
            {
              icon: Receipt,
              title: 'Invoices & Payment Receipts',
              desc: 'Check balance due, payment status, and print official Azraq Trips receipts anytime on mobile or desktop.',
              href: '/portal/account?tab=invoices',
              cta: 'Open Invoices & Receipts',
            },
            {
              icon: Download,
              title: 'Tickets & Travel Documents',
              desc: 'Download e-tickets, hotel confirmation vouchers, approved visa copies, and tour itineraries securely.',
              href: '/portal/account?tab=documents',
              cta: 'Access Documents',
            },
            {
              icon: MessageSquare,
              title: 'Contact Azraq Trips Support',
              desc: 'Send a direct message to our travel consultants regarding date changes, special requests, or visa questions.',
              href: '/portal/account?tab=support',
              cta: 'Contact Our Team',
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.title}
                href={card.href}
                className="glass-panel p-5 flex flex-col justify-between gap-4 preview-tile-3d"
              >
                <div className="space-y-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#EBF7D8] dark:bg-[#1F3A2A] text-[#2E5A14] dark:text-[#9AE635] flex items-center justify-center">
                    <Icon className="w-4 h-4" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {card.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {card.desc}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#2E5A14] dark:text-[#9AE635]">
                  <span>{card.cta}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-6 text-xs text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          Private customer access — your passport and booking records are strictly isolated to your account
        </span>
        <span className="inline-flex items-center gap-1.5">
          <CalendarClock className="w-4 h-4 text-[#2E5A14]" />
          Instant notifications for visa stage updates and upcoming travel dates
        </span>
      </div>
    </div>
  );
}
