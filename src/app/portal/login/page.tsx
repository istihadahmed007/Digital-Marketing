'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { emailRedirect, emailRequestError } from '@/lib/supabase/email-links';
import { GoogleSignIn } from '@/components/auth/GoogleSignIn';
import { createClient } from '@/lib/supabase/client';
import { Lock, Mail, Loader2, AlertCircle, CheckCircle2, ArrowRight } from 'lucide-react';

export default function CustomerPortalLoginPage() {
  return <React.Suspense><PortalLoginForm /></React.Suspense>;
}

function PortalLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    searchParams.get('error') === 'auth-callback-failed'
      ? 'Portal sign-in did not finish. Try again in the same browser.'
      : null
  );
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!email.trim() || !password.trim()) {
      setError('Email and password are required.');
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setError('Authentication service is not configured in environment variables yet.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signin') {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });
        if (signInErr) {
          setError(signInErr.message);
        } else {
          router.push('/portal/account');
          router.refresh();
        }
      } else {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: { emailRedirectTo: emailRedirect(window.location.origin, 'portal') },
        });
        if (signUpErr) {
          setError(emailRequestError(signUpErr));
        } else if (data.session) {
          router.replace('/portal/account');
          router.refresh();
        } else {
          setSuccessMsg(
            'Customer portal account created! Please verify your email if prompted, or sign in directly using the same email address used on your Azraq Trips booking or enquiry.'
          );
          setMode('signin');
        }
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-6">
      <div className="glass-panel-opaque p-7 space-y-5">
        <div className="space-y-1 text-center">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            {mode === 'signin' ? 'Traveller Portal Sign In' : 'Create Traveller Portal Login'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Use the email address associated with your Azraq Trips enquiry, quotation, or booking.
          </p>
        </div>

        <GoogleSignIn disabled={loading} destination="portal" />

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleAuth} className="space-y-4">
          <div>
            <label htmlFor="portal-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
              Email Address <span className="text-rose-600">*</span>
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                id="portal-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="traveller@example.com"
                className="w-full pl-9 pr-3 py-2.5 text-xs erp-input"
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="portal-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
              Password <span className="text-rose-600">*</span>
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                id="portal-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                minLength={6}
                className="w-full pl-9 pr-3 py-2.5 text-xs erp-input"
                required
              />
            </div>
          </div>

          <button
            id="portal-auth-submit"
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 text-xs rounded-xl erp-btn-primary flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
            <span>{mode === 'signin' ? 'Sign In to My Trips' : 'Register Customer Account'}</span>
          </button>
        </form>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-2 text-center text-xs text-slate-500">
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'signin' ? 'signup' : 'signin');
              setError(null);
            }}
            className="text-[#2E5A14] dark:text-[#9AE635] font-semibold hover:underline cursor-pointer"
          >
            {mode === 'signin'
              ? 'First time checking your trip? Create portal password'
              : 'Already have a portal password? Sign in'}
          </button>

          {mode === 'signin' && <Link href="/forgot-password" className="hover:underline">Forgot password?</Link>}
          <Link href="/portal/enquiry" className="hover:text-slate-800">
            Don&apos;t have a booking yet? Submit a travel enquiry →
          </Link>
        </div>
      </div>
    </div>
  );
}
