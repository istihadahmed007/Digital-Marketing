import { ActiveWorkspace } from '@/components/dashboard/ActiveWorkspace';
import '@/components/dashboard/operations.css';
import React from 'react';
import { cookies } from 'next/headers';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { SupabaseConfigBanner } from '@/components/config/SupabaseConfigBanner';
import { getSupabaseEnv } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import { getUserWorkspaces } from '@/lib/actions/workspaces';
import { Workspace, WorkspaceRole } from '@/lib/types/crm';
import { isInternalStaffRole, ROLE_PERMISSIONS } from '@/lib/security/auth-context';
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
      .select('*')
      .eq('user_id', user.id);

    const staffMemberships = (memberRows || []).filter((m: any) =>
      m.is_active !== false && isInternalStaffRole(m.role as WorkspaceRole)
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

    const activeId = workspaces.find(w => w.id === cookieWorkspaceId)?.id || workspaces[0].id;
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

  const currentWorkspace =
    workspaces.find((w) => w.id === cookieWorkspaceId) || workspaces[0];

  return (
    <div className="az-shell flex flex-col md:flex-row h-screen overflow-hidden text-[#111C16] dark:text-[#EDF3EF] font-sans relative bg-[#F7F9F8] dark:bg-[#0D1511]">
      {/* Workspace navigation */}
      <Sidebar
        workspaces={workspaces}
        currentWorkspaceId={currentWorkspace?.id}
        permissions={Array.from(ROLE_PERMISSIONS[userRole])}
      />

      {/* Main ERP Workspace Viewport */}
      <div className="az-surface flex-1 flex flex-col min-w-0 h-full overflow-hidden relative z-10 bg-white dark:bg-[#111B16] md:my-2.5 md:mr-2.5 md:rounded-2xl md:border md:border-[#E5EAE7] dark:md:border-white/10 md:shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
        <Header
          userEmail={userEmail}
          workspaceName={currentWorkspace?.name}
          workspaceId={currentWorkspace?.id}
          userRole={userRole}
        />

        <SupabaseConfigBanner isConfigured={isConfigured} />

        <main className="flex-1 overflow-y-auto px-4 sm:px-6 pb-8">
          <div className="ui-page max-w-[1440px] mx-auto pt-6 sm:pt-8"><ActiveWorkspace id={currentWorkspace.id}>{children}</ActiveWorkspace></div>
        </main>
      </div>
    </div>
  );
}
