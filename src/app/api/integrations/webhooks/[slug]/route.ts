import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getTestStore } from '@/lib/security/test-mock-store';
import {
  getWebhookEndpointBySlug,
  ingestAndDispatchIntegrationEvent,
  sanitizeHeadersForLog,
  verifyHmacSignature,
} from '@/lib/integrations/nexusconnect';

/**
 * Universal NexusConnect Inbound Webhook Endpoint
 * Enforces HMAC-SHA256 signature verification, idempotency deduplication,
 * and tenant-scoped event normalization + CRM/Automation dispatch.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const adminSupabase = getTestStore() ? undefined : createAdminClient();
  if (!adminSupabase && process.env.NODE_ENV !== 'test') {
    return NextResponse.json(
      { success: false, error: 'Database service unconfigured.' },
      { status: 500 }
    );
  }

  const endpointResult = await getWebhookEndpointBySlug(slug, adminSupabase);
  if (!endpointResult) {
    return NextResponse.json(
      { success: false, error: 'Webhook endpoint not found.' },
      { status: 404 }
    );
  }

  const { record: endpoint, decryptedSigningSecret } = endpointResult;
  if (endpoint.status !== 'active') {
    return NextResponse.json(
      { success: false, error: `Webhook endpoint is ${endpoint.status}.` },
      { status: 403 }
    );
  }

  const rawBody = await request.text();
  const sigHeaderName = endpoint.signature_header || 'x-nexusconnect-signature';
  const providedSignature =
    request.headers.get(sigHeaderName) ||
    request.headers.get('x-hub-signature-256');

  if (!verifyHmacSignature(rawBody, providedSignature, decryptedSigningSecret)) {
    return NextResponse.json(
      { success: false, error: 'Invalid webhook HMAC signature.' },
      { status: 401 }
    );
  }

  let parsedPayload: Record<string, any> = {};
  try {
    parsedPayload = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    return NextResponse.json(
      { success: false, error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const headersObj: Record<string, string> = {};
  request.headers.forEach((v, k) => {
    headersObj[k] = v;
  });

  const explicitIdempotencyKey = request.headers.get('x-idempotency-key');

  let connection = null;
  if (adminSupabase && endpoint.connection_id) {
    const { data } = await adminSupabase
      .from('integration_connections')
      .select('*')
      .eq('id', endpoint.connection_id)
      .eq('workspace_id', endpoint.workspace_id)
      .maybeSingle();
    connection = data || null;
  }

  const dispatchRes = await ingestAndDispatchIntegrationEvent(
    {
      workspaceId: endpoint.workspace_id,
      provider: endpoint.provider,
      connection,
      rawPayload: parsedPayload,
      headers: headersObj,
      explicitIdempotencyKey,
    },
    adminSupabase
  );

  if (adminSupabase) {
    await adminSupabase
      .from('integration_webhook_endpoints')
      .update({ last_received_at: new Date().toISOString() })
      .eq('id', endpoint.id);

    await adminSupabase.from('integration_delivery_logs').insert({
      workspace_id: endpoint.workspace_id,
      connection_id: endpoint.connection_id,
      event_id: dispatchRes.event?.id || null,
      direction: 'inbound',
      target_url: request.nextUrl.pathname,
      http_method: 'POST',
      http_status: dispatchRes.success ? 200 : 500,
      request_headers_sanitized: sanitizeHeadersForLog(headersObj),
      response_excerpt: dispatchRes.deduplicated ? 'deduplicated' : 'accepted',
      latency_ms: 0,
      status: dispatchRes.success ? 'success' : 'failed',
      error_message: dispatchRes.error || null,
    });
  }

  if (!dispatchRes.success) {
    return NextResponse.json(
      { success: false, error: dispatchRes.error || 'Failed to process event.' },
      { status: 500 }
    );
  }

  return NextResponse.json({
    success: true,
    deduplicated: dispatchRes.deduplicated,
    eventId: dispatchRes.event?.id || null,
    triggeredWorkflows: dispatchRes.triggeredWorkflows,
    enqueuedJobs: dispatchRes.enqueuedJobs,
  });
}
