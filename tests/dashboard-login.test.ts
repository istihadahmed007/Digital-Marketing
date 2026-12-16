import { expect, it, vi } from 'vitest';
import DashboardPage from '../src/app/(dashboard)/dashboard/page';
import { getErpOverviewSnapshot } from '@/lib/actions/erp-overview';

const state = vi.hoisted(() => ({
  cookie: 'previous-account',
  rows: [] as {role: string, is_active: boolean, workspace: {id: string}}[],
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => ({ value: state.cookie }) }) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'current' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ order: () => ({ order: async () => ({ data: state.rows }) }) }) }) }),
  }),
}));
vi.mock('@/lib/actions/erp-overview', () => ({ getErpOverviewSnapshot: vi.fn() }));

it.each([
  ['previous-account', 'staff'],
  ['portal', 'staff'],
  ['inactive', 'staff'],
  ['second', 'second'],
])('uses a current staff membership when cookie is %s', async (cookie, expected) => {
  vi.clearAllMocks();
  state.cookie = cookie;
  state.rows = ['portal', 'inactive', 'staff', 'second'].map(id => ({
    role: id === 'portal' ? 'customer' : 'member', is_active: id !== 'inactive', workspace: { id },
  }));
  await DashboardPage();
  expect(getErpOverviewSnapshot).toHaveBeenCalledExactlyOnceWith(expected, '30d');
});

it('does not request a dashboard for a new account with a stale cookie', async () => {
  vi.clearAllMocks();
  state.rows = [];
  state.cookie = 'previous-account';
  await DashboardPage();
  expect(getErpOverviewSnapshot).not.toHaveBeenCalled();
});
