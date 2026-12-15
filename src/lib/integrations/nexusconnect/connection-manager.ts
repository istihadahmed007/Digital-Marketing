import crypto from 'crypto';
import { encryptSecret, decryptSecret, maskSecret } from '@/lib/security/crypto';
import { getTestStore } from '@/lib/security/test-mock-store';
import {
  IntegrationConnection,
  IntegrationCredentialRecord,
  IntegrationCredentialSummary,
  IntegrationDeliveryLog,
  IntegrationEvent,
  IntegrationJob,
  IntegrationResource,
  IntegrationWebhookEndpointRecord,
  IntegrationWebhookEndpointSummary,
  NexusAuthType,
  NexusConnectionCategory,
  NexusConnectionStatus,
  NexusResourceType,
  Phase1WebsiteSdkContract,
  Phase2MetaOAuthContract,
} from '@/lib/types/nexusconnect';
import { AdapterHealthCheckResult } from './adapters/base';
import { getProviderAdapter } from './adapters/registry';
import { generateWorkspaceApiKey, hashApiKey, verifyApiKey } from './security';

function getDb(supabase?: any) {
  if (supabase) return supabase;
  return null;
}

function isTestMode(supabase?: any): boolean {
  return !supabase && process.env.NODE_ENV === 'test';
}

function requireTestStore() {
  const store = getTestStore();
  if (!store) {
    throw new Error('Test mock store is unavailable outside test mode.');
  }
  return store;
}

export function summarizeCredential(
  rec: IntegrationCredentialRecord
): IntegrationCredentialSummary {
  return {
    id: rec.id,
    workspace_id: rec.workspace_id,
    connection_id: rec.connection_id,
    resource_id: rec.resource_id,
    auth_type: rec.auth_type,
    key_hint: rec.key_hint,
    has_access_token: Boolean(rec.encrypted_access_token),
    has_refresh_token: Boolean(rec.encrypted_refresh_token),
    has_api_key: Boolean(rec.encrypted_api_key),
    has_secret: Boolean(rec.encrypted_secret),
    token_expires_at: rec.token_expires_at,
    scopes: rec.scopes || [],
    rotated_at: rec.rotated_at,
    created_at: rec.created_at,
    updated_at: rec.updated_at,
  };
}

export function summarizeWebhookEndpoint(
  rec: IntegrationWebhookEndpointRecord
): IntegrationWebhookEndpointSummary {
  return {
    id: rec.id,
    workspace_id: rec.workspace_id,
    connection_id: rec.connection_id,
    resource_id: rec.resource_id,
    slug: rec.slug,
    name: rec.name,
    provider: rec.provider,
    signature_header: rec.signature_header,
    status: rec.status,
    allowed_events: rec.allowed_events || [],
    last_received_at: rec.last_received_at,
    created_at: rec.created_at,
    updated_at: rec.updated_at,
  };
}

export async function listConnections(
  workspaceId: string,
  supabase?: any
): Promise<IntegrationConnection[]> {
  if (isTestMode(supabase)) {
    return [...(requireTestStore().ncConnections.get(workspaceId) || [])];
  }
  const db = getDb(supabase);
  if (!db) return [];
  const { data, error } = await db
    .from('integration_connections')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false });
  if (error || !data) return [];
  return data as IntegrationConnection[];
}

