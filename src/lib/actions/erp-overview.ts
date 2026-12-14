'use server';

import { createClient } from '@/lib/supabase/server';
import {
  getAuthorizedWorkspace,
  roleHasPermission,
} from '@/lib/security/auth-context';
import { getTestStore } from '@/lib/security/test-mock-store';
import { isFakeDemoContact } from '@/lib/erp/demo-filter';
import {
  ErpOverviewSnapshot,
  Invoice,
  TravelBooking,
  VisaApplication,
  Expense,
  Quotation,
  SupplierPayable,
} from '@/lib/types/erp';

export type OverviewDateRange = '7d' | '30d' | '90d' | 'month' | 'custom';

export interface OverviewFilterOptions {
  fromDate?: string;
  toDate?: string;
  statusFilter?: 'all' | 'active' | 'pending';
}

function resolveRangeCutoff(
  dateRange: OverviewDateRange,
  options?: OverviewFilterOptions
): {
  label: string;
  cutoffIso: string;
  cutoffDate: string;
  endDate: string | null;
  endIso: string | null;
  monthStartDate: string;
} {
  const now = new Date();
  const monthStart = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;

  if (dateRange === 'custom' && (options?.fromDate || options?.toDate)) {
    const from = options.fromDate || monthStart;
    const to = options.toDate || now.toISOString().slice(0, 10);
    return {
      label: `${from} to ${to}`,
      cutoffIso: `${from}T00:00:00.000Z`,
      cutoffDate: from,
      endDate: to,
      endIso: `${to}T23:59:59.999Z`,
      monthStartDate: from,
    };
  }

  if (dateRange === 'month') {
    return {
      label: 'This month',
      cutoffIso: `${monthStart}T00:00:00.000Z`,
      cutoffDate: monthStart,
      endDate: null,
      endIso: null,
      monthStartDate: monthStart,
    };
  }
  const days = dateRange === '7d' ? 7 : dateRange === '90d' ? 90 : 30;
  const cutoff = new Date(now.getTime() - days * 86400_000);
  return {
    label: `Last ${days} days`,
    cutoffIso: cutoff.toISOString(),
    cutoffDate: cutoff.toISOString().slice(0, 10),
    endDate: null,
    endIso: null,
    monthStartDate: monthStart,
  };
}

