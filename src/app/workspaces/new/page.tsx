'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createWorkspace } from '@/lib/actions/workspaces';
import { Building2, Loader2, Sparkles, ArrowRight } from 'lucide-react';
import { Logo } from '@/components/brand/Logo';

export default function NewWorkspacePage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setLoading(true);
    setError(null);

    try {
      const res = await createWorkspace(name.trim());
      if (!res.success || !res.workspace) {
        setError(res.error || 'Failed to create workspace');
        setLoading(false);
        return;
      }

      // Set cookie and local storage
      localStorage.setItem('nexusmark_active_workspace', res.workspace.id);
      document.cookie = `nexusmark_active_workspace=${res.workspace.id}; path=/; max-age=31536000`;

      router.push('/dashboard');
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      setLoading(false);
    }
  };

  return (
    <div className="ui-page min-h-screen bg-[#F7F9F8] dark:bg-[#0D1511] flex flex-col justify-center items-center p-4 relative overflow-hidden">

      <div className="w-full max-w-md space-y-6 relative z-10 animate-in fade-in zoom-in-95 duration-200">
        <div className="text-center">
          <div className="flex justify-center mb-4">
            <Logo size="lg" />
          </div>
          <div className="w-12 h-12 rounded-2xl bg-[#9AE635]/15 border border-[#9AE635]/30 flex items-center justify-center text-[#142E22] dark:text-[#9AE635] mx-auto mb-3 shadow-xs">
            <Building2 className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#111C16] dark:text-white">
            Create Your Workspace
          </h1>
          <p className="text-xs text-[#526058] dark:text-slate-300 mt-1 max-w-xs mx-auto">
            Every CRM contact, deal, company, and campaign belongs strictly to your isolated workspace.
          </p>
        </div>

        <div className="p-8 rounded-3xl glass-panel-opaque border border-[#9AE635]/40 shadow-xl">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 text-xs bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900 rounded-xl">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#111C16] dark:text-slate-300 mb-1">
                Workspace / Organization Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Acme Marketing, Alpha Global"
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-[#9AE635]/30 dark:border-slate-700 bg-white/80 dark:bg-slate-800 text-[#111C16] dark:text-white focus:outline-hidden focus:ring-2 focus:ring-[#142E22]"
              />
            </div>

            <div className="p-3 rounded-xl bg-[#EBF7D8]/35 dark:bg-slate-800/50 border border-[#9AE635]/25 flex items-start gap-2.5 text-[11px] text-[#526058] dark:text-slate-300">
              <Sparkles className="w-4 h-4 text-[#142E22] dark:text-[#9AE635] shrink-0 mt-0.5" />
              <span>
                You will automatically become the <strong>Owner</strong> of this workspace with full team management rights.
              </span>
            </div>

            <button
              type="submit"
              disabled={loading || !name.trim()}
              className="flex items-center justify-center gap-2 w-full py-3 text-xs font-bold rounded-xl bg-[#142E22] hover:bg-[#0E2218] text-white shadow-md shadow-[#142E22]/20 glass-button-press transition-all disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <>
                  <span>Launch Workspace</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
