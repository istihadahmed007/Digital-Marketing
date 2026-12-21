import {
  WorkflowGraph,
  WorkflowNode,
  ExecutionStatus,
  NodeExecutionStatus,
  WorkflowExecution,
  WorkflowNodeExecution,
} from '@/lib/types/automation-flow';
import { NODE_DEFINITIONS } from './node-registry';
import { resolveFieldValue } from './expression-resolver';
import { evaluateConditionRule, evaluateConditions } from './condition-evaluator';
import { validateWorkflowGraph } from './graph-validator';
import { computeDelayResumeAt } from './scheduler';
import { ResendEmailProvider, isValidEmail } from '@/lib/integrations/email/resend';
import { safeFetch, validateSafePublicUrl, isUnsafeIp } from '@/lib/security/ssrf';
import { decryptSecret } from '@/lib/security/crypto';
import { getTestStore } from '@/lib/security/test-mock-store';
import { SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';

const MAX_EXECUTION_STEPS = 50;

const SIDE_EFFECT_NODE_TYPES = new Set<string>([
  'create_task',
  'update_contact',
  'add_remove_tag',
  'update_deal_stage',
  'send_email',
  'webhook_request',
  'send_notification',
  'assign_lead',
  'generate_receipt',
]);

const TRANSACTIONAL_TRIGGER_TYPES = new Set<string>([
  'enquiry_received',
  'quotation_created',
  'booking_confirmed',
  'visa_updated',
  'payment_received',
  'invoice_due_soon',
  'invoice_overdue',
  'travel_approaching',
]);

/**
 * Checks whether an IP address or hostname is local or private.
 */
export function isPrivateIpAddress(ipOrHost: string): boolean {
  if (!ipOrHost) return true;
  const lower = ipOrHost.toLowerCase().trim();
  if (lower === 'localhost' || !lower.includes('.')) return true;
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(lower) || lower.includes(':')) {
    return isUnsafeIp(lower);
  }
  return false;
}

// In-memory idempotency deduplication cache (for dry-run / stateless callers)
const idempotencyKeyCache = new Set<string>();

export function clearInMemoryIdempotencyCacheForTests() {
  if (process.env.NODE_ENV === 'test') {
    idempotencyKeyCache.clear();
  }
}

export interface ExecuteGraphOptions {
  workspaceId: string;
  workflowId: string;
  workflowName: string;
  workflowVersion?: number;
  graph: WorkflowGraph;
  triggerType: string;
  triggerData: Record<string, any>;
  isDryRun?: boolean;
  idempotencyKey?: string;
  maxRetries?: number;
  supabase?: SupabaseClient | null;
}

export interface ExecutionResult {
  success: boolean;
  executionId?: string;
  status: ExecutionStatus;
  isDryRun: boolean;
  nodeExecutions: Array<{
    nodeId: string;
    nodeType: string;
    nodeLabel: string;
    status: NodeExecutionStatus;
    inputData: Record<string, any>;
    outputData: Record<string, any>;
    errorMessage?: string;
    durationMs?: number;
  }>;
  resumeAt?: string | null;
  checkpointNodeId?: string | null;
  error?: string;
  durationMs: number;
}

/**
 * Sanitizes and redacts sensitive credentials from execution logs.
 */
function sanitizeLogPayload(data: any): any {
  if (!data || typeof data !== 'object') return data;
  const clone = Array.isArray(data) ? [...data] : { ...data };

  for (const key of Object.keys(clone)) {
    const lowerKey = key.toLowerCase();
    if (
      lowerKey.includes('secret') ||
      lowerKey.includes('password') ||
      lowerKey.includes('token') ||
      lowerKey.includes('apikey') ||
      (lowerKey.includes('key') && lowerKey !== 'idempotency_key' && lowerKey !== 'idempotencykey')
    ) {
      if (typeof clone[key] === 'string' && clone[key].length > 4) {
        clone[key] = `${clone[key].slice(0, 3)}***REDACTED***`;
      }
    } else if (typeof clone[key] === 'object') {
      clone[key] = sanitizeLogPayload(clone[key]);
    }
  }

  return clone;
}

async function checkActionIdempotency(
  workspaceId: string,
  executionId: string,
  nodeId: string,
  supabase?: SupabaseClient | null
): Promise<Record<string, any> | null> {
  const actionKey = `${executionId}:${nodeId}`;
  const testStore = getTestStore();

  if (!supabase && testStore) {
    const wsMap = testStore.workflowActionIdempotency.get(workspaceId);
    const cached = wsMap?.get(actionKey);
    return cached || null;
  }

  if (supabase) {
    const { data } = await supabase
      .from('workflow_action_idempotency')
      .select('result_payload')
      .eq('workspace_id', workspaceId)
      .eq('idempotency_key', actionKey)
      .maybeSingle();

    if (data) {
      return (data.result_payload as Record<string, any>) || { skipped: true };
    }
  }

  return null;
}

async function recordActionIdempotency(
  workspaceId: string,
  executionId: string,
  nodeId: string,
  nodeType: string,
  resultPayload: Record<string, any>,
  supabase?: SupabaseClient | null
): Promise<void> {
  const actionKey = `${executionId}:${nodeId}`;
  const testStore = getTestStore();

  if (!supabase && testStore) {
    let wsMap = testStore.workflowActionIdempotency.get(workspaceId);
    if (!wsMap) {
      wsMap = new Map();
      testStore.workflowActionIdempotency.set(workspaceId, wsMap);
    }
    wsMap.set(actionKey, resultPayload);
    return;
  }

  if (supabase) {
    try {
      await supabase.from('workflow_action_idempotency').upsert(
        {
          workspace_id: workspaceId,
          execution_id: executionId,
          node_id: nodeId,
          action_type: nodeType,
          idempotency_key: actionKey,
          result_payload: sanitizeLogPayload(resultPayload),
        },
        { onConflict: 'workspace_id,idempotency_key' }
      );
    } catch {
      // Non-fatal if migration hasn't applied yet
    }
  }
}