export async function getErpOverviewSnapshot(
  workspaceId: string,
  dateRange: OverviewDateRange = '30d',
  options?: OverviewFilterOptions
): Promise<ErpOverviewSnapshot> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'overview:read',
  });

  const { label, cutoffIso, cutoffDate, endDate, endIso, monthStartDate } =
    resolveRangeCutoff(dateRange, options);
  const todayStr = new Date().toISOString().slice(0, 10);
  const canSeeFinance =
    roleHasPermission(session.role, 'invoices:read') ||
    roleHasPermission(session.role, 'accounting:read');
  const canSeeExpenses = roleHasPermission(session.role, 'expenses:read');
  const canSeeSuppliers =
    roleHasPermission(session.role, 'suppliers:read') || canSeeFinance;
  const canSeeBookings = roleHasPermission(session.role, 'bookings:read');
  const canSeeVisas = roleHasPermission(session.role, 'visas:read');

  const testStore = getTestStore();
  if (testStore) {
    const contacts = (testStore.contacts.get(session.workspaceId) || []).filter(
      (c) => !c.is_archived && !isFakeDemoContact(c)
    );
    const enquiries = testStore.enquiries.get(session.workspaceId) || [];
    const bookings = canSeeBookings ? testStore.bookings.get(session.workspaceId) || [] : [];
    const visas = canSeeVisas ? testStore.visas.get(session.workspaceId) || [] : [];
    const invoices = canSeeFinance ? testStore.invoices.get(session.workspaceId) || [] : [];
    const payables = canSeeSuppliers ? testStore.supplierPayables.get(session.workspaceId) || [] : [];
    const bankAccounts = canSeeFinance ? testStore.bankAccounts.get(session.workspaceId) || [] : [];
    const expenses = canSeeExpenses ? testStore.expenses.get(session.workspaceId) || [] : [];
    const tasks = testStore.tasks.get(session.workspaceId) || [];
    const activities = testStore.activities.get(session.workspaceId) || [];
    const executions = testStore.workflowExecutions.get(session.workspaceId) || [];

    return buildSnapshot({
      label,
      todayStr,
      cutoffIso,
      cutoffDate,
      endDate,
      endIso,
      monthStartDate,
      statusFilter: options?.statusFilter || 'all',
      contacts,
      enquiries,
      bookings,
      visas,
      invoices,
      payables,
      bankAccounts,
      expenses,
      tasks,
      staffCount: 1,
      activities,
      executions,
    });
  }

  const supabase = await createClient();
  if (!supabase) {
    return buildEmptySnapshot(label);
  }

  const [
    contactsRes,
    enquiriesRes,
    bookingsRes,
    visasRes,
    invoicesRes,
    payablesRes,
    bankAccountsRes,
    expensesRes,
    tasksRes,
    staffRes,
    activitiesRes,
    executionsRes,
  ] = await Promise.all([
    supabase
      .from('contacts')
      .select('id, first_name, last_name, email, lifecycle_stage, lead_status, is_demo, created_at')
      .eq('workspace_id', session.workspaceId)
      .eq('is_archived', false),
    supabase
      .from('customer_enquiries')
      .select('id, status, created_at')
      .eq('workspace_id', session.workspaceId),
    canSeeBookings
      ? supabase
          .from('travel_bookings')
          .select('id, booking_reference, contact_id, title, destination, booking_type, travel_start_date, status, customer_price, currency')
          .eq('workspace_id', session.workspaceId)
          .order('travel_start_date', { ascending: true })
      : Promise.resolve({ data: [] }),
    canSeeVisas
      ? supabase
          .from('visa_applications')
          .select('id, status, current_stage, service_charge, embassy_fee')
          .eq('workspace_id', session.workspaceId)
      : Promise.resolve({ data: [] }),
    canSeeFinance
      ? supabase
          .from('invoices')
          .select('id, status, total_amount, amount_paid, balance_due, exchange_rate, issue_date')
          .eq('workspace_id', session.workspaceId)
      : Promise.resolve({ data: [] }),
    canSeeSuppliers
      ? supabase
          .from('supplier_payables')
          .select('id, status, balance_due, exchange_rate, due_date')
          .eq('workspace_id', session.workspaceId)
      : Promise.resolve({ data: [] }),
    canSeeFinance
      ? supabase
          .from('bank_cash_accounts')
          .select('id, current_balance, is_active')
          .eq('workspace_id', session.workspaceId)
          .eq('is_active', true)
      : Promise.resolve({ data: [] }),
    canSeeExpenses
      ? supabase
          .from('expenses')
          .select('id, amount, exchange_rate, expense_date, payment_status')
          .eq('workspace_id', session.workspaceId)
      : Promise.resolve({ data: [] }),
    supabase
      .from('tasks')
      .select('id, status')
      .eq('workspace_id', session.workspaceId)
      .eq('status', 'pending'),
    supabase
      .from('workspace_members')
      .select('id, role, is_active')
      .eq('workspace_id', session.workspaceId)
      .neq('role', 'customer'),
    supabase
      .from('activities')
      .select('id, type, title, description, created_at')
      .eq('workspace_id', session.workspaceId)
      .order('created_at', { ascending: false })
      .limit(12),
    supabase
      .from('workflow_executions')
      .select('id, status, created_at')
      .eq('workspace_id', session.workspaceId)
      .eq('status', 'failed')
      .gte('created_at', cutoffIso),
  ]);

  const genuineContacts = ((contactsRes.data || []) as any[]).filter(
    (c) => !isFakeDemoContact(c)
  );
  const activeStaffCount = ((staffRes.data || []) as any[]).filter(
    (m) => m.is_active !== false
  ).length;

  return buildSnapshot({
    label,
    todayStr,
    cutoffIso,
    cutoffDate,
    endDate,
    endIso,
    monthStartDate,
    statusFilter: options?.statusFilter || 'all',
    contacts: genuineContacts,
    enquiries: (enquiriesRes.data || []) as any[],
    bookings: (bookingsRes.data || []) as any[],
    visas: (visasRes.data || []) as any[],
    invoices: (invoicesRes.data || []) as any[],
    payables: (payablesRes.data || []) as any[],
    bankAccounts: (bankAccountsRes.data || []) as any[],
    expenses: (expensesRes.data || []) as any[],
    tasks: (tasksRes.data || []) as any[],
    staffCount: activeStaffCount,
    activities: (activitiesRes.data || []) as any[],
    executions: (executionsRes.data || []) as any[],
  });
}

