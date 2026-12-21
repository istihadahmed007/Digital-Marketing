'use client';
import { useState, useEffect, useRef } from 'react';
import { portalHistory } from '@/lib/actions/chat';
import type { Message } from '@/lib/automations/chat';
export function PortalChat({ version }: { version: number }) {
  const [history, set] = useState<Message[]>([]);
  const [error, fail] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const rows = await portalHistory();
        if (active) {
          set(rows);
          fail(false);
        }
      } catch {
        if (active) fail(true);
      }
    }
    void load();
    const id = setInterval(load, 8000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [version]);
  const last = history.at(-1)?.id;
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [last]);
  return (
    <div
      ref={list}
      className="max-h-80 overflow-auto space-y-3 text-sm"
      aria-label="Azraq Chat history"
    >
      {error && <p>Chat history unavailable. Please refresh later.</p>}
      {history.map((m) => (
        <div
          key={m.id}
          className={
            'max-w-[90%] rounded-xl p-3 ' +
            (m.kind === 'customer'
              ? 'ml-auto bg-emerald-900 text-white'
              : 'bg-slate-100 text-slate-900')
          }
        >
          <small>
            {m.kind === 'customer'
              ? 'You'
              : m.kind === 'assistant'
                ? 'Auto reply'
                : 'Azraq team'}{' '}
            · {new Date(m.created_at).toLocaleString()}
          </small>
          <div className="whitespace-pre-wrap break-words">{m.body}</div>
        </div>
      ))}
    </div>
  );
}
