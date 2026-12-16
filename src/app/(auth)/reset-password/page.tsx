'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { invalidLink, verifyRecoveryLink } from '@/lib/supabase/email-links';
import { createClient } from '@/lib/supabase/client';
import { Logo } from '@/components/brand/Logo';
import { Loader2, ArrowRight, CheckCircle2, AlertCircle } from 'lucide-react';

export default function ResetPasswordPage() {
  const started = useRef(false);
  const [checking, setChecking] = useState(true);
  const [verifiedId, setVerifiedId] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const url = new URL(window.location.href);
    // Remove credentials before constructing the browser client. Otherwise
    // auto-detection and our handler can both consume the one-use PKCE code.
    window.history.replaceState(window.history.state, '', '/reset-password');
    const supabase = createClient();
    const verification = supabase
      ? verifyRecoveryLink(supabase.auth, url)
      : Promise.reject(new Error('Authentication is not configured.'));
    verification
      .then(result => {
        if (result.kind === 'signin') window.location.replace('/dashboard');
        if (result.kind === 'recovery') setVerifiedId(result.userId);
      })
      .catch(() => setError(supabase ? invalidLink : 'Authentication is not configured.'))
      .finally(() => setChecking(false));
  }, []);

  const verifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const client = createClient();
      if (!client) throw new Error('Authentication is not configured.');
      const { data, error } = await client.auth.verifyOtp({
        email: email.trim(), token: otp.trim(), type: 'recovery',
      });
      if (error || !data.session) {
        setError('The code is invalid or expired. Use the latest email or request a new one.');
        return;
      }
      setOtp('');
      setVerifiedId(data.session.user.id);
    } catch {
      setError('Unable to verify the recovery code. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!verifiedId || loading) return;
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
      setError('Supabase is not configured.');
      setLoading(false);
      return;
    }

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || user.id !== verifiedId) {
        setVerifiedId(null);
        setError('Your session changed. Please request a new reset link.');
        setLoading(false);
        return;
      }
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });

      if (updateError) {
        setError(updateError.message);
        setLoading(false);
        return;
      }

      setPassword('');
      setConfirmPassword('');
      setSuccess(true);
      setTimeout(() => {
        window.location.replace('/dashboard');
      }, 2000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'An error occurred');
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
            {verifiedId ? 'Set New Password' : 'Verify password reset'}
          </h1>
          <p className="text-xs text-[#526058] dark:text-slate-400 mt-1">
            {verifiedId ? 'Choose a new secure password for your account' : 'Use the latest reset email for your account.'}
          </p>
        </div>

        <div className="p-6 sm:p-8 rounded-3xl border border-[#9AE635]/30 glass-panel-opaque shadow-[0_20px_60px_rgba(22,122,160,0.12)]">
          {checking ? (
            <p role="status" className="text-center text-sm">Checking your link…</p>
          ) : !verifiedId ? (
            <div className="space-y-4 text-sm">
              {error && <p role="alert" className="text-rose-600">{error}</p>}
              <p className="text-xs">Open the email link in this browser. If you received a numeric recovery code instead, enter it below.</p>
              <form onSubmit={verifyCode} className="space-y-3">
                <label className="block text-xs font-semibold">Email Address
                  <input className="mt-1 w-full erp-input" required type="email" autoComplete="email"
                    value={email} onChange={e => setEmail(e.target.value)} />
                </label>
                <label className="block text-xs font-semibold">Recovery code
                  <input className="mt-1 w-full erp-input" required inputMode="numeric" autoComplete="one-time-code"
                    pattern="[0-9]{6,10}" maxLength={10} value={otp} onChange={e => setOtp(e.target.value.trim())} />
                </label>
                <button type="submit" disabled={loading} className="w-full erp-btn-primary py-2.5">
                  {loading ? 'Verifying…' : 'Verify code'}
                </button>
              </form>
              <Link href="/forgot-password" className="block text-center text-xs underline">Request a new reset email</Link>
            </div>
          ) : success ? (
            <div className="text-center py-4 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-[#111C16] dark:text-white">
                Password Updated!
              </h3>
              <p className="text-xs text-[#526058] dark:text-slate-400">
                Redirecting to your dashboard...
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="p-3 text-xs bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900 rounded-xl flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#111C16] dark:text-slate-300 mb-1">
                  New Password
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-[#9AE635]/40 bg-white/90 dark:bg-slate-900/90 text-[#111C16] dark:text-white placeholder-[#526058]/60 focus:outline-none focus:ring-2 focus:ring-[#142E22] transition shadow-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111C16] dark:text-slate-300 mb-1">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm password"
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
                    <span>Update Password</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
