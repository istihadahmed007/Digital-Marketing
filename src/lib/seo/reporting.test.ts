import { campaignLink } from './campaign-link';
import { describe, expect, it } from 'vitest';
import { checkScore, addressMatches, parseKeywords, weightedAverage } from './reporting';

describe('Keyword imports', () => {
  it('reads exported headers, report comments, quoted terms and zero values', () => {
    const csv = '# NexusMark Keyword Tracking Report\n# Exported: 2026-01-01\nKeyword,Target URL,Intent,Search Volume,Difficulty,CPC,Current Rank,Provider,Last Updated\n"Tour, Dhaka",https://example.org,Commercial,0,0,0,4,CSV,Never';
    expect(parseKeywords(csv)).toMatchObject({ errors: [], rows: [{
      keyword: 'tour, dhaka', target_url: 'https://example.org', intent: 'commercial',
      search_volume: 0, difficulty: 0, cpc: 0, current_rank: 4,
    }] });
  });
  it('accepts aliases and missing metrics', () => {
    expect(parseKeywords('Query,Position,Volume\nvisa,3,N/A').rows[0])
      .toMatchObject({ keyword: 'visa', current_rank: 3, search_volume: null });
  });
  it.each(['Keyword,Rank\nvisa,0', 'Keyword,Volume\ntrip,-3', 'Wrong,Column\na,b', 'Keyword,Rank'])('rejects invalid input %s', csv => {
    expect(parseKeywords(csv).errors.length).toBeGreaterThan(0);
  });
});

it('weights position by impressions and bounce rate by sessions', () => {
  expect(weightedAverage([[1,90],[11,10]], r => r[0], r => r[1])).toBe(2);
  expect(weightedAverage([[30,1],[70,3]], r => r[0], r => r[1])).toBe(60);
  expect(weightedAverage([[90,0]], r => r[0], r => r[1])).toBe(0);
});

it('preserves query parameters and anchors while replacing UTM tags', () => {
  const input = { destination: 'https://example.org/?id=3&utm_source=old#offers', source: 'mail', medium: 'email', campaign: 'ঢাকা tour' };
  const url = new URL(campaignLink(input));
  expect(url.hash).toBe('#offers');
  expect(url.searchParams.get('id')).toBe('3');
  expect(url.searchParams.getAll('utm_source')).toEqual(['mail']);
  expect(url.searchParams.get('utm_campaign')).toBe(input.campaign);
  expect(campaignLink({ ...input, destination: 'javascript:void(0)' })).toBe('');
  expect(campaignLink({ ...input, medium: ' ' })).toBe('');
});

it('cannot award full marks while any on-page check is failing', () => {
  expect(checkScore(['pass','pass','pass','pass','fail','pass'].map(status => ({ status })))).toBe(83);
  expect(checkScore([{ status: 'warning' }])).toBe(0);
  expect(checkScore([{ status: 'pass' }])).toBe(100);
});

it('does not match an empty postal code or city', () => {
  expect(addressMatches('Dhaka', 'Sylhet', ' ')).toBe(false);
  expect(addressMatches('Dhaka', null, '')).toBe(false);
  expect(addressMatches('DHAKA', 'Dhaka', '')).toBe(true);
  expect(addressMatches('Dhaka 1207', null, '1207')).toBe(true);
});
