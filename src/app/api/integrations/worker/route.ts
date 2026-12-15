import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getTestStore } from '@/lib/security/test-mock-store';
import { verifyCronAuthorization } from '@/lib/automations/worker-auth';
import { processPendingIntegrationJobs } from '@/lib/integrations/nexusconnect';

/**
 * Secured NexusConnect Background Job Processor Endpoint
 * Uses CRON_SECRET Bearer token verification.
 */
export async function GET(request: NextRequest) {
  const authCheck = verifyCronAuthorization(
    request.headers.get('authorization'),
    process.env.CRON_SECRET
  );
  if (!authCheck.authorized) {
    return NextResponse.json(
      { success: false, error: authCheck.error },
      { status: authCheck.statusCode }
    );
  }

  const adminSupabase = getTestStore() ? undefined : createAdminClient();
  if (!adminSupabase && process.env.NODE_ENV !== 'test') {
    return NextResponse.json(
      { success: false, error: 'Database service unconfigured.' },
      { status: 500 }
    );
  }

  const summary = await processPendingIntegrationJobs({ limit: 25 }, adminSupabase);

  return NextResponse.json({
    success: true,
    ...summary,
    timestamp: new Date().toISOString(),
  });
}
