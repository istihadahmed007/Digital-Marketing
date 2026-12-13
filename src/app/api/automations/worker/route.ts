import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  executeWorkflowGraph,
  resumeWorkflowExecution,
} from '@/lib/automations/execution-engine';
import {
  evaluateScheduleDue,
  getZonedDateParts,
} from '@/lib/automations/scheduler';
import { verifyCronAuthorization } from '@/lib/automations/worker-auth';
import { WorkflowGraph } from '@/lib/types/automation-flow';

const TIME_TRIGGER_TYPES = new Set([
  'lead_inactive',
  'quotation_unaccepted',
  'invoice_due_soon',
  'invoice_overdue',
  'travel_approaching',
  'supplier_payment_due',
]);

/**
 * Secured Automation Worker & Scheduler Endpoint
 * Processes durable delay checkpoints, failed retries with exponential backoff,
 * Asia/Dhaka scheduled workflows, and proactive ERP time-based triggers.
 */
export async function GET(request: NextRequest) {
  const authCheck = verifyCronAuthorization(
    request.headers.get('authorization'),
    process.env.CRON_SECRET
  );
  if (!authCheck.authorized) {
    return NextResponse.json(
      { success: false, error: authCheck.error },
      { status: authCheck.statusCode }
    );
  }

  const adminSupabase = createAdminClient();
  if (!adminSupabase) {
    return NextResponse.json(
      { success: false, error: 'Database service unconfigured' },
      { status: 500 }
    );
  }

  const nowDate = new Date();
  const nowIso = nowDate.toISOString();
  const dhakaParts = getZonedDateParts(nowDate, 'Asia/Dhaka');
  const dhakaTodayStr = dhakaParts.dateStr;

  let resumedDelayCount = 0;
  let autoRetriedCount = 0;
  let scheduledRunsCount = 0;
  let erpTimeTriggersCount = 0;

  // 1. Claim & resume waiting/delay executions whose resume_at (or legacy next_retry_at) has elapsed
  const { data: waitingCandidates } = await adminSupabase
    .from('workflow_executions')
    .select('*, workflow:automation_workflows(*)')
    .in('status', ['waiting', 'queued'])
    .or(`resume_at.lte.${nowIso},and(resume_at.is.null,next_retry_at.lte.${nowIso})`)
    .limit(20);

  for (const exec of waitingCandidates || []) {
    if (!exec.workflow) continue;

    // Optimistic atomic claim to prevent parallel cron workers double-resuming the same row
    const { data: claimed } = await adminSupabase
      .from('workflow_executions')
      .update({ status: 'running' })
      .eq('id', exec.id)
      .in('status', ['waiting', 'queued'])
      .select('id')
      .maybeSingle();

    if (!claimed) continue;

    const graph: WorkflowGraph = {
      nodes: exec.workflow.nodes || [],
      edges: exec.workflow.edges || [],
    };

    await resumeWorkflowExecution({
      workspaceId: exec.workspace_id,
      executionId: exec.id,
      graph,
      workflowName: exec.workflow.name,
      mode: 'delay_resume',
      supabase: adminSupabase,
    });
    resumedDelayCount++;
  }

  // 2. Claim & auto-retry failed executions whose exponential backoff window has elapsed
  const { data: retryCandidates } = await adminSupabase
    .from('workflow_executions')
    .select('*, workflow:automation_workflows(*)')
    .eq('status', 'failed')
    .lte('next_retry_at', nowIso)
    .limit(15);

  for (const exec of retryCandidates || []) {
    if (!exec.workflow) continue;
    const retryCount = Number(exec.retry_count || 0);
    const maxRetries = Number(exec.max_retries ?? 3);
    if (retryCount >= maxRetries) continue;

    const { data: claimed } = await adminSupabase
      .from('workflow_executions')
      .update({ status: 'running' })
      .eq('id', exec.id)
      .eq('status', 'failed')
      .select('id')
      .maybeSingle();

    if (!claimed) continue;

    const graph: WorkflowGraph = {
      nodes: exec.workflow.nodes || [],
      edges: exec.workflow.edges || [],
    };

    await resumeWorkflowExecution({
      workspaceId: exec.workspace_id,
      executionId: exec.id,
      graph,
      workflowName: exec.workflow.name,
      mode: 'retry',
      supabase: adminSupabase,
    });
    autoRetriedCount++;
  }

  // 3. Load active workflows for Schedule & Time-based ERP scanning
  const { data: allActiveWorkflows } = await adminSupabase
    .from('automation_workflows')
    .select('*')
    .eq('status', 'active')
    .eq('is_active', true);

  for (const wf of allActiveWorkflows || []) {
    const actualType = wf.trigger_config?.actual_trigger_type || wf.trigger_type;
    const graph: WorkflowGraph = {
      nodes: wf.nodes || [],
      edges: wf.edges || [],
    };

    // 3a. Standard Scheduled Triggers in Asia/Dhaka
    if (actualType === 'schedule') {
      const triggerNode = graph.nodes.find((n) => n.type === 'schedule');
      const schedConfig = {
        ...(wf.trigger_config || {}),
        ...(triggerNode?.data || {}),
      };
      const evalRes = evaluateScheduleDue(wf.id, schedConfig, nowDate);
      if (!evalRes.isDue) continue;

      const res = await executeWorkflowGraph({
        workspaceId: wf.workspace_id,
        workflowId: wf.id,
        workflowName: wf.name,
        workflowVersion: wf.version || 1,
        graph,
        triggerType: 'schedule',
        triggerData: {
          tick: nowIso,
          dhakaDate: dhakaTodayStr,
          slotKey: evalRes.slotKey,
          source: 'worker_cron',
        },
        isDryRun: false,
        idempotencyKey: evalRes.idempotencyKey,
        supabase: adminSupabase,
      });

      if (!res.error?.startsWith('Skipped:')) {
        scheduledRunsCount++;
      }
      continue;
    }

    // 3b. Time-based Azraq ERP triggers (each entity evaluated at most once per window via idempotencyKey)
    if (!TIME_TRIGGER_TYPES.has(actualType)) continue;

    const triggerNode = graph.nodes.find((n) => n.type === actualType);
    const cfg = { ...(wf.trigger_config || {}), ...(triggerNode?.data || {}) };

    if (actualType === 'lead_inactive') {
      const hours = Number(cfg.inactive_hours || 24);
      const cutoff = new Date(nowDate.getTime() - hours * 3600_000).toISOString();
      const { data: staleLeads } = await adminSupabase
        .from('contacts')
        .select('*')
        .eq('workspace_id', wf.workspace_id)
        .eq('is_archived', false)
        .eq('is_demo', false)
        .in('lead_status', ['new', 'contacted'])
        .lte('updated_at', cutoff)
        .limit(20);

      for (const lead of staleLeads || []) {
        const res = await executeWorkflowGraph({
          workspaceId: wf.workspace_id,
          workflowId: wf.id,
          workflowName: wf.name,
          workflowVersion: wf.version || 1,
          graph,
          triggerType: actualType,
          triggerData: { contact: lead, contact_id: lead.id, assigned_to: lead.assigned_to },
          isDryRun: false,
          idempotencyKey: `erp_lead_inactive_${wf.id}_${lead.id}_${dhakaTodayStr}`,
          supabase: adminSupabase,
        });
        if (!res.error?.startsWith('Skipped:')) erpTimeTriggersCount++;
      }
    } else if (actualType === 'quotation_unaccepted') {
      const pendingDays = Number(cfg.pending_days || 3);
      const cutoff = new Date(nowDate.getTime() - pendingDays * 86400_000).toISOString();
      const { data: quotes } = await adminSupabase
        .from('quotations')
        .select('*, contact:contacts(*)')
        .eq('workspace_id', wf.workspace_id)
        .eq('status', 'sent')
        .lte('updated_at', cutoff)
        .limit(20);

      for (const q of quotes || []) {
        const res = await executeWorkflowGraph({
          workspaceId: wf.workspace_id,
          workflowId: wf.id,
          workflowName: wf.name,
          workflowVersion: wf.version || 1,
          graph,
          triggerType: actualType,
          triggerData: {
            quotation_id: q.id,
            quote_number: q.quote_number,
            contact: q.contact,
            contact_id: q.contact_id,
          },
          isDryRun: false,
          idempotencyKey: `erp_quote_unaccepted_${wf.id}_${q.id}_${dhakaTodayStr}`,
          supabase: adminSupabase,
        });
        if (!res.error?.startsWith('Skipped:')) erpTimeTriggersCount++;
      }
    } else if (actualType === 'invoice_due_soon') {
      const daysAhead = Number(cfg.days_before_due || 3);
      const futureParts = getZonedDateParts(
        new Date(nowDate.getTime() + daysAhead * 86400_000),
        'Asia/Dhaka'
      );
      const { data: dueSoonInvoices } = await adminSupabase
        .from('invoices')
        .select('*, contact:contacts(*)')
        .eq('workspace_id', wf.workspace_id)
        .in('status', ['issued', 'sent', 'partially_paid'])
        .gt('balance_due', 0)
        .gte('due_date', dhakaTodayStr)
        .lte('due_date', futureParts.dateStr)
        .limit(25);

      for (const inv of dueSoonInvoices || []) {
        const res = await executeWorkflowGraph({
          workspaceId: wf.workspace_id,
          workflowId: wf.id,
          workflowName: wf.name,
          workflowVersion: wf.version || 1,
          graph,
          triggerType: actualType,
          triggerData: {
            invoice_id: inv.id,
            invoice_number: inv.invoice_number,
            due_date: inv.due_date,
            balance_due: inv.balance_due,
            currency: inv.currency,
            contact: inv.contact,
            contact_id: inv.contact_id,
          },
          isDryRun: false,
          idempotencyKey: `erp_inv_due_soon_${wf.id}_${inv.id}_${dhakaTodayStr}`,
          supabase: adminSupabase,
        });
        if (!res.error?.startsWith('Skipped:')) erpTimeTriggersCount++;
      }
    } else if (actualType === 'invoice_overdue') {
      const { data: overdueInvoices } = await adminSupabase
        .from('invoices')
        .select('*, contact:contacts(*)')
        .eq('workspace_id', wf.workspace_id)
        .in('status', ['issued', 'sent', 'partially_paid', 'overdue'])
        .gt('balance_due', 0)
        .lt('due_date', dhakaTodayStr)
        .limit(25);

      for (const inv of overdueInvoices || []) {
        const res = await executeWorkflowGraph({
          workspaceId: wf.workspace_id,
          workflowId: wf.id,
          workflowName: wf.name,
          workflowVersion: wf.version || 1,
          graph,
          triggerType: actualType,
          triggerData: {
            invoice_id: inv.id,
            invoice_number: inv.invoice_number,
            due_date: inv.due_date,
            balance_due: inv.balance_due,
            currency: inv.currency,
            contact: inv.contact,
            contact_id: inv.contact_id,
          },
          isDryRun: false,
          idempotencyKey: `erp_inv_overdue_${wf.id}_${inv.id}_${dhakaTodayStr}`,
          supabase: adminSupabase,
        });
        if (!res.error?.startsWith('Skipped:')) erpTimeTriggersCount++;
      }
    } else if (actualType === 'travel_approaching') {
      const daysAhead = Number(cfg.days_before_travel || 3);
      const futureParts = getZonedDateParts(
        new Date(nowDate.getTime() + daysAhead * 86400_000),
        'Asia/Dhaka'
      );
      const { data: bookings } = await adminSupabase
        .from('travel_bookings')
        .select('*, contact:contacts(*)')
        .eq('workspace_id', wf.workspace_id)
        .in('status', ['confirmed', 'ticketed'])
        .gte('travel_start_date', dhakaTodayStr)
        .lte('travel_start_date', futureParts.dateStr)
        .limit(25);

      for (const bk of bookings || []) {
        const res = await executeWorkflowGraph({
          workspaceId: wf.workspace_id,
          workflowId: wf.id,
          workflowName: wf.name,
          workflowVersion: wf.version || 1,
          graph,
          triggerType: actualType,
          triggerData: {
            booking_id: bk.id,
            booking_reference: bk.booking_reference,
            title: bk.title,
            travel_start_date: bk.travel_start_date,
            contact: bk.contact,
            contact_id: bk.contact_id,
          },
          isDryRun: false,
          idempotencyKey: `erp_travel_${wf.id}_${bk.id}_${dhakaTodayStr}`,
          supabase: adminSupabase,
        });
        if (!res.error?.startsWith('Skipped:')) erpTimeTriggersCount++;
      }
    } else if (actualType === 'supplier_payment_due') {
      const daysAhead = Number(cfg.days_before_due || 3);
      const futureParts = getZonedDateParts(
        new Date(nowDate.getTime() + daysAhead * 86400_000),
        'Asia/Dhaka'
      );
      const { data: payables } = await adminSupabase
        .from('supplier_payables')
        .select('*, supplier:suppliers(name)')
        .eq('workspace_id', wf.workspace_id)
        .in('status', ['unpaid', 'partially_paid'])
        .gt('balance_due', 0)
        .lte('due_date', futureParts.dateStr)
        .limit(25);

      for (const sp of payables || []) {
        const res = await executeWorkflowGraph({
          workspaceId: wf.workspace_id,
          workflowId: wf.id,
          workflowName: wf.name,
          workflowVersion: wf.version || 1,
          graph,
          triggerType: actualType,
          triggerData: {
            payable_id: sp.id,
            supplier_id: sp.supplier_id,
            supplier_name: sp.supplier?.name || 'Supplier',
            due_date: sp.due_date,
            balance_due: sp.balance_due,
            currency: sp.currency,
          },
          isDryRun: false,
          idempotencyKey: `erp_supplier_due_${wf.id}_${sp.id}_${dhakaTodayStr}`,
          supabase: adminSupabase,
        });
        if (!res.error?.startsWith('Skipped:')) erpTimeTriggersCount++;
      }
    }
  }

  return NextResponse.json({
    success: true,
    message: 'Worker execution completed cleanly.',
    dhakaDate: dhakaTodayStr,
    resumedDelayCount,
    autoRetriedCount,
    scheduledRunsCount,
    erpTimeTriggersCount,
    timestamp: nowIso,
  });
}
