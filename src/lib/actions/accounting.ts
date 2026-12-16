'use server';

import { createClient } from '@/lib/supabase/server';
import {
  getAuthorizedWorkspace,
  recordSecurityAuditLog,
} from '@/lib/security/auth-context';
import { getTestStore } from '@/lib/security/test-mock-store';
import { createNotificationRecord } from '@/lib/actions/notifications';
import {
  AccountType,
  ChartOfAccount,
  BankCashAccount,
  JournalEntry,
  JournalEntryLine,
  JournalReferenceType,
  Invoice,
  InvoiceItem,
  InvoiceStatus,
  Payment,
  PaymentMethod,
  Receipt,
  RefundRecord,
  Expense,
  ExpenseCategory,
  SupplierPayable,
  ProfitAndLossReport,
  CashFlowReport,
} from '@/lib/types/erp';
import { revalidatePath } from 'next/cache';
import crypto from 'crypto';

const DEFAULT_COA_SEED: Array<{
  code: string;
  name: string;
  account_type: AccountType;
  subtype: string;
}> = [
  { code: '1000', name: 'Cash on Hand (BDT)', account_type: 'asset', subtype: 'cash' },
  { code: '1010', name: 'Operating Bank Account (BDT)', account_type: 'asset', subtype: 'bank' },
  { code: '1020', name: 'Mobile Financial Services (bKash / Nagad)', account_type: 'asset', subtype: 'mobile_banking' },
  { code: '1100', name: 'Accounts Receivable (Customers)', account_type: 'asset', subtype: 'accounts_receivable' },
  { code: '2000', name: 'Accounts Payable (Suppliers)', account_type: 'liability', subtype: 'accounts_payable' },
  { code: '2100', name: 'Customer Advances & Unearned Deposits', account_type: 'liability', subtype: 'unearned_revenue' },
  { code: '3000', name: 'Owner Capital & Retained Equity', account_type: 'equity', subtype: 'owner_equity' },
  { code: '4000', name: 'Travel, Flight & Tour Package Revenue', account_type: 'revenue', subtype: 'sales_revenue' },
  { code: '4010', name: 'Visa Processing & Consultancy Revenue', account_type: 'revenue', subtype: 'visa_revenue' },
  { code: '4900', name: 'Sales Refunds & Allowances', account_type: 'revenue', subtype: 'sales_refunds' },
  { code: '5000', name: 'Supplier Cost of Bookings (COGS)', account_type: 'expense', subtype: 'cost_of_sales' },
  { code: '5100', name: 'Office, Rent & Operations Expense', account_type: 'expense', subtype: 'operating_expense' },
  { code: '5200', name: 'Marketing & Advertising Expense', account_type: 'expense', subtype: 'operating_expense' },
  { code: '5300', name: 'Staff Salaries & Commissions', account_type: 'expense', subtype: 'operating_expense' },
  { code: '5400', name: 'Bank & Payment Gateway Charges', account_type: 'expense', subtype: 'operating_expense' },
];

export interface RawJournalLineInput {
  account_id: string;
  description?: string;
  debit: number;
  credit: number;
  contact_id?: string | null;
  supplier_id?: string | null;
}

/**
 * Pure double-entry accounting validation helper.
 * Guarantees sum(debit) === sum(credit), total > 0, at least 2 lines, and no negative or dual-sided line.
 */
export async function validateDoubleEntryLines(lines: RawJournalLineInput[]): Promise<{
  valid: boolean;
  totalDebit: number;
  totalCredit: number;
  error?: string;
}> {
  if (!Array.isArray(lines) || lines.length < 2) {
    return {
      valid: false,
      totalDebit: 0,
      totalCredit: 0,
      error: 'Double-entry journal entry requires at least 2 lines (debit and credit).',
    };
  }

  let sumDebitCents = 0;
  let sumCreditCents = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.account_id) {
      return {
        valid: false,
        totalDebit: 0,
        totalCredit: 0,
        error: `Line ${i + 1} is missing a general ledger account.`,
      };
    }
    const d = Number(line.debit || 0);
    const c = Number(line.credit || 0);
    if (d < 0 || c < 0 || Number.isNaN(d) || Number.isNaN(c)) {
      return {
        valid: false,
        totalDebit: 0,
        totalCredit: 0,
        error: `Line ${i + 1} contains a negative or invalid amount.`,
      };
    }
    if ((d > 0 && c > 0) || (d === 0 && c === 0)) {
      return {
        valid: false,
        totalDebit: 0,
        totalCredit: 0,
        error: `Line ${i + 1} must specify strictly either a positive debit OR a positive credit.`,
      };
    }
    sumDebitCents += Math.round(d * 100);
    sumCreditCents += Math.round(c * 100);
  }

  if (sumDebitCents <= 0) {
    return {
      valid: false,
      totalDebit: 0,
      totalCredit: 0,
      error: 'Journal entry total must be greater than zero.',
    };
  }

  if (sumDebitCents !== sumCreditCents) {
    return {
      valid: false,
      totalDebit: sumDebitCents / 100,
      totalCredit: sumCreditCents / 100,
      error: `Unbalanced journal entry rejected: Total Debit (${(sumDebitCents / 100).toFixed(2)}) != Total Credit (${(sumCreditCents / 100).toFixed(2)}).`,
    };
  }

  return {
    valid: true,
    totalDebit: sumDebitCents / 100,
    totalCredit: sumCreditCents / 100,
  };
}

/**
 * Ensures the workspace has the core Azraq Trips BDT Chart of Accounts and default Cash/Bank registers.
 * Never touches or conflates workspace_wallets (SMM social marketing wallet).
 */
export async function ensureChartOfAccountsSeeded(
  workspaceId: string
): Promise<ChartOfAccount[]> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
  });

  const testStore = getTestStore();
  if (testStore) {
    let existing = testStore.chartOfAccounts.get(session.workspaceId) || [];
    if (existing.length === 0) {
      const now = new Date().toISOString();
      existing = DEFAULT_COA_SEED.map((acc) => ({
        id: crypto.randomUUID(),
        workspace_id: session.workspaceId,
        code: acc.code,
        name: acc.name,
        account_type: acc.account_type,
        subtype: acc.subtype,
        currency: 'BDT',
        description: null,
        is_system: true,
        is_active: true,
        created_at: now,
        updated_at: now,
      }));
      testStore.chartOfAccounts.set(session.workspaceId, existing);

      const bankGl = existing.find((a) => a.code === '1010');
      const cashGl = existing.find((a) => a.code === '1000');
      testStore.bankAccounts.set(session.workspaceId, [
        {
          id: crypto.randomUUID(),
          workspace_id: session.workspaceId,
          gl_account_id: bankGl?.id || null,
          name: 'Main Corporate Bank Account (BDT)',
          account_type: 'bank',
          bank_name: 'City Bank PLC',
          account_number: null,
          branch_name: 'Gulshan Avenue',
          currency: 'BDT',
          opening_balance: 0,
          current_balance: 0,
          last_reconciled_at: null,
          reconciled_balance: null,
          is_default: true,
          is_active: true,
          created_at: now,
          updated_at: now,
        },
        {
          id: crypto.randomUUID(),
          workspace_id: session.workspaceId,
          gl_account_id: cashGl?.id || null,
          name: 'Dhaka Office Cash Desk (BDT)',
          account_type: 'cash',
          bank_name: null,
          account_number: null,
          branch_name: null,
          currency: 'BDT',
          opening_balance: 0,
          current_balance: 0,
          last_reconciled_at: null,
          reconciled_balance: null,
          is_default: false,
          is_active: true,
          created_at: now,
          updated_at: now,
        },
      ]);
    }
    return existing;
  }

  const supabase = await createClient();
  if (!supabase) return [];

  const { data: existing } = await supabase
    .from('chart_of_accounts')
    .select('*')
    .eq('workspace_id', session.workspaceId)
    .order('code', { ascending: true });

  if (existing && existing.length > 0) {
    return existing as ChartOfAccount[];
  }

  const { data: seeded } = await supabase
    .from('chart_of_accounts')
    .upsert(
      DEFAULT_COA_SEED.map((acc) => ({
        workspace_id: session.workspaceId,
        code: acc.code,
        name: acc.name,
        account_type: acc.account_type,
        subtype: acc.subtype,
        currency: 'BDT',
        is_system: true,
        is_active: true,
      })),
      { onConflict: 'workspace_id,code' }
    )
    .select('*');

  const accounts = (seeded || []) as ChartOfAccount[];
  if (accounts.length > 0) {
    const { data: existingBanks } = await supabase
      .from('bank_cash_accounts')
      .select('id')
      .eq('workspace_id', session.workspaceId)
      .limit(1);

    if (!existingBanks || existingBanks.length === 0) {
      const bankGl = accounts.find((a) => a.code === '1010');
      const cashGl = accounts.find((a) => a.code === '1000');
      await supabase.from('bank_cash_accounts').insert([
        {
          workspace_id: session.workspaceId,
          gl_account_id: bankGl?.id || null,
          name: 'Operating Bank Account (BDT)',
          account_type: 'bank',
          currency: 'BDT',
          is_default: true,
          is_active: true,
        },
        {
          workspace_id: session.workspaceId,
          gl_account_id: cashGl?.id || null,
          name: 'Cash on Hand (BDT)',
          account_type: 'cash',
          currency: 'BDT',
          is_default: false,
          is_active: true,
        },
      ]);
    }
  }

  return accounts;
}

export async function getChartOfAccountsWithBalances(
  workspaceId: string
): Promise<ChartOfAccount[]> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'accounting:read',
  });

  const accounts = await ensureChartOfAccountsSeeded(session.workspaceId);
  const entries = await getJournalEntries(session.workspaceId);

  const balanceMap = new Map<string, number>();
  for (const entry of entries) {
    if (entry.status !== 'posted') continue;
    for (const line of entry.lines || []) {
      const current = balanceMap.get(line.account_id) || 0;
      const acc = accounts.find((a) => a.id === line.account_id);
      const isDebitNormal =
        acc?.account_type === 'asset' || acc?.account_type === 'expense';
      const delta = isDebitNormal
        ? Number(line.base_debit_bdt || 0) - Number(line.base_credit_bdt || 0)
        : Number(line.base_credit_bdt || 0) - Number(line.base_debit_bdt || 0);
      balanceMap.set(line.account_id, Number((current + delta).toFixed(2)));
    }
  }

  return accounts.map((a) => ({
    ...a,
    balance_bdt: balanceMap.get(a.id) || 0,
  }));
}

