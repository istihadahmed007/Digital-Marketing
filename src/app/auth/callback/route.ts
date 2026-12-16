import { createClient } from '@/lib/supabase/server';

// Relative Location keeps the browser on the public ERP host behind Hostinger.
function redirect(path: string) {
  return new Response(null, {
    status: 303,
    headers: { Location: path, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  });
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const code = params.get('code');
  const type = params.get('type');
  const tokenHash = params.get('token_hash');
  const next = params.get('next');
  if (type === 'recovery' || next === '/reset-password') {
    return redirect('/reset-password?' + params.toString());
  }

  const login = next === '/portal/account' ? '/portal/login' : '/login';
  const failure = login + '?error=auth-callback-failed';
  if (params.has('error') || params.has('error_code') || params.has('error_description')) return redirect(failure);
  try {
    const supabase = await createClient();
    if (!supabase) return redirect(failure);

    const flowId = params.get('sb_flow_id');
    const result = code
      ? await supabase.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined)
      : tokenHash && (type === 'signup' || type === 'email')
        ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
        : null;
    if (!result?.data.session || result.error) return redirect(failure);
  } catch {
    return redirect(failure);
  }
  if (next === '/portal/account' || next === '/workspaces/new') return redirect(next);
  return redirect('/dashboard');
}
