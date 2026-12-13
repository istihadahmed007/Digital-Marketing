import { createClient } from '@/lib/supabase/server';
import {
  getAuthorizedWorkspace,
  roleHasPermission,
  recordSecurityAuditLog,
  AuthorizedSession,
} from '@/lib/security/auth-context';
import { getTestStore } from '@/lib/security/test-mock-store';
import { isFakeDemoContact } from '@/lib/erp/demo-filter';
import { issueCustomerRefund } from '@/lib/actions/accounting';
import { ResendEmailProvider, isValidEmail } from '@/lib/integrations/email/resend';
import { decryptSecret } from '@/lib/security/crypto';

export interface ProposedSensitiveAction {
  actionType: 'send_external_email' | 'issue_refund';
  summary: string;
  details: Record<string, any>;
}

export interface AssistantResponsePayload {
  reply: string;
  groundedFacts: Record<string, any>;
  requiresConfirmation?: boolean;
  proposedAction?: ProposedSensitiveAction;
  executedSensitiveAction?: boolean;
}

async function loadAuthorizedBusinessSnapshot(session: AuthorizedSession) {
  const { workspaceId, role } = session;
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const monthStartStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const nowIso = now.toISOString();

  const canReadFinance = roleHasPermission(role, 'invoices:read');
  const canReadAccounting = roleHasPermission(role, 'accounting:read');
  const canReadBookings = roleHasPermission(role, 'bookings:read');
  const canReadVisas = roleHasPermission(role, 'visas:read');

  const testStore = getTestStore();
  if (testStore) {
    const contacts = (testStore.contacts.get(workspaceId) || []).filter(
      (c) => !c.is_archived && !isFakeDemoContact(c)
    );
    const enquiries = testStore.enquiries.get(workspaceId) || [];
    const tasks = testStore.tasks.get(workspaceId) || [];
    const bookings = canReadBookings ? testStore.bookings.get(workspaceId) || [] : [];
    const visas = canReadVisas ? testStore.visas.get(workspaceId) || [] : [];
    const invoices = canReadFinance ? testStore.invoices.get(workspaceId) || [] : [];
    const expenses = canReadAccounting ? testStore.expenses.get(workspaceId) || [] : [];

    return buildSnapshotFromArrays({
      contacts,
      enquiries,
      tasks,
      bookings,
      visas,
      invoices,
      expenses,
      todayStr,
      monthStartStr,
      nowIso,
      canReadFinance,
      canReadAccounting,
    });
  }

  const supabase = await createClient();
  if (!supabase) {
    return buildSnapshotFromArrays({
      contacts: [],
      enquiries: [],
      tasks: [],
      bookings: [],
      visas: [],
      invoices: [],
      expenses: [],
      todayStr,
      monthStartStr,
      nowIso,
      canReadFinance,
      canReadAccounting,
    });
  }

  const [contactsRes, enqRes, tasksRes, bkRes, visaRes, invRes, expRes] = await Promise.all([
    supabase.from('contacts').select('*').eq('workspace_id', workspaceId).eq('is_archived', false),
    supabase.from('customer_enquiries').select('*').eq('workspace_id', workspaceId),
    supabase.from('tasks').select('*').eq('workspace_id', workspaceId),
    canReadBookings
      ? supabase.from('travel_bookings').select('*').eq('workspace_id', workspaceId)
      : Promise.resolve({ data: [] }),
    canReadVisas
      ? supabase.from('visa_applications').select('*').eq('workspace_id', workspaceId)
      : Promise.resolve({ data: [] }),
    canReadFinance
      ? supabase.from('invoices').select('*').eq('workspace_id', workspaceId)
      : Promise.resolve({ data: [] }),
    canReadAccounting
      ? supabase.from('expenses').select('*').eq('workspace_id', workspaceId)
      : Promise.resolve({ data: [] }),
  ]);

  return buildSnapshotFromArrays({
    contacts: ((contactsRes.data || []) as any[]).filter((c) => !isFakeDemoContact(c)),
    enquiries: (enqRes.data || []) as any[],
    tasks: (tasksRes.data || []) as any[],
    bookings: (bkRes.data || []) as any[],
    visas: (visaRes.data || []) as any[],
    invoices: (invRes.data || []) as any[],
    expenses: (expRes.data || []) as any[],
    todayStr,
    monthStartStr,
    nowIso,
    canReadFinance,
    canReadAccounting,
  });
}

