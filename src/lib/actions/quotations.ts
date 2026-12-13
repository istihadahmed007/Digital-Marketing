'use server';

import { createClient } from '@/lib/supabase/server';
import {
  getAuthorizedWorkspace,
  recordSecurityAuditLog,
} from '@/lib/security/auth-context';
import { getTestStore } from '@/lib/security/test-mock-store';
import { createNotificationRecord } from '@/lib/actions/notifications';
import { Quotation, QuotationItem, QuotationItemType, QuotationStatus } from '@/lib/types/erp';
import { revalidatePath } from 'next/cache';
import crypto from 'crypto';

export async function getQuotations(
  workspaceId: string,
  options?: {
    search?: string;
    status?: QuotationStatus | 'all';
    contactId?: string;
  }
): Promise<Quotation[]> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'quotations:read',
  });

  const testStore = getTestStore();
  if (testStore) {
    let list = [...(testStore.quotations.get(session.workspaceId) || [])];
    if (options?.status && options.status !== 'all') {
      list = list.filter((q) => q.status === options.status);
    }
    if (options?.contactId) {
      list = list.filter((q) => q.contact_id === options.contactId);
    }
    if (options?.search?.trim()) {
      const s = options.search.trim().toLowerCase();
      list = list.filter(
        (q) =>
          q.quote_number.toLowerCase().includes(s) ||
          q.title.toLowerCase().includes(s)
      );
    }
    return list;
  }

  const supabase = await createClient();
  if (!supabase) return [];

  let query = supabase
    .from('quotations')
    .select(
      '*, contact:contacts(id, first_name, last_name, email, phone), items:quotation_items(*)'
    )
    .eq('workspace_id', session.workspaceId);

  if (options?.status && options.status !== 'all') {
    query = query.eq('status', options.status);
  }
  if (options?.contactId) {
    query = query.eq('contact_id', options.contactId);
  }
  if (options?.search?.trim()) {
    const term = `%${options.search.trim()}%`;
    query = query.or(`quote_number.ilike.${term},title.ilike.${term}`);
  }

  const { data } = await query.order('created_at', { ascending: false });
  return (data || []) as Quotation[];
}

