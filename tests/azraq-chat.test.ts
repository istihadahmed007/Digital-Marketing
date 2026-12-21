import { expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { events, validSignature, sendSocial } from '@/lib/chat/meta';
import { cleanSettings, planReply } from '@/lib/automations/chat';
import { executeWorkflowGraph } from '@/lib/automations/execution-engine';
import { initTestStore } from '@/lib/security/test-mock-store';
import {
  getAuthorizedWorkspace,
  runWithTestAuth,
} from '@/lib/security/auth-context';
import { saveTraining } from '@/lib/actions/chat';

const prefs = {
  automatic: true,
  instructions: 'Use BDT',
  rules: [
    { keyword: 'Visa', reply: 'Which destination?' },
    { keyword: 'ভিসা', reply: 'কোন দেশ?' },
  ],
};
it('matches approved phrases in Bangla and English only', () => {
  expect(planReply(' VISA ', prefs, false).answer).toBe('Which destination?');
  expect(planReply('ভিসা', prefs, false).answer).toBe('কোন দেশ?');
  expect(planReply('Visa prices', prefs, false).answer).toBeUndefined();
  expect(planReply('visa', prefs, true).answer).toBeUndefined();
  expect(
    planReply('visa', { ...prefs, automatic: false }, false).answer,
  ).toBeUndefined();
  expect(() =>
    cleanSettings({ ...prefs, rules: [{ keyword: ' ', reply: 'hi' }] }),
  ).toThrow();
});
it.each(['complaint', 'Refund please', 'টাকা ফেরত চাই', 'এজেন্ট চাই'])(
  'hands off %s',
  (text) => {
    expect(
      planReply(
        text,
        { ...prefs, rules: [{ keyword: text, reply: 'no' }] },
        false,
      ),
    ).toEqual({ escalate: true, answer: undefined });
  },
);
it('authenticates the raw callback before handling a message', () => {
  const signature =
    'sha256=' + createHmac('sha256', 'fixture').update('body').digest('hex');
  expect(validSignature('body', signature, 'fixture')).toBe(true);
  expect(validSignature('body ', signature, 'fixture')).toBe(false);
  expect(validSignature('body', '', '')).toBe(false);
});
const ids = { WhatsApp: ['number'], Messenger: ['page'], Instagram: ['ig'] };
it('routes WhatsApp only for the selected number', () => {
  const event = {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'business',
        changes: [
          {
            value: {
              metadata: { phone_number_id: 'number' },
              messages: [
                { id: '1', from: 'user', type: 'text', text: { body: 'Hi' } },
              ],
            },
          },
        ],
      },
    ],
  };
  expect(events(event, ids)[0]).toMatchObject({
    peer: 'user',
    text: 'Hi',
    key: '1',
  });
  expect(events(event, { ...ids, WhatsApp: ['other'] })).toHaveLength(0);
});
it.each(['page', 'instagram'])(
  'skips echo and unrelated accounts on %s',
  (object) => {
    const input = {
      object,
      entry: [
        {
          id: object === 'page' ? 'page' : 'ig',
          messaging: [
            { sender: { id: '42' }, message: { mid: 'm', text: 'Hello' } },
            { sender: { id: '42' }, message: { mid: 'echo', is_echo: true } },
          ],
        },
      ],
    };
    expect(events(input, ids)).toHaveLength(1);
    expect(
      events(input, { ...ids, Messenger: [], Instagram: [] }),
    ).toHaveLength(0);
  },
);
it('does not send social replies after the response window', async () => {
  await expect(sendSocial('WhatsApp', '1', 'hi', '2020-01-01')).rejects.toThrow(
    'closed',
  );
});
it('requires publishing rights to change training', async () => {
  await runWithTestAuth(
    {
      user: { id: 'one' },
      workspaceId: 'ws',
      role: 'marketing',
      memberships: [{ workspace_id: 'ws', role: 'marketing' }],
    },
    async () => {
      await expect(saveTraining('ws', prefs)).rejects.toThrow();
      await expect(
        getAuthorizedWorkspace({ requestedWorkspaceId: 'other' }),
      ).rejects.toThrow();
    },
  );
});
it('creates a real follow-up in the test workspace only once', async () => {
  const store = initTestStore();
  const options = {
    workspaceId: 'a',
    workflowId: 'flow',
    workflowName: 'Chat',
    triggerType: 'chat_message',
    triggerData: { name: 'Nadia', channel: 'Portal' },
    idempotencyKey: 'azchat_test',
    graph: {
      nodes: [
        {
          id: 'start',
          type: 'chat_message' as const,
          label: 'Incoming',
          position: { x: 1, y: 1 },
          data: {},
        },
        {
          id: 'task',
          type: 'create_task' as const,
          label: 'Task',
          position: { x: 4, y: 1 },
          data: {
            task_title: 'Reply to {{trigger.name}} on {{trigger.channel}}',
          },
        },
      ],
      edges: [{ id: 'edge', source: 'start', target: 'task' }],
    },
  };
  expect((await executeWorkflowGraph(options)).success).toBe(true);
  await executeWorkflowGraph(options);
  expect(store.tasks.get('a')).toMatchObject([
    { title: 'Reply to Nadia on Portal' },
  ]);
});
