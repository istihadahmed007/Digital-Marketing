import { expect, it } from 'vitest';
import config from '../next.config.mjs';

it('protects account and financial pages without blocking public form embeds', async () => {
  const rules = await config.headers();
  expect(config.poweredByHeader).toBe(false);
  expect(rules.find(rule => rule.source === '/:path*')?.headers).toContainEqual({
    key: 'X-Content-Type-Options', value: 'nosniff',
  });
  for (const route of ['login', 'auth', 'portal/account', 'dashboard', 'customers', 'bookings', 'invoices', 'accounting']) {
    const headers = rules.find(rule => rule.source === '/' + route + '/:path*')?.headers;
    expect(headers).toContainEqual({ key: 'Referrer-Policy', value: 'no-referrer' });
    expect(headers).toContainEqual({ key: 'Content-Security-Policy', value: expect.stringContaining("frame-ancestors 'self'") });
  }
  for (const rule of rules.filter(rule => ['/:path*', '/forms/:path*'].includes(rule.source))) {
    expect(rule.headers.some(header => header.key === 'X-Frame-Options' || header.value.includes('frame-ancestors'))).toBe(false);
  }
});