export async function createCustomAccount(
  workspaceId: string,
  payload: {
    code: string;
    name: string;
    account_type: AccountType;
    subtype?: string;
    currency?: string;
    description?: string;
  }
): Promise<{ success: boolean; account?: ChartOfAccount; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'accounting:write',
    });

    const code = payload.code?.trim();
    const name = payload.name?.trim();
    if (!code || !name) {
      return { success: false, error: 'Account code and account name are required.' };
    }

    const testStore = getTestStore();
    if (testStore) {
      const accounts = await ensureChartOfAccountsSeeded(session.workspaceId);
      if (accounts.some((a) => a.code === code)) {
        return { success: false, error: `Account code ${code} already exists.` };
      }
      const created: ChartOfAccount = {
        id: crypto.randomUUID(),
        workspace_id: session.workspaceId,
        code,
        name,
        account_type: payload.account_type,
        subtype: payload.subtype || 'general',
        currency: payload.currency || 'BDT',
        description: payload.description?.trim() || null,
        is_system: false,
        is_active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      accounts.push(created);
      accounts.sort((a, b) => a.code.localeCompare(b.code));
      testStore.chartOfAccounts.set(session.workspaceId, accounts);
      return { success: true, account: created };
    }

    const supabase = await createClient();
    if (!supabase) return { success: false, error: 'Database unconfigured' };

    const { data, error } = await supabase
      .from('chart_of_accounts')
      .insert({
        workspace_id: session.workspaceId,
        code,
        name,
        account_type: payload.account_type,
        subtype: payload.subtype || 'general',
        currency: payload.currency || 'BDT',
        description: payload.description?.trim() || null,
        is_system: false,
        is_active: true,
      })
      .select('*')
      .single();

    if (error || !data) return { success: false, error: error?.message || 'Failed to add account' };
    try {
      revalidatePath('/accounting');
    } catch {}
    return { success: true, account: data as ChartOfAccount };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}

export async function getBankCashAccounts(
  workspaceId: string
): Promise<BankCashAccount[]> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'invoices:read',
  });

  await ensureChartOfAccountsSeeded(session.workspaceId);

  const testStore = getTestStore();
  if (testStore) {
    return testStore.bankAccounts.get(session.workspaceId) || [];
  }

  const supabase = await createClient();
  if (!supabase) return [];

  const { data } = await supabase
    .from('bank_cash_accounts')
    .select('*')
    .eq('workspace_id', session.workspaceId)
    .order('is_default', { ascending: false });
  return (data || []) as BankCashAccount[];
}

export async function createBankCashAccount(
  workspaceId: string,
  payload: {
    name: string;
    account_type: 'cash' | 'bank' | 'mobile_banking';
    bank_name?: string;
    account_number?: string;
    currency?: string;
    opening_balance?: number;
  }
): Promise<{ success: boolean; bankAccount?: BankCashAccount; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'accounting:write',
    });

    if (!payload.name?.trim()) {
      return { success: false, error: 'Account name is required.' };
    }

    const accounts = await ensureChartOfAccountsSeeded(session.workspaceId);
    const glCode =
      payload.account_type === 'cash'
        ? '1000'
        : payload.account_type === 'mobile_banking'
        ? '1020'
        : '1010';
    const glAccount = accounts.find((a) => a.code === glCode);
    const openingBalance = Number(payload.opening_balance || 0);

    const testStore = getTestStore();
    let createdBank: BankCashAccount;
    if (testStore) {
      createdBank = {
        id: crypto.randomUUID(),
        workspace_id: session.workspaceId,
        gl_account_id: glAccount?.id || null,
        name: payload.name.trim(),
        account_type: payload.account_type,
        bank_name: payload.bank_name?.trim() || null,
        account_number: payload.account_number?.trim() || null,
        branch_name: null,
        currency: payload.currency || 'BDT',
        opening_balance: openingBalance,
        current_balance: openingBalance,
        last_reconciled_at: null,
        reconciled_balance: null,
        is_default: false,
        is_active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      const list = testStore.bankAccounts.get(session.workspaceId) || [];
      list.push(createdBank);
      testStore.bankAccounts.set(session.workspaceId, list);
    } else {
      const supabase = await createClient();
      if (!supabase) return { success: false, error: 'Database unconfigured' };
      const { data, error } = await supabase
        .from('bank_cash_accounts')
        .insert({
          workspace_id: session.workspaceId,
          gl_account_id: glAccount?.id || null,
          name: payload.name.trim(),
          account_type: payload.account_type,
          bank_name: payload.bank_name?.trim() || null,
          account_number: payload.account_number?.trim() || null,
          currency: payload.currency || 'BDT',
          opening_balance: openingBalance,
          current_balance: openingBalance,
          is_active: true,
        })
        .select('*')
        .single();
      if (error || !data) return { success: false, error: error?.message || 'Failed to add bank account' };
      createdBank = data as BankCashAccount;
    }

    // Post balanced opening balance journal entry if opening_balance > 0
    if (openingBalance > 0 && glAccount) {
      const equityAcc = accounts.find((a) => a.code === '3000');
      if (equityAcc) {
        await postJournalEntry(session.workspaceId, {
          description: `Opening balance for ${payload.name.trim()}`,
          reference_type: 'opening_balance',
          reference_id: createdBank.id,
          currency: payload.currency || 'BDT',
          exchange_rate: 1,
          idempotency_key: `open_bal_${createdBank.id}`,
          lines: [
            { account_id: glAccount.id, debit: openingBalance, credit: 0, description: 'Opening cash/bank balance' },
            { account_id: equityAcc.id, debit: 0, credit: openingBalance, description: 'Opening owner equity' },
          ],
        });
      }
    }

    try {
      revalidatePath('/accounting');
    } catch {}
    return { success: true, bankAccount: createdBank };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}

export async function getJournalEntries(
  workspaceId: string,
  options?: { startDate?: string; endDate?: string }
): Promise<JournalEntry[]> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'accounting:read',
  });

  const testStore = getTestStore();
  if (testStore) {
    let entries = [...(testStore.journalEntries.get(session.workspaceId) || [])];
    if (options?.startDate) {
      entries = entries.filter((e) => e.entry_date >= options.startDate!);
    }
    if (options?.endDate) {
      entries = entries.filter((e) => e.entry_date <= options.endDate!);
    }
    return entries;
  }

  const supabase = await createClient();
  if (!supabase) return [];

  let query = supabase
    .from('journal_entries')
    .select('*, lines:journal_entry_lines(*, account:chart_of_accounts(code, name))')
    .eq('workspace_id', session.workspaceId);

  if (options?.startDate) query = query.gte('entry_date', options.startDate);
  if (options?.endDate) query = query.lte('entry_date', options.endDate);

  const { data } = await query.order('entry_date', { ascending: false });
  return ((data || []) as any[]).map((row) => ({
    ...row,
    lines: (row.lines || []).map((l: any) => ({
      ...l,
      account_code: l.account?.code,
      account_name: l.account?.name,
    })),
  })) as JournalEntry[];
}

/**
 * Posts a validated, idempotent, balanced double-entry journal entry to the General Ledger.
 */
