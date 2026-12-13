'use client';

import React, { useState } from 'react';
import {
  X,
  Send,
  Loader2,
  Copy,
  Check,
  Bot,
  ShieldAlert,
  CheckCircle2,
} from 'lucide-react';
import type { ProposedSensitiveAction } from '@/lib/ai/erp-assistant';

interface AiAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  workspaceId?: string;
}

export function AiAssistantModal({
  isOpen,
  onClose,
  workspaceId,
}: AiAssistantModalProps) {
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<ProposedSensitiveAction | null>(null);
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const businessQuestions = [
    'Which customers need follow-up?',
    'Which bookings are pending?',
    'Which invoices are overdue?',
    'How many enquiries arrived this month?',
    'Which employees have pending tasks?',
    "What are this month's sales?",
    'Which visa applications require documents?',
    'Draft a customer travel follow-up email',
  ];

  const handleAsk = async (
    userPrompt: string,
    confirmation?: { action: ProposedSensitiveAction; confirmed: boolean }
  ) => {
    if (!userPrompt.trim() && !confirmation) return;
    setLoading(true);
    if (!confirmation) setPendingAction(null);

    try {
      const res = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          prompt: userPrompt,
          proposedAction: confirmation?.action,
          confirmed: confirmation?.confirmed,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setResponse(data.error || 'Unable to query business data.');
      } else {
        setResponse(data.reply);
        setPendingAction(
          data.requiresConfirmation && data.proposedAction ? data.proposedAction : null
        );
      }
    } catch {
      setResponse('Unable to reach the ERP Business Assistant endpoint.');
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = () => {
    if (!response) return;
    navigator.clipboard.writeText(response);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-xs">
      <div className="w-full max-w-xl glass-panel-opaque overflow-hidden flex flex-col max-h-[86vh]">
        {/* Header */}
        <div className="p-4 px-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Azraq Trips AI Business Assistant
              </h3>
              <p className="text-[11px] text-slate-500">
                Grounded strictly in your authorized live ERP database — never invents data
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 cursor-pointer"
            aria-label="Close AI Assistant"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          <div>
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
              Ask About Live Business Operations
            </p>
            <div className="flex flex-wrap gap-1.5">
              {businessQuestions.map((q) => (
                <button
                  key={q}
                  onClick={() => {
                    setPrompt(q);
                    handleAsk(q);
                  }}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-medium bg-blue-50/70 dark:bg-slate-800 border border-blue-100 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500 hover:text-blue-700 transition text-left cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {loading && (
            <div className="p-5 rounded-2xl bg-blue-50/60 dark:bg-slate-800/50 border border-blue-100 flex items-center justify-center gap-2 text-xs text-blue-700 font-semibold">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Querying authorized workspace records...</span>
            </div>
          )}

          {response && !loading && (
            <div className="relative p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
              <button
                onClick={copyToClipboard}
                className="absolute top-3 right-3 p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 transition cursor-pointer"
                title="Copy response"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
              {response}
            </div>
          )}

          {/* Explicit Confirmation Gate for Sensitive Actions */}
          {pendingAction && !loading && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-3 text-xs text-amber-950">
              <div className="flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Explicit Authorization Required</p>
                  <p className="text-amber-800 mt-0.5">{pendingAction.summary}</p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  onClick={() => {
                    setPendingAction(null);
                    setResponse('Sensitive operation cancelled.');
                  }}
                  className="px-3 py-1.5 rounded-lg erp-btn-secondary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={() =>
                    handleAsk(prompt, { action: pendingAction, confirmed: true })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg erp-btn-primary cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Confirm &amp; Execute</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Input */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAsk(prompt);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ask about overdue invoices, pending bookings, follow-ups, or draft an email..."
              className="flex-1 px-3.5 py-2.5 text-xs erp-input"
            />
            <button
              type="submit"
              disabled={loading || !prompt.trim()}
              className="p-2.5 rounded-xl erp-btn-primary disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
