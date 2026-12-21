'use client';
import { PortalChat } from '@/components/automations/PortalChat';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  getCustomerPortalDashboard,
  respondToPortalQuotation,
  uploadCustomerPortalDocument,
  sendCustomerPortalMessage,
  CustomerPortalDashboardData,
} from '@/lib/actions/portal';
import { markCustomerNotificationRead } from '@/lib/actions/notifications';
import { createClient } from '@/lib/supabase/client';
import {
  Plane,
  Stamp,
  FileText,
  Receipt,
  FolderDown,
  Bell,
  MessageSquare,
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  Upload,
  Printer,
  LogOut,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';

type PortalTab =
  | 'overview'
  | 'quotations'
  | 'bookings'
  | 'visas'
  | 'invoices'
  | 'documents'
  | 'notifications'
  | 'support';

const VISA_STAGE_ORDER = [
  'document_collection',
  'verification',
  'embassy_submission',
  'biometrics_interview',
  'processing',
  'approved',
  'delivered',
];

function formatMoney(amount: number, currency = 'BDT') {
  const symbol = currency === 'BDT' ? '৳' : `${currency} `;
  return `${symbol}${Number(amount || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function PortalAccountInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab = (searchParams.get('tab') as PortalTab) || 'overview';

  const [activeTab, setActiveTab] = useState<PortalTab>(initialTab);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [data, setData] = useState<CustomerPortalDashboardData | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Document Upload Form State
  const [docTitle, setDocTitle] = useState('');
  const [docCategory, setDocCategory] = useState<'passport' | 'photo' | 'bank_statement' | 'general'>('passport');
  const [docFileName, setDocFileName] = useState('');
  const [docFileUrl, setDocFileUrl] = useState('');
  const [docVisaId, setDocVisaId] = useState('');
  const [uploadingDoc, setUploadingDoc] = useState(false);

  // Support Message State
  const [chatVersion,bumpChat] = useState(0);
  const [msgSubject, setMsgSubject] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  const loadPortal = useCallback(async () => {
    setLoading(true);
    const res = await getCustomerPortalDashboard();
    if (!res.success || !res.data) {
      setAuthError(res.error || 'Please sign in to access your customer account.');
    } else {
      setData(res.data);
      setAuthError(null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadPortal();
  }, [loadPortal]);

  const handleSignOut = async () => {
    const supabase = createClient();
    if (supabase) await supabase.auth.signOut();
    router.push('/portal/login');
  };

  const handleQuotationDecision = async (quoteId: string, decision: 'accepted' | 'rejected') => {
    setActionError(null);
    const res = await respondToPortalQuotation(quoteId, decision);
    if (!res.success) {
      setActionError(res.error || 'Could not update quotation.');
    } else {
      setFeedback(`Quotation marked as ${decision}. Our travel team has been notified.`);
      await loadPortal();
    }
  };

  const handleUploadDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setUploadingDoc(true);
    const res = await uploadCustomerPortalDocument({
      title: docTitle,
      category: docCategory,
      fileName: docFileName || `${docCategory}.pdf`,
      fileUrl: docFileUrl,
      visaApplicationId: docVisaId || null,
    });
    setUploadingDoc(false);
    if (!res.success) {
      setActionError(res.error || 'Upload failed.');
    } else {
      setDocTitle('');
      setDocFileName('');
      setDocFileUrl('');
      setFeedback('Document uploaded securely to your profile.');
      await loadPortal();
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setSendingMsg(true);
    const res = await sendCustomerPortalMessage({
      subject: msgSubject,
      message: msgBody,
    });
    setSendingMsg(false);
    if (!res.success) {
      setActionError(res.error || 'Failed to send message.');
    } else {
      setMsgSubject('');
      setMsgBody(''); bumpChat(v=>v+1);
      setFeedback('Your message has been sent to Azraq Trips customer care.');
    }
  };

  if (loading) {
    return (
      <div className="glass-panel-opaque p-14 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-7 h-7 text-[#2E5A14] animate-spin" />
        <p className="text-xs text-slate-500">Loading your travel account securely...</p>
      </div>
    );
  }

  if (authError || !data) {
    return (
      <div className="max-w-lg mx-auto glass-panel-opaque p-8 text-center space-y-4">
        <div className="w-11 h-11 rounded-2xl bg-[#EBF7D8] text-[#2E5A14] mx-auto flex items-center justify-center">
          <Plane className="w-5 h-5" />
        </div>
        <h1 className="text-lg font-bold text-slate-900 dark:text-white">
          Sign in to View Your Trips, Visas &amp; Invoices
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          {authError}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link href="/portal/login" className="px-5 py-2.5 text-xs rounded-xl erp-btn-primary">
            Sign In to Customer Portal
          </Link>
          <Link href="/portal/enquiry" className="px-5 py-2.5 text-xs rounded-xl erp-btn-secondary">
            Submit a New Travel Enquiry
          </Link>
        </div>
      </div>
    );
  }

  const unreadNotifs = data.notifications.filter((n) => !n.is_read).length;

  const tabs: Array<{ key: PortalTab; label: string; icon: any; badge?: number }> = [
    { key: 'overview', label: 'Overview', icon: Calendar },
    { key: 'quotations', label: 'Quotations', icon: FileText, badge: data.quotations.length },
    { key: 'bookings', label: 'Bookings', icon: Plane, badge: data.bookings.length },
    { key: 'visas', label: 'Visa Progress', icon: Stamp, badge: data.visas.length },
    { key: 'invoices', label: 'Invoices & Receipts', icon: Receipt, badge: data.invoices.length },
    { key: 'documents', label: 'Documents', icon: FolderDown, badge: data.documents.length },
    { key: 'notifications', label: 'Updates', icon: Bell, badge: unreadNotifs },
    { key: 'support', label: 'Contact Us', icon: MessageSquare },
  ];

  return (
    <div className="space-y-6">
      {/* Customer Welcome Header */}
      <div className="glass-panel-opaque p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#2E5A14] dark:text-[#9AE635]">
            Traveller Account • {data.workspaceName}
          </p>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
            Hello, {data.customer.name}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {data.customer.email}
            {data.customer.phone ? ` • ${data.customer.phone}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/portal/enquiry?quote=1"
            className="px-3.5 py-2 text-xs rounded-xl erp-btn-primary"
          >
            + Request New Quote
          </Link>
          <button
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-xl erp-btn-secondary cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 text-slate-500" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            {feedback}
          </span>
          <button onClick={() => setFeedback(null)} className="font-bold">✕</button>
        </div>
      )}

      {actionError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center justify-between">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4" />
            {actionError}
          </span>
          <button onClick={() => setActionError(null)} className="font-bold">✕</button>
        </div>
      )}

      {/* Mobile-Scrollable Portal Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setActiveTab(t.key)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 transition cursor-pointer ${
                active
                  ? 'bg-[#142E22] text-white shadow-xs'
                  : 'bg-white/85 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 border border-[#E5EAE7] dark:border-slate-800 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
              {typeof t.badge === 'number' && t.badge > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                    active ? 'bg-white/20 text-white' : 'bg-[#EBF7D8] text-[#2E5A14]'
                  }`}
                >
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW & UPCOMING TRAVEL DATES */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div className="glass-panel p-4">
              <span className="text-[11px] font-semibold text-slate-500">Upcoming Trips</span>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
                {data.upcomingTrips.length}
              </p>
            </div>
            <div className="glass-panel p-4">
              <span className="text-[11px] font-semibold text-slate-500">Active Visas</span>
              <p className="text-2xl font-extrabold text-[#2E5A14] dark:text-[#9AE635] mt-1">
                {data.visas.filter((v) => !['cancelled', 'rejected', 'delivered'].includes(v.status)).length}
              </p>
            </div>
            <div className="glass-panel p-4">
              <span className="text-[11px] font-semibold text-slate-500">Open Quotations</span>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
                {data.quotations.filter((q) => q.status === 'sent').length}
              </p>
            </div>
            <div className="glass-panel p-4">
              <span className="text-[11px] font-semibold text-slate-500">Unpaid Balance</span>
              <p className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white mt-1">
                {formatMoney(
                  data.invoices
                    .filter((i) => i.status !== 'void')
                    .reduce((acc, i) => acc + (i.balance_due || 0), 0),
                  'BDT'
                )}
              </p>
            </div>
          </div>

          {/* Upcoming Travel Dates */}
          <div className="glass-panel-opaque p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Upcoming Travel Dates
            </h2>
            {data.upcomingTrips.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                You have no upcoming travel dates scheduled yet. Submit a travel enquiry anytime to start planning.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.upcomingTrips.map((trip) => (
                  <div key={trip.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {trip.title} ({trip.destination})
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Ref: <span className="font-mono font-semibold">{trip.booking_reference}</span>
                        {trip.pnr_or_confirmation ? ` • PNR/Conf: ${trip.pnr_or_confirmation}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-xs">
                      <span className="font-semibold text-[#2E5A14] dark:text-[#9AE635]">
                        Departs {trip.travel_start_date}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 capitalize">
                        {trip.status.replace('_', ' ')}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Enquiries */}
          <div className="glass-panel-opaque p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Your Enquiries ({data.enquiries.length})
            </h2>
            {data.enquiries.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">No travel enquiries submitted yet.</p>
            ) : (
              <div className="space-y-2">
                {data.enquiries.map((enq) => (
                  <div
                    key={enq.id}
                    className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-mono font-bold text-[#2E5A14]">{enq.enquiry_number}</span>
                      <span className="mx-2 text-slate-300">•</span>
                      <span className="font-semibold capitalize">{enq.service_type.replace('_', ' ')}</span>
                      <span> to {enq.destination}</span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#EBF7D8] text-[#2E5A14] capitalize w-fit">
                      {enq.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: QUOTATIONS */}
      {activeTab === 'quotations' && (
        <div className="space-y-4">
          {data.quotations.length === 0 ? (
            <div className="glass-panel-opaque p-10 text-center space-y-3">
              <p className="text-sm font-bold text-slate-900 dark:text-white">No Quotations Yet</p>
              <p className="text-xs text-slate-500">Request a custom travel or visa quotation and it will appear here once prepared.</p>
              <Link href="/portal/enquiry?quote=1" className="inline-block px-4 py-2 text-xs rounded-xl erp-btn-primary">
                Request Quotation
              </Link>
            </div>
          ) : (
            data.quotations.map((q) => (
              <div key={q.id} className="glass-panel-opaque p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <span className="text-[11px] font-mono font-bold text-[#2E5A14]">{q.quote_number}</span>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">{q.title}</h3>
                    {q.valid_until && (
                      <p className="text-[11px] text-slate-500">Valid until {q.valid_until}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-base font-extrabold text-slate-900 dark:text-white">
                      {formatMoney(q.total_amount, q.currency)}
                    </span>
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-bold uppercase bg-[#EBF7D8] text-[#2E5A14]">
                      {q.status}
                    </span>
                  </div>
                </div>

                {q.items.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="text-slate-500 border-b border-slate-100 dark:border-slate-800">
                        <tr>
                          <th className="py-2">Description</th>
                          <th className="py-2 text-right">Qty</th>
                          <th className="py-2 text-right">Unit Price</th>
                          <th className="py-2 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {q.items.map((item) => (
                          <tr key={item.id}>
                            <td className="py-2 font-medium">{item.description}</td>
                            <td className="py-2 text-right">{item.quantity}</td>
                            <td className="py-2 text-right">{formatMoney(item.unit_price, q.currency)}</td>
                            <td className="py-2 text-right font-semibold">{formatMoney(item.line_total, q.currency)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {q.customer_notes && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl">
                    {q.customer_notes}
                  </p>
                )}

                {q.status === 'sent' && (
                  <div className="flex items-center justify-end gap-2.5 pt-2">
                    <button
                      onClick={() => handleQuotationDecision(q.id, 'rejected')}
                      className="px-4 py-2 text-xs rounded-xl erp-btn-secondary cursor-pointer"
                    >
                      Decline
                    </button>
                    <button
                      onClick={() => handleQuotationDecision(q.id, 'accepted')}
                      className="px-4 py-2 text-xs rounded-xl erp-btn-primary cursor-pointer"
                    >
                      Accept Quotation
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: BOOKINGS */}
      {activeTab === 'bookings' && (
        <div className="space-y-4">
          {data.bookings.length === 0 ? (
            <div className="glass-panel-opaque p-10 text-center text-xs text-slate-500">
              No travel bookings on your account yet.
            </div>
          ) : (
            data.bookings.map((bk) => (
              <div key={bk.id} className="glass-panel-opaque p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-[#2E5A14]">{bk.booking_reference}</span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold uppercase">
                        {bk.booking_type.replace('_', ' ')}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                      {bk.title} — {bk.destination}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Travel Dates: {bk.travel_start_date}
                      {bk.travel_end_date ? ` to ${bk.travel_end_date}` : ''}
                      {bk.pnr_or_confirmation ? ` • PNR / Confirmation: ${bk.pnr_or_confirmation}` : ''}
                    </p>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {formatMoney(bk.customer_price, bk.currency)}
                    </p>
                    <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 capitalize">
                      {bk.status.replace('_', ' ')} • {bk.payment_status}
                    </span>
                  </div>
                </div>

                {bk.flight_details?.airline && (
                  <div className="p-3 rounded-xl bg-[#EBF7D8] dark:bg-slate-800/50 text-xs grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <span className="text-slate-400 block text-[10px]">Airline / Flight</span>
                      <span className="font-semibold">{bk.flight_details.airline} {bk.flight_details.flight_number}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Route</span>
                      <span className="font-semibold">{bk.flight_details.departure_airport || bk.origin} → {bk.flight_details.arrival_airport || bk.destination}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Cabin</span>
                      <span className="font-semibold capitalize">{bk.flight_details.cabin_class || 'Economy'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Baggage</span>
                      <span className="font-semibold">{bk.flight_details.baggage_allowance || 'Standard'}</span>
                    </div>
                  </div>
                )}

                {bk.passengers.length > 0 && (
                  <div className="text-xs space-y-1.5">
                    <p className="font-bold text-slate-700 dark:text-slate-200">Passengers ({bk.passengers.length})</p>
                    <div className="flex flex-wrap gap-2">
                      {bk.passengers.map((p) => (
                        <span
                          key={p.id}
                          className="px-3 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700"
                        >
                          {p.full_name} ({p.passenger_type})
                          {p.ticket_number ? ` • Ticket: ${p.ticket_number}` : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {bk.itinerary.length > 0 && (
                  <div className="text-xs space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <p className="font-bold text-slate-700 dark:text-slate-200">Travel Itinerary</p>
                    {bk.itinerary.map((day) => (
                      <div key={day.day} className="p-2.5 rounded-lg bg-slate-50/70 dark:bg-slate-800/40">
                        <span className="font-bold text-[#2E5A14]">Day {day.day}: {day.title}</span>
                        <p className="text-slate-600 dark:text-slate-300 mt-0.5">{day.activities}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 4: VISA PROGRESS */}
      {activeTab === 'visas' && (
        <div className="space-y-4">
          {data.visas.length === 0 ? (
            <div className="glass-panel-opaque p-10 text-center text-xs text-slate-500">
              No visa applications currently linked to your profile.
            </div>
          ) : (
            data.visas.map((v) => {
              const currentIdx = Math.max(0, VISA_STAGE_ORDER.indexOf(v.current_stage));
              return (
                <div key={v.id} className="glass-panel-opaque p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      <span className="text-xs font-mono font-bold text-[#2E5A14]">{v.application_reference}</span>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {v.country} — <span className="capitalize">{v.visa_category.replace('_', ' ')} Visa</span>
                      </h3>
                      <p className="text-xs text-slate-500">
                        Applicant: {v.applicant_name}
                        {v.expected_decision_date ? ` • Est. Decision: ${v.expected_decision_date}` : ''}
                      </p>
                    </div>
                    <div className="text-left sm:text-right">
                      <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#EBF7D8] text-[#2E5A14] capitalize">
                        {v.current_stage.replace(/_/g, ' ')}
                      </span>
                      <p className="text-xs text-slate-500 mt-1">
                        Fee: {formatMoney(v.total_fee, v.currency)} ({v.payment_status})
                      </p>
                    </div>
                  </div>

                  {/* Visual Stage Progress */}
                  <div className="grid grid-cols-2 sm:grid-cols-7 gap-1.5 text-[11px]">
                    {VISA_STAGE_ORDER.map((stage, idx) => {
                      const done = idx <= currentIdx && v.status !== 'rejected';
                      return (
                        <div
                          key={stage}
                          className={`p-2 rounded-lg text-center font-semibold capitalize border ${
                            done
                              ? 'bg-[#142E22] text-white border-[#142E22]/30'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {stage.replace(/_/g, ' ')}
                        </div>
                      );
                    })}
                  </div>

                  {/* Required Document Checklist */}
                  {v.document_checklist.length > 0 && (
                    <div className="space-y-2 pt-2">
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        Required Document Checklist
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {v.document_checklist.map((item) => (
                          <div
                            key={item.id}
                            className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between text-xs"
                          >
                            <span>{item.name}</span>
                            {item.verified ? (
                              <span className="text-emerald-600 font-bold flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                              </span>
                            ) : item.received ? (
                              <span className="text-[#2E5A14] font-semibold">Received</span>
                            ) : (
                              <span className="text-amber-600 font-semibold flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5" /> Needed
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Processing Timeline */}
                  {v.timeline.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                      <p className="font-bold text-slate-700 dark:text-slate-200">Processing History</p>
                      {v.timeline.map((entry) => (
                        <div key={entry.id} className="flex items-center justify-between text-slate-600 dark:text-slate-300 py-1">
                          <span>
                            <strong className="capitalize">{entry.to_stage.replace(/_/g, ' ')}</strong>
                            {entry.note ? ` — ${entry.note}` : ''}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {new Date(entry.created_at).toLocaleDateString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 5: INVOICES & RECEIPTS */}
      {activeTab === 'invoices' && (
        <div className="space-y-6">
          <div className="glass-panel-opaque p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Invoices &amp; Payment Status ({data.invoices.length})
            </h2>
            {data.invoices.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No invoices issued yet.</p>
            ) : (
              <div className="space-y-3">
                {data.invoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-2 text-xs"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-[#2E5A14]">{inv.invoice_number}</span>
                        <p className="text-slate-500">
                          Issued: {inv.issue_date} • Due: {inv.due_date}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <p className="font-bold text-slate-900 dark:text-white">
                            Total: {formatMoney(inv.total_amount, inv.currency)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Paid: {formatMoney(inv.amount_paid, inv.currency)} • Balance:{' '}
                            <strong className="text-rose-600">{formatMoney(inv.balance_due, inv.currency)}</strong>
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold uppercase bg-[#EBF7D8] text-[#2E5A14]">
                          {inv.status.replace('_', ' ')}
                        </span>
                        <button
                          onClick={() => window.print()}
                          className="p-2 rounded-lg erp-btn-secondary cursor-pointer"
                          title="Print Invoice"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="glass-panel-opaque p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Official Payment Receipts ({data.receipts.length})
            </h2>
            {data.receipts.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No payment receipts recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {data.receipts.map((rec) => (
                  <div key={rec.id} className="py-3 flex items-center justify-between">
                    <div>
                      <span className="font-mono font-bold text-emerald-700">{rec.receipt_number}</span>
                      <p className="text-slate-500 capitalize">
                        Method: {rec.payment_method.replace('_', ' ')} • {new Date(rec.issued_at).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-extrabold text-slate-900 dark:text-white">
                        {formatMoney(rec.amount, rec.currency)}
                      </span>
                      <button
                        onClick={() => window.print()}
                        className="p-2 rounded-lg erp-btn-secondary cursor-pointer"
                        title="Print Receipt"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: DOCUMENTS (DOWNLOAD & CUSTOMER UPLOAD) */}
      {activeTab === 'documents' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 glass-panel-opaque p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Available Travel &amp; Visa Documents ({data.documents.length})
            </h2>
            {data.documents.length === 0 ? (
              <p className="text-xs text-slate-500 py-6">
                Tickets, hotel vouchers, itineraries, and visa copies shared with you will appear here.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {data.documents.map((doc) => (
                  <div key={doc.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">{doc.title}</p>
                      <p className="text-[11px] text-slate-500 capitalize">
                        {doc.category.replace('_', ' ')} • {doc.file_name}
                      </p>
                    </div>
                    <a
                      href={doc.file_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg erp-btn-secondary text-xs"
                    >
                      <span>Open / Download</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Upload Visa / Passport Document */}
          <div className="glass-panel-opaque p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Upload Required Document
            </h3>
            <form onSubmit={handleUploadDoc} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Document Title *</label>
                <input
                  type="text"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="e.g. Passport Bio Page"
                  className="w-full px-3 py-2 erp-input"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Category *</label>
                <select
                  value={docCategory}
                  onChange={(e) => setDocCategory(e.target.value as any)}
                  className="w-full px-3 py-2 erp-input"
                >
                  <option value="passport">Passport Copy</option>
                  <option value="photo">Visa Photo</option>
                  <option value="bank_statement">Bank Statement</option>
                  <option value="general">Other Supporting Document</option>
                </select>
              </div>
              {data.visas.length > 0 && (
                <div>
                  <label className="block font-semibold mb-1">Link to Visa Application</label>
                  <select
                    value={docVisaId}
                    onChange={(e) => setDocVisaId(e.target.value)}
                    className="w-full px-3 py-2 erp-input"
                  >
                    <option value="">General Profile Document</option>
                    {data.visas.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.application_reference} ({v.country})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-semibold mb-1">File Name *</label>
                <input
                  type="text"
                  value={docFileName}
                  onChange={(e) => setDocFileName(e.target.value)}
                  placeholder="passport-scan.pdf"
                  className="w-full px-3 py-2 erp-input"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Secure Document Link (Drive / Cloud URL) *</label>
                <input
                  type="url"
                  value={docFileUrl}
                  onChange={(e) => setDocFileUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 erp-input"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={uploadingDoc}
                className="w-full py-2.5 rounded-xl erp-btn-primary flex items-center justify-center gap-2 cursor-pointer"
              >
                {uploadingDoc ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                <span>Submit Document</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 7: NOTIFICATIONS */}
      {activeTab === 'notifications' && (
        <div className="glass-panel-opaque p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Notifications &amp; Travel Alerts
          </h2>
          {data.notifications.length === 0 ? (
            <p className="text-xs text-slate-500 py-6">No notifications yet.</p>
          ) : (
            <div className="space-y-2">
              {data.notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={async () => {
                    if (!n.is_read) {
                      await markCustomerNotificationRead(n.id);
                      await loadPortal();
                    }
                  }}
                  className={`p-3.5 rounded-xl text-xs cursor-pointer transition ${
                    n.is_read
                      ? 'bg-slate-50/70 dark:bg-slate-800/30 text-slate-600'
                      : 'bg-[#EBF7D8] dark:bg-[#1F3A2A] border border-[#E5EAE7] text-slate-900 dark:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold">{n.title}</span>
                    <span className="text-[10px] text-slate-400">
                      {new Date(n.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">{n.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 8: CONTACT AZRAQ TRIPS */}
      {activeTab === 'support' && (
        <div className="max-w-xl glass-panel-opaque p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Azraq Chat
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Send a message directly linked to your customer profile.
              {data.businessPhone ? ` Phone: ${data.businessPhone}` : ''}
              {data.businessEmail ? ` • Email: ${data.businessEmail}` : ''}
            </p>
          </div>
          <PortalChat version={chatVersion} />
          <form onSubmit={handleSendMessage} className="space-y-3.5 text-xs">
            <div>
              <label className="block font-semibold mb-1">Subject *</label>
              <input
                type="text"
                value={msgSubject}
                onChange={(e) => setMsgSubject(e.target.value)}
                placeholder="e.g. Question about my Dubai visa checklist"
                className="w-full px-3 py-2.5 erp-input"
                required
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Message *</label>
              <textarea
                rows={4}
                value={msgBody}
                onChange={(e) => setMsgBody(e.target.value)}
                placeholder="How can our travel and visa team assist you?"
                className="w-full px-3 py-2.5 erp-input"
                required
              />
            </div>
            <button
              type="submit"
              disabled={sendingMsg}
              className="px-5 py-2.5 rounded-xl erp-btn-primary inline-flex items-center gap-2 cursor-pointer"
            >
              {sendingMsg && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Send Message</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

export default function PortalAccountPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-xs text-slate-500">Loading...</div>}>
      <PortalAccountInner />
    </Suspense>
  );
}