async function persistNodeTrace(
  params: {
    workspaceId: string;
    executionId: string;
    node: WorkflowNode;
    nodeLabel: string;
    status: NodeExecutionStatus;
    inputData: Record<string, any>;
    outputData: Record<string, any>;
    errorMessage?: string;
    durationMs: number;
  },
  supabase?: SupabaseClient | null
) {
  const trace: WorkflowNodeExecution = {
    id: crypto.randomUUID(),
    workspace_id: params.workspaceId,
    execution_id: params.executionId,
    node_id: params.node.id,
    node_type: params.node.type,
    node_label: params.nodeLabel,
    status: params.status,
    input_data: sanitizeLogPayload(params.inputData),
    output_data: sanitizeLogPayload(params.outputData),
    error_message: params.errorMessage || null,
    started_at: new Date().toISOString(),
    completed_at: new Date().toISOString(),
    duration_ms: params.durationMs,
    created_at: new Date().toISOString(),
  };

  const testStore = getTestStore();
  if (!supabase && testStore) {
    const list = testStore.workflowNodeExecutions.get(params.workspaceId) || [];
    list.push(trace);
    testStore.workflowNodeExecutions.set(params.workspaceId, list);
    return;
  }

  if (supabase && !params.executionId.startsWith('mock_')) {
    await supabase.from('workflow_node_executions').insert({
      workspace_id: params.workspaceId,
      execution_id: params.executionId,
      node_id: params.node.id,
      node_type: params.node.type,
      node_label: params.nodeLabel,
      status: params.status,
      input_data: trace.input_data,
      output_data: trace.output_data,
      error_message: trace.error_message,
      duration_ms: params.durationMs,
      completed_at: trace.completed_at,
    });
  }
}

