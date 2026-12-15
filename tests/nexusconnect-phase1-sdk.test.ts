import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { getTestStore, initTestStore } from '@/lib/security/test-mock-store';
import {
  buildWebsiteSdkInstallSnippets,
  createConnection,
  issueConnectionApiKey,
  listDeliveryLogs,
  listRecentEvents,
  registerResource,
} from '@/lib/integrations/nexusconnect';
import { GET as sdkScriptGet } from '@/app/api/integrations/sdk/nexus.js/route';
import {
  OPTIONS as sdkCollectOptions,
  POST as sdkCollectPost,
} from '@/app/api/integrations/sdk/collect/route';

describe('NexusConnect Phase 1 — Universal Website SDK', () => {
  const WS_AZRAQ = 'ws-azraq-live';
  const WS_OTHER = 'ws-other-tenant';

  beforeEach(() => {
    initTestStore();
  });

  async function setupAzraqWebsiteSdk(scopes = ['events:write', 'sdk:read']) {
    const conn = await createConnection({
      workspaceId: WS_AZRAQ,
      provider: 'website_sdk',
      name: 'AzraqTrips Official',
      status: 'connected',
      config: { domain: 'https://www.azraqtrips.com' },
    });
    expect(conn.success).toBe(true);

    const res = await registerResource({
      workspaceId: WS_AZRAQ,
      connectionId: conn.connection!.id,
      resourceType: 'website',
      externalId: 'azraqtrips.com',
      name: 'AzraqTrips Main Site',
      identifier: 'https://www.azraqtrips.com',
    });
    expect(res.success).toBe(true);

    const key = await issueConnectionApiKey({
      workspaceId: WS_AZRAQ,
      connectionId: conn.connection!.id,
      resourceId: res.resource!.id,
      scopes,
    });
    expect(key.success).toBe(true);

    return {
      connection: conn.connection!,
      resource: res.resource!,
      apiKey: key.plaintextKey!,
    };
  }

  it('serves the browser SDK script and generates valid install snippets', async () => {
    const res = await sdkScriptGet();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/javascript');
    expect(res.headers.get('access-control-allow-origin')).toBe('*');

    const js = await res.text();
    expect(js).toContain('window.NexusConnect');
    expect(js).toContain('submitVisaRequest');
    expect(js).toContain('/api/integrations/sdk/collect');
    expect(js).toContain('SENSITIVE_FIELD_RE');

    const snippets = buildWebsiteSdkInstallSnippets({
      baseUrl: 'https://digi.virtualtutor.com/',
      apiKeyPlaceholder: 'nc_live_demo_123',
      resourceId: 'res-1',
    });
    expect(snippets.scriptTag).toContain('https://digi.virtualtutor.com/api/integrations/sdk/nexus.js');
    expect(snippets.scriptTag).toContain('data-api-key="nc_live_demo_123"');
    expect(snippets.scriptTag).toContain('data-resource-id="res-1"');
    expect(snippets.collectUrl).toBe('https://digi.virtualtutor.com/api/integrations/sdk/collect');
  });

  it('rejects missing/invalid API keys, insufficient scopes, and non-allowlisted Origins', async () => {
    const { apiKey } = await setupAzraqWebsiteSdk();

    const preflight = await sdkCollectOptions(
      new NextRequest('https://digi.virtualtutor.com/api/integrations/sdk/collect', {
        method: 'OPTIONS',
        headers: { origin: 'https://www.azraqtrips.com' },
      })
    );
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-origin')).toBe('https://www.azraqtrips.com');

    // Missing key -> 401
    const missingRes = await sdkCollectPost(
      new NextRequest('https://digi.virtualtutor.com/api/integrations/sdk/collect', {
        method: 'POST',
        body: JSON.stringify({ email: 'a@example.com' }),
      })
    );
    expect(missingRes.status).toBe(401);

    // Forged key -> 401
    const badKeyRes = await sdkCollectPost(
      new NextRequest('https://digi.virtualtutor.com/api/integrations/sdk/collect', {
        method: 'POST',
        headers: { 'x-api-key': 'nc_live_forged_123' },
        body: JSON.stringify({ email: 'a@example.com' }),
      })
    );
    expect(badKeyRes.status).toBe(401);

    // Unauthorized browser Origin -> 403
    const evilOriginRes = await sdkCollectPost(
      new NextRequest('https://digi.virtualtutor.com/api/integrations/sdk/collect', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          origin: 'https://evil-phishing.example.com',
        },
        body: JSON.stringify({ email: 'a@example.com' }),
      })
    );
    expect(evilOriginRes.status).toBe(403);

    // Read-only API key without events:write scope -> 403
    const readOnly = await setupAzraqWebsiteSdk(['sdk:read']);
    const scopeRes = await sdkCollectPost(
      new NextRequest('https://digi.virtualtutor.com/api/integrations/sdk/collect', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': readOnly.apiKey,
          origin: 'https://www.azraqtrips.com',
        },
        body: JSON.stringify({ email: 'a@example.com' }),
      })
    );
    expect(scopeRes.status).toBe(403);
  });

  it('captures website visa requests, syncs CRM + enquiries + notifications, and deduplicates replays', async () => {
    const { apiKey } = await setupAzraqWebsiteSdk();
    const store = getTestStore()!;

    const visaPayload = {
      event_type: 'visa.request',
      event_id: 'azraq_visa_1001',
      name: 'Farhan Ahmed',
      email: 'farhan@example.com',
      phone: '+8801811000111',
      country: 'Malaysia',
      visa_category: 'tourist',
      intended_travel_date: '2026-09-10',
      requirements: 'Need single-entry Malaysia e-visa',
      page_url: 'https://www.azraqtrips.com/visa/malaysia',
    };

    const req = new NextRequest('https://digi.virtualtutor.com/api/integrations/sdk/collect', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        origin: 'https://azraqtrips.com',
      },
      body: JSON.stringify(visaPayload),
    });

    const res = await sdkCollectPost(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://azraqtrips.com');

    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.deduplicated).toBe(false);
    expect(json.crmContactId).toBeTruthy();
    expect(json.enquiryId).toBeTruthy();
    expect(json.notificationId).toBeTruthy();

    // Verify CRM contact, enquiry, internal visa notification, and delivery log in WS_AZRAQ only
    expect((store.contacts.get(WS_AZRAQ) || []).length).toBe(1);
    expect((store.contacts.get(WS_OTHER) || []).length).toBe(0);

    const enquiries = store.enquiries.get(WS_AZRAQ) || [];
    expect(enquiries.length).toBe(1);
    expect(enquiries[0].service_type).toBe('visa');
    expect(enquiries[0].destination).toBe('Malaysia');
    expect(enquiries[0].source).toBe('website_sdk');

    const notifs = store.notifications.get(WS_AZRAQ) || [];
    expect(notifs.length).toBe(1);
    expect(notifs[0].audience).toBe('internal');
    expect(notifs[0].category).toBe('visa');
    expect(notifs[0].title).toContain('Malaysia');

    const logs = await listDeliveryLogs(WS_AZRAQ);
    expect(logs.length).toBe(1);
    expect(logs[0].status).toBe('success');
    // API key must be masked in delivery logs
    expect(JSON.stringify(logs[0].request_headers_sanitized)).not.toContain(apiKey);

    // Replay same event_id -> deduplicated without duplicating enquiry or notification
    const replay = await sdkCollectPost(
      new NextRequest('https://digi.virtualtutor.com/api/integrations/sdk/collect', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          origin: 'https://www.azraqtrips.com',
        },
        body: JSON.stringify(visaPayload),
      })
    );
    const replayJson = await replay.json();
    expect(replay.status).toBe(200);
    expect(replayJson.deduplicated).toBe(true);
    expect((await listRecentEvents(WS_AZRAQ)).length).toBe(1);
    expect((store.enquiries.get(WS_AZRAQ) || []).length).toBe(1);
    expect((store.notifications.get(WS_AZRAQ) || []).length).toBe(1);
  });

  it('creates a visa_applications row when passport_number is included on a visa.request', async () => {
    const { apiKey } = await setupAzraqWebsiteSdk();
    const store = getTestStore()!;

    const res = await sdkCollectPost(
      new NextRequest('https://digi.virtualtutor.com/api/integrations/sdk/collect', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${apiKey}`,
          origin: 'https://www.azraqtrips.com',
        },
        body: JSON.stringify({
          event_type: 'visa.request',
          event_id: 'azraq_visa_with_passport_1',
          name: 'Nusrat Jahan',
          email: 'nusrat@example.com',
          country: 'Thailand',
          visa_category: 'tourist',
          passport_number: 'A12345678',
        }),
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.visaApplicationId).toBeTruthy();

    const visas = store.visas.get(WS_AZRAQ) || [];
    expect(visas.length).toBe(1);
    expect(visas[0].country).toBe('Thailand');
    expect(visas[0].passport_number).toBe('A12345678');

    const notifs = store.notifications.get(WS_AZRAQ) || [];
    expect(notifs[0].action_url).toBe('/visas');
  });
});