function buildEmptySnapshot(label: string): ErpOverviewSnapshot {
  return {
    dateRange: label,
    baseCurrency: 'BDT',
    totalCustomers: 0,
    newEnquiries: 0,
    activeLeads: 0,
    confirmedBookings: 0,
    pendingVisaApplications: 0,
    upcomingTravelDates: [],
    monthlyRevenueBdt: 0,
    outstandingInvoicesCount: 0,
    outstandingInvoicesAmountBdt: 0,
    accountsPayableBdt: 0,
    accountsPayableCount: 0,
    monthlyExpensesBdt: 0,
    cashBankBalanceBdt: 0,
    cashBankAccountsCount: 0,
    pendingTasksCount: 0,
    activeStaffCount: 0,
    automationFailuresCount: 0,
    refreshedAt: new Date().toISOString(),
    recentActivities: [],
  };
}

function buildSnapshot(params: {
  label: string;
  todayStr: string;
  cutoffIso: string;
  cutoffDate: string;
  endDate: string | null;
  endIso: string | null;
  monthStartDate: string;
  statusFilter: 'all' | 'active' | 'pending';
  contacts: any[];
  enquiries: any[];
  bookings: any[];
  visas: any[];
  invoices: any[];
  payables: any[];
  bankAccounts: any[];
  expenses: any[];
  tasks: any[];
  staffCount: number;
  activities: any[];
  executions: any[];
}): ErpOverviewSnapshot {
  const {
    label,
    todayStr,
    cutoffIso,
    cutoffDate,
    endDate,
    endIso,
    monthStartDate,
    statusFilter,
    contacts,
    enquiries,
    bookings,
    visas,
    invoices,
    payables,
    bankAccounts,
    expenses,
    tasks,
    staffCount,
    activities,
    executions,
  } = params;

  const contactNameMap = new Map<string, string>();
  for (const c of contacts) {
    contactNameMap.set(
      c.id,
      `${c.first_name || ''} ${c.last_name || ''}`.trim() || c.email || 'Customer'
    );
  }

  const newEnquiries = enquiries.filter((e) => {
    const inStart = e.status === 'new' || e.created_at >= cutoffIso;
    const inEnd = !endIso || e.created_at <= endIso;
    if (statusFilter === 'pending') return e.status === 'new' && inEnd;
    return inStart && inEnd;
  }).length;

  const activeLeads = contacts.filter(
    (c) =>
      ['lead', 'mql', 'sql', 'opportunity'].includes(c.lifecycle_stage) &&
      c.lead_status !== 'unqualified' &&
      c.lead_status !== 'customer'
  ).length;

  const confirmedBookingsList = bookings.filter((b) =>
    statusFilter === 'pending'
      ? b.status === 'pending' || b.status === 'in_progress'
      : b.status === 'confirmed' || b.status === 'ticketed' || b.status === 'completed'
  );

  const pendingVisaApplications = visas.filter((v) =>
    ['pending_documents', 'in_review', 'submitted', 'processing'].includes(v.status)
  ).length;

  const upcomingTravelDates = bookings
    .filter(
      (b) =>
        b.travel_start_date &&
        b.travel_start_date >= todayStr &&
        b.status !== 'cancelled' &&
        b.status !== 'refunded'
    )
    .sort((a, b) => String(a.travel_start_date).localeCompare(String(b.travel_start_date)))
    .slice(0, 8)
    .map((b) => ({
      bookingId: b.id,
      bookingReference: b.booking_reference,
      customerName: contactNameMap.get(b.contact_id) || 'Traveler',
      destination: b.destination || b.title || 'Itinerary',
      travelStartDate: b.travel_start_date,
      bookingType: b.booking_type,
      status: b.status,
    }));

  const periodStartDate = endDate ? cutoffDate : monthStartDate;
  const monthlyRevenueBdt = invoices
    .filter(
      (inv) =>
        inv.status !== 'void' &&
        inv.status !== 'draft' &&
        (!inv.issue_date || (inv.issue_date >= periodStartDate && (!endDate || inv.issue_date <= endDate)))
    )
    .reduce(
      (acc, inv) => acc + Number(inv.total_amount || 0) * Number(inv.exchange_rate || 1),
      0
    );

  const outstandingInvoices = invoices.filter(
    (inv) =>
      Number(inv.balance_due || 0) > 0 &&
      inv.status !== 'void' &&
      inv.status !== 'draft' &&
      inv.status !== 'refunded'
  );

  const outstandingInvoicesAmountBdt = outstandingInvoices.reduce(
    (acc, inv) => acc + Number(inv.balance_due || 0) * Number(inv.exchange_rate || 1),
    0
  );

  const unpaidPayables = payables.filter(
    (p) =>
      Number(p.balance_due || 0) > 0 &&
      p.status !== 'paid' &&
      p.status !== 'void'
  );

  const accountsPayableBdt = unpaidPayables.reduce(
    (acc, p) => acc + Number(p.balance_due || 0) * Number(p.exchange_rate || 1),
    0
  );

  const monthlyExpensesBdt = expenses
    .filter(
      (exp) =>
        !exp.expense_date ||
        (exp.expense_date >= periodStartDate && (!endDate || exp.expense_date <= endDate))
    )
    .reduce(
      (acc, exp) => acc + Number(exp.amount || 0) * Number(exp.exchange_rate || 1),
      0
    );

  const activeBankAccounts = bankAccounts.filter((b) => b.is_active !== false);
  const cashBankBalanceBdt = activeBankAccounts.reduce(
    (acc, b) => acc + Number(b.current_balance || 0),
    0
  );

  const pendingTasksCount = tasks.filter((t) => t.status === 'pending').length;
  const automationFailuresCount = executions.filter(
    (e) =>
      e.status === 'failed' &&
      (!e.created_at || (e.created_at >= cutoffIso && (!endIso || e.created_at <= endIso)))
  ).length;

  return {
    dateRange: label,
    baseCurrency: 'BDT',
    totalCustomers: contacts.length,
    newEnquiries,
    activeLeads,
    confirmedBookings: confirmedBookingsList.length,
    pendingVisaApplications,
    upcomingTravelDates,
    monthlyRevenueBdt: Math.round(monthlyRevenueBdt),
    outstandingInvoicesCount: outstandingInvoices.length,
    outstandingInvoicesAmountBdt: Math.round(outstandingInvoicesAmountBdt),
    accountsPayableBdt: Math.round(accountsPayableBdt),
    accountsPayableCount: unpaidPayables.length,
    monthlyExpensesBdt: Math.round(monthlyExpensesBdt),
    cashBankBalanceBdt: Math.round(cashBankBalanceBdt),
    cashBankAccountsCount: activeBankAccounts.length,
    pendingTasksCount,
    activeStaffCount: staffCount,
    automationFailuresCount,
    refreshedAt: new Date().toISOString(),
    recentActivities: activities.slice(0, 10).map((a) => ({
      id: a.id,
      type: a.type,
      title: a.title,
      description: a.description || null,
      created_at: a.created_at,
    })),
  };
}

