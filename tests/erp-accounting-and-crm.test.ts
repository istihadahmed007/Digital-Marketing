import { describe, it, expect, beforeEach } from 'vitest';
import { initTestStore } from '@/lib/security/test-mock-store';
import { runWithTestAuth } from '@/lib/security/auth-context';
import {
  validateDoubleEntryLines,
  ensureChartOfAccountsSeeded,
  postJournalEntry,
  createCustomerInvoice,
  recordCustomerPayment,
  issueCustomerRefund,
  recordExpense,
  getFinancialReports,
} from '@/lib/actions/accounting';
import {
  createOrUpdateUnifiedCustomer,
  detectDuplicateCustomers,
} from '@/lib/actions/customers';
import { createTravelBooking, getTravelBookings } from '@/lib/actions/bookings';
import { createVisaApplication, advanceVisaApplicationStage } from '@/lib/actions/visas';

describe('Azraq Trips ERP — Double-Entry Accounting, Idempotent Payments & CRM/Travel/Visa', () => {
  const WS_ID = 'ws-azraq-fin-test';
  const ACCOUNTANT = {
    user: { id: 'acc-1', email: 'accounts@azraqtrips.com' },
    workspaceId: WS_ID,
    role: 'accountant' as const,
    memberships: [{ workspace_id: WS_ID, role: 'accountant' as const }],
  };
  const OWNER = {
    user: { id: 'owner-1', email: 'owner@azraqtrips.com' },
    workspaceId: WS_ID,
    role: 'owner' as const,
    memberships: [{ workspace_id: WS_ID, role: 'owner' as const }],
  };

  beforeEach(() => {
    initTestStore();
  });

  it('keeps the booked rate and reconciles two receipts with the booking', async () => {
    await runWithTestAuth(OWNER, async () => {
      const customer = await createOrUpdateUnifiedCustomer(WS_ID, {
        first_name: 'Sample', last_name: 'Travel', email: 'sample@example.test',
      });
      const contact_id = customer.customer!.id;
      const { booking } = await createTravelBooking(WS_ID, {
        contact_id, booking_type: 'flight', title: 'Dubai flight', destination: 'Dubai',
        travel_start_date: '2027-07-12', customer_price: 500, supplier_cost: 410,
        currency: 'USD', exchange_rate: 120, status: 'confirmed',
      });
      const input = {
        contact_id, booking_id: booking!.id, due_date: '2027-06-01',
        items: [{ description: 'Flight', quantity: 1, unit_price: 500 }],
      };
      for (const change of [{ contact_id: 'another' }, { exchange_rate: 1 }, { currency: 'BDT' }]) {
        expect((await createCustomerInvoice(WS_ID, { ...input, ...change })).success).toBe(false);
      }
      const { invoice } = await createCustomerInvoice(WS_ID, input);
      expect(invoice).toMatchObject({ currency: 'USD', exchange_rate: 120, balance_due: 500 });
      const payment = {
        invoice_id: invoice!.id, payment_method: 'bank_transfer' as const,
        amount: 200, idempotency_key: 'first-payment',
      };
      expect((await recordCustomerPayment(WS_ID, { ...payment, bank_account_id: 'missing' })).success).toBe(false);
      const first = await recordCustomerPayment(WS_ID, payment);
      expect(first.receipt).toMatchObject({ amount: 200, currency: 'USD' });
      expect((await getTravelBookings(WS_ID))[0].payment_status).toBe('partial');
      const last = await recordCustomerPayment(WS_ID, { ...payment, amount: 300, idempotency_key: 'final-payment' });
      expect(last.receipt).toMatchObject({ amount: 300, currency: 'USD' });
      expect((await getTravelBookings(WS_ID))[0].payment_status).toBe('paid');
      expect((await recordCustomerPayment(WS_ID, { ...payment, idempotency_key: 'extra-payment' })).success).toBe(false);
    });
  });

  it('enforces balanced double-entry accounting rules and rejects unbalanced journal entries', async () => {
    const unbalanced = await validateDoubleEntryLines([
      { account_id: 'acc-cash', debit: 1500, credit: 0 },
      { account_id: 'acc-rev', debit: 0, credit: 1400 },
    ]);
    expect(unbalanced.valid).toBe(false);
    expect(unbalanced.error).toContain('Unbalanced journal entry rejected');

    const balanced = await validateDoubleEntryLines([
      { account_id: 'acc-cash', debit: 25000, credit: 0 },
      { account_id: 'acc-rev', debit: 0, credit: 25000 },
    ]);
    expect(balanced.valid).toBe(true);
    expect(balanced.totalDebit).toBe(25000);
    expect(balanced.totalCredit).toBe(25000);

    await runWithTestAuth(ACCOUNTANT, async () => {
      const coa = await ensureChartOfAccountsSeeded(WS_ID);
      expect(coa.length).toBeGreaterThanOrEqual(10);

      const badPost = await postJournalEntry(WS_ID, {
        description: 'Unbalanced entry must fail',
        lines: [
          { account_id: coa[0].id, debit: 500, credit: 0 },
          { account_id: coa[1].id, debit: 0, credit: 400 },
        ],
      });
      expect(badPost.success).toBe(false);
    });
  });

  it('prevents duplicate payments, blocks overpayments, issues receipts, and records balanced GL entries', async () => {
    await runWithTestAuth(OWNER, async () => {
      const custRes = await createOrUpdateUnifiedCustomer(WS_ID, {
        first_name: 'Tariq',
        last_name: 'Mahmud',
        email: 'tariq@azraq.test',
        phone: '+8801811223344',
      });
      expect(custRes.success).toBe(true);
      const contactId = custRes.customer!.id;

      // 1. Issue Customer Invoice for BDT 60,000
      const invRes = await createCustomerInvoice(WS_ID, {
        contact_id: contactId,
        due_date: '2027-02-01',
        currency: 'BDT',
        items: [{ description: 'Dubai Package + Visa', quantity: 2, unit_price: 30000 }],
        issueImmediately: true,
      });
      expect(invRes.success).toBe(true);
      const invoice = invRes.invoice!;
      expect(invoice.total_amount).toBe(60000);
      expect(invoice.balance_due).toBe(60000);
      expect(invoice.journal_entry_id).toBeTruthy();

      // 2. Reject overpayment (> balance_due)
      const overpay = await recordCustomerPayment(WS_ID, {
        invoice_id: invoice.id,
        amount: 75000,
        payment_method: 'bkash',
        idempotency_key: 'pay-over-1',
      });
      expect(overpay.success).toBe(false);
      expect(overpay.error).toContain('exceeds invoice balance due');

      // 3. Record valid partial payment with idempotency_key
      const pay1 = await recordCustomerPayment(WS_ID, {
        invoice_id: invoice.id,
        amount: 25000,
        payment_method: 'bank_transfer',
        idempotency_key: 'pay-unique-001',
      });
      expect(pay1.success).toBe(true);
      expect(pay1.payment?.amount).toBe(25000);
      expect(pay1.receipt?.receipt_number).toContain('AZR-RCP-');
      expect(pay1.duplicatePrevented).toBeFalsy();

      // 4. Retry exact same payment idempotency key -> blocked!
      const duplicatePay = await recordCustomerPayment(WS_ID, {
        invoice_id: invoice.id,
        amount: 25000,
        payment_method: 'bank_transfer',
        idempotency_key: 'pay-unique-001',
      });
      expect(duplicatePay.success).toBe(false);
      expect(duplicatePay.duplicatePrevented).toBe(true);
      expect(duplicatePay.payment?.id).toBe(pay1.payment?.id);

      // 5. Record expense and verify P&L & Cash-Flow reports
      const expRes = await recordExpense(WS_ID, {
        title: 'Gulshan Office Rent',
        category: 'rent_utilities',
        amount: 5000,
        payment_method: 'bank_transfer',
        payment_status: 'paid',
      });
      expect(expRes.success).toBe(true);

      // 6. Issue partial refund
      const refundRes = await issueCustomerRefund(WS_ID, {
        payment_id: pay1.payment!.id,
        amount: 5000,
        reason: 'Date change fee adjustment',
        idempotency_key: 'refund-001',
      });
      expect(refundRes.success).toBe(true);

      const reports = await getFinancialReports(WS_ID, '2020-01-01', '2030-12-31');
      // 60,000 invoiced revenue minus 5,000 contra-revenue refund = 55,000 net revenue
      expect(reports.profitAndLoss.totalRevenueBdt).toBe(55000);
      expect(reports.profitAndLoss.totalOperatingExpensesBdt).toBe(5000);
      expect(reports.cashFlow.inboundCustomerPaymentsBdt).toBe(25000);
      expect(reports.cashFlow.outboundRefundsBdt).toBe(5000);
      expect(reports.cashFlow.outboundExpensesBdt).toBe(5000);
    });
  });

  it('detects duplicate customers and manages bookings profitability and visa stage transitions', async () => {
    await runWithTestAuth(OWNER, async () => {
      const c1 = await createOrUpdateUnifiedCustomer(WS_ID, {
        first_name: 'Sadia',
        last_name: 'Islam',
        email: 'sadia.travel@gmail.com',
        phone: '+8801911223344',
        passport_number: 'A12345678',
      });
      expect(c1.success).toBe(true);

      // Detect duplicate by normalized phone or passport
      const dups = await detectDuplicateCustomers(WS_ID, {
        phone: '01911223344',
        passport_number: 'a12345678',
      });
      expect(dups).toHaveLength(1);
      expect(dups[0].matchReasons).toContain('phone');
      expect(dups[0].matchReasons).toContain('passport_number');

      // Booking calculates profitability accurately
      const bookingRes = await createTravelBooking(WS_ID, {
        contact_id: c1.customer!.id,
        booking_type: 'flight',
        title: 'DAC -> DXB Emirates Return',
        destination: 'Dubai',
        travel_start_date: '2027-03-01',
        customer_price: 78000,
        supplier_cost: 68500,
        status: 'confirmed',
      });
      expect(bookingRes.success).toBe(true);
      expect(bookingRes.booking!.customer_price - bookingRes.booking!.supplier_cost).toBe(9500);

      // Visa application & stage transition
      const visaRes = await createVisaApplication(WS_ID, {
        contact_id: c1.customer!.id,
        country: 'UAE',
        visa_category: 'tourist',
        applicant_name: 'Sadia Islam',
        passport_number: 'A12345678',
        service_charge: 18000,
        embassy_fee: 9000,
      });
      expect(visaRes.success).toBe(true);
      expect(visaRes.visa?.total_fee).toBe(27000);

      const stageUpdate = await advanceVisaApplicationStage(WS_ID, visaRes.visa!.id, {
        next_stage: 'approved',
        status: 'approved',
        note: 'E-visa PDF received',
      });
      expect(stageUpdate.success).toBe(true);
    });
  });
});
