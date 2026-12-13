'use server';

import { createClient } from '@/lib/supabase/server';
import {
  getAuthorizedWorkspace,
  recordSecurityAuditLog,
} from '@/lib/security/auth-context';
import { getTestStore } from '@/lib/security/test-mock-store';
import { createNotificationRecord } from '@/lib/actions/notifications';
import {
  TravelBooking,
  TravelBookingType,
  TravelBookingStatus,
  TravelBookingPassenger,
  FlightDetails,
  HotelDetails,
  TourPackageDetails,
  ItineraryDay,
} from '@/lib/types/erp';
import { revalidatePath } from 'next/cache';
import crypto from 'crypto';

export async function getTravelBookings(
  workspaceId: string,
  options?: {
    search?: string;
    bookingType?: TravelBookingType | 'all';
    status?: TravelBookingStatus | 'all';
    sortBy?: 'travel_start_date' | 'created_at' | 'customer_price';
    sortOrder?: 'asc' | 'desc';
  }
): Promise<TravelBooking[]> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'bookings:read',
  });

  const sortBy = options?.sortBy || 'travel_start_date';
  const ascending = options?.sortOrder === 'asc';

  const testStore = getTestStore();
  if (testStore) {
    let list = [...(testStore.bookings.get(session.workspaceId) || [])];
    if (options?.bookingType && options.bookingType !== 'all') {
      list = list.filter((b) => b.booking_type === options.bookingType);
    }
    if (options?.status && options.status !== 'all') {
      list = list.filter((b) => b.status === options.status);
    }
    if (options?.search?.trim()) {
      const q = options.search.trim().toLowerCase();
      list = list.filter(
        (b) =>
          b.booking_reference.toLowerCase().includes(q) ||
          b.title.toLowerCase().includes(q) ||
          b.destination.toLowerCase().includes(q) ||
          (b.pnr_or_confirmation || '').toLowerCase().includes(q)
      );
    }
    list.sort((a: any, b: any) => {
      if (a[sortBy] < b[sortBy]) return ascending ? -1 : 1;
      if (a[sortBy] > b[sortBy]) return ascending ? 1 : -1;
      return 0;
    });
    return list;
  }

  const supabase = await createClient();
  if (!supabase) return [];

  let query = supabase
    .from('travel_bookings')
    .select(
      '*, contact:contacts(id, first_name, last_name, email, phone), supplier:suppliers(id, name, category), passengers:travel_booking_passengers(*)'
    )
    .eq('workspace_id', session.workspaceId);

  if (options?.bookingType && options.bookingType !== 'all') {
    query = query.eq('booking_type', options.bookingType);
  }
  if (options?.status && options.status !== 'all') {
    query = query.eq('status', options.status);
  }
  if (options?.search?.trim()) {
    const term = `%${options.search.trim()}%`;
    query = query.or(
      `booking_reference.ilike.${term},title.ilike.${term},destination.ilike.${term},pnr_or_confirmation.ilike.${term}`
    );
  }

  const { data } = await query.order(sortBy, { ascending });
  return (data || []) as TravelBooking[];
}

