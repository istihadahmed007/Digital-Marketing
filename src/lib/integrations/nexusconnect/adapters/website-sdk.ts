import { IntegrationProviderAdapter, AdapterNormalizeContext } from './base';
import { IntegrationConnection, IntegrationResource } from '@/lib/types/nexusconnect';

/**
 * Phase 0 Foundation Adapter for Phase 1 (Universal Website SDK).
 * Registers multiple websites per workspace and prepares API-key + domain allowlist metadata
 * without implementing live Phase 1 browser SDK script capture yet.
 */
export const WebsiteSdkAdapter: IntegrationProviderAdapter = {
  catalog: {
    provider: 'website_sdk',
    name: 'Universal Website SDK (Phase 1 Ready)',
    category: 'website',
    description:
      'Register multiple websites and domains with scoped API keys. Live browser script capture arrives in Phase 1.',
    supportsMultipleConnections: true,
    supportedResourceTypes: ['website'],
    phaseReadiness: 'phase1_foundation',
    configFields: [
      {
        key: 'domain',
        label: 'Primary Website Domain',
        placeholder: 'https://www.example.com',
        type: 'url',
        required: true,
      },
      {
        key: 'allowedOrigins',
        label: 'Allowed CORS Origins (comma-separated)',
        placeholder: 'https://www.example.com, https://app.example.com',
      },
    ],
  },

  validateConfig(config: Record<string, any>) {
    const domain = String(config.domain || '').trim();
    if (!domain) {
      return { valid: false, error: 'Website domain is required.' };
    }
    try {
      const parsed = new URL(domain.startsWith('http') ? domain : `https://${domain}`);
      if (!parsed.hostname || !parsed.hostname.includes('.')) {
        return { valid: false, error: 'Please provide a valid public website domain.' };
      }
    } catch {
      return { valid: false, error: 'Invalid website domain format.' };
    }
    return { valid: true };
  },

  normalizeInboundEvent(ctx: AdapterNormalizeContext) {
    const raw = ctx.rawPayload || {};
    const eventType = String(raw.event_type || raw.type || 'website.event');
    const externalEventId = raw.event_id || raw.submission_id || null;
    const email = typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : undefined;

    return {
      provider: 'website_sdk',
      eventType,
      externalEventId: externalEventId ? String(externalEventId) : null,
      occurredAt: String(raw.occurred_at || new Date().toISOString()),
      contact: email
        ? {
            email,
            firstName: raw.first_name || raw.name?.split(' ')[0] || 'Website',
            lastName: raw.last_name || '',
            phone: raw.phone ? String(raw.phone) : undefined,
            source: 'website',
            tags: ['website-sdk'],
          }
        : undefined,
      data: raw,
    };
  },

  async checkHealth(connection: IntegrationConnection, resources: IntegrationResource[]) {
    const now = new Date().toISOString();
    const websiteResources = resources.filter((r) => r.resource_type === 'website');
    if (websiteResources.length === 0) {
      return {
        healthStatus: 'degraded',
        message: 'No website resource registered yet. Add a website domain to prepare Phase 1 SDK.',
        checkedAt: now,
      };
    }
    return {
      healthStatus: connection.status === 'connected' ? 'healthy' : 'unknown',
      message: `Phase 0 registry ready (${websiteResources.length} website resource(s) configured).`,
      checkedAt: now,
    };
  },
};
