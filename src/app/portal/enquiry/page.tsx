'use client';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { submitTravelEnquiry } from '@/lib/actions/portal';
import { EnquiryServiceType } from '@/lib/types/erp';
import {
  CheckCircle2,
  AlertCircle,
  Loader2,
  Send,
  ArrowLeft,
} from 'lucide-react';

function TravelEnquiryFormInner() {
  const searchParams = useSearchParams();
  const initialService = (searchParams.get('service') as EnquiryServiceType) || 'tour_package';
  const initialQuoteFlag = searchParams.get('quote') === '1';

  const [serviceType, setServiceType] = useState<EnquiryServiceType>(initialService);
  const [requestQuotation, setRequestQuotation] = useState<boolean>(initialQuoteFlag || true);
  const [destination, setDestination] = useState('');
  const [origin, setOrigin] = useState('Dhaka, Bangladesh');
  const [travelStartDate, setTravelStartDate] = useState('');
  const [travelEndDate, setTravelEndDate] = useState('');
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);
  const [estimatedBudget, setEstimatedBudget] = useState('');
  const [currency, setCurrency] = useState('BDT');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [requirements, setRequirements] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const handleReset = () => {
    setDestination('');
    setTravelStartDate('');
    setTravelEndDate('');
    setAdults(1);
    setChildren(0);
    setEstimatedBudget('');
    setRequirements('');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!customerName.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (!customerEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())) {
      setError('Please enter a valid email address so we can send your quotation.');
      return;
    }
    if (!destination.trim()) {
      setError('Please specify your travel or visa destination.');
      return;
    }
    if (travelStartDate && travelEndDate && travelEndDate < travelStartDate) {
      setError('Return date cannot be earlier than departure date.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitTravelEnquiry({
        service_type: serviceType,
        destination: destination.trim(),
        origin: origin.trim() || undefined,
        travel_start_date: travelStartDate || undefined,
        travel_end_date: travelEndDate || undefined,
        adults,
        children,
        estimated_budget: estimatedBudget ? Number(estimatedBudget) : undefined,
        currency,
        customer_name: customerName.trim(),
        customer_email: customerEmail.trim(),
        customer_phone: customerPhone.trim() || undefined,
        requirements: requirements.trim() || undefined,
        request_quotation: requestQuotation,
      });

      if (!res.success) {
        setError(res.error || 'Could not submit your enquiry. Please check your details and try again.');
      } else {
        setSubmittedRef(res.enquiryNumber || 'Confirmed');
      }
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedRef) {
    return (
      <div className="max-w-xl mx-auto glass-panel-opaque p-8 text-center space-y-5">
        <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 mx-auto flex items-center justify-center">
          <CheckCircle2 className="w-7 h-7" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Enquiry Received — {submittedRef}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Thank you, <span className="font-semibold">{customerName}</span>. Our Azraq Trips travel consultant has been notified and will prepare your{' '}
            {requestQuotation ? 'itemized quotation' : 'travel details'} for <span className="font-semibold">{destination}</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            href="/portal/account"
            className="px-4 py-2.5 text-xs rounded-xl erp-btn-primary"
          >
            Go to My Trips &amp; Quotations
          </Link>
          <button
            type="button"
            onClick={() => {
              setSubmittedRef(null);
              handleReset();
            }}
            className="px-4 py-2.5 text-xs rounded-xl erp-btn-secondary cursor-pointer"
          >
            Submit Another Enquiry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <Link
          href="/portal"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#142E22]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Customer Portal</span>
        </Link>
      </div>

      <div className="glass-panel-opaque p-6 sm:p-8 space-y-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            Travel Enquiry &amp; Quotation Request
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Tell us about your trip or visa needs. Fields marked with <span className="text-rose-600 font-bold">*</span> are required.
          </p>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="enq-service" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Service Type <span className="text-rose-600">*</span>
              </label>
              <select
                id="enq-service"
                value={serviceType}
                onChange={(e) => setServiceType(e.target.value as EnquiryServiceType)}
                className="w-full px-3 py-2.5 text-xs erp-input"
                required
              >
                <option value="tour_package">Tour / Holiday Package</option>
                <option value="flight">Flight Booking</option>
                <option value="hotel">Hotel Reservation</option>
                <option value="visa">Visa Processing</option>
                <option value="umrah">Umrah / Hajj Package</option>
                <option value="corporate">Corporate Business Travel</option>
                <option value="custom">Custom Travel Arrangement</option>
              </select>
            </div>

            <div>
              <label htmlFor="enq-destination" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Destination Country / City <span className="text-rose-600">*</span>
              </label>
              <input
                id="enq-destination"
                type="text"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="e.g. Dubai, UAE or Makkah & Madinah"
                className="w-full px-3 py-2.5 text-xs erp-input"
                required
              />
            </div>

            <div>
              <label htmlFor="enq-origin" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Departure City
              </label>
              <input
                id="enq-origin"
                type="text"
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                placeholder="e.g. Dhaka (DAC) or Chattogram (CGP)"
                className="w-full px-3 py-2.5 text-xs erp-input"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="enq-adults" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Adults <span className="text-rose-600">*</span>
                </label>
                <input
                  id="enq-adults"
                  type="number"
                  min={1}
                  max={99}
                  value={adults}
                  onChange={(e) => setAdults(Math.max(1, Number(e.target.value)))}
                  className="w-full px-3 py-2.5 text-xs erp-input"
                  required
                />
              </div>
              <div>
                <label htmlFor="enq-children" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Children
                </label>
                <input
                  id="enq-children"
                  type="number"
                  min={0}
                  max={50}
                  value={children}
                  onChange={(e) => setChildren(Math.max(0, Number(e.target.value)))}
                  className="w-full px-3 py-2.5 text-xs erp-input"
                />
              </div>
            </div>

            <div>
              <label htmlFor="enq-start" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Preferred Travel Date
              </label>
              <input
                id="enq-start"
                type="date"
                value={travelStartDate}
                onChange={(e) => setTravelStartDate(e.target.value)}
                className="w-full px-3 py-2.5 text-xs erp-input"
              />
            </div>

            <div>
              <label htmlFor="enq-end" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Return Date
              </label>
              <input
                id="enq-end"
                type="date"
                value={travelEndDate}
                onChange={(e) => setTravelEndDate(e.target.value)}
                className="w-full px-3 py-2.5 text-xs erp-input"
              />
            </div>

            <div>
              <label htmlFor="enq-budget" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Estimated Total Budget
              </label>
              <div className="flex gap-2">
                <select
                  aria-label="Currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-24 px-2.5 py-2.5 text-xs erp-input font-semibold"
                >
                  <option value="BDT">BDT (৳)</option>
                  <option value="USD">USD ($)</option>
                  <option value="SAR">SAR</option>
                  <option value="AED">AED</option>
                  <option value="EUR">EUR</option>
                </select>
                <input
                  id="enq-budget"
                  type="number"
                  min={0}
                  value={estimatedBudget}
                  onChange={(e) => setEstimatedBudget(e.target.value)}
                  placeholder="e.g. 180000"
                  className="flex-1 px-3 py-2.5 text-xs erp-input"
                />
              </div>
            </div>

            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requestQuotation}
                  onChange={(e) => setRequestQuotation(e.target.checked)}
                  className="rounded border-slate-300 text-[#2E5A14] focus:ring-[#142E22]/20"
                />
                <span>Send me a formal itemized quotation</span>
              </label>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="enq-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Your Full Name <span className="text-rose-600">*</span>
              </label>
              <input
                id="enq-name"
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Tariq Rahman"
                className="w-full px-3 py-2.5 text-xs erp-input"
                required
              />
            </div>

            <div>
              <label htmlFor="enq-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Email Address <span className="text-rose-600">*</span>
              </label>
              <input
                id="enq-email"
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3 py-2.5 text-xs erp-input"
                required
              />
            </div>

            <div>
              <label htmlFor="enq-phone" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Mobile / WhatsApp Number
              </label>
              <input
                id="enq-phone"
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="+880 17XXXXXXXX"
                className="w-full px-3 py-2.5 text-xs erp-input"
              />
            </div>
          </div>

          <div>
            <label htmlFor="enq-notes" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
              Additional Preferences or Visa Questions
            </label>
            <textarea
              id="enq-notes"
              rows={3}
              value={requirements}
              onChange={(e) => setRequirements(e.target.value)}
              placeholder="Preferred airlines, 4-star/5-star hotel preference, passport nationality, or special assistance..."
              className="w-full px-3 py-2.5 text-xs erp-input"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={handleReset}
              className="px-4 py-2.5 text-xs rounded-xl erp-btn-secondary cursor-pointer"
            >
              Cancel / Clear
            </button>
            <button
              id="enq-submit-btn"
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs rounded-xl erp-btn-primary disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>{requestQuotation ? 'Request Quotation' : 'Submit Enquiry'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function PortalEnquiryPage() {
  return (
    <Suspense
      fallback={
        <div className="p-12 text-center text-xs text-slate-500">
          Loading enquiry form...
        </div>
      }
    >
      <TravelEnquiryFormInner />
    </Suspense>
  );
}
