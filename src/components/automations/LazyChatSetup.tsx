'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, ChevronDown, Copy, KeyRound, MessagesSquare, Plus } from 'lucide-react';
import { createWorkflow, getLazyChatToken } from '@/lib/actions/automations';
import { lazyChatGraph, sampleChat } from '@/lib/automations/lazychat';
import type { AutomationWorkflow } from '@/lib/types/crm';

type Props = { workspaceId: string; workflow?: AutomationWorkflow; builder?: boolean };

export function LazyChatSetup({ workspaceId, workflow, builder = false }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [origin, setOrigin] = useState('');
  const endpoint = workflow?.webhook_slug && origin
    ? origin + '/api/automations/webhook/' + workflow.webhook_slug : '';
  const example = JSON.stringify(sampleChat, null, 2);
  const action = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold cursor-pointer disabled:opacity-50';

  async function start() {
    if (workflow) return router.push('/automations/' + workflow.id);
    setBusy(true);
    setNotice('');
    try {
      const result = await createWorkflow(workspaceId, {
        name: 'LazyChat follow-up',
        description: 'Create a priority task for each new inbox message.',
        trigger_type: 'webhook_incoming',
        graph: lazyChatGraph,
      });
      if (!result.success || !result.workflow) throw new Error();
      router.push('/automations/' + result.workflow.id);
    } catch {
      setNotice('Could not create the draft. Check your workspace permissions and try again.');
      setBusy(false);
    }
  }

  async function copy(label: string, value?: string) {
    if (!workflow) return;
    setNotice('');
    setBusy(true);
    try {
      const text = value ?? await getLazyChatToken(workspaceId, workflow.id);
      if (!text) throw new Error();
      await navigator.clipboard.writeText(text);
      setNotice(label + ' copied.');
    } catch {
      setNotice('Copy failed. Check clipboard access. Copying the token also requires publishing permission.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="LazyChat integration" className={builder
      ? 'shrink-0 max-h-[48vh] overflow-auto border-b border-emerald-900/15 bg-white px-4 dark:bg-slate-950'
      : 'mb-5 rounded-2xl border border-emerald-900/15 bg-white p-5 shadow-sm dark:border-white/15 dark:bg-slate-950'}>
      {!builder ? (
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-4">
          <div className="grid size-12 place-items-center rounded-2xl bg-[#142E22] text-[#C3F986]">
            <MessagesSquare aria-hidden />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="whitespace-nowrap font-bold">LazyChat</h2>
              <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-900">{workflow ? 'Flow · ' + workflow.status : 'Incoming webhook'}</span>
            </div>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Create a priority task for each incoming message, due today.</p>
          </div>
          <button type="button" className={action + ' col-span-2 md:col-span-1 bg-[#142E22] text-white hover:bg-[#26533e]'} disabled={busy} onClick={start}>
            {workflow ? <ArrowUpRight size={16} /> : <Plus size={16} />}
            {workflow ? 'Open flow' : busy ? 'Creating…' : 'Set up LazyChat'}
          </button>
        </div>
      ) : (
        <details className="group py-2" onToggle={() => setOrigin(window.location.origin)}>
          <summary className="flex min-h-10 cursor-pointer items-center gap-2 text-sm font-semibold">
            <MessagesSquare size={18} /> LazyChat setup
            <ChevronDown size={16} className="ml-auto group-open:rotate-180" />
          </summary>
          <div className="grid gap-5 pb-3 text-sm md:grid-cols-2">
            <div className="min-w-0 space-y-3">
              <p>Run a test with sample data, then publish. Configure LazyChat or a relay to POST JSON to this URL.</p>
              <code className="block break-all rounded-lg bg-slate-100 p-3 text-xs text-slate-900">{endpoint || 'Endpoint unavailable'}</code>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={!endpoint || busy} className={action + ' bg-[#142E22] text-white'} onClick={() => copy('URL', endpoint)}><Copy size={14} />Copy URL</button>
                <button type="button" disabled={!endpoint || busy} className={action + ' border'} onClick={() => copy('Token')}><KeyRound size={14} />Copy token</button>
              </div>
              <p>Send the token in the <code>x-nexus-token</code> header. Keep it private. Use a public HTTPS address.</p>
              <a className="inline-flex items-center gap-1 underline" href="https://platform.lazychat.io/" target="_blank" rel="noopener noreferrer">Open LazyChat <ArrowUpRight size={14} /></a>
            </div>
            <div className="min-w-0">
              <div className="flex items-center justify-between"><strong>Message format</strong>
                <button type="button" disabled={busy} className={action} onClick={() => copy('Example', example)}><Copy size={14} />Copy JSON</button>
              </div>
              <pre className="overflow-auto rounded-xl bg-slate-950 p-3 text-xs leading-5 text-emerald-100">{example}</pre>
              <p className="mt-2">Map event_id, conversation_id and message. Reuse the event ID on retries. Name and channel are optional. Check Executions after sending a test.</p>
            </div>
          </div>
        </details>
      )}
      {notice && <p role="status" className="py-2 text-sm">{notice}</p>}
    </section>
  );
}
