export const forms = {
  branches: ['Branch code', 'Name', 'Location'],
  employees: ['Employee code', 'Name', 'Position', 'Branch'],
  attendance: ['Employee', 'Shift', 'Presence'],
  leave: ['Employee', 'Through', 'Reason'],
  commission: ['Employee', 'Sale reference', 'Sales BDT', 'Percent'],
  payroll: [
    'Employee',
    'Base BDT',
    'Allowance BDT',
    'Commission BDT',
    'Deduction BDT',
  ],
  performance: ['Employee', 'Target', 'Achieved'],
  groups: ['Group code', 'Package', 'Destination', 'Travellers'],
  insurance: [
    'Policy number',
    'Insurer',
    'Booking reference',
    'Through',
    'Premium BDT',
  ],
  reissues: [
    'New ticket',
    'Original ticket',
    'Booking reference',
    'Old fare BDT',
    'New fare BDT',
    'Fee BDT',
  ],
  agents: ['Agent user UUID', 'Agency'],
  requests: ['Agent', 'Destination', 'Travellers', 'Service'],
} as const;
export type Kind = keyof typeof forms;
export function isKind(name: string): name is Kind {
  return Object.hasOwn(forms, name);
}
export const travel = new Set<string>(['insurance', 'groups', 'reissues']);
export const choices: Record<string, string[]> = {
  Presence: ['Present', 'Absent', 'Remote', 'Late'],
  Package: ['Umrah', 'Hajj', 'Tour'],
  Service: ['Flight', 'Hotel', 'Tour', 'Visa'],
};
export const monthly = new Set<string>(['payroll', 'performance']);
export function numeric(field: string) {
  return (
    field.endsWith(' BDT') ||
    ['Travellers', 'Percent', 'Target', 'Achieved'].includes(field)
  );
}
export function record(kind: Kind, form: FormData) {
  const date = String(form.get('date') || '');
  const valid = (v: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
    Number.isFinite(Date.parse(v)) &&
    new Date(v).toISOString().startsWith(v);
  if (!valid(date)) throw Error('Invalid date');
  const details: Record<string, string> = {};
  for (const name of forms[kind]) {
    const v = String(form.get(name) ?? '').trim();
    if (!v || v.length > 120 || (choices[name] && !choices[name].includes(v)))
      throw Error('Invalid field');
    if (name === 'Through' && (!valid(v) || v < date))
      throw Error('Invalid end date');
    if (
      numeric(name) &&
      (!/^\d{1,9}(\.\d{1,2})?$/.test(v) ||
        (name === 'Percent' && +v > 100) ||
        (name === 'Travellers' && (!Number.isInteger(+v) || +v < 1)))
    )
      throw Error('Invalid amount');
    details[name] = v;
  }
  const cents = (k: string) => Math.round(Number(details[k + ' BDT']) * 100);
  if (kind === 'payroll') {
    const net =
      cents('Base') +
      cents('Allowance') +
      cents('Commission') -
      cents('Deduction');
    if (net < 0) throw Error('Negative payroll');
    details['Net BDT'] = (net / 100).toFixed(2);
  }
  if (kind === 'commission')
    details['Due BDT'] = (
      Math.round(
        (cents('Sales') * Math.round(+details.Percent * 100)) / 10000,
      ) / 100
    ).toFixed(2);
  if (kind === 'reissues')
    details['Difference BDT'] = (
      (cents('New fare') - cents('Old fare') + cents('Fee')) /
      100
    ).toFixed(2);
  let subject = details[forms[kind][0]];
  if (kind === 'agents') {
    if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(subject))
      throw Error('Invalid ID');
    subject = subject.toLowerCase();
  }
  return {
    kind,
    subject,
    event_date: monthly.has(kind) ? date.slice(0, 7) + '-01' : date,
    details,
    status: ['leave', 'payroll', 'commission', 'requests'].includes(kind)
      ? 'pending'
      : 'active',
  };
}
