'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getTestStore } from '@/lib/security/test-mock-store';
import { getAuthorizedWorkspace, recordSecurityAuditLog } from '@/lib/security/auth-context';
import type { AdapterHealthCheckResult } from '@/lib/integrations/nexusconnect/adapters/base';
import {
  createConnection,
  createWebhookEndpoint,
  getProviderCatalogMetadata,
  issueConnectionApiKey,
  listConnections,
  listCredentialSummaries,
  listDeliveryLogs,
  listRecentEvents,
  listRecentJobs,
  listResources,
  listWebhookEndpoints,
  processPendingIntegrationJobs,
  registerResource,
  runConnectionHealthCheck,
  storeEncryptedCredential,
} from '@/lib/integrations/nexusconnect';
import {
  IntegrationConnection,
  IntegrationCredentialSummary,
  IntegrationDeliveryLog,
  IntegrationEvent,
  IntegrationJob,
  IntegrationResource,
  IntegrationWebhookEndpointSummary,
  NexusAuthType,
  NexusConnectionCategory,
  NexusConnectionStatus,
  NexusResourceType,
} from '@/lib/types/nexusconnect';

export interface NexusConnectDashboardData {
  workspaceId: string;
  connections: IntegrationConnection[];
  resources: IntegrationResource[];
  credentials: IntegrationCredentialSummary[];
  webhookEndpoints: IntegrationWebhookEndpointSummary[];
  events: IntegrationEvent[];
  jobs: IntegrationJob[];
  deliveryLogs: IntegrationDeliveryLog[];
  catalog: ReturnType<typeof getProviderCatalogMetadata>;
}

async function resolveActionDb() {
  if (getTestStore()) return undefined;
  return (await createClient()) || undefined;
}

function safeRevalidateIntegrations() {
  try {
    revalidatePath('/integrations');
  } catch {
    // Ignore outside Next.js request context (e.g. Vitest)
  }
}

export async function getNexusConnectDashboardData(
  workspaceId: string
): Promise<{ success: boolean; data?: NexusConnectDashboardData; error?: string }> {
  try {
    const auth = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'settings:read',
    });
    const db = await resolveActionDb();

    const [
      connections,
      resources,
      credentials,
      webhookEndpoints,
      events,
      jobs,
      deliveryLogs,
    ] = await Promise.all([
      listConnections(auth.workspaceId, db),
      listResources(auth.workspaceId, undefined, db),
      listCredentialSummaries(auth.workspaceId, undefined, db),
      listWebhookEndpoints(auth.workspaceId, db),
      listRecentEvents(auth.workspaceId, 25, db),
      listRecentJobs(auth.workspaceId, 25, db),
      listDeliveryLogs(auth.workspaceId, 25, db),
    ]);

    return {
      success: true,
      data: {
        workspaceId: auth.workspaceId,
        connections,
        resources,
        credentials,
        webhookEndpoints,
        events,
        jobs,
        deliveryLogs,
        catalog: getProviderCatalogMetadata(),
      },
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Unauthorized to access NexusConnect Integration Center.',
    };
  }
}

export async function createNexusConnectionAction(input: {
  workspaceId: string;
  provider: string;
  category?: NexusConnectionCategory;
  name: string;
  status?: NexusConnectionStatus;
  externalAccountId?: string;
  config?: Record<string, any>;
  initialResource?: {
    resourceType: NexusResourceType;
    externalId: string;
    name: string;
    identifier?: string;
  };
  apiKeySecret?: string;
  authType?: NexusAuthType;
}): Promise<{ success: boolean; connection?: IntegrationConnection; error?: string }> {
  try {
    const auth = await getAuthorizedWorkspace({
      requestedWorkspaceId: input.workspaceId,
      requiredPermission: 'settings:manage',
    });
    const db = await resolveActionDb();

    const res = await createConnection(
      {
        workspaceId: auth.workspaceId,
        provider: input.provider,
        category: input.category,
        name: input.name,
        status: input.status || 'connected',
        externalAccountId: input.externalAccountId,
        config: input.config,
        createdBy: auth.user.id,
      },
      db
    );

    if (!res.success || !res.connection) {
      return { success: false, error: res.error };
    }

    if (input.initialResource?.externalId) {
      await registerResource(
        {
          workspaceId: auth.workspaceId,
          connectionId: res.connection.id,
          resourceType: input.initialResource.resourceType,
          externalId: input.initialResource.externalId,
          name: input.initialResource.name || input.name,
          identifier: input.initialResource.identifier,
        },
        db
      );
    }

    if (input.apiKeySecret && input.apiKeySecret.trim()) {
      await storeEncryptedCredential(
        {
          workspaceId: auth.workspaceId,
          connectionId: res.connection.id,
          authType: input.authType || 'api_key',
          apiKey: input.apiKeySecret.trim(),
          createdBy: auth.user.id,
        },
        db
      );
    }

    await recordSecurityAuditLog({
      workspaceId: auth.workspaceId,
      actorUserId: auth.user.id,
      actorRole: auth.role,
      action: 'nexusconnect.connection.created',
      entityType: 'integration_connection',
      entityId: res.connection.id,
      summary: `Created ${input.provider} connection "${input.name}"`,
      metadata: { provider: input.provider, name: input.name },
    });

    safeRevalidateIntegrations();
    return { success: true, connection: res.connection };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Permission denied.' };
  }
}

