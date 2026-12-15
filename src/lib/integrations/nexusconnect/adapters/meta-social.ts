import { IntegrationProviderAdapter, AdapterNormalizeContext } from './base';
import { IntegrationConnection, IntegrationResource } from '@/lib/types/nexusconnect';

/**
 * Phase 0 Foundation Adapter for Phase 2 (Facebook Pages & Instagram OAuth).
 * Supports multi-account Page & IG resource registration and OAuth state foundations
 * without implementing live Phase 2 Meta OAuth exchange yet.
 */
export const MetaSocialAdapter: IntegrationProviderAdapter = {
  catalog: {
    provider: 'meta_social',
    name: 'Facebook Pages & Instagram (Phase 2 Ready)',
    category: 'social',
    description:
      'Multi-page & multi-Instagram account registry with encrypted token storage and signed OAuth state foundation.',
    supportsMultipleConnections: true,
    supportedResourceTypes: ['facebook_page', 'instagram_account'],
    phaseReadiness: 'phase2_foundation',
    configFields: [
      {
        key: 'appId',
        label: 'Meta App ID (Optional in Phase 0)',
        placeholder: '123456789012345',
      },
      {
        key: 'businessName',
        label: 'Meta Business Portfolio Name',
        placeholder: 'Azraq Official Business',
      },
    ],
  },

  validateConfig() {
    return { valid: true };
  },

  normalizeInboundEvent(ctx: AdapterNormalizeContext) {
    const raw = ctx.rawPayload || {};
    const entry = Array.isArray(raw.entry) ? raw.entry[0] : null;
    const messaging = entry?.messaging?.[0];
    const change = entry?.changes?.[0];

    let eventType = String(raw.event_type || 'meta.webhook');
    if (messaging?.message) eventType = 'message.received';
    else if (change?.field === 'leadgen') eventType = 'lead.captured';
    else if (change?.field === 'feed' || change?.field === 'comments') eventType = 'comment.received';

    const externalEventId =
      messaging?.message?.mid ||
      change?.value?.leadgen_id ||
      change?.value?.comment_id ||
      raw.event_id ||
      null;

    return {
      provider: 'meta_social',
      eventType,
      externalEventId: externalEventId ? String(externalEventId) : null,
      occurredAt: new Date().toISOString(),
      data: raw,
    };
  },

  async checkHealth(connection: IntegrationConnection, resources: IntegrationResource[]) {
    const now = new Date().toISOString();
    const pages = resources.filter((r) => r.resource_type === 'facebook_page').length;
    const igAccounts = resources.filter((r) => r.resource_type === 'instagram_account').length;
    return {
      healthStatus: connection.status === 'connected' ? 'healthy' : 'unknown',
      message: `Phase 0 social registry ready (${pages} Facebook Page(s), ${igAccounts} Instagram account(s)).`,
      checkedAt: now,
    };
  },
};
