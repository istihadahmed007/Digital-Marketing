import { IntegrationProviderAdapter, ProviderCatalogEntry } from './base';
import { IntegrationConnection } from '@/lib/types/nexusconnect';

function makeBridgeAdapter(catalog: ProviderCatalogEntry): IntegrationProviderAdapter {
  return {
    catalog,
    validateConfig() {
      return { valid: true };
    },
    normalizeInboundEvent(ctx) {
      const raw = ctx.rawPayload || {};
      return {
        provider: catalog.provider,
        eventType: String(raw.event_type || raw.event || `${catalog.provider}.event`),
        externalEventId: raw.event_id ? String(raw.event_id) : null,
        occurredAt: String(raw.occurred_at || new Date().toISOString()),
        data: raw,
      };
    },
    async checkHealth(connection: IntegrationConnection) {
      return {
        healthStatus: connection.status === 'connected' ? 'healthy' : 'unknown',
        message:
          connection.status === 'connected'
            ? `${catalog.name} connection registered.`
            : `${catalog.name} awaiting credentials.`,
        checkedAt: new Date().toISOString(),
      };
    },
  };
}

export const MauticBridgeAdapter = makeBridgeAdapter({
  provider: 'mautic',
  name: 'Mautic Marketing Automation',
  category: 'marketing',
  description: 'Bi-directional contact & segment sync with Mautic instances.',
  supportsMultipleConnections: true,
  supportedResourceTypes: ['external_api'],
  phaseReadiness: 'phase0_active',
  configFields: [
    { key: 'baseUrl', label: 'Mautic Base URL', placeholder: 'https://mautic.example.com', type: 'url' },
  ],
});

export const ResendBridgeAdapter = makeBridgeAdapter({
  provider: 'resend',
  name: 'Resend Email Infrastructure',
  category: 'email',
  description: 'Transactional and campaign email delivery via Resend.',
  supportsMultipleConnections: true,
  supportedResourceTypes: ['external_api'],
  phaseReadiness: 'phase0_active',
  configFields: [
    { key: 'fromEmail', label: 'Default From Email', placeholder: 'updates@example.com' },
  ],
});

export const N8nBridgeAdapter = makeBridgeAdapter({
  provider: 'n8n',
  name: 'n8n Workflow Engine',
  category: 'external',
  description: 'Connect external n8n self-hosted or cloud workflows.',
  supportsMultipleConnections: true,
  supportedResourceTypes: ['webhook', 'external_api'],
  phaseReadiness: 'phase0_active',
  configFields: [
    { key: 'instanceUrl', label: 'n8n Instance URL', placeholder: 'https://n8n.example.com', type: 'url' },
  ],
});

export const SlackBridgeAdapter = makeBridgeAdapter({
  provider: 'slack',
  name: 'Slack Alerts',
  category: 'external',
  description: 'Real-time notifications to Slack channels.',
  supportsMultipleConnections: true,
  supportedResourceTypes: ['webhook'],
  phaseReadiness: 'phase0_active',
  configFields: [
    { key: 'channelName', label: 'Channel Name', placeholder: '#ops-alerts' },
  ],
});
