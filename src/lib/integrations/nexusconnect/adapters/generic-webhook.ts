import { IntegrationProviderAdapter, AdapterNormalizeContext } from './base';
import { validateSafePublicUrl } from '@/lib/security/ssrf';
import { IntegrationConnection } from '@/lib/types/nexusconnect';

export const GenericWebhookAdapter: IntegrationProviderAdapter = {
  catalog: {
    provider: 'generic_webhook',
    name: 'Universal HMAC Webhook',
    category: 'webhook',
    description:
      'Signed inbound & outbound webhooks with SSRF protection, idempotency deduplication, and CRM/Automation dispatch.',
    supportsMultipleConnections: true,
    supportedResourceTypes: ['webhook'],
    phaseReadiness: 'phase0_active',
    configFields: [
      {
        key: 'outboundUrl',
        label: 'Outbound Destination URL (Optional)',
        placeholder: 'https://api.example.com/webhooks/nexus',
        type: 'url',
      },
      {
        key: 'autoSyncCrm',
        label: 'Auto-Sync Lead Payloads to CRM',
        placeholder: 'true',
      },
    ],
  },

  validateConfig(config: Record<string, any>) {
    if (config.outboundUrl && String(config.outboundUrl).trim()) {
      const url = String(config.outboundUrl).trim();
      if (!url.startsWith('http://') && !url.startsWith('https://')) {
        return { valid: false, error: 'Outbound URL must start with http:// or https://.' };
      }
    }
    return { valid: true };
  },

  normalizeInboundEvent(ctx: AdapterNormalizeContext) {
    const raw = ctx.rawPayload || {};
    const eventType = String(
      raw.event_type || raw.event || raw.type || 'webhook.received'
    ).trim();
    const externalEventId = raw.event_id || raw.id || raw.delivery_id || null;

    const lead = raw.contact || raw.lead || raw.data || raw;
    const email = typeof lead?.email === 'string' ? lead.email.trim().toLowerCase() : undefined;

    return {
      provider: 'generic_webhook',
      eventType,
      externalEventId: externalEventId ? String(externalEventId) : null,
      occurredAt: String(raw.occurred_at || raw.timestamp || new Date().toISOString()),
      contact: email
        ? {
            email,
            firstName: lead.first_name || lead.firstName || lead.name?.split(' ')[0] || 'Webhook',
            lastName: lead.last_name || lead.lastName || '',
            phone: lead.phone ? String(lead.phone) : undefined,
            source: 'website',
            tags: ['nexusconnect', 'webhook'],
          }
        : undefined,
      data: raw,
    };
  },

  async checkHealth(connection: IntegrationConnection) {
    const now = new Date().toISOString();
    const outboundUrl = connection.config?.outboundUrl;
    if (outboundUrl) {
      try {
        await validateSafePublicUrl(String(outboundUrl));
      } catch (err: any) {
        return {
          healthStatus: 'unhealthy',
          message: `Outbound URL rejected by SSRF policy: ${err?.message}`,
          checkedAt: now,
        };
      }
    }
    return {
      healthStatus: connection.status === 'connected' ? 'healthy' : 'unknown',
      message:
        connection.status === 'connected'
          ? 'Webhook endpoint configuration validated.'
          : 'Webhook connection is pending activation.',
      checkedAt: now,
    };
  },
};
