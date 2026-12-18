import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { cookies } from 'next/headers';
import { WorkspaceRole } from '@/lib/types/crm';
import { AsyncLocalStorage } from 'async_hooks';
import crypto from 'crypto';

export class AuthorizationError extends Error {
  statusCode: number;

  constructor(message: string, statusCode: number = 401) {
    super(message);
    this.name = 'AuthorizationError';
    this.statusCode = statusCode;
  }
}

export type ErpPermission =
  | 'overview:read'
  | 'customers:read'
  | 'customers:write'
  | 'crm:read'
  | 'crm:write'
  | 'quotations:read'
  | 'quotations:write'
  | 'bookings:read'
  | 'bookings:write'
  | 'visas:read'
  | 'visas:write'
  | 'invoices:read'
  | 'invoices:write'
  | 'payments:read'
  | 'payments:write'
  | 'refunds:write'
  | 'accounting:read'
  | 'accounting:write'
  | 'expenses:read'
  | 'expenses:write'
  | 'suppliers:read'
  | 'suppliers:write'
  | 'documents:read'
  | 'documents:write'
  | 'marketing:read'
  | 'marketing:write'
  | 'automations:read'
  | 'automations:write'
  | 'automations:publish'
  | 'reports:read'
  | 'settings:read'
  | 'settings:manage'
  | 'ai:query'
  | 'ai:sensitive_action';

const ALL_INTERNAL_PERMISSIONS: ErpPermission[] = [
  'overview:read',
  'customers:read',
  'customers:write',
  'crm:read',
  'crm:write',
  'quotations:read',
  'quotations:write',
  'bookings:read',
  'bookings:write',
  'visas:read',
  'visas:write',
  'invoices:read',
  'invoices:write',
  'payments:read',
  'payments:write',
  'refunds:write',
  'accounting:read',
  'accounting:write',
  'expenses:read',
  'expenses:write',
  'suppliers:read',
  'suppliers:write',
  'documents:read',
  'documents:write',
  'marketing:read',
  'marketing:write',
  'automations:read',
  'automations:write',
  'automations:publish',
  'reports:read',
  'settings:read',
  'settings:manage',
  'ai:query',
  'ai:sensitive_action',
];

export const ROLE_PERMISSIONS: Record<WorkspaceRole, Set<ErpPermission>> = {
  owner: new Set(ALL_INTERNAL_PERMISSIONS),
  admin: new Set(ALL_INTERNAL_PERMISSIONS),
  member: new Set(
    ALL_INTERNAL_PERMISSIONS.filter(
      (p) => p !== 'settings:manage' && p !== 'payments:write' && p !== 'accounting:write' && p !== 'refunds:write' && p !== 'ai:sensitive_action'
    )
  ),
  sales: new Set([
    'overview:read',
    'customers:read',
    'customers:write',
    'crm:read',
    'crm:write',
    'quotations:read',
    'quotations:write',
    'bookings:read',
    'visas:read',
    'invoices:read',
    'invoices:write',
    'payments:read',
    'documents:read',
    'documents:write',
    'reports:read',
    'settings:read',
    'ai:query',
  ]),
  travel_consultant: new Set([
    'overview:read',
    'customers:read',
    'customers:write',
    'crm:read',
    'quotations:read',
    'quotations:write',
    'bookings:read',
    'bookings:write',
    'visas:read',
    'invoices:read',
    'invoices:write',
    'suppliers:read',
    'suppliers:write',
    'documents:read',
    'documents:write',
    'reports:read',
    'settings:read',
    'ai:query',
  ]),
  visa_officer: new Set([
    'overview:read',
    'customers:read',
    'customers:write',
    'crm:read',
    'visas:read',
    'visas:write',
    'bookings:read',
    'invoices:read',
    'suppliers:read',
    'documents:read',
    'documents:write',
    'settings:read',
    'ai:query',
  ]),
  accountant: new Set([
    'overview:read',
    'customers:read',
    'quotations:read',
    'bookings:read',
    'visas:read',
    'invoices:read',
    'invoices:write',
    'payments:read',
    'payments:write',
    'refunds:write',
    'accounting:read',
    'accounting:write',
    'expenses:read',
    'expenses:write',
    'suppliers:read',
    'suppliers:write',
    'documents:read',
    'documents:write',
    'reports:read',
    'settings:read',
    'ai:query',
    'ai:sensitive_action',
  ]),
  marketing: new Set([
    'overview:read',
    'customers:read',
    'crm:read',
    'crm:write',
    'marketing:read',
    'marketing:write',
    'automations:read',
    'automations:write',
    'reports:read',
    'settings:read',
    'ai:query',
  ]),
  customer: new Set([]), // Strictly zero internal ERP permissions
};