export async function createQuotation(
  workspaceId: string,
  payload: {
    contact_id: string;
    deal_id?: string | null;
    enquiry_id?: string | null;
    title: string;
    service_type?: string;
    currency?: string;
    exchange_rate?: number;
    discount_amount?: number;
    valid_until?: string | null;
    customer_notes?: string;
    terms_and_conditions?: string;
    internal_notes?: string;
    sendImmediately?: boolean;
    items: Array<{
      item_type?: QuotationItemType;
      description: string;
      quantity: number;
      unit_price: number;
      supplier_unit_cost?: number;
      tax_rate?: number;
    }>;
  }
): Promise<{ success: boolean; quotation?: Quotation; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'quotations:write',
    });

    if (!payload.contact_id) {
      return { success: false, error: 'Please select a customer.' };
    }
    if (!payload.title?.trim()) {
      return { success: false, error: 'Quotation title is required.' };
    }
    if (!Array.isArray(payload.items) || payload.items.length === 0) {
      return { success: false, error: 'At least one quotation line item is required.' };
    }

    const currency = payload.currency || 'BDT';
    const exchangeRate = Math.max(0.0001, Number(payload.exchange_rate) || 1);
    const discountAmount = Math.max(0, Number(payload.discount_amount) || 0);

    let subtotal = 0;
    let taxAmount = 0;

    const preparedItems: Omit<QuotationItem, 'id' | 'quotation_id'>[] = payload.items.map(
      (item, idx) => {
        const qty = Math.max(0.01, Number(item.quantity) || 1);
        const unitPrice = Math.max(0, Number(item.unit_price) || 0);
        const supplierCost = Math.max(0, Number(item.supplier_unit_cost) || 0);
        const taxRate = Math.max(0, Number(item.tax_rate) || 0);
        const baseLine = Number((qty * unitPrice).toFixed(2));
        const lineTax = Number(((baseLine * taxRate) / 100).toFixed(2));
        subtotal = Number((subtotal + baseLine).toFixed(2));
        taxAmount = Number((taxAmount + lineTax).toFixed(2));
        return {
          workspace_id: session.workspaceId,
          item_type: item.item_type || 'service',
          description: item.description.trim(),
          quantity: qty,
          unit_price: unitPrice,
          supplier_unit_cost: supplierCost,
          tax_rate: taxRate,
          line_total: Number((baseLine + lineTax).toFixed(2)),
          sort_order: idx,
        };
      }
    );

    const totalAmount = Math.max(
      0,
      Number((subtotal - discountAmount + taxAmount).toFixed(2))
    );
    const quoteNumber = `AZR-QT-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
    const status: QuotationStatus = payload.sendImmediately ? 'sent' : 'draft';

    const testStore = getTestStore();
    let createdQuote: Quotation;

    if (testStore) {
      const quoteId = crypto.randomUUID();
      const itemsWithIds: QuotationItem[] = preparedItems.map((it) => ({
        ...it,
        id: crypto.randomUUID(),
        quotation_id: quoteId,
      }));
      createdQuote = {
        id: quoteId,
        workspace_id: session.workspaceId,
        quote_number: quoteNumber,
        contact_id: payload.contact_id,
        deal_id: payload.deal_id || null,
        enquiry_id: payload.enquiry_id || null,
        title: payload.title.trim(),
        service_type: payload.service_type || 'tour_package',
        status,
        currency,
        exchange_rate: exchangeRate,
        subtotal,
        discount_amount: discountAmount,
        tax_amount: taxAmount,
        total_amount: totalAmount,
        valid_until: payload.valid_until || null,
        customer_notes: payload.customer_notes?.trim() || null,
        terms_and_conditions: payload.terms_and_conditions?.trim() || null,
        internal_notes: payload.internal_notes?.trim() || null,
        sent_at: status === 'sent' ? new Date().toISOString() : null,
        accepted_at: null,
        assigned_to: session.user.id,
        created_by: session.user.id,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        items: itemsWithIds,
      };
      const list = testStore.quotations.get(session.workspaceId) || [];
      list.unshift(createdQuote);
      testStore.quotations.set(session.workspaceId, list);
    } else {
      const supabase = await createClient();
      if (!supabase) return { success: false, error: 'Database unconfigured' };

      const { data: quoteRow, error: qErr } = await supabase
        .from('quotations')
        .insert({
          workspace_id: session.workspaceId,
          quote_number: quoteNumber,
          contact_id: payload.contact_id,
          deal_id: payload.deal_id || null,
          enquiry_id: payload.enquiry_id || null,
          title: payload.title.trim(),
          service_type: payload.service_type || 'tour_package',
          status,
          currency,
          exchange_rate: exchangeRate,
          subtotal,
          discount_amount: discountAmount,
          tax_amount: taxAmount,
          total_amount: totalAmount,
          valid_until: payload.valid_until || null,
          customer_notes: payload.customer_notes?.trim() || null,
          terms_and_conditions: payload.terms_and_conditions?.trim() || null,
          internal_notes: payload.internal_notes?.trim() || null,
          sent_at: status === 'sent' ? new Date().toISOString() : null,
          assigned_to: session.user.id,
          created_by: session.user.id,
        })
        .select('*')
        .single();

      if (qErr || !quoteRow) {
        return { success: false, error: qErr?.message || 'Failed to create quotation' };
      }

      const { data: insertedItems, error: itemsErr } = await supabase
        .from('quotation_items')
        .insert(
          preparedItems.map((it) => ({
            ...it,
            quotation_id: quoteRow.id,
          }))
        )
        .select('*');

      if (itemsErr) {
        return { success: false, error: itemsErr.message };
      }

      if (payload.enquiry_id) {
        await supabase
          .from('customer_enquiries')
          .update({ status: 'quoted', updated_at: new Date().toISOString() })
          .eq('workspace_id', session.workspaceId)
          .eq('id', payload.enquiry_id);
      }

      await supabase.from('activities').insert({
        workspace_id: session.workspaceId,
        contact_id: payload.contact_id,
        type: 'quotation',
        title: `Quotation ${quoteNumber} ${status === 'sent' ? 'sent' : 'drafted'}`,
        description: `${payload.title.trim()} — ${currency} ${totalAmount.toLocaleString()}`,
        user_id: session.user.id,
        is_customer_visible: status === 'sent',
      });

      createdQuote = {
        ...(quoteRow as Quotation),
        items: (insertedItems || []) as QuotationItem[],
      };
    }

    if (status === 'sent') {
      await createNotificationRecord({
        workspaceId: session.workspaceId,
        audience: 'customer',
        contactId: payload.contact_id,
        category: 'quotation',
        title: `New Quotation Available: ${quoteNumber}`,
        message: `Your quotation "${payload.title.trim()}" (${currency} ${totalAmount.toLocaleString()}) is ready for review.`,
        actionUrl: '/portal/account?tab=quotations',
      });

      try {
        const { dispatchCrmEventTriggers } = await import('@/lib/actions/automations');
        await dispatchCrmEventTriggers(session.workspaceId, 'quotation_created', createdQuote.id, {
          quotationId: createdQuote.id,
          quoteNumber,
          contactId: payload.contact_id,
          totalAmount,
          currency,
        });
      } catch {}
    }

    await recordSecurityAuditLog({
      workspaceId: session.workspaceId,
      actorUserId: session.user.id,
      actorRole: session.role,
      action: 'quotation.created',
      entityType: 'quotation',
      entityId: createdQuote.id,
      summary: `Created quotation ${quoteNumber} (${currency} ${totalAmount})`,
    });

    try {
      revalidatePath('/quotations');
      revalidatePath(`/customers/${payload.contact_id}`);
      revalidatePath('/portal/account');
    } catch {}

    return { success: true, quotation: createdQuote };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}

export async function updateQuotationStatus(
  workspaceId: string,
  quotationId: string,
  status: QuotationStatus
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'quotations:write',
    });

    const testStore = getTestStore();
    if (testStore) {
      const list = testStore.quotations.get(session.workspaceId) || [];
      const q = list.find((item) => item.id === quotationId);
      if (!q) return { success: false, error: 'Quotation not found' };
      q.status = status;
      if (status === 'sent') q.sent_at = new Date().toISOString();
      if (status === 'accepted') q.accepted_at = new Date().toISOString();
      q.updated_at = new Date().toISOString();
      testStore.quotations.set(session.workspaceId, list);
      if (status === 'sent') {
        await createNotificationRecord({
          workspaceId: session.workspaceId,
          audience: 'customer',
          contactId: q.contact_id,
          category: 'quotation',
          title: `Quotation Sent: ${q.quote_number}`,
          message: `Your quotation "${q.title}" is ready to review in your portal.`,
          actionUrl: '/portal/account?tab=quotations',
        });
      }
      return { success: true };
    }

    const supabase = await createClient();
    if (!supabase) return { success: false, error: 'Database unconfigured' };

    const { data: updated, error } = await supabase
      .from('quotations')
      .update({
        status,
        ...(status === 'sent' ? { sent_at: new Date().toISOString() } : {}),
        ...(status === 'accepted' ? { accepted_at: new Date().toISOString() } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('workspace_id', session.workspaceId)
      .eq('id', quotationId)
      .select('*')
      .single();

    if (error || !updated) return { success: false, error: error?.message || 'Update failed' };

    if (status === 'sent') {
      await createNotificationRecord({
        workspaceId: session.workspaceId,
        audience: 'customer',
        contactId: updated.contact_id,
        category: 'quotation',
        title: `Quotation Sent: ${updated.quote_number}`,
        message: `Your quotation "${updated.title}" (${updated.currency} ${updated.total_amount}) is ready for review.`,
        actionUrl: '/portal/account?tab=quotations',
      });

      try {
        const { dispatchCrmEventTriggers } = await import('@/lib/actions/automations');
        await dispatchCrmEventTriggers(session.workspaceId, 'quotation_created', updated.id, {
          quotationId: updated.id,
          quoteNumber: updated.quote_number,
          contactId: updated.contact_id,
          totalAmount: updated.total_amount,
          currency: updated.currency,
        });
      } catch {}
    }

    try {
      revalidatePath('/quotations');
      revalidatePath('/portal/account');
    } catch {}
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}
