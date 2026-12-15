import crypto from 'crypto';
import { getTestStore } from '@/lib/security/test-mock-store';
import { executeWorkflowGraph } from '@/lib/automations/execution-engine';
import { createNotificationRecord } from '@/lib/actions/notifications';
import { DEFAULT_VISA_CHECKLIST } from '@/lib/erp/visa-defaults';
import { EnquiryServiceType, VisaCategory } from '@/lib/types/erp';
import { WorkflowGraph } from '@/lib/types/automation-flow';
import {
  IntegrationConnection,
  IntegrationEvent,
  IntegrationResource,
  NormalizedIntegrationEvent,
} from '@/lib/types/nexusconnect';
import { normalizeIntegrationEvent } from './event-normalizer';
import { enqueueIntegrationJob } from './job-processor';

function isTestMode(supabase?: any): boolean {
  return !supabase && process.env.NODE_ENV === 'test';
}

function requireTestStore() {
  const store = getTestStore();
  if (!store) {
    throw new Error('Test mock store is unavailable outside test mode.');
  }
  return store;
}

export interface DispatchEventResult {
  success: boolean;
  deduplicated: boolean;
  event?: IntegrationEvent;
  crmContactId?: string | null;
  enquiryId?: string | null;
  visaApplicationId?: string | null;
  notificationId?: string | null;
  triggeredWorkflows: number;
  enqueuedJobs: number;
  error?: string;
}

const VALID_SERVICE_TYPES = new Set<EnquiryServiceType>([
  'flight',
  'hotel',
  'tour_package',
  'visa',
  'umrah',
  'corporate',
  'custom',
]);

const VALID_VISA_CATEGORIES = new Set<VisaCategory>([
  'tourist',
  'business',
  'student',
  'work',
  'medical',
  'transit',
  'umrah_hajj',
  'family',
]);

function normalizeServiceType(raw?: string): EnquiryServiceType {
  const lower = (raw || '').trim().toLowerCase() as EnquiryServiceType;
  if (VALID_SERVICE_TYPES.has(lower)) return lower;
  if (lower.includes('visa')) return 'visa';
  if (lower.includes('umrah') || lower.includes('hajj')) return 'umrah';
  if (lower.includes('flight') || lower.includes('air')) return 'flight';
  if (lower.includes('hotel')) return 'hotel';
  if (lower.includes('tour') || lower.includes('package')) return 'tour_package';
  return 'custom';
}

function normalizeVisaCategory(raw?: string): VisaCategory {
  const lower = (raw || '').trim().toLowerCase() as VisaCategory;
  if (VALID_VISA_CATEGORIES.has(lower)) return lower;
  if (lower.includes('umrah') || lower.includes('hajj')) return 'umrah_hajj';
  if (lower.includes('business')) return 'business';
  if (lower.includes('student') || lower.includes('study')) return 'student';
  if (lower.includes('work') || lower.includes('employment')) return 'work';
  if (lower.includes('medical')) return 'medical';
  if (lower.includes('transit')) return 'transit';
  if (lower.includes('family')) return 'family';
  return 'tourist';
}

/**
 * Normalizes, deduplicates (via workspace + idempotencyKey), persists an integration event,
 * optionally syncs lead contact data to CRM, dispatches matching automation workflows,
 * and enqueues outbound delivery jobs when configured.
 */
