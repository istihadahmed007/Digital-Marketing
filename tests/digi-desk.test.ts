import { it, expect } from 'vitest';
import { books, type Row } from '@/lib/erp/books';
import { record, type Kind } from '@/lib/erp/register';
function line(
  id: string,
  code: string,
  d: number,
  c: number,
  date = '2026-02-01',
): Row {
  return {
    id,
    contact_id: 'a',
    supplier_id: 'b',
    base_debit_bdt: d,
    base_credit_bdt: c,
    account: {
      code,
      name: code,
      account_type:
        code === 'A' ? 'asset' : code === 'L' ? 'liability' : 'revenue',
      subtype: code === 'A' ? 'accounts_receivable' : 'accounts_payable',
    },
    entry: {
      entry_date: date,
      entry_number: id,
      status: 'posted',
      description: '',
    },
  };
}
it('carries opening balances separately from movement and excludes reversed and future entries', () => {
  const reverse = line('3', 'A', 500, 0);
  reverse.entry.status = 'reversed';
  const report = books(
    [
      line('2', 'A', 0, 0.1),
      line('1', 'A', 2.2, 0, '2026-01-01'),
      reverse,
      line('4', 'A', 100, 0, '2026-03-01'),
    ],
    '2026-02-01',
    '2026-02-28',
  );
  expect(report.ledger(false, 'a')).toMatchObject({
    opening: 220,
    balance: 210,
  });
  expect(report.ledger(false, 'a').lines).toHaveLength(1);
  expect(report.ledger(false, 'b').balance).toBe(0);
  expect(report.difference).toBe(210);
});
it('includes earnings in equity and reports supplier credit as payable', () => {
  const r = books([
    line('1', 'A', 100, 0),
    line('2', 'L', 0, 80),
    line('3', 'R', 0, 20),
  ]);
  expect(r.difference).toBe(0);
  expect(r.earnings).toBe(2000);
  expect(r.ledger(true, 'b').balance).toBe(8000);
});
function parse(k: Kind, values: Record<string, string>) {
  const f = new FormData();
  for (const [a, b] of Object.entries({
    date: '2026-02-20',
    Employee: 'A',
    ...values,
  }))
    f.set(a, b);
  return record(k, f);
}
it('calculates net pay in paisa and normalizes payroll months', () => {
  const r = parse('payroll', {
    'Base BDT': '120',
    'Allowance BDT': '12.01',
    'Commission BDT': '5',
    'Deduction BDT': '3',
  });
  expect(r.details['Net BDT']).toBe('134.01');
  expect(r.event_date).toBe('2026-02-01');
  expect(r.status).toBe('pending');
});
it('rejects invalid end dates, unknown agents and impossible rates', () => {
  expect(() =>
    parse('leave', { Through: '2026-02-29', Reason: 'A' }),
  ).toThrow();
  expect(() =>
    parse('agents', { 'Agent user UUID': 'not-an-id', Agency: 'A' }),
  ).toThrow();
  expect(() =>
    parse('commission', {
      'Sale reference': 'A',
      'Sales BDT': '30',
      Percent: '101',
    }),
  ).toThrow();
});
it('calculates commissions and reissue adjustments', () => {
  expect(
    parse('commission', {
      'Sale reference': 'A',
      'Sales BDT': '30',
      Percent: '12.5',
    }).details['Due BDT'],
  ).toBe('3.75');
  expect(
    parse('reissues', {
      'New ticket': '1',
      'Original ticket': '2',
      'Booking reference': '3',
      'Old fare BDT': '100',
      'New fare BDT': '80',
      'Fee BDT': '3',
    }).details['Difference BDT'],
  ).toBe('-17.00');
});
