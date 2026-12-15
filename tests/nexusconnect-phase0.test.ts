import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { getTestStore, initTestStore } from '@/lib/security/test-mock-store';
import { runWithTestAuth } from '@/lib/security/auth-context';
import { decryptSecret } from '@/lib/security/crypto';
import {
  authenticateApiKey,
  buildPhase1WebsiteSdkContract,
  computeHmacSignature,
  createConnection,
  createSignedOAuthState,
  dispatchSafeWebhook,
  enqueueIntegrationJob,
  getPhase2MetaOAuthContract,
  getProviderAdapter,
  ingestAndDispatchIntegrationEvent,
  issueConnectionApiKey,
  listConnections,
  listCredentialSummaries,
  listDeliveryLogs,
  listRecentEvents,
  listRecentJobs,
  listResources,
  processPendingIntegrationJobs,
  registerResource,
  runConnectionHealthCheck,
  verifyApiKey,
  verifyHmacSignature,
  verifySignedOAuthState,
} from '@/lib/integrations/nexusconnect';
import {
  createNexusConnectionAction,
  createNexusWebhookEndpointAction,
  getNexusConnectDashboardData,
  issueNexusApiKeyAction,
} from '@/lib/actions/nexusconnect';
import { POST as inboundWebhookPost } from '@/app/api/integrations/webhooks/[slug]/route';
import { GET as workerGet } from '@/app/api/integrations/worker/route';

