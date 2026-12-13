import React from 'react';
import { cookies } from 'next/headers';
import { getUserWorkspaces, getWorkspaceMembers } from '@/lib/actions/workspaces';
import { EmptyState } from '@/components/crm/EmptyState';
import { WorkspaceSettingsClient } from '@/components/settings/WorkspaceSettingsClient';

export default async function WorkspaceSettingsPage() {
  const cookieStore = await cookies();
  const workspaces = await getUserWorkspaces();
  const activeWsId =
    cookieStore.get('nexusmark_active_workspace')?.value || workspaces[0]?.id;

  const currentWorkspace =
    workspaces.find((w) => w.id === activeWsId) || workspaces[0];

  if (!activeWsId || !currentWorkspace) {
    return (
      <div className="py-12">
        <EmptyState
          iconName="building"
          title="No Active Workspace Selected"
          description="Create or select your Azraq Trips workspace to configure team roles and business settings."
          actionLabel="Create Workspace"
          actionHref="/workspaces/new"
        />
      </div>
    );
  }

  const members = await getWorkspaceMembers(currentWorkspace.id);

  return (
    <WorkspaceSettingsClient
      currentWorkspace={currentWorkspace}
      members={members}
    />
  );
}
