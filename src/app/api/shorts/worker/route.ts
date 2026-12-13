import { NextRequest, NextResponse } from 'next/server';
import {
  processNextRenderingJob,
  processDueScheduledPublishingJobs,
} from '@/lib/../workers/video-processor';
import { verifyCronAuthorization } from '@/lib/automations/worker-auth';

export const maxDuration = 300;

export async function POST(request: NextRequest) {
  try {
    const authCheck = verifyCronAuthorization(
      request.headers.get('authorization'),
      process.env.CRON_SECRET
    );
    if (!authCheck.authorized) {
      return NextResponse.json(
        { error: authCheck.error },
        { status: authCheck.statusCode }
      );
    }

    const renderResult = await processNextRenderingJob();
    const scheduleResult = await processDueScheduledPublishingJobs();

    return NextResponse.json({
      success: true,
      rendering: renderResult,
      publishing: scheduleResult,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
