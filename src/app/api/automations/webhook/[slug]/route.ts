import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { executeWorkflowGraph } from '@/lib/automations/execution-engine';
import { verifySecretToken } from '@/lib/automations/worker-auth';
import { WorkflowGraph } from '@/lib/types/automation-flow';
import crypto from 'crypto';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const adminSupabase = createAdminClient();

  if (!adminSupabase) {
    return NextResponse.json(
      { success: false, error: 'Database service unconfigured' },
      { status: 500 }
    );
  }

  // 1. Fetch workflow by webhook_slug
  const { data: workflow, error: wfErr } = await adminSupabase
    .from('automation_workflows')
    .select('*')
    .eq('webhook_slug', slug)
    .maybeSingle();

  if (wfErr || !workflow) {
    return NextResponse.json(
      { success: false, error: 'Webhook endpoint not found' },
      { status: 404 }
    );
  }

  if (workflow.status !== 'active' && !workflow.is_active) {
    return NextResponse.json(
      { success: false, error: 'Workflow is currently inactive or draft' },
      { status: 403 }
    );
  }

  // 2. Strict header-only constant-time token verification (never accept ?token= query param)
  const expectedToken = workflow.webhook_token;
  if (!expectedToken) {
    return NextResponse.json(
      { success: false, error: 'Webhook endpoint has no secret token configured' },
      { status: 403 }
    );
  }

  const customHeaderName = workflow.trigger_config?.auth_header || 'x-nexus-token';
  const headerToken =
    request.headers.get(customHeaderName) ||
    request.headers.get('x-nexus-token') ||
    request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');

  if (!verifySecretToken(headerToken, expectedToken)) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized: Invalid or missing webhook authentication header' },
      { status: 401 }
    );
  }

  // 3. Parse incoming payload safely
  let payload: Record<string, any> = {};
  try {
    payload = await request.json();
  } catch {
    payload = { raw: 'Non-JSON payload received' };
  }

  // 4. Execute workflow graph with optional caller idempotency header
  const graph: WorkflowGraph = {
    nodes: workflow.nodes || [],
    edges: workflow.edges || [],
  };

  const callerKey = request.headers.get('x-idempotency-key')?.trim();
  const idempotencyKey = callerKey
    ? `wh_${workflow.id}_${callerKey}`
    : `wh_${workflow.id}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;

  const sanitizedHeaders = Object.fromEntries(
    Array.from(request.headers.entries()).filter(
      ([k]) =>
        !['authorization', 'x-nexus-token', customHeaderName.toLowerCase(), 'cookie'].includes(
          k.toLowerCase()
        )
    )
  );

  const result = await executeWorkflowGraph({
    workspaceId: workflow.workspace_id,
    workflowId: workflow.id,
    workflowName: workflow.name,
    workflowVersion: workflow.version || 1,
    graph,
    triggerType: 'webhook_incoming',
    triggerData: {
      headers: sanitizedHeaders,
      body: payload,
      receivedAt: new Date().toISOString(),
    },
    isDryRun: false,
    idempotencyKey,
    supabase: adminSupabase,
  });

  return NextResponse.json({
    success: result.success,
    executionId: result.executionId,
    status: result.status,
    durationMs: result.durationMs,
  });
}
