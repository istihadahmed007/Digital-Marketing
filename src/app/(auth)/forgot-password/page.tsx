'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { emailRedirect, emailRequestError } from '@/lib/supabase/email-links';
import { GoogleSignIn } from '@/components/auth/GoogleSignIn';
import { createClient } from '@/lib/supabase/client';
import { Logo } from '@/components/brand/Logo';
import { Loader2, ArrowLeft, Send, CheckCircle2, AlertCircle } from 'lucide-react';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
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
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        {
          redirectTo: emailRedirect(window.location.origin, 'reset'),
        }
      );

      if (resetError) {
        setError(emailRequestError(resetError));
        setLoading(false);
        return;
      }

      setSent(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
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
            Reset Password
          </h1>
          <p className="text-xs text-[#526058] dark:text-slate-400 mt-1">
            Enter your email to receive password reset instructions
          </p>
        </div>

        <div className="p-6 sm:p-8 rounded-3xl border border-[#9AE635]/30 glass-panel-opaque shadow-[0_20px_60px_rgba(22,122,160,0.12)]">
          {sent ? (
            <div className="text-center py-4 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-[#111C16] dark:text-white">
                Check Your Email
              </h3>
              <p className="text-xs text-[#526058] dark:text-slate-400 leading-relaxed">
                Check the latest email sent to <strong className="text-[#111C16] dark:text-white">{email}</strong>. Open the link in this browser, or enter the recovery code if your email contains one.
              </p>
              <Link
                href="/reset-password"
                className="inline-block mt-2 text-xs font-bold text-[#142E22] dark:text-[#9AE635] hover:underline"
              >
                Enter recovery code
              </Link>
              <button type="button" onClick={() => setSent(false)} className="block mx-auto text-xs underline">
                Request a new email
              </button>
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
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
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
                    <span>Send Reset Link</span>
                    <Send className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </form>
          )}

          <div className="mt-4 pt-4 border-t border-[#EBF7D8] dark:border-slate-800 text-center">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#526058] dark:text-slate-400 hover:text-[#111C16] dark:hover:text-white"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Sign In</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