export async function createConnection(
  params: {
    workspaceId: string;
    provider: string;
    category?: NexusConnectionCategory;
    name: string;
    status?: NexusConnectionStatus;
    externalAccountId?: string | null;
    config?: Record<string, any>;
    metadata?: Record<string, any>;
    createdBy?: string | null;
  },
  supabase?: any
): Promise<{ success: boolean; connection?: IntegrationConnection; error?: string }> {
  const adapter = getProviderAdapter(params.provider);
  const validation = adapter.validateConfig(params.config || {});
  if (!validation.valid) {
    return { success: false, error: validation.error || 'Invalid provider configuration.' };
  }

  const now = new Date().toISOString();
  const row: IntegrationConnection = {
    id: crypto.randomUUID(),
    workspace_id: params.workspaceId,
    provider: params.provider,
    category: params.category || adapter.catalog.category,
    name: params.name.trim(),
    status: params.status || 'pending',
    health_status: 'unknown',
    external_account_id: params.externalAccountId || null,
    config: params.config || {},
    metadata: params.metadata || {},
    last_synced_at: null,
    last_health_check_at: null,
    last_error: null,
    created_by: params.createdBy || null,
    created_at: now,
    updated_at: now,
  };

  if (isTestMode(supabase)) {
    const store = requireTestStore();
    const list = store.ncConnections.get(params.workspaceId) || [];
    list.unshift(row);
    store.ncConnections.set(params.workspaceId, list);
    return { success: true, connection: row };
  }

  const db = getDb(supabase);
  if (!db) return { success: false, error: 'Database unavailable' };

  const { data, error } = await db
    .from('integration_connections')
    .insert({
      workspace_id: row.workspace_id,
      provider: row.provider,
      category: row.category,
      name: row.name,
      status: row.status,
      health_status: row.health_status,
      external_account_id: row.external_account_id,
      config: row.config,
      metadata: row.metadata,
      created_by: row.created_by,
    })
    .select()
    .single();

  if (error || !data) {
    return { success: false, error: error?.message || 'Failed to create connection.' };
  }
  return { success: true, connection: data as IntegrationConnection };
}

export async function updateConnectionStatus(
  params: {
    workspaceId: string;
    connectionId: string;
    status?: NexusConnectionStatus;
    healthStatus?: IntegrationConnection['health_status'];
    lastError?: string | null;
    config?: Record<string, any>;
  },
  supabase?: any
): Promise<{ success: boolean; connection?: IntegrationConnection; error?: string }> {
  const now = new Date().toISOString();

  if (isTestMode(supabase)) {
    const store = requireTestStore();
    const list = store.ncConnections.get(params.workspaceId) || [];
    const idx = list.findIndex((c) => c.id === params.connectionId);
    if (idx === -1) return { success: false, error: 'Connection not found in workspace.' };
    const updated: IntegrationConnection = {
      ...list[idx],
      ...(params.status ? { status: params.status } : {}),
      ...(params.healthStatus ? { health_status: params.healthStatus } : {}),
      ...(params.lastError !== undefined ? { last_error: params.lastError } : {}),
      ...(params.config ? { config: { ...list[idx].config, ...params.config } } : {}),
      last_health_check_at: params.healthStatus ? now : list[idx].last_health_check_at,
      updated_at: now,
    };
    list[idx] = updated;
    store.ncConnections.set(params.workspaceId, list);
    return { success: true, connection: updated };
  }

  const db = getDb(supabase);
  if (!db) return { success: false, error: 'Database unavailable' };

  const patch: Record<string, any> = { updated_at: now };
  if (params.status) patch.status = params.status;
  if (params.healthStatus) {
    patch.health_status = params.healthStatus;
    patch.last_health_check_at = now;
  }
  if (params.lastError !== undefined) patch.last_error = params.lastError;
  if (params.config) patch.config = params.config;

  const { data, error } = await db
    .from('integration_connections')
    .update(patch)
    .eq('id', params.connectionId)
    .eq('workspace_id', params.workspaceId)
    .select()
    .maybeSingle();

  if (error || !data) {
    return { success: false, error: error?.message || 'Connection not found.' };
  }
  return { success: true, connection: data as IntegrationConnection };
}

export async function listResources(
  workspaceId: string,
  connectionId?: string,
  supabase?: any
): Promise<IntegrationResource[]> {
  if (isTestMode(supabase)) {
    const all = requireTestStore().ncResources.get(workspaceId) || [];
    return connectionId ? all.filter((r) => r.connection_id === connectionId) : [...all];
  }
  const db = getDb(supabase);
  if (!db) return [];
  let q = db.from('integration_resources').select('*').eq('workspace_id', workspaceId);
  if (connectionId) q = q.eq('connection_id', connectionId);
  const { data, error } = await q.order('created_at', { ascending: false });
  if (error || !data) return [];
  return data as IntegrationResource[];
}

