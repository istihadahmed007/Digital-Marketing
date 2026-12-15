export type NexusProviderId =
  | 'website_sdk'
  | 'meta_social'
  | 'generic_webhook'
  | 'mautic'
  | 'resend'
  | 'slack'
  | 'n8n'
  | 'google_analytics_4'
  | 'google_search_console'
  | 'brevo'
  | 'smmfollows'
  | 'paymently';

export type NexusConnectionCategory =
  | 'website'
  | 'social'
  | 'webhook'
  | 'marketing'
  | 'email'
  | 'analytics'
  | 'external';

export type NexusConnectionStatus =
  | 'pending'
  | 'connected'
  | 'paused'
  | 'error'
  | 'disconnected';

export type NexusHealthStatus =
  | 'unknown'
  | 'healthy'
  | 'degraded'
  | 'unhealthy';

export type NexusResourceType =
  | 'website'
  | 'facebook_page'
  | 'instagram_account'
  | 'webhook'
  | 'external_api'
  | 'ad_account'
  | 'analytics_property';

export type NexusAuthType = 'oauth2' | 'api_key' | 'hmac' | 'bearer' | 'basic';

export type NexusEventStatus =
  | 'received'
  | 'normalized'
  | 'dispatched'
  | 'processed'
  | 'failed'
  | 'duplicate';

export type NexusJobStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'dead_letter'
  | 'cancelled';

export type NexusJobType =
  | 'outbound_webhook'
  | 'crm_sync'
  | 'automation_dispatch'
  | 'health_check';

export interface IntegrationConnection {
  id: string;
  workspace_id: string;
  provider: NexusProviderId | string;
  category: NexusConnectionCategory;
  name: string;
  status: NexusConnectionStatus;
  health_status: NexusHealthStatus;
  external_account_id: string | null;
  config: Record<string, any>;
  metadata: Record<string, any>;
  last_synced_at: string | null;
  last_health_check_at: string | null;
  last_error: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface IntegrationResource {
  id: string;
  workspace_id: string;
  connection_id: string;
  resource_type: NexusResourceType;
  external_id: string;
  name: string;
  identifier: string | null;
  status: 'active' | 'paused' | 'disconnected' | 'error';
  config: Record<string, any>;
  metadata: Record<string, any>;
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Redacted credential DTO safe for client display (never contains plaintext or raw ciphertext).
 */
export interface IntegrationCredentialSummary {
  id: string;
  workspace_id: string;
  connection_id: string;
  resource_id: string | null;
  auth_type: NexusAuthType;
  key_hint: string | null;
  has_access_token: boolean;
  has_refresh_token: boolean;
  has_api_key: boolean;
  has_secret: boolean;
  token_expires_at: string | null;
  scopes: string[];
  rotated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface IntegrationCredentialRecord {
  id: string;
  workspace_id: string;
  connection_id: string;
  resource_id: string | null;
  auth_type: NexusAuthType;
  encrypted_access_token: string | null;
  encrypted_refresh_token: string | null;
  encrypted_api_key: string | null;
  encrypted_secret: string | null;
  api_key_hash: string | null;
  key_hint: string | null;
  token_expires_at: string | null;
  scopes: string[];
  rotated_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface IntegrationWebhookEndpointSummary {
  id: string;
  workspace_id: string;
  connection_id: string | null;
  resource_id: string | null;
  slug: string;
  name: string;
  provider: string;
  signature_header: string;
  status: 'active' | 'paused' | 'revoked';
  allowed_events: string[];
  last_received_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface IntegrationWebhookEndpointRecord extends IntegrationWebhookEndpointSummary {
  signing_secret_encrypted: string;
  verify_token_encrypted: string | null;
  created_by: string | null;
}

export interface NormalizedIntegrationEvent {
  provider: string;
  eventType: string;
  externalEventId: string | null;
  idempotencyKey: string;
  occurredAt: string;
  contact?: {
    email?: string;
    firstName?: string;
    lastName?: string;
    phone?: string;
    source?: string;
    tags?: string[];
  };
  enquiry?: {
    serviceType?: string;
    destination?: string;
    country?: string;
    visaCategory?: string;
    passportNumber?: string;
    intendedTravelDate?: string;
    requirements?: string;
    pageUrl?: string;
    formName?: string;
    isVisaRequest?: boolean;
  };
  data: Record<string, any>;
}

export interface IntegrationEvent {
  id: string;
  workspace_id: string;
  connection_id: string | null;
  resource_id: string | null;
  provider: string;
  event_type: string;
  external_event_id: string | null;
  idempotency_key: string;
  normalized_payload: NormalizedIntegrationEvent | Record<string, any>;
  raw_payload: Record<string, any>;
  status: NexusEventStatus;
  processed_at: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface IntegrationJob {
  id: string;
  workspace_id: string;
  connection_id: string | null;
  resource_id: string | null;
  event_id: string | null;
  job_type: NexusJobType | string;
  payload: Record<string, any>;
  status: NexusJobStatus;
  attempts: number;
  max_attempts: number;
  run_at: string;
  locked_at: string | null;
  completed_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface IntegrationDeliveryLog {
  id: string;
  workspace_id: string;
  connection_id: string | null;
  job_id: string | null;
  event_id: string | null;
  direction: 'inbound' | 'outbound';
  target_url: string | null;
  http_method: string | null;
  http_status: number | null;
  request_headers_sanitized: Record<string, string>;
  response_excerpt: string | null;
  latency_ms: number | null;
  status: 'success' | 'failed' | 'blocked_ssrf';
  error_message: string | null;
  created_at: string;
}

export interface OAuthStatePayload {
  workspaceId: string;
  userId: string;
  provider: string;
  nonce: string;
  redirectAfter?: string;
  issuedAt: number;
  expiresAt: number;
}

/**
 * Architectural contract for Phase 1 (Universal Website SDK).
 * Defined in Phase 0 without implementing live Phase 1 browser script capture yet.
 */
export interface Phase1WebsiteSdkContract {
  phase: 1;
  status: 'foundation_ready' | 'active';
  connectionId: string;
  resourceId: string;
  domain: string;
  apiKeyHint: string | null;
  allowedOrigins: string[];
  scriptUrl: '/api/integrations/sdk/nexus.js';
  ingestEndpointPath: '/api/integrations/sdk/collect';
}

/**
 * Architectural contract for Phase 2 (Facebook Pages & Instagram OAuth).
 * Defined in Phase 0 without implementing live Phase 2 Meta OAuth flow yet.
 */
export interface Phase2MetaOAuthContract {
  phase: 2;
  status: 'foundation_ready';
  provider: 'meta_social';
  oauthAuthorizePath: '/api/integrations/meta/oauth';
  oauthCallbackPath: '/api/integrations/meta/callback';
  requiredScopes: string[];
  supportedResourceTypes: Array<'facebook_page' | 'instagram_account'>;
}
