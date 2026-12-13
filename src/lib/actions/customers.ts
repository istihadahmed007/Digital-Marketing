'use server';

import { createClient } from '@/lib/supabase/server';
import {
  getAuthorizedWorkspace,
  recordSecurityAuditLog,
} from '@/lib/security/auth-context';
import { getTestStore } from '@/lib/security/test-mock-store';
import { calculateLeadScore } from '@/lib/crm/scoring';
import { Contact, Activity, Task, Deal, WorkspaceMember } from '@/lib/types/crm';
import {
  CustomerEnquiry,
  CustomerSegment,
  Quotation,
  TravelBooking,
  VisaApplication,
  Invoice,
  Payment,
  Receipt,
  BusinessDocument,
} from '@/lib/types/erp';
import { createNotificationRecord } from '@/lib/actions/notifications';
import { isFakeDemoContact } from '@/lib/erp/demo-filter';
import { revalidatePath } from 'next/cache';
import crypto from 'crypto';

function normalizePhone(phone?: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export interface DuplicateCandidate {
  existingContact: Contact;
  matchReasons: Array<'email' | 'phone' | 'passport_number'>;
}

/**
 * Checks for duplicate customer records by email, normalized phone digits, or passport number
 * before creating a new customer so the single authoritative contacts table stays duplicate-free.
 */
export async function detectDuplicateCustomers(
  workspaceId: string,
  candidate: {
    email?: string | null;
    phone?: string | null;
    passport_number?: string | null;
    excludeContactId?: string;
  }
): Promise<DuplicateCandidate[]> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'customers:read',
  });

  const cleanEmail = candidate.email?.trim().toLowerCase() || '';
  const cleanPhone = normalizePhone(candidate.phone);
  const cleanPassport = candidate.passport_number?.trim().toUpperCase() || '';

  if (!cleanEmail && !cleanPhone && !cleanPassport) return [];

  let allContacts: Contact[] = [];
  const testStore = getTestStore();
  if (testStore) {
    allContacts = (testStore.contacts.get(session.workspaceId) || []).filter(
      (c) => !c.is_archived
    );
  } else {
    const supabase = await createClient();
    if (!supabase) return [];
    const { data } = await supabase
      .from('contacts')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('is_archived', false);
    allContacts = (data || []) as Contact[];
  }

  const matches: DuplicateCandidate[] = [];
  for (const existing of allContacts) {
    if (candidate.excludeContactId && existing.id === candidate.excludeContactId) {
      continue;
    }
    const reasons: Array<'email' | 'phone' | 'passport_number'> = [];
    if (cleanEmail && existing.email?.toLowerCase() === cleanEmail) {
      reasons.push('email');
    }
    if (cleanPhone && normalizePhone(existing.phone) === cleanPhone) {
      reasons.push('phone');
    }
    if (
      cleanPassport &&
      existing.passport_number &&
      existing.passport_number.trim().toUpperCase() === cleanPassport
    ) {
      reasons.push('passport_number');
    }
    if (reasons.length > 0) {
      matches.push({ existingContact: existing, matchReasons: reasons });
    }
  }

  return matches;
}

export interface GetUnifiedCustomersOptions {
  search?: string;
  segment?: CustomerSegment | 'all';
  lifecycleStage?: string;
  leadStatus?: string;
  assignedTo?: string;
  followupFilter?: 'all' | 'due_today' | 'overdue' | 'scheduled';
  sortBy?: 'created_at' | 'lead_score' | 'first_name' | 'next_followup_at';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
  includeArchived?: boolean;
}

