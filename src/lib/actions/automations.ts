'use server';

import { createClient } from '@/lib/supabase/server';
import {
  getAuthorizedWorkspace,
  recordSecurityAuditLog,
} from '@/lib/security/auth-context';
import { getTestStore } from '@/lib/security/test-mock-store';
import {
  AutomationWorkflow,
  AutomationLog,
  AutomationTriggerType,
  WorkflowGraph,
  WorkflowNode,
  WorkflowEdge,
  WorkflowExecution,
  WorkflowNodeExecution,
} from '@/lib/types/crm';
import { revalidatePath } from 'next/cache';
import { validateWorkflowGraph } from '@/lib/automations/graph-validator';
import {
  executeWorkflowGraph,
  resumeWorkflowExecution,
  ExecutionResult,
} from '@/lib/automations/execution-engine';
import { isLazyChat, sampleChat } from '@/lib/automations/lazychat';
import { NODE_DEFINITIONS } from '@/lib/automations/node-registry';
import { ResendEmailProvider } from '@/lib/integrations/email/resend';
import { decryptSecret } from '@/lib/security/crypto';
import {
  seedGrowthPilotWorkflows,
  seedAzraqErpWorkflows,
} from '@/lib/automations/seed-workflows';
import crypto from 'crypto';

const LEGACY_ALLOWED_TRIGGERS = new Set<string>([
  'webhook_incoming',
  'form_submission',
  'contact_created',
  'deal_stage_changed',
  'tag_added',
]);

function convertStepsToGraph(
  triggerType: string,
  triggerConfig: Record<string, any> = {},
  steps: any[] = []
): { nodes: WorkflowNode[]; edges: WorkflowEdge[] } {
  const nodes: WorkflowNode[] = [];
  const edges: WorkflowEdge[] = [];

  const triggerId = 'node_trigger';
  nodes.push({
    id: triggerId,
    type: (triggerType as any) || 'manual',
    label: `Trigger: ${triggerType}`,
    position: { x: 100, y: 200 },
    data: triggerConfig || {},
  });

  let prevNodeId = triggerId;
  let currentX = 380;

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const nodeId = `node_${step.id || i + 1}`;
    let nodeType = step.type;
    if (nodeType === 'webhook') nodeType = 'webhook_request';
    if (nodeType === 'update_lifecycle') nodeType = 'update_contact';

    nodes.push({
      id: nodeId,
      type: nodeType,
      label: step.title || `Step ${i + 1}`,
      position: { x: currentX, y: 200 },
      data: step.config || {},
    });

    edges.push({
      id: `edge_${prevNodeId}_${nodeId}`,
      source: prevNodeId,
      target: nodeId,
      sourceHandle: 'output',
      targetHandle: 'input',
    });

    prevNodeId = nodeId;
    currentX += 280;
  }

  return { nodes, edges };
}

function normalizeWorkflowRow(item: any): AutomationWorkflow {
  let nodes = item.nodes;
  let edges = item.edges;

  if ((!nodes || nodes.length === 0) && Array.isArray(item.steps) && item.steps.length > 0) {
    const converted = convertStepsToGraph(item.trigger_type, item.trigger_config, item.steps);
    nodes = converted.nodes;
    edges = converted.edges;
  }

  const resolvedTriggerType = (item.trigger_config?.actual_trigger_type || item.trigger_type) as AutomationTriggerType;

  return {
    ...item,
    webhook_token: undefined,
    trigger_type: resolvedTriggerType,
    nodes: nodes || [],
    edges: edges || [],
    status: item.status || (item.is_active ? 'active' : 'draft'),
    execution_count: item.workflow_executions?.[0]?.count ?? item.execution_count ?? 0,
  } as AutomationWorkflow;
}

export async function getWorkflows(workspaceId: string): Promise<AutomationWorkflow[]> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'automations:read',
  });

  const testStore = getTestStore();
  if (testStore) {
    const list = testStore.workflows.get(session.workspaceId) || [];
    return list.map(normalizeWorkflowRow);
  }

  const supabase = await createClient();
  if (!supabase) return [];

  let { data, error } = await supabase
    .from('automation_workflows')
    .select('*, workflow_executions(count)')
    .eq('workspace_id', session.workspaceId)
    .order('updated_at', { ascending: false });

  if (error) {
    const fallback = await supabase
      .from('automation_workflows')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .order('updated_at', { ascending: false });
    data = fallback.data;
    error = fallback.error;
  }

  if (!error && data && data.length === 0) {
    try {
      await seedAzraqErpWorkflows(session.workspaceId);
      const reloaded = await supabase
        .from('automation_workflows')
        .select('*')
        .eq('workspace_id', session.workspaceId)
        .order('created_at', { ascending: true });
      if (reloaded.data && reloaded.data.length > 0) {
        data = reloaded.data;
      }
    } catch {
      // Safe fallback
    }
  }

  if (error || !data) {
    console.error('Error fetching workflows:', error);
    return [];
  }

  return data.map(normalizeWorkflowRow);
}

