import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
export function registerDb() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return null;
  return createAdminClient();
}
