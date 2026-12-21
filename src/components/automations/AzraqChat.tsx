'use client';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  MessagesSquare,
  Sparkles,
  Send,
  Search,
  ArrowLeft,
  Flag,
  Check,
  RefreshCw,
  Plus,
  Trash2,
  Inbox as Tray,
  BookOpen,
  ChartColumn,
  Cable,
  UserRoundCheck,
  NotebookPen,
  CircleCheck,
  LockKeyhole,
} from 'lucide-react';
import { useActiveWorkspaceId } from '@/components/dashboard/ActiveWorkspace';
import {
  inbox,
  chatHistory,
  manageChat,
  saveTraining,
} from '@/lib/actions/chat';
import {
  channels,
  planReply,
  type Inbox,
  type Message,
  type Thread,
  type Settings,
} from '@/lib/automations/chat';
import './chat.css';

const tabs = [
  ['Inbox', Tray],
  ['AI trainer', BookOpen],
  ['Channels', Cable],
  ['Reports', ChartColumn],
] as const;
const time = (value: string) =>
  new Date(value).toLocaleString('en-GB', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
function Avatar({ name }: { name: string }) {
  return (
    <span className="azc-avatar">
      {name
        .split(' ')
        .slice(0, 2)
        .map((s) => s[0])
        .join('')
        .toUpperCase()}
    </span>
  );
}

export default function AzraqChat() {
  const ws = useActiveWorkspaceId();
  const [data, set] = useState<Inbox>();
  const [failed, fail] = useState(false);
  const [tab, change] = useState('Inbox');
  const [selected, select] = useState('');
  const [filter, filterBy] = useState('All');
  const [query, search] = useState('');
  const [channel, choose] = useState('All');
  const [tick, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const result = await inbox(ws);
        if (active) {
          set(result);
          fail(false);
        }
      } catch {
        if (active) fail(true);
      }
    };
    void load();
    const timer = setInterval(load, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [ws, tick]);
  const rows = data?.threads || [];
  const list = rows.filter(
    (t) =>
      (filter === 'All' ||
        (filter === 'Mine'
          ? t.owner_id === data?.user
          : filter === 'Priority'
            ? t.priority
            : t.status === filter.toLowerCase())) &&
      (channel === 'All' || channel === t.channel) &&
      [t.name, t.preview]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
  );
  const current =
    rows.find((t) => t.id === selected) || (!selected ? list[0] : undefined);
  const reload = () => refresh((x) => x + 1);
  return (
    <div className="azc">
      <div className="azc-head">
        <div className="azc-brand">
          <span>
            <MessagesSquare size={23} />
          </span>
          <div>
            <h1>Azraq Chat</h1>
            <small>Customer conversations</small>
          </div>
        </div>
        <nav>
          {tabs.map(([label, Icon]) => (
            <button
              key={label}
              aria-pressed={tab === label}
              onClick={() => change(label)}
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
        </nav>
        <button aria-label="Refresh inbox" onClick={reload}>
          <RefreshCw size={17} />
        </button>
      </div>
      {failed && (
        <p className="azc-error" role="alert">
          Inbox unavailable. Check your workspace access, Supabase service
          configuration and chat migration.{' '}
          <button onClick={reload}>Retry</button>
        </p>
      )}
      {!data && !failed && <p>Loading conversations…</p>}
      {data && tab === 'Inbox' && (
        <div
          className={'azc-frame ' + (selected && current ? 'azc-selected' : '')}
        >
          <aside>
            <div className="azc-search">
              <Search size={16} />
              <input
                aria-label="Search conversations"
                placeholder="Search conversations"
                value={query}
                onChange={(e) => {
                  search(e.target.value);
                  select('');
                }}
              />
            </div>
            <div className="azc-filters">
              {[
                ['All', 'Open', 'Waiting', 'Priority', 'Mine', 'Resolved'],
                ['All', ...channels],
              ].map((opts, i) => (
                <select
                  key={i}
                  aria-label={i ? 'Channel' : 'Status'}
                  value={i ? channel : filter}
                  onChange={(e) => {
                    (i ? choose : filterBy)(e.target.value);
                    select('');
                  }}
                >
                  {opts.map((o) => (
                    <option key={o} value={o}>
                      {o === 'All' ? (i ? 'All channels' : 'All chats') : o}
                    </option>
                  ))}
                </select>
              ))}
            </div>
            <div className="azc-scroll">
              {list.map((t) => (
                <button
                  className="azc-row"
                  aria-pressed={t.id === current?.id}
                  key={t.id}
                  onClick={() => select(t.id)}
                >
                  <Avatar name={t.name} />
                  <span>
                    <strong>{t.name}</strong>
                    <small>{t.preview}</small>
                    <small>
                      {t.channel} · {time(t.updated_at)}
                    </small>
                  </span>
                  {t.priority ? (
                    <Flag size={14} color="#bf601a" />
                  ) : t.status === 'open' ? (
                    <i />
                  ) : null}
                </button>
              ))}
              {!list.length && (
                <p className="azc-muted">
                  {rows.length
                    ? 'No matching chats.'
                    : 'No messages yet. Customers can start a chat in their portal.'}
                </p>
              )}
            </div>
          </aside>
          {current ? (
            <Conversation
              key={current.id}
              thread={current}
              data={data}
              back={() => select('')}
              refresh={reload}
            />
          ) : (
            <div className="azc-empty">
              <MessagesSquare size={36} />
              <h2>Your shared inbox</h2>
              <p>Reply to portal messages or configure your social accounts.</p>
              <button
                className="azc-primary"
                onClick={() => change('Channels')}
              >
                View channels
              </button>
            </div>
          )}
        </div>
      )}
      {data && tab === 'AI trainer' && <Trainer data={data} refresh={reload} />}
      {data && tab === 'Channels' && (
        <section className="azc-panel">
          <h2>Messaging channels</h2>
          <p>
            Configuration status only. Confirm delivery with a test
            conversation.
          </p>
          {channels.map((c) => (
            <div className="azc-rule" key={c}>
              <strong>{c}</strong>
              <span>
                {data.configured.includes(c) ? 'Configured' : 'Setup required'}
              </span>
            </div>
          ))}
          <p>
            Customers can use Contact Us in the{' '}
            <Link href="/portal/account">customer portal</Link>. For Meta,
            subscribe to messages on your verified business accounts and set the
            server credentials. Callback URL
          </p>
          <code>
            {typeof window === 'undefined' ? '' : window.location.origin}
            /api/chat/meta
          </code>
          <h2>Workflow automation</h2>
          <p>
            Choose “Azraq Chat message” as the trigger in a{' '}
            <Link href="/automations">visual workflow</Link> to route new
            conversations, create tasks or alert the team.
          </p>
        </section>
      )}
      {data && tab === 'Reports' && (
        <section className="azc-panel">
          <h2>Inbox reports</h2>
          <p>Latest {rows.length} conversations · up to 200 per workspace</p>
          {['Open', 'Waiting', 'Resolved', 'Priority', ...channels].map(
            (label) => {
              const count = rows.filter((t) =>
                label === 'Priority'
                  ? t.priority
                  : t.status === label.toLowerCase() || t.channel === label,
              ).length;
              return (
                <div className="azc-rule" key={label}>
                  <strong>{label}</strong>
                  <progress max={rows.length || 1} value={count} />
                  <b>{count}</b>
                </div>
              );
            },
          )}
        </section>
      )}
    </div>
  );
}

function Conversation({
  thread: t,
  data,
  back,
  refresh,
}: {
  thread: Thread;
  data: Inbox;
  back: () => void;
  refresh: () => void;
}) {
  const ws = useActiveWorkspaceId();
  const [messages, set] = useState<Message[]>([]);
  const [text, write] = useState('');
  const [lead, leadForm] = useState(false);
  const [note, privateMode] = useState(false);
  const [busy, lock] = useState(false);
  const [feedback, tell] = useState('');
  const [tick, bump] = useState(0);
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const history = await chatHistory(ws, t.id);
        if (active) set(history);
      } catch {
        if (active) tell('Could not refresh messages.');
      }
    };
    void load();
    const timer = setInterval(load, 6000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [ws, t.id, tick, t.updated_at]);
  const last = messages.at(-1)?.id;
  useEffect(() => {
    if (bottom.current) bottom.current.scrollTop = bottom.current.scrollHeight;
  }, [last]);
  async function run(op: Parameters<typeof manageChat>[2], value = '') {
    if (busy) return;
    lock(true);
    tell('');
    try {
      const result = await manageChat(ws, t.id, op, value);
      if (op === 'draft') {
        write(result);
        privateMode(false);
      }
      if (op === 'reply' || op === 'note') write('');
      if (op === 'lead') {
        leadForm(false);
        tell('Lead created. Marketing consent is pending.');
      }
      if (op === 'task') tell('Follow-up created in Tasks.');
      bump((n) => n + 1);
      refresh();
    } catch {
      tell(
        op === 'reply'
          ? 'Delivery unconfirmed. Check the channel and 24-hour window before retrying.'
          : 'Action failed. Check permissions and configuration.',
      );
    } finally {
      lock(false);
    }
  }
  return (
    <div className="azc-room">
      <div className="azc-person">
        <button className="azc-back" onClick={back} aria-label="Back to list">
          <ArrowLeft size={16} />
        </button>
        <Avatar name={t.name} />
        <div>
          <strong>{t.name}</strong>
          <small>
            {t.channel} · {t.status}
          </small>
        </div>
        <button
          disabled={busy}
          aria-label="Toggle priority"
          aria-pressed={t.priority}
          onClick={() => run('priority')}
        >
          <Flag size={17} />
        </button>
        <button
          disabled={busy}
          onClick={() => run(t.status === 'resolved' ? 'open' : 'resolved')}
        >
          <Check size={16} />
          {t.status === 'resolved' ? 'Reopen' : 'Resolve'}
        </button>
      </div>
      <div className="azc-tools">
        <select
          disabled={busy}
          aria-label="Assigned teammate"
          value={t.owner_id || ''}
          onChange={(e) => run('owner', e.target.value)}
        >
          <option value="">Unassigned</option>
          {data.team.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <button
          disabled={busy}
          aria-pressed={t.human}
          onClick={() => run('human')}
        >
          <UserRoundCheck size={15} />
          {t.human ? 'Human only' : 'Take over'}
        </button>
        <button disabled={busy} onClick={() => run('task')}>
          <Plus size={15} />
          Task
        </button>
        {t.contact_id ? (
          <Link href={'/customers/' + t.contact_id}>CRM profile ↗</Link>
        ) : (
          <button disabled={busy} onClick={() => leadForm(!lead)}>
            Add lead
          </button>
        )}
      </div>
      {lead && (
        <form
          className="azc-tools"
          onSubmit={(e) => {
            e.preventDefault();
            void run(
              'lead',
              String(new FormData(e.currentTarget).get('email')),
            );
          }}
        >
          <input
            type="email"
            required
            name="email"
            placeholder="Customer email"
            aria-label="Customer email"
          />
          <button disabled={busy}>Create lead</button>
        </form>
      )}
      <div className="azc-history" ref={bottom}>
        {messages.map((m) => (
          <div className={'azc-msg azc-' + m.kind} key={m.id}>
            <small>
              {
                {
                  agent: 'Team',
                  customer: t.name,
                  assistant: 'Auto reply',
                  note: 'Private note',
                }[m.kind]
              }{' '}
              · {time(m.created_at)}
            </small>
            <p>{m.body}</p>
          </div>
        ))}
      </div>
      <form
        className="azc-compose"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) void run(note ? 'note' : 'reply', text);
        }}
      >
        <div className="azc-tools">
          <button
            type="button"
            disabled={busy || !!text}
            aria-pressed={!note}
            onClick={() => privateMode(false)}
          >
            Reply
          </button>
          <button
            type="button"
            disabled={busy || !!text}
            aria-pressed={note}
            onClick={() => privateMode(true)}
          >
            <NotebookPen size={14} />
            Private note
          </button>
          {data.ai && !note && (
            <button
              type="button"
              title="Send recent public messages and training to the AI provider for a draft"
              disabled={busy || !!text}
              onClick={() => run('draft')}
            >
              <Sparkles size={14} />
              AI draft
            </button>
          )}
          {!!data.settings.rules.length && (
            <select
              disabled={busy}
              aria-label="Saved replies"
              value=""
              onChange={(e) => write(e.target.value)}
            >
              <option value="">Saved replies</option>
              {data.settings.rules.map((r, i) => (
                <option key={i} value={r.reply}>
                  {r.keyword}
                </option>
              ))}
            </select>
          )}
        </div>
        <textarea
          disabled={busy}
          maxLength={2000}
          value={text}
          onChange={(e) => write(e.target.value)}
          aria-label="Message"
          placeholder={
            note ? 'Write a note visible only to staff…' : 'Write a reply…'
          }
        />
        <div className="azc-end">
          <small role="status">
            {feedback ||
              (note
                ? 'Only visible to staff'
                : t.channel + ' · ' + text.length + '/2000')}
          </small>
          <button className="azc-primary" disabled={busy || !text.trim()}>
            {note ? <LockKeyhole size={15} /> : <Send size={15} />}
            {note ? 'Save note' : 'Send'}
          </button>
        </div>
      </form>
    </div>
  );
}

