'use server';

import { createClient } from '@/lib/supabase/server';
import {
  getAuthorizedWorkspace,
  recordSecurityAuditLog,
} from '@/lib/security/auth-context';
import { getTestStore } from '@/lib/security/test-mock-store';
import { createNotificationRecord } from '@/lib/actions/notifications';
import {
  VisaApplication,
  VisaCategory,
  VisaApplicationStatus,
  VisaChecklistItem,
  VisaWorkflowStageConfig,
  VisaStageHistoryEntry,
} from '@/lib/types/erp';
import { DEFAULT_VISA_STAGES, DEFAULT_VISA_CHECKLIST } from '@/lib/erp/visa-defaults';
import { revalidatePath } from 'next/cache';
import crypto from 'crypto';

export async function getVisaWorkflowStages(
  workspaceId: string
): Promise<VisaWorkflowStageConfig[]> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'visas:read',
    });

    const supabase = await createClient();
    if (!supabase) return DEFAULT_VISA_STAGES;

    const { data } = await supabase
      .from('workspaces')
      .select('visa_workflow_stages')
      .eq('id', session.workspaceId)
      .maybeSingle();

    if (Array.isArray(data?.visa_workflow_stages) && data.visa_workflow_stages.length > 0) {
      return [...data.visa_workflow_stages].sort((a, b) => a.order - b.order);
    }
    return DEFAULT_VISA_STAGES;
  } catch {
    return DEFAULT_VISA_STAGES;
  }
}

export async function saveVisaWorkflowStages(
  workspaceId: string,
  stages: VisaWorkflowStageConfig[]
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredRole: 'admin',
    });

    if (!Array.isArray(stages) || stages.length < 2) {
      return { success: false, error: 'At least two visa workflow stages are required.' };
    }

    const normalized = stages.map((s, idx) => ({
      key: s.key.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_'),
      label: s.label.trim(),
      order: idx + 1,
    }));

    const supabase = await createClient();
    if (supabase) {
      const { error } = await supabase
        .from('workspaces')
        .update({
          visa_workflow_stages: normalized,
          updated_at: new Date().toISOString(),
        })
        .eq('id', session.workspaceId);
      if (error) return { success: false, error: error.message };
    }

    try {
      revalidatePath('/visas');
      revalidatePath('/settings/workspace');
    } catch {}
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}

export async function getVisaApplications(
  workspaceId: string,
  options?: {
    search?: string;
    status?: VisaApplicationStatus | 'all';
    stage?: string;
    country?: string;
  }
): Promise<VisaApplication[]> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'visas:read',
  });

  const testStore = getTestStore();
  if (testStore) {
    let list = [...(testStore.visas.get(session.workspaceId) || [])];
    if (options?.status && options.status !== 'all') {
      list = list.filter((v) => v.status === options.status);
    }
    if (options?.stage && options.stage !== 'all') {
      list = list.filter((v) => v.current_stage === options.stage);
    }
    if (options?.search?.trim()) {
      const q = options.search.trim().toLowerCase();
      list = list.filter(
        (v) =>
          v.application_reference.toLowerCase().includes(q) ||
          v.applicant_name.toLowerCase().includes(q) ||
          v.country.toLowerCase().includes(q) ||
          v.passport_number.toLowerCase().includes(q)
      );
    }
    return list;
  }

  const supabase = await createClient();
  if (!supabase) return [];

  let query = supabase
    .from('visa_applications')
    .select(
      '*, contact:contacts(id, first_name, last_name, email, phone), history:visa_stage_history(*)'
    )
    .eq('workspace_id', session.workspaceId);

  if (options?.status && options.status !== 'all') {
    query = query.eq('status', options.status);
  }
  if (options?.stage && options.stage !== 'all') {
    query = query.eq('current_stage', options.stage);
  }
  if (options?.search?.trim()) {
    const term = `%${options.search.trim()}%`;
    query = query.or(
      `application_reference.ilike.${term},applicant_name.ilike.${term},country.ilike.${term},passport_number.ilike.${term}`
    );
  }

  const { data } = await query.order('created_at', { ascending: false });
  return (data || []) as VisaApplication[];
}