export async function deployRecommendedWorkflows(
  workspaceId: string
): Promise<{ success: boolean; seededCount: number; error?: string }> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'automations:write',
  });

  const [erpRes, gpRes] = await Promise.all([
    seedAzraqErpWorkflows(session.workspaceId),
    seedGrowthPilotWorkflows(session.workspaceId),
  ]);
  try {
    revalidatePath('/automations');
  } catch {}
  return {
    success: erpRes.success && gpRes.success,
    seededCount: erpRes.seededCount + gpRes.seededCount,
    error: erpRes.error || gpRes.error,
  };
}

export async function deployAzraqErpWorkflows(
  workspaceId: string
): Promise<{ success: boolean; seededCount: number; error?: string }> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'automations:write',
  });

  const res = await seedAzraqErpWorkflows(session.workspaceId);
  try {
    revalidatePath('/automations');
  } catch {}
  return res;
}

export async function getLazyChatToken(workspaceId: string, id: string) {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId, requiredPermission: 'automations:publish',
  });
  const db = await createClient();
  if (!db) return null;
  const { data } = await db.from('automation_workflows').select('nodes,webhook_token')
    .eq('workspace_id', session.workspaceId).eq('id', id).single();
  return data && isLazyChat(data.nodes) ? data.webhook_token as string : null;
}

export async function getWorkflow(
  workspaceId: string,
  id: string
): Promise<AutomationWorkflow | null> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'automations:read',
  });

  const testStore = getTestStore();
  if (testStore) {
    const found = (testStore.workflows.get(session.workspaceId) || []).find((w) => w.id === id);
    return found ? normalizeWorkflowRow(found) : null;
  }

  const supabase = await createClient();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from('automation_workflows')
    .select('*')
    .eq('workspace_id', session.workspaceId)
    .eq('id', id)
    .single();

  if (error || !data) return null;

  return normalizeWorkflowRow(data);
}

export async function createWorkflow(
  workspaceId: string,
  payload: {
    name: string;
    description?: string;
    trigger_type?: string;
    steps?: any[];
    is_active?: boolean;
    graph?: WorkflowGraph;
  }
): Promise<{ success: boolean; workflow?: AutomationWorkflow; error?: string }> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: payload.is_active ? 'automations:publish' : 'automations:write',
  });

  const name = payload.name?.trim() || 'Untitled Workflow';
  const triggerType = payload.trigger_type || 'contact_created';

  let defaultGraph: WorkflowGraph = payload.graph || {
    nodes: [
      {
        id: 'node_trigger_1',
        type: triggerType as any,
        label: `Trigger: ${triggerType}`,
        position: { x: 100, y: 200 },
        data: {},
      },
    ],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  };

  if (!payload.graph && Array.isArray(payload.steps) && payload.steps.length > 0) {
    const converted = convertStepsToGraph(triggerType, {}, payload.steps);
    defaultGraph = {
      nodes: converted.nodes,
      edges: converted.edges,
      viewport: { x: 0, y: 0, zoom: 1 },
    };
  }

  const webhookSlug = `flow-${crypto.randomBytes(6).toString('hex')}`;
  const webhookToken = crypto.randomBytes(16).toString('hex');

  const testStore = getTestStore();
  if (testStore) {
    const newWf: AutomationWorkflow = {
      id: crypto.randomUUID(),
      workspace_id: session.workspaceId,
      name,
      description: payload.description || null,
      trigger_type: triggerType as AutomationTriggerType,
      trigger_config: { actual_trigger_type: triggerType },
      nodes: defaultGraph.nodes,
      edges: defaultGraph.edges,
      viewport: defaultGraph.viewport,
      status: payload.is_active ? 'active' : 'draft',
      is_active: payload.is_active ?? false,
      version: 1,
      webhook_slug: webhookSlug,
      webhook_token: webhookToken,
      published_by: session.user.id,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const list = testStore.workflows.get(session.workspaceId) || [];
    list.unshift(newWf);
    testStore.workflows.set(session.workspaceId, list);
    return { success: true, workflow: normalizeWorkflowRow(newWf) };
  }

  const supabase = await createClient();
  if (!supabase) return { success: false, error: 'Database unconfigured' };

  const isLegacyAllowed = LEGACY_ALLOWED_TRIGGERS.has(triggerType);
  const dbTriggerType = isLegacyAllowed ? triggerType : 'contact_created';
  const dbTriggerConfig = isLegacyAllowed ? {} : { actual_trigger_type: triggerType };

  const insertPayload: Record<string, any> = {
    workspace_id: session.workspaceId,
    name,
    description: payload.description || null,
    trigger_type: dbTriggerType,
    trigger_config: dbTriggerConfig,
    steps: payload.steps || [],
    nodes: defaultGraph.nodes,
    edges: defaultGraph.edges,
    viewport: defaultGraph.viewport || { x: 0, y: 0, zoom: 1 },
    status: payload.is_active ? 'active' : 'draft',
    is_active: payload.is_active ?? false,
    version: 1,
    webhook_slug: webhookSlug,
    webhook_token: webhookToken,
    published_by: session.user.id,
  };

  let { data, error } = await supabase
    .from('automation_workflows')
    .insert(insertPayload)
    .select()
    .single();

  if (error && (error.message.includes('automation_workflows_trigger_type_check') || error.code === '23514')) {
    insertPayload.trigger_type = 'contact_created';
    insertPayload.trigger_config = {
      ...(insertPayload.trigger_config || {}),
      actual_trigger_type: triggerType,
    };
    const retry = await supabase
      .from('automation_workflows')
      .insert(insertPayload)
      .select()
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error || !data) {
    return { success: false, error: error?.message || 'Failed to create workflow' };
  }

  try {
    await supabase.from('workflow_audit_logs').insert({
      workspace_id: session.workspaceId,
      workflow_id: data.id,
      user_id: session.user.id,
      action: 'created',
      version: 1,
      details: { name },
    });
  } catch {}

  try {
    revalidatePath('/automations');
  } catch {}
  return { success: true, workflow: normalizeWorkflowRow(data) };
}