export async function getUnifiedCustomers(
  workspaceId: string,
  options?: GetUnifiedCustomersOptions
): Promise<{
  customers: Contact[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'customers:read',
  });

  const page = Math.max(1, options?.page || 1);
  const pageSize = Math.max(1, Math.min(100, options?.pageSize || 25));
  const sortBy = options?.sortBy || 'created_at';
  const ascending = options?.sortOrder === 'asc';
  const nowIso = new Date().toISOString();
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  const endOfTodayIso = endOfToday.toISOString();

  const testStore = getTestStore();
  if (testStore) {
    let list = [...(testStore.contacts.get(session.workspaceId) || [])].filter(
      (c) => !isFakeDemoContact(c)
    );
    if (!options?.includeArchived) {
      list = list.filter((c) => !c.is_archived);
    }
    if (options?.segment && options.segment !== 'all') {
      list = list.filter((c) => (c.customer_segment || 'individual') === options.segment);
    }
    if (options?.lifecycleStage && options.lifecycleStage !== 'all') {
      list = list.filter((c) => c.lifecycle_stage === options.lifecycleStage);
    }
    if (options?.leadStatus && options.leadStatus !== 'all') {
      list = list.filter((c) => c.lead_status === options.leadStatus);
    }
    if (options?.assignedTo && options.assignedTo !== 'all') {
      list = list.filter((c) => c.owner_id === options.assignedTo);
    }
    if (options?.followupFilter === 'overdue') {
      list = list.filter((c) => c.next_followup_at && c.next_followup_at < nowIso);
    } else if (options?.followupFilter === 'due_today') {
      list = list.filter((c) => c.next_followup_at && c.next_followup_at <= endOfTodayIso);
    } else if (options?.followupFilter === 'scheduled') {
      list = list.filter((c) => Boolean(c.next_followup_at));
    }
    if (options?.search?.trim()) {
      const q = options.search.trim().toLowerCase();
      list = list.filter(
        (c) =>
          `${c.first_name} ${c.last_name}`.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          (c.phone || '').toLowerCase().includes(q) ||
          (c.passport_number || '').toLowerCase().includes(q)
      );
    }
    list.sort((a: any, b: any) => {
      const va = a[sortBy] ?? '';
      const vb = b[sortBy] ?? '';
      if (va < vb) return ascending ? -1 : 1;
      if (va > vb) return ascending ? 1 : -1;
      return 0;
    });
    const totalCount = list.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const sliced = list.slice((page - 1) * pageSize, page * pageSize);
    return { customers: sliced, totalCount, page, pageSize, totalPages };
  }

  const supabase = await createClient();
  if (!supabase) {
    return { customers: [], totalCount: 0, page, pageSize, totalPages: 0 };
  }

  let query = supabase
    .from('contacts')
    .select('*, company:companies(*)', { count: 'exact' })
    .eq('workspace_id', session.workspaceId);

  if (!options?.includeArchived) {
    query = query.eq('is_archived', false);
  }
  if (options?.segment && options.segment !== 'all') {
    query = query.eq('customer_segment', options.segment);
  }
  if (options?.lifecycleStage && options.lifecycleStage !== 'all') {
    query = query.eq('lifecycle_stage', options.lifecycleStage);
  }
  if (options?.leadStatus && options.leadStatus !== 'all') {
    query = query.eq('lead_status', options.leadStatus);
  }
  if (options?.assignedTo && options.assignedTo !== 'all') {
    query = query.eq('owner_id', options.assignedTo);
  }
  if (options?.followupFilter === 'overdue') {
    query = query.not('next_followup_at', 'is', null).lt('next_followup_at', nowIso);
  } else if (options?.followupFilter === 'due_today') {
    query = query.not('next_followup_at', 'is', null).lte('next_followup_at', endOfTodayIso);
  } else if (options?.followupFilter === 'scheduled') {
    query = query.not('next_followup_at', 'is', null);
  }

  if (options?.search?.trim()) {
    const term = `%${options.search.trim()}%`;
    query = query.or(
      `first_name.ilike.${term},last_name.ilike.${term},email.ilike.${term},phone.ilike.${term},passport_number.ilike.${term}`
    );
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const { data, count, error } = await query
    .order(sortBy, { ascending })
    .range(from, to);

  if (error || !data) {
    return { customers: [], totalCount: 0, page, pageSize, totalPages: 0 };
  }

  const genuineCustomers = (data as Contact[]).filter((c) => !isFakeDemoContact(c));
  const totalCount = count || genuineCustomers.length;
  return {
    customers: genuineCustomers,
    totalCount,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
  };
}

