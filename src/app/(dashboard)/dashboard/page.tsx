import React from 'react';
import { cookies } from 'next/headers';
import { getUserWorkspaces } from '@/lib/actions/workspaces';
import { getErpOverviewSnapshot } from '@/lib/actions/erp-overview';
import { ErpOverviewClient } from '@/components/dashboard/ErpOverviewClient';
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
  const snapshot = await getErpOverviewSnapshot(activeWsId, '30d');

  return (
    <ErpOverviewClient
      initialSnapshot={snapshot}
      workspaceId={activeWsId}
      workspaceName={activeWorkspace?.name || 'NexusERP'}
    />
  );
}