export async function saveWorkflowGraph(
  workspaceId: string,
  id: string,
  payload: {
    name?: string;
    description?: string;
    graph: WorkflowGraph;
  }
): Promise<{ success: boolean; workflow?: AutomationWorkflow; error?: string }> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'automations:write',
  });

  const triggerNode = (payload.graph.nodes || []).find(
    (n) => NODE_DEFINITIONS[n.type]?.category === 'trigger'
  );

  const testStore = getTestStore();
  if (testStore) {
    const list = testStore.workflows.get(session.workspaceId) || [];
    const current = list.find((w) => w.id === id);
    if (!current) return { success: false, error: 'Workflow not found' };
    const updated: AutomationWorkflow = {
      ...current,
      name: payload.name ? payload.name.trim() : current.name,
      description: payload.description !== undefined ? payload.description?.trim() || null : current.description,
      nodes: payload.graph.nodes,
      edges: payload.graph.edges,
      viewport: payload.graph.viewport || current.viewport,
      version: (current.version || 1) + 1,
      trigger_type: triggerNode ? (triggerNode.type as AutomationTriggerType) : current.trigger_type,
      trigger_config: triggerNode
        ? { ...(triggerNode.data || {}), actual_trigger_type: triggerNode.type }
        : current.trigger_config,
      updated_at: new Date().toISOString(),
    };
    testStore.workflows.set(
      session.workspaceId,
      list.map((w) => (w.id === id ? updated : w))
    );
    return { success: true, workflow: normalizeWorkflowRow(updated) };
  }

  const supabase = await createClient();
  if (!supabase) return { success: false, error: 'Database unconfigured' };

  const { data: currentWf, error: fetchErr } = await supabase
    .from('automation_workflows')
    .select('*')
    .eq('workspace_id', session.workspaceId)
    .eq('id', id)
    .single();

  if (fetchErr || !currentWf) {
    return { success: false, error: 'Workflow not found' };
  }

  const newVersion = (currentWf.version || 1) + 1;
  const updateData: Record<string, any> = {
    updated_at: new Date().toISOString(),
    nodes: payload.graph.nodes,
    edges: payload.graph.edges,
    viewport: payload.graph.viewport || currentWf.viewport,
    version: newVersion,
  };

  if (payload.name) updateData.name = payload.name.trim();
  if (payload.description !== undefined) updateData.description = payload.description?.trim() || null;
  if (triggerNode) {
    updateData.trigger_type = triggerNode.type;
    updateData.trigger_config = {
      ...(triggerNode.data || {}),
      actual_trigger_type: triggerNode.type,
    };
  }

  let { data: updatedWf, error: updateErr } = await supabase
    .from('automation_workflows')
    .update(updateData)
    .eq('workspace_id', session.workspaceId)
    .eq('id', id)
    .select()
    .single();

  if (updateErr && (updateErr.message.includes('automation_workflows_trigger_type_check') || updateErr.code === '23514')) {
    if (triggerNode) {
      updateData.trigger_type = 'contact_created';
      updateData.trigger_config = {
        ...(triggerNode.data || {}),
        actual_trigger_type: triggerNode.type,
      };
    }
    const retry = await supabase
      .from('automation_workflows')
      .update(updateData)
      .eq('workspace_id', session.workspaceId)
      .eq('id', id)
      .select()
      .single();
    updatedWf = retry.data;
    updateErr = retry.error;
  }

  if (updateErr) {
    return { success: false, error: updateErr.message };
  }

  try {
    await supabase.from('workflow_audit_logs').insert({
      workspace_id: session.workspaceId,
      workflow_id: id,
      user_id: session.user.id,
      action: 'updated',
      version: newVersion,
      details: {
        nodeCount: payload.graph.nodes.length,
        edgeCount: payload.graph.edges.length,
      },
    });
  } catch {}

  try {
    revalidatePath('/automations');
    revalidatePath(`/automations/${id}`);
  } catch {}
  return { success: true, workflow: normalizeWorkflowRow(updatedWf) };
}

