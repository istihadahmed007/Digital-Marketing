import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/automations/webhook/[slug]/route';
import { executeWorkflowGraph } from '@/lib/automations/execution-engine';
import { initTestStore } from '@/lib/security/test-mock-store';
import { lazyChatGraph, parseChat, sampleChat } from '@/lib/automations/lazychat';

const lookup = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: lookup }) }) }),
  }),
}));

const workflow = {
  ...lazyChatGraph, id: 'flow', workspace_id: 'workspace', webhook_token: 'test-token',
  name: 'LazyChat follow-up', status: 'active', is_active: true,
};
function send(body: unknown, token = 'test-token') {
  const request = new NextRequest('https://example.org/api/automations/webhook/demo', {
    method: 'POST', body: JSON.stringify(body), headers: { 'x-nexus-token': token },
  });
  return POST(request, { params: Promise.resolve({ slug: 'demo' }) });
}

describe('LazyChat incoming events', () => {
  beforeEach(() => { lookup.mockResolvedValue({ data: workflow }); });
  it('rejects unauthorized and paused calls before execution', async () => {
    expect((await send(sampleChat, 'wrong')).status).toBe(401);
    lookup.mockResolvedValueOnce({ data: { ...workflow, status: 'paused' } });
    expect((await send(sampleChat)).status).toBe(403);
  });
  it.each([null, {}, { ...sampleChat, message: ' ' }, { ...sampleChat, event_id: '../bad' },
    { ...sampleChat, conversation_id: '' }, { ...sampleChat, message: 'x'.repeat(4001) }])(
    'rejects invalid payload %j', async body => { expect((await send(body)).status).toBe(422); });
  it('keeps Unicode and ignores sender-supplied CRM identifiers', () => {
    expect(parseChat({ ...sampleChat, name: ' নাদিয়া ', workspace_id: 'other', contact_id: 'fake' }))
      .toEqual({ ...sampleChat, name: 'নাদিয়া' });
  });
  it('simulates without writes and creates only one real test task on redelivery', async () => {
    const store = initTestStore();
    const options = {
      workspaceId: 'workspace', workflowId: 'flow', workflowName: 'LazyChat', workflowVersion: 1,
      graph: lazyChatGraph, triggerType: 'webhook_incoming', triggerData: { body: sampleChat },
      idempotencyKey: 'wh_flow_msg-1042', supabase: null,
    };
    const dry = await executeWorkflowGraph({ ...options, isDryRun: true });
    expect(dry.success).toBe(true);
    expect(store.tasks.get('workspace') || []).toHaveLength(0);
    const result = await executeWorkflowGraph(options);
    expect(result.success).toBe(true);
    await executeWorkflowGraph(options);
    expect(store.tasks.get('workspace')).toMatchObject([{
      title: 'LazyChat · Nadia Rahman · Messenger · chat-89', priority: 'high', status: 'pending',
    }]);
  });
});

it('routes an authenticated message to the saved workspace and deduplicates the event ID', async () => {
  const engine = await import('@/lib/automations/execution-engine');
  const original = engine.executeWorkflowGraph;
  const spy = vi.spyOn(engine, 'executeWorkflowGraph');
  const store = initTestStore();
  spy.mockImplementation(options => original({ ...options, supabase: null }));
  try {
    lookup.mockResolvedValue({ data: workflow });
    const body = { ...sampleChat, event_id: 'inbound-53', workspace_id: 'spoof' };
    expect((await send(body)).status).toBe(200);
    await send(body);
    expect(spy.mock.calls[0][0].idempotencyKey).toBe('wh_flow_inbound-53');
    expect(store.tasks.get('workspace')).toHaveLength(1);
    expect(store.tasks.has('spoof')).toBe(false);
  } finally {
    spy.mockRestore();
  }
});