export async function ingestAndDispatchIntegrationEvent(
  params: {
    workspaceId: string;
    provider: string;
    connection?: IntegrationConnection | null;
    resource?: IntegrationResource | null;
    rawPayload: Record<string, any>;
    headers?: Record<string, string>;
    explicitIdempotencyKey?: string | null;
    autoSyncCrm?: boolean;
    dispatchAutomations?: boolean;
  },
  supabase?: any
): Promise<DispatchEventResult> {
  const normalized: NormalizedIntegrationEvent = normalizeIntegrationEvent({
    workspaceId: params.workspaceId,
    provider: params.provider,
    connection: params.connection,
    resource: params.resource,
    rawPayload: params.rawPayload,
    headers: params.headers,
    explicitIdempotencyKey: params.explicitIdempotencyKey,
  });

  const now = new Date().toISOString();
  let eventRecord: IntegrationEvent;

  if (isTestMode(supabase)) {
    const store = requireTestStore();
    const existingList = store.ncEvents.get(params.workspaceId) || [];
    const duplicate = existingList.find(
      (e) => e.idempotency_key === normalized.idempotencyKey
    );
    if (duplicate) {
      return {
        success: true,
        deduplicated: true,
        event: duplicate,
        triggeredWorkflows: 0,
        enqueuedJobs: 0,
      };
    }

    eventRecord = {
      id: crypto.randomUUID(),
      workspace_id: params.workspaceId,
      connection_id: params.connection?.id || null,
      resource_id: params.resource?.id || null,
      provider: params.provider,
      event_type: normalized.eventType,
      external_event_id: normalized.externalEventId,
      idempotency_key: normalized.idempotencyKey,
      normalized_payload: normalized,
      raw_payload: params.rawPayload || {},
      status: 'normalized',
      processed_at: null,
      error_message: null,
      created_at: now,
      updated_at: now,
    };
    existingList.unshift(eventRecord);
    store.ncEvents.set(params.workspaceId, existingList);
  } else {
    if (!supabase) {
      return {
        success: false,
        deduplicated: false,
        triggeredWorkflows: 0,
        enqueuedJobs: 0,
        error: 'Database unavailable',
      };
    }

    // Check idempotency first
    const { data: existingEvent } = await supabase
      .from('integration_events')
      .select('*')
      .eq('workspace_id', params.workspaceId)
      .eq('idempotency_key', normalized.idempotencyKey)
      .maybeSingle();

    if (existingEvent) {
      return {
        success: true,
        deduplicated: true,
        event: existingEvent as IntegrationEvent,
        triggeredWorkflows: 0,
        enqueuedJobs: 0,
      };
    }

    const { data: inserted, error: insertError } = await supabase
      .from('integration_events')
      .insert({
        workspace_id: params.workspaceId,
        connection_id: params.connection?.id || null,
        resource_id: params.resource?.id || null,
        provider: params.provider,
        event_type: normalized.eventType,
        external_event_id: normalized.externalEventId,
        idempotency_key: normalized.idempotencyKey,
        normalized_payload: normalized,
        raw_payload: params.rawPayload || {},
        status: 'normalized',
      })
      .select()
      .single();

    if (insertError) {
      // Handle race condition unique violation gracefully as duplicate
      if (insertError.code === '23505') {
        return {
          success: true,
          deduplicated: true,
          triggeredWorkflows: 0,
          enqueuedJobs: 0,
        };
      }
      return {
        success: false,
        deduplicated: false,
        triggeredWorkflows: 0,
        enqueuedJobs: 0,
        error: insertError.message,
      };
    }

    eventRecord = inserted as IntegrationEvent;
  }

  let crmContactId: string | null = null;
  let enquiryId: string | null = null;
  let visaApplicationId: string | null = null;
  let notificationId: string | null = null;

  const shouldSyncCrm =
    params.autoSyncCrm ??
    (params.provider === 'website_sdk'
      ? params.connection?.config?.autoSyncCrm !== false
      : Boolean(params.connection?.config?.autoSyncCrm));

  // 1. Bridge to existing CRM contacts & activities when normalized payload contains contact details
  if (shouldSyncCrm && (normalized.contact?.email || normalized.contact?.phone)) {
    crmContactId = await syncNormalizedContactToCrm(
      params.workspaceId,
      normalized,
      supabase
    );
  }

  // 2. Bridge website enquiries & visa requests into customer_enquiries, optional visa_applications, and internal notifications
  if (shouldSyncCrm && (normalized.enquiry || normalized.contact)) {
    const intake = await syncEnquiryVisaAndNotification(
      params.workspaceId,
      normalized,
      crmContactId,
      params.connection,
      supabase
    );
    enquiryId = intake.enquiryId;
    visaApplicationId = intake.visaApplicationId;
    notificationId = intake.notificationId;
  }

  // 2. Bridge to existing Automation Engine (workflow_executions)
  let triggeredWorkflows = 0;
  if (params.dispatchAutomations !== false) {
    triggeredWorkflows = await triggerMatchingAutomations(
      params.workspaceId,
      eventRecord,
      normalized,
      crmContactId,
      supabase
    );
  }

  // 3. Enqueue outbound webhook job if connection has an outboundUrl configured
  let enqueuedJobs = 0;
  const outboundUrl = params.connection?.config?.outboundUrl;
  if (outboundUrl && String(outboundUrl).trim()) {
    const jobRes = await enqueueIntegrationJob(
      {
        workspaceId: params.workspaceId,
        connectionId: params.connection?.id || null,
        resourceId: params.resource?.id || null,
        eventId: eventRecord.id,
        jobType: 'outbound_webhook',
        payload: {
          targetUrl: String(outboundUrl).trim(),
          event: normalized,
        },
      },
      supabase
    );
    if (jobRes.success) enqueuedJobs++;
  }

  // Mark event processed
  const processedAt = new Date().toISOString();
  if (isTestMode(supabase)) {
    eventRecord.status = 'processed';
    eventRecord.processed_at = processedAt;
    eventRecord.updated_at = processedAt;
  } else if (supabase) {
    await supabase
      .from('integration_events')
      .update({
        status: 'processed',
        processed_at: processedAt,
        updated_at: processedAt,
      })
      .eq('id', eventRecord.id);
    eventRecord.status = 'processed';
    eventRecord.processed_at = processedAt;
  }

  return {
    success: true,
    deduplicated: false,
    event: eventRecord,
    crmContactId,
    enquiryId,
    visaApplicationId,
    notificationId,
    triggeredWorkflows,
    enqueuedJobs,
  };
}