export async function createOrUpdateUnifiedCustomer(
  workspaceId: string,
  payload: {
    id?: string;
    first_name: string;
    last_name?: string;
    email: string;
    phone?: string;
    passport_number?: string;
    passport_expiry?: string;
    nationality?: string;
    date_of_birth?: string;
    address?: string;
    city?: string;
    country?: string;
    preferred_currency?: string;
    customer_segment?: CustomerSegment;
    lead_status?: Contact['lead_status'];
    lifecycle_stage?: Contact['lifecycle_stage'];
    consent_status?: Contact['consent_status'];
    owner_id?: string | null;
    next_followup_at?: string | null;
    portal_enabled?: boolean;
    tags?: string[];
    allowDuplicateOverride?: boolean;
  }
): Promise<{
  success: boolean;
  customer?: Contact;
  duplicates?: DuplicateCandidate[];
  error?: string;
}> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'customers:write',
    });

    const firstName = payload.first_name?.trim();
    const email = payload.email?.trim().toLowerCase();
    if (!firstName) return { success: false, error: 'First name is required.' };
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { success: false, error: 'A valid email address is required.' };
    }

    // Duplicate detection guard
    if (!payload.allowDuplicateOverride) {
      const duplicates = await detectDuplicateCustomers(session.workspaceId, {
        email,
        phone: payload.phone,
        passport_number: payload.passport_number,
        excludeContactId: payload.id,
      });
      if (duplicates.length > 0) {
        return {
          success: false,
          duplicates,
          error: `Potential duplicate customer detected (${duplicates[0].matchReasons.join(', ')} matches ${duplicates[0].existingContact.first_name} ${duplicates[0].existingContact.last_name}). Review existing profile or confirm override.`,
        };
      }
    }

    const { score, reasons } = calculateLeadScore({
      first_name: firstName,
      last_name: payload.last_name?.trim() || '',
      phone: payload.phone || null,
      lifecycle_stage: payload.lifecycle_stage || 'customer',
      source: 'direct',
      consent_status: payload.consent_status || 'opted_in',
    });

    const testStore = getTestStore();
    if (testStore) {
      const list = testStore.contacts.get(session.workspaceId) || [];
      if (payload.id) {
        const idx = list.findIndex((c) => c.id === payload.id);
        if (idx === -1) return { success: false, error: 'Customer not found' };
        const updated: Contact = {
          ...list[idx],
          first_name: firstName,
          last_name: payload.last_name?.trim() ?? list[idx].last_name,
          email,
          phone: payload.phone?.trim() || null,
          passport_number: payload.passport_number?.trim().toUpperCase() || null,
          passport_expiry: payload.passport_expiry || null,
          nationality: payload.nationality?.trim() || null,
          date_of_birth: payload.date_of_birth || null,
          address: payload.address?.trim() || null,
          city: payload.city?.trim() || null,
          country: payload.country?.trim() || 'Bangladesh',
          preferred_currency: payload.preferred_currency || 'BDT',
          customer_segment: payload.customer_segment || list[idx].customer_segment || 'individual',
          lead_status: payload.lead_status || list[idx].lead_status,
          lifecycle_stage: payload.lifecycle_stage || list[idx].lifecycle_stage,
          consent_status: payload.consent_status || list[idx].consent_status,
          owner_id: payload.owner_id !== undefined ? payload.owner_id : list[idx].owner_id,
          next_followup_at:
            payload.next_followup_at !== undefined
              ? payload.next_followup_at
              : list[idx].next_followup_at,
          portal_enabled:
            payload.portal_enabled !== undefined
              ? payload.portal_enabled
              : list[idx].portal_enabled,
          tags: payload.tags || list[idx].tags,
          lead_score: score,
          lead_score_reasons: reasons,
          updated_at: new Date().toISOString(),
        };
        list[idx] = updated;
        testStore.contacts.set(session.workspaceId, list);
        return { success: true, customer: updated };
      }

      const created: Contact = {
        id: crypto.randomUUID(),
        workspace_id: session.workspaceId,
        company_id: null,
        customer_code: `CUST-${Math.floor(10000 + Math.random() * 90000)}`,
        first_name: firstName,
        last_name: payload.last_name?.trim() || '',
        email,
        phone: payload.phone?.trim() || null,
        job_title: null,
        passport_number: payload.passport_number?.trim().toUpperCase() || null,
        passport_expiry: payload.passport_expiry || null,
        nationality: payload.nationality?.trim() || 'Bangladeshi',
        date_of_birth: payload.date_of_birth || null,
        address: payload.address?.trim() || null,
        city: payload.city?.trim() || null,
        country: payload.country?.trim() || 'Bangladesh',
        preferred_currency: payload.preferred_currency || 'BDT',
        customer_segment: payload.customer_segment || 'individual',
        lead_status: payload.lead_status || 'new',
        lifecycle_stage: payload.lifecycle_stage || 'customer',
        consent_status: payload.consent_status || 'opted_in',
        owner_id: payload.owner_id || session.user.id,
        next_followup_at: payload.next_followup_at || null,
        portal_enabled: payload.portal_enabled ?? true,
        tags: payload.tags || [],
        is_archived: false,
        lead_score: score,
        lead_score_reasons: reasons,
        created_by: session.user.id,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      list.unshift(created);
      testStore.contacts.set(session.workspaceId, list);
      return { success: true, customer: created };
    }

    const supabase = await createClient();
    if (!supabase) return { success: false, error: 'Database unconfigured' };

    const recordPayload: Record<string, any> = {
      first_name: firstName,
      last_name: payload.last_name?.trim() || '',
      email,
      phone: payload.phone?.trim() || null,
      passport_number: payload.passport_number?.trim().toUpperCase() || null,
      passport_expiry: payload.passport_expiry || null,
      nationality: payload.nationality?.trim() || 'Bangladeshi',
      date_of_birth: payload.date_of_birth || null,
      address: payload.address?.trim() || null,
      city: payload.city?.trim() || null,
      country: payload.country?.trim() || 'Bangladesh',
      preferred_currency: payload.preferred_currency || 'BDT',
      customer_segment: payload.customer_segment || 'individual',
      lead_status: payload.lead_status || 'new',
      lifecycle_stage: payload.lifecycle_stage || 'customer',
      consent_status: payload.consent_status || 'opted_in',
      owner_id: payload.owner_id || null,
      next_followup_at: payload.next_followup_at || null,
      portal_enabled: payload.portal_enabled ?? true,
      tags: payload.tags || [],
      lead_score: score,
      lead_score_reasons: reasons,
      updated_at: new Date().toISOString(),
    };

    let saved: any;
    if (payload.id) {
      const { data, error } = await supabase
        .from('contacts')
        .update(recordPayload)
        .eq('workspace_id', session.workspaceId)
        .eq('id', payload.id)
        .select('*')
        .single();
      if (error || !data) return { success: false, error: error?.message || 'Update failed' };
      saved = data;
    } else {
      const { data, error } = await supabase
        .from('contacts')
        .insert({
          ...recordPayload,
          workspace_id: session.workspaceId,
          customer_code: `CUST-${Math.floor(10000 + Math.random() * 90000)}`,
          source: 'direct',
          created_by: session.user.id,
        })
        .select('*')
        .single();
      if (error || !data) return { success: false, error: error?.message || 'Creation failed' };
      saved = data;

      await supabase.from('activities').insert({
        workspace_id: session.workspaceId,
        contact_id: saved.id,
        type: 'note',
        title: 'Customer profile created',
        description: `${saved.first_name} ${saved.last_name} (${saved.email}) added to Azraq Trips CRM.`,
        user_id: session.user.id,
      });

      try {
        const { dispatchCrmEventTriggers } = await import('@/lib/actions/automations');
        await dispatchCrmEventTriggers(session.workspaceId, 'contact_created', saved.id, {
          contactId: saved.id,
          contact: saved,
        });
      } catch {}
    }

    // Create automatic follow-up task if next_followup_at was set
    if (payload.next_followup_at) {
      await supabase.from('tasks').insert({
        workspace_id: session.workspaceId,
        contact_id: saved.id,
        title: `Follow up with ${saved.first_name} ${saved.last_name}`.trim(),
        due_date: payload.next_followup_at,
        priority: 'high',
        status: 'pending',
        assigned_to: payload.owner_id || session.user.id,
        created_by: session.user.id,
      });
    }

    await recordSecurityAuditLog({
      workspaceId: session.workspaceId,
      actorUserId: session.user.id,
      actorRole: session.role,
      action: payload.id ? 'customer.updated' : 'customer.created',
      entityType: 'contact',
      entityId: saved.id,
      summary: `${payload.id ? 'Updated' : 'Created'} customer ${saved.first_name} ${saved.last_name}`,
    });

    try {
      revalidatePath('/customers');
      revalidatePath(`/customers/${saved.id}`);
      revalidatePath('/leads');
      revalidatePath('/contacts');
      revalidatePath('/dashboard');
    } catch {}

    return { success: true, customer: saved as Contact };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}

