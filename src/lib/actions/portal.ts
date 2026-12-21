'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getAuthorizedCustomerPortal } from '@/lib/security/auth-context';
import { getTestStore } from '@/lib/security/test-mock-store';
import { createNotificationRecord } from '@/lib/actions/notifications';
import {
  CustomerEnquiry,
  EnquiryServiceType,
  CustomerPortalBooking,
  CustomerPortalVisaApplication,
  BusinessDocument,
  Receipt,
  ErpNotification,
} from '@/lib/types/erp';
import { revalidatePath } from 'next/cache';
import crypto from 'crypto';
import { receive } from '@/lib/chat/service';

export interface SanitizedPortalQuotation {
  id: string;
  quote_number: string;
  title: string;
  service_type: string;
  status: string;
  currency: string;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  total_amount: number;
  valid_until: string | null;
  customer_notes: string | null;
  terms_and_conditions: string | null;
  created_at: string;
  items: Array<{
    id: string;
    item_type: string;
    description: string;
    quantity: number;
    unit_price: number;
    tax_rate: number;
    line_total: number;
  }>;
}

export interface SanitizedPortalInvoice {
  id: string;
  invoice_number: string;
  issue_date: string;
  due_date: string;
  status: string;
  currency: string;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  total_amount: number;
  amount_paid: number;
  balance_due: number;
  customer_notes: string | null;
  items: Array<{
    id: string;
    description: string;
    quantity: number;
    unit_price: number;
    tax_rate: number;
    line_total: number;
  }>;
}

export interface CustomerPortalDashboardData {
  customer: {
    contactId: string;
    workspaceId: string;
    name: string;
    email: string;
    phone: string | null;
    nationality: string | null;
  };
  workspaceName: string;
  businessPhone: string | null;
  businessEmail: string | null;
  enquiries: Array<{
    id: string;
    enquiry_number: string;
    service_type: EnquiryServiceType;
    destination: string;
    origin: string | null;
    travel_start_date: string | null;
    travel_end_date: string | null;
    adults: number;
    children: number;
    estimated_budget: number | null;
    currency: string;
    status: string;
    requirements: string | null;
    created_at: string;
  }>;
  quotations: SanitizedPortalQuotation[];
  bookings: CustomerPortalBooking[];
  upcomingTrips: CustomerPortalBooking[];
  visas: CustomerPortalVisaApplication[];
  invoices: SanitizedPortalInvoice[];
  receipts: Receipt[];
  documents: BusinessDocument[];
  notifications: ErpNotification[];
}

function sanitizeBookingForCustomer(b: any): CustomerPortalBooking {
  return {
    id: b.id,
    booking_reference: b.booking_reference,
    booking_type: b.booking_type,
    title: b.title,
    origin: b.origin || null,
    destination: b.destination,
    travel_start_date: b.travel_start_date,
    travel_end_date: b.travel_end_date || null,
    status: b.status,
    pnr_or_confirmation: b.pnr_or_confirmation || null,
    currency: b.currency || 'BDT',
    customer_price: Number(b.customer_price) || 0,
    tax_amount: Number(b.tax_amount) || 0,
    discount_amount: Number(b.discount_amount) || 0,
    flight_details: b.flight_details || {},
    hotel_details: b.hotel_details || {},
    package_details: b.package_details || {},
    itinerary: Array.isArray(b.itinerary) ? b.itinerary : [],
    passenger_count: Number(b.passenger_count) || 1,
    payment_status: b.payment_status || 'unpaid',
    customer_notes: b.customer_notes || null,
    passengers: Array.isArray(b.passengers)
      ? b.passengers.map((p: any) => ({
          id: p.id,
          full_name: p.full_name,
          passenger_type: p.passenger_type,
          ticket_number: p.ticket_number || null,
          is_primary: Boolean(p.is_primary),
        }))
      : [],
    created_at: b.created_at,
  };
}