export async function publishWorkflow(
  workspaceId: string,
  id: string
): Promise<{ success: boolean; workflow?: AutomationWorkflow; errors?: string[]; error?: string }> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'automations:publish',
  });

  const wf = await getWorkflow(session.workspaceId, id);
  if (!wf) return { success: false, error: 'Workflow not found' };

  const graph: WorkflowGraph = {
    nodes: wf.nodes || [],
    edges: wf.edges || [],
  };

  const validation = validateWorkflowGraph(graph);
  if (!validation.isValid) {
    const errorMessages = validation.errors.map((e) => e.message);
    return {
      success: false,
      errors: errorMessages,
      error: `Validation failed: ${errorMessages.join('; ')}`,
    };
  }

  const testStore = getTestStore();
  if (testStore) {
    const list = testStore.workflows.get(session.workspaceId) || [];
    const updated: AutomationWorkflow = {
      ...wf,
      status: 'active',
      is_active: true,
      published_at: new Date().toISOString(),
      published_by: session.user.id,
      updated_at: new Date().toISOString(),
    };
    testStore.workflows.set(
      session.workspaceId,
      list.map((w) => (w.id === id ? updated : w))
    );
    await recordSecurityAuditLog({
      workspaceId: session.workspaceId,
      actorUserId: session.user.id,
      actorRole: session.role,
      action: 'workflow.published',
      entityType: 'automation_workflow',
      entityId: id,
      summary: `Published workflow "${wf.name}" v${wf.version}`,
    });
    return { success: true, workflow: updated };
  }

  const supabase = await createClient();
  if (!supabase) return { success: false, error: 'Database unconfigured' };

  const { data: updatedWf, error: updErr } = await supabase
    .from('automation_workflows')
    .update({
      status: 'active',
      is_active: true,
      published_at: new Date().toISOString(),
      published_by: session.user.id,
      updated_at: new Date().toISOString(),
    })
    .eq('workspace_id', session.workspaceId)
    .eq('id', id)
    .select()
    .single();

  if (updErr) {
    return { success: false, error: updErr.message };
  }

  await supabase.from('workflow_audit_logs').insert({
    workspace_id: session.workspaceId,
    workflow_id: id,
    user_id: session.user.id,
    action: 'published',
    version: wf.version,
    details: { publishedAt: new Date().toISOString() },
  });

  await recordSecurityAuditLog({
    workspaceId: session.workspaceId,
    actorUserId: session.user.id,
    actorRole: session.role,
    action: 'workflow.published',
    entityType: 'automation_workflow',
    entityId: id,
    summary: `Published workflow "${wf.name}" v${wf.version}`,
  });

  try {
    revalidatePath('/automations');
    revalidatePath(`/automations/${id}`);
  } catch {}
  return { success: true, workflow: normalizeWorkflowRow(updatedWf) };
}

export async function pauseWorkflow(
  workspaceId: string,
  id: string
): Promise<{ success: boolean; workflow?: AutomationWorkflow; error?: string }> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'automations:publish',
  });

  const testStore = getTestStore();
  if (testStore) {
    const list = testStore.workflows.get(session.workspaceId) || [];
    const current = list.find((w) => w.id === id);
    if (!current) return { success: false, error: 'Workflow not found' };
    const updated: AutomationWorkflow = {
      ...current,
      status: 'paused',
      is_active: false,
      updated_at: new Date().toISOString(),
    };
    testStore.workflows.set(
      session.workspaceId,
      list.map((w) => (w.id === id ? updated : w))
    );
    return { success: true, workflow: updated };
  }

  const supabase = await createClient();
  if (!supabase) return { success: false, error: 'Database unconfigured' };

  const { data: updatedWf, error } = await supabase
    .from('automation_workflows')
    .update({
      status: 'paused',
      is_active: false,
      updated_at: new Date().toISOString(),
    })
    .eq('workspace_id', session.workspaceId)
    .eq('id', id)
    .select()
    .single();

  if (error) return { success: false, error: error.message };

  await supabase.from('workflow_audit_logs').insert({
    workspace_id: session.workspaceId,
    workflow_id: id,
    user_id: session.user.id,
    action: 'paused',
    details: { pausedAt: new Date().toISOString() },
  });

  try {
    revalidatePath('/automations');
    revalidatePath(`/automations/${id}`);
  } catch {}
  return { success: true, workflow: normalizeWorkflowRow(updatedWf) };
}

