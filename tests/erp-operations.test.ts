import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DashboardOverview } from '@/components/dashboard/DashboardOverview';
import { describe, it, expect } from 'vitest';
import { roleHasPermission, runWithTestAuth } from '@/lib/security/auth-context';
import { initTestStore } from '@/lib/security/test-mock-store';
import { createTravelBooking } from '@/lib/actions/bookings';
import { getErpOverviewSnapshot, getErpReportsData } from '@/lib/actions/erp-overview';
import { aging } from '@/lib/receivables';
import { bookingRate } from '@/lib/booking-money';

describe('Azraq operations', () => {
  it('converts sales and costs in the report and service breakdown, excluding cancellations', async () => {
    initTestStore();
    const workspaceId = 'operations-test';
    await runWithTestAuth({
      user: { id: 'owner', email: 'owner@example.test' }, workspaceId, role: 'owner',
      memberships: [{ workspace_id: workspaceId, role: 'owner' }],
    }, async () => {
      const input = {
        contact_id: 'cust', title: 'Flight', destination: 'Dubai', travel_start_date: '2027-03-01',
        booking_type: 'flight' as const, currency: 'USD', customer_price: 500, supplier_cost: 450,
      };
      expect((await createTravelBooking(workspaceId, input)).success).toBe(false);
      for (const override of [
        { exchange_rate: 122 },
        { currency: 'BDT', customer_price: 50000, supplier_cost: 45000 },
        { exchange_rate: 122, status: 'cancelled' as const },
      ]) expect((await createTravelBooking(workspaceId, { ...input, ...override })).success).toBe(true);
      const { bookingSummary } = await getErpReportsData(workspaceId);
      expect(bookingSummary).toMatchObject({
        totalBookings: 2, totalSellingBdt: 111000, totalSupplierCostBdt: 99900, grossProfitBdt: 11100,
        byType: [{ type: 'flight', count: 2, revenueBdt: 111000, profitBdt: 11100 }],
      });
    });
  });
  it('normalizes BDT and rejects invalid exchange rates', () => {
    expect(bookingRate('BDT', 120)).toBe(1);
    for (const rate of [0, -1, NaN, Infinity]) expect(() => bookingRate('USD', rate)).toThrow();
  });
  it('ages issued balances at the 30/31 and 60/61 day boundaries', () => {
    const bill = { status: 'issued', balance_due: 10, exchange_rate: 2, due_date: '2026-03-03' };
    const bills = [0, 1, 30, 31, 60, 61].map(days => ({
      ...bill, due_date: new Date(Date.parse(bill.due_date) - days * 86400000).toISOString().slice(0,10),
    }));
    for (const status of ['void', 'draft', 'refunded']) bills.push({ ...bill, status });
    expect(aging(bills, bill.due_date).map(b => b.amount)).toEqual([20,40,40,20]);
  });
  it('restricts payment posting to finance roles', () => {
    for (const role of ['owner','admin','accountant'] as const) expect(roleHasPermission(role,'payments:write')).toBe(true);
    for (const role of ['member','sales','customer','marketing','travel_consultant'] as const)
      expect(roleHasPermission(role,'payments:write')).toBe(false);
  });
});

it('renders the dashboard work queue for each role without showing unauthorized links', async () => {
  initTestStore();
  const workspaceId = 'dashboard-test';
  await runWithTestAuth({
    user: { id: 'owner', email: 'owner@example.test' }, workspaceId, role: 'owner',
    memberships: [{ workspace_id: workspaceId, role: 'owner' }],
  }, async () => {
    const initialSnapshot = await getErpOverviewSnapshot(workspaceId);
    const render = (role: 'owner' | 'marketing' | 'accountant') =>
      renderToStaticMarkup(createElement(DashboardOverview, { initialSnapshot, role }));
    expect(render('owner')).toContain('Work queue');
    expect(render('owner')).toContain('Open invoices');
    expect(render('marketing')).not.toContain('Open invoices');
    expect(render('marketing')).toContain('Failed runs');
    expect(render('accountant')).not.toContain('Failed runs');
    expect(render('accountant')).toContain('Open invoices');
  });
});