function sanitizeVisaForCustomer(v: any): CustomerPortalVisaApplication {
  const history = Array.isArray(v.history) ? v.history : [];
  return {
    id: v.id,
    application_reference: v.application_reference,
    country: v.country,
    visa_category: v.visa_category,
    applicant_name: v.applicant_name,
    intended_travel_date: v.intended_travel_date || null,
    current_stage: v.current_stage,
    status: v.status,
    document_checklist: Array.isArray(v.document_checklist)
      ? v.document_checklist.map((item: any) => ({
          id: String(item.id || item.name),
          name: String(item.name),
          required: Boolean(item.required),
          received: Boolean(item.received),
          verified: Boolean(item.verified),
        }))
      : [],
    currency: v.currency || 'BDT',
    embassy_fee: Number(v.embassy_fee) || 0,
    service_charge: Number(v.service_charge) || 0,
    total_fee: Number(v.total_fee) || 0,
    payment_status: v.payment_status || 'unpaid',
    submission_date: v.submission_date || null,
    expected_decision_date: v.expected_decision_date || null,
    approved_visa_number: v.approved_visa_number || null,
    visa_valid_until: v.visa_valid_until || null,
    customer_notes: v.customer_notes || null,
    timeline: history
      .filter((h: any) => h.is_customer_visible !== false)
      .map((h: any) => ({
        id: h.id,
        to_stage: h.to_stage,
        status: h.status,
        note: h.note || null,
        created_at: h.created_at,
      })),
    created_at: v.created_at,
  };
}

function sanitizeQuotationForCustomer(q: any): SanitizedPortalQuotation {
  return {
    id: q.id,
    quote_number: q.quote_number,
    title: q.title,
    service_type: q.service_type,
    status: q.status,
    currency: q.currency || 'BDT',
    subtotal: Number(q.subtotal) || 0,
    discount_amount: Number(q.discount_amount) || 0,
    tax_amount: Number(q.tax_amount) || 0,
    total_amount: Number(q.total_amount) || 0,
    valid_until: q.valid_until || null,
    customer_notes: q.customer_notes || null,
    terms_and_conditions: q.terms_and_conditions || null,
    created_at: q.created_at,
    items: Array.isArray(q.items)
      ? q.items.map((item: any) => ({
          id: item.id,
          item_type: item.item_type,
          description: item.description,
          quantity: Number(item.quantity) || 1,
          unit_price: Number(item.unit_price) || 0,
          tax_rate: Number(item.tax_rate) || 0,
          line_total: Number(item.line_total) || 0,
        }))
      : [],
  };
}

function sanitizeInvoiceForCustomer(inv: any): SanitizedPortalInvoice {
  return {
    id: inv.id,
    invoice_number: inv.invoice_number,
    issue_date: inv.issue_date,
    due_date: inv.due_date,
    status: inv.status,
    currency: inv.currency || 'BDT',
    subtotal: Number(inv.subtotal) || 0,
    discount_amount: Number(inv.discount_amount) || 0,
    tax_amount: Number(inv.tax_amount) || 0,
    total_amount: Number(inv.total_amount) || 0,
    amount_paid: Number(inv.amount_paid) || 0,
    balance_due: Number(inv.balance_due) || 0,
    customer_notes: inv.customer_notes || null,
    items: Array.isArray(inv.items)
      ? inv.items.map((it: any) => ({
          id: it.id,
          description: it.description,
          quantity: Number(it.quantity) || 1,
          unit_price: Number(it.unit_price) || 0,
          tax_rate: Number(it.tax_rate) || 0,
          line_total: Number(it.line_total) || 0,
        }))
      : [],
  };
}

/**
 * Fetches strictly isolated & sanitized portal dashboard data for the logged-in customer.
 * NEVER exposes supplier costs, employee details, internal notes, private documents, or other customers' data.
 */
