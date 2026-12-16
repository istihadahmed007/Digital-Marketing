'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { googleEnabled, startGoogle } from '@/lib/supabase/google';

export function GoogleSignIn({ disabled, destination = 'staff' }: {
  disabled: boolean;
  destination?: 'staff' | 'portal';
}) {
  const [enabled, setEnabled] = useState<boolean | null>(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    googleEnabled(AbortSignal.any([controller.signal, AbortSignal.timeout(10000)])).then(available => {
      if (!controller.signal.aborted) setEnabled(available);
    });
    // A cancelled account chooser can restore the previous page from bfcache.
    function restore() { setBusy(false); }
    window.addEventListener('pageshow', restore);
    return () => {
      controller.abort();
      window.removeEventListener('pageshow', restore);
    };
  }, [attempt]);

  async function signIn() {
    if (busy || disabled) return;
    setBusy(true);
    setFailed(false);
    try {
      const client = createClient();
      if (!client) throw new Error();
      const { data, error } = await startGoogle(client.auth, window.location.origin, destination);
      if (error || !data.url) throw new Error();
    } catch {
      setBusy(false);
      setFailed(true);
    }
  }

  if (enabled === null) {
    return (
      <p role="status" className="text-sm text-slate-600 dark:text-slate-300">
        Could not check Google sign-in.{' '}
        <button type="button" className="underline" onClick={() => {
          setEnabled(false);
          setAttempt(value => value + 1);
        }}>Try again</button> or use email below.
      </p>
    );
  }
  if (!enabled) return null;
  return (
    <div className="space-y-3">
      <button type="button" onClick={signIn} disabled={disabled || busy}
        className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 shadow-xs hover:bg-slate-50 disabled:opacity-60">
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : (
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.09-1.92 3.27-4.75 3.27-8.09Z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.29-2.66l-3.57-2.76c-.98.66-2.23 1.05-3.72 1.05-2.86 0-5.29-1.93-6.16-4.53H2.15v2.84A11 11 0 0 0 12 23Z" />
            <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.15a11 11 0 0 0 0 9.88Z" />
            <path fill="#EA4335" d="M12 5.37c1.62 0 3.06.56 4.2 1.64l3.15-3.15A10.55 10.55 0 0 0 12 1a11 11 0 0 0-9.85 6.06L5.84 9.9C6.71 7.3 9.14 5.37 12 5.37Z" />
          </svg>
        )}
        {busy ? 'Connecting to Google…' : 'Continue with Google'}
      </button>
      {failed && <p role="alert" className="text-xs text-rose-600">Could not start Google sign-in. Try again or use email.</p>}
      <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
        <hr className="grow opacity-30" />or use email<hr className="grow opacity-30" />
      </div>
    </div>
  );
}