async function runGraphFromQueue(params: {
  workspaceId: string;
  workflowId: string;
  workflowName: string;
  workflowVersion: number;
  executionId: string;
  graph: WorkflowGraph;
  triggerType: string;
  isDryRun: boolean;
  initialQueue: Array<{ nodeId: string; incomingHandle?: string }>;
  context: Record<string, any>;
  currentRetryCount: number;
  maxRetries: number;
  startTime: number;
  supabase?: SupabaseClient | null;
}): Promise<ExecutionResult> {
  const {
    workspaceId,
    workflowId,
    workflowName,
    executionId,
    graph,
    triggerType,
    isDryRun,
    initialQueue,
    context,
    currentRetryCount,
    maxRetries,
    startTime,
    supabase,
  } = params;

  const nodes = graph.nodes || [];
  const edges = graph.edges || [];
  const nodeMap = new Map<string, WorkflowNode>();
  for (const n of nodes) nodeMap.set(n.id, n);

  const executedNodes: ExecutionResult['nodeExecutions'] = [];
  let overallSuccess = true;
  let overallStatus: ExecutionStatus = 'succeeded';
  let failureReason: string | undefined;
  let checkpointNodeId: string | null = null;
  let resumeAfterNodeIds: string[] = [];
  let resumeAt: string | null = null;
  let nextRetryAt: string | null = null;

  const queue = [...initialQueue];
  let stepCount = 0;
  let emailProvider: ResendEmailProvider | null = null;
  const testStore = getTestStore();

  while (queue.length > 0) {
    if (stepCount >= MAX_EXECUTION_STEPS) {
      overallSuccess = false;
      overallStatus = 'failed';
      failureReason = `Execution exceeded safety limit of ${MAX_EXECUTION_STEPS} steps.`;
      break;
    }

    const { nodeId } = queue.shift()!;
    const node = nodeMap.get(nodeId);
    if (!node || node.disabled) continue;

    stepCount++;
    const nodeStartTime = Date.now();
    const nodeDef = NODE_DEFINITIONS[node.type];
    const nodeLabel = node.label || nodeDef?.label || node.id;

    let nodeStatus: NodeExecutionStatus = 'succeeded';
    let nodeError: string | undefined;
    const nodeInput: Record<string, any> = { ...node.data };
    let nodeOutput: Record<string, any> = {};
    let chosenNextHandle = 'output';

    // Action-level idempotency check (live runs & testStore live runs)
    if (!isDryRun && SIDE_EFFECT_NODE_TYPES.has(node.type)) {
      const priorOutput = await checkActionIdempotency(
        workspaceId,
        executionId,
        node.id,
        supabase
      );
      if (priorOutput) {
        nodeStatus = 'skipped';
        nodeOutput = { ...priorOutput, idempotencySkipped: true };
        context.nodes[node.id] = { type: node.type, output: nodeOutput };
        const dur = Date.now() - nodeStartTime;
        executedNodes.push({
          nodeId: node.id,
          nodeType: node.type,
          nodeLabel,
          status: nodeStatus,
          inputData: sanitizeLogPayload(nodeInput),
          outputData: sanitizeLogPayload(nodeOutput),
          durationMs: dur,
        });
        await persistNodeTrace(
          {
            workspaceId,
            executionId,
            node,
            nodeLabel,
            status: nodeStatus,
            inputData: nodeInput,
            outputData: nodeOutput,
            durationMs: dur,
          },
          supabase
        );
        const outgoingEdges = edges.filter((e) => e.source === node.id);
        for (const edge of outgoingEdges) queue.push({ nodeId: edge.target });
        continue;
      }
    }

    try {
      switch (node.type) {
        // --- TRIGGERS (Original + ERP) ---
        case 'manual':
        case 'contact_created':
        case 'contact_updated':
        case 'form_submission':
        case 'deal_stage_changed':
        case 'tag_added':
        case 'schedule':
        case 'chat_message':
        case 'webhook_incoming':
        case 'enquiry_received':
        case 'lead_inactive':
        case 'quotation_created':
        case 'quotation_unaccepted':
        case 'booking_confirmed':
        case 'visa_updated':
        case 'payment_received':
        case 'invoice_due_soon':
        case 'invoice_overdue':
        case 'travel_approaching':
        case 'supplier_payment_due': {
          nodeOutput = { ...(context.trigger || {}) };
          break;
        }

        // --- ACTIONS ---
        case 'create_task': {
          const rawTitle = node.data?.task_title || node.data?.title || 'Follow up task';
          const taskTitle = resolveFieldValue(rawTitle, context);
          const priority = node.data?.priority || 'high';
          const dueInDays = Number(node.data?.due_in_days ?? node.data?.due_days ?? 2);
          const contactId = context.trigger?.contact?.id || context.trigger?.contact_id || null;

          if (isDryRun) {
            nodeOutput = {
              simulated: true,
              task: { title: taskTitle, priority, dueInDays },
              taskTitle,
              priority,
              dueInDays,
              action: `[DRY RUN] Would create CRM task "${taskTitle}" with priority ${priority}`,
            };
          } else if (!supabase && testStore) {
            const taskId = crypto.randomUUID();
            const existing = testStore.tasks.get(workspaceId) || [];
            existing.unshift({
              id: taskId,
              workspace_id: workspaceId,
              contact_id: contactId,
              company_id: null,
              deal_id: null,
              assigned_to: context.trigger?.assigned_to || null,
              title: taskTitle,
              description: null,
              priority,
              status: 'pending',
              due_date: new Date(Date.now() + 86400000 * dueInDays).toISOString(),
              created_by: null,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            });
            testStore.tasks.set(workspaceId, existing);
            nodeOutput = { taskId, taskTitle, priority };
          } else {
            if (!supabase) throw new Error('Database client required for live task creation.');
            const { data: taskData, error: taskErr } = await supabase
              .from('tasks')
              .insert({
                workspace_id: workspaceId,
                contact_id: contactId,
                title: taskTitle,
                priority,
                status: 'pending',
                due_date: new Date(Date.now() + 86400000 * dueInDays).toISOString(),
              })
              .select('id')
              .single();

            if (taskErr) throw new Error(`Failed to create task: ${taskErr.message}`);
            nodeOutput = { taskId: taskData?.id, taskTitle, priority };
          }
          break;
        }

        case 'update_contact': {
          const contactId = context.trigger?.contact?.id || context.trigger?.contact_id;
          if (!contactId) throw new Error('No contact found in execution context to update.');

          const updates: Record<string, any> = {};
          if (node.data?.lifecycle_stage) updates.lifecycle_stage = node.data.lifecycle_stage;
          if (node.data?.lead_status) updates.lead_status = node.data.lead_status;

          const rawNote = node.data?.custom_notes;
          const noteText = rawNote ? resolveFieldValue(rawNote, context) : '';

          if (isDryRun) {
            nodeOutput = {
              simulated: true,
              contactId,
              updates,
              noteText,
              action: `[DRY RUN] Would update contact ${contactId} attributes: ${JSON.stringify(updates)}`,
            };
          } else if (!supabase && testStore) {
            const list = testStore.contacts.get(workspaceId) || [];
            testStore.contacts.set(
              workspaceId,
              list.map((c) => (c.id === contactId ? { ...c, ...updates, updated_at: new Date().toISOString() } : c))
            );
            nodeOutput = { contactId, updatedFields: Object.keys(updates), noteAdded: Boolean(noteText) };
          } else {
            if (!supabase) throw new Error('Database client required for live contact update.');
            if (Object.keys(updates).length > 0) {
              const { error: updErr } = await supabase
                .from('contacts')
                .update(updates)
                .eq('workspace_id', workspaceId)
                .eq('id', contactId);

              if (updErr) throw new Error(`Failed to update contact: ${updErr.message}`);
            }

            if (noteText) {
              await supabase.from('activities').insert({
                workspace_id: workspaceId,
                contact_id: contactId,
                type: 'note',
                title: `Automated Workflow Note: ${workflowName}`,
                description: noteText,
              });
            }

            nodeOutput = { contactId, updatedFields: Object.keys(updates), noteAdded: Boolean(noteText) };
          }
          break;
        }

        case 'add_remove_tag': {
          const contactId = context.trigger?.contact?.id || context.trigger?.contact_id;
          if (!contactId) throw new Error('No contact found in execution context for tag operation.');

          const tag = String(resolveFieldValue(node.data?.tag, context)).trim();
          if (!tag) throw new Error('Tag name is required.');
          const operation = node.data?.operation || 'add';

          if (isDryRun) {
            nodeOutput = {
              simulated: true,
              contactId,
              tag,
              operation,
              action: `[DRY RUN] Would ${operation} tag "${tag}" on contact ${contactId}`,
            };
          } else if (!supabase && testStore) {
            const list = testStore.contacts.get(workspaceId) || [];
            let resultTags: string[] = [];
            testStore.contacts.set(
              workspaceId,
              list.map((c) => {
                if (c.id !== contactId) return c;
                const curr = Array.isArray(c.tags) ? [...c.tags] : [];
                resultTags =
                  operation === 'add'
                    ? curr.includes(tag)
                      ? curr
                      : [...curr, tag]
                    : curr.filter((t) => t !== tag);
                return { ...c, tags: resultTags };
              })
            );
            nodeOutput = { contactId, tag, operation, tags: resultTags };
          } else {
            if (!supabase) throw new Error('Database client required for live tag operation.');
            const { data: contact } = await supabase
              .from('contacts')
              .select('tags')
              .eq('workspace_id', workspaceId)
              .eq('id', contactId)
              .single();

            const currentTags: string[] = Array.isArray(contact?.tags) ? contact.tags : [];
            let newTags = [...currentTags];

            if (operation === 'add') {
              if (!newTags.includes(tag)) newTags.push(tag);
            } else {
              newTags = newTags.filter((t) => t !== tag);
            }

            const { error: tagErr } = await supabase
              .from('contacts')
              .update({ tags: newTags })
              .eq('workspace_id', workspaceId)
              .eq('id', contactId);

            if (tagErr) throw new Error(`Failed to update tags: ${tagErr.message}`);
            nodeOutput = { contactId, tag, operation, tags: newTags };
          }
          break;
        }

        case 'update_deal_stage': {
          const dealId = context.trigger?.deal?.id || context.trigger?.deal_id;
          if (!dealId) throw new Error('No deal associated with execution event to update.');

          const stage = node.data?.stage || 'qualified';
          if (isDryRun) {
            nodeOutput = {
              simulated: true,
              dealId,
              stage,
              action: `[DRY RUN] Would update deal ${dealId} to stage "${stage}"`,
            };
          } else if (!supabase && testStore) {
            const deals = testStore.deals.get(workspaceId) || [];
            testStore.deals.set(
              workspaceId,
              deals.map((d) => (d.id === dealId ? { ...d, stage } : d))
            );
            nodeOutput = { dealId, updatedStage: stage };
          } else {
            if (!supabase) throw new Error('Database client required for live deal update.');
            const { error: dealErr } = await supabase
              .from('deals')
              .update({ stage })
              .eq('workspace_id', workspaceId)
              .eq('id', dealId);

            if (dealErr) throw new Error(`Failed to update deal stage: ${dealErr.message}`);

            await supabase.from('deal_stage_history').insert({
              workspace_id: workspaceId,
              deal_id: dealId,
              to_stage: stage,
            });

            nodeOutput = { dealId, updatedStage: stage };
          }
          break;
        }

        case 'send_email': {
          const rawSubject = node.data?.subject || '';
          const subject = resolveFieldValue(rawSubject, context);
          const rawBody = node.data?.body_html || '';
          const bodyHtml = resolveFieldValue(rawBody, context);

          const rawTo = node.data?.to ? resolveFieldValue(node.data.to, context) : '';
          const recipientEmail =
            rawTo ||
            context.trigger?.contact?.email ||
            context.trigger?.email ||
            context.trigger?.contact_email;

          if (isDryRun) {
            nodeOutput = {
              simulated: true,
              recipient: recipientEmail,
              subject,
              bodyPreview: typeof bodyHtml === 'string' ? bodyHtml.slice(0, 100) : '',
              action: `[DRY RUN] Would dispatch email "${subject}" to ${recipientEmail}`,
            };
            break;
          }

          const consentStatus = context.trigger?.contact?.consent_status || context.trigger?.consent_status;
          const isTransactional =
            Boolean(node.data?.is_transactional) ||
            TRANSACTIONAL_TRIGGER_TYPES.has(triggerType);

          if (!recipientEmail || !isValidEmail(recipientEmail)) {
            throw new Error(`Recipient email address is invalid or missing (${recipientEmail || 'none'}).`);
          }

          if (!isTransactional && consentStatus && consentStatus !== 'opted_in') {
            throw new Error(
              `Contact "${recipientEmail}" has consent_status "${consentStatus}". Marketing email sends require "opted_in".`
            );
          }

          if (!supabase && testStore) {
            // In testStore without real network client, record simulated delivery trace cleanly if configured or throw if explicitly testing failure
            if (context.trigger?._forceEmailFailure) {
              throw new Error('Simulated email delivery provider failure');
            }
            nodeOutput = {
              messageId: `test_msg_${crypto.randomUUID().slice(0, 8)}`,
              recipient: recipientEmail,
              subject,
              isTransactional,
            };
            break;
          }

          if (!emailProvider) {
            let apiKey = process.env.RESEND_API_KEY || '';
            let fromEmail = process.env.RESEND_FROM_EMAIL || '';

            if (supabase) {
              const { data: integ } = await supabase
                .from('integrations')
                .select('config, is_enabled')
                .eq('workspace_id', workspaceId)
                .eq('provider', 'resend')
                .maybeSingle();

              if (integ?.is_enabled && integ.config?.apiKey) {
                apiKey = decryptSecret(integ.config.apiKey) || integ.config.apiKey;
                fromEmail = integ.config.fromEmail || fromEmail;
              }
            }

            emailProvider = new ResendEmailProvider(apiKey, fromEmail);
          }

          if (!emailProvider.isConfigured()) {
            throw new Error(emailProvider.getMissingSetupInstructions());
          }
          const sendResult = await emailProvider.sendCampaignBatch({
            workspaceId,
            campaignId: `flow_${workflowId}`,
            subject,
            htmlContent: bodyHtml,
            recipients: [{ contactId: context.trigger?.contact?.id, email: recipientEmail }],
          });

          if (sendResult.sentCount === 0) {
            throw new Error(sendResult.results[0]?.error || 'Failed to dispatch email via Resend.');
          }

          nodeOutput = {
            messageId: sendResult.results[0]?.messageId,
            recipient: recipientEmail,
            subject,
          };
          break;
        }

        case 'send_notification': {
          const audience: 'internal' | 'customer' =
            node.data?.audience === 'customer' ? 'customer' : 'internal';
          const category = node.data?.category || 'automation';
          const title = resolveFieldValue(node.data?.title || 'Workflow Notification', context);
          const message = resolveFieldValue(node.data?.message || '', context);
          const actionUrl = node.data?.action_url
            ? resolveFieldValue(node.data.action_url, context)
            : '/dashboard';
          const contactId = context.trigger?.contact?.id || context.trigger?.contact_id || null;
          const recipientUserId =
            audience === 'internal'
              ? context.trigger?.assigned_to || context.trigger?.employee_id || null
              : null;

          if (isDryRun) {
            nodeOutput = {
              simulated: true,
              audience,
              category,
              title,
              message,
              actionUrl,
            };
          } else if (!supabase && testStore) {
            const notifId = crypto.randomUUID();
            const list = testStore.notifications.get(workspaceId) || [];
            list.unshift({
              id: notifId,
              workspace_id: workspaceId,
              recipient_user_id: recipientUserId,
              contact_id: contactId,
              audience,
              category,
              title,
              message,
              action_url: actionUrl,
              is_read: false,
              created_at: new Date().toISOString(),
            });
            testStore.notifications.set(workspaceId, list);
            nodeOutput = { notificationId: notifId, audience, title };
          } else {
            if (!supabase) throw new Error('Database client required to send notification.');
            const { data: notif, error: notifErr } = await supabase
              .from('notifications')
              .insert({
                workspace_id: workspaceId,
                recipient_user_id: recipientUserId,
                contact_id: contactId,
                audience,
                category,
                title,
                message,
                action_url: actionUrl,
                is_read: false,
              })
              .select('id')
              .single();
            if (notifErr) throw new Error(`Failed to send notification: ${notifErr.message}`);
            nodeOutput = { notificationId: notif?.id, audience, title };
          }
          break;
        }

        case 'assign_lead': {
          const contactId = context.trigger?.contact?.id || context.trigger?.contact_id || null;
          const enquiryId = context.trigger?.enquiry_id || null;
          const strategy = node.data?.strategy || 'round_robin';
          let assignedEmployeeId = String(node.data?.employee_id || '').trim() || null;

          if (isDryRun) {
            nodeOutput = {
              simulated: true,
              strategy,
              assignedEmployeeId: assignedEmployeeId || 'round-robin-staff',
              contactId,
              enquiryId,
            };
            break;
          }

          if (!supabase && testStore) {
            assignedEmployeeId = assignedEmployeeId || 'staff-consultant-1';
            if (contactId) {
              const contacts = testStore.contacts.get(workspaceId) || [];
              testStore.contacts.set(
                workspaceId,
                contacts.map((c) => (c.id === contactId ? { ...c, assigned_to: assignedEmployeeId } : c))
              );
            }
            if (enquiryId) {
              const enqs = testStore.enquiries.get(workspaceId) || [];
              testStore.enquiries.set(
                workspaceId,
                enqs.map((e) => (e.id === enquiryId ? { ...e, assigned_to: assignedEmployeeId } : e))
              );
            }
            context.trigger.assigned_to = assignedEmployeeId;
            nodeOutput = { assignedEmployeeId, contactId, enquiryId };
            break;
          }

          if (!supabase) throw new Error('Database client required to assign lead.');

          if (!assignedEmployeeId && strategy === 'round_robin') {
            const { data: staffMembers } = await supabase
              .from('workspace_members')
              .select('user_id, role')
              .eq('workspace_id', workspaceId)
              .eq('is_active', true)
              .in('role', ['sales', 'travel_consultant', 'admin', 'owner', 'member']);

            if (staffMembers && staffMembers.length > 0) {
              const index = Math.floor(Date.now() / 1000) % staffMembers.length;
              assignedEmployeeId = staffMembers[index].user_id;
            }
          }

          if (assignedEmployeeId) {
            if (contactId) {
              await supabase
                .from('contacts')
                .update({ assigned_to: assignedEmployeeId })
                .eq('workspace_id', workspaceId)
                .eq('id', contactId);
            }
            if (enquiryId) {
              await supabase
                .from('customer_enquiries')
                .update({ assigned_to: assignedEmployeeId })
                .eq('workspace_id', workspaceId)
                .eq('id', enquiryId);
            }
            context.trigger.assigned_to = assignedEmployeeId;
          }

          nodeOutput = { assignedEmployeeId, contactId, enquiryId };
          break;
        }

        case 'generate_receipt': {
          const paymentId = resolveFieldValue(
            node.data?.payment_id || '{{trigger.payment_id}}',
            context
          );
          if (isDryRun) {
            nodeOutput = {
              simulated: true,
              paymentId,
              action: `[DRY RUN] Would verify or issue payment receipt for ${paymentId}`,
            };
            break;
          }

          if (!paymentId || String(paymentId).includes('{{')) {
            throw new Error('No valid payment_id available in workflow trigger context.');
          }

          if (!supabase && testStore) {
            const receipts = testStore.receipts.get(workspaceId) || [];
            const existing = receipts.find((r) => r.payment_id === paymentId);
            if (existing) {
              nodeOutput = { receiptId: existing.id, receiptNumber: existing.receipt_number, alreadyIssued: true };
            } else {
              const pay = (testStore.payments.get(workspaceId) || []).find((p) => p.id === paymentId);
              if (!pay) throw new Error(`Payment ${paymentId} not found.`);
              const recNumber = `RCP-${Date.now().toString().slice(-6)}`;
              const recId = crypto.randomUUID();
              receipts.unshift({
                id: recId,
                workspace_id: workspaceId,
                receipt_number: recNumber,
                payment_id: pay.id,
                invoice_id: pay.invoice_id,
                contact_id: pay.contact_id || '',
                amount: pay.amount,
                currency: pay.currency,
                payment_method: pay.payment_method,
                issued_at: new Date().toISOString(),
                notes: pay.notes || null,
              });
              testStore.receipts.set(workspaceId, receipts);
              nodeOutput = { receiptId: recId, receiptNumber: recNumber, alreadyIssued: false };
            }
            break;
          }

          if (!supabase) throw new Error('Database client required to verify receipt.');
          const { data: existingReceipt } = await supabase
            .from('receipts')
            .select('id, receipt_number')
            .eq('workspace_id', workspaceId)
            .eq('payment_id', paymentId)
            .maybeSingle();

          if (existingReceipt) {
            nodeOutput = {
              receiptId: existingReceipt.id,
              receiptNumber: existingReceipt.receipt_number,
              alreadyIssued: true,
            };
          } else {
            const { data: pay } = await supabase
              .from('payments')
              .select('*')
              .eq('workspace_id', workspaceId)
              .eq('id', paymentId)
              .maybeSingle();

            if (!pay) throw new Error(`Payment ${paymentId} not found.`);
            const recNumber = `RCP-${Date.now().toString().slice(-6)}`;
            const { data: newRec, error: recErr } = await supabase
              .from('receipts')
              .insert({
                workspace_id: workspaceId,
                receipt_number: recNumber,
                payment_id: pay.id,
                invoice_id: pay.invoice_id,
                contact_id: pay.contact_id,
                amount: pay.amount,
                currency: pay.currency,
              })
              .select('id, receipt_number')
              .single();

            if (recErr) throw new Error(`Failed to generate receipt: ${recErr.message}`);
            nodeOutput = { receiptId: newRec?.id, receiptNumber: newRec?.receipt_number, alreadyIssued: false };
          }
          break;
        }

        case 'webhook_request': {
          const rawUrl = node.data?.url || '';
          const targetUrl = resolveFieldValue(rawUrl, context);

          if (!targetUrl) throw new Error('Webhook destination URL is required.');

          const ssrfCheck = await validateSafePublicUrl(targetUrl);
          if (!ssrfCheck.safe) {
            throw new Error(`SSRF Block: Destination rejected: ${ssrfCheck.error}`);
          }

          let headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (node.data?.custom_headers) {
            try {
              const parsedHeaders =
                typeof node.data.custom_headers === 'string'
                  ? JSON.parse(node.data.custom_headers)
                  : node.data.custom_headers;
              headers = { ...headers, ...parsedHeaders };
            } catch {
              // Ignore header parsing error
            }
          }

          if (isDryRun) {
            nodeOutput = {
              simulated: true,
              targetUrl,
              action: `[DRY RUN] SSRF passed. Would dispatch POST request to ${targetUrl}`,
            };
          } else {
            const res = await safeFetch(targetUrl, {
              method: 'POST',
              headers,
              body: JSON.stringify({
                event: triggerType,
                workflow_id: workflowId,
                data: sanitizeLogPayload(context.trigger),
                timestamp: new Date().toISOString(),
              }),
              timeoutMs: 6000,
            });

            if (!res.ok) {
              throw new Error(`HTTP Webhook failed with status ${res.status} (${res.statusText})`);
            }

            nodeOutput = { status: res.status, ok: true };
          }
          break;
        }

        // --- LOGIC ---
        case 'if_else': {
          let conditionPassed = false;
          if (Array.isArray(node.data?.rules) && node.data.rules.length > 0) {
            conditionPassed = evaluateConditions(
              node.data.rules,
              node.data?.logical_operator || 'AND',
              context
            );
          } else {
            conditionPassed = evaluateConditionRule(
              {
                field: node.data?.field || '',
                operator: node.data?.operator || 'equals',
                value: node.data?.value,
              },
              context
            );
          }

          chosenNextHandle = conditionPassed ? 'true' : 'false';
          nodeOutput = {
            result: conditionPassed,
            branch: chosenNextHandle,
            rules: node.data?.rules,
            operator: node.data?.logical_operator || node.data?.operator,
          };
          break;
        }

        case 'delay': {
          const amount = Number(node.data?.amount ?? node.data?.delay_duration ?? 1);
          const unit = node.data?.unit || node.data?.delay_unit || 'hours';
          const calculatedResumeAt = computeDelayResumeAt(amount, unit);
          nodeOutput = {
            delayAmount: amount,
            delayUnit: unit,
            resumeAt: calculatedResumeAt,
          };

          if (!isDryRun) {
            overallStatus = 'waiting';
            nodeStatus = 'waiting';
            checkpointNodeId = node.id;
            resumeAt = calculatedResumeAt;
            const downstreamIds = edges
              .filter((e) => e.source === node.id)
              .map((e) => e.target);
            const queuedIds = queue.map((q) => q.nodeId);
            resumeAfterNodeIds = Array.from(new Set([...downstreamIds, ...queuedIds]));
          }
          break;
        }

        case 'end_workflow': {
          nodeOutput = { completed: true, reason: node.data?.reason || 'Workflow completed' };
          break;
        }

        default:
          throw new Error(`Unsupported node execution type: "${node.type}".`);
      }

      // Record action-level idempotency after successful side effect
      if (!isDryRun && SIDE_EFFECT_NODE_TYPES.has(node.type)) {
        await recordActionIdempotency(
          workspaceId,
          executionId,
          node.id,
          node.type,
          nodeOutput,
          supabase
        );
      }
    } catch (err: any) {
      nodeStatus = 'failed';
      nodeError = err.message || 'Execution error';
      overallSuccess = false;
      overallStatus = 'failed';
      failureReason = `Node "${nodeLabel}" failed: ${nodeError}`;
      checkpointNodeId = node.id;
      const queuedIds = queue.map((q) => q.nodeId);
      resumeAfterNodeIds = Array.from(new Set([node.id, ...queuedIds]));
      if (currentRetryCount < maxRetries) {
        const delayMs = Math.min(3600_000, 60_000 * Math.pow(2, currentRetryCount));
        nextRetryAt = new Date(Date.now() + delayMs).toISOString();
      }
    }

    const nodeDuration = Date.now() - nodeStartTime;

    context.nodes[node.id] = {
      type: node.type,
      output: nodeOutput,
    };

    executedNodes.push({
      nodeId: node.id,
      nodeType: node.type,
      nodeLabel,
      status: nodeStatus,
      inputData: sanitizeLogPayload(nodeInput),
      outputData: sanitizeLogPayload(nodeOutput),
      errorMessage: nodeError,
      durationMs: nodeDuration,
    });

    if (!isDryRun) {
      await persistNodeTrace(
        {
          workspaceId,
          executionId,
          node,
          nodeLabel,
          status: nodeStatus,
          inputData: nodeInput,
          outputData: nodeOutput,
          errorMessage: nodeError,
          durationMs: nodeDuration,
        },
        supabase
      );
    }

    if (nodeStatus === 'failed' || nodeStatus === 'waiting') {
      // Stop processing queue and persist checkpoint cleanly
      break;
    }

    if (node.type === 'end_workflow') {
      continue;
    }

    const outgoingEdges = edges.filter((e) => {
      if (e.source !== node.id) return false;
      if (node.type === 'if_else') {
        return (e.sourceHandle || 'true') === chosenNextHandle;
      }
      return true;
    });

    for (const edge of outgoingEdges) {
      queue.push({ nodeId: edge.target });
    }
  }

  const totalDuration = Date.now() - startTime;

  if (!isDryRun) {
    const updateFields: Record<string, any> = {
      status: overallStatus,
      error_message: failureReason || null,
      duration_ms: totalDuration,
      checkpoint_node_id: overallStatus === 'succeeded' ? null : checkpointNodeId,
      resume_after_node_ids: overallStatus === 'succeeded' ? [] : resumeAfterNodeIds,
      resume_at: overallStatus === 'waiting' ? resumeAt : null,
      next_retry_at:
        overallStatus === 'waiting'
          ? resumeAt
          : overallStatus === 'failed'
          ? nextRetryAt
          : null,
      execution_context: context,
      completed_at: overallStatus === 'waiting' ? null : new Date().toISOString(),
    };

    if (!supabase && testStore) {
      const runs = testStore.workflowExecutions.get(workspaceId) || [];
      testStore.workflowExecutions.set(
        workspaceId,
        runs.map((r) => (r.id === executionId ? { ...r, ...updateFields } : r))
      );
    } else if (supabase && !executionId.startsWith('mock_')) {
      await supabase
        .from('workflow_executions')
        .update(updateFields)
        .eq('id', executionId);

      await supabase
        .from('automation_workflows')
        .update({ last_executed_at: new Date().toISOString() })
        .eq('id', workflowId);
    }
  }

  return {
    success: overallSuccess,
    executionId,
    status: overallStatus,
    isDryRun,
    nodeExecutions: executedNodes,
    resumeAt,
    checkpointNodeId,
    error: failureReason,
    durationMs: totalDuration,
  };
}

