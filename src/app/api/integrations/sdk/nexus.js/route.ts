import { NextResponse } from 'next/server';
import { getNexusWebsiteSdkScriptSource } from '@/lib/integrations/nexusconnect';

/**
 * Public NexusConnect Phase 1 Browser SDK Script
 * Embed via:
 *   <script src="https://your-erp-domain/api/integrations/sdk/nexus.js" data-api-key="nc_live_..." async></script>
 */
export async function GET() {
  const source = getNexusWebsiteSdkScriptSource();
  return new NextResponse(source, {
    status: 200,
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