export interface UnifiedCustomer360Profile {
  customer: Contact;
  enquiries: CustomerEnquiry[];
  deals: Deal[];
  quotations: Quotation[];
  bookings: TravelBooking[];
  visas: VisaApplication[];
  invoices: Invoice[];
  payments: Payment[];
  receipts: Receipt[];
  tasks: Task[];
  activities: Activity[];
  documents: BusinessDocument[];
  teamMembers: WorkspaceMember[];
}

export async function getUnifiedCustomer360(
  workspaceId: string,
  contactId: string
): Promise<UnifiedCustomer360Profile | null> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'customers:read',
  });

  const testStore = getTestStore();
  if (testStore) {
    const customer = (testStore.contacts.get(session.workspaceId) || []).find(
      (c) => c.id === contactId
    );
    if (!customer) return null;
    return {
      customer,
      enquiries: (testStore.enquiries.get(session.workspaceId) || []).filter(
        (e) => e.contact_id === contactId
      ),
      deals: (testStore.deals.get(session.workspaceId) || []).filter(
        (d) => d.contact_id === contactId
      ),
      quotations: (testStore.quotations.get(session.workspaceId) || []).filter(
        (q) => q.contact_id === contactId
      ),
      bookings: (testStore.bookings.get(session.workspaceId) || []).filter(
        (b) => b.contact_id === contactId
      ),
      visas: (testStore.visas.get(session.workspaceId) || []).filter(
        (v) => v.contact_id === contactId
      ),
      invoices: (testStore.invoices.get(session.workspaceId) || []).filter(
        (i) => i.contact_id === contactId
      ),
      payments: (testStore.payments.get(session.workspaceId) || []).filter(
        (p) => p.contact_id === contactId
      ),
      receipts: (testStore.receipts.get(session.workspaceId) || []).filter(
        (r) => r.contact_id === contactId
      ),
      tasks: (testStore.tasks.get(session.workspaceId) || []).filter(
        (t) => t.contact_id === contactId
      ),
      activities: (testStore.activities.get(session.workspaceId) || []).filter(
        (a) => a.contact_id === contactId
      ),
      documents: (testStore.documents.get(session.workspaceId) || []).filter(
        (d) => d.contact_id === contactId
      ),
      teamMembers: [],
    };
  }

  const supabase = await createClient();
  if (!supabase) return null;

  const { data: customer } = await supabase
    .from('contacts')
    .select('*, company:companies(*)')
    .eq('workspace_id', session.workspaceId)
    .eq('id', contactId)
    .maybeSingle();

  if (!customer) return null;

  const [
    enqRes,
    dealsRes,
    quotesRes,
    bookingsRes,
    visasRes,
    invoicesRes,
    paymentsRes,
    receiptsRes,
    tasksRes,
    activitiesRes,
    docsRes,
    membersRes,
  ] = await Promise.all([
    supabase
      .from('customer_enquiries')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('contact_id', contactId)
      .order('created_at', { ascending: false }),
    supabase
      .from('deals')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('contact_id', contactId)
      .order('created_at', { ascending: false }),
    supabase
      .from('quotations')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('contact_id', contactId)
      .order('created_at', { ascending: false }),
    supabase
      .from('travel_bookings')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('contact_id', contactId)
      .order('travel_start_date', { ascending: false }),
    supabase
      .from('visa_applications')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('contact_id', contactId)
      .order('created_at', { ascending: false }),
    supabase
      .from('invoices')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('contact_id', contactId)
      .order('issue_date', { ascending: false }),
    supabase
      .from('payments')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('contact_id', contactId)
      .order('payment_date', { ascending: false }),
    supabase
      .from('receipts')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('contact_id', contactId)
      .order('issued_at', { ascending: false }),
    supabase
      .from('tasks')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('contact_id', contactId)
      .order('due_date', { ascending: true }),
    supabase
      .from('activities')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('contact_id', contactId)
      .order('created_at', { ascending: false }),
    supabase
      .from('business_documents')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('contact_id', contactId)
      .order('created_at', { ascending: false }),
    supabase
      .from('workspace_members')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .neq('role', 'customer'),
  ]);

  return {
    customer: customer as Contact,
    enquiries: (enqRes.data || []) as CustomerEnquiry[],
    deals: (dealsRes.data || []) as Deal[],
    quotations: (quotesRes.data || []) as Quotation[],
    bookings: (bookingsRes.data || []) as TravelBooking[],
    visas: (visasRes.data || []) as VisaApplication[],
    invoices: (invoicesRes.data || []) as Invoice[],
    payments: (paymentsRes.data || []) as Payment[],
    receipts: (receiptsRes.data || []) as Receipt[],
    tasks: (tasksRes.data || []) as Task[],
    activities: (activitiesRes.data || []) as Activity[],
    documents: (docsRes.data || []) as BusinessDocument[],
    teamMembers: (membersRes.data || []) as WorkspaceMember[],
  };
}

