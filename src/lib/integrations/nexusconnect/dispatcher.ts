import crypto from 'crypto';
import { getTestStore } from '@/lib/security/test-mock-store';
import { executeWorkflowGraph } from '@/lib/automations/execution-engine';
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
  triggeredWorkflows: number;
  enqueuedJobs: number;
  error?: string;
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
  const shouldSyncCrm =
    params.autoSyncCrm ?? Boolean(params.connection?.config?.autoSyncCrm);

  // 1. Bridge to existing CRM contacts & activities when normalized payload contains a contact email
  if (shouldSyncCrm && normalized.contact?.email) {
    crmContactId = await syncNormalizedContactToCrm(
      params.workspaceId,
      normalized,
      supabase
    );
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
    triggeredWorkflows,
    enqueuedJobs,
  };
}

async function syncNormalizedContactToCrm(
  workspaceId: string,
  normalized: NormalizedIntegrationEvent,
  supabase?: any
): Promise<string | null> {
  const email = normalized.contact?.email;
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
