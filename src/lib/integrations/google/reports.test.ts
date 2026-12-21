import { beforeEach, expect, it, vi } from 'vitest';
import { readAnalytics, readSearch } from './reports';

const fetchGoogle = vi.hoisted(() => vi.fn());
vi.mock('@/lib/security/ssrf', () => ({ safeFetch: fetchGoogle }));
vi.mock('@/lib/security/crypto', () => ({ decryptSecret: () => 'fixture' }));
vi.mock('@/lib/security/auth-context', () => ({ getAuthorizedWorkspace: async () => ({ workspaceId: 'w' }) }));
const connection = { property_id: 'properties/1234', config: { accessToken: 'fixture', websiteId: 'site' } };
beforeEach(() => { fetchGoogle.mockReset(); });

it('separates organic and total sessions and converts GA4 bounce ratios to percent', async () => {
  fetchGoogle.mockImplementation(async (_url, options) => {
    const body = JSON.parse(options.body);
    return Response.json({ rows: [{ dimensionValues: [{ value: '20260109' }],
      metricValues: [{ value: body.dimensionFilter ? '7' : '20' }, { value: '2' }, { value: '0.35' }] }] });
  });
  const rows = await readAnalytics('w', connection, 30);
  expect(fetchGoogle.mock.calls[0][0]).toContain('/properties/1234:runReport');
  expect(rows[0]).toMatchObject({ sessions: 20, organic_sessions: 7, bounce_rate: 35, date: '2026-01-09' });
});

it('reads daily search rows and preserves the returned URL', async () => {
  fetchGoogle.mockResolvedValue(Response.json({ rows: [{ keys: ['visa', 'https://example.org/visa', '2026-01-09'], clicks: 3, impressions: 6, ctr: 0.5, position: 2 }] }));
  const rows = await readSearch('w', { ...connection, property_id: 'sc-domain:example.org' }, 7);
  expect(JSON.parse(fetchGoogle.mock.calls[0][1].body).dimensions).toEqual(['query','page','date']);
  expect(rows[0]).toMatchObject({ page: 'https://example.org/visa', date: '2026-01-09', average_position: 2 });
});

it('surfaces provider errors instead of reporting zero traffic', async () => {
  fetchGoogle.mockResolvedValue(Response.json({}, { status: 403 }));
  await expect(readSearch('w', connection, 30)).rejects.toThrow('unavailable');
});
