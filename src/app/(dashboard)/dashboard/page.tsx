import { createClient } from '@/lib/supabase/server';
import React from 'react';
import { cookies } from 'next/headers';
import { getUserWorkspaces } from '@/lib/actions/workspaces';
import { getErpOverviewSnapshot } from '@/lib/actions/erp-overview';
import { DashboardOverview } from '@/components/dashboard/DashboardOverview';
import { EmptyState } from '@/components/crm/EmptyState';

export default async function DashboardPage() {
  const cookieStore = await cookies();
  const workspaces = await getUserWorkspaces();
  const preferredId = cookieStore.get('nexusmark_active_workspace')?.value;
  const activeWorkspace = workspaces.find(w => w.id === preferredId) || workspaces[0];

  if (!activeWorkspace) {
    return (
      <div className="py-12">
        <EmptyState
          iconName="building"
          title="No Active Workspace Selected"
          description="Create or join your Azraq Trips business workspace to view operations, customers, bookings, and accounting."
          actionLabel="Create Workspace"
          actionHref="/workspaces/new"
        />
      </div>
    );
  }

  const activeWsId = activeWorkspace.id;
  const [snapshot, audit] = await Promise.all([
    getErpOverviewSnapshot(activeWsId, '30d'),
    latestAudit(activeWsId),
  ]);

  return (
    <DashboardOverview
      initialSnapshot={snapshot}
      audit={audit}
      role={activeWorkspace.membershipRole}
    />
  );
}

async function latestAudit(workspaceId: string) {
  try {
    const db = await createClient();
    if (!db) return undefined;
    const { data, error } = await db.from('seo_audits')
      .select('health_score,pages_crawled,issues_count,completed_at,website:seo_websites(domain)')
      .eq('workspace_id', workspaceId)
      .eq('crawl_status', 'completed')
      .gt('pages_crawled', 0)
      .not('health_score', 'is', null)
      .order('completed_at', { ascending: false, nullsFirst: false })
      .limit(1).maybeSingle();
    if (error) return undefined;
    if (!data) return null;
    const site = Array.isArray(data.website) ? data.website[0] : data.website;
    return {
      domain: site?.domain || 'Website',
      score: data.health_score,
      pages: data.pages_crawled,
      issues: data.issues_count,
      date: data.completed_at,
    };
  } catch {
    return undefined;
  }
}
