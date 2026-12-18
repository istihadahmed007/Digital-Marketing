import { WhatsApp } from './WhatsApp';
import { notFound } from 'next/navigation';
import {
  getAuthorizedWorkspace,
  AuthorizationError,
} from '@/lib/security/auth-context';
import { getInternalNotifications } from '@/lib/actions/notifications';
import { createClient } from '@/lib/supabase/server';
import { registerDb } from '@/lib/erp/register-db';
import { isKind, travel } from '@/lib/erp/register';
import { Books, statements } from './Books';
import { Register } from './Register';
import { Table } from './Table';

const names = new Map([
  ['whatsapp', 'WhatsApp drafts'],
  ['export', 'Register export'],
  ['mine', 'My dashboard'],
  ['notifications', 'Notifications'],
  ['audit', 'Audit logs'],
  ['staff', 'Employee reports'],
  ['requests', 'Agent requests'],
  ['groups', 'Group departures'],
  ['agents', 'Agent accounts'],
  ['reissues', 'Ticket reissues'],
]);
export default async function Desk({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<Record<string, string>>;
}) {
  const { section } = await params,
    q = await searchParams;
  if (!isKind(section) && !names.has(section) && !statements.has(section))
    notFound();
  const permission =
    section === 'whatsapp'
      ? 'marketing:write'
      : statements.has(section)
        ? 'accounting:read'
        : travel.has(section)
          ? 'bookings:read'
          : ['mine', 'notifications'].includes(section)
            ? 'overview:read'
            : 'settings:manage';
  const session = await getAuthorizedWorkspace({
    requiredPermission: permission,
  }).catch((e) => {
    if (e instanceof AuthorizationError) return null;
    throw e;
  });
  if (!session)
    return (
      <p role="alert">Select a workspace with permission to open this page.</p>
    );
  const ws = session.workspaceId;
  let content;
  if (section === 'whatsapp') content = <WhatsApp />;
  else if (section === 'export')
    content = (
      <div className="glass-panel p-5 space-y-4">
        <p>
          Confidential HR, travel and agent registers for this workspace only.
          Store securely. This file excludes invoices, documents and other ERP
          data.
        </p>
        <a className="erp-btn-primary" href="/api/register-export" download>
          Download register JSON
        </a>
      </div>
    );
  else if (statements.has(section))
    content = <Books section={section} ws={ws} q={q} />;
  else if (isKind(section))
    content = <Register kind={section} ws={ws} message={q.message} />;
  else if (section === 'notifications' || section === 'mine') {
    const alerts = await getInternalNotifications(ws);
    const db = await createClient();
    const tasks =
      section === 'mine' && db
        ? await db
            .from('tasks')
            .select('title,due_date,status,priority')
            .eq('workspace_id', ws)
            .eq('assigned_to', session.user.id)
            .order('due_date')
            .limit(100)
        : null;
    content = (
      <>
        {tasks && (
          <>
            <h2>My assignments · next 100</h2>
            {tasks.error ? (
              <p>Assignments unavailable</p>
            ) : (
              <Table
                columns={['Task', 'Due', 'Priority', 'Status']}
                rows={tasks.data.map((t) => [
                  t.title,
                  t.due_date,
                  t.priority,
                  t.status,
                ])}
              />
            )}
          </>
        )}
        <h2>Recent notifications</h2>
        <Table
          columns={['Received', 'Title', 'Message', 'Status']}
          rows={alerts.map((a) => [
            a.created_at,
            a.title,
            a.message,
            a.is_read ? 'Read' : 'Unread',
          ])}
        />
      </>
    );
  } else {
    const db = registerDb();
    if (!db) return <p>Server connection unavailable.</p>;
    if (section === 'audit') {
      const { data, error } = await db
        .from('security_audit_logs')
        .select('created_at,actor_role,action,entity_type,summary')
        .eq('workspace_id', ws)
        .order('created_at', { ascending: false })
        .limit(250);
      const term = String(q.search || '')
        .trim()
        .toLowerCase();
      content = error ? (
        <p>Audit log unavailable.</p>
      ) : (
        <>
          <form>
            <label>
              Search latest 250 events
              <input name="search" defaultValue={term} />
            </label>
            <button className="erp-btn-secondary">Search</button>
          </form>
          <Table
            columns={['Time', 'Role', 'Action', 'Entity', 'Summary']}
            rows={data
              .filter((d) =>
                Object.values(d).join(' ').toLowerCase().includes(term),
              )
              .map((d) => [
                d.created_at,
                d.actor_role,
                d.action,
                d.entity_type,
                d.summary,
              ])}
          />
        </>
      );
    } else {
      const { data, count, error } = await db
        .from('digi_records')
        .select('subject,kind,details,status', { count: 'exact' })
        .eq('workspace_id', ws)
        .in('kind', [
          'employees',
          'attendance',
          'leave',
          'commission',
          'payroll',
          'performance',
        ]);
      content =
        error || !data || data.length !== count ? (
          <p>Staff report unavailable or incomplete.</p>
        ) : (
          <Table
            columns={[
              'Employee',
              'Branch',
              'Present days',
              'Approved leave requests',
              'Approved net pay (BDT)',
              'Commission approved (BDT)',
            ]}
            rows={data
              .filter((e) => e.kind === 'employees')
              .map((e) => {
                const mine = data.filter((t) => t.subject === e.subject);
                const approved = mine.filter((t) => t.status === 'approved');
                return [
                  e.details.Name,
                  e.details.Branch,
                  mine.filter(
                    (t) =>
                      t.kind === 'attendance' &&
                      t.details.Presence === 'Present',
                  ).length,
                  approved.filter((t) => t.kind === 'leave').length,
                  ...['Net BDT', 'Due BDT'].map(
                    (k) =>
                      approved.reduce(
                        (sum, t) =>
                          sum + Math.round(Number(t.details[k] || 0) * 100),
                        0,
                      ) / 100,
                  ),
                ];
              })}
          />
        );
    }
  }
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold capitalize">
        {statements.get(section) || names.get(section) || section}
      </h1>
      {content}
    </div>
  );
}