/**
 * Adds a staff attachment/document to a customer, booking, visa, invoice, or supplier
 * with explicit visibility ('internal' vs 'customer').
 */
export async function addBusinessDocument(
  workspaceId: string,
  payload: {
    contact_id?: string | null;
    booking_id?: string | null;
    visa_application_id?: string | null;
    invoice_id?: string | null;
    supplier_id?: string | null;
    title: string;
    category: BusinessDocument['category'];
    file_name: string;
    file_url: string;
    visibility: 'internal' | 'customer';
    notes?: string;
  }
): Promise<{ success: boolean; document?: BusinessDocument; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'documents:write',
    });

    if (!payload.title?.trim() || !payload.file_url?.trim()) {
      return { success: false, error: 'Document title and URL are required.' };
    }

    const doc: BusinessDocument = {
      id: crypto.randomUUID(),
      workspace_id: session.workspaceId,
      contact_id: payload.contact_id || null,
      booking_id: payload.booking_id || null,
      visa_application_id: payload.visa_application_id || null,
      invoice_id: payload.invoice_id || null,
      supplier_id: payload.supplier_id || null,
      title: payload.title.trim(),
      category: payload.category || 'general',
      file_name: payload.file_name?.trim() || 'document.pdf',
      file_url: payload.file_url.trim(),
      mime_type: null,
      file_size_bytes: null,
      visibility: payload.visibility,
      uploaded_by_portal: false,
      uploaded_by: session.user.id,
      notes: payload.notes?.trim() || null,
      created_at: new Date().toISOString(),
    };

    const testStore = getTestStore();
    if (testStore) {
      const list = testStore.documents.get(session.workspaceId) || [];
      list.unshift(doc);
      testStore.documents.set(session.workspaceId, list);
    } else {
      const supabase = await createClient();
      if (!supabase) return { success: false, error: 'Database unconfigured' };
      const { data, error } = await supabase
        .from('business_documents')
        .insert({
          workspace_id: doc.workspace_id,
          contact_id: doc.contact_id,
          booking_id: doc.booking_id,
          visa_application_id: doc.visa_application_id,
          invoice_id: doc.invoice_id,
          supplier_id: doc.supplier_id,
          title: doc.title,
          category: doc.category,
          file_name: doc.file_name,
          file_url: doc.file_url,
          visibility: doc.visibility,
          uploaded_by_portal: false,
          uploaded_by: session.user.id,
          notes: doc.notes,
        })
        .select('*')
        .single();
      if (error || !data) return { success: false, error: error?.message || 'Failed to save document' };
      Object.assign(doc, data);
    }

    if (doc.visibility === 'customer' && doc.contact_id) {
      await createNotificationRecord({
        workspaceId: session.workspaceId,
        audience: 'customer',
        contactId: doc.contact_id,
        category: doc.visa_application_id ? 'visa' : 'booking',
        title: `New Travel Document Ready: ${doc.title}`,
        message: `${doc.file_name} is now available for download in your Customer Portal.`,
        actionUrl: '/portal/account?tab=documents',
      });
    }

    try {
      if (doc.contact_id) revalidatePath(`/customers/${doc.contact_id}`);
      revalidatePath('/bookings');
      revalidatePath('/visas');
    } catch {}

    return { success: true, document: doc };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}