describe('NexusConnect Phase 0 — Universal Integration Engine', () => {
  const WS_A = 'ws-nc-alpha';
  const WS_B = 'ws-nc-beta';
  const originalFetch = global.fetch;
  const originalCronSecret = process.env.CRON_SECRET;

  const ownerAuthA = {
    user: { id: 'owner-a', email: 'owner@alpha.test' },
    workspaceId: WS_A,
    role: 'owner' as const,
    memberships: [{ workspace_id: WS_A, role: 'owner' as const }],
  };

  const salesAuthA = {
    user: { id: 'sales-a', email: 'sales@alpha.test' },
    workspaceId: WS_A,
    role: 'sales' as const,
    memberships: [{ workspace_id: WS_A, role: 'sales' as const }],
  };

  const ownerAuthB = {
    user: { id: 'owner-b', email: 'owner@beta.test' },
    workspaceId: WS_B,
    role: 'owner' as const,
    memberships: [{ workspace_id: WS_B, role: 'owner' as const }],
  };

  beforeEach(() => {
    initTestStore();
    global.fetch = originalFetch;
    process.env.CRON_SECRET = 'nexusconnect-test-cron-secret-12345';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalCronSecret === undefined) {
      delete process.env.CRON_SECRET;
    } else {
      process.env.CRON_SECRET = originalCronSecret;
    }
    vi.restoreAllMocks();
  });

  it('supports multiple websites, Facebook Pages, and Instagram accounts per workspace with strict tenant isolation', async () => {
    const web1 = await createConnection({
      workspaceId: WS_A,
      provider: 'website_sdk',
      name: 'Main Marketing Website',
      status: 'connected',
      config: { domain: 'https://azraqtrips.com' },
    });
    const web2 = await createConnection({
      workspaceId: WS_A,
      provider: 'website_sdk',
      name: 'Visa Portal Subsite',
      status: 'connected',
      config: { domain: 'https://visa.azraqtrips.com' },
    });
    const metaConn = await createConnection({
      workspaceId: WS_A,
      provider: 'meta_social',
      name: 'Azraq Meta Portfolio',
      status: 'connected',
      externalAccountId: 'biz_9900',
    });

    expect(web1.success).toBe(true);
    expect(web2.success).toBe(true);
    expect(metaConn.success).toBe(true);

    const r1 = await registerResource({
      workspaceId: WS_A,
      connectionId: web1.connection!.id,
      resourceType: 'website',
      externalId: 'azraqtrips.com',
      name: 'Azraq Main Site',
      identifier: 'https://azraqtrips.com',
    });
    const fbPage1 = await registerResource({
      workspaceId: WS_A,
      connectionId: metaConn.connection!.id,
      resourceType: 'facebook_page',
      externalId: 'fb_page_101',
      name: 'Azraq Trips BD',
      identifier: 'fb.com/azraqtrips',
    });
    const igAccount1 = await registerResource({
      workspaceId: WS_A,
      connectionId: metaConn.connection!.id,
      resourceType: 'instagram_account',
      externalId: 'ig_202',
      name: 'Azraq Official IG',
      identifier: '@azraqtrips',
    });

    expect(r1.success).toBe(true);
    expect(fbPage1.success).toBe(true);
    expect(igAccount1.success).toBe(true);

    // Cross-tenant resource attachment must be rejected
    const crossTenantAttach = await registerResource({
      workspaceId: WS_B,
      connectionId: metaConn.connection!.id,
      resourceType: 'facebook_page',
      externalId: 'fb_hijack_999',
      name: 'Hijack Page',
    });
    expect(crossTenantAttach.success).toBe(false);

    expect((await listConnections(WS_A)).length).toBe(3);
    expect((await listConnections(WS_B)).length).toBe(0);
    expect((await listResources(WS_A)).length).toBe(3);

    // Verify Phase 1 & Phase 2 foundation contracts
    const phase1Contract = buildPhase1WebsiteSdkContract({
      connectionId: web1.connection!.id,
      resource: r1.resource!,
      apiKeyHint: null,
    });
    expect(phase1Contract.phase).toBe(1);
    expect(phase1Contract.status).toBe('active');
    expect(phase1Contract.scriptUrl).toBe('/api/integrations/sdk/nexus.js');
    expect(phase1Contract.ingestEndpointPath).toBe('/api/integrations/sdk/collect');

    const phase2Contract = getPhase2MetaOAuthContract();
    expect(phase2Contract.phase).toBe(2);
    expect(phase2Contract.supportedResourceTypes).toContain('facebook_page');
    expect(phase2Contract.supportedResourceTypes).toContain('instagram_account');

    // Adapter validation rejects invalid domains
    const invalidSite = await createConnection({
      workspaceId: WS_A,
      provider: 'website_sdk',
      name: 'Broken Site',
      config: { domain: 'localhost' },
    });
    expect(invalidSite.success).toBe(false);
  });

  it('encrypts credentials at rest, masks client summaries, and authenticates scoped API keys', async () => {
    const conn = await createConnection({
      workspaceId: WS_A,
      provider: 'website_sdk',
      name: 'Storefront Site',
      status: 'connected',
      config: { domain: 'https://store.example.com' },
    });

    const issued = await issueConnectionApiKey({
      workspaceId: WS_A,
      connectionId: conn.connection!.id,
      scopes: ['events:write'],
    });
    expect(issued.success).toBe(true);
    expect(issued.plaintextKey?.startsWith('nc_live_')).toBe(true);
    expect(issued.credential?.key_hint).toContain('••••');
    expect(issued.credential?.has_api_key).toBe(true);

    // Ensure raw mock store holds encrypted ciphertext rather than plaintext
    const storedRawCreds = getTestStore()?.ncCredentials.get(WS_A) || [];
    expect(storedRawCreds.length).toBe(1);
    expect(storedRawCreds[0].encrypted_api_key).toBeTruthy();
    expect(storedRawCreds[0].encrypted_api_key).not.toBe(issued.plaintextKey);
    expect(decryptSecret(storedRawCreds[0].encrypted_api_key!)).toBe(issued.plaintextKey);

    const summaries = await listCredentialSummaries(WS_A, conn.connection!.id);
    expect(summaries.length).toBe(1);
    expect((summaries[0] as any).encrypted_api_key).toBeUndefined();

    // Authenticate valid API key
    const authValid = await authenticateApiKey(issued.plaintextKey!);
    expect(authValid.authenticated).toBe(true);
    expect(authValid.workspaceId).toBe(WS_A);
    expect(authValid.connectionId).toBe(conn.connection!.id);

    // Reject forged/invalid API key
    const authInvalid = await authenticateApiKey('nc_live_forged_invalid_key');
    expect(authInvalid.authenticated).toBe(false);
    expect(verifyApiKey('wrong', '00'.repeat(32))).toBe(false);
  });

  it('creates and verifies HMAC-signed OAuth states while rejecting tampered, mismatched, or expired tokens', () => {
    const issued = createSignedOAuthState({
      workspaceId: WS_A,
      userId: 'user-1',
      provider: 'meta_social',
      redirectAfter: '/integrations',
      ttlSeconds: 300,
    });

    const ok = verifySignedOAuthState(issued.state, {
      nonce: issued.nonce,
      provider: 'meta_social',
      workspaceId: WS_A,
      userId: 'user-1',
    });
    expect(ok.valid).toBe(true);
    if (ok.valid) {
      expect(ok.payload.workspaceId).toBe(WS_A);
      expect(ok.payload.provider).toBe('meta_social');
    }

    // Tampered signature rejected
    const [encoded, sig] = issued.state.split('.');
    const tampered = `${encoded}.${sig.slice(0, -2)}AA`;
    expect(verifySignedOAuthState(tampered).valid).toBe(false);

    // Cross-workspace or nonce mismatch rejected
    expect(
      verifySignedOAuthState(issued.state, { workspaceId: WS_B }).valid
    ).toBe(false);
    expect(
      verifySignedOAuthState(issued.state, { nonce: 'wrong-nonce' }).valid
    ).toBe(false);

    // Expired token rejected
    const expired = createSignedOAuthState({
      workspaceId: WS_A,
      userId: 'user-1',
      provider: 'meta_social',
      ttlSeconds: -10,
    });
    expect(verifySignedOAuthState(expired.state).valid).toBe(false);
  });

  it('verifies HMAC webhook signatures and deduplicates replayed events via idempotency keys', async () => {
    const payload = {
      event_id: 'evt_lead_9001',
      event_type: 'lead.captured',
      email: 'traveler.one@example.com',
      first_name: 'Tariq',
      last_name: 'Hasan',
      phone: '+8801711000000',
    };
    const rawBody = JSON.stringify(payload);
    const secret = 'whsec_super_secret_key_123';
    const validSig = computeHmacSignature(rawBody, secret);

    expect(verifyHmacSignature(rawBody, validSig, secret)).toBe(true);
    expect(verifyHmacSignature(rawBody, 'sha256=' + 'f'.repeat(64), secret)).toBe(false);
    expect(verifyHmacSignature(rawBody, 'invalid', secret)).toBe(false);

    const conn = await createConnection({
      workspaceId: WS_A,
      provider: 'generic_webhook',
      name: 'Landing Form Webhook',
      status: 'connected',
      config: { autoSyncCrm: true },
    });

    // Seed an active webhook_received automation workflow
    const store = initTestStore();
    // Re-init wiped conn, so create fresh inside test after store setup
    const conn2 = await createConnection({
      workspaceId: WS_A,
      provider: 'generic_webhook',
      name: 'Landing Form Webhook',
      status: 'connected',
      config: { autoSyncCrm: true },
    });
    store.workflows.set(WS_A, [
      {
        id: 'wf-hook-1',
        workspace_id: WS_A,
        name: 'Inbound Webhook CRM Welcome',
        description: null,
        trigger_type: 'webhook_incoming',
        trigger_config: { actual_trigger_type: 'webhook_incoming' },
        is_active: true,
        status: 'active',
        version: 1,
        nodes: [
          {
            id: 'node-trig',
            type: 'webhook_incoming',
            label: 'Webhook Trigger',
            position: { x: 0, y: 0 },
            data: { label: 'Webhook Trigger' },
          },
        ],
        edges: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ]);

    const firstDispatch = await ingestAndDispatchIntegrationEvent({
      workspaceId: WS_A,
      provider: 'generic_webhook',
      connection: conn2.connection!,
      rawPayload: payload,
      autoSyncCrm: true,
    });

    expect(firstDispatch.success).toBe(true);
    expect(firstDispatch.deduplicated).toBe(false);
    expect(firstDispatch.crmContactId).toBeTruthy();
    expect(firstDispatch.triggeredWorkflows).toBe(1);

    // Replay same event -> must deduplicate cleanly without re-creating contact or workflow run
    const replayDispatch = await ingestAndDispatchIntegrationEvent({
      workspaceId: WS_A,
      provider: 'generic_webhook',
      connection: conn2.connection!,
      rawPayload: payload,
      autoSyncCrm: true,
    });

    expect(replayDispatch.success).toBe(true);
    expect(replayDispatch.deduplicated).toBe(true);
    expect(replayDispatch.triggeredWorkflows).toBe(0);
    expect((await listRecentEvents(WS_A)).length).toBe(1);
    expect((store.contacts.get(WS_A) || []).length).toBe(1);
    expect((store.activities.get(WS_A) || []).length).toBe(1);
    expect(conn.success).toBe(true);
  });

  it('blocks SSRF internal/metadata outbound targets and handles job retries to dead_letter', async () => {
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy as any;

    const ssrfRes = await dispatchSafeWebhook({
      targetUrl: 'http://169.254.169.254/latest/meta-data/',
      payload: { test: true },
    });
    expect(ssrfRes.ok).toBe(false);
    expect(ssrfRes.status).toBe('blocked_ssrf');
    expect(fetchSpy).not.toHaveBeenCalled();

    const loopbackRes = await dispatchSafeWebhook({
      targetUrl: 'http://127.0.0.1:8080/internal',
      payload: { test: true },
    });
    expect(loopbackRes.ok).toBe(false);
    expect(loopbackRes.status).toBe('blocked_ssrf');
    expect(fetchSpy).not.toHaveBeenCalled();

    // Enqueue a job whose outbound target fails SSRF, with maxAttempts=2
    const enq = await enqueueIntegrationJob({
      workspaceId: WS_A,
      jobType: 'outbound_webhook',
      maxAttempts: 2,
      payload: {
        targetUrl: 'http://10.0.0.5/private-hook',
        event: { eventType: 'test.event' },
      },
    });
    expect(enq.success).toBe(true);

    // Attempt 1 -> failed + scheduled retry
    const pass1 = await processPendingIntegrationJobs({ workspaceId: WS_A });
    expect(pass1.processed).toBe(1);
    expect(pass1.retried).toBe(1);
    expect(pass1.deadLettered).toBe(0);

    // Move run_at to the past to simulate backoff elapsed for Attempt 2
    const jobsAfter1 = await listRecentJobs(WS_A);
    expect(jobsAfter1[0].status).toBe('failed');
    jobsAfter1[0].run_at = new Date(Date.now() - 1000).toISOString();

    const pass2 = await processPendingIntegrationJobs({ workspaceId: WS_A });
    expect(pass2.processed).toBe(1);
    expect(pass2.deadLettered).toBe(1);

    const jobsAfter2 = await listRecentJobs(WS_A);
    expect(jobsAfter2[0].status).toBe('dead_letter');
    expect(jobsAfter2[0].attempts).toBe(2);

    const logs = await listDeliveryLogs(WS_A);
    expect(logs.length).toBe(2);
    expect(logs[0].status).toBe('blocked_ssrf');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('enforces RBAC & workspace isolation in server actions and handles inbound webhook + worker HTTP routes', async () => {
    // Sales cannot manage settings or create connections
    const forbiddenConn = await runWithTestAuth(salesAuthA, () =>
      createNexusConnectionAction({
        workspaceId: WS_A,
        provider: 'generic_webhook',
        name: 'Unauthorized Conn',
      })
    );
    expect(forbiddenConn.success).toBe(false);
    expect(forbiddenConn.error).toContain('Forbidden');

    // Owner A creates connection, issues API key, creates webhook endpoint
    const connAction = await runWithTestAuth(ownerAuthA, () =>
      createNexusConnectionAction({
        workspaceId: WS_A,
        provider: 'generic_webhook',
        name: 'Partner Webhook',
        config: { autoSyncCrm: true },
        apiKeySecret: 'sk_partner_plaintext_secret_99',
      })
    );
    expect(connAction.success).toBe(true);

    const keyAction = await runWithTestAuth(ownerAuthA, () =>
      issueNexusApiKeyAction({
        workspaceId: WS_A,
        connectionId: connAction.connection!.id,
      })
    );
    expect(keyAction.success).toBe(true);

    const webhookAction = await runWithTestAuth(ownerAuthA, () =>
      createNexusWebhookEndpointAction({
        workspaceId: WS_A,
        connectionId: connAction.connection!.id,
        name: 'Inbound Form Hook',
        slug: 'alpha-form-hook',
      })
    );
    expect(webhookAction.success).toBe(true);
    expect(webhookAction.plaintextSigningSecret).toBeTruthy();

    // Owner B cannot read Workspace A's Integration Center dashboard
    const crossRead = await runWithTestAuth(ownerAuthB, () =>
      getNexusConnectDashboardData(WS_A)
    );
    expect(crossRead.success).toBe(false);

    // Owner A reads dashboard and verifies secrets are never returned plaintext
    const ownRead = await runWithTestAuth(ownerAuthA, () =>
      getNexusConnectDashboardData(WS_A)
    );
    expect(ownRead.success).toBe(true);
    expect(ownRead.data?.connections.length).toBe(1);
    expect(ownRead.data?.credentials.length).toBe(2);
    expect(JSON.stringify(ownRead.data?.credentials)).not.toContain('sk_partner_plaintext_secret_99');

    // Test POST /api/integrations/webhooks/[slug] with bad HMAC -> 401
    const hookBody = JSON.stringify({
      event_id: 'route_evt_1',
      event_type: 'lead.captured',
      email: 'route.lead@example.com',
      first_name: 'Nadia',
    });
    const badReq = new NextRequest('http://localhost/api/integrations/webhooks/alpha-form-hook', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-nexusconnect-signature': 'sha256=' + '0'.repeat(64),
      },
      body: hookBody,
    });
    const badRes = await inboundWebhookPost(badReq, {
      params: Promise.resolve({ slug: 'alpha-form-hook' }),
    });
    expect(badRes.status).toBe(401);

    // Valid HMAC -> 200 accepted
    const validSig = computeHmacSignature(hookBody, webhookAction.plaintextSigningSecret!);
    const okReq = new NextRequest('http://localhost/api/integrations/webhooks/alpha-form-hook', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-nexusconnect-signature': validSig,
      },
      body: hookBody,
    });
    const okRes = await inboundWebhookPost(okReq, {
      params: Promise.resolve({ slug: 'alpha-form-hook' }),
    });
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson.success).toBe(true);
    expect(okJson.deduplicated).toBe(false);

    // Duplicate replay -> 200 deduplicated
    const replayReq = new NextRequest('http://localhost/api/integrations/webhooks/alpha-form-hook', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-nexusconnect-signature': validSig,
      },
      body: hookBody,
    });
    const replayRes = await inboundWebhookPost(replayReq, {
      params: Promise.resolve({ slug: 'alpha-form-hook' }),
    });
    const replayJson = await replayRes.json();
    expect(replayJson.deduplicated).toBe(true);

    // Worker endpoint rejects missing auth and processes with valid CRON_SECRET
    const unauthWorker = await workerGet(
      new NextRequest('http://localhost/api/integrations/worker')
    );
    expect(unauthWorker.status).toBe(401);

    const authWorker = await workerGet(
      new NextRequest('http://localhost/api/integrations/worker', {
        headers: {
          authorization: `Bearer ${process.env.CRON_SECRET}`,
        },
      })
    );
    expect(authWorker.status).toBe(200);
    const workerJson = await authWorker.json();
    expect(workerJson.success).toBe(true);

    // Health check & adapter sanity
    const hc = await runConnectionHealthCheck(WS_A, connAction.connection!.id);
    expect(hc.success).toBe(true);
    expect(getProviderAdapter('website_sdk').catalog.phaseReadiness).toBe('phase1_active');
    expect(decryptSecret).toBeTypeOf('function');
  });
});