function Trainer({ data, refresh }: { data: Inbox; refresh: () => void }) {
  const ws = useActiveWorkspaceId();
  const [value, set] = useState<Settings>(data.settings);
  const [status, say] = useState('');
  const [query, ask] = useState('');
  const plan = planReply(query, value, false);
  return (
    <section className="azc-panel">
      <h2>AI trainer</h2>
      <p>
        {data.ai
          ? 'AI draft uses the last six public messages and your instructions. Review drafts before sending.'
          : 'AI drafts require a configured OpenAI account. Saved answers work without AI.'}
      </p>
      <fieldset disabled={!data.canPublish}>
        <label>
          Business facts and reply guidelines
          <textarea
            maxLength={3000}
            rows={4}
            placeholder="Describe your services, support hours and tone…"
            value={value.instructions}
            onChange={(e) => set({ ...value, instructions: e.target.value })}
          />
        </label>
        <div className="azc-end">
          <h2>Saved answers</h2>
          <button
            disabled={value.rules.length >= 40}
            onClick={() =>
              set({
                ...value,
                rules: [...value.rules, { keyword: '', reply: '' }],
              })
            }
          >
            <Plus size={15} />
            Add answer
          </button>
        </div>
        {value.rules.map((r, i) => (
          <div className="azc-rule" key={i}>
            <input
              aria-label="Exact phrase"
              maxLength={80}
              placeholder="Exact phrase"
              value={r.keyword}
              onChange={(e) =>
                set({
                  ...value,
                  rules: value.rules.map((item, j) =>
                    i === j ? { ...item, keyword: e.target.value } : item,
                  ),
                })
              }
            />
            <textarea
              aria-label="Answer"
              maxLength={1500}
              placeholder="Approved answer"
              value={r.reply}
              onChange={(e) =>
                set({
                  ...value,
                  rules: value.rules.map((item, j) =>
                    i === j ? { ...item, reply: e.target.value } : item,
                  ),
                })
              }
            />
            <button
              aria-label="Remove answer"
              onClick={() =>
                set({ ...value, rules: value.rules.filter((_, j) => i !== j) })
              }
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
        <label>
          <input
            type="checkbox"
            checked={value.automatic}
            onChange={(e) => set({ ...value, automatic: e.target.checked })}
          />{' '}
          Automatically send exact matches on all configured channels
        </label>
        <p>
          Complaints, refund requests and requests for an agent go to the team.
          Human takeover pauses automation for that conversation.
        </p>
        <button
          className="azc-primary"
          onClick={async () => {
            say('Saving…');
            try {
              await saveTraining(ws, value);
              say('Saved');
              refresh();
            } catch {
              say('Check every phrase and answer, then retry.');
            }
          }}
        >
          <CircleCheck size={16} />
          Save settings
        </button>{' '}
        {status}
      </fieldset>
      {!data.canPublish && (
        <p>Publishing permission is required to edit shared answers.</p>
      )}
      <h2>Test without sending</h2>
      <input
        value={query}
        onChange={(e) => ask(e.target.value)}
        placeholder="Try a customer message"
        aria-label="Test message"
      />
      {query && (
        <p>
          {plan.escalate
            ? 'Priority handoff to team'
            : plan.answer || 'No automatic reply'}
        </p>
      )}
    </section>
  );
}
