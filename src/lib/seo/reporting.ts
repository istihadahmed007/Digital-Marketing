import Papa from 'papaparse';

export function weightedAverage<T>(rows: T[], value: (r: T) => number, weight: (r: T) => number) {
  let sum = 0;
  let total = 0;
  for (const row of rows) {
    const w = Number(weight(row));
    const v = value(row);
    if (v == null || !Number.isFinite(Number(v)) || !Number.isFinite(w) || w <= 0) continue;
    sum += Number(v) * w;
    total += w;
  }
  return total ? sum / total : 0;
}

export function parseKeywords(csv: string) {
  const result = Papa.parse<Record<string, string>>(csv.replace(/^\uFEFF/, ''), {
    header: true,
    comments: '#',
    skipEmptyLines: 'greedy',
    transformHeader: key => key.trim().toLowerCase().replace(/\s+/g, '_'),
  });
  const errors = result.errors.map(e => e.message);
  const rows = result.data.flatMap((row, index) => {
    const keyword = (row.keyword || row.query || '').trim().toLowerCase();
    if (!keyword) {
      errors.push('Missing keyword in record ' + (index + 1));
      return [];
    }
    function numeric(raw?: string, min = 0, decimal = false, max = Infinity) {
      const input = raw?.trim();
      if (!input || input.toUpperCase() === 'N/A') return null;
      const n = Number(input);
      if (!Number.isFinite(n) || n < min || n > max || (!decimal && !Number.isInteger(n))) {
        errors.push('Invalid number in record ' + (index + 1));
        return null;
      }
      return n;
    }
    const intent = row.intent?.trim().toLowerCase();
    return [{
      keyword,
      intent: ['informational','commercial','transactional','navigational'].includes(intent) ? intent : 'informational',
      target_url: row.target_url || row.url || null,
      search_volume: numeric(row.search_volume || row.volume),
      difficulty: numeric(row.difficulty, 0, false, 100),
      cpc: numeric(row.cpc, 0, true),
      current_rank: numeric(row.current_rank || row.rank || row.position, 1),
      notes: row.notes || null,
    }];
  });
  if (!rows.length && !errors.length) errors.push('No keyword records found.');
  return { rows, errors };
}

export function checkScore(checks: { status: string }[]) {
  if (!checks.length) return 0;
  const passed = checks.filter(check => check.status === 'pass').length;
  return Math.round(100 * passed / checks.length);
}

export function addressMatches(html: string, city?: string | null, postcode?: string | null) {
  const text = html.toLowerCase();
  return [city, postcode].some(value => Boolean(value?.trim() && text.includes(value.trim().toLowerCase())));
}
