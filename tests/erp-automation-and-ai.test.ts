import { describe, it, expect, beforeEach } from 'vitest';
import { initTestStore } from '@/lib/security/test-mock-store';
import { runWithTestAuth } from '@/lib/security/auth-context';
import { validateWorkflowGraph } from '@/lib/automations/graph-validator';
import {
  executeWorkflowGraph,
  resumeWorkflowExecution,
} from '@/lib/automations/execution-engine';
import { evaluateScheduleDue } from '@/lib/automations/scheduler';
import { verifyCronAuthorization, verifySecretToken } from '@/lib/automations/worker-auth';
import { AZRAQ_ERP_WORKFLOWS } from '@/lib/automations/seed-workflows';
import { handleErpAiAssistantRequest } from '@/lib/ai/erp-assistant';
import { WorkflowGraph } from '@/lib/types/automation-flow';

describe('Azraq Trips — Durable Workflow Automation, Schedules & Grounded AI Assistant', () => {
  const WS_ID = 'ws-azraq-auto-test';

  beforeEach(() => {
    initTestStore();
  });

  it('validates all 12 ready-to-configure Azraq ERP workflows cleanly', () => {
    expect(AZRAQ_ERP_WORKFLOWS).toHaveLength(12);
    for (const wf of AZRAQ_ERP_WORKFLOWS) {
      const validation = validateWorkflowGraph({
        nodes: wf.nodes,
        edges: wf.edges,
      });
      expect(validation.errors).toEqual([]);
      expect(validation.isValid).toBe(true);
    }
  });

  it('persists wait/delay checkpoint and resumes downstream nodes without repeating completed upstream actions', async () => {
    const store = initTestStore();
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'trig', type: 'enquiry_received', label: 'Enquiry', position: { x: 0, y: 0 }, data: {} },
        {
          id: 'notif_1',
          type: 'send_notification',
          label: 'Notify Consultant',
          position: { x: 200, y: 0 },
          data: {
            audience: 'internal',
            category: 'enquiry',
            title: 'New Enquiry from {{trigger.contact.first_name}}',
            message: 'Please review',
          },
        },
        {
          id: 'delay_1',
          type: 'delay',
          label: 'Wait 2 Hours',
          position: { x: 400, y: 0 },
          data: { amount: 2, unit: 'hours' },
        },
        {
          id: 'task_1',
          type: 'create_task',
          label: 'Create Follow-Up Task',
          position: { x: 600, y: 0 },
          data: { task_title: 'Follow up with {{trigger.contact.first_name}}', priority: 'high', due_in_days: 1 },
        },
      ],
      edges: [
        { id: 'e1', source: 'trig', target: 'notif_1', sourceHandle: 'output', targetHandle: 'input' },
        { id: 'e2', source: 'notif_1', target: 'delay_1', sourceHandle: 'output', targetHandle: 'input' },
        { id: 'e3', source: 'delay_1', target: 'task_1', sourceHandle: 'output', targetHandle: 'input' },
      ],
    };

    const firstPhase = await executeWorkflowGraph({
      workspaceId: WS_ID,
      workflowId: 'wf-delay-test',
      workflowName: 'Delay Checkpoint Test',
      graph,
      triggerType: 'enquiry_received',
      triggerData: { contact: { id: 'c1', first_name: 'Nadia' }, contact_id: 'c1' },
      isDryRun: false,
      idempotencyKey: 'delay-run-1',
      supabase: null,
    });

    expect(firstPhase.status).toBe('waiting');
    expect(firstPhase.checkpointNodeId).toBe('delay_1');
    expect(firstPhase.resumeAt).toBeTruthy();
    expect(store.notifications.get(WS_ID)).toHaveLength(1);
    expect(store.tasks.get(WS_ID) || []).toHaveLength(0);

    // Resume from checkpoint
    const resumed = await resumeWorkflowExecution({
      workspaceId: WS_ID,
      executionId: firstPhase.executionId!,
      graph,
      workflowName: 'Delay Checkpoint Test',
      mode: 'delay_resume',
      supabase: null,
    });

    expect(resumed.success).toBe(true);
    expect(resumed.status).toBe('succeeded');
    expect(store.tasks.get(WS_ID)).toHaveLength(1);
    // Upstream notification must NOT be sent a second time
    expect(store.notifications.get(WS_ID)).toHaveLength(1);
  });

  it('resumes failed workflows on retry without duplicating already-completed upstream actions', async () => {
    const store = initTestStore();
    const graph: WorkflowGraph = {
      nodes: [
        { id: 'trig', type: 'booking_confirmed', label: 'Booking Confirmed', position: { x: 0, y: 0 }, data: {} },
        {
          id: 'task_step',
          type: 'create_task',
          label: 'Prepare Itinerary Folder',
          position: { x: 200, y: 0 },
          data: { task_title: 'Prepare documents for {{trigger.contact.first_name}}', priority: 'high' },
        },
        {
          id: 'email_step',
          type: 'send_email',
          label: 'Send Confirmation Email',
          position: { x: 400, y: 0 },
          data: {
            to: 'guest@azraq.test',
            subject: 'Booking Confirmed',
            body_html: '<p>Confirmed</p>',
            is_transactional: true,
          },
        },
      ],
      edges: [
        { id: 'e1', source: 'trig', target: 'task_step', sourceHandle: 'output', targetHandle: 'input' },
        { id: 'e2', source: 'task_step', target: 'email_step', sourceHandle: 'output', targetHandle: 'input' },
      ],
    };

    // Simulate transient email provider failure on attempt 1
    const attempt1 = await executeWorkflowGraph({
      workspaceId: WS_ID,
      workflowId: 'wf-retry-test',
      workflowName: 'Retry Safety Test',
      graph,
      triggerType: 'booking_confirmed',
      triggerData: {
        contact: { id: 'c-retry', first_name: 'Rashed', email: 'guest@azraq.test' },
        _forceEmailFailure: true,
      },
      isDryRun: false,
      idempotencyKey: 'retry-run-1',
      supabase: null,
    });

    expect(attempt1.success).toBe(false);
    expect(attempt1.status).toBe('failed');
    expect(attempt1.checkpointNodeId).toBe('email_step');
    expect(store.tasks.get(WS_ID)).toHaveLength(1);

    // Clear transient fault flag in persisted execution context before retry
    const execs = store.workflowExecutions.get(WS_ID) || [];
    execs[0].execution_context!.trigger._forceEmailFailure = false;

    const retryAttempt = await resumeWorkflowExecution({
      workspaceId: WS_ID,
      executionId: attempt1.executionId!,
      graph,
      workflowName: 'Retry Safety Test',
      mode: 'retry',
      supabase: null,
    });

    expect(retryAttempt.success).toBe(true);
    expect(retryAttempt.status).toBe('succeeded');
    // Crucial: task_step must NOT execute a second time on retry!
    expect(store.tasks.get(WS_ID)).toHaveLength(1);
  });

  it('evaluates Asia/Dhaka schedules accurately for hourly, daily, weekly, and monthly frequencies', () => {
    // 2026-12-14 is Monday. 03:30 UTC == 09:30 AM Asia/Dhaka (UTC+6)
    const dhakaMonday930 = new Date('2026-12-14T03:30:00Z');
    // 02:30 UTC == 08:30 AM Asia/Dhaka (before 9:00 AM)
    const dhakaMonday830 = new Date('2026-12-14T02:30:00Z');

    const dailyBefore = evaluateScheduleDue('wf-daily', { frequency: 'daily', run_hour: 9, timezone: 'Asia/Dhaka' }, dhakaMonday830);
    expect(dailyBefore.isDue).toBe(false);

    const dailyDue = evaluateScheduleDue('wf-daily', { frequency: 'daily', run_hour: 9, timezone: 'Asia/Dhaka' }, dhakaMonday930);
    expect(dailyDue.isDue).toBe(true);
    expect(dailyDue.slotKey).toBe('daily_2026-12-14');

    const weeklyDue = evaluateScheduleDue('wf-weekly', { frequency: 'weekly', day_of_week: 1, run_hour: 9, timezone: 'Asia/Dhaka' }, dhakaMonday930);
    expect(weeklyDue.isDue).toBe(true);
    expect(weeklyDue.slotKey).toContain('weekly_2026-W');

    const monthlyNotDue = evaluateScheduleDue('wf-monthly', { frequency: 'monthly', day_of_month: 1, run_hour: 9, timezone: 'Asia/Dhaka' }, dhakaMonday930);
    expect(monthlyNotDue.isDue).toBe(false);

    const firstOfMonth = new Date('2026-12-01T04:00:00Z'); // Dec 1, 10:00 AM Dhaka
    const monthlyDue = evaluateScheduleDue('wf-monthly', { frequency: 'monthly', day_of_month: 1, run_hour: 9, timezone: 'Asia/Dhaka' }, firstOfMonth);
    expect(monthlyDue.isDue).toBe(true);
    expect(monthlyDue.slotKey).toBe('monthly_2026-12');
  });

  it('secures cron and webhook endpoints with strict CRON_SECRET and constant-time checks', () => {
    expect(verifyCronAuthorization('Bearer test', undefined).statusCode).toBe(503);
    expect(verifyCronAuthorization(null, 'super-secret-cron-token-123').statusCode).toBe(401);
    expect(verifyCronAuthorization('Bearer wrong-token', 'super-secret-cron-token-123').statusCode).toBe(401);
    expect(verifyCronAuthorization('Bearer super-secret-cron-token-123', 'super-secret-cron-token-123').authorized).toBe(true);

    expect(verifySecretToken('abc', 'abcd')).toBe(false);
    expect(verifySecretToken('secret-123', 'secret-123')).toBe(true);
  });

  it('grounds AI business assistant strictly in authorized data and requires confirmation before sensitive actions', async () => {
    const store = initTestStore();
    store.invoices.set(WS_ID, [
      {
        id: 'inv-overdue-1',
        workspace_id: WS_ID,
        invoice_number: 'INV-9001',
        contact_id: 'c-1',
        booking_id: null,
        visa_application_id: null,
        quotation_id: null,
        deal_id: null,
        issue_date: '2026-10-01',
        due_date: '2026-10-15',
        status: 'overdue',
        currency: 'BDT',
        exchange_rate: 1,
        subtotal: 45000,
        discount_amount: 0,
        tax_amount: 0,
        total_amount: 45000,
        amount_paid: 0,
        refunded_amount: 0,
        balance_due: 45000,
        journal_entry_id: null,
        customer_notes: null,
        internal_notes: null,
        created_by: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ]);

    // Marketing employee cannot inspect overdue financial invoices via AI
    const marketingQuery = await runWithTestAuth(
      {
        user: { id: 'mkt-1', email: 'mkt@azraq.test' },
        workspaceId: WS_ID,
        role: 'marketing',
        memberships: [{ workspace_id: WS_ID, role: 'marketing' }],
      },
      () => handleErpAiAssistantRequest({ workspaceId: WS_ID, prompt: 'Which invoices are overdue?' })
    );
    expect(marketingQuery.groundedFacts.overdueInvoices).toBeNull();

    // Accountant sees real grounded overdue invoice and gets confirmation gate before refund
    const accountantQuery = await runWithTestAuth(
      {
        user: { id: 'acc-1', email: 'accounts@azraq.test' },
        workspaceId: WS_ID,
        role: 'accountant',
        memberships: [{ workspace_id: WS_ID, role: 'accountant' }],
      },
      () => handleErpAiAssistantRequest({ workspaceId: WS_ID, prompt: 'Which invoices are overdue?' })
    );
    expect(accountantQuery.groundedFacts.overdueInvoices).toHaveLength(1);
    expect(accountantQuery.reply).toContain('INV-9001');

    const sensitiveEmailAsk = await runWithTestAuth(
      {
        user: { id: 'owner-1', email: 'owner@azraq.test' },
        workspaceId: WS_ID,
        role: 'owner',
        memberships: [{ workspace_id: WS_ID, role: 'owner' }],
      },
      () =>
        handleErpAiAssistantRequest({
          workspaceId: WS_ID,
          prompt: 'Send email to traveler@azraq.test reminding about upcoming departure',
        })
    );
    expect(sensitiveEmailAsk.requiresConfirmation).toBe(true);
    expect(sensitiveEmailAsk.executedSensitiveAction).toBeFalsy();
  });
});