export async function registerResource(
  params: {
    workspaceId: string;
    connectionId: string;
    resourceType: NexusResourceType;
    externalId: string;
    name: string;
    identifier?: string | null;
    config?: Record<string, any>;
    metadata?: Record<string, any>;
  },
  supabase?: any
): Promise<{ success: boolean; resource?: IntegrationResource; error?: string }> {
  const now = new Date().toISOString();
  const row: IntegrationResource = {
    id: crypto.randomUUID(),
    workspace_id: params.workspaceId,
    connection_id: params.connectionId,
    resource_type: params.resourceType,
    external_id: params.externalId.trim(),
    name: params.name.trim(),
    identifier: params.identifier?.trim() || null,
    status: 'active',
    config: params.config || {},
    metadata: params.metadata || {},
    last_synced_at: null,
    created_at: now,
    updated_at: now,
  };

  if (isTestMode(supabase)) {
    const store = requireTestStore();
    const conns = store.ncConnections.get(params.workspaceId) || [];
    if (!conns.some((c) => c.id === params.connectionId)) {
      return { success: false, error: 'Connection does not belong to this workspace.' };
    }
    const list = store.ncResources.get(params.workspaceId) || [];
    const existingIdx = list.findIndex(
      (r) =>
        r.connection_id === params.connectionId &&
        r.resource_type === row.resource_type &&
        r.external_id === row.external_id
    );
    if (existingIdx >= 0) {
      list[existingIdx] = { ...list[existingIdx], ...row, id: list[existingIdx].id };
      store.ncResources.set(params.workspaceId, list);
      return { success: true, resource: list[existingIdx] };
    }
    list.unshift(row);
    store.ncResources.set(params.workspaceId, list);
    return { success: true, resource: row };
  }

  const db = getDb(supabase);
  if (!db) return { success: false, error: 'Database unavailable' };

  const { data, error } = await db
    .from('integration_resources')
    .upsert(
      {
        workspace_id: row.workspace_id,
        connection_id: row.connection_id,
        resource_type: row.resource_type,
        external_id: row.external_id,
        name: row.name,
        identifier: row.identifier,
        status: row.status,
        config: row.config,
        metadata: row.metadata,
      },
      { onConflict: 'workspace_id,connection_id,resource_type,external_id' }
    )
    .select()
    .single();

  if (error || !data) {
    return { success: false, error: error?.message || 'Failed to register resource.' };
  }
  return { success: true, resource: data as IntegrationResource };
}

/**
 * Stores encrypted credentials or issues a new workspace API key.
 * Plaintext secrets are encrypted with AES-256-GCM before persistence and NEVER returned
 * in summaries; newly issued API keys return plaintext once on creation.
 */
export async function storeEncryptedCredential(
  params: {
    workspaceId: string;
    connectionId: string;
    resourceId?: string | null;
    authType: NexusAuthType;
    accessToken?: string;
    refreshToken?: string;
    apiKey?: string;
    secret?: string;
    scopes?: string[];
    tokenExpiresAt?: string | null;
    createdBy?: string | null;
  },
  supabase?: any
): Promise<{
  success: boolean;
  credential?: IntegrationCredentialSummary;
  error?: string;
}> {
  const now = new Date().toISOString();
  const hintSource = params.apiKey || params.accessToken || params.secret || '';
  const record: IntegrationCredentialRecord = {
    id: crypto.randomUUID(),
    workspace_id: params.workspaceId,
    connection_id: params.connectionId,
    resource_id: params.resourceId || null,
    auth_type: params.authType,
    encrypted_access_token: params.accessToken ? encryptSecret(params.accessToken) : null,
    encrypted_refresh_token: params.refreshToken ? encryptSecret(params.refreshToken) : null,
    encrypted_api_key: params.apiKey ? encryptSecret(params.apiKey) : null,
    encrypted_secret: params.secret ? encryptSecret(params.secret) : null,
    api_key_hash: params.apiKey ? hashApiKey(params.apiKey) : null,
    key_hint: hintSource ? maskSecret(hintSource) : null,
    token_expires_at: params.tokenExpiresAt || null,
    scopes: params.scopes || [],
    rotated_at: now,
    created_by: params.createdBy || null,
    created_at: now,
    updated_at: now,
  };

  if (isTestMode(supabase)) {
    const store = requireTestStore();
    const conns = store.ncConnections.get(params.workspaceId) || [];
    if (!conns.some((c) => c.id === params.connectionId)) {
      return { success: false, error: 'Connection does not belong to this workspace.' };
    }
    const list = store.ncCredentials.get(params.workspaceId) || [];
    list.unshift(record);
    store.ncCredentials.set(params.workspaceId, list);
    return { success: true, credential: summarizeCredential(record) };
  }

  const db = getDb(supabase);
  if (!db) return { success: false, error: 'Database unavailable' };

  const { data, error } = await db
    .from('integration_credentials')
    .insert({
      workspace_id: record.workspace_id,
      connection_id: record.connection_id,
      resource_id: record.resource_id,
      auth_type: record.auth_type,
      encrypted_access_token: record.encrypted_access_token,
      encrypted_refresh_token: record.encrypted_refresh_token,
      encrypted_api_key: record.encrypted_api_key,
      encrypted_secret: record.encrypted_secret,
      api_key_hash: record.api_key_hash,
      key_hint: record.key_hint,
      token_expires_at: record.token_expires_at,
      scopes: record.scopes,
      rotated_at: record.rotated_at,
      created_by: record.created_by,
    })
    .select()
    .single();

  if (error || !data) {
    return { success: false, error: error?.message || 'Failed to store credential.' };
  }
  return {
    success: true,
    credential: summarizeCredential(data as IntegrationCredentialRecord),
  };
}

