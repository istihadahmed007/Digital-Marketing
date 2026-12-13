'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  getAuthorizedWorkspace,
  getAuthorizedCustomerPortal,
} from '@/lib/security/auth-context';
import { getTestStore } from '@/lib/security/test-mock-store';
import { ErpNotification } from '@/lib/types/erp';
import crypto from 'crypto';

export async function getInternalNotifications(
  workspaceId?: string
): Promise<ErpNotification[]> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
    });

    const testStore = getTestStore();
    if (testStore) {
      const list = testStore.notifications.get(session.workspaceId) || [];
      return list.filter(
        (n) =>
          n.audience === 'internal' &&
          (!n.recipient_user_id || n.recipient_user_id === session.user.id)
      );
    }

    const supabase = await createClient();
    if (!supabase) return [];

    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('audience', 'internal')
      .order('created_at', { ascending: false })
      .limit(25);

    if (error || !data) return [];
    return (data as ErpNotification[]).filter(
      (n) => !n.recipient_user_id || n.recipient_user_id === session.user.id
    );
  } catch {
    return [];
  }
}

export async function markInternalNotificationRead(
  workspaceId: string,
  notificationId: string
): Promise<{ success: boolean }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
    });

    const testStore = getTestStore();
    if (testStore) {
      const list = testStore.notifications.get(session.workspaceId) || [];
      const updated = list.map((n) =>
        n.id === notificationId && n.audience === 'internal'
          ? { ...n, is_read: true }
          : n
      );
      testStore.notifications.set(session.workspaceId, updated);
      return { success: true };
    }

    const supabase = await createClient();
    if (!supabase) return { success: false };

    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('workspace_id', session.workspaceId)
      .eq('id', notificationId)
      .eq('audience', 'internal');

    return { success: true };
  } catch {
    return { success: false };
  }
}

export async function createNotificationRecord(params: {
  workspaceId: string;
  audience: 'internal' | 'customer';
  category: ErpNotification['category'];
  title: string;
  message: string;
  actionUrl?: string | null;
  recipientUserId?: string | null;
  contactId?: string | null;
}): Promise<ErpNotification | null> {
  const item: ErpNotification = {
    id: crypto.randomUUID(),
    workspace_id: params.workspaceId,
    recipient_user_id: params.recipientUserId || null,
    contact_id: params.contactId || null,
    audience: params.audience,
    category: params.category,
    title: params.title,
    message: params.message,
    action_url: params.actionUrl || null,
    is_read: false,
    created_at: new Date().toISOString(),
  };

  const testStore = getTestStore();
  if (testStore) {
    const list = testStore.notifications.get(params.workspaceId) || [];
    list.unshift(item);
    testStore.notifications.set(params.workspaceId, list);
    return item;
  }

  try {
    const db = createAdminClient() || (await createClient());
    if (!db) return null;
    const { data } = await db
      .from('notifications')
      .insert({
        workspace_id: item.workspace_id,
        recipient_user_id: item.recipient_user_id,
        contact_id: item.contact_id,
        audience: item.audience,
        category: item.category,
        title: item.title,
        message: item.message,
        action_url: item.action_url,
        is_read: false,
      })
      .select('*')
      .single();
    return (data as ErpNotification) || null;
  } catch {
    return null;
  }
}

export async function getCustomerPortalNotifications(): Promise<ErpNotification[]> {
  try {
    const portalSession = await getAuthorizedCustomerPortal();
    const testStore = getTestStore();
    if (testStore) {
      const list = testStore.notifications.get(portalSession.workspaceId) || [];
      return list.filter(
        (n) =>
          n.audience === 'customer' && n.contact_id === portalSession.contactId
      );
    }

    const db = createAdminClient() || (await createClient());
    if (!db) return [];
    const { data, error } = await db
      .from('notifications')
      .select('*')
      .eq('workspace_id', portalSession.workspaceId)
      .eq('contact_id', portalSession.contactId)
      .eq('audience', 'customer')
      .order('created_at', { ascending: false })
      .limit(30);

    if (error || !data) return [];
    return data as ErpNotification[];
  } catch {
    return [];
  }
}

export async function markCustomerNotificationRead(
  notificationId: string
): Promise<{ success: boolean }> {
  try {
    const portalSession = await getAuthorizedCustomerPortal();
    const testStore = getTestStore();
    if (testStore) {
      const list = testStore.notifications.get(portalSession.workspaceId) || [];
      testStore.notifications.set(
        portalSession.workspaceId,
        list.map((n) =>
          n.id === notificationId &&
          n.audience === 'customer' &&
          n.contact_id === portalSession.contactId
            ? { ...n, is_read: true }
            : n
        )
      );
      return { success: true };
    }

    const db = createAdminClient() || (await createClient());
    if (!db) return { success: false };
    await db
      .from('notifications')
      .update({ is_read: true })
      .eq('workspace_id', portalSession.workspaceId)
      .eq('contact_id', portalSession.contactId)
      .eq('audience', 'customer')
      .eq('id', notificationId);
    return { success: true };
  } catch {
    return { success: false };
  }
}