export async function createTravelBooking(
  workspaceId: string,
  payload: {
    contact_id: string;
    quotation_id?: string | null;
    supplier_id?: string | null;
    booking_type: TravelBookingType;
    title: string;
    origin?: string;
    destination: string;
    travel_start_date: string;
    travel_end_date?: string | null;
    status?: TravelBookingStatus;
    pnr_or_confirmation?: string;
    supplier_reference?: string;
    currency?: string;
    exchange_rate?: number;
    customer_price: number;
    supplier_cost: number;
    tax_amount?: number;
    discount_amount?: number;
    flight_details?: FlightDetails;
    hotel_details?: HotelDetails;
    package_details?: TourPackageDetails;
    itinerary?: ItineraryDay[];
    customer_notes?: string;
    internal_notes?: string;
    passengers?: Array<{
      full_name: string;
      passenger_type?: 'adult' | 'child' | 'infant';
      passport_number?: string;
      passport_expiry?: string;
      nationality?: string;
      ticket_number?: string;
      is_primary?: boolean;
    }>;
  }
): Promise<{ success: boolean; booking?: TravelBooking; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'bookings:write',
    });

    if (!payload.contact_id) {
      return { success: false, error: 'Customer selection is required.' };
    }
    if (!payload.title?.trim() || !payload.destination?.trim() || !payload.travel_start_date) {
      return {
        success: false,
        error: 'Booking title, destination, and travel start date are required.',
      };
    }

    const bookingRef = `AZR-BK-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
    const status: TravelBookingStatus = payload.status || 'pending';
    const currency = payload.currency || 'BDT';
    const exchangeRate = Math.max(0.0001, Number(payload.exchange_rate) || 1);
    const customerPrice = Math.max(0, Number(payload.customer_price) || 0);
    const supplierCost = Math.max(0, Number(payload.supplier_cost) || 0);
    const paxList = (payload.passengers || []).filter((p) => p.full_name?.trim());

    const testStore = getTestStore();
    let createdBooking: TravelBooking;

    if (testStore) {
      const bookingId = crypto.randomUUID();
      const passengers: TravelBookingPassenger[] = paxList.map((p, idx) => ({
        id: crypto.randomUUID(),
        workspace_id: session.workspaceId,
        booking_id: bookingId,
        full_name: p.full_name.trim(),
        passenger_type: p.passenger_type || 'adult',
        passport_number: p.passport_number?.trim() || null,
        passport_expiry: p.passport_expiry || null,
        nationality: p.nationality?.trim() || 'Bangladeshi',
        date_of_birth: null,
        ticket_number: p.ticket_number?.trim() || null,
        seat_or_room_preference: null,
        special_requests: null,
        is_primary: idx === 0,
      }));

      createdBooking = {
        id: bookingId,
        workspace_id: session.workspaceId,
        booking_reference: bookingRef,
        contact_id: payload.contact_id,
        quotation_id: payload.quotation_id || null,
        deal_id: null,
        supplier_id: payload.supplier_id || null,
        booking_type: payload.booking_type,
        title: payload.title.trim(),
        origin: payload.origin?.trim() || 'Dhaka',
        destination: payload.destination.trim(),
        travel_start_date: payload.travel_start_date,
        travel_end_date: payload.travel_end_date || null,
        status,
        pnr_or_confirmation: payload.pnr_or_confirmation?.trim() || null,
        supplier_reference: payload.supplier_reference?.trim() || null,
        currency,
        exchange_rate: exchangeRate,
        customer_price: customerPrice,
        supplier_cost: supplierCost,
        tax_amount: Math.max(0, Number(payload.tax_amount) || 0),
        discount_amount: Math.max(0, Number(payload.discount_amount) || 0),
        flight_details: payload.flight_details || {},
        hotel_details: payload.hotel_details || {},
        package_details: payload.package_details || {},
        itinerary: payload.itinerary || [],
        passenger_count: Math.max(1, passengers.length || 1),
        payment_status: 'unpaid',
        customer_notes: payload.customer_notes?.trim() || null,
        internal_notes: payload.internal_notes?.trim() || null,
        assigned_to: session.user.id,
        created_by: session.user.id,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        passengers,
      };
      const list = testStore.bookings.get(session.workspaceId) || [];
      list.unshift(createdBooking);
      testStore.bookings.set(session.workspaceId, list);
    } else {
      const supabase = await createClient();
      if (!supabase) return { success: false, error: 'Database unconfigured' };

      const { data: bkRow, error: bkErr } = await supabase
        .from('travel_bookings')
        .insert({
          workspace_id: session.workspaceId,
          booking_reference: bookingRef,
          contact_id: payload.contact_id,
          quotation_id: payload.quotation_id || null,
          supplier_id: payload.supplier_id || null,
          booking_type: payload.booking_type,
          title: payload.title.trim(),
          origin: payload.origin?.trim() || 'Dhaka',
          destination: payload.destination.trim(),
          travel_start_date: payload.travel_start_date,
          travel_end_date: payload.travel_end_date || null,
          status,
          pnr_or_confirmation: payload.pnr_or_confirmation?.trim() || null,
          supplier_reference: payload.supplier_reference?.trim() || null,
          currency,
          exchange_rate: exchangeRate,
          customer_price: customerPrice,
          supplier_cost: supplierCost,
          tax_amount: Math.max(0, Number(payload.tax_amount) || 0),
          discount_amount: Math.max(0, Number(payload.discount_amount) || 0),
          flight_details: payload.flight_details || {},
          hotel_details: payload.hotel_details || {},
          package_details: payload.package_details || {},
          itinerary: payload.itinerary || [],
          passenger_count: Math.max(1, paxList.length || 1),
          customer_notes: payload.customer_notes?.trim() || null,
          internal_notes: payload.internal_notes?.trim() || null,
          assigned_to: session.user.id,
          created_by: session.user.id,
        })
        .select('*')
        .single();

      if (bkErr || !bkRow) {
        return { success: false, error: bkErr?.message || 'Failed to create travel booking' };
      }

      let insertedPax: TravelBookingPassenger[] = [];
      if (paxList.length > 0) {
        const { data: paxRows } = await supabase
          .from('travel_booking_passengers')
          .insert(
            paxList.map((p, idx) => ({
              workspace_id: session.workspaceId,
              booking_id: bkRow.id,
              full_name: p.full_name.trim(),
              passenger_type: p.passenger_type || 'adult',
              passport_number: p.passport_number?.trim() || null,
              passport_expiry: p.passport_expiry || null,
              nationality: p.nationality?.trim() || 'Bangladeshi',
              ticket_number: p.ticket_number?.trim() || null,
              is_primary: idx === 0,
            }))
          )
          .select('*');
        insertedPax = (paxRows || []) as TravelBookingPassenger[];
      }

      if (payload.quotation_id) {
        await supabase
          .from('quotations')
          .update({ status: 'converted', updated_at: new Date().toISOString() })
          .eq('workspace_id', session.workspaceId)
          .eq('id', payload.quotation_id);
      }

      await supabase.from('activities').insert({
        workspace_id: session.workspaceId,
        contact_id: payload.contact_id,
        type: 'booking',
        title: `Booking ${bookingRef} (${status})`,
        description: `${payload.title.trim()} to ${payload.destination.trim()} departing ${payload.travel_start_date}.`,
        user_id: session.user.id,
        is_customer_visible: true,
      });

      createdBooking = {
        ...(bkRow as TravelBooking),
        passengers: insertedPax,
      };
    }

    if (status === 'confirmed' || status === 'ticketed') {
      await createNotificationRecord({
        workspaceId: session.workspaceId,
        audience: 'customer',
        contactId: payload.contact_id,
        category: 'booking',
        title: `Booking Confirmed: ${bookingRef}`,
        message: `Your ${payload.booking_type.replace('_', ' ')} booking for ${payload.destination.trim()} (${payload.travel_start_date}) is confirmed.`,
        actionUrl: '/portal/account?tab=bookings',
      });

      try {
        const { dispatchCrmEventTriggers } = await import('@/lib/actions/automations');
        await dispatchCrmEventTriggers(session.workspaceId, 'booking_confirmed', createdBooking.id, {
          bookingId: createdBooking.id,
          bookingReference: bookingRef,
          contactId: payload.contact_id,
          destination: payload.destination.trim(),
          travelStartDate: payload.travel_start_date,
        });
      } catch {}
    }

    await recordSecurityAuditLog({
      workspaceId: session.workspaceId,
      actorUserId: session.user.id,
      actorRole: session.role,
      action: 'booking.created',
      entityType: 'travel_booking',
      entityId: createdBooking.id,
      summary: `Created booking ${bookingRef} (${currency} ${customerPrice}, supplier cost ${supplierCost})`,
    });

    try {
      revalidatePath('/bookings');
      revalidatePath('/dashboard');
      revalidatePath('/portal/account');
    } catch {}

    return { success: true, booking: createdBooking };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}

export async function updateTravelBookingStatus(
  workspaceId: string,
  bookingId: string,
  status: TravelBookingStatus,
  pnrOrConfirmation?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'bookings:write',
    });

    const testStore = getTestStore();
    if (testStore) {
      const list = testStore.bookings.get(session.workspaceId) || [];
      const bk = list.find((b) => b.id === bookingId);
      if (!bk) return { success: false, error: 'Booking not found' };
      bk.status = status;
      if (pnrOrConfirmation !== undefined) bk.pnr_or_confirmation = pnrOrConfirmation;
      bk.updated_at = new Date().toISOString();
      testStore.bookings.set(session.workspaceId, list);
      if (status === 'confirmed' || status === 'ticketed') {
        await createNotificationRecord({
          workspaceId: session.workspaceId,
          audience: 'customer',
          contactId: bk.contact_id,
          category: 'booking',
          title: `Booking ${bk.booking_reference} ${status}`,
          message: `Your trip to ${bk.destination} (${bk.travel_start_date}) is now ${status}.`,
          actionUrl: '/portal/account?tab=bookings',
        });
      }
      return { success: true };
    }

    const supabase = await createClient();
    if (!supabase) return { success: false, error: 'Database unconfigured' };

    const { data: updated, error } = await supabase
      .from('travel_bookings')
      .update({
        status,
        ...(pnrOrConfirmation !== undefined ? { pnr_or_confirmation: pnrOrConfirmation } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('workspace_id', session.workspaceId)
      .eq('id', bookingId)
      .select('*')
      .single();

    if (error || !updated) return { success: false, error: error?.message || 'Update failed' };

    if (status === 'confirmed' || status === 'ticketed') {
      await createNotificationRecord({
        workspaceId: session.workspaceId,
        audience: 'customer',
        contactId: updated.contact_id,
        category: 'booking',
        title: `Booking ${updated.booking_reference} ${status}`,
        message: `Your trip to ${updated.destination} (${updated.travel_start_date}) is now ${status}.`,
        actionUrl: '/portal/account?tab=bookings',
      });

      try {
        const { dispatchCrmEventTriggers } = await import('@/lib/actions/automations');
        await dispatchCrmEventTriggers(session.workspaceId, 'booking_confirmed', updated.id, {
          bookingId: updated.id,
          bookingReference: updated.booking_reference,
          contactId: updated.contact_id,
          destination: updated.destination,
          travelStartDate: updated.travel_start_date,
        });
      } catch {}
    }

    try {
      revalidatePath('/bookings');
      revalidatePath('/dashboard');
      revalidatePath('/portal/account');
    } catch {}
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}