export interface ErpAnalyticsReport {
  dateRangeLabel: string;
  baseCurrency: 'BDT';
  bookingSummary: {
    totalBookings: number;
    confirmedCount: number;
    totalSellingBdt: number;
    totalSupplierCostBdt: number;
    grossProfitBdt: number;
    marginPercent: number;
    byType: Array<{ type: string; count: number; revenueBdt: number; profitBdt: number }>;
  };
  visaSummary: {
    totalApplications: number;
    pendingCount: number;
    approvedCount: number;
    rejectedCount: number;
    totalServiceFeesBdt: number;
    byStage: Array<{ stage: string; count: number }>;
    byCountry: Array<{ country: string; count: number }>;
  };
  quotationSummary: {
    totalQuotes: number;
    acceptedCount: number;
    sentCount: number;
    conversionRate: number;
    totalQuotedValueBdt: number;
  };
  financeSummary: {
    totalBilledBdt: number;
    totalCollectedBdt: number;
    outstandingReceivablesBdt: number;
    overdueReceivablesBdt: number;
    totalExpensesBdt: number;
    unpaidSupplierPayablesBdt: number;
  };
}

export async function getErpReportsData(
  workspaceId: string,
  dateRange: OverviewDateRange = '30d'
): Promise<ErpAnalyticsReport> {
  const session = await getAuthorizedWorkspace({
    requestedWorkspaceId: workspaceId,
    requiredPermission: 'reports:read',
  });

  const { label, cutoffDate } = resolveRangeCutoff(dateRange);
  const todayStr = new Date().toISOString().slice(0, 10);

  let bookings: TravelBooking[] = [];
  let visas: VisaApplication[] = [];
  let quotations: Quotation[] = [];
  let invoices: Invoice[] = [];
  let expenses: Expense[] = [];
  let payables: SupplierPayable[] = [];

  const testStore = getTestStore();
  if (testStore) {
    bookings = testStore.bookings.get(session.workspaceId) || [];
    visas = testStore.visas.get(session.workspaceId) || [];
    quotations = testStore.quotations.get(session.workspaceId) || [];
    invoices = testStore.invoices.get(session.workspaceId) || [];
    expenses = testStore.expenses.get(session.workspaceId) || [];
    payables = testStore.supplierPayables.get(session.workspaceId) || [];
  } else {
    const supabase = await createClient();
    if (supabase) {
      const [bkRes, vsRes, qtRes, invRes, expRes, spRes] = await Promise.all([
        supabase.from('travel_bookings').select('*').eq('workspace_id', session.workspaceId),
        supabase.from('visa_applications').select('*').eq('workspace_id', session.workspaceId),
        supabase.from('quotations').select('*').eq('workspace_id', session.workspaceId),
        supabase.from('invoices').select('*').eq('workspace_id', session.workspaceId),
        supabase.from('expenses').select('*').eq('workspace_id', session.workspaceId),
        supabase.from('supplier_payables').select('*').eq('workspace_id', session.workspaceId),
      ]);
      bookings = (bkRes.data || []) as TravelBooking[];
      visas = (vsRes.data || []) as VisaApplication[];
      quotations = (qtRes.data || []) as Quotation[];
      invoices = (invRes.data || []) as Invoice[];
      expenses = (expRes.data || []) as Expense[];
      payables = (spRes.data || []) as SupplierPayable[];
    }
  }

  const scopedBookings = bookings.filter(
    (b) => b.status !== 'cancelled' && (!b.created_at || b.created_at.slice(0, 10) >= cutoffDate)
  );
  const totalSellingBdt = scopedBookings.reduce((a, b) => a + Number(b.customer_price || 0), 0);
  const totalSupplierCostBdt = scopedBookings.reduce((a, b) => a + Number(b.supplier_cost || 0), 0);
  const grossProfitBdt = totalSellingBdt - totalSupplierCostBdt;
  const marginPercent =
    totalSellingBdt > 0 ? Number(((grossProfitBdt / totalSellingBdt) * 100).toFixed(1)) : 0;

  const byTypeMap = new Map<string, { count: number; revenueBdt: number; profitBdt: number }>();
  for (const bk of scopedBookings) {
    const entry = byTypeMap.get(bk.booking_type) || { count: 0, revenueBdt: 0, profitBdt: 0 };
    entry.count++;
    entry.revenueBdt += Number(bk.customer_price || 0);
    entry.profitBdt += Number(bk.customer_price || 0) - Number(bk.supplier_cost || 0);
    byTypeMap.set(bk.booking_type, entry);
  }

  const scopedVisas = visas.filter((v) => !v.created_at || v.created_at.slice(0, 10) >= cutoffDate);
  const stageMap = new Map<string, number>();
  const countryMap = new Map<string, number>();
  for (const v of scopedVisas) {
    stageMap.set(v.current_stage, (stageMap.get(v.current_stage) || 0) + 1);
    countryMap.set(v.country, (countryMap.get(v.country) || 0) + 1);
  }

  const scopedQuotes = quotations.filter((q) => !q.created_at || q.created_at.slice(0, 10) >= cutoffDate);
  const acceptedCount = scopedQuotes.filter((q) => q.status === 'accepted').length;
  const sentCount = scopedQuotes.filter((q) => q.status === 'sent').length;
  const totalQuotedValueBdt = scopedQuotes.reduce((a, q) => a + Number(q.total_amount || 0), 0);

  const canSeeFinance = roleHasPermission(session.role, 'invoices:read');
  const activeInvoices = canSeeFinance
    ? invoices.filter((i) => i.status !== 'void' && i.status !== 'draft')
    : [];
  const totalBilledBdt = activeInvoices.reduce(
    (a, i) => a + Number(i.total_amount || 0) * Number(i.exchange_rate || 1),
    0
  );
  const totalCollectedBdt = activeInvoices.reduce(
    (a, i) => a + Number(i.amount_paid || 0) * Number(i.exchange_rate || 1),
    0
  );
  const outstandingReceivablesBdt = activeInvoices.reduce(
    (a, i) => a + Number(i.balance_due || 0) * Number(i.exchange_rate || 1),
    0
  );
  const overdueReceivablesBdt = activeInvoices
    .filter((i) => Number(i.balance_due || 0) > 0 && i.due_date && i.due_date < todayStr)
    .reduce((a, i) => a + Number(i.balance_due || 0) * Number(i.exchange_rate || 1), 0);

  const totalExpensesBdt = roleHasPermission(session.role, 'expenses:read')
    ? expenses
        .filter((e) => !e.expense_date || e.expense_date >= cutoffDate)
        .reduce((a, e) => a + Number(e.amount || 0) * Number(e.exchange_rate || 1), 0)
    : 0;

  const unpaidSupplierPayablesBdt = roleHasPermission(session.role, 'suppliers:read')
    ? payables
        .filter((p) => p.status !== 'paid' && p.status !== 'void')
        .reduce((a, p) => a + Number(p.balance_due || 0) * Number(p.exchange_rate || 1), 0)
    : 0;

  return {
    dateRangeLabel: label,
    baseCurrency: 'BDT',
    bookingSummary: {
      totalBookings: scopedBookings.length,
      confirmedCount: scopedBookings.filter(
        (b) => b.status === 'confirmed' || b.status === 'ticketed' || b.status === 'completed'
      ).length,
      totalSellingBdt: Math.round(totalSellingBdt),
      totalSupplierCostBdt: Math.round(totalSupplierCostBdt),
      grossProfitBdt: Math.round(grossProfitBdt),
      marginPercent,
      byType: Array.from(byTypeMap.entries()).map(([type, stats]) => ({ type, ...stats })),
    },
    visaSummary: {
      totalApplications: scopedVisas.length,
      pendingCount: scopedVisas.filter((v) =>
        ['pending_documents', 'in_review', 'submitted', 'processing'].includes(v.status)
      ).length,
      approvedCount: scopedVisas.filter((v) => v.status === 'approved' || v.status === 'delivered').length,
      rejectedCount: scopedVisas.filter((v) => v.status === 'rejected').length,
      totalServiceFeesBdt: Math.round(
        scopedVisas.reduce((a, v) => a + Number(v.service_charge || 0), 0)
      ),
      byStage: Array.from(stageMap.entries()).map(([stage, count]) => ({ stage, count })),
      byCountry: Array.from(countryMap.entries()).map(([country, count]) => ({ country, count })),
    },
    quotationSummary: {
      totalQuotes: scopedQuotes.length,
      acceptedCount,
      sentCount,
      conversionRate:
        scopedQuotes.length > 0 ? Math.round((acceptedCount / scopedQuotes.length) * 100) : 0,
      totalQuotedValueBdt: Math.round(totalQuotedValueBdt),
    },
    financeSummary: {
      totalBilledBdt: Math.round(totalBilledBdt),
      totalCollectedBdt: Math.round(totalCollectedBdt),
      outstandingReceivablesBdt: Math.round(outstandingReceivablesBdt),
      overdueReceivablesBdt: Math.round(overdueReceivablesBdt),
      totalExpensesBdt: Math.round(totalExpensesBdt),
      unpaidSupplierPayablesBdt: Math.round(unpaidSupplierPayablesBdt),
    },
  };
}