/**
 * Lists customer enquiries for the Leads & CRM workspace, with assignment & status management.
 */
export async function getCustomerEnquiries(
  workspaceId: string,
  options?: { status?: string; search?: string }
): Promise<CustomerEnquiry[]> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'crm:read',
  });

  const testStore = getTestStore();
  if (testStore) {
    let list = [...(testStore.enquiries.get(session.workspaceId) || [])];
    if (options?.status && options.status !== 'all') {
      list = list.filter((e) => e.status === options.status);
    }
    if (options?.search?.trim()) {
      const q = options.search.trim().toLowerCase();
      list = list.filter(
        (e) =>
          e.customer_name.toLowerCase().includes(q) ||
          e.destination.toLowerCase().includes(q) ||
          e.enquiry_number.toLowerCase().includes(q)
      );
    }
    return list;
  }

  const supabase = await createClient();
  if (!supabase) return [];

  let query = supabase
    .from('customer_enquiries')
    .select('*')
    .eq('workspace_id', session.workspaceId);

  if (options?.status && options.status !== 'all') {
    query = query.eq('status', options.status);
  }
  if (options?.search?.trim()) {
    const term = `%${options.search.trim()}%`;
    query = query.or(
      `customer_name.ilike.${term},customer_email.ilike.${term},destination.ilike.${term},enquiry_number.ilike.${term}`
    );
  }

  const { data } = await query.order('created_at', { ascending: false });
  return (data || []) as CustomerEnquiry[];
}

