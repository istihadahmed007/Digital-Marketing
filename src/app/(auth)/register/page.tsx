'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { emailRedirect, emailRequestError } from '@/lib/supabase/email-links';
import { GoogleSignIn } from '@/components/auth/GoogleSignIn';
import { createClient } from '@/lib/supabase/client';
import { Logo } from '@/components/brand/Logo';
import { Loader2, ArrowRight, CheckCircle2, AlertCircle } from 'lucide-react';

export default function RegisterPage() {
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [code, setCode] = useState('');

  const verifySignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const client = createClient();
      if (!client) throw new Error();
      const { data, error } = await client.auth.verifyOtp({
        email: email.trim(), token: code.trim(), type: 'signup',
      });
      if (error || !data.session) {
        setError('This confirmation code is invalid or expired. Use the latest email.');
        return;
      }
      window.location.replace('/dashboard');
    } catch {
      setError('Unable to verify your email. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }

    setLoading(true);

    const supabase = createClient();
    if (!supabase) {
      setError(
        'Supabase backend credentials are missing. Please add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to your .env.local file.'
      );
      setLoading(false);
      return;
    }

    try {
      const emailRedirectTo = emailRedirect(window.location.origin, 'staff');

      const { data, error: authError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo,
        },
      });

      if (authError) {
        setError(emailRequestError(authError));
        setLoading(false);
        return;
      }

      if (data.session) {
        // Immediate session: redirect to workspace onboarding
        router.push('/workspaces/new');
        router.refresh();
      } else {
        setPassword('');
        setConfirmPassword('');
        setSuccessMessage(
          'Open the latest confirmation link in this browser. If the email includes a numeric signup code, you can enter it here.'
        );
        setLoading(false);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'An unexpected error occurred');
      setLoading(false);
    }
  };

  return (
    <div className="ui-page min-h-screen flex flex-col justify-center items-center p-4 bg-[#F7F9F8] dark:bg-[#0D1511] text-[#111C16] dark:text-[#EDF3EF]">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <div className="flex justify-center mb-3">
            <Logo size="lg" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-[#111C16] dark:text-white">
            Create an account
          </h1>
          <p className="text-xs text-[#526058] dark:text-slate-400 mt-1">
            Get started with NexusMark Growth & CRM platform
          </p>
        </div>

        <div className="p-6 sm:p-8 rounded-3xl border border-[#9AE635]/30 glass-panel-opaque shadow-[0_20px_60px_rgba(22,122,160,0.12)]">
          {successMessage ? (
            <div className="text-center py-4 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-[#111C16] dark:text-white">
                Check Your Inbox
              </h3>
              <p className="text-xs text-[#526058] dark:text-slate-400 leading-relaxed">
                {successMessage}
              </p>
              <form onSubmit={verifySignup} className="space-y-3 text-left">
                <label className="block text-xs font-semibold">Confirmation code
                  <input className="mt-1 w-full erp-input" required inputMode="numeric" autoComplete="one-time-code"
                    pattern="[0-9]{6,10}" maxLength={10} value={code} onChange={e => setCode(e.target.value.trim())} />
                </label>
                {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
                <button type="submit" disabled={loading} className="w-full erp-btn-primary py-2.5">
                  {loading ? 'Verifying…' : 'Verify email'}
                </button>
              </form>
              <Link
                href="/login"
                className="inline-block mt-2 text-xs font-bold text-[#142E22] dark:text-[#9AE635] hover:underline"
              >
                Go to Sign In →
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <GoogleSignIn disabled={loading} />
              {error && (
                <div className="p-3 text-xs bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900 rounded-xl flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#111C16] dark:text-slate-300 mb-1">
                  Work Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="alex@company.com"
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-[#9AE635]/40 bg-white/90 dark:bg-slate-900/90 text-[#111C16] dark:text-white placeholder-[#526058]/60 focus:outline-none focus:ring-2 focus:ring-[#142E22] transition shadow-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111C16] dark:text-slate-300 mb-1">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-[#9AE635]/40 bg-white/90 dark:bg-slate-900/90 text-[#111C16] dark:text-white placeholder-[#526058]/60 focus:outline-none focus:ring-2 focus:ring-[#142E22] transition shadow-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111C16] dark:text-slate-300 mb-1">
                  Confirm Password
                </label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat your password"
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-[#9AE635]/40 bg-white/90 dark:bg-slate-900/90 text-[#111C16] dark:text-white placeholder-[#526058]/60 focus:outline-none focus:ring-2 focus:ring-[#142E22] transition shadow-xs"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex items-center justify-center gap-2 w-full py-2.5 text-xs font-bold rounded-xl bg-[#142E22] hover:bg-[#1C3D2D] text-white shadow-md shadow-[#142E22]/20 transition-all disabled:opacity-50 cursor-pointer glass-button-press"
              >
                {loading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <>
                    <span>Create Account</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </form>
          )}

          <div className="mt-4 pt-4 border-t border-[#EBF7D8] dark:border-slate-800 text-center text-xs text-[#526058] dark:text-slate-400">
            Already have an account?{' '}
            <Link
              href="/login"
              className="font-bold text-[#142E22] dark:text-[#9AE635] hover:underline"
            >
              Sign in
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
