export function campaignLink(values: Record<string, string>) {
  if (['destination', 'source', 'medium', 'campaign'].some(key => !values[key]?.trim())) return '';
  try {
    const url = new URL(values.destination);
    if (!['https:', 'http:'].includes(url.protocol)) return '';
    if (url.username || url.password) return '';
    for (const key of ['source', 'medium', 'campaign']) {
      url.searchParams.set('utm_' + key, values[key].trim());
    }
    return url.href;
  } catch {
    return '';
  }
}

