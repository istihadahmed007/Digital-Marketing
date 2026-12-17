type Bill = {
  status: string;
  balance_due: number;
  exchange_rate: number;
  due_date: string;
};

export function isIssued(bill: Bill) {
  return !['void', 'draft', 'refunded'].includes(bill.status);
}

export function aging(bills: Bill[], today: string) {
  const buckets = [
    { label: 'Not yet overdue', amount: 0 },
    { label: '1–30 days late', amount: 0 },
    { label: '31–60 days late', amount: 0 },
    { label: 'Over 60 days late', amount: 0 },
  ];
  for (const bill of bills) {
    if (!isIssued(bill) || !(bill.balance_due > 0)) continue;
    const days = (Date.parse(today) - Date.parse(bill.due_date)) / 86400000;
    const bucket = days > 60 ? 3 : days > 30 ? 2 : days > 0 ? 1 : 0;
    buckets[bucket].amount += Math.round(bill.balance_due * bill.exchange_rate * 100);
  }
  return buckets.map(({ label, amount }) => ({ label, amount: amount / 100 }));
}
