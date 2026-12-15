import {
  IntegrationConnection,
  IntegrationResource,
  NexusConnectionCategory,
  NexusHealthStatus,
  NexusProviderId,
  NexusResourceType,
  NormalizedIntegrationEvent,
} from '@/lib/types/nexusconnect';

export interface ProviderCatalogEntry {
  provider: NexusProviderId | string;
  name: string;
  category: NexusConnectionCategory;
  description: string;
  supportsMultipleConnections: boolean;
  supportedResourceTypes: NexusResourceType[];
  phaseReadiness: 'phase0_active' | 'phase1_foundation' | 'phase1_active' | 'phase2_foundation';
  configFields: Array<{
    key: string;
    label: string;
    placeholder: string;
    type?: 'text' | 'password' | 'url';
    required?: boolean;
  }>;
}

export interface AdapterHealthCheckResult {
  healthStatus: NexusHealthStatus;
  message: string;
  checkedAt: string;
  details?: Record<string, any>;
}

export interface AdapterNormalizeContext {
  workspaceId: string;
  connection?: IntegrationConnection | null;
  resource?: IntegrationResource | null;
  rawPayload: Record<string, any>;
  headers?: Record<string, string>;
}

export interface IntegrationProviderAdapter {
  readonly catalog: ProviderCatalogEntry;
  validateConfig(config: Record<string, any>): { valid: boolean; error?: string };
  normalizeInboundEvent(ctx: AdapterNormalizeContext): Partial<NormalizedIntegrationEvent>;
  checkHealth(
    connection: IntegrationConnection,
    resources: IntegrationResource[]
  ): Promise<AdapterHealthCheckResult>;
}
