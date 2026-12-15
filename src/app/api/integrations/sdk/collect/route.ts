import crypto from 'crypto';
import { revalidatePath } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getTestStore } from '@/lib/security/test-mock-store';
import {
  authenticateApiKey,
  ingestAndDispatchIntegrationEvent,
  isAllowedSdkOrigin,
  listConnections,
  listResources,
  sanitizeHeadersForLog,
} from '@/lib/integrations/nexusconnect';

const MAX_PAYLOAD_BYTES = 65_536;

function buildCorsHeaders(allowOrigin: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': allowOrigin || '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-api-key, Authorization, x-idempotency-key',
    'Access-Control-Max-Age': '86400',
    ...(allowOrigin ? { Vary: 'Origin' } : {}),
  };
}

function extractApiKey(request: NextRequest): string {
  const headerKey = request.headers.get('x-api-key')?.trim();
  if (headerKey) return headerKey;
  const authHeader = request.headers.get('authorization')?.trim() || '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

export async function OPTIONS(request: NextRequest) {
  const origin = request.headers.get('origin');
  return new NextResponse(null, {
    status: 204,
    headers: buildCorsHeaders(origin),
  });
}

/**
 * Phase 1 Universal Website SDK Collection Endpoint
 * Authenticates via scoped `nc_live_*` API key, enforces domain/origin allowlisting,
 * deduplicates events, syncs CRM contacts/enquiries/visas, triggers internal notifications,
 * and invokes matching automation workflows.
 */
export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  const originHeader = request.headers.get('origin');
  const refererHeader = request.headers.get('referer');

  const apiKey = extractApiKey(request);
  if (!apiKey) {
    return NextResponse.json(
      { success: false, error: 'Missing API key (x-api-key or Authorization Bearer).' },
      { status: 401, headers: buildCorsHeaders(originHeader) }
    );
  }

  const adminSupabase = getTestStore() ? undefined : createAdminClient();
  if (!adminSupabase && process.env.NODE_ENV !== 'test') {
    return NextResponse.json(
      { success: false, error: 'Database service unconfigured.' },
      { status: 500, headers: buildCorsHeaders(originHeader) }
    );
  }

  const auth = await authenticateApiKey(apiKey, adminSupabase);
  if (!auth.authenticated || !auth.workspaceId || !auth.connectionId) {
    return NextResponse.json(
      { success: false, error: 'Invalid or revoked API key.' },
      { status: 401, headers: buildCorsHeaders(originHeader) }
    );
  }

  const scopes = auth.scopes || [];
  if (scopes.length > 0 && !scopes.includes('events:write') && !scopes.includes('*')) {
    return NextResponse.json(
      { success: false, error: 'API key lacks required events:write scope.' },
      { status: 403, headers: buildCorsHeaders(originHeader) }
    );
  }

  const connections = await listConnections(auth.workspaceId, adminSupabase);
  const connection = connections.find((c) => c.id === auth.connectionId) || null;
  if (!connection) {
    return NextResponse.json(
      { success: false, error: 'Integration connection not found.' },
      { status: 404, headers: buildCorsHeaders(originHeader) }
    );
  }

  if (connection.status === 'paused' || connection.status === 'disconnected') {
    return NextResponse.json(
      { success: false, error: `Connection is currently ${connection.status}.` },
      { status: 403, headers: buildCorsHeaders(originHeader) }
    );
  }

  const resources = await listResources(auth.workspaceId, connection.id, adminSupabase);
  const originCheck = isAllowedSdkOrigin(originHeader, refererHeader, connection, resources);
  if (!originCheck.allowed) {
    return NextResponse.json(
      { success: false, error: originCheck.reason || 'Origin not allowed.' },
      { status: 403, headers: buildCorsHeaders(null) }
    );
  }

  const corsHeaders = buildCorsHeaders(originCheck.matchedOrigin || originHeader);

  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, 'utf8') > MAX_PAYLOAD_BYTES) {
    return NextResponse.json(
      { success: false, error: 'Payload exceeds 64KB limit.' },
      { status: 413, headers: corsHeaders }
    );
  }

  let parsedPayload: Record<string, any> = {};
  try {
    const parsed = rawBody ? JSON.parse(rawBody) : {};
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json(
        { success: false, error: 'JSON body must be an object.' },
        { status: 400, headers: corsHeaders }
      );
    }
    parsedPayload = parsed;
  } catch {
    return NextResponse.json(
      { success: false, error: 'Invalid JSON request body.' },
      { status: 400, headers: corsHeaders }
    );
  }

  const requestedResourceId =
    (typeof parsedPayload.resource_id === 'string' && parsedPayload.resource_id.trim()) ||
    auth.resourceId ||
    null;
  const targetResource =
    (requestedResourceId
      ? resources.find((r) => r.id === requestedResourceId)
      : null) ||
    resources.find((r) => r.resource_type === 'website' && r.status === 'active') ||
    null;

  const headersObj: Record<string, string> = {};
  request.headers.forEach((v, k) => {
    headersObj[k] = v;
  });

  const dispatchRes = await ingestAndDispatchIntegrationEvent(
    {
      workspaceId: auth.workspaceId,
      provider: connection.provider || 'website_sdk',
      connection,
      resource: targetResource,
      rawPayload: parsedPayload,
      headers: headersObj,
      explicitIdempotencyKey: request.headers.get('x-idempotency-key'),
      autoSyncCrm: true,
    },
    adminSupabase
  );

  const now = new Date().toISOString();
  const latencyMs = Math.max(0, Date.now() - startedAt);
  const testStore = getTestStore();

  if (testStore) {
    connection.last_synced_at = now;
    connection.updated_at = now;
    const logs = testStore.ncDeliveryLogs.get(auth.workspaceId) || [];
    logs.unshift({
      id: crypto.randomUUID(),
      workspace_id: auth.workspaceId,
      connection_id: connection.id,
      job_id: null,
      event_id: dispatchRes.event?.id || null,
      direction: 'inbound',
      target_url: request.nextUrl.pathname,
      http_method: 'POST',
      http_status: dispatchRes.success ? 200 : 500,
      request_headers_sanitized: sanitizeHeadersForLog(headersObj),
      response_excerpt: dispatchRes.deduplicated ? 'deduplicated' : 'sdk_accepted',
      latency_ms: latencyMs,
      status: dispatchRes.success ? 'success' : 'failed',
      error_message: dispatchRes.error || null,
      created_at: now,
    });
    testStore.ncDeliveryLogs.set(auth.workspaceId, logs);
  } else if (adminSupabase) {
    await adminSupabase
      .from('integration_connections')
      .update({ last_synced_at: now, updated_at: now })
      .eq('id', connection.id);

    await adminSupabase.from('integration_delivery_logs').insert({
      workspace_id: auth.workspaceId,
      connection_id: connection.id,
      event_id: dispatchRes.event?.id || null,
      direction: 'inbound',
      target_url: request.nextUrl.pathname,
      http_method: 'POST',
      http_status: dispatchRes.success ? 200 : 500,
      request_headers_sanitized: sanitizeHeadersForLog(headersObj),
      response_excerpt: dispatchRes.deduplicated ? 'deduplicated' : 'sdk_accepted',
      latency_ms: latencyMs,
      status: dispatchRes.success ? 'success' : 'failed',
      error_message: dispatchRes.error || null,
    });
  }

  if (!dispatchRes.success) {
    return NextResponse.json(
      { success: false, error: dispatchRes.error || 'Failed to collect event.' },
      { status: 500, headers: corsHeaders }
    );
  }

  try {
    revalidatePath('/dashboard');
    revalidatePath('/leads');
    revalidatePath('/visas');
    revalidatePath('/integrations');
  } catch {
    // Safe outside Next.js app render context
  }

  return NextResponse.json(
    {
      success: true,
      deduplicated: dispatchRes.deduplicated,
      eventId: dispatchRes.event?.id || null,
      crmContactId: dispatchRes.crmContactId || null,
      enquiryId: dispatchRes.enquiryId || null,
      visaApplicationId: dispatchRes.visaApplicationId || null,
      notificationId: dispatchRes.notificationId || null,
      triggeredWorkflows: dispatchRes.triggeredWorkflows,
    },
    { status: 200, headers: corsHeaders }
  );
}
