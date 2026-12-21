'use client';

import { useActiveWorkspaceId } from '@/components/dashboard/ActiveWorkspace';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { getCampaigns } from '@/lib/actions/campaigns';
import { getUnifiedCustomers } from '@/lib/actions/customers';
import { getMarketingDashboardMetrics } from '@/lib/actions/dashboard';
import { EmailCampaign, Contact } from '@/lib/types/crm';
import { MarketingDashboardData } from '@/lib/types/dashboard';
import {
  Megaphone,
  Mail,
  Calendar,
  Search,
  Sparkles,
  FileInput,
  Video,
  Share2,
  ArrowRight,
  ShieldCheck,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

const TRAVEL_EMAIL_TEMPLATES = [
  {
    name: 'Umrah & Ramadan Early-Bird Offer',
    subject: 'Plan Your Blessed Umrah Journey with Azraq Trips',
    preview: '5-Star Makkah & Madinah hotels, visa processing, and guided transfers included.',
  },
  {
    name: 'Holiday Tour & Visa Assistance Follow-Up',
    subject: 'Your Custom Holiday & Visa Consultation — Azraq Trips',
    preview: 'Explore hassle-free tourist visas and curated family packages.',
  },
  {
    name: 'Post-Trip Thank You & Referral Invite',
    subject: 'Welcome Back! Thank You for Travelling with Azraq Trips',
    preview: 'We hope you had an unforgettable trip—here is a special loyalty voucher.',
  },
];

export default function MarketingHubPage() {
  const workspaceId = useActiveWorkspaceId();

  const [campaigns, setCampaigns] = useState<EmailCampaign[]>([]);
  const [customers, setCustomers] = useState<Contact[]>([]);
  const [metrics, setMetrics] = useState<MarketingDashboardData | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      getCampaigns(workspaceId),
      getUnifiedCustomers(workspaceId, { pageSize: 100 }),
      getMarketingDashboardMetrics(workspaceId, '30d', 'all'),
    ]).then(([campList, custRes, dashData]) => {
      if (!active) return;
      setCampaigns(campList);
      setCustomers(custRes.customers);
      setMetrics(dashData);
      setLoading(false);
    }).catch(() => {
      if (!active) return;
      setFailed(true);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [workspaceId]);

  const optedInCount = customers.filter((c) => c.consent_status === 'opted_in').length;
  const pendingConsentCount = customers.filter((c) => c.consent_status === 'pending').length;
  const optedOutCount = customers.filter((c) => c.consent_status === 'opted_out').length;

  const segmentCounts: Record<string, number> = {};
  for (const c of customers) {
    const seg = c.customer_segment || 'individual';
    segmentCounts[seg] = (segmentCounts[seg] || 0) + 1;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Marketing</h1>
          <p className="text-xs text-slate-500 mt-0.5">Plan campaigns and review customer engagement.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/ai-studio" className="px-3.5 py-2 text-xs rounded-xl erp-btn-secondary inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#2E5A14]" />
            <span>Draft content</span>
          </Link>
          <Link href="/campaigns" className="px-4 py-2 text-xs rounded-xl erp-btn-primary inline-flex items-center gap-1.5">
            <Mail className="w-3.5 h-3.5" />
            <span>Email campaigns</span>
          </Link>
        </div>
      </div>

      {failed ? (
        <p role="alert">Could not load marketing data. <button onClick={() => window.location.reload()}>Retry</button></p>
      ) : loading ? (
        <div className="glass-panel-opaque p-12 flex flex-col items-center justify-center gap-2">
          <Loader2 className="w-6 h-6 text-[#2E5A14] animate-spin" />
          <p className="text-xs text-slate-500">Loading verified marketing telemetry...</p>
        </div>
      ) : (
        <>
          {/* Real Provider & Consent Telemetry */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
            <div className="glass-panel p-4">
              <span className="text-slate-500 font-semibold">Opted-In Contacts</span>
              <p className="text-2xl font-extrabold text-emerald-600 mt-1">{optedInCount}</p>
              <span className="text-[11px] text-slate-400">
                {pendingConsentCount} pending • {optedOutCount} unsubscribed
              </span>
            </div>

            <div className="glass-panel p-4">
              <span className="text-slate-500 font-semibold">Email campaigns</span>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
                {campaigns.length}
              </p>
              <span className="text-[11px] text-slate-400">
                {campaigns.filter((c) => c.status === 'sent').length} sent via Resend
              </span>
            </div>

            <div className="glass-panel p-4">
              <span className="text-slate-500 font-semibold">Google Analytics 4</span>
              <div className="flex items-center gap-1.5 mt-1">
                {metrics?.websiteSessions.status === 'connected' ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span className="text-lg font-extrabold">
                      {metrics.websiteSessions.value.totalSessions.toLocaleString()} sessions
                    </span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-4 h-4 text-slate-400" />
                    <span className="text-sm font-bold text-slate-500">Not Connected</span>
                  </>
                )}
              </div>
              <Link href="/integrations" className="text-[11px] text-[#2E5A14] hover:underline block mt-1">
                Configure GA4 API →
              </Link>
            </div>

            <div className="glass-panel p-4">
              <span className="text-slate-500 font-semibold">Google Search Console</span>
              <div className="flex items-center gap-1.5 mt-1">
                {metrics?.organicSearch.status === 'connected' ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span className="text-lg font-extrabold">
                      {metrics.organicSearch.value.clicks.toLocaleString()} clicks
                    </span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-4 h-4 text-slate-400" />
                    <span className="text-sm font-bold text-slate-500">Not Connected</span>
                  </>
                )}
              </div>
              <Link href="/seo" className="text-[11px] text-[#2E5A14] hover:underline block mt-1">
                Open SEO &amp; GSC →
              </Link>
            </div>
          </div>

          {/* Integrated Marketing Workspaces */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                icon: Mail,
                title: 'Email Campaigns & Follow-Ups',
                desc: 'Send segmented broadcasts strictly to opted-in customers with verified Resend message IDs and delivery logs.',
                href: '/campaigns',
              },
              {
                icon: Calendar,
                title: 'Campaign & Publishing Calendar',
                desc: 'Plan seasonal travel promotions, Eid & Umrah offers, and social posts in Asia/Dhaka timezone.',
                href: '/calendar',
              },
              {
                icon: Sparkles,
                title: 'AI Email & Content Studio',
                desc: 'Draft bilingual English & Bangla email announcements, tour promos, and creative briefs.',
                href: '/ai-studio',
              },
              {
                icon: Search,
                title: 'SEO Audits, GSC & Keyword Tracking',
                desc: 'Run live technical website crawls, track travel search keywords, and monitor Search Console & GA4.',
                href: '/seo',
              },
              {
                icon: FileInput,
                title: 'Website Enquiry Capture Forms',
                desc: 'Build embeddable website lead forms and connect them directly to your unified CRM & workflows.',
                href: '/forms',
              },
              {
                icon: Video,
                title: 'Video Studio & Social Channels',
                desc: 'Create vertical travel Reels/Shorts and manage connected official social publishing accounts.',
                href: '/shorts',
              },
            ].map((tool) => {
              const Icon = tool.icon;
              return (
                <Link
                  key={tool.title}
                  href={tool.href}
                  className="glass-panel-opaque p-5 space-y-2.5 preview-tile-3d block"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-9 h-9 rounded-xl bg-[#EBF7D8] dark:bg-[#1F3A2A] text-[#2E5A14] flex items-center justify-center">
                      <Icon className="w-4 h-4" />
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400" />
                  </div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">{tool.title}</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{tool.desc}</p>
                </Link>
              );
            })}
          </div>

          {/* Customer Segmentation & Travel Email Templates */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            <div className="glass-panel-opaque p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Live Customer Segmentation &amp; Consent
                </h2>
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5" /> Consent Enforced
                </span>
              </div>
              {Object.keys(segmentCounts).length === 0 ? (
                <p className="text-slate-500 py-4">Add customers to build dynamic audience segments.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {Object.entries(segmentCounts).map(([seg, count]) => (
                    <div key={seg} className="py-2.5 flex items-center justify-between">
                      <span className="font-semibold capitalize">{seg} Travellers</span>
                      <div className="flex items-center gap-3">
                        <span className="font-bold">{count} contacts</span>
                        <Link
                          href={`/customers`}
                          className="text-[#2E5A14] font-semibold hover:underline"
                        >
                          View
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="glass-panel-opaque p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Ready Travel Email Templates
                </h2>
                <Link href="/social-accounts" className="text-[#2E5A14] font-semibold inline-flex items-center gap-1 hover:underline">
                  <Share2 className="w-3.5 h-3.5" /> Social Accounts
                </Link>
              </div>
              <div className="space-y-2.5">
                {TRAVEL_EMAIL_TEMPLATES.map((tpl) => (
                  <div key={tpl.name} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">{tpl.name}</p>
                      <p className="text-[11px] text-slate-500">{tpl.subject}</p>
                    </div>
                    <Link
                      href="/campaigns"
                      className="px-3 py-1.5 rounded-lg erp-btn-secondary shrink-0"
                    >
                      Use Template
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
