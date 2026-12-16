import type { SupabaseClient } from '@supabase/supabase-js';

// Build links on the origin that holds the PKCE verifier cookie, even when
// NEXT_PUBLIC_SITE_URL is still the hosting provider's example value.
export function emailRedirect(origin: string, destination: 'reset' | 'staff' | 'portal') {
  const path = destination === 'reset' ? '/reset-password' : '/auth/callback';
  const url = new URL(path, origin);
  if (destination === 'portal') url.searchParams.set('next', '/portal/account');
  return url.href;
}

export function emailRequestError(error: { code?: string; message: string }) {
  if (error.code === 'over_email_send_rate_limit' || /email rate limit exceeded/i.test(error.message)) {
    return 'Email limit reached. Please wait before requesting another email. If you already have a password, sign in instead.';
  }
  return error.message;
}

type Auth = Pick<SupabaseClient['auth'], 'exchangeCodeForSession' | 'verifyOtp' | 'setSession'>;
export const invalidLink = 'This link is invalid, expired or already used. Request a new link and open it in the browser where you requested it.';

// Never fall back to an unrelated signed-in account when the link is invalid.
export async function verifyRecoveryLink(auth: Auth, url: URL) {
  const query = url.searchParams;
  const hash = new URLSearchParams(url.hash.slice(1));
  if ([query, hash].some(p => p.has('error') || p.has('error_code') || p.has('error_description'))) {
    throw new Error(invalidLink);
  }
  const code = query.get('code');
  const tokenHash = query.get('token_hash');
  const access = hash.get('access_token');
  const refresh = hash.get('refresh_token');
  if (code) {
    const flowId = query.get('sb_flow_id');
    const { data, error } = await auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
    if (error || !data.session) throw new Error(invalidLink);
    // Supabase sometimes falls back to the configured Site URL for both flows.
    // Its PKCE verifier records whether this was a recovery or a signup.
    if (!('redirectType' in data) || data.redirectType !== 'recovery') {
      return { kind: 'signin' } as const;
    }
    return { kind: 'recovery', userId: data.session.user.id } as const;
  }
  if (tokenHash && query.get('type') === 'recovery') {
    const { data, error } = await auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' });
    if (error || !data.session) throw new Error(invalidLink);
    return { kind: 'recovery', userId: data.session.user.id } as const;
  }
  if (access && refresh && hash.get('type') === 'recovery') {
    const { data, error } = await auth.setSession({ access_token: access, refresh_token: refresh });
    if (error || !data.session) throw new Error(invalidLink);
    return { kind: 'recovery', userId: data.session.user.id } as const;
  }
  if (tokenHash || access || refresh) throw new Error(invalidLink);
  return { kind: 'code' } as const;
}
