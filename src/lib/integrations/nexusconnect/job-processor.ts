import crypto from 'crypto';
import { getTestStore } from '@/lib/security/test-mock-store';
import {
  IntegrationDeliveryLog,
  IntegrationJob,
  NexusJobType,
} from '@/lib/types/nexusconnect';
import { dispatchSafeWebhook } from './security';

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

export async function enqueueIntegrationJob(
  params: {
    workspaceId: string;
    connectionId?: string | null;
    resourceId?: string | null;
    eventId?: string | null;
    jobType: NexusJobType | string;
    payload: Record<string, any>;
    maxAttempts?: number;
    runAt?: string;
  },
  supabase?: any
): Promise<{ success: boolean; job?: IntegrationJob; error?: string }> {
  const now = new Date().toISOString();
  const job: IntegrationJob = {
    id: crypto.randomUUID(),
    workspace_id: params.workspaceId,
    connection_id: params.connectionId || null,
    resource_id: params.resourceId || null,
    event_id: params.eventId || null,
    job_type: params.jobType,
    payload: params.payload || {},
    status: 'pending',
    attempts: 0,
    max_attempts: params.maxAttempts ?? 5,
    run_at: params.runAt || now,
    locked_at: null,
    completed_at: null,
    last_error: null,
    created_at: now,
    updated_at: now,
  };

  if (isTestMode(supabase)) {
    const store = requireTestStore();
    const list = store.ncJobs.get(params.workspaceId) || [];
    list.unshift(job);
    store.ncJobs.set(params.workspaceId, list);
    return { success: true, job };
  }

  if (!supabase) return { success: false, error: 'Database unavailable' };

  const { data, error } = await supabase
    .from('integration_jobs')
    .insert({
      workspace_id: job.workspace_id,
      connection_id: job.connection_id,
      resource_id: job.resource_id,
      event_id: job.event_id,
      job_type: job.job_type,
      payload: job.payload,
      status: job.status,
      attempts: job.attempts,
      max_attempts: job.max_attempts,
      run_at: job.run_at,
    })
    .select()
    .single();

  if (error || !data) {
    return { success: false, error: error?.message || 'Failed to enqueue job.' };
  }
  return { success: true, job: data as IntegrationJob };
}

async function recordDeliveryLog(
  log: Omit<IntegrationDeliveryLog, 'id' | 'created_at'>,
  supabase?: any
) {
  const fullLog: IntegrationDeliveryLog = {
    ...log,
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
  };

  if (isTestMode(supabase)) {
    const store = requireTestStore();
    const list = store.ncDeliveryLogs.get(log.workspace_id) || [];
    list.unshift(fullLog);
    store.ncDeliveryLogs.set(log.workspace_id, list);
    return;
  }

  if (supabase) {
    await supabase.from('integration_delivery_logs').insert({
      workspace_id: fullLog.workspace_id,
      connection_id: fullLog.connection_id,
      job_id: fullLog.job_id,
      event_id: fullLog.event_id,
      direction: fullLog.direction,
      target_url: fullLog.target_url,
      http_method: fullLog.http_method,
      http_status: fullLog.http_status,
      request_headers_sanitized: fullLog.request_headers_sanitized,
      response_excerpt: fullLog.response_excerpt,
      latency_ms: fullLog.latency_ms,
      status: fullLog.status,
      error_message: fullLog.error_message,
    });
  }
}

export interface ProcessJobsSummary {
  processed: number;
  completed: number;
  retried: number;
  deadLettered: number;
}

/**
 * Claims and processes pending/retryable integration jobs with exponential backoff
 * and dead-letter handling once attempts reach max_attempts.
 */