export async function registerNexusResourceAction(input: {
  workspaceId: string;
  connectionId: string;
  resourceType: NexusResourceType;
  externalId: string;
  name: string;
  identifier?: string;
}): Promise<{ success: boolean; resource?: IntegrationResource; error?: string }> {
  try {
    const auth = await getAuthorizedWorkspace({
      requestedWorkspaceId: input.workspaceId,
      requiredPermission: 'settings:manage',
    });
    const db = await resolveActionDb();

    const res = await registerResource(
      {
        workspaceId: auth.workspaceId,
        connectionId: input.connectionId,
        resourceType: input.resourceType,
        externalId: input.externalId,
        name: input.name,
        identifier: input.identifier,
      },
      db
    );

    if (res.success && res.resource) {
      await recordSecurityAuditLog({
        workspaceId: auth.workspaceId,
        actorUserId: auth.user.id,
        actorRole: auth.role,
        action: 'nexusconnect.resource.registered',
        entityType: 'integration_resource',
        entityId: res.resource.id,
        summary: `Registered ${input.resourceType} resource "${input.name}"`,
        metadata: { resourceType: input.resourceType, externalId: input.externalId },
      });
      safeRevalidateIntegrations();
    }

    return res;
  } catch (err: any) {
    return { success: false, error: err?.message || 'Permission denied.' };
  }
}

export async function issueNexusApiKeyAction(input: {
  workspaceId: string;
  connectionId: string;
  resourceId?: string;
  scopes?: string[];
}): Promise<{
  success: boolean;
  plaintextKey?: string;
  credential?: IntegrationCredentialSummary;
  error?: string;
}> {
  try {
    const auth = await getAuthorizedWorkspace({
      requestedWorkspaceId: input.workspaceId,
      requiredPermission: 'settings:manage',
    });
    const db = await resolveActionDb();

    const res = await issueConnectionApiKey(
      {
        workspaceId: auth.workspaceId,
        connectionId: input.connectionId,
        resourceId: input.resourceId,
        scopes: input.scopes,
        createdBy: auth.user.id,
      },
      db
    );

    if (res.success && res.credential) {
      await recordSecurityAuditLog({
        workspaceId: auth.workspaceId,
        actorUserId: auth.user.id,
        actorRole: auth.role,
        action: 'nexusconnect.apikey.issued',
        entityType: 'integration_credential',
        entityId: res.credential.id,
        summary: `Issued scoped API key (${res.credential.key_hint || 'hidden'})`,
        metadata: { connectionId: input.connectionId, keyHint: res.credential.key_hint },
      });
      safeRevalidateIntegrations();
    }

    return res;
  } catch (err: any) {
    return { success: false, error: err?.message || 'Permission denied.' };
  }
}

export async function createNexusWebhookEndpointAction(input: {
  workspaceId: string;
  connectionId?: string;
  name: string;
  provider?: string;
  slug?: string;
}): Promise<{
  success: boolean;
  endpoint?: IntegrationWebhookEndpointSummary;
  plaintextSigningSecret?: string;
  error?: string;
}> {
  try {
    const auth = await getAuthorizedWorkspace({
      requestedWorkspaceId: input.workspaceId,
      requiredPermission: 'settings:manage',
    });
    const db = await resolveActionDb();

    const res = await createWebhookEndpoint(
      {
        workspaceId: auth.workspaceId,
        connectionId: input.connectionId,
        name: input.name,
        provider: input.provider || 'generic_webhook',
        slug: input.slug,
        createdBy: auth.user.id,
      },
      db
    );

    if (res.success && res.endpoint) {
      await recordSecurityAuditLog({
        workspaceId: auth.workspaceId,
        actorUserId: auth.user.id,
        actorRole: auth.role,
        action: 'nexusconnect.webhook.created',
        entityType: 'integration_webhook_endpoint',
        entityId: res.endpoint.id,
        summary: `Created inbound HMAC webhook "${res.endpoint.slug}"`,
        metadata: { slug: res.endpoint.slug },
      });
      safeRevalidateIntegrations();
    }

    return res;
  } catch (err: any) {
    return { success: false, error: err?.message || 'Permission denied.' };
  }
}

export async function runNexusHealthCheckAction(
  workspaceId: string,
  connectionId: string
): Promise<{ success: boolean; health?: AdapterHealthCheckResult; error?: string }> {
  try {
    const auth = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'settings:manage',
    });
    const db = await resolveActionDb();

    const res = await runConnectionHealthCheck(auth.workspaceId, connectionId, db);
    safeRevalidateIntegrations();
    return res;
  } catch (err: any) {
    return { success: false, error: err?.message || 'Permission denied.' };
  }
}

export async function processNexusJobsNowAction(workspaceId: string) {
  try {
    const auth = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'settings:manage',
    });
    const db = await resolveActionDb();

    const summary = await processPendingIntegrationJobs(
      { workspaceId: auth.workspaceId, limit: 25 },
      db
    );
    safeRevalidateIntegrations();
    return { success: true, summary };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Permission denied.' };
  }
}