export async function getCustomerPortalDashboard(): Promise<{
  success: boolean;
  data?: CustomerPortalDashboardData;
  error?: string;
}> {
  try {
    const portalSession = await getAuthorizedCustomerPortal();
    const { workspaceId, contactId, customerName, user } = portalSession;
    const todayStr = new Date().toISOString().slice(0, 10);

    const testStore = getTestStore();
    if (testStore) {
      const contact = (testStore.contacts.get(workspaceId) || []).find((c) => c.id === contactId);
      const enquiries = (testStore.enquiries.get(workspaceId) || [])
        .filter((e) => e.contact_id === contactId)
        .map((e) => ({
          id: e.id,
          enquiry_number: e.enquiry_number,
          service_type: e.service_type,
          destination: e.destination,
          origin: e.origin,
          travel_start_date: e.travel_start_date,
          travel_end_date: e.travel_end_date,
          adults: e.adults,
          children: e.children,
          estimated_budget: e.estimated_budget,
          currency: e.currency,
          status: e.status,
          requirements: e.requirements,
          created_at: e.created_at,
        }));

      const quotations = (testStore.quotations.get(workspaceId) || [])
        .filter((q) => q.contact_id === contactId && q.status !== 'draft')
        .map(sanitizeQuotationForCustomer);

      const bookings = (testStore.bookings.get(workspaceId) || [])
        .filter((b) => b.contact_id === contactId)
        .map(sanitizeBookingForCustomer);

      const upcomingTrips = bookings.filter(
        (b) => b.status !== 'cancelled' && b.status !== 'completed' && b.travel_start_date >= todayStr
      );

      const visas = (testStore.visas.get(workspaceId) || [])
        .filter((v) => v.contact_id === contactId)
        .map(sanitizeVisaForCustomer);

      const invoices = (testStore.invoices.get(workspaceId) || [])
        .filter((inv) => inv.contact_id === contactId && inv.status !== 'draft')
        .map(sanitizeInvoiceForCustomer);

      const receipts = (testStore.receipts.get(workspaceId) || []).filter(
        (r) => r.contact_id === contactId
      );

      // STRICT document permission check: visibility === 'customer' && contact_id === contactId
      const documents = (testStore.documents.get(workspaceId) || []).filter(
        (d) => d.contact_id === contactId && d.visibility === 'customer'
      );

      const notifications = (testStore.notifications.get(workspaceId) || []).filter(
        (n) => n.audience === 'customer' && n.contact_id === contactId
      );

      return {
        success: true,
        data: {
          customer: {
            contactId,
            workspaceId,
            name: customerName,
            email: user.email,
            phone: contact?.phone || null,
            nationality: contact?.nationality || null,
          },
          workspaceName: 'Azraq Trips',
          businessPhone: null,
          businessEmail: null,
          enquiries,
          quotations,
          bookings,
          upcomingTrips,
          visas,
          invoices,
          receipts,
          documents,
          notifications,
        },
      };
    }

    const db = createAdminClient() || (await createClient());
    if (!db) {
      return { success: false, error: 'Database client unavailable' };
    }

    const [
      wsRes,
      contactRes,
      enqRes,
      quoteRes,
      bookingRes,
      visaRes,
      invRes,
      recRes,
      docRes,
      notifRes,
    ] = await Promise.all([
      db
        .from('workspaces')
        .select('name, business_phone, business_email')
        .eq('id', workspaceId)
        .maybeSingle(),
      db
        .from('contacts')
        .select('phone, nationality')
        .eq('workspace_id', workspaceId)
        .eq('id', contactId)
        .maybeSingle(),
      db
        .from('customer_enquiries')
        .select(
          'id, enquiry_number, service_type, destination, origin, travel_start_date, travel_end_date, adults, children, estimated_budget, currency, status, requirements, created_at'
        )
        .eq('workspace_id', workspaceId)
        .eq('contact_id', contactId)
        .order('created_at', { ascending: false }),
      db
        .from('quotations')
        .select(
          'id, quote_number, title, service_type, status, currency, subtotal, discount_amount, tax_amount, total_amount, valid_until, customer_notes, terms_and_conditions, created_at, items:quotation_items(id, item_type, description, quantity, unit_price, tax_rate, line_total)'
        )
        .eq('workspace_id', workspaceId)
        .eq('contact_id', contactId)
        .neq('status', 'draft')
        .order('created_at', { ascending: false }),
      db
        .from('travel_bookings')
        .select(
          'id, booking_reference, booking_type, title, origin, destination, travel_start_date, travel_end_date, status, pnr_or_confirmation, currency, customer_price, tax_amount, discount_amount, flight_details, hotel_details, package_details, itinerary, passenger_count, payment_status, customer_notes, created_at, passengers:travel_booking_passengers(id, full_name, passenger_type, ticket_number, is_primary)'
        )
        .eq('workspace_id', workspaceId)
        .eq('contact_id', contactId)
        .order('travel_start_date', { ascending: true }),
      db
        .from('visa_applications')
        .select(
          'id, application_reference, country, visa_category, applicant_name, intended_travel_date, current_stage, status, document_checklist, currency, embassy_fee, service_charge, total_fee, payment_status, submission_date, expected_decision_date, approved_visa_number, visa_valid_until, customer_notes, created_at, history:visa_stage_history(id, to_stage, status, note, is_customer_visible, created_at)'
        )
        .eq('workspace_id', workspaceId)
        .eq('contact_id', contactId)
        .order('created_at', { ascending: false }),
      db
        .from('invoices')
        .select(
          'id, invoice_number, issue_date, due_date, status, currency, subtotal, discount_amount, tax_amount, total_amount, amount_paid, balance_due, customer_notes, items:invoice_items(id, description, quantity, unit_price, tax_rate, line_total)'
        )
        .eq('workspace_id', workspaceId)
        .eq('contact_id', contactId)
        .neq('status', 'draft')
        .order('issue_date', { ascending: false }),
      db
        .from('receipts')
        .select('*')
        .eq('workspace_id', workspaceId)
        .eq('contact_id', contactId)
        .order('issued_at', { ascending: false }),
      db
        .from('business_documents')
        .select('*')
        .eq('workspace_id', workspaceId)
        .eq('contact_id', contactId)
        .eq('visibility', 'customer')
        .order('created_at', { ascending: false }),
      db
        .from('notifications')
        .select('*')
        .eq('workspace_id', workspaceId)
        .eq('contact_id', contactId)
        .eq('audience', 'customer')
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

    const bookings = (bookingRes.data || []).map(sanitizeBookingForCustomer);
    const upcomingTrips = bookings.filter(
      (b) => b.status !== 'cancelled' && b.status !== 'completed' && b.travel_start_date >= todayStr
    );

    return {
      success: true,
      data: {
        customer: {
          contactId,
          workspaceId,
          name: customerName,
          email: user.email,
          phone: contactRes.data?.phone || null,
          nationality: contactRes.data?.nationality || null,
        },
        workspaceName: wsRes.data?.name || 'Azraq Trips',
        businessPhone: wsRes.data?.business_phone || null,
        businessEmail: wsRes.data?.business_email || null,
        enquiries: (enqRes.data || []) as any,
        quotations: (quoteRes.data || []).map(sanitizeQuotationForCustomer),
        bookings,
        upcomingTrips,
        visas: (visaRes.data || []).map(sanitizeVisaForCustomer),
        invoices: (invRes.data || []).map(sanitizeInvoiceForCustomer),
        receipts: (recRes.data || []) as Receipt[],
        documents: (docRes.data || []) as BusinessDocument[],
        notifications: (notifRes.data || []) as ErpNotification[],
      },
    };
  } catch (err: any) {
    return {
      success: false,
      error: err.message || 'Unable to load customer portal account',
    };
  }
}

/**
 * Public or Authenticated Travel Enquiry & Quotation Request submission.
 * Links to existing Contact by email (no duplicate contact records!) or creates unified Contact,
 * creates enquiry record, notifies staff, and triggers 'enquiry_received' automation workflow!
 */
export async function submitTravelEnquiry(payload: {
  workspaceId?: string;
  service_type: EnquiryServiceType;
  destination: string;
  origin?: string;
  travel_start_date?: string;
  travel_end_date?: string;
  adults?: number;
  children?: number;
  estimated_budget?: number;
  currency?: string;
  customer_name: string;
  customer_email: string;
  customer_phone?: string;
  requirements?: string;
  request_quotation?: boolean;
}): Promise<{
  success: boolean;
  enquiryNumber?: string;
  enquiryId?: string;
  contactId?: string;
  error?: string;
}> {
  const name = payload.customer_name?.trim();
  const email = payload.customer_email?.trim().toLowerCase();
  const destination = payload.destination?.trim();

  if (!name) return { success: false, error: 'Your full name is required.' };
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { success: false, error: 'A valid email address is required.' };
  }
  if (!destination) {
    return { success: false, error: 'Destination country or city is required.' };
  }

  const enquiryNumber = `AZR-ENQ-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
  const nameParts = name.split(/\s+/);
  const firstName = nameParts[0] || 'Traveller';
  const lastName = nameParts.slice(1).join(' ');

  const testStore = getTestStore();
  if (testStore) {
    const wsId = payload.workspaceId || 'ws-test-default';
    const existingContacts = testStore.contacts.get(wsId) || [];
    let contact = existingContacts.find((c) => c.email.toLowerCase() === email);
    if (!contact) {
      contact = {
        id: crypto.randomUUID(),
        workspace_id: wsId,
        company_id: null,
        first_name: firstName,
        last_name: lastName,
        email,
        phone: payload.customer_phone?.trim() || null,
        job_title: null,
        lead_status: 'new',
        lifecycle_stage: 'lead',
        tags: [payload.service_type, payload.request_quotation ? 'quote-requested' : 'portal-enquiry'],
        is_archived: false,
        source: 'customer_portal',
        consent_status: 'opted_in',
        lead_score: 45,
        portal_enabled: true,
        preferred_currency: payload.currency || 'BDT',
        created_by: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      existingContacts.unshift(contact);
      testStore.contacts.set(wsId, existingContacts);
    }

    const enquiry: CustomerEnquiry = {
      id: crypto.randomUUID(),
      workspace_id: wsId,
      enquiry_number: enquiryNumber,
      contact_id: contact.id,
      deal_id: null,
      service_type: payload.service_type,
      destination,
      origin: payload.origin?.trim() || null,
      travel_start_date: payload.travel_start_date || null,
      travel_end_date: payload.travel_end_date || null,
      adults: Math.max(1, Number(payload.adults) || 1),
      children: Math.max(0, Number(payload.children) || 0),
      estimated_budget: payload.estimated_budget ? Number(payload.estimated_budget) : null,
      currency: payload.currency || 'BDT',
      customer_name: name,
      customer_email: email,
      customer_phone: payload.customer_phone?.trim() || null,
      requirements: payload.requirements?.trim() || null,
      status: 'new',
      source: payload.request_quotation ? 'portal_quote_request' : 'customer_portal',
      assigned_to: null,
      internal_notes: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const enqList = testStore.enquiries.get(wsId) || [];
    enqList.unshift(enquiry);
    testStore.enquiries.set(wsId, enqList);

    await createNotificationRecord({
      workspaceId: wsId,
      audience: 'internal',
      category: 'enquiry',
      title: `New ${payload.request_quotation ? 'Quotation Request' : 'Travel Enquiry'}: ${enquiryNumber}`,
      message: `${name} requested ${payload.service_type.replace('_', ' ')} for ${destination}.`,
      actionUrl: '/leads',
    });

    return {
      success: true,
      enquiryNumber,
      enquiryId: enquiry.id,
      contactId: contact.id,
    };
  }

  const db = createAdminClient() || (await createClient());
  if (!db) {
    return { success: false, error: 'Travel enquiry service is not configured yet.' };
  }

  // Resolve target workspace
  let targetWorkspaceId = payload.workspaceId?.trim();
  if (!targetWorkspaceId || targetWorkspaceId === 'ws-default') {
    const { data: firstWs } = await db
      .from('workspaces')
      .select('id')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();
    targetWorkspaceId = firstWs?.id;
  }

  if (!targetWorkspaceId) {
    return { success: false, error: 'No active Azraq Trips workspace found.' };
  }

  // Unified customer lookup by (workspace_id, email) — ZERO duplicate contacts!
  let contactId: string | null = null;
  const { data: existingContact } = await db
    .from('contacts')
    .select('id, tags')
    .eq('workspace_id', targetWorkspaceId)
    .eq('email', email)
    .maybeSingle();

  if (existingContact) {
    contactId = existingContact.id;
    const currentTags: string[] = Array.isArray(existingContact.tags) ? existingContact.tags : [];
    const nextTags = Array.from(
      new Set([...currentTags, payload.service_type, 'portal-enquiry'])
    );
    await db
      .from('contacts')
      .update({
        phone: payload.customer_phone?.trim() || undefined,
        tags: nextTags,
        portal_enabled: true,
        updated_at: new Date().toISOString(),
      })
      .eq('id', contactId);
  } else {
    const { data: createdContact } = await db
      .from('contacts')
      .insert({
        workspace_id: targetWorkspaceId,
        first_name: firstName,
        last_name: lastName,
        email,
        phone: payload.customer_phone?.trim() || null,
        lead_status: 'new',
        lifecycle_stage: 'lead',
        source: 'customer_portal',
        consent_status: 'opted_in',
        portal_enabled: true,
        preferred_currency: payload.currency || 'BDT',
        tags: [payload.service_type, payload.request_quotation ? 'quote-requested' : 'portal-enquiry'],
        lead_score: 45,
        lead_score_reasons: [
          { reason: 'Submitted travel enquiry via Azraq Trips Portal', points: 30 },
          ...(payload.customer_phone ? [{ reason: 'Phone number provided', points: 15 }] : []),
        ],
      })
      .select('id')
      .single();
    contactId = createdContact?.id || null;
  }

  const { data: enquiryRow, error: enqErr } = await db
    .from('customer_enquiries')
    .insert({
      workspace_id: targetWorkspaceId,
      enquiry_number: enquiryNumber,
      contact_id: contactId,
      service_type: payload.service_type,
      destination,
      origin: payload.origin?.trim() || null,
      travel_start_date: payload.travel_start_date || null,
      travel_end_date: payload.travel_end_date || null,
      adults: Math.max(1, Number(payload.adults) || 1),
      children: Math.max(0, Number(payload.children) || 0),
      estimated_budget: payload.estimated_budget ? Number(payload.estimated_budget) : null,
      currency: payload.currency || 'BDT',
      customer_name: name,
      customer_email: email,
      customer_phone: payload.customer_phone?.trim() || null,
      requirements: payload.requirements?.trim() || null,
      status: 'new',
      source: payload.request_quotation ? 'portal_quote_request' : 'customer_portal',
    })
    .select('id')
    .single();

  if (enqErr || !enquiryRow) {
    return { success: false, error: enqErr?.message || 'Failed to record travel enquiry.' };
  }

  if (contactId) {
    await db.from('activities').insert({
      workspace_id: targetWorkspaceId,
      contact_id: contactId,
      type: 'enquiry',
      title: `${payload.request_quotation ? 'Quotation Requested' : 'Travel Enquiry'} (${enquiryNumber})`,
      description: `Service: ${payload.service_type} | Destination: ${destination} | Guests: ${payload.adults || 1} adult(s), ${payload.children || 0} child(ren).`,
    });
  }

  await createNotificationRecord({
    workspaceId: targetWorkspaceId,
    audience: 'internal',
    category: 'enquiry',
    title: `New ${payload.request_quotation ? 'Quotation Request' : 'Enquiry'}: ${enquiryNumber}`,
    message: `${name} (${email}) inquired about ${payload.service_type.replace('_', ' ')} to ${destination}.`,
    actionUrl: '/leads',
  });

  // Trigger active workflows registered for enquiry_received
  try {
    const { dispatchCrmEventTriggers } = await import('@/lib/actions/automations');
    await dispatchCrmEventTriggers(targetWorkspaceId, 'enquiry_received', enquiryRow.id, {
      enquiryId: enquiryRow.id,
      enquiryNumber,
      contactId: contactId || undefined,
      email,
      customerName: name,
      destination,
      serviceType: payload.service_type,
    });
  } catch {
    // Do not block customer submission if automation runner encounters an error
  }

  try {
    revalidatePath('/dashboard');
    revalidatePath('/leads');
    revalidatePath('/portal/account');
  } catch {
    // Non-request context safe
  }

  return {
    success: true,
    enquiryNumber,
    enquiryId: enquiryRow.id,
    contactId: contactId || undefined,
  };
}

/**
 * Allows an authenticated portal customer to accept or decline a sent quotation belonging strictly to them.
 */
export async function respondToPortalQuotation(
  quotationId: string,
  decision: 'accepted' | 'rejected'
): Promise<{ success: boolean; error?: string }> {
  try {
    const portalSession = await getAuthorizedCustomerPortal();
    const { workspaceId, contactId, customerName } = portalSession;

    const testStore = getTestStore();
    if (testStore) {
      const list = testStore.quotations.get(workspaceId) || [];
      const quote = list.find((q) => q.id === quotationId);
      if (!quote || quote.contact_id !== contactId) {
        return { success: false, error: 'Forbidden: Quotation not found in your account' };
      }
      quote.status = decision;
      if (decision === 'accepted') quote.accepted_at = new Date().toISOString();
      quote.updated_at = new Date().toISOString();
      testStore.quotations.set(workspaceId, list);
      return { success: true };
    }

    const db = createAdminClient() || (await createClient());
    if (!db) return { success: false, error: 'Database unavailable' };

    const { data: quote } = await db
      .from('quotations')
      .select('id, quote_number, contact_id, status')
      .eq('workspace_id', workspaceId)
      .eq('id', quotationId)
      .maybeSingle();

    if (!quote || quote.contact_id !== contactId) {
      return { success: false, error: 'Forbidden: Quotation not found in your account' };
    }

    const { error } = await db
      .from('quotations')
      .update({
        status: decision,
        accepted_at: decision === 'accepted' ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      })
      .eq('workspace_id', workspaceId)
      .eq('contact_id', contactId)
      .eq('id', quotationId);

    if (error) return { success: false, error: error.message };

    await createNotificationRecord({
      workspaceId,
      audience: 'internal',
      category: 'quotation',
      title: `Quotation ${quote.quote_number} ${decision}`,
      message: `${customerName} ${decision} quotation ${quote.quote_number} from the Customer Portal.`,
      actionUrl: '/quotations',
    });

    try {
      revalidatePath('/portal/account');
      revalidatePath('/quotations');
    } catch {}
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Unauthorized' };
  }
}

/**
 * Allows an authenticated portal customer to upload a document (e.g., passport scan, photo, bank statement)
 * strictly linked to their own contactId with visibility = 'customer'.
 */
export async function uploadCustomerPortalDocument(payload: {
  title: string;
  category: BusinessDocument['category'];
  fileName: string;
  fileUrl: string;
  visaApplicationId?: string | null;
  bookingId?: string | null;
  notes?: string;
}): Promise<{ success: boolean; document?: BusinessDocument; error?: string }> {
  try {
    const portalSession = await getAuthorizedCustomerPortal();
    const { workspaceId, contactId, customerName, user } = portalSession;

    if (!payload.title?.trim() || !payload.fileName?.trim() || !payload.fileUrl?.trim()) {
      return { success: false, error: 'Document title and file link are required.' };
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(payload.fileUrl.trim());
    } catch {
      return { success: false, error: 'Document URL must be a valid https:// or http:// URL.' };
    }
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      return { success: false, error: 'Security violation: Only http:// and https:// document links are allowed.' };
    }

    const doc: BusinessDocument = {
      id: crypto.randomUUID(),
      workspace_id: workspaceId,
      contact_id: contactId,
      booking_id: payload.bookingId || null,
      visa_application_id: payload.visaApplicationId || null,
      invoice_id: null,
      supplier_id: null,
      title: payload.title.trim(),
      category: payload.category || 'general',
      file_name: payload.fileName.trim(),
      file_url: payload.fileUrl.trim(),
      mime_type: null,
      file_size_bytes: null,
      visibility: 'customer',
      uploaded_by_portal: true,
      uploaded_by: user.id,
      notes: payload.notes?.trim() || null,
      created_at: new Date().toISOString(),
    };

    const testStore = getTestStore();
    if (testStore) {
      if (payload.visaApplicationId) {
        const visa = (testStore.visas.get(workspaceId) || []).find(
          (v) => v.id === payload.visaApplicationId
        );
        if (!visa || visa.contact_id !== contactId) {
          return { success: false, error: 'Forbidden: Invalid visa application reference' };
        }
      }
      const docs = testStore.documents.get(workspaceId) || [];
      docs.unshift(doc);
      testStore.documents.set(workspaceId, docs);
      return { success: true, document: doc };
    }

    const db = createAdminClient() || (await createClient());
    if (!db) return { success: false, error: 'Database unavailable' };

    if (payload.visaApplicationId) {
      const { data: visaOwner } = await db
        .from('visa_applications')
        .select('contact_id')
        .eq('workspace_id', workspaceId)
        .eq('id', payload.visaApplicationId)
        .maybeSingle();
      if (!visaOwner || visaOwner.contact_id !== contactId) {
        return { success: false, error: 'Forbidden: Invalid visa application reference' };
      }
    }

    const { data, error } = await db
      .from('business_documents')
      .insert({
        workspace_id: workspaceId,
        contact_id: contactId,
        booking_id: payload.bookingId || null,
        visa_application_id: payload.visaApplicationId || null,
        title: doc.title,
        category: doc.category,
        file_name: doc.file_name,
        file_url: doc.file_url,
        visibility: 'customer',
        uploaded_by_portal: true,
        uploaded_by: user.id,
        notes: doc.notes,
      })
      .select('*')
      .single();

    if (error || !data) {
      return { success: false, error: error?.message || 'Document upload failed' };
    }

    await createNotificationRecord({
      workspaceId,
      audience: 'internal',
      category: payload.visaApplicationId ? 'visa' : 'booking',
      title: `Customer Document Uploaded: ${doc.title}`,
      message: `${customerName} uploaded ${doc.file_name} (${doc.category}).`,
      actionUrl: payload.visaApplicationId ? '/visas' : `/customers/${contactId}`,
    });

    try {
      revalidatePath('/portal/account');
      revalidatePath('/visas');
    } catch {}

    return { success: true, document: data as BusinessDocument };
  } catch (err: any) {
    return { success: false, error: err.message || 'Unauthorized' };
  }
}

/**
 * Allows an authenticated portal customer to send a direct support/service message to Azraq Trips.
 */
export async function sendCustomerPortalMessage(payload: {
  subject: string;
  message: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const portalSession = await getAuthorizedCustomerPortal();
    const { workspaceId, contactId, customerName } = portalSession;

    if (!payload.subject?.trim() || !payload.message?.trim()) {
      return { success: false, error: 'Subject and message are required.' };
    }

    const testStore = getTestStore();
    if (testStore) {
      const activities = testStore.activities.get(workspaceId) || [];
      activities.unshift({
        id: crypto.randomUUID(),
        workspace_id: workspaceId,
        contact_id: contactId,
        company_id: null,
        deal_id: null,
        type: 'portal_message',
        title: `Customer Message: ${payload.subject.trim()}`,
        description: payload.message.trim(),
        user_id: portalSession.user.id,
        created_at: new Date().toISOString(),
      });
      testStore.activities.set(workspaceId, activities);
    } else {
      const db = createAdminClient() || (await createClient());
      if (!db) return { success: false, error: 'Database unavailable' };
      if (payload.subject.trim().length > 150 || payload.message.trim().length > 4000) return {success:false,error:'Message too long'};
      await receive(workspaceId,{channel:'Portal',peer:contactId,name:customerName,
        text:payload.subject.trim()+' · '+payload.message.trim(),key:crypto.randomUUID()});
      await db.from('activities').insert({
        workspace_id: workspaceId,
        contact_id: contactId,
        type: 'portal_message',
        title: `Customer Message: ${payload.subject.trim()}`,
        description: payload.message.trim(),
        is_customer_visible: true,
      });
    }

    await createNotificationRecord({
      workspaceId,
      audience: 'internal',
      category: 'enquiry',
      title: `Message from ${customerName}: ${payload.subject.trim()}`,
      message: payload.message.trim().slice(0, 180),
      actionUrl: '/automations/chat',
    });

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Unable to send message' };
  }
}