export async function deleteWorkflow(
  workspaceId: string,
  id: string
): Promise<{ success: boolean; error?: string }> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'automations:publish',
  });

  const testStore = getTestStore();
  if (testStore) {
    const list = testStore.workflows.get(session.workspaceId) || [];
    testStore.workflows.set(
      session.workspaceId,
      list.filter((w) => w.id !== id)
    );
    return { success: true };
  }

  const supabase = await createClient();
  if (!supabase) return { success: false, error: 'Database unconfigured' };

  const { error } = await supabase
    .from('automation_workflows')
    .delete()
    .eq('workspace_id', session.workspaceId)
    .eq('id', id);

  if (error) return { success: false, error: error.message };

  await supabase.from('workflow_audit_logs').insert({
    workspace_id: session.workspaceId,
    workflow_id: id,
    user_id: session.user.id,
    action: 'deleted',
    details: { deletedAt: new Date().toISOString() },
  });

  try {
    revalidatePath('/automations');
  } catch {}
  return { success: true };
}

export async function testRunWorkflowGraph(
  workspaceId: string,
  workflowId: string,
  customTriggerData?: Record<string, any>
): Promise<{ success: boolean; result?: ExecutionResult; error?: string }> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'automations:write',
  });

  const wf = await getWorkflow(session.workspaceId, workflowId);
  if (!wf) return { success: false, error: 'Workflow not found' };

  const chat = isLazyChat(wf.nodes);
  let sampleContact = {
    id: 'mock-test-contact-123',
    first_name: 'Tariq',
    last_name: 'Rahman (Sample)',
    email: 'tariq.sample@azraqtrips.test',
    lead_score: 85,
    lifecycle_stage: 'lead',
    lead_status: 'new',
    consent_status: 'opted_in',
    company_name: 'Azraq Sample',
  };

  const supabase = await createClient();
  if (!chat && supabase) {
    const { data: realContact } = await supabase
      .from('contacts')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('is_archived', false)
      .limit(1)
      .maybeSingle();

    if (realContact) {
      sampleContact = {
        id: realContact.id,
        first_name: realContact.first_name,
        last_name: realContact.last_name || '',
        email: realContact.email,
        lead_score: realContact.lead_score || 70,
        lifecycle_stage: realContact.lifecycle_stage || 'lead',
        lead_status: realContact.lead_status || 'new',
        consent_status: realContact.consent_status || 'opted_in',
        company_name: 'Azraq Customer',
      };
    }
  }

  const triggerData = customTriggerData || (chat ? { body: sampleChat, provider: 'lazychat', receivedAt: new Date().toISOString() } : {
    type: wf.trigger_type || 'manual',
    contact: sampleContact,
    contact_id: sampleContact.id,
    email: sampleContact.email,
    timestamp: new Date().toISOString(),
  });

  const graph: WorkflowGraph = {
    nodes: wf.nodes || [],
    edges: wf.edges || [],
  };

  const result = await executeWorkflowGraph({
    workspaceId: session.workspaceId,
    workflowId: wf.id,
    workflowName: wf.name,
    workflowVersion: wf.version || 1,
    graph,
    triggerType: wf.trigger_type || 'manual',
    triggerData,
    isDryRun: true,
    supabase,
  });

  return { success: result.success, result };
}

export async function sendTestEmailToCurrentUser(
  workspaceId: string,
  workflowId: string,
  nodeId: string
): Promise<{ success: boolean; message?: string; error?: string }> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'automations:write',
  });

  const supabase = await createClient();
  if (!supabase) return { success: false, error: 'Database unconfigured' };

  const recipient = session.user.email;
  if (!recipient) {
    return { success: false, error: 'Authenticated user has no email address' };
  }

  const wf = await getWorkflow(session.workspaceId, workflowId);
  if (!wf) return { success: false, error: 'Workflow not found' };

  const targetNode = (wf.nodes || []).find((n) => n.id === nodeId && n.type === 'send_email');
  if (!targetNode) {
    return { success: false, error: 'Target email node not found in workflow graph' };
  }

  let apiKey = process.env.RESEND_API_KEY || '';
  let fromEmail = process.env.RESEND_FROM_EMAIL || '';

  const { data: integ } = await supabase
    .from('integrations')
    .select('config, is_enabled')
    .eq('workspace_id', session.workspaceId)
    .eq('provider', 'resend')
    .maybeSingle();

  if (integ?.is_enabled && integ.config?.apiKey) {
    apiKey = decryptSecret(integ.config.apiKey) || integ.config.apiKey;
    fromEmail = integ.config.fromEmail || fromEmail;
  }

  const emailProvider = new ResendEmailProvider(apiKey, fromEmail);
  if (!emailProvider.isConfigured()) {
    return { success: false, error: emailProvider.getMissingSetupInstructions() };
  }

  const subject = `[TEST] ${targetNode.data?.subject || 'Workflow Email Preview'}`;
  const htmlContent = `
    <div style="font-family: sans-serif; padding: 20px; border-left: 4px solid #1d4ed8; background: #f8fafc;">
      <p style="color: #1d4ed8; font-weight: bold; font-size: 12px; text-transform: uppercase;">Azraq Trips Workflow Test Preview</p>
      <p style="color: #64748b; font-size: 13px;">This test was explicitly sent to your account (${recipient}) from workflow "<strong>${wf.name}</strong>".</p>
      <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 16px 0;" />
      ${targetNode.data?.body_html || '<p>Hello from Azraq Trips!</p>'}
    </div>
  `;

  const sendRes = await emailProvider.sendCampaignBatch({
    workspaceId: session.workspaceId,
    campaignId: `test_node_${nodeId}`,
    subject,
    htmlContent,
    recipients: [{ contactId: session.user.id, email: recipient }],
  });

  if (sendRes.sentCount > 0) {
    return {
      success: true,
      message: `Test email successfully dispatched to ${recipient} (Provider ID: ${sendRes.results[0]?.messageId}).`,
    };
  }

  return {
    success: false,
    error: sendRes.results[0]?.error || 'Failed to dispatch test email',
  };
}

