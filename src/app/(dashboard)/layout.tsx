import React from 'react';
import { cookies } from 'next/headers';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { SupabaseConfigBanner } from '@/components/config/SupabaseConfigBanner';
import { getSupabaseEnv } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import { getUserWorkspaces } from '@/lib/actions/workspaces';
import { Workspace, WorkspaceRole } from '@/lib/types/crm';
import { isInternalStaffRole } from '@/lib/security/auth-context';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isConfigured } = getSupabaseEnv();
  const supabase = await createClient();

  let userEmail = 'admin@azraqtrips.com';
  let userRole: WorkspaceRole = 'owner';
  let workspaces: Workspace[] = [];

  const cookieStore = await cookies();
  const cookieWorkspaceId = cookieStore.get('nexusmark_active_workspace')?.value;

  if (isConfigured && supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      redirect('/login');
    }

    userEmail = user.email || '';

    // Check internal staff memberships (strictly exclude 'customer' portal-only users)
    const { data: memberRows } = await supabase
      .from('workspace_members')
      .select('workspace_id, role')
      .eq('user_id', user.id);

    const staffMemberships = (memberRows || []).filter((m: any) =>
      isInternalStaffRole(m.role as WorkspaceRole)
    );

    if (staffMemberships.length === 0) {
      // Check if user is a portal customer — route them cleanly to /portal/account instead of internal ERP!
      const { data: portalContact } = await supabase
        .from('contacts')
        .select('id')
        .eq('portal_user_id', user.id)
        .maybeSingle();

      if (portalContact || (memberRows && memberRows.some((m: any) => m.role === 'customer'))) {
        redirect('/portal/account');
      }

      redirect('/workspaces/new');
    }

    workspaces = await getUserWorkspaces();
    if (workspaces.length === 0) {
      redirect('/workspaces/new');
    }

    const activeId = cookieWorkspaceId || workspaces[0]?.id;
    const activeMembership =
      staffMemberships.find((m: any) => String(m.workspace_id) === activeId) ||
      staffMemberships[0];
    if (activeMembership) {
      userRole = activeMembership.role as WorkspaceRole;
    }
  } else {
    workspaces = [
      {
        id: 'ws-default',
        name: 'Azraq Trips',
        slug: 'azraq-trips',
        default_currency: 'BDT',
        timezone: 'Asia/Dhaka',
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
    ];
  }

  const activeWsId = cookieWorkspaceId || workspaces[0]?.id;
  const currentWorkspace =
    workspaces.find((w) => w.id === activeWsId) || workspaces[0];

  return (
    <div className="flex flex-col md:flex-row h-screen overflow-hidden text-slate-900 dark:text-slate-100 font-sans relative bg-gradient-to-br from-[#F3F8FE] via-[#FFFFFF] to-[#E6F2FE] dark:from-[#091224] dark:via-[#0F1D36] dark:to-[#091224]">
      {/* Persistent 14-Module ERP Sidebar */}
      <Sidebar
        workspaces={workspaces}
        currentWorkspaceId={activeWsId}
        userEmail={userEmail}
        userRole={userRole}
      />

      {/* Main ERP Workspace Viewport */}
      <div className="flex-1 flex flex-col h-full overflow-hidden relative z-10">
        <Header
          userEmail={userEmail}
          workspaceName={currentWorkspace?.name}
          workspaceId={currentWorkspace?.id}
          userRole={userRole}
        />

        <SupabaseConfigBanner isConfigured={isConfigured} />

        <main className="flex-1 overflow-y-auto px-4 sm:px-6 md:px-7 pb-8">
          <div className="max-w-7xl mx-auto">{children}</div>
        </main>
      </div>
    </div>
  );
}
