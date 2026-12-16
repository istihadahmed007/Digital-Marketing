'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  getAuthorizedWorkspace,
  isInternalStaffRole,
  recordSecurityAuditLog,
} from '@/lib/security/auth-context';
import { getTestStore } from '@/lib/security/test-mock-store';
import { Workspace, WorkspaceMember, WorkspaceRole } from '@/lib/types/crm';
import { revalidatePath } from 'next/cache';

const VALID_ROLES = new Set<WorkspaceRole>([
  'owner',
  'admin',
  'sales',
  'travel_consultant',
  'visa_officer',
  'accountant',
  'marketing',
  'customer',
  'member',
]);

type StaffWorkspace = Workspace & { membershipRole: WorkspaceRole };

export async function getUserWorkspaces(): Promise<StaffWorkspace[]> {
  const supabase = await createClient();
  if (!supabase) return [];

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return [];

  const { data, error } = await supabase
    .from('workspace_members')
    // Older schemas omit is_active. Read membership fields without naming a missing column.
    .select('*, workspace:workspaces(*)')
    .eq('user_id', user.id)
    .order('created_at').order('workspace_id');

  if (error || !data) {
    console.error('Error fetching user workspaces:', error);
    return [];
  }

  const workspaces: StaffWorkspace[] = [];
  for (const item of data) {
    if (item.workspace && item.is_active !== false && isInternalStaffRole(item.role)) {
      workspaces.push({ ...(item.workspace as unknown as Workspace), membershipRole: item.role });
    }
  }

  return workspaces;
}

export async function createWorkspace(
  name: string,
  slug?: string
): Promise<{ success: boolean; workspace?: Workspace; error?: string }> {
  const supabase = await createClient();
  if (!supabase) {
    return { success: false, error: 'Supabase credentials not configured' };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'User is not authenticated' };
  }

  const cleanName = name.trim();
  if (!cleanName) {
    return { success: false, error: 'Workspace name is required' };
  }

  const generatedSlug =
    (slug || cleanName)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') +
    '-' +
    Math.random().toString(36).substring(2, 6);

  const adminClient = createAdminClient();
  const db = adminClient || supabase;

  const { data: workspaceData, error: wsError } = await db
    .from('workspaces')
    .insert({
      name: cleanName,
      slug: generatedSlug,
      created_by: user.id,
      default_currency: 'BDT',
      timezone: 'Asia/Dhaka',
    })
    .select('*')
    .single();

  if (wsError || !workspaceData) {
    return { success: false, error: wsError?.message || 'Failed to create workspace' };
  }

  const { error: memberError } = await db.from('workspace_members').insert({
    workspace_id: workspaceData.id,
    user_id: user.id,
    role: 'owner',
    email: user.email || null,
    is_active: true,
  });

  if (memberError) {
    return { success: false, error: memberError.message };
  }

  revalidatePath('/dashboard');
  return { success: true, workspace: workspaceData as Workspace };
}

export async function getWorkspaceMembers(workspaceId: string): Promise<WorkspaceMember[]> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'settings:read',
    });

    const supabase = await createClient();
    if (!supabase) return [];

    const { data, error } = await supabase
      .from('workspace_members')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .order('created_at', { ascending: true });

    if (error || !data) {
      return [];
    }

    return data as WorkspaceMember[];
  } catch {
    return [];
  }
}

export async function updateWorkspaceProfile(
  workspaceId: string,
  payload: {
    name: string;
    business_email?: string;
    business_phone?: string;
    business_address?: string;
    default_currency?: string;
    timezone?: string;
  }
): Promise<{ success: boolean; workspace?: Workspace; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'settings:manage',
    });

    const cleanName = payload.name?.trim();
    if (!cleanName) {
      return { success: false, error: 'Business name is required.' };
    }

    const supabase = await createClient();
    if (!supabase) return { success: false, error: 'Database unconfigured' };

    const { data, error } = await supabase
      .from('workspaces')
      .update({
        name: cleanName,
        business_email: payload.business_email?.trim() || null,
        business_phone: payload.business_phone?.trim() || null,
        business_address: payload.business_address?.trim() || null,
        default_currency: payload.default_currency || 'BDT',
        timezone: payload.timezone || 'Asia/Dhaka',
        updated_at: new Date().toISOString(),
      })
      .eq('id', session.workspaceId)
      .select('*')
      .single();

    if (error) return { success: false, error: error.message };

    await recordSecurityAuditLog({
      workspaceId: session.workspaceId,
      actorUserId: session.user.id,
      actorRole: session.role,
      action: 'workspace.profile_updated',
      entityType: 'workspace',
      entityId: session.workspaceId,
      summary: `Updated workspace profile for ${cleanName}`,
    });

    try {
      revalidatePath('/settings/workspace');
    } catch {}
    return { success: true, workspace: data as Workspace };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}

