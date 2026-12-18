import { createClient } from '@/lib/supabase/server';
import { registerDb } from '@/lib/erp/register-db';
import { record, choices } from '@/lib/erp/register';
import { Logo } from '@/components/brand/Logo';
import { redirect } from 'next/navigation';
async function identity() {
  const client = await createClient();
  const user = (await client?.auth.getUser())?.data.user;
  const db = registerDb();
  if (!user || !db) return null;
  const { data } = await db
    .from('digi_records')
    .select('id,workspace_id,details')
    .eq('kind', 'agents')
    .eq('subject', user.id)
    .eq('status', 'active');
  if (!data?.length) return null;
  return { db, user, data };
}
async function submit(form: FormData) {
  'use server';
  const ctx = await identity();
  const agent = ctx?.data.find((a) => a.id === form.get('agency'));
  if (!ctx || !agent) return;
  form.set('Agent', ctx.user.id);
  let success = false;
  try {
    const row = record('requests', form);
    const { error } = await ctx.db
      .from('digi_records')
      .insert({ ...row, workspace_id: agent.workspace_id, actor: ctx.user.id });
    success = !error;
  } catch {}
  redirect('/agent?result=' + (success ? 'sent' : 'failed'));
}
export default async function Agent({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  const ctx = await identity();
  const { result } = await searchParams;
  const requests = ctx
    ? await ctx.db
        .from('digi_records')
        .select('id,event_date,status,details,workspace_id')
        .eq('kind', 'requests')
        .eq('actor', ctx.user.id)
        .in(
          'workspace_id',
          ctx.data.map((a) => a.workspace_id),
        )
        .order('created_at', { ascending: false })
        .limit(100)
    : null;
  return (
    <main className="ui-page min-h-screen p-5">
      <div className="space-y-5 max-w-3xl mx-auto">
        <Logo subtitle="Agent portal" />
        <h1>Agent portal</h1>
        {ctx ? (
          <>
            {result && (
              <p role="status">
                {result === 'sent'
                  ? 'Request submitted.'
                  : 'Could not submit. Review the form.'}
              </p>
            )}
            <form action={submit} className="glass-panel grid gap-4 p-6">
              <label>
                Agency
                <select name="agency">
                  {ctx.data.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.details.Agency}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Service
                <select name="Service">
                  {choices.Service.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label>
                Travel date
                <input required type="date" name="date" />
              </label>
              <label>
                Destination
                <input required name="Destination" maxLength={120} />
              </label>
              <label>
                Travellers
                <input type="number" name="Travellers" min={1} required />
              </label>
              <button className="erp-btn-primary">Request quote</button>
            </form>
            <h2>Recent requests</h2>
            {requests?.error ? (
              <p>Requests unavailable.</p>
            ) : (
              requests?.data?.map((r) => (
                <p className="glass-panel p-4" key={r.id}>
                  {r.event_date} · {r.details.Service} · {r.details.Destination}{' '}
                  · {r.status}
                </p>
              ))
            )}
          </>
        ) : (
          <p>
            Sign in with an active agent account or contact the workspace
            administrator.
          </p>
        )}
      </div>
    </main>
  );
}
