import { NextResponse } from 'next/server';
import { AuthorizationError } from '@/lib/security/auth-context';
import { handleErpAiAssistantRequest } from '@/lib/ai/erp-assistant';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { prompt, workspaceId, proposedAction, confirmed } = body || {};

    if (!prompt && !proposedAction) {
      return NextResponse.json({ error: 'Prompt is required' }, { status: 400 });
    }

    const result = await handleErpAiAssistantRequest({
      workspaceId,
      prompt: String(prompt || ''),
      proposedAction,
      confirmed: Boolean(confirmed),
    });

    return NextResponse.json(result);
  } catch (err: any) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode || 403 }
      );
    }
    return NextResponse.json(
      { error: err.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