export function roleHasPermission(role: WorkspaceRole, permission: ErpPermission): boolean {
  const perms = ROLE_PERMISSIONS[role];
  return Boolean(perms && perms.has(permission));
}

export function isInternalStaffRole(role: WorkspaceRole): boolean {
  return role !== 'customer' && role in ROLE_PERMISSIONS;
}

export interface AuthorizedSession {
  user: {
    id: string;
    email?: string;
  };
  workspaceId: string;
  role: WorkspaceRole;
  memberships: Array<{ workspace_id: string; role: WorkspaceRole }>;
}

export interface AuthorizedCustomerPortalSession {
  user: {
    id: string;
    email: string;
  };
  workspaceId: string;
  contactId: string;
  customerName: string;
}

// Scoped AsyncLocalStorage for isolated unit and integration tests
const testAuthStorage = new AsyncLocalStorage<AuthorizedSession | null | undefined>();
let globalTestSession: AuthorizedSession | null | undefined = undefined;

const testCustomerPortalStorage = new AsyncLocalStorage<AuthorizedCustomerPortalSession | null | undefined>();
let globalTestCustomerSession: AuthorizedCustomerPortalSession | null | undefined = undefined;

export function runWithTestAuth<T>(session: AuthorizedSession | null, callback: () => T): T {
  return testAuthStorage.run(session, callback);
}

export function setTestAuthSession(session: AuthorizedSession | null | undefined) {
  globalTestSession = session;
}

export function getTestAuthSession(): AuthorizedSession | null | undefined {
  const store = testAuthStorage.getStore();
  if (store !== undefined) return store;
  return globalTestSession;
}

export function runWithTestCustomerAuth<T>(
  session: AuthorizedCustomerPortalSession | null,
  callback: () => T
): T {
  return testCustomerPortalStorage.run(session, callback);
}

export function setTestCustomerSession(session: AuthorizedCustomerPortalSession | null | undefined) {
  globalTestCustomerSession = session;
}

export function getTestCustomerSession(): AuthorizedCustomerPortalSession | null | undefined {
  const store = testCustomerPortalStorage.getStore();
  if (store !== undefined) return store;
  return globalTestCustomerSession;
}

/**
 * Central server-side authorization guard for internal ERP staff actions.
 * Verifies authenticated user session, workspace membership, internal staff status (blocks 'customer'),
 * required role hierarchy, and fine-grained module permissions.
 */