function resolveContactEmail(normalized: NormalizedIntegrationEvent): string | null {
  if (normalized.contact?.email) return normalized.contact.email.trim().toLowerCase();
  const digits = (normalized.contact?.phone || '').replace(/[^0-9]/g, '');
  if (digits.length >= 6) {
    return `phone-${digits}@website-lead.local`;
  }
  return null;
}

async function syncEnquiryVisaAndNotification(
  workspaceId: string,
  normalized: NormalizedIntegrationEvent,
  crmContactId: string | null,
  connection: IntegrationConnection | null | undefined,
  supabase?: any
): Promise<{
  enquiryId: string | null;
  visaApplicationId: string | null;
  notificationId: string | null;
}> {
  const email = resolveContactEmail(normalized);
  const fullName =
    [normalized.contact?.firstName, normalized.contact?.lastName]
      .filter(Boolean)
      .join(' ')
      .trim() || 'Website Visitor';
  const phone = normalized.contact?.phone || null;
  const isVisaRequest = Boolean(
    normalized.enquiry?.isVisaRequest || normalized.eventType === 'visa.request'
  );
  const destination =
    normalized.enquiry?.destination ||
    normalized.enquiry?.country ||
    'General Inquiry';
  const serviceType = normalizeServiceType(
    isVisaRequest ? 'visa' : normalized.enquiry?.serviceType
  );
  const now = new Date().toISOString();

  let enquiryId: string | null = null;
  let visaApplicationId: string | null = null;

  if (normalized.enquiry && email) {
    const enquiryNumber = `AZR-WEB-${new Date().getFullYear()}-${Math.floor(
      10000 + Math.random() * 90000
    )}`;

    if (isTestMode(supabase)) {
      const store = requireTestStore();
      enquiryId = crypto.randomUUID();
      const enquiries = store.enquiries.get(workspaceId) || [];
      enquiries.unshift({
        id: enquiryId,
        workspace_id: workspaceId,
        enquiry_number: enquiryNumber,
        contact_id: crmContactId,
        deal_id: null,
        service_type: serviceType,
        destination,
        origin: null,
        travel_start_date: normalized.enquiry.intendedTravelDate || null,
        travel_end_date: null,
        adults: 1,
        children: 0,
        estimated_budget: null,
        currency: 'BDT',
        customer_name: fullName,
        customer_email: email,
        customer_phone: phone,
        requirements: normalized.enquiry.requirements || null,
        status: 'new',
        source: normalized.provider,
        assigned_to: null,
        internal_notes: normalized.enquiry.pageUrl
          ? `Captured from ${normalized.enquiry.pageUrl}`
          : null,
        created_at: now,
        updated_at: now,
      });
      store.enquiries.set(workspaceId, enquiries);

      if (isVisaRequest && normalized.enquiry.passportNumber && crmContactId) {
        visaApplicationId = crypto.randomUUID();
        const visas = store.visas.get(workspaceId) || [];
        visas.unshift({
          id: visaApplicationId,
          workspace_id: workspaceId,
          application_reference: `AZR-VISA-${new Date().getFullYear()}-${Math.floor(
            1000 + Math.random() * 9000
          )}`,
          contact_id: crmContactId,
          booking_id: null,
          supplier_id: null,
          country: normalized.enquiry.country || destination,
          visa_category: normalizeVisaCategory(normalized.enquiry.visaCategory),
          applicant_name: fullName,
          passport_number: normalized.enquiry.passportNumber,
          passport_expiry: null,
          nationality: 'Bangladeshi',
          date_of_birth: null,
          intended_travel_date: normalized.enquiry.intendedTravelDate || null,
          current_stage: 'document_collection',
          status: 'pending_documents',
          document_checklist: DEFAULT_VISA_CHECKLIST.map((item) => ({ ...item })),
          currency: 'BDT',
          exchange_rate: 1,
          embassy_fee: 0,
          service_charge: 0,
          supplier_cost: 0,
          total_fee: 0,
          payment_status: 'unpaid',
          submission_date: null,
          expected_decision_date: null,
          approved_visa_number: null,
          visa_valid_until: null,
          assigned_to: null,
          customer_notes: normalized.enquiry.requirements || null,
          internal_notes: `Captured via ${normalized.provider}`,
          created_by: null,
          created_at: now,
          updated_at: now,
        });
        store.visas.set(workspaceId, visas);
      }
    } else if (supabase) {
      const { data: enquiryRow } = await supabase
        .from('customer_enquiries')
        .insert({
          workspace_id: workspaceId,
          enquiry_number: enquiryNumber,
          contact_id: crmContactId,
          service_type: serviceType,
          destination,
          travel_start_date: normalized.enquiry.intendedTravelDate || null,
          adults: 1,
          children: 0,
          currency: 'BDT',
          customer_name: fullName,
          customer_email: email,
          customer_phone: phone,
          requirements: normalized.enquiry.requirements || null,
          status: 'new',
          source: normalized.provider,
          internal_notes: normalized.enquiry.pageUrl
            ? `Captured from ${normalized.enquiry.pageUrl}`
            : null,
        })
        .select('id')
        .maybeSingle();
      enquiryId = enquiryRow?.id || null;

      if (isVisaRequest && normalized.enquiry.passportNumber && crmContactId) {
        const visaRef = `AZR-VISA-${new Date().getFullYear()}-${Math.floor(
          1000 + Math.random() * 9000
        )}`;
        const { data: visaRow } = await supabase
          .from('visa_applications')
          .insert({
            workspace_id: workspaceId,
            application_reference: visaRef,
            contact_id: crmContactId,
            country: normalized.enquiry.country || destination,
            visa_category: normalizeVisaCategory(normalized.enquiry.visaCategory),
            applicant_name: fullName,
            passport_number: normalized.enquiry.passportNumber,
            intended_travel_date: normalized.enquiry.intendedTravelDate || null,
            current_stage: 'document_collection',
            status: 'pending_documents',
            document_checklist: DEFAULT_VISA_CHECKLIST,
            currency: 'BDT',
            exchange_rate: 1,
            embassy_fee: 0,
            service_charge: 0,
            supplier_cost: 0,
            total_fee: 0,
            payment_status: 'unpaid',
            customer_notes: normalized.enquiry.requirements || null,
            internal_notes: `Captured via ${normalized.provider}`,
          })
          .select('id')
          .maybeSingle();
        visaApplicationId = visaRow?.id || null;
      }
    }
  }

  let notificationId: string | null = null;
  if (normalized.contact || normalized.enquiry) {
    const sourceLabel =
      connection?.name || normalized.enquiry?.pageUrl || normalized.provider;
    const category = isVisaRequest
      ? 'visa'
      : normalized.enquiry
      ? 'enquiry'
      : 'lead';
    const title = isVisaRequest
      ? `New Website Visa Request: ${destination}`
      : normalized.enquiry
      ? `New Website Enquiry: ${destination}`
      : `New Website Lead: ${fullName}`;
    const contactDetail = [email, phone].filter(Boolean).join(' • ');
    const message = `${fullName}${contactDetail ? ` (${contactDetail})` : ''} submitted via ${sourceLabel}.`;
    const actionUrl = visaApplicationId ? '/visas' : '/leads';

    const notif = await createNotificationRecord({
      workspaceId,
      audience: 'internal',
      category,
      title,
      message,
      actionUrl,
      contactId: crmContactId,
    });
    notificationId = notif?.id || null;
  }

  return { enquiryId, visaApplicationId, notificationId };
}

