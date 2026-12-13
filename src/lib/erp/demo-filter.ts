import { Contact } from '@/lib/types/crm';

export function isFakeDemoContact(contact: Pick<Contact, 'email' | 'is_demo'>): boolean {
  if (contact.is_demo) return true;
  const email = (contact.email || '').toLowerCase();
  return (
    email.endsWith('@nexusmark.local') ||
    email.endsWith('@example.invalid') ||
    email === 'demo@example.com'
  );
}
