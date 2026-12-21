import { createAdminClient } from '@/lib/supabase/admin';
import { defaults, planReply, type Settings } from '@/lib/automations/chat';
import { sendSocial, type Incoming } from './meta';
import { executeWorkflowGraph } from '@/lib/automations/execution-engine';

export function chatDb() {
  const db = createAdminClient();
  if (!db || !process.env.SUPABASE_SERVICE_ROLE_KEY)
    throw Error('Missing chat database');
  return db;
}

export async function settingsFor(workspace: string): Promise<Settings> {
  const { data } = await chatDb()
    .from('az_chat_settings')
    .select('instructions,rules,automatic')
    .eq('workspace_id', workspace)
    .maybeSingle()
    .throwOnError();
  return data || defaults;
}

export async function receive(workspace: string, event: Incoming) {
  const db = chatDb();
  const { channel, peer, name, key } = event;
  const text = event.text.trim().slice(0, 5000);
  if (!text || !peer || !key) throw Error('Incomplete chat');
  const identity = { workspace_id: workspace, channel, peer };
  await db
    .from('az_chat_threads')
    .upsert(
      {
        ...identity,
        name: name.slice(0, 120),
        contact_id: channel === 'Portal' ? peer : null,
      },
      { onConflict: 'workspace_id,channel,peer', ignoreDuplicates: true },
    )
    .throwOnError();
  const { data: t } = await db
    .from('az_chat_threads')
    .select('*')
    .match(identity)
    .single()
    .throwOnError();
  const link = { workspace_id: workspace, thread_id: t.id };
  const { data: row, error } = await db
    .from('az_chat_messages')
    .insert({ ...link, kind: 'customer', body: text, event_key: key })
    .select('id')
    .single();
  if (error?.code === '23505') return;
  if (error || !row) throw Error('Message save failed');
  // Once persisted, an automation failure must not make the customer resend a message.
  try {
    const plan = planReply(text, await settingsFor(workspace), t.human);
    if (plan.escalate) {
      await db
        .from('az_chat_threads')
        .update({ human: true, priority: true })
        .eq('id', t.id)
        .eq('workspace_id', workspace)
        .throwOnError();
    } else if (plan.answer) {
      await sendSocial(channel, peer, plan.answer, new Date().toISOString());
      await db
        .from('az_chat_messages')
        .insert({ ...link, kind: 'assistant', body: plan.answer })
        .throwOnError();
    }
  } catch {
    await db
      .from('az_chat_threads')
      .update({ human: true, priority: true })
      .eq('id', t.id)
      .eq('workspace_id', workspace);
  }
  try {
    const { data: flows } = await db
      .from('automation_workflows')
      .select('id,name,version,nodes,edges,trigger_config,trigger_type')
      .eq('workspace_id', workspace)
      .eq('is_active', true)
      .eq('status', 'active')
      .throwOnError();
    for (const f of flows || []) {
      if (
        (f.trigger_config?.actual_trigger_type || f.trigger_type) !==
        'chat_message'
      )
        continue;
      await executeWorkflowGraph({
        workspaceId: workspace,
        workflowId: f.id,
        workflowName: f.name,
        workflowVersion: f.version,
        graph: { nodes: f.nodes, edges: f.edges },
        triggerType: 'chat_message',
        triggerData: {
          channel,
          name: t.name,
          message: text,
          thread_id: t.id,
          contact_id: t.contact_id,
        },
        isDryRun: false,
        idempotencyKey: 'azchat_' + f.id + '_' + row.id,
        supabase: db,
      });
    }
  } catch {
    console.error('Azraq Chat workflow execution failed', row.id);
  }
}