async function syncNormalizedContactToCrm(
  workspaceId: string,
  normalized: NormalizedIntegrationEvent,
  supabase?: any
): Promise<string | null> {
  const email = resolveContactEmail(normalized);
  if (!email) return null;

  const now = new Date().toISOString();
  if (isTestMode(supabase)) {
    const store = requireTestStore();
    const contacts = store.contacts.get(workspaceId) || [];
    let existing = contacts.find((c) => c.email.toLowerCase() === email.toLowerCase());
    if (!existing) {
      existing = {
        id: crypto.randomUUID(),
        workspace_id: workspaceId,
        company_id: null,
        first_name: normalized.contact?.firstName || 'Lead',
        last_name: normalized.contact?.lastName || '',
        email,
        phone: normalized.contact?.phone || null,
        job_title: null,
        lead_status: 'new',
        lifecycle_stage: 'lead',
        tags: normalized.contact?.tags || ['nexusconnect'],
        is_archived: false,
        source: 'website',
        created_by: null,
        created_at: now,
        updated_at: now,
      };
      contacts.unshift(existing);
      store.contacts.set(workspaceId, contacts);
    }

    const activities = store.activities.get(workspaceId) || [];
    activities.unshift({
      id: crypto.randomUUID(),
      workspace_id: workspaceId,
      contact_id: existing.id,
      company_id: null,
      deal_id: null,
      type: 'enquiry',
      title: `Integration Event: ${normalized.eventType}`,
      description: `Received from ${normalized.provider} (idempotency: ${normalized.idempotencyKey})`,
      user_id: null,
      created_at: now,
    });
    store.activities.set(workspaceId, activities);
    return existing.id;
  }

  if (!supabase) return null;

  const { data: existing } = await supabase
    .from('contacts')
    .select('id')
    .eq('workspace_id', workspaceId)
    .ilike('email', email)
    .maybeSingle();

  let contactId = existing?.id as string | undefined;
  if (!contactId) {
    const { data: created } = await supabase
      .from('contacts')
      .insert({
        workspace_id: workspaceId,
        first_name: normalized.contact?.firstName || 'Lead',
        last_name: normalized.contact?.lastName || '',
        email,
        phone: normalized.contact?.phone || null,
        lead_status: 'new',
        lifecycle_stage: 'lead',
        tags: normalized.contact?.tags || ['nexusconnect'],
        source: 'website',
      })
      .select('id')
      .single();
    contactId = created?.id;
  }

  if (contactId) {
    await supabase.from('activities').insert({
      workspace_id: workspaceId,
      contact_id: contactId,
      type: 'enquiry',
      title: `Integration Event: ${normalized.eventType}`,
      description: `Received from ${normalized.provider}`,
    });
  }

  return contactId || null;
}

