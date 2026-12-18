import { redirect } from 'next/navigation';
import {
  getAuthorizedWorkspace,
  roleHasPermission,
} from '@/lib/security/auth-context';
import {
  record,
  forms,
  travel,
  numeric,
  choices,
  monthly,
  type Kind,
} from '@/lib/erp/register';
import { registerDb } from '@/lib/erp/register-db';
import { Table } from './Table';
export async function Register({
  kind,
  ws,
  message,
}: {
  kind: Kind;
  ws: string;
  message?: string;
}) {
  const permission = travel.has(kind) ? 'bookings:write' : 'settings:manage';
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: ws,
    requiredPermission: travel.has(kind) ? 'bookings:read' : 'settings:manage',
  });
  const writable = roleHasPermission(session.role, permission);
  const db = registerDb();
  const setup = (
    <p role="alert">
      Register unavailable. Ask the administrator to verify the Digi migration
      and server configuration.
    </p>
  );
  if (!db) return setup;
  const { data, error } = await db
    .from('digi_records')
    .select('id,subject,event_date,details,status')
    .eq('workspace_id', ws)
    .eq('kind', kind)
    .order('event_date', { ascending: false })
    .limit(250);
  if (error || !data) return setup;
  const ref =
    forms[kind][0] === 'Employee'
      ? 'employees'
      : kind === 'employees'
        ? 'branches'
        : null;
  const options = ref
    ? (
        await db
          .from('digi_records')
          .select('subject,details')
          .eq('workspace_id', ws)
          .eq('kind', ref)
          .eq('status', 'active')
      ).data
    : null;
  const path = '/desk/' + kind;
  async function save(form: FormData) {
    'use server';
    const user = await getAuthorizedWorkspace({
      requestedWorkspaceId: ws,
      requiredPermission: permission,
    });
    const client = registerDb();
    if (!client || kind === 'requests') return;
    let success = false;
    try {
      const row = record(kind, form);
      if (ref) {
        const { data: match } = await client
          .from('digi_records')
          .select('id')
          .eq('workspace_id', user.workspaceId)
          .eq('kind', ref)
          .eq('status', 'active')
          .eq('subject', ref === 'branches' ? row.details.Branch : row.subject)
          .maybeSingle();
        if (!match) throw Error('Unknown reference');
      }
      const result = await client.from('digi_records').insert({
        ...row,
        workspace_id: user.workspaceId,
        actor: user.user.id,
      });
      success = !result.error;
    } catch {}
    redirect(path + '?message=' + (success ? 'saved' : 'failed'));
  }
  async function decide(form: FormData) {
    'use server';
    const user = await getAuthorizedWorkspace({
      requestedWorkspaceId: ws,
      requiredPermission: 'settings:manage',
    });
    const client = registerDb();
    const status = form.get('status');
    if (
      !client ||
      !['approved', 'declined', 'closed'].includes(String(status)) ||
      (status === 'closed' && kind !== 'agents')
    )
      return;
    const { data: changed } = await client
      .from('digi_records')
      .update({
        status,
        decided_by: user.user.id,
        decided_at: new Date().toISOString(),
      })
      .eq('workspace_id', user.workspaceId)
      .eq('kind', kind)
      .eq('id', String(form.get('id')))
      .eq('status', status === 'closed' ? 'active' : 'pending')
      .select('id')
      .maybeSingle();
    redirect(path + '?message=' + (changed ? 'saved' : 'failed'));
  }
  return (
    <>
      {message && (
        <p role="status">
          {message === 'saved'
            ? 'Record saved.'
            : 'Unable to save. Check dates, amounts, duplicate references and permissions.'}
        </p>
      )}
      {writable &&
        kind !== 'requests' &&
        (ref && !options?.length ? (
          <p>Add an active record in {ref} first.</p>
        ) : (
          <form
            action={save}
            className="glass-panel grid sm:grid-cols-2 lg:grid-cols-3 gap-4 p-5"
          >
            <label>
              {monthly.has(kind) ? 'Month (any date)' : 'Date'}
              <input required type="date" name="date" />
            </label>
            {forms[kind].map((name) => {
              const list = ['Branch', 'Employee'].includes(name)
                ? options?.map((o) => o.subject)
                : choices[name];
              return (
                <label key={name}>
                  {name}
                  {list ? (
                    <select name={name} required>
                      {list.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      required
                      maxLength={120}
                      type={
                        name === 'Through'
                          ? 'date'
                          : numeric(name)
                            ? 'number'
                            : 'text'
                      }
                      min={numeric(name) ? 0 : undefined}
                      step={name === 'Travellers' ? 1 : 0.01}
                      name={name}
                    />
                  )}
                </label>
              );
            })}
            <button className="erp-btn-primary self-end">Save record</button>
          </form>
        ))}
      <p>
        Latest 250 records · Recording or approving a request does not issue
        tickets, transfer funds or post a journal.
      </p>
      <Table
        columns={['Date', 'Reference', 'Details', 'Status']}
        rows={data.map((r) => [
          r.event_date,
          r.subject,
          Object.entries(r.details)
            .map(([k, v]) => k + ' · ' + v)
            .join(' / '),
          r.status,
        ])}
      />
      {writable &&
        data
          .filter(
            (r) =>
              r.status === 'pending' ||
              (kind === 'agents' && r.status === 'active'),
          )
          .map((r) => (
            <form
              className="glass-panel flex flex-wrap items-center gap-3 p-3"
              action={decide}
              key={r.id}
            >
              <input type="hidden" name="id" value={r.id} />
              <span className="flex-1">
                {r.event_date} · {Object.values(r.details).join(' / ')}
              </span>
              {kind === 'agents' ? (
                <button
                  className="erp-btn-secondary"
                  name="status"
                  value="closed"
                >
                  Disable agent
                </button>
              ) : (
                <>
                  <button
                    className="erp-btn-primary"
                    name="status"
                    value="approved"
                  >
                    Approve
                  </button>
                  <button
                    className="erp-btn-secondary"
                    name="status"
                    value="declined"
                  >
                    Decline
                  </button>
                </>
              )}
            </form>
          ))}
    </>
  );
}
