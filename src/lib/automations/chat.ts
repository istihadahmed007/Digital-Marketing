export const channels = [
  'Portal',
  'WhatsApp',
  'Messenger',
  'Instagram',
] as const;
export type Channel = (typeof channels)[number];
export type Rule = { keyword: string; reply: string };
export type Settings = {
  instructions: string;
  automatic: boolean;
  rules: Rule[];
};
export const defaults: Settings = {
  instructions: '',
  automatic: false,
  rules: [],
};
export type Thread = {
  id: string;
  name: string;
  channel: Channel;
  preview: string;
  priority: boolean;
  human: boolean;
  owner_id: string | null;
  contact_id: string | null;
  updated_at: string;
  status: 'open' | 'waiting' | 'resolved';
};
export type Message = {
  id: string;
  kind: 'customer' | 'agent' | 'assistant' | 'note';
  body: string;
  created_at: string;
};
export type Inbox = {
  threads: Thread[];
  settings: Settings;
  team: { id: string; name: string }[];
  ai: boolean;
  configured: readonly Channel[];
  user: string;
  canPublish: boolean;
};
export function cleanSettings(value: Settings): Settings {
  if (
    !Array.isArray(value.rules) ||
    value.rules.length > 40 ||
    typeof value.instructions !== 'string' ||
    value.instructions.length > 3000
  )
    throw Error('Invalid training settings');
  const rules = value.rules.map(({ keyword, reply }) => {
    if (
      !keyword?.trim() ||
      !reply?.trim() ||
      keyword.length > 80 ||
      reply.length > 1500
    )
      throw Error('Invalid answer');
    return { keyword: keyword.trim(), reply: reply.trim() };
  });
  return {
    instructions: value.instructions.trim(),
    automatic: value.automatic === true,
    rules,
  };
}
export function planReply(text: string, settings: Settings, human: boolean) {
  const escalate =
    /\b(complaint|refund|fraud|scam|urgent|human|agent|unsubscribe|stop)\b|অভিযোগ|ফেরত|জরুরি|প্রতারণা|এজেন্ট|মানুষ|বন্ধ করুন|রিফান্ড/iu.test(
      text,
    );
  const query = text.trim().toLowerCase();
  const match = settings.rules.find((r) => r.keyword.toLowerCase() === query);
  return {
    escalate,
    answer:
      !human && !escalate && settings.automatic ? match?.reply : undefined,
  };
}