async function triggerMatchingAutomations(
  workspaceId: string,
  eventRecord: IntegrationEvent,
  normalized: NormalizedIntegrationEvent,
  crmContactId: string | null,
  supabase?: any
): Promise<number> {
  const workflows = isTestMode(supabase)
    ? (requireTestStore().workflows.get(workspaceId) || []).filter(
        (w) => w.is_active && w.status === 'active'
      )
    : await (async () => {
        if (!supabase) return [];
        const { data } = await supabase
          .from('automation_workflows')
          .select('*')
          .eq('workspace_id', workspaceId)
          .eq('is_active', true)
          .eq('status', 'active');
        return data || [];
      })();

  let triggered = 0;
  for (const wf of workflows) {
    const triggerType = wf.trigger_config?.actual_trigger_type || wf.trigger_type;
    const matches =
      triggerType === 'webhook_incoming' ||
      triggerType === 'webhook_received' ||
      triggerType === 'integration_event' ||
      (triggerType === 'new_lead' && Boolean(crmContactId));

    if (!matches) continue;

    const graph: WorkflowGraph = {
      nodes: wf.nodes || [],
      edges: wf.edges || [],
    };

    await executeWorkflowGraph({
      workspaceId,
      workflowId: wf.id,
      workflowName: wf.name,
      workflowVersion: wf.version || 1,
      graph,
      triggerType,
      triggerData: {
        integration_event_id: eventRecord.id,
        provider: normalized.provider,
        event_type: normalized.eventType,
        contact_id: crmContactId,
        payload: normalized.data,
      },
      isDryRun: false,
      idempotencyKey: `nc_evt_${wf.id}_${eventRecord.id}`,
      supabase,
    });
    triggered++;
  }
  return triggered;
}