function buildSnapshotFromArrays(params: {
  contacts: any[];
  enquiries: any[];
  tasks: any[];
  bookings: any[];
  visas: any[];
  invoices: any[];
  expenses: any[];
  todayStr: string;
  monthStartStr: string;
  nowIso: string;
  canReadFinance: boolean;
  canReadAccounting: boolean;
}) {
  const customersNeedingFollowup = params.contacts
    .filter(
      (c) =>
        (c.next_followup_at && c.next_followup_at <= params.nowIso) ||
        c.lead_status === 'new'
    )
    .slice(0, 10)
    .map((c) => ({
      id: c.id,
      name: `${c.first_name} ${c.last_name || ''}`.trim(),
      email: c.email,
      leadStatus: c.lead_status,
      nextFollowupAt: c.next_followup_at || null,
    }));

  const pendingBookings = params.bookings
    .filter((b) => b.status === 'pending')
    .map((b) => ({
      bookingReference: b.booking_reference,
      title: b.title,
      destination: b.destination,
      travelStartDate: b.travel_start_date,
    }));

  const overdueInvoices = params.invoices
    .filter(
      (inv) =>
        inv.status !== 'void' &&
        inv.status !== 'paid' &&
        Number(inv.balance_due) > 0 &&
        (inv.status === 'overdue' || inv.due_date < params.todayStr)
    )
    .map((inv) => ({
      invoiceNumber: inv.invoice_number,
      dueDate: inv.due_date,
      balanceDue: Number(inv.balance_due),
      currency: inv.currency || 'BDT',
    }));

  const enquiriesThisMonth = params.enquiries.filter(
    (e) => (e.created_at || '').slice(0, 10) >= params.monthStartStr
  );

  const pendingTasks = params.tasks.filter(
    (t) => t.status === 'pending' || t.status === 'in_progress'
  );
  const pendingTasksByAssignee: Record<string, number> = {};
  for (const t of pendingTasks) {
    const key = t.assigned_to || 'unassigned';
    pendingTasksByAssignee[key] = (pendingTasksByAssignee[key] || 0) + 1;
  }

  const monthlyInvoices = params.invoices.filter(
    (inv) => inv.status !== 'void' && inv.status !== 'draft' && inv.issue_date >= params.monthStartStr
  );
  const monthlySalesBdt = Number(
    monthlyInvoices
      .reduce((sum, inv) => sum + Number(inv.total_amount || 0) * Number(inv.exchange_rate || 1), 0)
      .toFixed(2)
  );

  const monthlyExpensesBdt = Number(
    params.expenses
      .filter((e) => e.expense_date >= params.monthStartStr)
      .reduce((sum, e) => sum + Number(e.amount || 0) * Number(e.exchange_rate || 1), 0)
      .toFixed(2)
  );

  const visasNeedingDocuments = params.visas
    .filter((v) => {
      if (v.status === 'pending_documents') return true;
      const list = Array.isArray(v.document_checklist) ? v.document_checklist : [];
      return list.some((d: any) => d.required && !d.received);
    })
    .map((v) => ({
      applicationReference: v.application_reference,
      applicantName: v.applicant_name,
      country: v.country,
      missingDocs: (Array.isArray(v.document_checklist) ? v.document_checklist : [])
        .filter((d: any) => d.required && !d.received)
        .map((d: any) => d.name),
    }));

  return {
    totalCustomers: params.contacts.length,
    customersNeedingFollowup,
    pendingBookings,
    overdueInvoices: params.canReadFinance ? overdueInvoices : null,
    enquiriesThisMonthCount: enquiriesThisMonth.length,
    pendingTasksCount: pendingTasks.length,
    pendingTasksByAssignee,
    monthlySalesBdt: params.canReadFinance ? monthlySalesBdt : null,
    monthlyExpensesBdt: params.canReadAccounting ? monthlyExpensesBdt : null,
    visasNeedingDocuments,
  };
}