export async function executeWorkflowGraph(options: ExecuteGraphOptions): Promise<ExecutionResult> {
  const startTime = Date.now();
  const {
    workspaceId,
    workflowId,
    workflowName,
    workflowVersion = 1,
    graph,
    triggerType,
    triggerData,
    isDryRun = false,
    idempotencyKey = `exec_${workflowId}_${triggerType}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`,
    maxRetries = 3,
    supabase,
  } = options;

  // 1. Validate graph structure before execution
  const validation = validateWorkflowGraph(graph);
  if (!validation.isValid) {
    const errText = validation.errors.map((e) => e.message).join('; ');
    return {
      success: false,
      status: 'failed',
      isDryRun,
      nodeExecutions: [],
      error: `Workflow validation failed: ${errText}`,
      durationMs: Date.now() - startTime,
    };
  }

  const nodes = graph.nodes || [];
  const triggerNode = nodes.find((n) => NODE_DEFINITIONS[n.type]?.category === 'trigger');

  if (!triggerNode) {
    return {
      success: false,
      status: 'failed',
      isDryRun,
      nodeExecutions: [],
      error: 'No trigger node found in workflow graph.',
      durationMs: Date.now() - startTime,
    };
  }

  // 2. Execution-level Idempotency Check
  const testStore = getTestStore();

  if (isDryRun || (!supabase && !testStore)) {
    if (idempotencyKey) {
      if (idempotencyKeyCache.has(idempotencyKey)) {
        return {
          success: false,
          status: 'failed',
          isDryRun,
          nodeExecutions: [],
          error: `Duplicate execution prevented for idempotency key "${idempotencyKey}"`,
          durationMs: Date.now() - startTime,
        };
      }
      idempotencyKeyCache.add(idempotencyKey);
    }
  } else if (!isDryRun && !supabase && testStore) {
    const runs = testStore.workflowExecutions.get(workspaceId) || [];
    const existingRun = runs.find((r) => r.idempotency_key === idempotencyKey);
    if (existingRun) {
      return {
        success: true,
        executionId: existingRun.id,
        status: existingRun.status,
        isDryRun: false,
        nodeExecutions: [],
        error: `Skipped: Idempotency key "${idempotencyKey}" already processed.`,
        durationMs: Date.now() - startTime,
      };
    }
  } else if (!isDryRun && supabase) {
    const { data: existingRun } = await supabase
      .from('workflow_executions')
      .select('id, status')
      .eq('workspace_id', workspaceId)
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();

    if (existingRun) {
      return {
        success: true,
        executionId: existingRun.id,
        status: existingRun.status as ExecutionStatus,
        isDryRun,
        nodeExecutions: [],
        error: `Skipped: Idempotency key "${idempotencyKey}" already processed.`,
        durationMs: Date.now() - startTime,
      };
    }
  }

  // 3. Create workflow execution run record
  let executionId = `mock_exec_${crypto.randomUUID().slice(0, 8)}`;

  if (!isDryRun && !supabase && testStore) {
    executionId = crypto.randomUUID();
    const runs = testStore.workflowExecutions.get(workspaceId) || [];
    const newRun: WorkflowExecution = {
      id: executionId,
      workspace_id: workspaceId,
      workflow_id: workflowId,
      workflow_version: workflowVersion,
      trigger_type: triggerType,
      trigger_data: sanitizeLogPayload(triggerData),
      status: 'running',
      is_dry_run: false,
      idempotency_key: idempotencyKey,
      retry_count: 0,
      max_retries: maxRetries,
      next_retry_at: null,
      checkpoint_node_id: null,
      resume_after_node_ids: [],
      resume_at: null,
      execution_context: {},
      paused_at: null,
      started_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
    };
    runs.unshift(newRun);
    testStore.workflowExecutions.set(workspaceId, runs);
  } else if (!isDryRun && supabase) {
    const { data: runRecord, error: runErr } = await supabase
      .from('workflow_executions')
      .insert({
        workspace_id: workspaceId,
        workflow_id: workflowId,
        workflow_version: workflowVersion,
        trigger_type: triggerType,
        trigger_data: sanitizeLogPayload(triggerData),
        status: 'running',
        is_dry_run: false,
        idempotency_key: idempotencyKey,
        retry_count: 0,
        max_retries: maxRetries,
      })
      .select('id')
      .single();

    if (runErr || !runRecord) {
      return {
        success: false,
        status: 'failed',
        isDryRun,
        nodeExecutions: [],
        error: `Failed to initialize execution record: ${runErr?.message}`,
        durationMs: Date.now() - startTime,
      };
    }
    executionId = runRecord.id;
  }

  const context: Record<string, any> = {
    trigger: triggerData,
    workflow: {
      id: workflowId,
      name: workflowName,
      version: workflowVersion,
    },
    workspace_id: workspaceId,
    nodes: {},
  };

  return runGraphFromQueue({
    workspaceId,
    workflowId,
    workflowName,
    workflowVersion,
    executionId,
    graph,
    triggerType,
    isDryRun,
    initialQueue: [{ nodeId: triggerNode.id }],
    context,
    currentRetryCount: 0,
    maxRetries,
    startTime,
    supabase,
  });
}