export async function getWorkflowExecutions(
  workspaceId: string,
  options?: {
    workflowId?: string;
    status?: string;
    limit?: number;
  }
): Promise<WorkflowExecution[]> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'automations:read',
  });

  const testStore = getTestStore();
  if (testStore) {
    let list = testStore.workflowExecutions.get(session.workspaceId) || [];
    if (options?.workflowId) {
      list = list.filter((e) => e.workflow_id === options.workflowId);
    }
    if (options?.status && options.status !== 'all') {
      list = list.filter((e) => e.status === options.status);
    }
    return list.slice(0, options?.limit || 50);
  }

  const supabase = await createClient();
  if (!supabase) return [];

  let query = supabase
    .from('workflow_executions')
    .select('*, workflow:automation_workflows(name)')
    .eq('workspace_id', session.workspaceId)
    .order('created_at', { ascending: false });

  if (options?.workflowId) {
    query = query.eq('workflow_id', options.workflowId);
  }
  if (options?.status && options.status !== 'all') {
    query = query.eq('status', options.status);
  }

  query = query.limit(options?.limit || 50);

  const { data, error } = await query;
  if (error || !data) {
    console.error('Error fetching executions:', error);
    return [];
  }

  return data as WorkflowExecution[];
}

export async function getExecutionDetail(
  workspaceId: string,
  executionId: string
): Promise<{ execution: WorkflowExecution; nodeExecutions: WorkflowNodeExecution[] } | null> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'automations:read',
  });

  const testStore = getTestStore();
  if (testStore) {
    const exec = (testStore.workflowExecutions.get(session.workspaceId) || []).find(
      (e) => e.id === executionId
    );
    if (!exec) return null;
    const nodeExecutions = (testStore.workflowNodeExecutions.get(session.workspaceId) || []).filter(
      (n) => n.execution_id === executionId
    );
    return { execution: exec, nodeExecutions };
  }

  const supabase = await createClient();
  if (!supabase) return null;

  const [execRes, nodesRes] = await Promise.all([
    supabase
      .from('workflow_executions')
      .select('*, workflow:automation_workflows(name)')
      .eq('workspace_id', session.workspaceId)
      .eq('id', executionId)
      .single(),
    supabase
      .from('workflow_node_executions')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('execution_id', executionId)
      .order('started_at', { ascending: true }),
  ]);

  if (execRes.error || !execRes.data) return null;

  return {
    execution: execRes.data as WorkflowExecution,
    nodeExecutions: (nodesRes.data || []) as WorkflowNodeExecution[],
  };
}

/**
 * Durable checkpoint retry: resumes from the failed checkpoint node using action-level idempotency
 * so already-completed upstream actions are NEVER duplicated.
 */
export async function retryExecution(
  workspaceId: string,
  executionId: string
): Promise<{ success: boolean; newExecutionId?: string; status?: string; error?: string }> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'automations:publish',
  });

  const testStore = getTestStore();
  let prevExec: WorkflowExecution | null = null;

  if (testStore) {
    prevExec =
      (testStore.workflowExecutions.get(session.workspaceId) || []).find(
        (e) => e.id === executionId
      ) || null;
  } else {
    const supabase = await createClient();
    if (!supabase) return { success: false, error: 'Database unconfigured' };
    const { data, error } = await supabase
      .from('workflow_executions')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('id', executionId)
      .single();
    if (!error && data) prevExec = data as WorkflowExecution;
  }

  if (!prevExec) return { success: false, error: 'Execution record not found' };

  const wf = await getWorkflow(session.workspaceId, prevExec.workflow_id);
  if (!wf) return { success: false, error: 'Associated workflow not found' };

  const graph: WorkflowGraph = {
    nodes: wf.nodes || [],
    edges: wf.edges || [],
  };

  const supabase = testStore ? null : await createClient();
  const execResult = await resumeWorkflowExecution({
    workspaceId: session.workspaceId,
    executionId,
    graph,
    workflowName: wf.name,
    mode: 'retry',
    supabase,
  });

  if (supabase) {
    await supabase.from('workflow_audit_logs').insert({
      workspace_id: session.workspaceId,
      workflow_id: wf.id,
      user_id: session.user.id,
      action: 'retried',
      version: prevExec.workflow_version,
      details: { executionId, status: execResult.status },
    });
  }

  try {
    revalidatePath('/automations');
  } catch {}
  return {
    success: execResult.success,
    newExecutionId: execResult.executionId,
    status: execResult.status,
    error: execResult.error,
  };
}