export async function getAuthorizedWorkspace(options?: {
  requestedWorkspaceId?: string | null;
  requiredRole?: WorkspaceRole | WorkspaceRole[];
  requiredPermission?: ErpPermission;
}): Promise<AuthorizedSession> {
  const testSession = getTestAuthSession();

  if (testSession === null) {
    throw new AuthorizationError('Unauthorized: Active user session required', 401);
  }

  if (testSession) {
    const requested = options?.requestedWorkspaceId?.trim();
    let activeRole = testSession.role;
    let activeWorkspaceId = testSession.workspaceId;

    if (requested && requested !== 'ws-default') {
      const match = testSession.memberships.find((m) => m.workspace_id === requested);
      if (!match) {
        throw new AuthorizationError('Forbidden: User is not a member of the requested workspace', 403);
      }
      activeRole = match.role;
      activeWorkspaceId = match.workspace_id;
    }

    if (!isInternalStaffRole(activeRole)) {
      throw new AuthorizationError(
        'Forbidden: Customer portal accounts cannot access internal ERP workspace resources',
        403
      );
    }

    if (options?.requiredRole) {
      enforceRole(activeRole, options.requiredRole);
    }
    if (options?.requiredPermission && !roleHasPermission(activeRole, options.requiredPermission)) {
      throw new AuthorizationError(
        `Forbidden: Role "${activeRole}" lacks required permission "${options.requiredPermission}"`,
        403
      );
    }

    return {
      ...testSession,
      workspaceId: activeWorkspaceId,
      role: activeRole,
    };
  }

  if (process.env.NODE_ENV === 'test') {
    const wsId = options?.requestedWorkspaceId?.trim() || 'ws-test-default';
    return {
      user: { id: 'test-user-id', email: 'tester@azraqtrips.local' },
      workspaceId: wsId,
      role: 'owner',
      memberships: [{ workspace_id: wsId, role: 'owner' }],
    };
  }

  const supabase = await createClient();
  if (!supabase) {
    throw new AuthorizationError('Authentication service is not configured.', 500);
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new AuthorizationError('Unauthorized: Active user session required', 401);
  }

  const { data: memberships, error: memError } = await supabase
    .from('workspace_members')
    .select('*')
    .eq('user_id', user.id);

  if (memError || !memberships || memberships.length === 0) {
    throw new AuthorizationError('Forbidden: User has no active workspace memberships', 403);
  }

  // Filter strictly to internal staff roles (never treat 'customer' as staff!)
  const staffMemberships: Array<{ workspace_id: string; role: WorkspaceRole }> = memberships
    .filter((m) => m.is_active !== false)
    .map((m: any) => ({
      workspace_id: String(m.workspace_id),
      role: m.role as WorkspaceRole,
    }))
    .filter((m) => isInternalStaffRole(m.role));

  if (staffMemberships.length === 0) {
    throw new AuthorizationError(
      'Forbidden: Customer accounts cannot access internal ERP workspace resources',
      403
    );
  }

  const requested = options?.requestedWorkspaceId?.trim();
  let targetMembership: { workspace_id: string; role: WorkspaceRole } | undefined;

  if (requested && requested !== 'ws-default') {
    targetMembership = staffMemberships.find((m) => m.workspace_id === requested);
    if (!targetMembership) {
      throw new AuthorizationError('Forbidden: User is not a member of the requested workspace', 403);
    }
  } else {
    let activeFromCookie: string | undefined;
    try {
      const cookieStore = await cookies();
      activeFromCookie = cookieStore.get('nexusmark_active_workspace')?.value;
    } catch {
      // Non-cookie context
    }

    if (activeFromCookie) {
      targetMembership = staffMemberships.find((m) => m.workspace_id === activeFromCookie);
    }
    if (!targetMembership) {
      targetMembership = staffMemberships[0];
    }
  }

  if (options?.requiredRole) {
    enforceRole(targetMembership.role, options.requiredRole);
  }

  if (options?.requiredPermission && !roleHasPermission(targetMembership.role, options.requiredPermission)) {
    throw new AuthorizationError(
      `Forbidden: Role "${targetMembership.role}" lacks required permission "${options.requiredPermission}"`,
      403
    );
  }

  return {
    user: {
      id: user.id,
      email: user.email,
    },
    workspaceId: targetMembership.workspace_id,
    role: targetMembership.role,
    memberships: staffMemberships,
  };
}