export async function createVisaApplication(
  workspaceId: string,
  payload: {
    contact_id: string;
    booking_id?: string | null;
    supplier_id?: string | null;
    country: string;
    visa_category: VisaCategory;
    applicant_name: string;
    passport_number: string;
    passport_expiry?: string | null;
    nationality?: string;
    intended_travel_date?: string | null;
    currency?: string;
    exchange_rate?: number;
    embassy_fee?: number;
    service_charge?: number;
    supplier_cost?: number;
    expected_decision_date?: string | null;
    assigned_to?: string | null;
    document_checklist?: VisaChecklistItem[];
    customer_notes?: string;
    internal_notes?: string;
  }
): Promise<{ success: boolean; visa?: VisaApplication; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'visas:write',
    });

    if (
      !payload.contact_id ||
      !payload.country?.trim() ||
      !payload.applicant_name?.trim() ||
      !payload.passport_number?.trim()
    ) {
      return {
        success: false,
        error: 'Customer, country, applicant name, and passport number are required.',
      };
    }

    const appRef = `AZR-VS-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
    const embassyFee = Math.max(0, Number(payload.embassy_fee) || 0);
    const serviceCharge = Math.max(0, Number(payload.service_charge) || 0);
    const supplierCost = Math.max(0, Number(payload.supplier_cost) || 0);
    const totalFee = Number((embassyFee + serviceCharge).toFixed(2));
    const checklist =
      Array.isArray(payload.document_checklist) && payload.document_checklist.length > 0
        ? payload.document_checklist
        : DEFAULT_VISA_CHECKLIST;

    const testStore = getTestStore();
    let createdVisa: VisaApplication;

    if (testStore) {
      const visaId = crypto.randomUUID();
      const initialHistory: VisaStageHistoryEntry = {
        id: crypto.randomUUID(),
        workspace_id: session.workspaceId,
        visa_application_id: visaId,
        from_stage: null,
        to_stage: 'document_collection',
        status: 'pending_documents',
        note: 'Visa application opened.',
        is_customer_visible: true,
        changed_by: session.user.id,
        created_at: new Date().toISOString(),
      };
      createdVisa = {
        id: visaId,
        workspace_id: session.workspaceId,
        application_reference: appRef,
        contact_id: payload.contact_id,
        booking_id: payload.booking_id || null,
        supplier_id: payload.supplier_id || null,
        country: payload.country.trim(),
        visa_category: payload.visa_category,
        applicant_name: payload.applicant_name.trim(),
        passport_number: payload.passport_number.trim().toUpperCase(),
        passport_expiry: payload.passport_expiry || null,
        nationality: payload.nationality?.trim() || 'Bangladeshi',
        date_of_birth: null,
        intended_travel_date: payload.intended_travel_date || null,
        current_stage: 'document_collection',
        status: 'pending_documents',
        document_checklist: checklist,
        currency: payload.currency || 'BDT',
        exchange_rate: Math.max(0.0001, Number(payload.exchange_rate) || 1),
        embassy_fee: embassyFee,
        service_charge: serviceCharge,
        supplier_cost: supplierCost,
        total_fee: totalFee,
        payment_status: 'unpaid',
        submission_date: null,
        expected_decision_date: payload.expected_decision_date || null,
        approved_visa_number: null,
        visa_valid_until: null,
        assigned_to: payload.assigned_to || session.user.id,
        customer_notes: payload.customer_notes?.trim() || null,
        internal_notes: payload.internal_notes?.trim() || null,
        created_by: session.user.id,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        history: [initialHistory],
      };
      const list = testStore.visas.get(session.workspaceId) || [];
      list.unshift(createdVisa);
      testStore.visas.set(session.workspaceId, list);
    } else {
      const supabase = await createClient();
      if (!supabase) return { success: false, error: 'Database unconfigured' };

      const { data: visaRow, error: vErr } = await supabase
        .from('visa_applications')
        .insert({
          workspace_id: session.workspaceId,
          application_reference: appRef,
          contact_id: payload.contact_id,
          booking_id: payload.booking_id || null,
          supplier_id: payload.supplier_id || null,
          country: payload.country.trim(),
          visa_category: payload.visa_category,
          applicant_name: payload.applicant_name.trim(),
          passport_number: payload.passport_number.trim().toUpperCase(),
          passport_expiry: payload.passport_expiry || null,
          nationality: payload.nationality?.trim() || 'Bangladeshi',
          intended_travel_date: payload.intended_travel_date || null,
          current_stage: 'document_collection',
          status: 'pending_documents',
          document_checklist: checklist,
          currency: payload.currency || 'BDT',
          exchange_rate: Math.max(0.0001, Number(payload.exchange_rate) || 1),
          embassy_fee: embassyFee,
          service_charge: serviceCharge,
          supplier_cost: supplierCost,
          total_fee: totalFee,
          expected_decision_date: payload.expected_decision_date || null,
          assigned_to: payload.assigned_to || session.user.id,
          customer_notes: payload.customer_notes?.trim() || null,
          internal_notes: payload.internal_notes?.trim() || null,
          created_by: session.user.id,
        })
        .select('*')
        .single();

      if (vErr || !visaRow) {
        return { success: false, error: vErr?.message || 'Failed to create visa application' };
      }

      await supabase.from('visa_stage_history').insert({
        workspace_id: session.workspaceId,
        visa_application_id: visaRow.id,
        from_stage: null,
        to_stage: 'document_collection',
        status: 'pending_documents',
        note: 'Visa application opened and checklist issued.',
        is_customer_visible: true,
        changed_by: session.user.id,
      });

      await supabase.from('activities').insert({
        workspace_id: session.workspaceId,
        contact_id: payload.contact_id,
        type: 'visa',
        title: `Visa Application Opened (${appRef})`,
        description: `${payload.country.trim()} ${payload.visa_category} visa for ${payload.applicant_name.trim()}.`,
        user_id: session.user.id,
        is_customer_visible: true,
      });

      createdVisa = visaRow as VisaApplication;
    }

    await createNotificationRecord({
      workspaceId: session.workspaceId,
      audience: 'customer',
      contactId: payload.contact_id,
      category: 'visa',
      title: `Visa Application Registered: ${appRef}`,
      message: `Your ${payload.country.trim()} ${payload.visa_category} visa application is open. Please review the required document checklist in your portal.`,
      actionUrl: '/portal/account?tab=visas',
    });

    await recordSecurityAuditLog({
      workspaceId: session.workspaceId,
      actorUserId: session.user.id,
      actorRole: session.role,
      action: 'visa.created',
      entityType: 'visa_application',
      entityId: createdVisa.id,
      summary: `Created visa application ${appRef} for ${payload.country}`,
    });

    try {
      revalidatePath('/visas');
      revalidatePath('/dashboard');
      revalidatePath('/portal/account');
    } catch {}

    return { success: true, visa: createdVisa };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}

export async function advanceVisaApplicationStage(
  workspaceId: string,
  visaId: string,
  updates: {
    next_stage: string;
    status?: VisaApplicationStatus;
    note?: string;
    is_customer_visible?: boolean;
    document_checklist?: VisaChecklistItem[];
    approved_visa_number?: string;
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'visas:write',
    });

    const stageToStatusMap: Record<string, VisaApplicationStatus> = {
      document_collection: 'pending_documents',
      verification: 'in_review',
      embassy_submission: 'submitted',
      biometrics_interview: 'processing',
      processing: 'processing',
      approved: 'approved',
      delivered: 'delivered',
      rejected: 'rejected',
    };
    const nextStatus = updates.status || stageToStatusMap[updates.next_stage] || 'processing';
    const customerVisible = updates.is_customer_visible !== false;

    const testStore = getTestStore();
    if (testStore) {
      const list = testStore.visas.get(session.workspaceId) || [];
      const visa = list.find((v) => v.id === visaId);
      if (!visa) return { success: false, error: 'Visa application not found' };
      const prevStage = visa.current_stage;
      visa.current_stage = updates.next_stage;
      visa.status = nextStatus;
      if (updates.document_checklist) visa.document_checklist = updates.document_checklist;
      if (updates.approved_visa_number) visa.approved_visa_number = updates.approved_visa_number;
      visa.updated_at = new Date().toISOString();
      visa.history = [
        {
          id: crypto.randomUUID(),
          workspace_id: session.workspaceId,
          visa_application_id: visa.id,
          from_stage: prevStage,
          to_stage: updates.next_stage,
          status: nextStatus,
          note: updates.note || null,
          is_customer_visible: customerVisible,
          changed_by: session.user.id,
          created_at: new Date().toISOString(),
        },
        ...(visa.history || []),
      ];
      testStore.visas.set(session.workspaceId, list);
      if (customerVisible) {
        await createNotificationRecord({
          workspaceId: session.workspaceId,
          audience: 'customer',
          contactId: visa.contact_id,
          category: 'visa',
          title: `Visa Update (${visa.application_reference}): ${updates.next_stage.replace(/_/g, ' ')}`,
          message: updates.note || `Your ${visa.country} visa application moved to ${updates.next_stage.replace(/_/g, ' ')}.`,
          actionUrl: '/portal/account?tab=visas',
        });
      }
      return { success: true };
    }

    const supabase = await createClient();
    if (!supabase) return { success: false, error: 'Database unconfigured' };

    const { data: current } = await supabase
      .from('visa_applications')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('id', visaId)
      .maybeSingle();

    if (!current) return { success: false, error: 'Visa application not found' };

    const { error } = await supabase
      .from('visa_applications')
      .update({
        current_stage: updates.next_stage,
        status: nextStatus,
        ...(updates.document_checklist ? { document_checklist: updates.document_checklist } : {}),
        ...(updates.approved_visa_number ? { approved_visa_number: updates.approved_visa_number } : {}),
        ...(updates.next_stage === 'embassy_submission' && !current.submission_date
          ? { submission_date: new Date().toISOString().slice(0, 10) }
          : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('workspace_id', session.workspaceId)
      .eq('id', visaId);

    if (error) return { success: false, error: error.message };

    await supabase.from('visa_stage_history').insert({
      workspace_id: session.workspaceId,
      visa_application_id: visaId,
      from_stage: current.current_stage,
      to_stage: updates.next_stage,
      status: nextStatus,
      note: updates.note?.trim() || null,
      is_customer_visible: customerVisible,
      changed_by: session.user.id,
    });

    if (customerVisible) {
      await createNotificationRecord({
        workspaceId: session.workspaceId,
        audience: 'customer',
        contactId: current.contact_id,
        category: 'visa',
        title: `Visa Stage Updated (${current.application_reference})`,
        message:
          updates.note?.trim() ||
          `Your ${current.country} visa application progressed to "${updates.next_stage.replace(/_/g, ' ')}".`,
        actionUrl: '/portal/account?tab=visas',
      });
    }

    if (current.assigned_to) {
      await createNotificationRecord({
        workspaceId: session.workspaceId,
        audience: 'internal',
        recipientUserId: current.assigned_to,
        category: 'visa',
        title: `Visa ${current.application_reference} → ${updates.next_stage.replace(/_/g, ' ')}`,
        message: `${current.applicant_name} (${current.country}) updated to ${nextStatus}.`,
        actionUrl: '/visas',
      });
    }

    try {
      const { dispatchCrmEventTriggers } = await import('@/lib/actions/automations');
      await dispatchCrmEventTriggers(session.workspaceId, 'visa_updated', visaId, {
        visaApplicationId: visaId,
        applicationReference: current.application_reference,
        contactId: current.contact_id,
        country: current.country,
        fromStage: current.current_stage,
        toStage: updates.next_stage,
        status: nextStatus,
      });
    } catch {}

    try {
      revalidatePath('/visas');
      revalidatePath('/dashboard');
      revalidatePath('/portal/account');
    } catch {}
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}