export async function pauseExecutionRun(
  workspaceId: string,
  executionId: string
): Promise<{ success: boolean; error?: string }> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'automations:publish',
  });

  const testStore = getTestStore();
  if (testStore) {
    const runs = testStore.workflowExecutions.get(session.workspaceId) || [];
    testStore.workflowExecutions.set(
      session.workspaceId,
      runs.map((r) =>
        r.id === executionId
          ? { ...r, status: 'paused', paused_at: new Date().toISOString() }
          : r
      )
    );
    return { success: true };
  }

  const supabase = await createClient();
  if (!supabase) return { success: false, error: 'Database unconfigured' };

  const { error } = await supabase
    .from('workflow_executions')
    .update({ status: 'paused', paused_at: new Date().toISOString() })
    .eq('workspace_id', session.workspaceId)
    .eq('id', executionId)
    .in('status', ['waiting', 'queued', 'running']);

  if (error) return { success: false, error: error.message };
  try {
    revalidatePath('/automations');
  } catch {}
  return { success: true };
}

export async function resumeExecutionRun(
  workspaceId: string,
  executionId: string
): Promise<{ success: boolean; status?: string; error?: string }> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'automations:publish',
  });

  const detail = await getExecutionDetail(session.workspaceId, executionId);
  if (!detail) return { success: false, error: 'Execution record not found' };

  const wf = await getWorkflow(session.workspaceId, detail.execution.workflow_id);
  if (!wf) return { success: false, error: 'Associated workflow not found' };

  const testStore = getTestStore();
  const supabase = testStore ? null : await createClient();
  const res = await resumeWorkflowExecution({
    workspaceId: session.workspaceId,
    executionId,
    graph: { nodes: wf.nodes || [], edges: wf.edges || [] },
    workflowName: wf.name,
    mode: 'manual_resume',
    supabase,
  });

  try {
    revalidatePath('/automations');
  } catch {}
  return { success: res.success, status: res.status, error: res.error };
}

export async function cancelExecutionRun(
  workspaceId: string,
  executionId: string
): Promise<{ success: boolean; error?: string }> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'automations:publish',
  });

  const testStore = getTestStore();
  if (testStore) {
    const runs = testStore.workflowExecutions.get(session.workspaceId) || [];
    testStore.workflowExecutions.set(
      session.workspaceId,
      runs.map((r) =>
        r.id === executionId
          ? { ...r, status: 'cancelled', completed_at: new Date().toISOString() }
          : r
      )
    );
    return { success: true };
  }

  const supabase = await createClient();
  if (!supabase) return { success: false, error: 'Database unconfigured' };

  const { error } = await supabase
    .from('workflow_executions')
    .update({ status: 'cancelled', completed_at: new Date().toISOString() })
    .eq('workspace_id', session.workspaceId)
    .eq('id', executionId);

  if (error) return { success: false, error: error.message };
  try {
    revalidatePath('/automations');
  } catch {}
  return { success: true };
}

/**
 * Global CRM & ERP Event Dispatcher
 */
export async function dispatchCrmEventTriggers(
  workspaceId: string,
  triggerType: AutomationTriggerType,
  entityId: string,
  context?: { contactId?: string; [key: string]: any }
): Promise<void> {
  const testStore = getTestStore();
  let workflows: any[] = [];
  const supabase = testStore ? null : await createClient();

  if (testStore) {
    workflows = (testStore.workflows.get(workspaceId) || []).filter((w) => w.is_active);
  } else if (supabase) {
    const { data } = await supabase
      .from('automation_workflows')
      .select('*')
      .eq('workspace_id', workspaceId)
      .eq('is_active', true);
    workflows = data || [];
  }

  if (workflows.length === 0) return;

  const matchingWorkflows = workflows.filter((wf: any) => {
    const actual = wf.trigger_config?.actual_trigger_type || wf.trigger_type;
    return actual === triggerType;
  });

  if (matchingWorkflows.length === 0) return;

  for (const wf of matchingWorkflows) {
    if (triggerType === 'deal_stage_changed' && wf.trigger_config?.target_stage) {
      if (
        wf.trigger_config.target_stage !== 'any' &&
        context?.to_stage !== wf.trigger_config.target_stage
      ) {
        continue;
      }
    }

    if (triggerType === 'tag_added' && wf.trigger_config?.tag) {
      if (context?.tag !== wf.trigger_config.tag) {
        continue;
      }
    }

    const graph: WorkflowGraph = {
      nodes: wf.nodes || [],
      edges: wf.edges || [],
    };

    if (graph.nodes.length === 0 && Array.isArray(wf.steps) && wf.steps.length > 0) {
      const converted = convertStepsToGraph(wf.trigger_type, wf.trigger_config, wf.steps);
      graph.nodes = converted.nodes;
      graph.edges = converted.edges;
    }

    const idempotencyKey = `wf_${wf.id}_${triggerType}_${entityId}_${context?.updateTimestamp || Date.now()}`;

    await executeWorkflowGraph({
      workspaceId,
      workflowId: wf.id,
      workflowName: wf.name,
      workflowVersion: wf.version || 1,
      graph,
      triggerType,
      triggerData: {
        entityId,
        ...context,
      },
      isDryRun: false,
      idempotencyKey,
      supabase,
    });
  }
}