export async function postJournalEntry(
  workspaceId: string,
  payload: {
    entry_date?: string;
    description: string;
    reference_type?: JournalReferenceType;
    reference_id?: string | null;
    currency?: string;
    exchange_rate?: number;
    idempotency_key?: string;
    lines: RawJournalLineInput[];
  }
): Promise<{ success: boolean; entry?: JournalEntry; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
    });

    if (!payload.description?.trim()) {
      return { success: false, error: 'Journal description is required.' };
    }

    const validation = await validateDoubleEntryLines(payload.lines);
    if (!validation.valid) {
      return { success: false, error: validation.error };
    }

    const currency = payload.currency || 'BDT';
    const exchangeRate = Math.max(0.0001, Number(payload.exchange_rate) || 1);
    const entryDate = payload.entry_date || new Date().toISOString().slice(0, 10);
    const entryNumber = `JE-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
    const idempKey = payload.idempotency_key?.trim() || null;

    const testStore = getTestStore();
    if (testStore) {
      const accounts = await ensureChartOfAccountsSeeded(session.workspaceId);
      const existing = testStore.journalEntries.get(session.workspaceId) || [];
      if (idempKey) {
        const dup = existing.find((e) => e.idempotency_key === idempKey);
        if (dup) {
          return { success: true, entry: dup };
        }
      }
      const entryId = crypto.randomUUID();
      const lines: JournalEntryLine[] = payload.lines.map((l) => {
        const acc = accounts.find((a) => a.id === l.account_id);
        const debit = Number(Number(l.debit || 0).toFixed(2));
        const credit = Number(Number(l.credit || 0).toFixed(2));
        return {
          id: crypto.randomUUID(),
          workspace_id: session.workspaceId,
          journal_entry_id: entryId,
          account_id: l.account_id,
          account_code: acc?.code,
          account_name: acc?.name,
          contact_id: l.contact_id || null,
          supplier_id: l.supplier_id || null,
          description: l.description || payload.description.trim(),
          debit,
          credit,
          base_debit_bdt: Number((debit * exchangeRate).toFixed(2)),
          base_credit_bdt: Number((credit * exchangeRate).toFixed(2)),
          is_reconciled: false,
          reconciled_at: null,
        };
      });

      const created: JournalEntry = {
        id: entryId,
        workspace_id: session.workspaceId,
        entry_number: entryNumber,
        entry_date: entryDate,
        description: payload.description.trim(),
        reference_type: payload.reference_type || 'manual',
        reference_id: payload.reference_id || null,
        currency,
        exchange_rate: exchangeRate,
        total_debit: validation.totalDebit,
        total_credit: validation.totalCredit,
        status: 'posted',
        reversed_by_entry_id: null,
        idempotency_key: idempKey,
        created_by: session.user.id,
        created_at: new Date().toISOString(),
        lines,
      };
      existing.unshift(created);
      testStore.journalEntries.set(session.workspaceId, existing);
      return { success: true, entry: created };
    }

    const supabase = await createClient();
    if (!supabase) return { success: false, error: 'Database unconfigured' };

    if (idempKey) {
      const { data: existingEntry } = await supabase
        .from('journal_entries')
        .select('*, lines:journal_entry_lines(*)')
        .eq('workspace_id', session.workspaceId)
        .eq('idempotency_key', idempKey)
        .maybeSingle();
      if (existingEntry) {
        return { success: true, entry: existingEntry as JournalEntry };
      }
    }

    const { data: header, error: hdrErr } = await supabase
      .from('journal_entries')
      .insert({
        workspace_id: session.workspaceId,
        entry_number: entryNumber,
        entry_date: entryDate,
        description: payload.description.trim(),
        reference_type: payload.reference_type || 'manual',
        reference_id: payload.reference_id || null,
        currency,
        exchange_rate: exchangeRate,
        total_debit: validation.totalDebit,
        total_credit: validation.totalCredit,
        status: 'posted',
        idempotency_key: idempKey,
        created_by: session.user.id,
      })
      .select('*')
      .single();

    if (hdrErr || !header) {
      return { success: false, error: hdrErr?.message || 'Failed to post journal entry' };
    }

    const { data: insertedLines, error: linesErr } = await supabase
      .from('journal_entry_lines')
      .insert(
        payload.lines.map((l) => {
          const debit = Number(Number(l.debit || 0).toFixed(2));
          const credit = Number(Number(l.credit || 0).toFixed(2));
          return {
            workspace_id: session.workspaceId,
            journal_entry_id: header.id,
            account_id: l.account_id,
            contact_id: l.contact_id || null,
            supplier_id: l.supplier_id || null,
            description: l.description || payload.description.trim(),
            debit,
            credit,
            base_debit_bdt: Number((debit * exchangeRate).toFixed(2)),
            base_credit_bdt: Number((credit * exchangeRate).toFixed(2)),
          };
        })
      )
      .select('*');

    if (linesErr) {
      // Compensating rollback so no orphan header remains
      await supabase.from('journal_entries').delete().eq('id', header.id);
      return { success: false, error: linesErr.message };
    }

    await recordSecurityAuditLog({
      workspaceId: session.workspaceId,
      actorUserId: session.user.id,
      actorRole: session.role,
      action: 'journal_entry.posted',
      entityType: 'journal_entry',
      entityId: header.id,
      summary: `Posted balanced journal entry ${entryNumber} (${currency} ${validation.totalDebit})`,
    });

    try {
      revalidatePath('/accounting');
    } catch {}

    return {
      success: true,
      entry: {
        ...(header as JournalEntry),
        lines: (insertedLines || []) as JournalEntryLine[],
      },
    };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}

// ============================================================================
// CUSTOMER INVOICES, DUPLICATE-PROTECTED PAYMENTS, RECEIPTS & REFUNDS
// ============================================================================

export async function getInvoices(
  workspaceId: string,
  options?: { search?: string; status?: InvoiceStatus | 'all' }
): Promise<Invoice[]> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'invoices:read',
  });

  const testStore = getTestStore();
  if (testStore) {
    let list = [...(testStore.invoices.get(session.workspaceId) || [])];
    if (options?.status && options.status !== 'all') {
      list = list.filter((i) => i.status === options.status);
    }
    if (options?.search?.trim()) {
      const q = options.search.trim().toLowerCase();
      list = list.filter((i) => i.invoice_number.toLowerCase().includes(q));
    }
    return list;
  }

  const supabase = await createClient();
  if (!supabase) return [];

  let query = supabase
    .from('invoices')
    .select('*, contact:contacts(id, first_name, last_name, email, phone), items:invoice_items(*)')
    .eq('workspace_id', session.workspaceId);

  if (options?.status && options.status !== 'all') {
    query = query.eq('status', options.status);
  }
  if (options?.search?.trim()) {
    query = query.ilike('invoice_number', `%${options.search.trim()}%`);
  }

  const { data } = await query.order('issue_date', { ascending: false });
  return (data || []) as Invoice[];
}

export async function createCustomerInvoice(
  workspaceId: string,
  payload: {
    contact_id: string;
    booking_id?: string | null;
    visa_application_id?: string | null;
    quotation_id?: string | null;
    issue_date?: string;
    due_date: string;
    currency?: string;
    exchange_rate?: number;
    discount_amount?: number;
    customer_notes?: string;
    internal_notes?: string;
    issueImmediately?: boolean;
    items: Array<{
      description: string;
      quantity: number;
      unit_price: number;
      tax_rate?: number;
    }>;
  }
): Promise<{ success: boolean; invoice?: Invoice; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'invoices:write',
    });

    if (!payload.contact_id || !payload.due_date) {
      return { success: false, error: 'Customer and due date are required.' };
    }
    if (!Array.isArray(payload.items) || payload.items.length === 0) {
      return { success: false, error: 'At least one invoice item is required.' };
    }

    const accounts = await ensureChartOfAccountsSeeded(session.workspaceId);
    const arAcc = accounts.find((a) => a.code === '1100');
    const revAcc = accounts.find((a) =>
      payload.visa_application_id ? a.code === '4010' : a.code === '4000'
    );

    const testStore = getTestStore();
    let currency = payload.currency || 'BDT';
    let exchangeRate = currency === 'BDT' ? 1 : Number(payload.exchange_rate ?? 1);
    if (payload.booking_id) {
      const db = testStore ? null : await createClient();
      const booking = testStore
        ? testStore.bookings.get(session.workspaceId)?.find(b => b.id === payload.booking_id)
        : (await db?.from('travel_bookings')
            .select('contact_id,currency,exchange_rate')
            .eq('workspace_id', session.workspaceId)
            .eq('id', payload.booking_id)
            .maybeSingle())?.data;
      if (!booking || booking.contact_id !== payload.contact_id) {
        return { success: false, error: 'Booking not found for this customer.' };
      }
      currency = booking.currency;
      exchangeRate = currency === 'BDT' ? 1 : Number(booking.exchange_rate);
      if ((payload.currency && payload.currency !== currency) ||
          (payload.exchange_rate != null && Number(payload.exchange_rate) !== exchangeRate)) {
        return { success: false, error: 'Currency or rate changed. Reopen the invoice from the booking.' };
      }
    }
    if (!Number.isFinite(exchangeRate) || exchangeRate <= 0 ||
        payload.items.some(it => !Number.isFinite(it.quantity) || it.quantity <= 0 ||
          !Number.isFinite(it.unit_price) || it.unit_price < 0)) {
      return { success: false, error: 'Check the exchange rate, quantities and prices.' };
    }
    const discountAmount = Math.max(0, Number(payload.discount_amount) || 0);
    const issueDate = payload.issue_date || new Date().toISOString().slice(0, 10);

    let subtotal = 0;
    let taxAmount = 0;

    const preparedItems: Omit<InvoiceItem, 'id' | 'invoice_id'>[] = payload.items.map(
      (it, idx) => {
        const qty = Math.max(0.01, Number(it.quantity) || 1);
        const unitPrice = Math.max(0, Number(it.unit_price) || 0);
        const taxRate = Math.max(0, Number(it.tax_rate) || 0);
        const base = Number((qty * unitPrice).toFixed(2));
        const tax = Number(((base * taxRate) / 100).toFixed(2));
        subtotal = Number((subtotal + base).toFixed(2));
        taxAmount = Number((taxAmount + tax).toFixed(2));
        return {
          workspace_id: session.workspaceId,
          revenue_account_id: revAcc?.id || null,
          description: it.description.trim(),
          quantity: qty,
          unit_price: unitPrice,
          tax_rate: taxRate,
          line_total: Number((base + tax).toFixed(2)),
          sort_order: idx,
        };
      }
    );

    const totalAmount = Math.max(
      0,
      Number((subtotal - discountAmount + taxAmount).toFixed(2))
    );
    const status: InvoiceStatus =
      payload.issueImmediately !== false ? 'issued' : 'draft';
    const invoiceNumber = `AZR-INV-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;

    if (!Number.isFinite(totalAmount) || totalAmount <= 0 || (status === 'issued' && (!arAcc || !revAcc))) {
      return { success: false, error: 'Check the invoice total and receivable and revenue accounts.' };
    }
    let createdInvoice: Invoice;

    if (testStore) {
      const invId = crypto.randomUUID();
      createdInvoice = {
        id: invId,
        workspace_id: session.workspaceId,
        invoice_number: invoiceNumber,
        contact_id: payload.contact_id,
        booking_id: payload.booking_id || null,
        visa_application_id: payload.visa_application_id || null,
        quotation_id: payload.quotation_id || null,
        deal_id: null,
        issue_date: issueDate,
        due_date: payload.due_date,
        status,
        currency,
        exchange_rate: exchangeRate,
        subtotal,
        discount_amount: discountAmount,
        tax_amount: taxAmount,
        total_amount: totalAmount,
        amount_paid: 0,
        refunded_amount: 0,
        balance_due: totalAmount,
        journal_entry_id: null,
        customer_notes: payload.customer_notes?.trim() || null,
        internal_notes: payload.internal_notes?.trim() || null,
        created_by: session.user.id,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        items: preparedItems.map((it) => ({
          ...it,
          id: crypto.randomUUID(),
          invoice_id: invId,
        })),
      };

      if (status === 'issued' && totalAmount > 0 && arAcc && revAcc) {
        const jeRes = await postJournalEntry(session.workspaceId, {
          entry_date: issueDate,
          description: `Invoice ${invoiceNumber} issued`,
          reference_type: 'invoice',
          reference_id: invId,
          currency,
          exchange_rate: exchangeRate,
          idempotency_key: `inv_issue_${invId}`,
          lines: [
            {
              account_id: arAcc.id,
              contact_id: payload.contact_id,
              debit: totalAmount,
              credit: 0,
              description: `Accounts Receivable — ${invoiceNumber}`,
            },
            {
              account_id: revAcc.id,
              contact_id: payload.contact_id,
              debit: 0,
              credit: totalAmount,
              description: `Sales Revenue — ${invoiceNumber}`,
            },
          ],
        });
        if (jeRes.entry) createdInvoice.journal_entry_id = jeRes.entry.id;
      }

      const list = testStore.invoices.get(session.workspaceId) || [];
      list.unshift(createdInvoice);
      testStore.invoices.set(session.workspaceId, list);
    } else {
      const supabase = await createClient();
      if (!supabase) return { success: false, error: 'Database unconfigured' };

      const { data: invRow, error: invErr } = await supabase
        .from('invoices')
        .insert({
          workspace_id: session.workspaceId,
          invoice_number: invoiceNumber,
          contact_id: payload.contact_id,
          booking_id: payload.booking_id || null,
          visa_application_id: payload.visa_application_id || null,
          quotation_id: payload.quotation_id || null,
          issue_date: issueDate,
          due_date: payload.due_date,
          status,
          currency,
          exchange_rate: exchangeRate,
          subtotal,
          discount_amount: discountAmount,
          tax_amount: taxAmount,
          total_amount: totalAmount,
          amount_paid: 0,
          balance_due: totalAmount,
          customer_notes: payload.customer_notes?.trim() || null,
          internal_notes: payload.internal_notes?.trim() || null,
          created_by: session.user.id,
        })
        .select('*')
        .single();

      if (invErr || !invRow) {
        return { success: false, error: invErr?.message || 'Failed to create invoice' };
      }

      const incompleteInvoice = {
        success: false, invoice: invRow as Invoice,
        error: `Invoice ${invoiceNumber} was saved but posting is incomplete. Review it before issuing another invoice.`,
      };
      const { data: itemRows } = await supabase
        .from('invoice_items')
        .insert(
          preparedItems.map((it) => ({
            ...it,
            invoice_id: invRow.id,
          }))
        )
        .select('*');

      if (itemRows?.length !== preparedItems.length) return incompleteInvoice;
      let journalEntryId: string | null = null;
      if (status === 'issued' && totalAmount > 0 && arAcc && revAcc) {
        const jeRes = await postJournalEntry(session.workspaceId, {
          entry_date: issueDate,
          description: `Invoice ${invoiceNumber} issued`,
          reference_type: 'invoice',
          reference_id: invRow.id,
          currency,
          exchange_rate: exchangeRate,
          idempotency_key: `inv_issue_${invRow.id}`,
          lines: [
            {
              account_id: arAcc.id,
              contact_id: payload.contact_id,
              debit: totalAmount,
              credit: 0,
              description: `Accounts Receivable — ${invoiceNumber}`,
            },
            {
              account_id: revAcc.id,
              contact_id: payload.contact_id,
              debit: 0,
              credit: totalAmount,
              description: `Sales Revenue — ${invoiceNumber}`,
            },
          ],
        });
        if (!jeRes.entry) return incompleteInvoice;
        journalEntryId = jeRes.entry.id;
        const linked = await supabase.from('invoices')
          .update({ journal_entry_id: journalEntryId })
          .eq('id', invRow.id).select('id').single();
        if (!linked.data) return incompleteInvoice;
      }

      createdInvoice = {
        ...(invRow as Invoice),
        journal_entry_id: journalEntryId,
        items: (itemRows || []) as InvoiceItem[],
      };
    }

    if (status === 'issued') {
      await createNotificationRecord({
        workspaceId: session.workspaceId,
        audience: 'customer',
        contactId: payload.contact_id,
        category: 'invoice',
        title: `Invoice Issued: ${invoiceNumber}`,
        message: `Invoice ${invoiceNumber} for ${currency} ${totalAmount.toLocaleString()} (due ${payload.due_date}) is available in your portal.`,
        actionUrl: '/portal/account?tab=invoices',
      });
    }

    await recordSecurityAuditLog({
      workspaceId: session.workspaceId,
      actorUserId: session.user.id,
      actorRole: session.role,
      action: 'invoice.created',
      entityType: 'invoice',
      entityId: createdInvoice.id,
      summary: `Created invoice ${invoiceNumber} (${currency} ${totalAmount})`,
    });

    try {
      revalidatePath('/invoices');
      revalidatePath('/accounting');
      revalidatePath('/dashboard');
      revalidatePath('/portal/account');
    } catch {}

    return { success: true, invoice: createdInvoice };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}