export async function processPendingIntegrationJobs(
  options: {
    workspaceId?: string;
    limit?: number;
    now?: Date;
  } = {},
  supabase?: any
): Promise<ProcessJobsSummary> {
  const nowDate = options.now || new Date();
  const nowIso = nowDate.toISOString();
  const limit = options.limit ?? 20;

  let candidates: IntegrationJob[] = [];

  if (isTestMode(supabase)) {
    const store = requireTestStore();
    const all: IntegrationJob[] = [];
    if (options.workspaceId) {
      all.push(...(store.ncJobs.get(options.workspaceId) || []));
    } else {
      for (const list of store.ncJobs.values()) {
        all.push(...list);
      }
    }
    candidates = all
      .filter(
        (j) =>
          (j.status === 'pending' || j.status === 'failed') &&
          j.run_at <= nowIso &&
          j.attempts < j.max_attempts
      )
      .slice(0, limit);
  } else if (supabase) {
    let q = supabase
      .from('integration_jobs')
      .select('*')
      .in('status', ['pending', 'failed'])
      .lte('run_at', nowIso)
      .limit(limit);
    if (options.workspaceId) {
      q = q.eq('workspace_id', options.workspaceId);
    }
    const { data } = await q;
    candidates = ((data || []) as IntegrationJob[]).filter(
      (j) => j.attempts < j.max_attempts
    );
  }

  let processed = 0;
  let completed = 0;
  let retried = 0;
  let deadLettered = 0;

  for (const job of candidates) {
    // Optimistic claim
    if (!isTestMode(supabase) && supabase) {
      const { data: claimed } = await supabase
        .from('integration_jobs')
        .update({ status: 'processing', locked_at: nowIso, updated_at: nowIso })
        .eq('id', job.id)
        .in('status', ['pending', 'failed'])
        .select('id')
        .maybeSingle();
      if (!claimed) continue;
    } else {
      job.status = 'processing';
      job.locked_at = nowIso;
    }

    processed++;
    const nextAttempt = job.attempts + 1;
    let jobOk = false;
    let errorMsg: string | null = null;

    if (job.job_type === 'outbound_webhook') {
      const targetUrl = String(job.payload?.targetUrl || '').trim();
      const signingSecret = job.payload?.signingSecret
        ? String(job.payload.signingSecret)
        : null;
      const delivery = await dispatchSafeWebhook({
        targetUrl,
        payload: job.payload?.event || job.payload,
        signingSecret,
      });

      await recordDeliveryLog(
        {
          workspace_id: job.workspace_id,
          connection_id: job.connection_id,
          job_id: job.id,
          event_id: job.event_id,
          direction: 'outbound',
          target_url: targetUrl,
          http_method: 'POST',
          http_status: delivery.httpStatus,
          request_headers_sanitized: delivery.sanitizedHeaders,
          response_excerpt: delivery.responseExcerpt,
          latency_ms: delivery.latencyMs,
          status: delivery.status,
          error_message: delivery.error || null,
        },
        supabase
      );

      jobOk = delivery.ok;
      errorMsg = delivery.error || null;
    } else {
      // Other Phase 0 job types (health_check / crm_sync / automation_dispatch)
      jobOk = true;
    }

    const finishedAt = new Date().toISOString();
    if (jobOk) {
      completed++;
      await persistJobOutcome(
        job,
        {
          status: 'completed',
          attempts: nextAttempt,
          completed_at: finishedAt,
          locked_at: null,
          last_error: null,
          updated_at: finishedAt,
        },
        supabase
      );
    } else {
      const exhausted = nextAttempt >= job.max_attempts;
      if (exhausted) {
        deadLettered++;
        await persistJobOutcome(
          job,
          {
            status: 'dead_letter',
            attempts: nextAttempt,
            locked_at: null,
            last_error: errorMsg || 'Max attempts exceeded',
            updated_at: finishedAt,
          },
          supabase
        );
      } else {
        retried++;
        const backoffSeconds = Math.min(3600, Math.pow(2, nextAttempt) * 15);
        const nextRunAt = new Date(nowDate.getTime() + backoffSeconds * 1000).toISOString();
        await persistJobOutcome(
          job,
          {
            status: 'failed',
            attempts: nextAttempt,
            run_at: nextRunAt,
            locked_at: null,
            last_error: errorMsg || 'Delivery failed',
            updated_at: finishedAt,
          },
          supabase
        );
      }
    }
  }

  return { processed, completed, retried, deadLettered };
}

async function persistJobOutcome(
  job: IntegrationJob,
  patch: Partial<IntegrationJob>,
  supabase?: any
) {
  if (isTestMode(supabase)) {
    Object.assign(job, patch);
    return;
  }
  if (supabase) {
    await supabase.from('integration_jobs').update(patch).eq('id', job.id);
  }
}
