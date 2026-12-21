import type { WorkflowGraph, WorkflowNode } from '@/lib/types/automation-flow';

export const sampleChat = {
  event_id: 'msg-1042',
  conversation_id: 'chat-89',
  name: 'Nadia Rahman',
  channel: 'Messenger',
  message: 'Do you have a package for Kuala Lumpur?',
};

export function isLazyChat(nodes?: WorkflowNode[] | null) {
  return !!nodes?.some(node => node.type === 'webhook_incoming' && node.data?.provider === 'lazychat');
}

export const lazyChatGraph: WorkflowGraph = {
  nodes: [
    { id: 'chat', type: 'webhook_incoming', label: 'LazyChat · New message',
      position: { x: 60, y: 120 }, data: { provider: 'lazychat', auth_header: 'x-nexus-token' } },
    { id: 'follow_up', type: 'create_task', label: 'Follow up today',
      position: { x: 420, y: 120 }, data: {
        task_title: 'LazyChat · {{trigger.body.name}} · {{trigger.body.channel}} · {{trigger.body.conversation_id}}',
        priority: 'high', due_in_days: 0,
      } },
  ],
  edges: [{ id: 'chat_to_task', source: 'chat', target: 'follow_up', sourceHandle: 'output', targetHandle: 'input' }],
};

// This is the CRM relay contract. Never trust sender-supplied workspace or CRM IDs.
export function parseChat(input: unknown) {
  if (!input || Array.isArray(input) || typeof input !== 'object') return null;
  const record = input as Record<string, unknown>;
  const field = (key: string) => typeof record[key] === 'string' ? record[key].trim() : '';
  const event_id = field('event_id');
  const conversation_id = field('conversation_id');
  const message = field('message');
  if (![event_id, conversation_id].every(id => /^[\w.:~-]{1,100}$/.test(id)) ||
      !message || message.length > 4000) return null;
  const clean = (key: string, max: number) => field(key).replace(/\s+/g, ' ').slice(0, max);
  return { event_id, conversation_id, message, name: clean('name', 70) || 'Customer',
    channel: clean('channel', 32) || 'Inbox' };
}
