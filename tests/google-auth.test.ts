import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { googleEnabled, startGoogle } from '../src/lib/supabase/google';
import { emailRequestError } from '../src/lib/supabase/email-links';

const site = 'https://digi.vartualtutor.com';
const signal = new AbortController().signal;

describe('Google sign-in', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'public-test-key');
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://your-hostinger-domain.com');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('exposes Google only when the public provider flag is enabled', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json({ external: { google: false } }))
      .mockResolvedValueOnce(Response.json({ external: { google: true } }));
    vi.stubGlobal('fetch', request);
    expect(await googleEnabled(signal)).toBe(false);
    expect(await googleEnabled(signal)).toBe(true);
    expect(request.mock.calls[0][0].href).toBe('https://example.supabase.co/auth/v1/settings');
    expect(request).toHaveBeenCalledWith(expect.any(URL), {
      signal, headers: { apikey: 'public-test-key' }, cache: 'no-store',
    });
  });

  it('leaves email login available on a provider settings failure', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(Response.json({ external: { google: true } }, { status: 503 })));
    expect(await googleEnabled(signal)).toBe(false);
    expect(await googleEnabled(signal)).toBe(false);
  });

  it.each(['staff', 'portal'] as const)('uses Google OAuth without sending email for %s', async destination => {
    const signInWithOAuth = vi.fn().mockResolvedValue({ data: { url: 'https://example.supabase.co/auth/v1/authorize' }, error: null });
    await startGoogle({ signInWithOAuth }, site, destination);
    expect(signInWithOAuth).toHaveBeenCalledTimes(1);
    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: {
        redirectTo: site + '/auth/callback' + (destination === 'portal' ? '?next=%2Fportal%2Faccount' : ''),
        queryParams: { prompt: 'select_account' },
      },
    });
  });

  it('explains the email quota without changing other authentication errors', () => {
    expect(emailRequestError({code: 'over_email_send_rate_limit', message: '429'})).toContain('Please wait');
    expect(emailRequestError({message: 'Email rate limit exceeded'})).toContain('Please wait');
    expect(emailRequestError({message: 'Invalid email'})).toBe('Invalid email');
  });
});
