import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { initTestStore } from '@/lib/security/test-mock-store';
import {
  runWithTestAuth,
  runWithTestCustomerAuth,
  AuthorizationError,
  roleHasPermission,
} from '@/lib/security/auth-context';
import {
  getUnifiedCustomers,
  createOrUpdateUnifiedCustomer,
} from '@/lib/actions/customers';
import {
  getInvoices,
  issueCustomerRefund,
} from '@/lib/actions/accounting';
import { createTravelBooking } from '@/lib/actions/bookings';
import {
  getCustomerPortalDashboard,
  respondToPortalQuotation,
  uploadCustomerPortalDocument,
} from '@/lib/actions/portal';
import { isFakeDemoContact } from '@/lib/erp/demo-filter';

describe('Azraq Trips ERP — RBAC, Customer Isolation & Security Audit', () => {
  const WS_ID = 'ws-azraq-sec-test';

  beforeEach(() => {
    initTestStore();
  });

  it('enforces server-side RBAC role permissions across ERP modules', async () => {
    expect(roleHasPermission('customer', 'overview:read')).toBe(false);
    expect(roleHasPermission('customer', 'customers:read')).toBe(false);
    expect(roleHasPermission('sales', 'accounting:write')).toBe(false);
    expect(roleHasPermission('sales', 'refunds:write')).toBe(false);
    expect(roleHasPermission('visa_officer', 'visas:write')).toBe(true);
    expect(roleHasPermission('visa_officer', 'invoices:write')).toBe(false);
    expect(roleHasPermission('marketing', 'invoices:read')).toBe(false);
    expect(roleHasPermission('accountant', 'refunds:write')).toBe(true);
    expect(roleHasPermission('accountant', 'settings:manage')).toBe(false);
    expect(roleHasPermission('admin', 'automations:publish')).toBe(true);
    expect(roleHasPermission('marketing', 'automations:publish')).toBe(false);

    // Customer role cannot call internal ERP staff actions
    await expect(
      runWithTestAuth(
        {
          user: { id: 'cust-user-1', email: 'traveler@gmail.com' },
          workspaceId: WS_ID,
          role: 'customer',
          memberships: [{ workspace_id: WS_ID, role: 'customer' }],
        },
        () => getUnifiedCustomers(WS_ID)
      )
    ).rejects.toBeInstanceOf(AuthorizationError);

    // Marketing employee cannot view accounting invoices
    await expect(
      runWithTestAuth(
        {
          user: { id: 'mkt-staff-1', email: 'marketing@azraqtrips.com' },
          workspaceId: WS_ID,
          role: 'marketing',
          memberships: [{ workspace_id: WS_ID, role: 'marketing' }],
        },
        () => getInvoices(WS_ID)
      )
    ).rejects.toBeInstanceOf(AuthorizationError);

    // Sales staff cannot issue financial refunds
    const refundAttempt = await runWithTestAuth(
      {
        user: { id: 'sales-1', email: 'sales@azraqtrips.com' },
        workspaceId: WS_ID,
        role: 'sales',
        memberships: [{ workspace_id: WS_ID, role: 'sales' }],
      },
      () =>
        issueCustomerRefund(WS_ID, {
          payment_id: 'non-existent',
          amount: 500,
          reason: 'Unauthorized refund test',
          idempotency_key: 'unauth-refund-1',
        })
    );
    expect(refundAttempt.success).toBe(false);
    expect(refundAttempt.error).toContain('Forbidden');
  });

  it('isolates customer portal records and redacts supplier cost, internal notes, and private documents', async () => {
    const store = initTestStore();

    const ownerSession = {
      user: { id: 'owner-1', email: 'owner@azraqtrips.com' },
      workspaceId: WS_ID,
      role: 'owner' as const,
      memberships: [{ workspace_id: WS_ID, role: 'owner' as const }],
    };

    const custARes = await runWithTestAuth(ownerSession, () =>
      createOrUpdateUnifiedCustomer(WS_ID, {
        first_name: 'Farhana',
        last_name: 'Ahmed',
        email: 'farhana@customer.com',
        phone: '+8801711000001',
        portal_enabled: true,
      })
    );
    const custBRes = await runWithTestAuth(ownerSession, () =>
      createOrUpdateUnifiedCustomer(WS_ID, {
        first_name: 'Kamal',
        last_name: 'Hossain',
        email: 'kamal@customer.com',
        phone: '+8801711000002',
        portal_enabled: true,
      })
    );
    const custA = custARes.customer!;
    const custB = custBRes.customer!;

    // Seed booking for Customer A with supplier cost & internal notes, and booking for Customer B
    await runWithTestAuth(ownerSession, () =>
      createTravelBooking(WS_ID, {
        contact_id: custA.id,
        booking_type: 'umrah_package',
        title: 'Umrah Executive 10 Days',
        destination: 'Makkah & Madinah',
        travel_start_date: '2027-01-15',
        customer_price: 185000,
        supplier_cost: 140000,
        internal_notes: 'SECRET INTERNAL MARGIN NOTE',
        customer_notes: 'Airport transfer included',
        status: 'confirmed',
      })
    );
    await runWithTestAuth(ownerSession, () =>
      createTravelBooking(WS_ID, {
        contact_id: custB.id,
        booking_type: 'flight',
        title: 'Dhaka to London Private Ticket',
        destination: 'London',
        travel_start_date: '2027-02-01',
        customer_price: 95000,
        supplier_cost: 82000,
        internal_notes: 'CUST B SECRET',
      })
    );

    // Seed Quotation for Customer B & Internal + Customer documents
    store.quotations.set(WS_ID, [
      {
        id: 'quote-b-1',
        workspace_id: WS_ID,
        quote_number: 'QT-B-001',
        contact_id: custB.id,
        enquiry_id: null,
        deal_id: null,
        title: 'Customer B Quote',
        service_type: 'tour_package',
        status: 'sent',
        currency: 'BDT',
        exchange_rate: 1,
        subtotal: 50000,
        discount_amount: 0,
        tax_amount: 0,
        total_amount: 50000,
        valid_until: null,
        customer_notes: null,
        internal_notes: 'Confidential margin',
        terms_and_conditions: null,
        sent_at: null,
        accepted_at: null,
        assigned_to: null,
        created_by: 'owner-1',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ]);

    store.documents.set(WS_ID, [
      {
        id: 'doc-public-a',
        workspace_id: WS_ID,
        contact_id: custA.id,
        booking_id: null,
        visa_application_id: null,
        invoice_id: null,
        supplier_id: null,
        title: 'Flight Ticket PDF',
        category: 'ticket',
        file_name: 'ticket.pdf',
        file_url: 'https://storage.azraqtrips.com/ticket.pdf',
        mime_type: 'application/pdf',
        file_size_bytes: 1024,
        visibility: 'customer',
        uploaded_by_portal: false,
        uploaded_by: 'owner-1',
        notes: 'Customer copy',
        created_at: new Date().toISOString(),
      },
      {
        id: 'doc-internal-a',
        workspace_id: WS_ID,
        contact_id: custA.id,
        booking_id: null,
        visa_application_id: null,
        invoice_id: null,
        supplier_id: null,
        title: 'Supplier Cost Sheet Internal',
        category: 'contract',
        file_name: 'supplier-cost.pdf',
        file_url: 'https://storage.azraqtrips.com/internal.pdf',
        mime_type: 'application/pdf',
        file_size_bytes: 1024,
        visibility: 'internal',
        uploaded_by_portal: false,
        uploaded_by: 'owner-1',
        notes: 'Do not share',
        created_at: new Date().toISOString(),
      },
    ]);

    const portalResult = await runWithTestCustomerAuth(
      {
        user: { id: 'portal-uid-a', email: custA.email },
        workspaceId: WS_ID,
        contactId: custA.id,
        customerName: 'Farhana Ahmed',
      },
      () => getCustomerPortalDashboard()
    );

    expect(portalResult.success).toBe(true);
    const data = portalResult.data!;
    expect(data.bookings).toHaveLength(1);
    expect(data.bookings[0].title).toBe('Umrah Executive 10 Days');
    expect((data.bookings[0] as any).supplier_cost).toBeUndefined();
    expect((data.bookings[0] as any).internal_notes).toBeUndefined();
    expect((data.bookings[0] as any).profit_margin).toBeUndefined();

    expect(data.documents).toHaveLength(1);
    expect(data.documents[0].title).toBe('Flight Ticket PDF');

    expect(data.quotations).toHaveLength(0);
    const crossTenantQuoteAttempt = await runWithTestCustomerAuth(
      {
        user: { id: 'portal-uid-a', email: custA.email },
        workspaceId: WS_ID,
        contactId: custA.id,
        customerName: 'Farhana Ahmed',
      },
      () => respondToPortalQuotation('quote-b-1', 'accepted')
    );
    expect(crossTenantQuoteAttempt.success).toBe(false);

    // Customer A cannot upload javascript: XSS document URLs
    const xssUpload = await runWithTestCustomerAuth(
      {
        user: { id: 'portal-uid-a', email: custA.email },
        workspaceId: WS_ID,
        contactId: custA.id,
        customerName: 'Farhana Ahmed',
      },
      () =>
        uploadCustomerPortalDocument({
          title: 'Bad link',
          category: 'passport',
          fileName: 'bad.pdf',
          fileUrl: 'javascript:alert(1)',
        })
    );
    expect(xssUpload.success).toBe(false);
    expect(xssUpload.error).toContain('http');
  });

  it('excludes synthetic demo/fake contact records from production customer lists', async () => {
    const store = initTestStore();
    store.contacts.set(WS_ID, [
      {
        id: 'demo-1',
        workspace_id: WS_ID,
        first_name: 'Demo',
        last_name: 'User',
        email: 'alex@nexusmark.local',
        lifecycle_stage: 'lead',
        lead_status: 'new',
        lead_score: 50,
        consent_status: 'opted_in',
        tags: [],
        is_demo: true,
        is_archived: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      } as any,
      {
        id: 'real-1',
        workspace_id: WS_ID,
        first_name: 'Nusrat',
        last_name: 'Jahan',
        email: 'nusrat@dhaka.com',
        lifecycle_stage: 'customer',
        lead_status: 'customer',
        lead_score: 90,
        consent_status: 'opted_in',
        tags: [],
        is_demo: false,
        is_archived: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      } as any,
    ]);

    expect(isFakeDemoContact({ email: 'demo@example.com', is_demo: false })).toBe(true);
    expect(isFakeDemoContact({ email: 'client@gmail.com', is_demo: false })).toBe(false);

    const res = await runWithTestAuth(
      {
        user: { id: 'owner-1', email: 'owner@azraqtrips.com' },
        workspaceId: WS_ID,
        role: 'owner',
        memberships: [{ workspace_id: WS_ID, role: 'owner' }],
      },
      () => getUnifiedCustomers(WS_ID)
    );
    expect(res.customers).toHaveLength(1);
    expect(res.customers[0].email).toBe('nusrat@dhaka.com');
  });

  it('enforces RLS, staff-only is_workspace_member allowlist, balanced journal trigger, and idempotency indexes in ERP SQL migration', () => {
    const sqlPath = path.resolve(
      __dirname,
      '../supabase/migrations/20261213000001_azraq_erp_platform_and_security.sql'
    );
    const sql = fs.readFileSync(sqlPath, 'utf-8').toLowerCase();

    expect(sql).toContain('create or replace function public.is_workspace_member');
    expect(sql).toContain('and is_active = true');
    expect(sql).toContain('create or replace function public.has_workspace_role');
    expect(sql).toContain('create or replace function public.is_portal_customer_of_contact');
    expect(sql).toContain('verify_journal_entry_balance');
    expect(sql).toContain('constraint balanced_journal_entry check (total_debit = total_credit)');
    expect(sql).toContain('unique_workspace_payment_idempotency');
    expect(sql).toContain('alter table public.journal_entries enable row level security');
    expect(sql).toContain('alter table public.payments enable row level security');
    expect(sql).toContain('alter table public.visa_applications enable row level security');
    expect(sql).toContain('alter table public.travel_bookings enable row level security');
    expect(sql).toContain('alter table public.security_audit_logs enable row level security');
    expect(sql).toContain('workflow_action_idempotency');
  });
});
