import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseEnv } from './config';
import { emailRedirect } from './email-links';

// Read GoTrue's public provider flags at runtime so enabling Google does not
// require a new Hostinger build. Never put the Google secret in the frontend.
export async function googleEnabled(signal: AbortSignal): Promise<boolean> {
  const { url, anonKey, isConfigured } = getSupabaseEnv();
  if (!isConfigured) return false;
  try {
    const response = await fetch(new URL('/auth/v1/settings', url), {
      headers: { apikey: anonKey },
      cache: 'no-store',
      signal,
    });
    return response.ok && (await response.json()).external?.google === true;
  } catch {
    return false;
  }
}

export function startGoogle(
  auth: Pick<SupabaseClient['auth'], 'signInWithOAuth'>,
  origin: string,
  destination: 'staff' | 'portal'
) {
  return auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: emailRedirect(origin, destination),
      queryParams: { prompt: 'select_account' },
    },
  });
}