function enforceRole(currentRole: WorkspaceRole, requiredRole: WorkspaceRole | WorkspaceRole[]) {
  if (Array.isArray(requiredRole)) {
    if (!requiredRole.includes(currentRole) && currentRole !== 'owner') {
      throw new AuthorizationError(
        `Forbidden: Action requires one of [${requiredRole.join(', ')}] privileges`,
        403
      );
    }
    return;
  }

  if (requiredRole === 'owner' && currentRole !== 'owner') {
    throw new AuthorizationError('Forbidden: Action requires owner privileges', 403);
  }
  if (requiredRole === 'admin' && currentRole !== 'admin' && currentRole !== 'owner') {
    throw new AuthorizationError('Forbidden: Action requires admin or owner privileges', 403);
  }
  if (
    requiredRole !== 'owner' &&
    requiredRole !== 'admin' &&
    requiredRole !== 'member' &&
    currentRole !== requiredRole &&
    currentRole !== 'admin' &&
    currentRole !== 'owner'
  ) {
    throw new AuthorizationError(`Forbidden: Action requires ${requiredRole} privileges`, 403);
  }
}

/**
 * Server-side authorization guard for the Customer Self-Service Portal.
 * Binds the authenticated Supabase user strictly to their own Contact record (portal_user_id = user.id).
 * Prevents cross-customer record enumeration or internal workspace leakage.
 */
export async function getAuthorizedCustomerPortal(options?: {
  expectedContactId?: string | null;
  requestedWorkspaceId?: string | null;
}): Promise<AuthorizedCustomerPortalSession> {
  const testCustomer = getTestCustomerSession();

  if (testCustomer === null) {
    throw new AuthorizationError('Unauthorized: Customer portal login required', 401);
  }

  if (testCustomer) {
    if (options?.expectedContactId && options.expectedContactId !== testCustomer.contactId) {
      throw new AuthorizationError('Forbidden: Cannot access another customer’s records', 403);
    }
    if (options?.requestedWorkspaceId && options.requestedWorkspaceId !== testCustomer.workspaceId) {
      throw new AuthorizationError('Forbidden: Cross-workspace customer access denied', 403);
    }
    return testCustomer;
  }

  const supabase = await createClient();
  const adminDb = createAdminClient() || supabase;
  if (!supabase || !adminDb) {
    throw new AuthorizationError('Customer portal authentication service is not configured.', 500);
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user || !user.email) {
    throw new AuthorizationError('Unauthorized: Customer portal login required', 401);
  }

  // Locate contact linked strictly by portal_user_id (or auto-bind verified email if portal_enabled = true and portal_user_id is null)
  let query = adminDb
    .from('contacts')
    .select('id, workspace_id, first_name, last_name, email, portal_user_id, portal_enabled, is_archived')
    .eq('is_archived', false);

  if (options?.requestedWorkspaceId) {
    query = query.eq('workspace_id', options.requestedWorkspaceId);
  }

  const { data: linkedContacts, error: contactErr } = await query.or(
    `portal_user_id.eq.${user.id},email.eq.${user.email.toLowerCase()}`
  );

  if (contactErr || !linkedContacts || linkedContacts.length === 0) {
    throw new AuthorizationError(
      'Forbidden: No active customer profile is linked to this account',
      403
    );
  }

  // Prefer exact portal_user_id match; otherwise bind verified email when portal_user_id is unassigned
  let matched = linkedContacts.find((c: any) => c.portal_user_id === user.id);
  if (!matched) {
    const candidate = linkedContacts.find(
      (c: any) => !c.portal_user_id && c.email?.toLowerCase() === user.email?.toLowerCase()
    );
    if (!candidate) {
      throw new AuthorizationError('Forbidden: Customer profile is bound to another account', 403);
    }
    await adminDb
      .from('contacts')
      .update({ portal_user_id: user.id, portal_enabled: true })
      .eq('id', candidate.id);
    matched = { ...candidate, portal_user_id: user.id, portal_enabled: true };
  }

  if (matched.portal_enabled === false) {
    throw new AuthorizationError('Forbidden: Customer portal access is disabled for this profile', 403);
  }

  if (options?.expectedContactId && options.expectedContactId !== matched.id) {
    throw new AuthorizationError('Forbidden: Cannot access another customer’s records', 403);
  }

  return {
    user: {
      id: user.id,
      email: user.email,
    },
    workspaceId: String(matched.workspace_id),
    contactId: String(matched.id),
    customerName: `${matched.first_name || ''} ${matched.last_name || ''}`.trim() || user.email,
  };
}