/**
 * Records an inbound customer payment with strict duplicate payment protection (idempotency_key),
 * overpayment protection, automatic Receipt generation, Bank/Cash balance update,
 * and balanced Double-Entry General Ledger posting (Dr Cash/Bank, Cr Accounts Receivable).
 */
export async function recordCustomerPayment(
  workspaceId: string,
  payload: {
    invoice_id: string;
    bank_account_id?: string | null;
    amount: number;
    payment_method: PaymentMethod;
    reference_number?: string;
    payment_date?: string;
    idempotency_key: string;
    notes?: string;
  }
): Promise<{
  success: boolean;
  duplicatePrevented?: boolean;
  payment?: Payment;
  receipt?: Receipt;
  error?: string;
}> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'payments:write',
    });

    const idempKey = payload.idempotency_key?.trim();
    if (!idempKey) {
      return {
        success: false,
        error: 'Idempotency key is required for duplicate payment protection.',
      };
    }

    const payAmount = Number(Number(payload.amount || 0).toFixed(2));
    if (!Number.isFinite(payAmount) || payAmount <= 0) {
      return { success: false, error: 'Payment amount must be greater than zero.' };
    }

    const accounts = await ensureChartOfAccountsSeeded(session.workspaceId);
    const banks = await getBankCashAccounts(session.workspaceId);
    const selectedBank = banks.find(b => b.is_active && (!payload.bank_account_id || b.id === payload.bank_account_id));
    if (!selectedBank) return { success: false, error: 'Select an active bank or cash register.' };
    const cashGlId =
      selectedBank?.gl_account_id ||
      accounts.find((a) => a.code === '1010')?.id ||
      accounts.find((a) => a.code === '1000')?.id;
    const arAcc = accounts.find((a) => a.code === '1100');

    if (!cashGlId || !arAcc) return { success: false, error: 'Check the cash and receivable accounts.' };
    const paymentDate = payload.payment_date || new Date().toISOString().slice(0, 10);

    const testStore = getTestStore();
    if (testStore) {
      const existingPayments = testStore.payments.get(session.workspaceId) || [];
      const duplicate = existingPayments.find((p) => p.idempotency_key === idempKey);
      if (duplicate) {
        return {
          success: false,
          duplicatePrevented: true,
          payment: duplicate,
          error: `Duplicate payment blocked: idempotency key "${idempKey}" was already recorded under ${duplicate.payment_number}.`,
        };
      }

      const invoices = testStore.invoices.get(session.workspaceId) || [];
      const invoice = invoices.find((i) => i.id === payload.invoice_id);
      if (!invoice) return { success: false, error: 'Invoice not found' };
      if (invoice.status === 'paid' || invoice.balance_due <= 0) {
        return { success: false, error: 'Invoice is already paid in full.' };
      }
      if (!['issued', 'partially_paid', 'overdue'].includes(invoice.status)) {
        return { success: false, error: 'This invoice cannot accept payments.' };
      }
      if (payAmount > Number(invoice.balance_due) + 0.001) {
        return {
          success: false,
          error: `Payment amount (${payAmount}) exceeds invoice balance due (${invoice.balance_due}).`,
        };
      }

      const paymentNumber = `AZR-PAY-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
      const receiptNumber = `AZR-RCP-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
      const paymentId = crypto.randomUUID();

      let jeId: string | null = null;
      if (cashGlId && arAcc) {
        const jeRes = await postJournalEntry(session.workspaceId, {
          entry_date: paymentDate,
          description: `Customer payment ${paymentNumber} for ${invoice.invoice_number}`,
          reference_type: 'payment',
          reference_id: paymentId,
          currency: invoice.currency,
          exchange_rate: invoice.exchange_rate,
          idempotency_key: `je_pay_${idempKey}`,
          lines: [
            {
              account_id: cashGlId,
              contact_id: invoice.contact_id,
              debit: payAmount,
              credit: 0,
              description: `Cash/Bank receipt — ${paymentNumber}`,
            },
            {
              account_id: arAcc.id,
              contact_id: invoice.contact_id,
              debit: 0,
              credit: payAmount,
              description: `AR settlement — ${invoice.invoice_number}`,
            },
          ],
        });
        jeId = jeRes.entry?.id || null;
      }

      const payment: Payment = {
        id: paymentId,
        workspace_id: session.workspaceId,
        payment_number: paymentNumber,
        direction: 'inbound',
        contact_id: invoice.contact_id,
        invoice_id: invoice.id,
        supplier_id: null,
        supplier_payable_id: null,
        bank_account_id: selectedBank?.id || null,
        amount: payAmount,
        currency: invoice.currency,
        exchange_rate: invoice.exchange_rate,
        payment_method: payload.payment_method,
        reference_number: payload.reference_number?.trim() || null,
        payment_date: paymentDate,
        status: 'completed',
        idempotency_key: idempKey,
        is_reconciled: false,
        reconciled_at: null,
        reconciled_by: null,
        journal_entry_id: jeId,
        notes: payload.notes?.trim() || null,
        created_by: session.user.id,
        created_at: new Date().toISOString(),
      };
      existingPayments.unshift(payment);
      testStore.payments.set(session.workspaceId, existingPayments);

      // Update invoice totals
      invoice.amount_paid = Number((Number(invoice.amount_paid) + payAmount).toFixed(2));
      invoice.balance_due = Math.max(
        0,
        Number((Number(invoice.total_amount) - invoice.amount_paid + Number(invoice.refunded_amount || 0)).toFixed(2))
      );
      invoice.status = invoice.balance_due === 0 ? 'paid' : 'partially_paid';
      const booking = testStore.bookings.get(session.workspaceId)?.find(b => b.id === invoice.booking_id);
      if (booking) booking.payment_status = invoice.balance_due === 0 ? 'paid' : 'partial';
      testStore.invoices.set(session.workspaceId, invoices);

      // Update bank balance
      if (selectedBank) {
        const bankList = testStore.bankAccounts.get(session.workspaceId) || [];
        const b = bankList.find((x) => x.id === selectedBank.id);
        if (b) {
          b.current_balance = Number(
            (Number(b.current_balance) + payAmount * Number(invoice.exchange_rate || 1)).toFixed(2)
          );
        }
        testStore.bankAccounts.set(session.workspaceId, bankList);
      }

      const receipt: Receipt = {
        id: crypto.randomUUID(),
        workspace_id: session.workspaceId,
        receipt_number: receiptNumber,
        payment_id: paymentId,
        invoice_id: invoice.id,
        contact_id: invoice.contact_id,
        amount: payAmount,
        currency: invoice.currency,
        payment_method: payload.payment_method,
        issued_at: new Date().toISOString(),
        notes: payload.notes?.trim() || null,
      };
      const receipts = testStore.receipts.get(session.workspaceId) || [];
      receipts.unshift(receipt);
      testStore.receipts.set(session.workspaceId, receipts);

      return { success: true, payment, receipt };
    }

    const supabase = await createClient();
    if (!supabase) return { success: false, error: 'Database unconfigured' };

    // 1. Check duplicate payment idempotency key first
    const { data: existingPay } = await supabase
      .from('payments')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('idempotency_key', idempKey)
      .maybeSingle();

    if (existingPay) {
      return {
        success: false,
        duplicatePrevented: true,
        payment: existingPay as Payment,
        error: `Duplicate payment blocked: idempotency key "${idempKey}" already recorded as ${existingPay.payment_number}.`,
      };
    }

    // 2. Fetch and validate invoice balance
    const { data: invoice } = await supabase
      .from('invoices')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('id', payload.invoice_id)
      .maybeSingle();

    if (!invoice) return { success: false, error: 'Invoice not found' };
    if (invoice.status === 'paid' || Number(invoice.balance_due) <= 0) {
      return { success: false, error: 'Invoice is already paid in full.' };
    }
    if (!['issued', 'partially_paid', 'overdue'].includes(invoice.status)) {
      return { success: false, error: 'This invoice cannot accept payments.' };
    }
    if (payAmount > Number(invoice.balance_due) + 0.001) {
      return {
        success: false,
        error: `Payment amount (${payAmount}) exceeds invoice balance due (${invoice.balance_due}).`,
      };
    }

    const paymentNumber = `AZR-PAY-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
    const receiptNumber = `AZR-RCP-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;

    // 3. Insert payment (protected by DB unique_workspace_payment_idempotency constraint)
    const { data: payRow, error: payErr } = await supabase
      .from('payments')
      .insert({
        workspace_id: session.workspaceId,
        payment_number: paymentNumber,
        direction: 'inbound',
        contact_id: invoice.contact_id,
        invoice_id: invoice.id,
        bank_account_id: selectedBank?.id || null,
        amount: payAmount,
        currency: invoice.currency,
        exchange_rate: invoice.exchange_rate,
        payment_method: payload.payment_method,
        reference_number: payload.reference_number?.trim() || null,
        payment_date: paymentDate,
        status: 'completed',
        idempotency_key: idempKey,
        notes: payload.notes?.trim() || null,
        created_by: session.user.id,
      })
      .select('*')
      .single();

    if (payErr || !payRow) {
      if (payErr?.code === '23505') {
        return {
          success: false,
          duplicatePrevented: true,
          error: 'Duplicate payment prevented by database idempotency constraint.',
        };
      }
      return { success: false, error: payErr?.message || 'Failed to record payment' };
    }

    const incompletePayment = {
      success: false, payment: payRow as Payment,
      error: `Payment ${paymentNumber} was saved but posting is incomplete. Do not pay again. Contact accounting.`,
    };
    // 4. Post balanced double-entry journal entry
    if (cashGlId && arAcc) {
      const jeRes = await postJournalEntry(session.workspaceId, {
        entry_date: paymentDate,
        description: `Customer payment ${paymentNumber} for ${invoice.invoice_number}`,
        reference_type: 'payment',
        reference_id: payRow.id,
        currency: invoice.currency,
        exchange_rate: invoice.exchange_rate,
        idempotency_key: `je_pay_${idempKey}`,
        lines: [
          {
            account_id: cashGlId,
            contact_id: invoice.contact_id,
            debit: payAmount,
            credit: 0,
            description: `Cash/Bank receipt — ${paymentNumber}`,
          },
          {
            account_id: arAcc.id,
            contact_id: invoice.contact_id,
            debit: 0,
            credit: payAmount,
            description: `AR settlement — ${invoice.invoice_number}`,
          },
        ],
      });
      if (!jeRes.entry) return incompletePayment;
      {
        const updated = await supabase
          .from('payments')
          .update({ journal_entry_id: jeRes.entry.id })
          .eq('id', payRow.id).select('id').single();
        if (!updated.data) return incompletePayment;
      }
    }

    // 5. Update invoice & linked booking/visa payment status
    const newPaid = Number((Number(invoice.amount_paid) + payAmount).toFixed(2));
    const newBalance = Math.max(0, Number((Number(invoice.total_amount) - newPaid + Number(invoice.refunded_amount || 0)).toFixed(2)));
    const nextInvStatus: InvoiceStatus = newBalance === 0 ? 'paid' : 'partially_paid';

    const updated = await supabase
      .from('invoices')
      .update({
        amount_paid: newPaid,
        balance_due: newBalance,
        status: nextInvStatus,
        updated_at: new Date().toISOString(),
      })
      .eq('amount_paid', invoice.amount_paid)
      .eq('id', invoice.id).select('id').single();
    if (!updated.data) return incompletePayment;

    if (invoice.booking_id) {
      const updated = await supabase
        .from('travel_bookings')
        .update({ payment_status: newBalance === 0 ? 'paid' : 'partial' })
        .eq('id', invoice.booking_id).select('id').single();
      if (!updated.data) return incompletePayment;
    }
    if (invoice.visa_application_id) {
      const updated = await supabase
        .from('visa_applications')
        .update({ payment_status: newBalance === 0 ? 'paid' : 'partial' })
        .eq('id', invoice.visa_application_id).select('id').single();
      if (!updated.data) return incompletePayment;
    }

    if (selectedBank) {
      const nextBankBal = Number(
        (Number(selectedBank.current_balance) + payAmount * Number(invoice.exchange_rate || 1)).toFixed(2)
      );
      const updated = await supabase
        .from('bank_cash_accounts')
        .update({ current_balance: nextBankBal, updated_at: new Date().toISOString() })
        .eq('current_balance', selectedBank.current_balance)
        .eq('id', selectedBank.id).select('id').single();
      if (!updated.data) return incompletePayment;
    }

    // 6. Generate official Receipt
    const { data: receiptRow } = await supabase
      .from('receipts')
      .insert({
        workspace_id: session.workspaceId,
        receipt_number: receiptNumber,
        payment_id: payRow.id,
        invoice_id: invoice.id,
        contact_id: invoice.contact_id,
        amount: payAmount,
        currency: invoice.currency,
        payment_method: payload.payment_method,
        notes: payload.notes?.trim() || null,
      })
      .select('*')
      .single();

    if (!receiptRow) return incompletePayment;
    await createNotificationRecord({
      workspaceId: session.workspaceId,
      audience: 'customer',
      contactId: invoice.contact_id,
      category: 'payment',
      title: `Payment Receipt Issued: ${receiptNumber}`,
      message: `Received ${invoice.currency} ${payAmount.toLocaleString()} for invoice ${invoice.invoice_number}.`,
      actionUrl: '/portal/account?tab=invoices',
    });

    try {
      const { dispatchCrmEventTriggers } = await import('@/lib/actions/automations');
      await dispatchCrmEventTriggers(session.workspaceId, 'payment_received', payRow.id, {
        paymentId: payRow.id,
        paymentNumber,
        receiptNumber,
        invoiceId: invoice.id,
        contactId: invoice.contact_id,
        amount: payAmount,
        currency: invoice.currency,
      });
    } catch {}

    await recordSecurityAuditLog({
      workspaceId: session.workspaceId,
      actorUserId: session.user.id,
      actorRole: session.role,
      action: 'payment.recorded',
      entityType: 'payment',
      entityId: payRow.id,
      summary: `Recorded payment ${paymentNumber} (${invoice.currency} ${payAmount}) with receipt ${receiptNumber}`,
    });

    try {
      revalidatePath('/invoices');
      revalidatePath('/accounting');
      revalidatePath('/dashboard');
      revalidatePath('/portal/account');
    } catch {}

    return {
      success: true,
      payment: payRow as Payment,
      receipt: (receiptRow as Receipt) || undefined,
    };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}

