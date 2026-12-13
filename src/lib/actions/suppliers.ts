'use server';

import { createClient } from '@/lib/supabase/server';
import {
  getAuthorizedWorkspace,
  recordSecurityAuditLog,
} from '@/lib/security/auth-context';
import { getTestStore } from '@/lib/security/test-mock-store';
import { Supplier, SupplierCategory } from '@/lib/types/erp';
import { revalidatePath } from 'next/cache';
import crypto from 'crypto';

export async function getSuppliers(
  workspaceId: string,
  options?: {
    search?: string;
    category?: SupplierCategory | 'all';
    onlyActive?: boolean;
  }
): Promise<Supplier[]> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'suppliers:read',
  });

  const testStore = getTestStore();
  if (testStore) {
    let list = [...(testStore.suppliers.get(session.workspaceId) || [])];
    if (options?.onlyActive) list = list.filter((s) => s.is_active);
    if (options?.category && options.category !== 'all') {
      list = list.filter((s) => s.category === options.category);
    }
    if (options?.search?.trim()) {
      const q = options.search.trim().toLowerCase();
      list = list.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.contact_person || '').toLowerCase().includes(q) ||
          (s.email || '').toLowerCase().includes(q)
      );
    }
    return list;
  }

  const supabase = await createClient();
  if (!supabase) return [];

  let query = supabase
    .from('suppliers')
    .select('*')
    .eq('workspace_id', session.workspaceId);

  if (options?.onlyActive) query = query.eq('is_active', true);
  if (options?.category && options.category !== 'all') {
    query = query.eq('category', options.category);
  }
  if (options?.search?.trim()) {
    const term = `%${options.search.trim()}%`;
    query = query.or(`name.ilike.${term},contact_person.ilike.${term},email.ilike.${term}`);
  }

  const { data } = await query.order('name', { ascending: true });
  return (data || []) as Supplier[];
}

export async function createOrUpdateSupplier(
  workspaceId: string,
  payload: {
    id?: string;
    name: string;
    category: SupplierCategory;
    contact_person?: string;
    email?: string;
    phone?: string;
    city?: string;
    country?: string;
    default_currency?: string;
    payment_terms_days?: number;
    bank_details?: string;
    rating?: number | null;
    is_active?: boolean;
    notes?: string;
  }
): Promise<{ success: boolean; supplier?: Supplier; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'suppliers:write',
    });

    if (!payload.name?.trim()) {
      return { success: false, error: 'Supplier name is required.' };
    }

    const testStore = getTestStore();
    if (testStore) {
      const list = testStore.suppliers.get(session.workspaceId) || [];
      if (payload.id) {
        const idx = list.findIndex((s) => s.id === payload.id);
        if (idx === -1) return { success: false, error: 'Supplier not found' };
        list[idx] = {
          ...list[idx],
          name: payload.name.trim(),
          category: payload.category,
          contact_person: payload.contact_person?.trim() || null,
          email: payload.email?.trim() || null,
          phone: payload.phone?.trim() || null,
          city: payload.city?.trim() || null,
          country: payload.country?.trim() || 'Bangladesh',
          default_currency: payload.default_currency || 'BDT',
          payment_terms_days: Number(payload.payment_terms_days ?? 15),
          bank_details: payload.bank_details?.trim() || null,
          rating: payload.rating ?? list[idx].rating,
          is_active: payload.is_active ?? list[idx].is_active,
          notes: payload.notes?.trim() || null,
          updated_at: new Date().toISOString(),
        };
        testStore.suppliers.set(session.workspaceId, list);
        return { success: true, supplier: list[idx] };
      }

      const created: Supplier = {
        id: crypto.randomUUID(),
        workspace_id: session.workspaceId,
        supplier_code: `SUP-${Math.floor(1000 + Math.random() * 9000)}`,
        name: payload.name.trim(),
        category: payload.category,
        contact_person: payload.contact_person?.trim() || null,
        email: payload.email?.trim() || null,
        phone: payload.phone?.trim() || null,
        address: null,
        city: payload.city?.trim() || null,
        country: payload.country?.trim() || 'Bangladesh',
        default_currency: payload.default_currency || 'BDT',
        payment_terms_days: Number(payload.payment_terms_days ?? 15),
        bank_details: payload.bank_details?.trim() || null,
        tax_id: null,
        rating: payload.rating ?? 5,
        is_active: payload.is_active ?? true,
        notes: payload.notes?.trim() || null,
        created_by: session.user.id,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      list.unshift(created);
      testStore.suppliers.set(session.workspaceId, list);
      return { success: true, supplier: created };
    }

    const supabase = await createClient();
    if (!supabase) return { success: false, error: 'Database unconfigured' };

    const row = {
      name: payload.name.trim(),
      category: payload.category,
      contact_person: payload.contact_person?.trim() || null,
      email: payload.email?.trim() || null,
      phone: payload.phone?.trim() || null,
      city: payload.city?.trim() || null,
      country: payload.country?.trim() || 'Bangladesh',
      default_currency: payload.default_currency || 'BDT',
      payment_terms_days: Number(payload.payment_terms_days ?? 15),
      bank_details: payload.bank_details?.trim() || null,
      rating: payload.rating ?? null,
      is_active: payload.is_active ?? true,
      notes: payload.notes?.trim() || null,
      updated_at: new Date().toISOString(),
    };

    let saved: any;
    if (payload.id) {
      const { data, error } = await supabase
        .from('suppliers')
        .update(row)
        .eq('workspace_id', session.workspaceId)
        .eq('id', payload.id)
        .select('*')
        .single();
      if (error || !data) return { success: false, error: error?.message || 'Update failed' };
      saved = data;
    } else {
      const { data, error } = await supabase
        .from('suppliers')
        .insert({
          ...row,
          workspace_id: session.workspaceId,
          supplier_code: `SUP-${Math.floor(1000 + Math.random() * 9000)}`,
          created_by: session.user.id,
        })
        .select('*')
        .single();
      if (error || !data) return { success: false, error: error?.message || 'Creation failed' };
      saved = data;
    }

    await recordSecurityAuditLog({
      workspaceId: session.workspaceId,
      actorUserId: session.user.id,
      actorRole: session.role,
      action: payload.id ? 'supplier.updated' : 'supplier.created',
      entityType: 'supplier',
      entityId: saved.id,
      summary: `${payload.id ? 'Updated' : 'Created'} supplier ${saved.name}`,
    });

    try {
      revalidatePath('/suppliers');
      revalidatePath('/bookings');
    } catch {}
    return { success: true, supplier: saved as Supplier };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}
