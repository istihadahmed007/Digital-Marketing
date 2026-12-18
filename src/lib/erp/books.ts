import type { AccountType } from '@/lib/types/erp';
export type Row = {
  id: string;
  contact_id: string | null;
  supplier_id: string | null;
  base_debit_bdt: number;
  base_credit_bdt: number;
  account: {
    code: string;
    name: string;
    account_type: AccountType;
    subtype: string;
  };
  entry: {
    entry_date: string;
    entry_number: string;
    status: string;
    description: string;
  };
};
export function paisa(amount: number) {
  const n = Math.round(Number(amount) * 100);
  if (!Number.isSafeInteger(n) || n < 0) throw Error('Invalid BDT amount');
  return n;
}
export function books(data: Row[], from = '', to = '') {
  if (from && to && from > to) throw Error('Invalid date range');
  const rows = data
    .filter(
      (r) => r.entry.status === 'posted' && (!to || r.entry.entry_date <= to),
    )
    .sort(
      (a, b) =>
        a.entry.entry_date.localeCompare(b.entry.entry_date) ||
        a.entry.entry_number.localeCompare(b.entry.entry_number) ||
        a.id.localeCompare(b.id),
    );
  const totals = { asset: 0, liability: 0, equity: 0, revenue: 0, expense: 0 };
  const trial = new Map<string, { name: string; net: number }>();
  let volume = 0;
  for (const r of rows) {
    const debit = paisa(r.base_debit_bdt),
      credit = paisa(r.base_credit_bdt);
    volume += debit + credit;
    if (!Number.isSafeInteger(volume))
      throw Error('Amount outside report range');
    const delta = debit - credit;
    totals[r.account.account_type] += delta;
    const { code, name } = r.account;
    trial.set(code, { name, net: (trial.get(code)?.net ?? 0) + delta });
  }
  const earnings = -totals.revenue - totals.expense;
  const difference = totals.asset + totals.liability + totals.equity - earnings;
  function ledger(supplier: boolean, party: string) {
    let opening = 0,
      balance = 0;
    const lines = [];
    for (const r of rows) {
      if (
        !party ||
        r.account.account_type !== (supplier ? 'liability' : 'asset') ||
        (supplier ? r.supplier_id : r.contact_id) !== party ||
        r.account.subtype !==
          (supplier ? 'accounts_payable' : 'accounts_receivable')
      )
        continue;
      const debit = paisa(r.base_debit_bdt),
        credit = paisa(r.base_credit_bdt);
      balance += (debit - credit) * (supplier ? -1 : 1);
      if (r.entry.entry_date < from) {
        opening = balance;
        continue;
      }
      lines.push({ ...r.entry, debit, credit, balance });
    }
    return { opening, lines, balance };
  }
  return { trial, totals, earnings, difference, ledger };
}