export async function getPaymentsAndReceipts(workspaceId: string): Promise<{
  payments: Payment[];
  receipts: Receipt[];
  refunds: RefundRecord[];
}> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'invoices:read',
  });

  const testStore = getTestStore();
  if (testStore) {
    return {
      payments: testStore.payments.get(session.workspaceId) || [],
      receipts: testStore.receipts.get(session.workspaceId) || [],
      refunds: testStore.refunds.get(session.workspaceId) || [],
    };
  }

  const supabase = await createClient();
  if (!supabase) return { payments: [], receipts: [], refunds: [] };

  const [payRes, recRes, refRes] = await Promise.all([
    supabase
      .from('payments')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .order('payment_date', { ascending: false }),
    supabase
      .from('receipts')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .order('issued_at', { ascending: false }),
    supabase
      .from('refunds')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .order('created_at', { ascending: false }),
  ]);

  return {
    payments: (payRes.data || []) as Payment[],
    receipts: (recRes.data || []) as Receipt[],
    refunds: (refRes.data || []) as RefundRecord[],
  };
}

/**
 * Issues a customer refund (restricted to owner, admin, accountant) with double-entry ledger reversal.
 */
export async function issueCustomerRefund(
  workspaceId: string,
  payload: {
    payment_id: string;
    amount: number;
    reason: string;
    idempotency_key: string;
  }
): Promise<{ success: boolean; refund?: RefundRecord; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'refunds:write',
    });

    const refundAmount = Number(Number(payload.amount || 0).toFixed(2));
    if (refundAmount <= 0 || !payload.reason?.trim() || !payload.idempotency_key?.trim()) {
      return { success: false, error: 'Valid refund amount, reason, and idempotency key are required.' };
    }

    const accounts = await ensureChartOfAccountsSeeded(session.workspaceId);
    const banks = await getBankCashAccounts(session.workspaceId);
    const refundsGl = accounts.find((a) => a.code === '4900');
    const refundNumber = `AZR-RFD-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
    const today = new Date().toISOString().slice(0, 10);

    const testStore = getTestStore();
    if (testStore) {
      const refunds = testStore.refunds.get(session.workspaceId) || [];
      if (refunds.some((r) => r.idempotency_key === payload.idempotency_key.trim())) {
        return { success: false, error: 'Duplicate refund prevented by idempotency key.' };
      }
      const payments = testStore.payments.get(session.workspaceId) || [];
      const pay = payments.find((p) => p.id === payload.payment_id);
      if (!pay || !pay.contact_id) return { success: false, error: 'Original payment not found' };
      if (refundAmount > pay.amount) {
        return { success: false, error: 'Refund amount cannot exceed original payment amount.' };
      }

      const bank = banks.find((b) => b.id === pay.bank_account_id) || banks[0];
      const cashGlId = bank?.gl_account_id || accounts.find((a) => a.code === '1010')?.id;
      let jeId: string | null = null;

      if (refundsGl && cashGlId) {
        const jeRes = await postJournalEntry(session.workspaceId, {
          entry_date: today,
          description: `Customer refund ${refundNumber}: ${payload.reason.trim()}`,
          reference_type: 'refund',
          currency: pay.currency,
          exchange_rate: pay.exchange_rate,
          idempotency_key: `je_rfd_${payload.idempotency_key.trim()}`,
          lines: [
            { account_id: refundsGl.id, contact_id: pay.contact_id, debit: refundAmount, credit: 0 },
            { account_id: cashGlId, contact_id: pay.contact_id, debit: 0, credit: refundAmount },
          ],
        });
        jeId = jeRes.entry?.id || null;
      }

      const refund: RefundRecord = {
        id: crypto.randomUUID(),
        workspace_id: session.workspaceId,
        refund_number: refundNumber,
        payment_id: pay.id,
        invoice_id: pay.invoice_id,
        contact_id: pay.contact_id,
        bank_account_id: bank?.id || null,
        amount: refundAmount,
        currency: pay.currency,
        exchange_rate: pay.exchange_rate,
        reason: payload.reason.trim(),
        status: 'processed',
        idempotency_key: payload.idempotency_key.trim(),
        journal_entry_id: jeId,
        approved_by: session.user.id,
        created_by: session.user.id,
        refund_date: today,
        created_at: new Date().toISOString(),
      };
      refunds.unshift(refund);
      testStore.refunds.set(session.workspaceId, refunds);
      pay.status = refundAmount === pay.amount ? 'refunded' : 'partially_refunded';
      if (bank) {
        bank.current_balance = Number(
          (Number(bank.current_balance) - refundAmount * Number(pay.exchange_rate || 1)).toFixed(2)
        );
      }
      return { success: true, refund };
    }

    const supabase = await createClient();
    if (!supabase) return { success: false, error: 'Database unconfigured' };

    const { data: pay } = await supabase
      .from('payments')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('id', payload.payment_id)
      .maybeSingle();

    if (!pay || !pay.contact_id) return { success: false, error: 'Original payment not found' };
    if (refundAmount > Number(pay.amount)) {
      return { success: false, error: 'Refund amount cannot exceed original payment amount.' };
    }

    const bank = banks.find((b) => b.id === pay.bank_account_id) || banks[0];
    const cashGlId = bank?.gl_account_id || accounts.find((a) => a.code === '1010')?.id;

    const { data: refundRow, error: rfdErr } = await supabase
      .from('refunds')
      .insert({
        workspace_id: session.workspaceId,
        refund_number: refundNumber,
        payment_id: pay.id,
        invoice_id: pay.invoice_id,
        contact_id: pay.contact_id,
        bank_account_id: bank?.id || null,
        amount: refundAmount,
        currency: pay.currency,
        exchange_rate: pay.exchange_rate,
        reason: payload.reason.trim(),
        status: 'processed',
        idempotency_key: payload.idempotency_key.trim(),
        approved_by: session.user.id,
        created_by: session.user.id,
        refund_date: today,
      })
      .select('*')
      .single();

    if (rfdErr || !refundRow) {
      return { success: false, error: rfdErr?.message || 'Failed to record refund' };
    }

    if (refundsGl && cashGlId) {
      const jeRes = await postJournalEntry(session.workspaceId, {
        entry_date: today,
        description: `Customer refund ${refundNumber}: ${payload.reason.trim()}`,
        reference_type: 'refund',
        reference_id: refundRow.id,
        currency: pay.currency,
        exchange_rate: pay.exchange_rate,
        idempotency_key: `je_rfd_${payload.idempotency_key.trim()}`,
        lines: [
          { account_id: refundsGl.id, contact_id: pay.contact_id, debit: refundAmount, credit: 0 },
          { account_id: cashGlId, contact_id: pay.contact_id, debit: 0, credit: refundAmount },
        ],
      });
      if (jeRes.entry) {
        await supabase
          .from('refunds')
          .update({ journal_entry_id: jeRes.entry.id })
          .eq('id', refundRow.id);
      }
    }

    await supabase
      .from('payments')
      .update({
        status: refundAmount === Number(pay.amount) ? 'refunded' : 'partially_refunded',
      })
      .eq('id', pay.id);

    if (bank) {
      await supabase
        .from('bank_cash_accounts')
        .update({
          current_balance: Number(
            (Number(bank.current_balance) - refundAmount * Number(pay.exchange_rate || 1)).toFixed(2)
          ),
        })
        .eq('id', bank.id);
    }

    await recordSecurityAuditLog({
      workspaceId: session.workspaceId,
      actorUserId: session.user.id,
      actorRole: session.role,
      action: 'refund.processed',
      entityType: 'refund',
      entityId: refundRow.id,
      summary: `Issued refund ${refundNumber} (${pay.currency} ${refundAmount})`,
    });

    try {
      revalidatePath('/invoices');
      revalidatePath('/accounting');
    } catch {}

    return { success: true, refund: refundRow as RefundRecord };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}

// ============================================================================
// EXPENSES & SUPPLIER PAYABLES (AP)
// ============================================================================

export async function getExpenses(
  workspaceId: string,
  options?: { category?: ExpenseCategory | 'all'; search?: string }
): Promise<Expense[]> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'expenses:read',
  });

  const testStore = getTestStore();
  if (testStore) {
    let list = [...(testStore.expenses.get(session.workspaceId) || [])];
    if (options?.category && options.category !== 'all') {
      list = list.filter((e) => e.category === options.category);
    }
    if (options?.search?.trim()) {
      const q = options.search.trim().toLowerCase();
      list = list.filter(
        (e) => e.title.toLowerCase().includes(q) || e.expense_number.toLowerCase().includes(q)
      );
    }
    return list;
  }

  const supabase = await createClient();
  if (!supabase) return [];

  let query = supabase
    .from('expenses')
    .select('*')
    .eq('workspace_id', session.workspaceId);

  if (options?.category && options.category !== 'all') {
    query = query.eq('category', options.category);
  }
  if (options?.search?.trim()) {
    const term = `%${options.search.trim()}%`;
    query = query.or(`title.ilike.${term},expense_number.ilike.${term}`);
  }

  const { data } = await query.order('expense_date', { ascending: false });
  return (data || []) as Expense[];
}

export async function recordExpense(
  workspaceId: string,
  payload: {
    category: ExpenseCategory;
    title: string;
    description?: string;
    amount: number;
    currency?: string;
    exchange_rate?: number;
    expense_date?: string;
    payment_method?: string;
    payment_status?: 'paid' | 'unpaid';
    bank_account_id?: string | null;
    supplier_id?: string | null;
    reference_number?: string;
  }
): Promise<{ success: boolean; expense?: Expense; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'expenses:write',
    });

    const amount = Number(Number(payload.amount || 0).toFixed(2));
    if (!payload.title?.trim() || amount <= 0) {
      return { success: false, error: 'Expense title and positive amount are required.' };
    }

    const accounts = await ensureChartOfAccountsSeeded(session.workspaceId);
    const banks = await getBankCashAccounts(session.workspaceId);
    const expCode =
      payload.category === 'marketing'
        ? '5200'
        : payload.category === 'salaries'
        ? '5300'
        : payload.category === 'bank_charges'
        ? '5400'
        : '5100';
    const expGl = accounts.find((a) => a.code === expCode) || accounts.find((a) => a.account_type === 'expense');
    const apGl = accounts.find((a) => a.code === '2000');
    const bank = banks.find((b) => b.id === payload.bank_account_id) || banks[0];
    const cashGlId = bank?.gl_account_id || accounts.find((a) => a.code === '1010')?.id;

    const currency = payload.currency || 'BDT';
    const exchangeRate = Math.max(0.0001, Number(payload.exchange_rate) || 1);
    const expenseDate = payload.expense_date || new Date().toISOString().slice(0, 10);
    const paymentStatus = payload.payment_status || 'paid';
    const expenseNumber = `AZR-EXP-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;

    const creditGlId = paymentStatus === 'paid' ? cashGlId : apGl?.id;
    const testStore = getTestStore();

    if (testStore) {
      const expId = crypto.randomUUID();
      let jeId: string | null = null;
      if (expGl && creditGlId) {
        const jeRes = await postJournalEntry(session.workspaceId, {
          entry_date: expenseDate,
          description: `Expense ${expenseNumber}: ${payload.title.trim()}`,
          reference_type: 'expense',
          reference_id: expId,
          currency,
          exchange_rate: exchangeRate,
          idempotency_key: `je_exp_${expId}`,
          lines: [
            { account_id: expGl.id, debit: amount, credit: 0 },
            { account_id: creditGlId, debit: 0, credit: amount },
          ],
        });
        jeId = jeRes.entry?.id || null;
      }

      const created: Expense = {
        id: expId,
        workspace_id: session.workspaceId,
        expense_number: expenseNumber,
        category: payload.category,
        gl_account_id: expGl?.id || null,
        bank_account_id: paymentStatus === 'paid' ? bank?.id || null : null,
        supplier_id: payload.supplier_id || null,
        title: payload.title.trim(),
        description: payload.description?.trim() || null,
        amount,
        currency,
        exchange_rate: exchangeRate,
        expense_date: expenseDate,
        payment_method: payload.payment_method || 'bank_transfer',
        payment_status: paymentStatus,
        reference_number: payload.reference_number?.trim() || null,
        attachment_url: null,
        is_reconciled: false,
        reconciled_at: null,
        journal_entry_id: jeId,
        created_by: session.user.id,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      const list = testStore.expenses.get(session.workspaceId) || [];
      list.unshift(created);
      testStore.expenses.set(session.workspaceId, list);
      if (paymentStatus === 'paid' && bank) {
        bank.current_balance = Number(
          (Number(bank.current_balance) - amount * exchangeRate).toFixed(2)
        );
      }
      return { success: true, expense: created };
    }

    const supabase = await createClient();
    if (!supabase) return { success: false, error: 'Database unconfigured' };

    const { data: expRow, error: expErr } = await supabase
      .from('expenses')
      .insert({
        workspace_id: session.workspaceId,
        expense_number: expenseNumber,
        category: payload.category,
        gl_account_id: expGl?.id || null,
        bank_account_id: paymentStatus === 'paid' ? bank?.id || null : null,
        supplier_id: payload.supplier_id || null,
        title: payload.title.trim(),
        description: payload.description?.trim() || null,
        amount,
        currency,
        exchange_rate: exchangeRate,
        expense_date: expenseDate,
        payment_method: payload.payment_method || 'bank_transfer',
        payment_status: paymentStatus,
        reference_number: payload.reference_number?.trim() || null,
        created_by: session.user.id,
      })
      .select('*')
      .single();

    if (expErr || !expRow) return { success: false, error: expErr?.message || 'Failed to record expense' };

    if (expGl && creditGlId) {
      const jeRes = await postJournalEntry(session.workspaceId, {
        entry_date: expenseDate,
        description: `Expense ${expenseNumber}: ${payload.title.trim()}`,
        reference_type: 'expense',
        reference_id: expRow.id,
        currency,
        exchange_rate: exchangeRate,
        idempotency_key: `je_exp_${expRow.id}`,
        lines: [
          { account_id: expGl.id, debit: amount, credit: 0 },
          { account_id: creditGlId, debit: 0, credit: amount },
        ],
      });
      if (jeRes.entry) {
        await supabase
          .from('expenses')
          .update({ journal_entry_id: jeRes.entry.id })
          .eq('id', expRow.id);
      }
    }

    if (paymentStatus === 'paid' && bank) {
      await supabase
        .from('bank_cash_accounts')
        .update({
          current_balance: Number(
            (Number(bank.current_balance) - amount * exchangeRate).toFixed(2)
          ),
        })
        .eq('id', bank.id);
    }

    try {
      revalidatePath('/expenses');
      revalidatePath('/accounting');
      revalidatePath('/dashboard');
    } catch {}
    return { success: true, expense: expRow as Expense };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}

