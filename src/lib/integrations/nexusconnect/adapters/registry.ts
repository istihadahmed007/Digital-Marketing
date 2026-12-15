import { IntegrationProviderAdapter, ProviderCatalogEntry } from './base';
import { GenericWebhookAdapter } from './generic-webhook';
import { WebsiteSdkAdapter } from './website-sdk';
import { MetaSocialAdapter } from './meta-social';
import {
  MauticBridgeAdapter,
  ResendBridgeAdapter,
  N8nBridgeAdapter,
  SlackBridgeAdapter,
} from './external-bridges';

const ADAPTERS: IntegrationProviderAdapter[] = [
  WebsiteSdkAdapter,
  MetaSocialAdapter,
  GenericWebhookAdapter,
  MauticBridgeAdapter,
  ResendBridgeAdapter,
  N8nBridgeAdapter,
  SlackBridgeAdapter,
];

const ADAPTER_MAP = new Map<string, IntegrationProviderAdapter>(
  ADAPTERS.map((adapter) => [adapter.catalog.provider, adapter])
);

export function getProviderAdapter(provider: string): IntegrationProviderAdapter {
  return ADAPTER_MAP.get(provider) || GenericWebhookAdapter;
}

export function listProviderAdapters(): IntegrationProviderAdapter[] {
  return ADAPTERS;
}

export function getProviderCatalogMetadata(): ProviderCatalogEntry[] {
  return ADAPTERS.map((a) => a.catalog);
}