export async function issueConnectionApiKey(
  params: {
    workspaceId: string;
    connectionId: string;
    resourceId?: string | null;
    scopes?: string[];
    createdBy?: string | null;
  },
  supabase?: any
): Promise<{
  success: boolean;
  plaintextKey?: string;
  credential?: IntegrationCredentialSummary;
  error?: string;
}> {
  const generated = generateWorkspaceApiKey('nc_live');
  const stored = await storeEncryptedCredential(
    {
      workspaceId: params.workspaceId,
      connectionId: params.connectionId,
      resourceId: params.resourceId,
      authType: 'api_key',
      apiKey: generated.plaintextKey,
      scopes: params.scopes || ['events:write', 'sdk:read'],
      createdBy: params.createdBy,
    },
    supabase
  );

  if (!stored.success) {
    return { success: false, error: stored.error };
  }

  return {
    success: true,
    plaintextKey: generated.plaintextKey,
    credential: stored.credential,
  };
}

export async function listCredentialSummaries(
  workspaceId: string,
  connectionId?: string,
  supabase?: any
): Promise<IntegrationCredentialSummary[]> {
  if (isTestMode(supabase)) {
    const list = requireTestStore().ncCredentials.get(workspaceId) || [];
    const filtered = connectionId ? list.filter((c) => c.connection_id === connectionId) : list;
    return filtered.map(summarizeCredential);
  }
  const db = getDb(supabase);
  if (!db) return [];
  let q = db.from('integration_credentials').select('*').eq('workspace_id', workspaceId);
  if (connectionId) q = q.eq('connection_id', connectionId);
  const { data, error } = await q.order('created_at', { ascending: false });
  if (error || !data) return [];
  return (data as IntegrationCredentialRecord[]).map(summarizeCredential);
}

/**
 * Verifies an API key for inbound SDK/API requests and resolves its workspace & connection.
 */
export async function authenticateApiKey(
  plaintextKey: string,
  supabase?: any
): Promise<{
  authenticated: boolean;
  workspaceId?: string;
  connectionId?: string;
  resourceId?: string | null;
  scopes?: string[];
}> {
  if (!plaintextKey || !plaintextKey.trim()) {
    return { authenticated: false };
  }
  const digest = hashApiKey(plaintextKey);

  if (isTestMode(supabase)) {
    const store = requireTestStore();
    for (const [wsId, creds] of store.ncCredentials.entries()) {
      for (const cred of creds) {
        if (cred.api_key_hash && verifyApiKey(plaintextKey, cred.api_key_hash)) {
          return {
            authenticated: true,
            workspaceId: wsId,
            connectionId: cred.connection_id,
            resourceId: cred.resource_id,
            scopes: cred.scopes,
          };
        }
      }
    }
    return { authenticated: false };
  }

  const db = getDb(supabase);
  if (!db) return { authenticated: false };

  const { data } = await db
    .from('integration_credentials')
    .select('workspace_id, connection_id, resource_id, api_key_hash, scopes')
    .eq('api_key_hash', digest)
    .maybeSingle();

  if (!data || !verifyApiKey(plaintextKey, data.api_key_hash)) {
    return { authenticated: false };
  }

  return {
    authenticated: true,
    workspaceId: data.workspace_id,
    connectionId: data.connection_id,
    resourceId: data.resource_id,
    scopes: data.scopes || [],
  };
}