export async function getSupplierPayables(workspaceId: string): Promise<SupplierPayable[]> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'accounting:read',
  });

  const testStore = getTestStore();
  if (testStore) {
    return testStore.supplierPayables.get(session.workspaceId) || [];
  }

  const supabase = await createClient();
  if (!supabase) return [];
  const { data } = await supabase
    .from('supplier_payables')
    .select('*, supplier:suppliers(id, name, category)')
    .eq('workspace_id', session.workspaceId)
    .order('due_date', { ascending: true });
  return (data || []) as SupplierPayable[];
}

export async function recordSupplierPayableBill(
  workspaceId: string,
  payload: {
    supplier_id: string;
    booking_id?: string | null;
    due_date: string;
    total_amount: number;
    currency?: string;
    exchange_rate?: number;
    notes?: string;
  }
): Promise<{ success: boolean; payable?: SupplierPayable; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'accounting:write',
    });

    const amount = Number(Number(payload.total_amount || 0).toFixed(2));
    if (!payload.supplier_id || !payload.due_date || amount <= 0) {
      return { success: false, error: 'Supplier, due date, and positive bill amount are required.' };
    }

    const accounts = await ensureChartOfAccountsSeeded(session.workspaceId);
    const cogsAcc = accounts.find((a) => a.code === '5000');
    const apAcc = accounts.find((a) => a.code === '2000');
    const currency = payload.currency || 'BDT';
    const exchangeRate = Math.max(0.0001, Number(payload.exchange_rate) || 1);
    const issueDate = new Date().toISOString().slice(0, 10);
    const billNumber = `AZR-BILL-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;

    const testStore = getTestStore();
    if (testStore) {
      const billId = crypto.randomUUID();
      let jeId: string | null = null;
      if (cogsAcc && apAcc) {
        const jeRes = await postJournalEntry(session.workspaceId, {
          entry_date: issueDate,
          description: `Supplier bill ${billNumber}`,
          reference_type: 'supplier_bill',
          reference_id: billId,
          currency,
          exchange_rate: exchangeRate,
          idempotency_key: `je_bill_${billId}`,
          lines: [
            { account_id: cogsAcc.id, supplier_id: payload.supplier_id, debit: amount, credit: 0 },
            { account_id: apAcc.id, supplier_id: payload.supplier_id, debit: 0, credit: amount },
          ],
        });
        jeId = jeRes.entry?.id || null;
      }
      const bill: SupplierPayable = {
        id: billId,
        workspace_id: session.workspaceId,
        bill_number: billNumber,
        supplier_id: payload.supplier_id,
        booking_id: payload.booking_id || null,
        visa_application_id: null,
        issue_date: issueDate,
        due_date: payload.due_date,
        status: 'open',
        currency,
        exchange_rate: exchangeRate,
        total_amount: amount,
        amount_paid: 0,
        balance_due: amount,
        expense_account_id: cogsAcc?.id || null,
        journal_entry_id: jeId,
        notes: payload.notes?.trim() || null,
        created_by: session.user.id,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      const list = testStore.supplierPayables.get(session.workspaceId) || [];
      list.unshift(bill);
      testStore.supplierPayables.set(session.workspaceId, list);
      return { success: true, payable: bill };
    }

    const supabase = await createClient();
    if (!supabase) return { success: false, error: 'Database unconfigured' };

    const { data: billRow, error } = await supabase
      .from('supplier_payables')
      .insert({
        workspace_id: session.workspaceId,
        bill_number: billNumber,
        supplier_id: payload.supplier_id,
        booking_id: payload.booking_id || null,
        issue_date: issueDate,
        due_date: payload.due_date,
        status: 'open',
        currency,
        exchange_rate: exchangeRate,
        total_amount: amount,
        amount_paid: 0,
        balance_due: amount,
        expense_account_id: cogsAcc?.id || null,
        notes: payload.notes?.trim() || null,
        created_by: session.user.id,
      })
      .select('*')
      .single();

    if (error || !billRow) return { success: false, error: error?.message || 'Failed to record supplier bill' };

    if (cogsAcc && apAcc) {
      const jeRes = await postJournalEntry(session.workspaceId, {
        entry_date: issueDate,
        description: `Supplier bill ${billNumber}`,
        reference_type: 'supplier_bill',
        reference_id: billRow.id,
        currency,
        exchange_rate: exchangeRate,
        idempotency_key: `je_bill_${billRow.id}`,
        lines: [
          { account_id: cogsAcc.id, supplier_id: payload.supplier_id, debit: amount, credit: 0 },
          { account_id: apAcc.id, supplier_id: payload.supplier_id, debit: 0, credit: amount },
        ],
      });
      if (jeRes.entry) {
        await supabase
          .from('supplier_payables')
          .update({ journal_entry_id: jeRes.entry.id })
          .eq('id', billRow.id);
      }
    }

    try {
      revalidatePath('/accounting');
    } catch {}
    return { success: true, payable: billRow as SupplierPayable };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}

export async function settleSupplierPayable(
  workspaceId: string,
  payload: {
    payable_id: string;
    bank_account_id?: string | null;
    amount: number;
    payment_method: PaymentMethod;
    idempotency_key: string;
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'accounting:write',
    });

    const amount = Number(Number(payload.amount || 0).toFixed(2));
    if (amount <= 0 || !payload.idempotency_key?.trim()) {
      return { success: false, error: 'Positive amount and idempotency key required.' };
    }

    const accounts = await ensureChartOfAccountsSeeded(session.workspaceId);
    const apAcc = accounts.find((a) => a.code === '2000');
    const banks = await getBankCashAccounts(session.workspaceId);
    const bank = banks.find((b) => b.id === payload.bank_account_id) || banks[0];
    const cashGlId = bank?.gl_account_id || accounts.find((a) => a.code === '1010')?.id;
    const today = new Date().toISOString().slice(0, 10);
    const payNumber = `AZR-SPAY-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;

    const testStore = getTestStore();
    if (testStore) {
      const bills = testStore.supplierPayables.get(session.workspaceId) || [];
      const bill = bills.find((b) => b.id === payload.payable_id);
      if (!bill) return { success: false, error: 'Supplier bill not found' };
      if (amount > bill.balance_due + 0.001) return { success: false, error: 'Amount exceeds bill balance due.' };

      const payments = testStore.payments.get(session.workspaceId) || [];
      if (payments.some((p) => p.idempotency_key === payload.idempotency_key.trim())) {
        return { success: false, error: 'Duplicate supplier payment prevented.' };
      }

      let jeId: string | null = null;
      if (apAcc && cashGlId) {
        const jeRes = await postJournalEntry(session.workspaceId, {
          entry_date: today,
          description: `Supplier settlement ${payNumber} for ${bill.bill_number}`,
          reference_type: 'supplier_payment',
          currency: bill.currency,
          exchange_rate: bill.exchange_rate,
          idempotency_key: `je_spay_${payload.idempotency_key.trim()}`,
          lines: [
            { account_id: apAcc.id, supplier_id: bill.supplier_id, debit: amount, credit: 0 },
            { account_id: cashGlId, supplier_id: bill.supplier_id, debit: 0, credit: amount },
          ],
        });
        jeId = jeRes.entry?.id || null;
      }

      payments.unshift({
        id: crypto.randomUUID(),
        workspace_id: session.workspaceId,
        payment_number: payNumber,
        direction: 'outbound',
        contact_id: null,
        invoice_id: null,
        supplier_id: bill.supplier_id,
        supplier_payable_id: bill.id,
        bank_account_id: bank?.id || null,
        amount,
        currency: bill.currency,
        exchange_rate: bill.exchange_rate,
        payment_method: payload.payment_method,
        reference_number: null,
        payment_date: today,
        status: 'completed',
        idempotency_key: payload.idempotency_key.trim(),
        is_reconciled: false,
        reconciled_at: null,
        reconciled_by: null,
        journal_entry_id: jeId,
        notes: null,
        created_by: session.user.id,
        created_at: new Date().toISOString(),
      });
      testStore.payments.set(session.workspaceId, payments);

      bill.amount_paid = Number((bill.amount_paid + amount).toFixed(2));
      bill.balance_due = Math.max(0, Number((bill.total_amount - bill.amount_paid).toFixed(2)));
      bill.status = bill.balance_due === 0 ? 'paid' : 'partially_paid';
      if (bank) {
        bank.current_balance = Number((bank.current_balance - amount * bill.exchange_rate).toFixed(2));
      }
      return { success: true };
    }

    const supabase = await createClient();
    if (!supabase) return { success: false, error: 'Database unconfigured' };

    const { data: bill } = await supabase
      .from('supplier_payables')
      .select('*')
      .eq('workspace_id', session.workspaceId)
      .eq('id', payload.payable_id)
      .maybeSingle();

    if (!bill) return { success: false, error: 'Supplier bill not found' };
    if (amount > Number(bill.balance_due) + 0.001) {
      return { success: false, error: 'Amount exceeds bill balance due.' };
    }

    const { data: payRow, error: payErr } = await supabase
      .from('payments')
      .insert({
        workspace_id: session.workspaceId,
        payment_number: payNumber,
        direction: 'outbound',
        supplier_id: bill.supplier_id,
        supplier_payable_id: bill.id,
        bank_account_id: bank?.id || null,
        amount,
        currency: bill.currency,
        exchange_rate: bill.exchange_rate,
        payment_method: payload.payment_method,
        payment_date: today,
        status: 'completed',
        idempotency_key: payload.idempotency_key.trim(),
        created_by: session.user.id,
      })
      .select('*')
      .single();

    if (payErr || !payRow) return { success: false, error: payErr?.message || 'Supplier payment failed' };

    if (apAcc && cashGlId) {
      await postJournalEntry(session.workspaceId, {
        entry_date: today,
        description: `Supplier settlement ${payNumber} for ${bill.bill_number}`,
        reference_type: 'supplier_payment',
        reference_id: payRow.id,
        currency: bill.currency,
        exchange_rate: bill.exchange_rate,
        idempotency_key: `je_spay_${payload.idempotency_key.trim()}`,
        lines: [
          { account_id: apAcc.id, supplier_id: bill.supplier_id, debit: amount, credit: 0 },
          { account_id: cashGlId, supplier_id: bill.supplier_id, debit: 0, credit: amount },
        ],
      });
    }

    const nextPaid = Number((Number(bill.amount_paid) + amount).toFixed(2));
    const nextBal = Math.max(0, Number((Number(bill.total_amount) - nextPaid).toFixed(2)));
    await supabase
      .from('supplier_payables')
      .update({
        amount_paid: nextPaid,
        balance_due: nextBal,
        status: nextBal === 0 ? 'paid' : 'partially_paid',
      })
      .eq('id', bill.id);

    if (bank) {
      await supabase
        .from('bank_cash_accounts')
        .update({
          current_balance: Number(
            (Number(bank.current_balance) - amount * Number(bill.exchange_rate || 1)).toFixed(2)
          ),
        })
        .eq('id', bank.id);
    }

    try {
      revalidatePath('/accounting');
    } catch {}
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}