export async function updateWorkspaceMemberRole(
  workspaceId: string,
  memberId: string,
  newRole: WorkspaceRole
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'settings:manage',
    });

    if (!VALID_ROLES.has(newRole)) {
      return { success: false, error: 'Invalid role selection.' };
    }

    const supabase = await createClient();
    if (!supabase) return { success: false, error: 'Database unconfigured' };

    const { data: members } = await supabase
      .from('workspace_members')
      .select('*')
      .eq('workspace_id', session.workspaceId);

    const target = (members || []).find((m: any) => m.id === memberId);
    if (!target) return { success: false, error: 'Team member not found.' };

    // Prevent removing the last owner
    const ownerCount = (members || []).filter(
      (m: any) => m.role === 'owner' && m.is_active !== false
    ).length;
    if (target.role === 'owner' && newRole !== 'owner' && ownerCount <= 1) {
      return {
        success: false,
        error: 'Cannot demote the only active owner of the workspace.',
      };
    }

    // Only an existing owner can assign owner role
    if (newRole === 'owner' && session.role !== 'owner') {
      return {
        success: false,
        error: 'Only an Owner can promote another member to Owner.',
      };
    }

    const { error } = await supabase
      .from('workspace_members')
      .update({ role: newRole })
      .eq('workspace_id', session.workspaceId)
      .eq('id', memberId);

    if (error) return { success: false, error: error.message };

    await recordSecurityAuditLog({
      workspaceId: session.workspaceId,
      actorUserId: session.user.id,
      actorRole: session.role,
      action: 'workspace.member_role_changed',
      entityType: 'workspace_member',
      entityId: memberId,
      summary: `Changed member role from ${target.role} to ${newRole}`,
      metadata: { targetUserId: target.user_id, previousRole: target.role, newRole },
    });

    try {
      revalidatePath('/settings/workspace');
    } catch {}
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}

export async function toggleWorkspaceMemberActive(
  workspaceId: string,
  memberId: string,
  isActive: boolean
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'settings:manage',
    });

    const supabase = await createClient();
    if (!supabase) return { success: false, error: 'Database unconfigured' };

    const { data: target } = await supabase
      .from('workspace_members')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('id', memberId)
      .maybeSingle();

    if (!target) return { success: false, error: 'Member not found.' };
    if (target.user_id === session.user.id && !isActive) {
      return { success: false, error: 'You cannot deactivate your own active session.' };
    }
    if (target.role === 'owner' && !isActive) {
      return { success: false, error: 'Owner account cannot be deactivated.' };
    }

    const { error } = await supabase
      .from('workspace_members')
      .update({ is_active: isActive })
      .eq('workspace_id', session.workspaceId)
      .eq('id', memberId);

    if (error) return { success: false, error: error.message };

    await recordSecurityAuditLog({
      workspaceId: session.workspaceId,
      actorUserId: session.user.id,
      actorRole: session.role,
      action: isActive ? 'workspace.member_activated' : 'workspace.member_deactivated',
      entityType: 'workspace_member',
      entityId: memberId,
      summary: `${isActive ? 'Activated' : 'Deactivated'} workspace member ${target.email || target.user_id}`,
    });

    try {
      revalidatePath('/settings/workspace');
    } catch {}
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}

export async function addWorkspaceMemberByEmail(
  workspaceId: string,
  payload: {
    email: string;
    role: WorkspaceRole;
    display_name?: string;
  }
): Promise<{ success: boolean; member?: WorkspaceMember; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'settings:manage',
    });

    const cleanEmail = payload.email?.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { success: false, error: 'Valid employee email address is required.' };
    }
    if (!VALID_ROLES.has(payload.role)) {
      return { success: false, error: 'Invalid role specified.' };
    }
    if (payload.role === 'owner' && session.role !== 'owner') {
      return { success: false, error: 'Only an Owner can assign Owner role.' };
    }

    const testStore = getTestStore();
    if (testStore) {
      return { success: false, error: 'Direct auth lookup is disabled in unit mock mode.' };
    }

    const adminDb = createAdminClient();
    const supabase = await createClient();
    if (!adminDb || !supabase) {
      return { success: false, error: 'Supabase admin client is required to lookup users.' };
    }

    // Look up existing authenticated user by email using Supabase Admin API
    const { data: usersList, error: listErr } = await adminDb.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    if (listErr) {
      return { success: false, error: listErr.message };
    }

    const matchedUser = (usersList?.users || []).find(
      (u) => u.email?.toLowerCase() === cleanEmail
    );
    if (!matchedUser) {
      return {
        success: false,
        error: `No registered account found for ${cleanEmail}. Ask the employee to register at /login first, then assign their role here.`,
      };
    }

    const { data: existing } = await adminDb
      .from('workspace_members')
      .select('id')
      .eq('workspace_id', session.workspaceId)
      .eq('user_id', matchedUser.id)
      .maybeSingle();

    if (existing) {
      const { data: updated, error: updErr } = await adminDb
        .from('workspace_members')
        .update({
          role: payload.role,
          display_name: payload.display_name?.trim() || null,
          email: cleanEmail,
          is_active: true,
        })
        .eq('id', existing.id)
        .select('*')
        .single();
      if (updErr) return { success: false, error: updErr.message };
      try {
        revalidatePath('/settings/workspace');
      } catch {}
      return { success: true, member: updated as WorkspaceMember };
    }

    const { data: inserted, error: insErr } = await adminDb
      .from('workspace_members')
      .insert({
        workspace_id: session.workspaceId,
        user_id: matchedUser.id,
        role: payload.role,
        display_name: payload.display_name?.trim() || null,
        email: cleanEmail,
        is_active: true,
      })
      .select('*')
      .single();

    if (insErr) return { success: false, error: insErr.message };

    await recordSecurityAuditLog({
      workspaceId: session.workspaceId,
      actorUserId: session.user.id,
      actorRole: session.role,
      action: 'workspace.member_added',
      entityType: 'workspace_member',
      entityId: inserted.id,
      summary: `Added ${cleanEmail} with role ${payload.role}`,
    });

    try {
      revalidatePath('/settings/workspace');
    } catch {}
    return { success: true, member: inserted as WorkspaceMember };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}
