'use client';

import { bookingTotals } from '@/lib/booking-money';
import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  getTravelBookings,
  createTravelBooking,
  updateTravelBookingStatus,
} from '@/lib/actions/bookings';
import { getUnifiedCustomers } from '@/lib/actions/customers';
import { getSuppliers } from '@/lib/actions/suppliers';
import {
  TravelBooking,
  TravelBookingType,
  TravelBookingStatus,
  Supplier,
  ItineraryDay,
} from '@/lib/types/erp';
import { Contact } from '@/lib/types/crm';
import {
  Plane,
  Plus,
  Search,
  Loader2,
  X,
  CheckCircle2,
  AlertCircle,
  Receipt,
  Trash2,
} from 'lucide-react';

function TravelBookingsInner() {
  const searchParams = useSearchParams();
  const preContactId = searchParams.get('contactId') || '';
  const preQuotationId = searchParams.get('quotationId') || '';
  const preTitle = searchParams.get('title') || '';
  const preAmount = Number(searchParams.get('amount') || 0);
  const preCurrency = searchParams.get('currency') || 'BDT';

  const [workspaceId] = useState<string>(() =>
    typeof window !== 'undefined'
      ? localStorage.getItem('nexusmark_active_workspace') || 'ws-default'
      : 'ws-default'
  );

  const [bookings, setBookings] = useState<TravelBooking[]>([]);
  const [customers, setCustomers] = useState<Contact[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const type=searchParams.get('type');
  const selected=type==='flight'||type==='hotel'||type==='tour_package'||type==='umrah_package'?type:null;
  const [typeFilter, setTypeFilter] = useState<TravelBookingType | 'all'>(selected??'all');
  const [statusFilter, setStatusFilter] = useState<TravelBookingStatus | 'all'>('all');
  const [sortBy, setSortBy] = useState<'travel_start_date' | 'created_at' | 'customer_price'>('travel_start_date');

  const [modalOpen, setModalOpen] = useState(Boolean(preContactId) || searchParams.get('new') === '1');
  const [contactId, setContactId] = useState(preContactId);
  const [quotationId] = useState(preQuotationId);
  const [supplierId, setSupplierId] = useState('');
  const [bookingType, setBookingType] = useState<TravelBookingType>(selected??'flight');
  const [title, setTitle] = useState(preTitle);
  const [origin, setOrigin] = useState('Dhaka (DAC)');
  const [destination, setDestination] = useState('');
  const [travelStartDate, setTravelStartDate] = useState('');
  const [travelEndDate, setTravelEndDate] = useState('');
  const [status, setStatus] = useState<TravelBookingStatus>('confirmed');
  const [pnr, setPnr] = useState('');
  const [currency, setCurrency] = useState(preCurrency);
  const [exchangeRate, setExchangeRate] = useState(preCurrency === 'BDT' ? 1 : Number(searchParams.get('exchangeRate')) || 0);
  const [customerPrice, setCustomerPrice] = useState(preAmount);
  const [supplierCost, setSupplierCost] = useState(0);

  // Flight / Hotel / Itinerary details
  const [airline, setAirline] = useState('');
  const [flightNumber, setFlightNumber] = useState('');
  const [cabinClass, setCabinClass] = useState<'economy' | 'business' | 'first'>('economy');
  const [hotelName, setHotelName] = useState('');
  const [roomType, setRoomType] = useState('');
  const [itinerary, setItinerary] = useState<ItineraryDay[]>([]);
  const [passengers, setPassengers] = useState<
    Array<{ full_name: string; passenger_type: 'adult' | 'child' | 'infant'; passport_number: string; ticket_number: string }>
  >([{ full_name: '', passenger_type: 'adult', passport_number: '', ticket_number: '' }]);
  const [customerNotes, setCustomerNotes] = useState('');
  const [internalNotes, setInternalNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [bkList, custRes, supList] = await Promise.all([
      getTravelBookings(workspaceId, {
        search,
        bookingType: typeFilter,
        status: statusFilter,
        sortBy,
        sortOrder: sortBy === 'travel_start_date' ? 'asc' : 'desc',
      }),
      getUnifiedCustomers(workspaceId, { pageSize: 100 }),
      getSuppliers(workspaceId, { onlyActive: true }),
    ]);
    setBookings(bkList);
    setCustomers(custRes.customers);
    setSuppliers(supList);
    setLoading(false);
  }, [workspaceId, search, typeFilter, statusFilter, sortBy]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const { sales: totalSellBdt, costs: totalCostBdt, profit: totalProfitBdt } =
    bookingTotals(bookings.filter((b) => b.status !== 'cancelled'));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!contactId || !title.trim() || !destination.trim() || !travelStartDate) {
      setError('Customer, booking title, destination, and departure date are required.');
      return;
    }

    setSaving(true);
    const res = await createTravelBooking(workspaceId, {
      contact_id: contactId,
      quotation_id: quotationId || null,
      supplier_id: supplierId || null,
      booking_type: bookingType,
      title,
      origin,
      destination,
      travel_start_date: travelStartDate,
      travel_end_date: travelEndDate || null,
      status,
      pnr_or_confirmation: pnr,
      currency,
      exchange_rate: exchangeRate,
      customer_price: customerPrice,
      supplier_cost: supplierCost,
      flight_details:
        bookingType === 'flight'
          ? { airline, flight_number: flightNumber, cabin_class: cabinClass }
          : {},
      hotel_details:
        bookingType === 'hotel' ? { hotel_name: hotelName, room_type: roomType } : {},
      itinerary,
      passengers: passengers.filter((p) => p.full_name.trim()),
      customer_notes: customerNotes,
      internal_notes: internalNotes,
    });
    setSaving(false);

    if (!res.success) {
      setError(res.error || 'Could not save booking.');
      return;
    }

    setModalOpen(false);
    setFeedback(`Booking ${res.booking?.booking_reference} saved cleanly.`);
    await loadData();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Bookings</h1>
          <p className="text-xs text-slate-500 mt-0.5">Manage flights, stays, tours and travel dates.</p>
        </div>

        <button
          id="new-booking-btn"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs rounded-xl erp-btn-primary cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Record Booking</span>
        </button>
      </div>

      {/* Profitability Overview Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="glass-panel p-4">
          <span className="text-[11px] font-semibold text-slate-500">Gross Booking Sales (BDT)</span>
          <p className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
            ৳{totalSellBdt.toLocaleString()}
          </p>
        </div>
        <div className="glass-panel p-4">
          <span className="text-[11px] font-semibold text-slate-500">Supplier Costs (Internal Only)</span>
          <p className="text-xl font-extrabold text-slate-700 dark:text-slate-300 mt-0.5">
            ৳{totalCostBdt.toLocaleString()}
          </p>
        </div>
        <div className="glass-panel p-4">
          <span className="text-[11px] font-semibold text-slate-500">Net Booking Profit (BDT)</span>
          <p className="text-xl font-extrabold text-emerald-600 mt-0.5">
            ৳{totalProfitBdt.toLocaleString()}{' '}
            <span className="text-xs font-semibold">
              ({totalSellBdt > 0 ? Math.round((totalProfitBdt / totalSellBdt) * 100) : 0}% margin)
            </span>
          </p>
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

      {/* Search, Filter & Sort */}
      <div className="glass-panel p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search booking ref, PNR, title, or destination..."
            className="w-full pl-9 pr-3 py-2 text-xs erp-input"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as any)}
          className="px-3 py-2 text-xs erp-input"
        >
          <option value="all">All Booking Types</option>
          <option value="flight">Flight</option>
          <option value="hotel">Hotel</option>
          <option value="tour_package">Tour Package</option>
          <option value="umrah_package">Umrah Package</option>
          <option value="transfer">Transfer</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
          className="px-3 py-2 text-xs erp-input"
        >
          <option value="all">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="confirmed">Confirmed</option>
          <option value="ticketed">Ticketed</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as any)}
          className="px-3 py-2 text-xs erp-input"
        >
          <option value="travel_start_date">Sort: Upcoming Travel Date</option>
          <option value="created_at">Sort: Recently Created</option>
          <option value="customer_price">Sort: Highest Value</option>
        </select>
      </div>

      {loading ? (
        <div className="glass-panel-opaque p-12 flex flex-col items-center justify-center gap-2">
          <Loader2 className="w-6 h-6 text-[#2E5A14] animate-spin" />
          <p className="text-xs text-slate-500">Loading travel bookings...</p>
        </div>
      ) : bookings.length === 0 ? (
        <div className="glass-panel-opaque p-12 text-center space-y-3">
          <Plane className="w-8 h-8 text-[#2E5A14] mx-auto" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">No travel bookings recorded yet</h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Record flight tickets, hotel vouchers, or multi-day tour itineraries with passenger manifests and supplier margin tracking.
          </p>
          <button onClick={() => setModalOpen(true)} className="px-4 py-2 text-xs rounded-xl erp-btn-primary cursor-pointer">
            + Record Booking
          </button>
        </div>
      ) : (
        <div className="glass-panel-opaque overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/70 text-slate-600 font-semibold">
              <tr>
                <th className="p-3.5">Booking Ref / PNR</th>
                <th className="p-3.5">Customer</th>
                <th className="p-3.5">Itinerary &amp; Supplier</th>
                <th className="p-3.5">Travel Dates</th>
                <th className="p-3.5">Price / Profit</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {bookings.map((bk) => {
                const profit = Number(bk.customer_price || 0) - Number(bk.supplier_cost || 0);
                return (
                  <tr key={bk.id} className="hover:bg-[#EBF7D8]">
                    <td className="p-3.5">
                      <span className="font-mono font-bold text-[#2E5A14] block">{bk.booking_reference}</span>
                      <span className="text-[10px] uppercase font-semibold text-slate-500">
                        {bk.booking_type.replace('_', ' ')}
                        {bk.pnr_or_confirmation ? ` • PNR: ${bk.pnr_or_confirmation}` : ''}
                      </span>
                    </td>
                    <td className="p-3.5">
                      {bk.contact ? (
                        <Link href={`/customers/${bk.contact.id}`} className="font-bold hover:text-[#142E22]">
                          {bk.contact.first_name} {bk.contact.last_name}
                        </Link>
                      ) : (
                        <span>Customer</span>
                      )}
                      <span className="block text-[11px] text-slate-500">
                        {bk.passenger_count} Pax
                      </span>
                    </td>
                    <td className="p-3.5">
                      <span className="font-semibold text-slate-900 dark:text-white block">
                        {bk.title} ({bk.destination})
                      </span>
                      {bk.supplier && (
                        <span className="text-[11px] text-slate-500">
                          Supplier: {bk.supplier.name}
                        </span>
                      )}
                    </td>
                    <td className="p-3.5 font-medium text-slate-700 dark:text-slate-300">
                      {bk.travel_start_date}
                      {bk.travel_end_date ? ` → ${bk.travel_end_date}` : ''}
                    </td>
                    <td className="p-3.5">
                      <span className="font-extrabold block">
                        {bk.currency} {Number(bk.customer_price).toLocaleString()}
                      </span>
                      <span className="text-[11px] font-semibold text-emerald-700">
                        Profit: {bk.currency} {profit.toLocaleString()}
                      </span>
                    </td>
                    <td className="p-3.5">
                      <select
                        aria-label="Booking Status"
                        value={bk.status}
                        onChange={async (e) => {
                          const next = e.target.value as TravelBookingStatus;
                          await updateTravelBookingStatus(workspaceId, bk.id, next);
                          setFeedback(`Booking ${bk.booking_reference} updated to ${next}.`);
                          await loadData();
                        }}
                        className="px-2.5 py-1 erp-input text-xs font-semibold capitalize"
                      >
                        <option value="pending">Pending</option>
                        <option value="confirmed">Confirmed</option>
                        <option value="ticketed">Ticketed</option>
                        <option value="in_progress">In Progress</option>
                        <option value="completed">Completed</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                    </td>
                    <td className="p-3.5 text-right">
                      <Link
                        href={`/invoices?contactId=${bk.contact_id}&bookingId=${bk.id}&title=${encodeURIComponent(`${bk.booking_reference} - ${bk.title}`)}&amount=${bk.customer_price}&currency=${bk.currency}&exchangeRate=${bk.exchange_rate}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg erp-btn-secondary text-xs"
                      >
                        <Receipt className="w-3 h-3 text-emerald-600" />
                        <span>Invoice</span>
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* New Travel Booking Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50">
          <div className="w-full max-w-3xl glass-panel-opaque p-6 max-h-[92vh] overflow-y-auto space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Record Travel Booking
              </h2>
              <button onClick={() => setModalOpen(false)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Customer *</label>
                  <select
                    value={contactId}
                    onChange={(e) => setContactId(e.target.value)}
                    className="w-full px-3 py-2 erp-input"
                    required
                  >
                    <option value="">Select Customer...</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.first_name} {c.last_name} ({c.email})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Booking Type *</label>
                  <select
                    value={bookingType}
                    onChange={(e) => setBookingType(e.target.value as TravelBookingType)}
                    className="w-full px-3 py-2 erp-input"
                  >
                    <option value="flight">Flight Booking</option>
                    <option value="hotel">Hotel Booking</option>
                    <option value="tour_package">Tour Package</option>
                    <option value="umrah_package">Umrah Package</option>
                    <option value="transfer">Airport Transfer</option>
                    <option value="custom">Custom Arrangement</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Supplier (Internal)</label>
                  <select
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className="w-full px-3 py-2 erp-input"
                  >
                    <option value="">Direct / Unassigned</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.category})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Booking Title *</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Dhaka to Dubai Roundtrip Flight"
                    className="w-full px-3 py-2 erp-input"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">PNR / Confirmation Code</label>
                  <input
                    type="text"
                    value={pnr}
                    onChange={(e) => setPnr(e.target.value)}
                    placeholder="e.g. X7K9LQ"
                    className="w-full px-3 py-2 erp-input uppercase"
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Origin</label>
                  <input
                    type="text"
                    value={origin}
                    onChange={(e) => setOrigin(e.target.value)}
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Destination *</label>
                  <input
                    type="text"
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    placeholder="Dubai, UAE"
                    className="w-full px-3 py-2 erp-input"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as TravelBookingStatus)}
                    className="w-full px-3 py-2 erp-input"
                  >
                    <option value="pending">Pending</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="ticketed">Ticketed</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Departure / Check-in Date *</label>
                  <input
                    type="date"
                    value={travelStartDate}
                    onChange={(e) => setTravelStartDate(e.target.value)}
                    className="w-full px-3 py-2 erp-input"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Return / Check-out Date</label>
                  <input
                    type="date"
                    value={travelEndDate}
                    onChange={(e) => setTravelEndDate(e.target.value)}
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold mb-1">Currency</label>
                    <select
                      value={currency}
                      onChange={(e) => {
                        const c = e.target.value;
                        setCurrency(c);
                        setExchangeRate(c === 'BDT' ? 1 : 0);
                      }}
                      className="w-full px-2 py-2 erp-input"
                    >
                      <option value="BDT">BDT</option>
                      <option value="USD">USD</option>
                      <option value="SAR">SAR</option>
                      <option value="AED">AED</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">BDT Rate</label>
                    <input
                      type="number"
                      step="0.000001" min="0.000001" disabled={currency === 'BDT'}
                      required value={exchangeRate || ''}
                      onChange={(e) => setExchangeRate(Number(e.target.value))}
                      className="w-full px-2 py-2 erp-input"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Customer Selling Price *</label>
                  <input
                    type="number"
                    min="0" step="0.01"
                    value={customerPrice}
                    onChange={(e) => setCustomerPrice(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 erp-input"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Supplier Cost (Internal Only) *</label>
                  <input
                    type="number"
                    min="0" step="0.01"
                    value={supplierCost}
                    onChange={(e) => setSupplierCost(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>

                <div className="flex items-end pb-2">
                  <span className="font-bold text-emerald-700">
                    Est. Profit: {currency} {(customerPrice - supplierCost).toLocaleString()}
                  </span>
                </div>
              </div>

              {bookingType === 'flight' && (
                <div className="p-3 rounded-xl bg-[#EBF7D8] grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Airline</label>
                    <input
                      type="text"
                      value={airline}
                      onChange={(e) => setAirline(e.target.value)}
                      placeholder="Biman / Emirates"
                      className="w-full px-2.5 py-1.5 erp-input"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Flight Number</label>
                    <input
                      type="text"
                      value={flightNumber}
                      onChange={(e) => setFlightNumber(e.target.value)}
                      placeholder="EK-583"
                      className="w-full px-2.5 py-1.5 erp-input"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Cabin Class</label>
                    <select
                      value={cabinClass}
                      onChange={(e) => setCabinClass(e.target.value as any)}
                      className="w-full px-2.5 py-1.5 erp-input"
                    >
                      <option value="economy">Economy</option>
                      <option value="business">Business</option>
                      <option value="first">First</option>
                    </select>
                  </div>
                </div>
              )}

              {bookingType === 'hotel' && (
                <div className="p-3 rounded-xl bg-[#EBF7D8] grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Hotel Name</label>
                    <input
                      type="text"
                      value={hotelName}
                      onChange={(e) => setHotelName(e.target.value)}
                      placeholder="Swissôtel Al Maqam Makkah"
                      className="w-full px-2.5 py-1.5 erp-input"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Room Type</label>
                    <input
                      type="text"
                      value={roomType}
                      onChange={(e) => setRoomType(e.target.value)}
                      placeholder="Deluxe Double with Breakfast"
                      className="w-full px-2.5 py-1.5 erp-input"
                    />
                  </div>
                </div>
              )}

              {/* Passengers */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold">Passenger Manifest</span>
                  <button
                    type="button"
                    onClick={() =>
                      setPassengers((prev) => [
                        ...prev,
                        { full_name: '', passenger_type: 'adult', passport_number: '', ticket_number: '' },
                      ])
                    }
                    className="text-[#2E5A14] font-bold hover:underline cursor-pointer"
                  >
                    + Add Passenger
                  </button>
                </div>
                {passengers.map((p, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={p.full_name}
                      onChange={(e) =>
                        setPassengers((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, full_name: e.target.value } : x))
                        )
                      }
                      placeholder="Passenger Full Name (as on Passport)"
                      className="col-span-5 px-2.5 py-1.5 erp-input"
                    />
                    <select
                      value={p.passenger_type}
                      onChange={(e) =>
                        setPassengers((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, passenger_type: e.target.value as any } : x))
                        )
                      }
                      className="col-span-2 px-2 py-1.5 erp-input"
                    >
                      <option value="adult">Adult</option>
                      <option value="child">Child</option>
                      <option value="infant">Infant</option>
                    </select>
                    <input
                      type="text"
                      value={p.passport_number}
                      onChange={(e) =>
                        setPassengers((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, passport_number: e.target.value } : x))
                        )
                      }
                      placeholder="Passport #"
                      className="col-span-2 px-2 py-1.5 erp-input"
                    />
                    <input
                      type="text"
                      value={p.ticket_number}
                      onChange={(e) =>
                        setPassengers((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, ticket_number: e.target.value } : x))
                        )
                      }
                      placeholder="Ticket #"
                      className="col-span-2 px-2 py-1.5 erp-input"
                    />
                    <button
                      type="button"
                      disabled={passengers.length <= 1}
                      onClick={() => setPassengers((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 text-slate-400 hover:text-rose-600 flex justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Itinerary Builder */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold">Travel Itinerary Days</span>
                  <button
                    type="button"
                    onClick={() =>
                      setItinerary((prev) => [
                        ...prev,
                        { day: prev.length + 1, title: `Day ${prev.length + 1}`, activities: '' },
                      ])
                    }
                    className="text-[#2E5A14] font-bold hover:underline cursor-pointer"
                  >
                    + Add Itinerary Day
                  </button>
                </div>
                {itinerary.map((day, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={day.title}
                      onChange={(e) =>
                        setItinerary((prev) =>
                          prev.map((d, i) => (i === idx ? { ...d, title: e.target.value } : d))
                        )
                      }
                      placeholder="Day Title"
                      className="col-span-4 px-2.5 py-1.5 erp-input"
                    />
                    <input
                      type="text"
                      value={day.activities}
                      onChange={(e) =>
                        setItinerary((prev) =>
                          prev.map((d, i) => (i === idx ? { ...d, activities: e.target.value } : d))
                        )
                      }
                      placeholder="Activities & Transfers"
                      className="col-span-7 px-2.5 py-1.5 erp-input"
                    />
                    <button
                      type="button"
                      onClick={() => setItinerary((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 text-slate-400 hover:text-rose-600 flex justify-center items-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Customer Notes (Visible on Portal)</label>
                  <textarea
                    rows={2}
                    value={customerNotes}
                    onChange={(e) => setCustomerNotes(e.target.value)}
                    placeholder="Airport check-in 3 hours prior..."
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Internal Notes (Private Staff Only)</label>
                  <textarea
                    rows={2}
                    value={internalNotes}
                    onChange={(e) => setInternalNotes(e.target.value)}
                    placeholder="Supplier ticketing deadline..."
                    className="w-full px-3 py-2 erp-input"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl erp-btn-secondary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl erp-btn-primary inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Travel Booking</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TravelBookingsPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-xs text-slate-500">Loading travel bookings...</div>}>
      <RouteContent />
    </Suspense>
  );
}

function RouteContent(){return <TravelBookingsInner key={useSearchParams().toString()} />}