export async function createWebhookEndpoint(
  params: {
    workspaceId: string;
    connectionId?: string | null;
    resourceId?: string | null;
    name: string;
    provider?: string;
    slug?: string;
    signingSecret?: string;
    signatureHeader?: string;
    allowedEvents?: string[];
    createdBy?: string | null;
  },
  supabase?: any
): Promise<{
  success: boolean;
  endpoint?: IntegrationWebhookEndpointSummary;
  plaintextSigningSecret?: string;
  error?: string;
}> {
  const now = new Date().toISOString();
  const slug =
    params.slug?.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-') ||
    `wh_${crypto.randomBytes(6).toString('hex')}`;
  const plaintextSigningSecret =
    params.signingSecret?.trim() || `whsec_${crypto.randomBytes(24).toString('hex')}`;

  const record: IntegrationWebhookEndpointRecord = {
    id: crypto.randomUUID(),
    workspace_id: params.workspaceId,
    connection_id: params.connectionId || null,
    resource_id: params.resourceId || null,
    slug,
    name: params.name.trim(),
    provider: params.provider || 'generic_webhook',
    signing_secret_encrypted: encryptSecret(plaintextSigningSecret),
    verify_token_encrypted: null,
    signature_header: params.signatureHeader || 'x-nexusconnect-signature',
    status: 'active',
    allowed_events: params.allowedEvents || [],
    last_received_at: null,
    created_by: params.createdBy || null,
    created_at: now,
    updated_at: now,
  };

  if (isTestMode(supabase)) {
    const store = requireTestStore();
    for (const list of store.ncWebhookEndpoints.values()) {
      if (list.some((w) => w.slug === slug)) {
        return { success: false, error: 'Webhook endpoint slug already exists.' };
      }
    }
    const list = store.ncWebhookEndpoints.get(params.workspaceId) || [];
    list.unshift(record);
    store.ncWebhookEndpoints.set(params.workspaceId, list);
    return {
      success: true,
      endpoint: summarizeWebhookEndpoint(record),
      plaintextSigningSecret,
    };
  }

  const db = getDb(supabase);
  if (!db) return { success: false, error: 'Database unavailable' };

  const { data, error } = await db
    .from('integration_webhook_endpoints')
    .insert({
      workspace_id: record.workspace_id,
      connection_id: record.connection_id,
      resource_id: record.resource_id,
      slug: record.slug,
      name: record.name,
      provider: record.provider,
      signing_secret_encrypted: record.signing_secret_encrypted,
      verify_token_encrypted: record.verify_token_encrypted,
      signature_header: record.signature_header,
      status: record.status,
      allowed_events: record.allowed_events,
      created_by: record.created_by,
    })
    .select()
    .single();

  if (error || !data) {
    return { success: false, error: error?.message || 'Failed to create webhook endpoint.' };
  }
  return {
    success: true,
    endpoint: summarizeWebhookEndpoint(data as IntegrationWebhookEndpointRecord),
    plaintextSigningSecret,
  };
}

export async function listWebhookEndpoints(
  workspaceId: string,
  supabase?: any
): Promise<IntegrationWebhookEndpointSummary[]> {
  if (isTestMode(supabase)) {
    return (requireTestStore().ncWebhookEndpoints.get(workspaceId) || []).map(summarizeWebhookEndpoint);
  }
  const db = getDb(supabase);
  if (!db) return [];
  const { data, error } = await db
    .from('integration_webhook_endpoints')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false });
  if (error || !data) return [];
  return (data as IntegrationWebhookEndpointRecord[]).map(summarizeWebhookEndpoint);
}

