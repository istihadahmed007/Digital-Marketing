import crypto from 'crypto';
import { getProviderAdapter } from './adapters/registry';
import {
  IntegrationConnection,
  IntegrationResource,
  NormalizedIntegrationEvent,
} from '@/lib/types/nexusconnect';

/**
 * Normalizes any inbound provider payload into a canonical NormalizedIntegrationEvent
 * with a deterministic idempotency key for replay/duplicate protection.
 */
export function normalizeIntegrationEvent(params: {
  workspaceId: string;
  provider: string;
  connection?: IntegrationConnection | null;
  resource?: IntegrationResource | null;
  rawPayload: Record<string, any>;
  headers?: Record<string, string>;
  explicitIdempotencyKey?: string | null;
}): NormalizedIntegrationEvent {
  const adapter = getProviderAdapter(params.provider);
  const partial = adapter.normalizeInboundEvent({
    workspaceId: params.workspaceId,
    connection: params.connection,
    resource: params.resource,
    rawPayload: params.rawPayload,
    headers: params.headers,
  });

  const eventType = String(partial.eventType || 'integration.event');
  const externalEventId = partial.externalEventId ? String(partial.externalEventId) : null;
  const occurredAt = String(partial.occurredAt || new Date().toISOString());

  let idempotencyKey = (params.explicitIdempotencyKey || '').trim();
  if (!idempotencyKey) {
    if (externalEventId) {
      idempotencyKey = `${params.provider}:${eventType}:${externalEventId}`;
    } else {
      const canonicalHash = crypto
        .createHash('sha256')
        .update(
          JSON.stringify({
            provider: params.provider,
            eventType,
            connectionId: params.connection?.id || null,
            resourceId: params.resource?.id || null,
            payload: params.rawPayload || {},
          })
        )
        .digest('hex')
        .slice(0, 32);
      idempotencyKey = `${params.provider}:${eventType}:hash:${canonicalHash}`;
    }
  }

  return {
    provider: params.provider,
    eventType,
    externalEventId,
    idempotencyKey,
    occurredAt,
    contact: partial.contact,
    enquiry: partial.enquiry,
    data: partial.data ?? params.rawPayload ?? {},
  };
}
