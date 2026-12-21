import { GoogleAnalytics4Client } from './analytics';
import { GoogleSearchConsoleClient } from './search-console';
import { decryptSecret } from '@/lib/security/crypto';
import { getAuthorizedWorkspace } from '@/lib/security/auth-context';

type Connection = { property_id: string | null; config: Record<string, string> };
async function credentials(workspaceId: string, integration: Connection) {
  await getAuthorizedWorkspace({ requestedWorkspaceId: workspaceId, requiredPermission: 'marketing:read' });
  const config = integration.config;
  const accessToken = config.accessToken ? decryptSecret(config.accessToken) : null;
  const refreshToken = config.refreshToken ? decryptSecret(config.refreshToken) : null;
  const clientSecret = config.clientSecret ? decryptSecret(config.clientSecret) : null;
  if (!integration.property_id || (!accessToken && !(refreshToken && config.clientId && clientSecret))) {
    throw new Error('Reconnect the Google property.');
  }
  return { propertyId: integration.property_id, accessToken: accessToken || undefined,
    refreshToken: refreshToken || undefined, clientId: config.clientId, clientSecret: clientSecret || undefined };
}

export async function readAnalytics(workspaceId: string, integration: Connection, days: number) {
  const client = new GoogleAnalytics4Client(await credentials(workspaceId, integration));
  const start = (days - 1) + 'daysAgo';
  const [all, organic] = await Promise.all([
    client.fetchOrganicReport(start, 'today', false),
    client.fetchOrganicReport(start, 'today'),
  ]);
  if (!all.success || !organic.success) throw new Error('GA4 report unavailable.');
  const counts = new Map(organic.rows.map(row => [row.date, row.sessions]));
  return all.rows.map(row => ({
    id: 'ga-' + row.date, workspace_id: workspaceId, website_id: integration.config.websiteId,
    date: row.date, sessions: row.sessions, organic_sessions: counts.get(row.date) ?? 0,
    conversions: row.conversions, bounce_rate: row.bounceRate, created_at: new Date().toISOString(),
  }));
}

export async function readSearch(workspaceId: string, integration: Connection, days: number) {
  const client = new GoogleSearchConsoleClient(await credentials(workspaceId, integration));
  const date = (offset: number) => new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10);
  const report = await client.fetchSearchAnalytics(date(days - 1), date(0), 1000, true);
  if (!report.success) throw new Error('Search Console report unavailable.');
  return report.rows.map((row, index) => ({
    id: 'gsc-' + index, workspace_id: workspaceId, website_id: integration.config.websiteId,
    query: row.query, page: row.page, date: row.date || date(0), clicks: row.clicks,
    impressions: row.impressions, ctr: row.ctr, average_position: row.position,
    created_at: new Date().toISOString(),
  }));
}