/**
 * Resumes a durable execution from its persisted checkpoint (`resume_after_node_ids` + `execution_context`).
 * Used for both Wait/Delay node resumption and failed-node retry without repeating completed actions.
 */
export async function resumeWorkflowExecution(options: {
  workspaceId: string;
  executionId: string;
  graph: WorkflowGraph;
  workflowName: string;
  mode: 'delay_resume' | 'retry' | 'manual_resume';
  supabase?: SupabaseClient | null;
}): Promise<ExecutionResult> {
  const startTime = Date.now();
  const { workspaceId, executionId, graph, workflowName, mode, supabase } = options;
  const testStore = getTestStore();

  let exec: WorkflowExecution | null = null;
  if (!supabase && testStore) {
    exec =
      (testStore.workflowExecutions.get(workspaceId) || []).find(
        (e) => e.id === executionId
      ) || null;
  } else if (supabase) {
    const { data } = await supabase
      .from('workflow_executions')
      .select('*')
      .eq('workspace_id', workspaceId)
      .eq('id', executionId)
      .maybeSingle();
    exec = (data as WorkflowExecution) || null;
  }

  if (!exec) {
    return {
      success: false,
      executionId,
      status: 'failed',
      isDryRun: false,
      nodeExecutions: [],
      error: 'Execution record not found.',
      durationMs: Date.now() - startTime,
    };
  }

  if (exec.status === 'cancelled') {
    return {
      success: false,
      executionId,
      status: 'cancelled',
      isDryRun: false,
      nodeExecutions: [],
      error: 'Execution was cancelled and cannot be resumed.',
      durationMs: Date.now() - startTime,
    };
  }

  if (exec.status === 'paused' && mode === 'delay_resume') {
    return {
      success: true,
      executionId,
      status: 'paused',
      isDryRun: false,
      nodeExecutions: [],
      error: 'Execution is currently paused.',
      durationMs: Date.now() - startTime,
    };
  }

  const nextRetryCount =
    mode === 'retry' ? (exec.retry_count || 0) + 1 : exec.retry_count || 0;

  if (!supabase && testStore) {
    const runs = testStore.workflowExecutions.get(workspaceId) || [];
    testStore.workflowExecutions.set(
      workspaceId,
      runs.map((r) =>
        r.id === executionId
          ? {
              ...r,
              status: 'running',
              retry_count: nextRetryCount,
              paused_at: null,
              error_message: null,
            }
          : r
      )
    );
  } else if (supabase) {
    await supabase
      .from('workflow_executions')
      .update({
        status: 'running',
        retry_count: nextRetryCount,
        paused_at: null,
        error_message: null,
      })
      .eq('id', executionId);
  }

  const savedContext: Record<string, any> =
    exec.execution_context && Object.keys(exec.execution_context).length > 0
      ? { ...exec.execution_context }
      : {
          trigger: exec.trigger_data || {},
          workflow: {
            id: exec.workflow_id,
            name: workflowName,
            version: exec.workflow_version || 1,
          },
          workspace_id: workspaceId,
          nodes: {},
        };

  let resumeNodeIds: string[] = Array.isArray(exec.resume_after_node_ids)
    ? exec.resume_after_node_ids
    : [];

  if (resumeNodeIds.length === 0) {
    const triggerNode = (graph.nodes || []).find(
      (n) => NODE_DEFINITIONS[n.type]?.category === 'trigger'
    );
    if (triggerNode) resumeNodeIds = [triggerNode.id];
  }

  return runGraphFromQueue({
    workspaceId,
    workflowId: exec.workflow_id,
    workflowName,
    workflowVersion: exec.workflow_version || 1,
    executionId,
    graph,
    triggerType: exec.trigger_type,
    isDryRun: false,
    initialQueue: resumeNodeIds.map((nodeId) => ({ nodeId })),
    context: savedContext,
    currentRetryCount: nextRetryCount,
    maxRetries: exec.max_retries ?? 3,
    startTime,
    supabase,
  });
}