export async function assignAndUpdateEnquiry(
  workspaceId: string,
  enquiryId: string,
  updates: {
    status?: CustomerEnquiry['status'];
    assigned_to?: string | null;
    internal_notes?: string;
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'crm:write',
    });

    const testStore = getTestStore();
    if (testStore) {
      const list = testStore.enquiries.get(session.workspaceId) || [];
      const item = list.find((e) => e.id === enquiryId);
      if (!item) return { success: false, error: 'Enquiry not found' };
      if (updates.status) item.status = updates.status;
      if (updates.assigned_to !== undefined) item.assigned_to = updates.assigned_to;
      if (updates.internal_notes !== undefined) item.internal_notes = updates.internal_notes;
      item.updated_at = new Date().toISOString();
      testStore.enquiries.set(session.workspaceId, list);
      return { success: true };
    }

    const supabase = await createClient();
    if (!supabase) return { success: false, error: 'Database unconfigured' };

    const { error } = await supabase
      .from('customer_enquiries')
      .update({
        ...(updates.status ? { status: updates.status } : {}),
        ...(updates.assigned_to !== undefined ? { assigned_to: updates.assigned_to } : {}),
        ...(updates.internal_notes !== undefined ? { internal_notes: updates.internal_notes } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('workspace_id', session.workspaceId)
      .eq('id', enquiryId);

    if (error) return { success: false, error: error.message };

    if (updates.assigned_to) {
      await createNotificationRecord({
        workspaceId: session.workspaceId,
        audience: 'internal',
        recipientUserId: updates.assigned_to,
        category: 'enquiry',
        title: 'Travel Enquiry Assigned to You',
        message: 'A travel enquiry has been assigned to you in Leads & CRM.',
        actionUrl: '/leads',
      });
    }

    try {
      revalidatePath('/leads');
    } catch {}
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}