export async function getWebhookEndpointBySlug(
  slug: string,
  supabase?: any
): Promise<{
  record: IntegrationWebhookEndpointRecord;
  decryptedSigningSecret: string;
} | null> {
  if (isTestMode(supabase)) {
    for (const list of requireTestStore().ncWebhookEndpoints.values()) {
      const found = list.find((w) => w.slug === slug);
      if (found) {
        const decryptedSigningSecret = decryptSecret(found.signing_secret_encrypted);
        if (!decryptedSigningSecret) return null;
        return {
          record: found,
          decryptedSigningSecret,
        };
      }
    }
    return null;
  }

  const db = getDb(supabase);
  if (!db) return null;
  const { data } = await db
    .from('integration_webhook_endpoints')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();
  if (!data) return null;

  const rec = data as IntegrationWebhookEndpointRecord;
  const decryptedSigningSecret = decryptSecret(rec.signing_secret_encrypted);
  if (!decryptedSigningSecret) return null;
  return {
    record: rec,
    decryptedSigningSecret,
  };
}

export async function runConnectionHealthCheck(
  workspaceId: string,
  connectionId: string,
  supabase?: any
): Promise<{ success: boolean; health?: AdapterHealthCheckResult; error?: string }> {
  const conns = await listConnections(workspaceId, supabase);
  const conn = conns.find((c) => c.id === connectionId);
  if (!conn) {
    return { success: false, error: 'Connection not found in workspace.' };
  }
  const resources = await listResources(workspaceId, connectionId, supabase);
  const adapter = getProviderAdapter(conn.provider);
  const result = await adapter.checkHealth(conn, resources);

  await updateConnectionStatus(
    {
      workspaceId,
      connectionId,
      healthStatus: result.healthStatus,
      lastError: result.healthStatus === 'unhealthy' ? result.message : null,
    },
    supabase
  );

  return { success: true, health: result };
}

export async function listRecentEvents(
  workspaceId: string,
  limit = 25,
  supabase?: any
): Promise<IntegrationEvent[]> {
  if (isTestMode(supabase)) {
    return (requireTestStore().ncEvents.get(workspaceId) || []).slice(0, limit);
  }
  const db = getDb(supabase);
  if (!db) return [];
  const { data, error } = await db
    .from('integration_events')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return data as IntegrationEvent[];
}

export async function listRecentJobs(
  workspaceId: string,
  limit = 25,
  supabase?: any
): Promise<IntegrationJob[]> {
  if (isTestMode(supabase)) {
    return (requireTestStore().ncJobs.get(workspaceId) || []).slice(0, limit);
  }
  const db = getDb(supabase);
  if (!db) return [];
  const { data, error } = await db
    .from('integration_jobs')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return data as IntegrationJob[];
}

export async function listDeliveryLogs(
  workspaceId: string,
  limit = 25,
  supabase?: any
): Promise<IntegrationDeliveryLog[]> {
  if (isTestMode(supabase)) {
    return (requireTestStore().ncDeliveryLogs.get(workspaceId) || []).slice(0, limit);
  }
  const db = getDb(supabase);
  if (!db) return [];
  const { data, error } = await db
    .from('integration_delivery_logs')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return data as IntegrationDeliveryLog[];
}

/**
 * Phase 1 & Phase 2 readiness contract helpers (architectural foundations only).
 */
export function buildPhase1WebsiteSdkContract(params: {
  connectionId: string;
  resource: IntegrationResource;
  apiKeyHint: string | null;
}): Phase1WebsiteSdkContract {
  return {
    phase: 1,
    status: 'active',
    connectionId: params.connectionId,
    resourceId: params.resource.id,
    domain: params.resource.identifier || params.resource.external_id,
    apiKeyHint: params.apiKeyHint,
    allowedOrigins: Array.isArray(params.resource.config?.allowedOrigins)
      ? params.resource.config.allowedOrigins
      : [],
    scriptUrl: '/api/integrations/sdk/nexus.js',
    ingestEndpointPath: '/api/integrations/sdk/collect',
  };
}

export function getPhase2MetaOAuthContract(): Phase2MetaOAuthContract {
  return {
    phase: 2,
    status: 'foundation_ready',
    provider: 'meta_social',
    oauthAuthorizePath: '/api/integrations/meta/oauth',
    oauthCallbackPath: '/api/integrations/meta/callback',
    requiredScopes: [
      'pages_show_list',
      'pages_read_engagement',
      'pages_manage_posts',
      'instagram_basic',
      'instagram_content_publish',
      'leads_retrieval',
    ],
    supportedResourceTypes: ['facebook_page', 'instagram_account'],
  };
}
