import { events, validSignature } from '@/lib/chat/meta';
import { receive } from '@/lib/chat/service';

export function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  if (
    !process.env.CHAT_VERIFY_TOKEN ||
    q.get('hub.mode') !== 'subscribe' ||
    q.get('hub.verify_token') !== process.env.CHAT_VERIFY_TOKEN
  )
    return new Response(null, { status: 403 });
  return new Response(q.get('hub.challenge'), {
    headers: { 'Content-Type': 'text/plain' },
  });
}
export async function POST(request: Request) {
  const workspace = process.env.CHAT_WORKSPACE_ID;
  if (!workspace) return new Response(null, { status: 503 });
  const raw = await request.text();
  if (
    !validSignature(
      raw,
      request.headers.get('x-hub-signature-256') || '',
      process.env.CHAT_APP_SECRET || '',
    )
  ) {
    return new Response(null, { status: 401 });
  }
  for (const event of events(JSON.parse(raw))) await receive(workspace, event);
  return Response.json({ received: true });
}
