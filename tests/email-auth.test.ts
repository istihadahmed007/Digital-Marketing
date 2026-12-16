import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { emailRedirect, verifyRecoveryLink } from '../src/lib/supabase/email-links';
import { GET } from '../src/app/auth/callback/route';
import { NextRequest } from 'next/server';
import { proxy } from '../src/proxy';

const identity = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(), verifyOtp: vi.fn(), setSession: vi.fn(), getUser: vi.fn(),
}));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth: identity }) }));
vi.mock('@supabase/ssr', () => ({ createServerClient: () => ({ auth: identity }) }));
const site = 'https://digi.vartualtutor.com';
const ok = { data: { session: { user: { id: 'recovered' } }, redirectType: 'recovery' }, error: null };
const verify = (suffix: string) => verifyRecoveryLink(identity, new URL(site + '/reset-password' + suffix));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://your-hostinger-domain.com');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'offline-test');
});

afterEach(() => vi.unstubAllEnvs());

describe('ERP email authentication', () => {
  it('uses the browser origin rather than a placeholder or stale deployment URL', () => {
    expect(emailRedirect(site, 'reset')).toBe(site + '/reset-password');
    expect(emailRedirect(site, 'staff')).toBe(site + '/auth/callback');
    expect(new URL(emailRedirect(site, 'portal')).searchParams.get('next')).toBe('/portal/account');
  });
  it('exchanges the one-use PKCE code exactly once', async () => {
    identity.exchangeCodeForSession.mockResolvedValue(ok);
    expect(await verify('?code=abc&sb_flow_id=flow')).toEqual({kind: 'recovery', userId: 'recovered'});
    expect(identity.exchangeCodeForSession).toHaveBeenCalledTimes(1);
    expect(identity.exchangeCodeForSession).toHaveBeenCalledWith('abc', { flowId: 'flow' });
  });
  it('distinguishes a signup landing on the Supabase fallback URL', async () => {
    identity.exchangeCodeForSession.mockResolvedValue({ data: { ...ok.data, redirectType: null }, error: null });
    expect(await verify('?code=signup')).toEqual({kind: 'signin'});
  });
  it('verifies an email template recovery hash with Supabase', async () => {
    identity.verifyOtp.mockResolvedValue(ok);
    expect((await verify('?type=recovery&token_hash=abc')).kind).toBe('recovery');
    expect(identity.verifyOtp).toHaveBeenCalledWith({type:'recovery', token_hash:'abc'});
  });
  it('rejects invalid, used or expired links even with an existing session', async () => {
    identity.exchangeCodeForSession.mockResolvedValue({ data: { session: null }, error: new Error('expired') });
    for (const suffix of ['?code=old', '#error_code=otp_expired', '?error=access_denied&code=expired', '?type=signup&token_hash=x']) {
      await expect(verify(suffix)).rejects.toThrow(/invalid/);
    }
    expect(await verify('')).toEqual({kind: 'code'});
    expect(identity.verifyOtp).not.toHaveBeenCalled();
  });
  it('keeps signed-in users on recovery pages without opening protected pages to guests', async () => {
    identity.getUser.mockResolvedValue({data:{user:{id:'signed-in'}}});
    for (const path of ['/reset-password?code=example', '/forgot-password']) {
      expect((await proxy(new NextRequest(site+path))).headers.get('location')).toBeNull();
    }
    identity.getUser.mockResolvedValue({data:{user:null}});
    expect((await proxy(new NextRequest(site+'/dashboard'))).headers.get('location')).toContain('/login?');
  });
  it('recovers a code sent to the root URL', async () => {
    const response = await proxy(new NextRequest(site + '/?code=abc'));
    expect(response.headers.get('location')).toBe(site + '/reset-password?code=abc');
  });
  it('allows only known local callback destinations', async () => {
    identity.exchangeCodeForSession.mockResolvedValue(ok);
    for (const next of ['/workspaces/new','/portal/account','//outside.invalid','https://outside.invalid']) {
      const res = await GET(new Request(site + '/auth/callback?code=test&next=' + encodeURIComponent(next)));
      expect(res.headers.get('location')).toBe(['/workspaces/new','/portal/account'].includes(next) ? next : '/dashboard');
      expect(res.headers.get('cache-control')).toBe('no-store');
    }
  });
  it('confirms a signup token hash before redirecting to the portal', async () => {
    identity.verifyOtp.mockResolvedValue(ok);
    const res = await GET(new Request(site + '/auth/callback?type=signup&token_hash=test&next=%2Fportal%2Faccount'));
    expect(identity.verifyOtp).toHaveBeenCalledWith({ token_hash: 'test', type: 'signup' });
    expect(res.headers.get('location')).toBe('/portal/account');
  });
  it('reports a failed confirmation and forwards recovery links for verification', async () => {
    const invalid = await GET(new Request(site + '/auth/callback?error=expired'));
    expect(invalid.headers.get('location')).toBe('/login?error=auth-callback-failed');
    const recovery = await GET(new Request(site + '/auth/callback?type=recovery&token_hash=test'));
    expect(recovery.headers.get('location')).toBe('/reset-password?type=recovery&token_hash=test');
  });
});

it('keeps portal callback errors on the portal without forwarding provider details', async () => {
  const callback = site + '/auth/callback?next=%2Fportal%2Faccount&';
  identity.exchangeCodeForSession.mockRejectedValueOnce(new Error('offline'));
  for (const query of ['error=access_denied', 'error_description=private&code=unused', 'code=test&sb_flow_id=flow']) {
    const response = await GET(new Request(callback + query));
    expect(response.headers.get('location')).toBe('/portal/login?error=auth-callback-failed');
  }
  expect(identity.exchangeCodeForSession).toHaveBeenCalledExactlyOnceWith('test', { flowId: 'flow' });
});
