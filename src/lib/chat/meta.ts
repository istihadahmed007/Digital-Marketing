import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Channel } from '@/lib/automations/chat';

export function validSignature(
  body: string,
  signature: string,
  secret: string,
) {
  if (!secret || !/^sha256=[0-9a-f]{64}$/.test(signature)) return false;
  const mac = createHmac('sha256', secret).update(body).digest();
  return timingSafeEqual(mac, Buffer.from(signature.slice(7), 'hex'));
}

export function accounts() {
  return {
    WhatsApp: [process.env.CHAT_PHONE_ID, process.env.CHAT_WHATSAPP_TOKEN],
    Instagram: [
      process.env.CHAT_INSTAGRAM_ID,
      process.env.CHAT_INSTAGRAM_TOKEN,
    ],
    Messenger: [process.env.CHAT_PAGE_ID, process.env.CHAT_PAGE_TOKEN],
  };
}

export type Incoming = {
  channel: Channel;
  peer: string;
  name: string;
  text: string;
  key: string;
};
type Entry = {
  id: string;
  messaging?: {
    sender?: { id: string };
    message?: {
      is_echo?: boolean;
      mid: string;
      text?: string;
      attachments?: unknown[];
    };
  }[];
  changes?: {
    value?: {
      metadata?: { phone_number_id: string };
      contacts?: { profile?: { name: string } }[];
      messages?: {
        from: string;
        id: string;
        text?: { body: string };
        type: string;
      }[];
    };
  }[];
};
export function events(
  payload: { object: string; entry?: Entry[] },
  ids = accounts(),
) {
  const items: Incoming[] = [];
  for (const e of payload.entry || []) {
    if (payload.object === 'whatsapp_business_account') {
      for (const { value } of e.changes || []) {
        if (
          !ids.WhatsApp[0] ||
          value?.metadata?.phone_number_id !== ids.WhatsApp[0]
        )
          continue;
        for (const m of value.messages || []) {
          if (m.id && m.from)
            items.push({
              channel: 'WhatsApp',
              peer: m.from,
              key: m.id,
              name: value.contacts?.[0]?.profile?.name || m.from,
              text: m.text?.body || '[' + m.type + ']',
            });
        }
      }
    } else if (payload.object === 'page' || payload.object === 'instagram') {
      const channel = payload.object === 'page' ? 'Messenger' : 'Instagram';
      if (!ids[channel][0] || e.id !== ids[channel][0]) continue;
      for (const { message, sender } of e.messaging || []) {
        if (
          !message?.mid ||
          message.is_echo ||
          !sender?.id ||
          sender.id === e.id
        )
          continue;
        items.push({
          channel,
          peer: sender.id,
          key: message.mid,
          name: channel + ' · ' + sender.id.slice(-6),
          text: message.text || '[Attachment]',
        });
      }
    }
  }
  return items;
}

export async function sendSocial(
  channel: Channel,
  peer: string,
  body: string,
  inbound: string,
) {
  if (channel === 'Portal') return;
  if (Date.now() - Date.parse(inbound) >= 86400000)
    throw Error('Reply window closed');
  const [account, token] = accounts()[channel];
  if (!account || !token) throw Error('Missing channel configuration');
  const host =
    channel === 'Instagram' ? 'graph.instagram.com' : 'graph.facebook.com';
  const response = await fetch(
    'https://' + host + '/v23.0/' + encodeURIComponent(account) + '/messages',
    {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify(
        channel === 'WhatsApp'
          ? {
              messaging_product: 'whatsapp',
              to: peer,
              type: 'text',
              text: { body },
            }
          : {
              recipient: { id: peer },
              message: { text: body },
              ...(channel === 'Messenger'
                ? { messaging_type: 'RESPONSE' }
                : {}),
            },
      ),
    },
  );
  if (!response.ok) throw Error('Channel rejected reply');
}