export async function reconcilePaymentTransaction(
  workspaceId: string,
  paymentId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await getAuthorizedWorkspace({
      requestedWorkspaceId: workspaceId,
      requiredPermission: 'accounting:write',
    });

    const now = new Date().toISOString();
    const testStore = getTestStore();
    if (testStore) {
      const payments = testStore.payments.get(session.workspaceId) || [];
      const p = payments.find((x) => x.id === paymentId);
      if (!p) return { success: false, error: 'Payment not found' };
      p.is_reconciled = true;
      p.reconciled_at = now;
      p.reconciled_by = session.user.id;
      return { success: true };
    }

    const supabase = await createClient();
    if (!supabase) return { success: false, error: 'Database unconfigured' };

    const { error } = await supabase
      .from('payments')
      .update({
        is_reconciled: true,
        reconciled_at: now,
        reconciled_by: session.user.id,
      })
      .eq('workspace_id', session.workspaceId)
      .eq('id', paymentId);

    if (error) return { success: false, error: error.message };
    try {
      revalidatePath('/accounting');
    } catch {}
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Authorization error' };
  }
}

// ============================================================================
// FINANCIAL PERIOD REPORTS: PROFIT & LOSS (P&L) AND CASH-FLOW (IN BASE BDT)
// ============================================================================