/**
 * Grounded ERP AI Business Assistant Handler.
 * - Strictly enforces server authentication & RBAC.
 * - Answers business questions ONLY from actual authorized database snapshot (never invents figures).
 * - Requires explicit human confirmation (`confirmed === true`) AND `ai:sensitive_action` permission
 *   before performing external email dispatch or refund operations.
 */
export async function handleErpAiAssistantRequest(params: {
  workspaceId?: string;
  prompt: string;
  proposedAction?: ProposedSensitiveAction;
  confirmed?: boolean;
}): Promise<AssistantResponsePayload> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: params.workspaceId,
    requiredPermission: 'ai:query',
  });

  // 1. Check if caller is confirming a previously proposed sensitive operation
  if (params.proposedAction) {
    if (!roleHasPermission(session.role, 'ai:sensitive_action')) {
      throw new Error(
        `Forbidden: Your role ("${session.role}") is not authorized to execute sensitive financial or external email actions via AI.`
      );
    }

    if (!params.confirmed) {
      return {
        reply: `Confirmation required before executing: ${params.proposedAction.summary}. Please review and click Confirm Action.`,
        groundedFacts: {},
        requiresConfirmation: true,
        proposedAction: params.proposedAction,
      };
    }

    // Execute confirmed sensitive action
    if (params.proposedAction.actionType === 'issue_refund') {
      const { paymentId, amount, reason } = params.proposedAction.details;
      const refundRes = await issueCustomerRefund(session.workspaceId, {
        payment_id: paymentId,
        amount: Number(amount),
        reason: reason || 'Confirmed AI Assistant refund',
        idempotency_key: `ai_rfd_${paymentId}_${amount}`,
      });
      if (!refundRes.success) {
        return {
          reply: `Refund could not be completed: ${refundRes.error}`,
          groundedFacts: {},
          executedSensitiveAction: false,
        };
      }
      return {
        reply: `Confirmed and executed refund ${refundRes.refund?.refund_number} for ${refundRes.refund?.currency} ${refundRes.refund?.amount}. Balanced journal entry posted.`,
        groundedFacts: { refundNumber: refundRes.refund?.refund_number },
        executedSensitiveAction: true,
      };
    }

    if (params.proposedAction.actionType === 'send_external_email') {
      const { to, subject, html } = params.proposedAction.details;
      if (!to || !isValidEmail(to)) {
        return {
          reply: 'Cannot send email: valid recipient email address is required.',
          groundedFacts: {},
          executedSensitiveAction: false,
        };
      }

      let apiKey = process.env.RESEND_API_KEY || '';
      let fromEmail = process.env.RESEND_FROM_EMAIL || '';
      const supabase = await createClient();
      if (supabase) {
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
      }

      const provider = new ResendEmailProvider(apiKey, fromEmail);
      if (!provider.isConfigured()) {
        return {
          reply: provider.getMissingSetupInstructions(),
          groundedFacts: {},
          executedSensitiveAction: false,
        };
      }

      const res = await provider.sendCampaignBatch({
        workspaceId: session.workspaceId,
        campaignId: `ai_assist_${Date.now()}`,
        subject: subject || 'Update from Azraq Trips',
        htmlContent: html || '<p>Hello from Azraq Trips.</p>',
        recipients: [{ contactId: 'ai_direct', email: to }],
      });

      await recordSecurityAuditLog({
        workspaceId: session.workspaceId,
        actorUserId: session.user.id,
        actorRole: session.role,
        action: 'ai.external_email_sent',
        entityType: 'email',
        summary: `AI Assistant sent confirmed external email to ${to}`,
      });

      return {
        reply:
          res.sentCount > 0
            ? `Confirmed and dispatched email "${subject}" to ${to}.`
            : `Email provider rejected send: ${res.results[0]?.error || 'Delivery error'}`,
        groundedFacts: { sent: res.sentCount > 0 },
        executedSensitiveAction: res.sentCount > 0,
      };
    }
  }

  // 2. Detect if prompt asks to perform a sensitive operation (send external email / issue refund / change financial record)
  const lower = params.prompt.toLowerCase();
  const emailMatch = params.prompt.match(/send\s+(?:an?\s+)?email\s+to\s+([^\s,;]+@[^\s,;]+)/i);
  if (emailMatch) {
    const targetEmail = emailMatch[1];
    const proposed: ProposedSensitiveAction = {
      actionType: 'send_external_email',
      summary: `Send external email to ${targetEmail}`,
      details: {
        to: targetEmail,
        subject: 'Update from Azraq Trips',
        html: `<p>Dear Valued Traveller,</p><p>Thank you for choosing Azraq Trips. Please let us know how we can assist with your travel or visa plans.</p><p>Warm regards,<br/>Azraq Trips Team</p>`,
      },
    };
    return {
      reply: `Sending an external email to ${targetEmail} is a sensitive operation. I have prepared the draft below—explicit authorization and confirmation is required before sending.`,
      groundedFacts: { recipient: targetEmail },
      requiresConfirmation: true,
      proposedAction: proposed,
    };
  }

  if (
    lower.includes('issue refund') ||
    lower.includes('process refund') ||
    lower.includes('delete journal') ||
    lower.includes('modify ledger')
  ) {
    return {
      reply:
        'Modifying financial records or issuing a customer refund is a protected financial operation. Please review the payment in Invoices & Payments → Payments → Issue Refund, or provide explicit payment confirmation details as an authorized Owner, Administrator, or Accountant.',
      groundedFacts: {},
      requiresConfirmation: true,
    };
  }

  // 3. Load real authorized database snapshot
  const snapshot = await loadAuthorizedBusinessSnapshot(session);

  // 4. If OpenAI is configured, ask LLM strictly constrained to the authorized JSON snapshot
  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  if (openAiKey) {
    try {
      const aiRes = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openAiKey}`,
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
          temperature: 0.1,
          max_tokens: 600,
          messages: [
            {
              role: 'system',
              content:
                'You are the Azraq Trips ERP Business Assistant. Answer ONLY using the exact AUTHORIZED_DATABASE_SNAPSHOT JSON provided. NEVER invent numbers, customer names, bookings, invoices, or visa records. If a count is 0, state clearly that there are currently 0 matching records. Format currency in BDT (৳) unless another currency is shown in the record.',
            },
            {
              role: 'user',
              content: `AUTHORIZED_DATABASE_SNAPSHOT:\n${JSON.stringify(snapshot, null, 2)}\n\nUSER_QUESTION: ${params.prompt}`,
            },
          ],
        }),
      });
      if (aiRes.ok) {
        const json = await aiRes.json();
        const content = json.choices?.[0]?.message?.content;
        if (content) {
          return { reply: content, groundedFacts: snapshot };
        }
      }
    } catch {
      // Fall through to deterministic database response formatter
    }
  }

  // 5. Deterministic, 100% grounded answers directly from the live database snapshot!
  let reply = '';

  if (lower.includes('follow-up') || lower.includes('follow up')) {
    if (snapshot.customersNeedingFollowup.length === 0) {
      reply = `There are currently 0 customers overdue for follow-up across your ${snapshot.totalCustomers} customer profiles.`;
    } else {
      reply =
        `Customers needing follow-up (${snapshot.customersNeedingFollowup.length}):\n` +
        snapshot.customersNeedingFollowup
          .map(
            (c) =>
              `• ${c.name} (${c.email}) — Status: ${c.leadStatus}${
                c.nextFollowupAt ? `, Due: ${new Date(c.nextFollowupAt).toLocaleString()}` : ''
              }`
          )
          .join('\n');
    }
  } else if (lower.includes('booking') && lower.includes('pending')) {
    if (snapshot.pendingBookings.length === 0) {
      reply = 'There are currently 0 pending travel bookings in your database.';
    } else {
      reply =
        `Pending travel bookings (${snapshot.pendingBookings.length}):\n` +
        snapshot.pendingBookings
          .map(
            (b) =>
              `• ${b.bookingReference}: ${b.title} (${b.destination}) — Departure: ${b.travelStartDate}`
          )
          .join('\n');
    }
  } else if (lower.includes('invoice') || lower.includes('overdue')) {
    if (snapshot.overdueInvoices === null) {
      reply = `Your current role ("${session.role}") does not have invoice read permissions.`;
    } else if (snapshot.overdueInvoices.length === 0) {
      reply = 'There are currently 0 overdue invoices in your database.';
    } else {
      reply =
        `Overdue customer invoices (${snapshot.overdueInvoices.length}):\n` +
        snapshot.overdueInvoices
          .map(
            (i) =>
              `• ${i.invoiceNumber} — Balance Due: ${i.currency} ${i.balanceDue.toLocaleString()} (Due: ${i.dueDate})`
          )
          .join('\n');
    }
  } else if (lower.includes('enquir')) {
    reply = `${snapshot.enquiriesThisMonthCount} travel/visa enquiries have arrived this month.`;
  } else if (lower.includes('task') || lower.includes('employee')) {
    const entries = Object.entries(snapshot.pendingTasksByAssignee);
    if (entries.length === 0) {
      reply = 'There are currently 0 pending tasks assigned to employees.';
    } else {
      reply =
        `Pending tasks (${snapshot.pendingTasksCount} total):\n` +
        entries
          .map(([assignee, count]) => `• ${assignee === 'unassigned' ? 'Unassigned queue' : `Employee ${assignee.slice(0, 8)}`}: ${count} pending task(s)`)
          .join('\n');
    }
  } else if (lower.includes('sale') || lower.includes('revenue')) {
    if (snapshot.monthlySalesBdt === null) {
      reply = `Your current role ("${session.role}") does not have financial sales visibility.`;
    } else {
      reply = `This month's invoiced sales total ৳${snapshot.monthlySalesBdt.toLocaleString()} BDT${
        snapshot.monthlyExpensesBdt !== null
          ? ` (recorded monthly operating expenses: ৳${snapshot.monthlyExpensesBdt.toLocaleString()} BDT).`
          : '.'
      }`;
    }
  } else if (lower.includes('visa') || lower.includes('document')) {
    if (snapshot.visasNeedingDocuments.length === 0) {
      reply = 'There are currently 0 visa applications awaiting required documents.';
    } else {
      reply =
        `Visa applications requiring documents (${snapshot.visasNeedingDocuments.length}):\n` +
        snapshot.visasNeedingDocuments
          .map(
            (v) =>
              `• ${v.applicationReference} — ${v.applicantName} (${v.country})${
                v.missingDocs.length > 0 ? `: Missing ${v.missingDocs.join(', ')}` : ''
              }`
          )
          .join('\n');
    }
  } else if (lower.includes('draft') || lower.includes('email')) {
    reply =
      `Draft Email (not sent — copy or send from Marketing → Email Campaigns):\n\n` +
      `Subject: Your Upcoming Travel & Visa Assistance with Azraq Trips\n\n` +
      `Dear Valued Traveller,\n\n` +
      `Thank you for connecting with Azraq Trips. Our travel and visa specialists are reviewing your itinerary and will update your Customer Portal as soon as the next step is ready.\n\n` +
      `Warm regards,\nAzraq Trips Customer Care`;
  } else {
    reply =
      `Live Azraq Trips ERP Summary (Authorized Database Snapshot):\n` +
      `• Total Customers: ${snapshot.totalCustomers}\n` +
      `• Customers Needing Follow-up: ${snapshot.customersNeedingFollowup.length}\n` +
      `• Enquiries This Month: ${snapshot.enquiriesThisMonthCount}\n` +
      `• Pending Travel Bookings: ${snapshot.pendingBookings.length}\n` +
      `• Visas Awaiting Documents: ${snapshot.visasNeedingDocuments.length}\n` +
      `• Pending Tasks: ${snapshot.pendingTasksCount}` +
      (snapshot.monthlySalesBdt !== null
        ? `\n• Monthly Sales (BDT): ৳${snapshot.monthlySalesBdt.toLocaleString()}\n• Overdue Invoices: ${snapshot.overdueInvoices?.length || 0}`
        : '');
  }

  return {
    reply,
    groundedFacts: snapshot,
  };
}
