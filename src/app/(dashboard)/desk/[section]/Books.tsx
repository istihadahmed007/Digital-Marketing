import { books, type Row } from '@/lib/erp/books';
import { createClient } from '@/lib/supabase/server';
import { Table } from './Table';
export const statements = new Map([
  ['trial', 'Trial balance'],
  ['balance', 'Balance sheet'],
  ['customers', 'Customer ledger'],
  ['suppliers', 'Supplier ledger'],
  ['activity', 'Customer activity'],
]);
const money = (n: number) =>
  (n / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export async function Books({
  section,
  ws,
  q,
}: {
  section: string;
  ws: string;
  q: Record<string, string>;
}) {
  const db = await createClient();
  if (!db) return <p>Database unavailable.</p>;
  const party = section === 'customers' || section === 'suppliers',
    supplier = section === 'suppliers';
  const from = party || section === 'activity' ? q.from || '' : '',
    to = q.to || '';
  const valid = (d: string) =>
    !d ||
    (/^\d{4}-\d\d-\d\d$/.test(d) &&
      Number.isFinite(Date.parse(d)) &&
      new Date(d).toISOString().startsWith(d));
  if (!valid(from) || !valid(to) || (from && to && from > to))
    return <a href={'/desk/' + section}>Invalid dates. Reset report</a>;
  let query = db
    .from('journal_entry_lines')
    .select(
      'id,contact_id,supplier_id,base_debit_bdt,base_credit_bdt,account:chart_of_accounts!inner(code,name,subtype,account_type),entry:journal_entries!inner(entry_date,entry_number,status,description)',
      { count: 'exact' },
    )
    .eq('workspace_id', ws)
    .eq('entry.workspace_id', ws)
    .eq('account.workspace_id', ws)
    .eq('entry.status', 'posted')
    .order('id');
  if (to) query = query.lte('entry.entry_date', to);
  const { data, count, error } = await query;
  if (error || !data || count !== data.length)
    return (
      <p role="alert">
        Journal unavailable or incomplete. No totals displayed.
      </p>
    );
  const rows = data as unknown as Row[];
  const { trial, totals, earnings, difference, ledger } = books(rows, from, to);
  const ids = [
    ...new Set(
      rows
        .filter(
          (r) =>
            r.account.account_type === (supplier ? 'liability' : 'asset') &&
            r.account.subtype ===
            (supplier ? 'accounts_payable' : 'accounts_receivable'),
        )
        .map((r) => (supplier ? r.supplier_id : r.contact_id))
        .filter((x): x is string => !!x),
    ),
  ];
  const names = new Map<string, string>();
  if (party || section === 'activity') {
    const { data: people } = await db
      .from(supplier ? 'suppliers' : 'contacts')
      .select(supplier ? 'id,name' : 'id,first_name,last_name')
      .eq('workspace_id', ws);
    for (const p of (people ?? []) as unknown as {
      id: string;
      name?: string;
      first_name?: string;
      last_name?: string;
    }[])
      names.set(p.id, p.name || [p.first_name, p.last_name].join(' '));
  }
  const label = (id: string) =>
    (names.get(id) || 'Account') + ' · ' + id.slice(0, 8);
  const selected = ids.includes(q.party) ? q.party : ids[0] || '';
  const statement = ledger(supplier, selected);
  const sorted = [...trial].sort(([a], [b]) => a.localeCompare(b));
  return (
    <>
      <form className="glass-panel flex flex-wrap items-end gap-3 p-4">
        {party && (
          <label>
            Account
            <select name="party" defaultValue={selected}>
              {ids.map((id) => (
                <option key={id} value={id}>
                  {label(id)}
                </option>
              ))}
            </select>
          </label>
        )}
        {(party || section === 'activity') && (
          <label>
            From
            <input name="from" type="date" defaultValue={from} />
          </label>
        )}
        <label>
          Through
          <input type="date" name="to" defaultValue={to} />
        </label>
        <button className="erp-btn-primary">Apply dates</button>
      </form>
      <p>BDT · Posted journal entries only · {to || 'All dates'}</p>
      {difference !== 0 && (
        <p role="alert" className="bg-amber-100 text-black p-3">
          Out of balance by {money(difference)} BDT. Review the journal before
          using these figures.
        </p>
      )}
      {section === 'trial' && (
        <Table
          columns={['Code', 'Account', 'Debit', 'Credit']}
          rows={[
            ...sorted.map(([code, r]) => [
              code,
              r.name,
              money(Math.max(0, r.net)),
              money(Math.max(0, -r.net)),
            ]),
            [
              '',
              'Total',
              money(sorted.reduce((v, [, a]) => v + Math.max(0, a.net), 0)),
              money(sorted.reduce((v, [, a]) => v + Math.max(0, -a.net), 0)),
            ],
          ]}
        />
      )}
      {section === 'balance' && (
        <Table
          columns={['Position', 'BDT']}
          rows={[
            ['Assets', money(totals.asset)],
            ['Liabilities', money(-totals.liability)],
            ['Posted equity', money(-totals.equity)],
            ['Unclosed earnings', money(earnings)],
            [
              'Liabilities and equity',
              money(-totals.liability - totals.equity + earnings),
            ],
            ['Difference', money(difference)],
          ]}
        />
      )}
      {party && selected && (
        <Table
          columns={[
            'Date',
            'Ref',
            'Details',
            'Debit',
            'Credit',
            supplier ? 'Payable' : 'Receivable',
          ]}
          rows={[
            [from, '', 'Opening', '', '', money(statement.opening)],
            ...statement.lines.map((l) => [
              l.entry_date,
              l.entry_number,
              l.description,
              money(l.debit),
              money(l.credit),
              money(l.balance),
            ]),
            [to, '', 'Closing', '', '', money(statement.balance)],
          ]}
        />
      )}
      {party && !selected && <p>No posted party transactions.</p>}
      {section === 'activity' && (
        <Table
          columns={['Customer', 'Opening', 'Debits', 'Credits', 'Closing']}
          rows={ids.map((id) => {
            const l = ledger(false, id);
            return [
              label(id),
              money(l.opening),
              money(l.lines.reduce((v, t) => v + t.debit, 0)),
              money(l.lines.reduce((v, t) => v + t.credit, 0)),
              money(l.balance),
            ];
          })}
        />
      )}
    </>
  );
}