export async function getFinancialReports(
  workspaceId: string,
  periodStart: string,
  periodEnd: string
): Promise<{
  profitAndLoss: ProfitAndLossReport;
  cashFlow: CashFlowReport;
}> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'accounting:read',
  });

  const accounts = await ensureChartOfAccountsSeeded(session.workspaceId);
  const entries = await getJournalEntries(session.workspaceId, {
    startDate: periodStart,
    endDate: periodEnd,
  });
  const banks = await getBankCashAccounts(session.workspaceId);
  const { payments, refunds } = await getPaymentsAndReceipts(session.workspaceId);
  const expenses = await getExpenses(session.workspaceId);

  const accById = new Map(accounts.map((a) => [a.id, a]));
  const netByAccount = new Map<string, number>();

  for (const entry of entries) {
    if (entry.status !== 'posted') continue;
    for (const line of entry.lines || []) {
      const acc = accById.get(line.account_id);
      if (!acc) continue;
      const prev = netByAccount.get(acc.id) || 0;
      const delta =
        acc.account_type === 'revenue'
          ? Number(line.base_credit_bdt || 0) - Number(line.base_debit_bdt || 0)
          : Number(line.base_debit_bdt || 0) - Number(line.base_credit_bdt || 0);
      netByAccount.set(acc.id, Number((prev + delta).toFixed(2)));
    }
  }

  const revenueLines: Array<{ code: string; name: string; amountBdt: number }> = [];
  const cogsLines: Array<{ code: string; name: string; amountBdt: number }> = [];
  const operatingExpenseLines: Array<{ code: string; name: string; amountBdt: number }> = [];

  for (const acc of accounts) {
    const val = netByAccount.get(acc.id) || 0;
    if (val === 0) continue;
    if (acc.account_type === 'revenue') {
      revenueLines.push({ code: acc.code, name: acc.name, amountBdt: val });
    } else if (acc.account_type === 'expense' && acc.subtype === 'cost_of_sales') {
      cogsLines.push({ code: acc.code, name: acc.name, amountBdt: val });
    } else if (acc.account_type === 'expense') {
      operatingExpenseLines.push({ code: acc.code, name: acc.name, amountBdt: val });
    }
  }

  const totalRevenueBdt = Number(
    revenueLines.reduce((s, r) => s + r.amountBdt, 0).toFixed(2)
  );
  const totalCogsBdt = Number(
    cogsLines.reduce((s, r) => s + r.amountBdt, 0).toFixed(2)
  );
  const grossProfitBdt = Number((totalRevenueBdt - totalCogsBdt).toFixed(2));
  const totalOperatingExpensesBdt = Number(
    operatingExpenseLines.reduce((s, r) => s + r.amountBdt, 0).toFixed(2)
  );
  const netProfitBdt = Number(
    (grossProfitBdt - totalOperatingExpensesBdt).toFixed(2)
  );

  // Cash-Flow aggregation over period
  const openingCashBdt = Number(
    banks.reduce((s, b) => s + Number(b.opening_balance || 0), 0).toFixed(2)
  );
  const inboundCustomerPaymentsBdt = Number(
    payments
      .filter(
        (p) =>
          p.direction === 'inbound' &&
          p.payment_date >= periodStart &&
          p.payment_date <= periodEnd
      )
      .reduce((s, p) => s + Number(p.amount) * Number(p.exchange_rate || 1), 0)
      .toFixed(2)
  );
  const outboundSupplierPaymentsBdt = Number(
    payments
      .filter(
        (p) =>
          p.direction === 'outbound' &&
          p.payment_date >= periodStart &&
          p.payment_date <= periodEnd
      )
      .reduce((s, p) => s + Number(p.amount) * Number(p.exchange_rate || 1), 0)
      .toFixed(2)
  );
  const outboundRefundsBdt = Number(
    refunds
      .filter((r) => r.refund_date >= periodStart && r.refund_date <= periodEnd)
      .reduce((s, r) => s + Number(r.amount) * Number(r.exchange_rate || 1), 0)
      .toFixed(2)
  );
  const outboundExpensesBdt = Number(
    expenses
      .filter(
        (e) =>
          e.payment_status === 'paid' &&
          e.expense_date >= periodStart &&
          e.expense_date <= periodEnd
      )
      .reduce((s, e) => s + Number(e.amount) * Number(e.exchange_rate || 1), 0)
      .toFixed(2)
  );

  const netCashMovementBdt = Number(
    (
      inboundCustomerPaymentsBdt -
      outboundRefundsBdt -
      outboundSupplierPaymentsBdt -
      outboundExpensesBdt
    ).toFixed(2)
  );
  const closingCashBdt = Number(
    banks.reduce((s, b) => s + Number(b.current_balance || 0), 0).toFixed(2)
  );

  return {
    profitAndLoss: {
      periodStart,
      periodEnd,
      baseCurrency: 'BDT',
      revenueLines,
      totalRevenueBdt,
      cogsLines,
      totalCogsBdt,
      grossProfitBdt,
      operatingExpenseLines,
      totalOperatingExpensesBdt,
      netProfitBdt,
    },
    cashFlow: {
      periodStart,
      periodEnd,
      baseCurrency: 'BDT',
      openingCashBdt,
      inboundCustomerPaymentsBdt,
      outboundRefundsBdt,
      outboundSupplierPaymentsBdt,
      outboundExpensesBdt,
      netCashMovementBdt,
      closingCashBdt,
    },
  };
}
