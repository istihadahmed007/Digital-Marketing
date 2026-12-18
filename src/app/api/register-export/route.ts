import { getAuthorizedWorkspace } from '@/lib/security/auth-context';
import { registerDb } from '@/lib/erp/register-db';
export async function GET() {
  const session = await getAuthorizedWorkspace({
    requiredPermission: 'settings:manage',
  }).catch(() => null);
  if (!session) return new Response(null, { status: 403 });
  const db = registerDb();
  if (!db) return new Response(null, { status: 503 });
  const { data, error, count } = await db
    .from('digi_records')
    .select('*', { count: 'exact' })
    .eq('workspace_id', session.workspaceId)
    .order('id');
  if (error || !data || count !== data.length)
    return new Response('Export unavailable or incomplete', { status: 503 });
  const audit = await db
    .from('security_audit_logs')
    .insert({
      workspace_id: session.workspaceId,
      actor_user_id: session.user.id,
      actor_role: session.role,
      action: 'register.export',
      entity_type: 'digi_records',
      summary: 'Register export',
    });
  if (audit.error) return new Response(null, { status: 503 });
  return Response.json(
    {
      version: 1,
      workspace: session.workspaceId,
      exportedAt: new Date().toISOString(),
      records: data,
    },
    {
      headers: {
        'Cache-Control': 'private, no-store',
        'Content-Disposition': 'attachment; filename="digi-registers.json"',
      },
    },
  );
}