/**
 * Records an immutable security/financial audit log entry.
 */
export async function recordSecurityAuditLog(params: {
  workspaceId: string;
  actorUserId: string | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  metadata?: Record<string, any>;
}): Promise<void> {
  const { getTestStore } = await import('@/lib/security/test-mock-store');
  const testStore = getTestStore();
  if (testStore) {
    const existing = testStore.securityAuditLogs.get(params.workspaceId) || [];
    existing.unshift({
      id: crypto.randomUUID(),
      workspace_id: params.workspaceId,
      actor_user_id: params.actorUserId,
      actor_role: params.actorRole,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId || null,
      summary: params.summary,
      metadata: params.metadata || {},
      created_at: new Date().toISOString(),
    });
    testStore.securityAuditLogs.set(params.workspaceId, existing);
    return;
  }

  try {
    const db = (await createClient()) || createAdminClient();
    if (!db) return;
    await db.from('security_audit_logs').insert({
      workspace_id: params.workspaceId,
      actor_user_id: params.actorUserId,
      actor_role: params.actorRole,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId || null,
      summary: params.summary,
      metadata: params.metadata || {},
    });
  } catch {
    // Do not crash primary business flow if audit table is pending migration
  }
}

/**
 * Verifies that a project exists and belongs strictly to the authorized workspace.
 */
export async function verifyProjectOwnership(
  workspaceId: string,
  projectId: string
): Promise<{ id: string; workspace_id: string; source_video_url: string; [key: string]: any }> {
  const supabase = (await createClient()) || createAdminClient();
  if (supabase) {
    const { data: project, error } = await supabase
      .from('shorts_projects')
      .select('*')
      .eq('id', projectId)
      .eq('workspace_id', workspaceId)
      .maybeSingle();

    if (error || !project) {
      throw new AuthorizationError('Project not found in authorized workspace', 404);
    }
    return project;
  }

  const { getTestStore } = await import('@/lib/security/test-mock-store');
  const testStore = getTestStore();
  if (testStore) {
    const list = testStore.projects.get(workspaceId) || [];
    const proj = list.find((p) => p.id === projectId);
    if (!proj) {
      throw new AuthorizationError('Project not found in authorized workspace', 404);
    }
    return proj;
  }

  throw new AuthorizationError('Database client unavailable', 500);
}

/**
 * Verifies that a clip exists and belongs strictly to the authorized workspace.
 */
export async function verifyClipOwnership(
  workspaceId: string,
  clipId: string
): Promise<{ id: string; workspace_id: string; project_id: string; [key: string]: any }> {
  const supabase = (await createClient()) || createAdminClient();
  if (supabase) {
    const { data: clip, error } = await supabase
      .from('shorts_clips')
      .select('*')
      .eq('id', clipId)
      .eq('workspace_id', workspaceId)
      .maybeSingle();

    if (error || !clip) {
      throw new AuthorizationError('Clip not found in authorized workspace', 404);
    }
    return clip;
  }

  const { getTestStore } = await import('@/lib/security/test-mock-store');
  const testStore = getTestStore();
  if (testStore) {
    const list = testStore.clips.get(workspaceId) || [];
    const clip = list.find((c) => c.id === clipId);
    if (!clip) {
      throw new AuthorizationError('Clip not found in authorized workspace', 404);
    }
    return clip;
  }

  throw new AuthorizationError('Database client unavailable', 500);
}