export async function updateWorkflow(
  workspaceId: string,
  id: string,
  payload: Partial<AutomationWorkflow>
): Promise<{ success: boolean; workflow?: AutomationWorkflow; error?: string }> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission:
      payload.is_active !== undefined || payload.status !== undefined
        ? 'automations:publish'
        : 'automations:write',
  });

  const testStore = getTestStore();
  if (testStore) {
    const list = testStore.workflows.get(session.workspaceId) || [];
    const current = list.find((w) => w.id === id);
    if (!current) return { success: false, error: 'Workflow not found' };
    const updated = { ...current, ...payload, updated_at: new Date().toISOString() };
    testStore.workflows.set(
      session.workspaceId,
      list.map((w) => (w.id === id ? updated : w))
    );
    return { success: true, workflow: normalizeWorkflowRow(updated) };
  }

  const supabase = await createClient();
  if (!supabase) return { success: false, error: 'Database unconfigured' };

  const updateData: Record<string, any> = {
    updated_at: new Date().toISOString(),
  };

  if (payload.name !== undefined) updateData.name = payload.name.trim();
  if (payload.description !== undefined) updateData.description = payload.description?.trim() || null;
  if (payload.is_active !== undefined) {
    updateData.is_active = payload.is_active;
    updateData.status = payload.is_active ? 'active' : 'paused';
  }
  if (payload.status !== undefined) {
    updateData.status = payload.status;
    updateData.is_active = payload.status === 'active';
  }
  if (payload.nodes !== undefined) updateData.nodes = payload.nodes;
  if (payload.edges !== undefined) updateData.edges = payload.edges;
  if (payload.trigger_type !== undefined) {
    updateData.trigger_type = payload.trigger_type;
    updateData.trigger_config = {
      ...(payload.trigger_config || {}),
      actual_trigger_type: payload.trigger_type,
    };
  }

  let { data, error } = await supabase
    .from('automation_workflows')
    .update(updateData)
    .eq('workspace_id', session.workspaceId)
    .eq('id', id)
    .select()
    .single();

  if (error && (error.message.includes('automation_workflows_trigger_type_check') || error.code === '23514')) {
    if (payload.trigger_type) {
      updateData.trigger_type = 'contact_created';
      updateData.trigger_config = {
        ...(payload.trigger_config || {}),
        actual_trigger_type: payload.trigger_type,
      };
      const retry = await supabase
        .from('automation_workflows')
        .update(updateData)
        .eq('workspace_id', session.workspaceId)
        .eq('id', id)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }
  }

  if (error) return { success: false, error: error.message };

  try {
    revalidatePath('/automations');
  } catch {}
  return { success: true, workflow: normalizeWorkflowRow(data) };
}

export async function testRunWorkflow(
  workspaceId: string,
  workflowId: string,
  targetContactId?: string
) {
  return testRunWorkflowGraph(
    workspaceId,
    workflowId,
    targetContactId ? { contact_id: targetContactId } : undefined
  );
}

export async function getWorkflowLogs(workspaceId: string, workflowId?: string): Promise<AutomationLog[]> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'automations:read',
  });

  const executions = await getWorkflowExecutions(session.workspaceId, {
    workflowId,
    limit: 50,
  });

  return executions.map((d: any) => ({
    id: d.id,
    workspace_id: d.workspace_id,
    workflow_id: d.workflow_id,
    contact_id: d.trigger_data?.contact_id || null,
    status: d.status === 'succeeded' ? 'success' : d.status === 'failed' ? 'failed' : 'retrying',
    details: {
      isDryRun: d.is_dry_run,
      triggerType: d.trigger_type,
      durationMs: d.duration_ms,
      errorMessage: d.error_message,
    },
    executed_at: d.started_at,
    workflow: d.workflow,
  })) as AutomationLog[];
}
