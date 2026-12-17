type Pricing = {
  currency: string;
  exchange_rate: number;
  customer_price: number;
  supplier_cost: number;
};

export function bookingRate(currency: string, value?: number) {
  if (currency === 'BDT') return 1;
  const rate = Number(value);
  if (!Number.isFinite(rate) || rate < 0.000001 || rate >= 100000000) {
    throw new Error('Enter a valid exchange rate in BDT.');
  }
  return Number(rate.toFixed(6));
}

// Convert each line to integer poisha, rounding half up at the booking boundary.
export function bookingMoney(row: Pricing) {
  const rate = BigInt(Math.round(bookingRate(row.currency, row.exchange_rate) * 1e6));
  function convert(amount: number) {
    const units = BigInt(Math.round(Number(amount) * 100));
    const result = Number((units * rate + BigInt(500000)) / BigInt(1000000));
    if (units < 0 || !Number.isSafeInteger(result)) throw new Error('Invalid booking amount');
    return result;
  }
  return { sale: convert(row.customer_price), cost: convert(row.supplier_cost) };
}

export function bookingTotals(rows: Pricing[]) {
  let sales = 0, costs = 0;
  for (const row of rows) {
    const { sale, cost } = bookingMoney(row);
    sales += sale;
    costs += cost;
  }
  if (!Number.isSafeInteger(sales) || !Number.isSafeInteger(costs)) throw new Error('Booking totals exceed precision');
  return { sales: sales / 100, costs: costs / 100, profit: (sales - costs) / 100 };
}
