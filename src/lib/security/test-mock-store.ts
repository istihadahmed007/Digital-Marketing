import { ShortsProject, ShortsClip, ShortsPublishingJob } from '@/lib/types/shorts';
import {
  SmmService,
  SmmOrder,
  SmmSettings,
  WorkspaceWallet,
  WorkspaceWalletTransaction,
} from '@/lib/types/social-marketing';
import {
  Contact,
  Company,
  Deal,
  Task,
  Activity,
  AutomationWorkflow,
  WorkflowExecution,
  WorkflowNodeExecution,
} from '@/lib/types/crm';
import {
  CustomerEnquiry,
  Quotation,
  Supplier,
  TravelBooking,
  VisaApplication,
  ChartOfAccount,
  BankCashAccount,
  JournalEntry,
  Invoice,
  Payment,
  Receipt,
  RefundRecord,
  Expense,
  SupplierPayable,
  BusinessDocument,
  ErpNotification,
  SecurityAuditLog,
} from '@/lib/types/erp';
import {
  IntegrationConnection,
  IntegrationResource,
  IntegrationCredentialRecord,
  IntegrationWebhookEndpointRecord,
  IntegrationEvent,
  IntegrationJob,
  IntegrationDeliveryLog,
} from '@/lib/types/nexusconnect';

export interface TestMockStore {
  projects: Map<string, ShortsProject[]>;
  clips: Map<string, ShortsClip[]>;
  jobs: Map<string, ShortsPublishingJob[]>;
  integrations: Map<string, Map<string, any>>;
  smmServices: Map<string, SmmService[]>;
  smmOrders: Map<string, SmmOrder[]>;
  smmSettings: Map<string, SmmSettings>;
  wallets: Map<string, WorkspaceWallet>;
  transactions: Map<string, WorkspaceWalletTransaction[]>;
  socialPosts: Map<string, any[]>;
  contentTemplates: Map<string, any[]>;
  // ERP test-only collections (strictly disabled outside NODE_ENV === 'test')
  contacts: Map<string, Contact[]>;
  companies: Map<string, Company[]>;
  deals: Map<string, Deal[]>;
  tasks: Map<string, Task[]>;
  activities: Map<string, Activity[]>;
  enquiries: Map<string, CustomerEnquiry[]>;
  quotations: Map<string, Quotation[]>;
  suppliers: Map<string, Supplier[]>;
  bookings: Map<string, TravelBooking[]>;
  visas: Map<string, VisaApplication[]>;
  chartOfAccounts: Map<string, ChartOfAccount[]>;
  bankAccounts: Map<string, BankCashAccount[]>;
  journalEntries: Map<string, JournalEntry[]>;
  invoices: Map<string, Invoice[]>;
  payments: Map<string, Payment[]>;
  receipts: Map<string, Receipt[]>;
  refunds: Map<string, RefundRecord[]>;
  expenses: Map<string, Expense[]>;
  supplierPayables: Map<string, SupplierPayable[]>;
  documents: Map<string, BusinessDocument[]>;
  notifications: Map<string, ErpNotification[]>;
  securityAuditLogs: Map<string, SecurityAuditLog[]>;
  workflows: Map<string, AutomationWorkflow[]>;
  workflowExecutions: Map<string, WorkflowExecution[]>;
  workflowNodeExecutions: Map<string, WorkflowNodeExecution[]>;
  workflowActionIdempotency: Map<string, Map<string, Record<string, any>>>;
  // NexusConnect Phase 0 test-only collections
  ncConnections: Map<string, IntegrationConnection[]>;
  ncResources: Map<string, IntegrationResource[]>;
  ncCredentials: Map<string, IntegrationCredentialRecord[]>;
  ncWebhookEndpoints: Map<string, IntegrationWebhookEndpointRecord[]>;
  ncEvents: Map<string, IntegrationEvent[]>;
  ncJobs: Map<string, IntegrationJob[]>;
  ncDeliveryLogs: Map<string, IntegrationDeliveryLog[]>;
}

let currentTestStore: TestMockStore | null = null;

function createEmptyStore(): TestMockStore {
  return {
    projects: new Map(),
    clips: new Map(),
    jobs: new Map(),
    integrations: new Map(),
    smmServices: new Map(),
    smmOrders: new Map(),
    smmSettings: new Map(),
    wallets: new Map(),
    transactions: new Map(),
    socialPosts: new Map(),
    contentTemplates: new Map(),
    contacts: new Map(),
    companies: new Map(),
    deals: new Map(),
    tasks: new Map(),
    activities: new Map(),
    enquiries: new Map(),
    quotations: new Map(),
    suppliers: new Map(),
    bookings: new Map(),
    visas: new Map(),
    chartOfAccounts: new Map(),
    bankAccounts: new Map(),
    journalEntries: new Map(),
    invoices: new Map(),
    payments: new Map(),
    receipts: new Map(),
    refunds: new Map(),
    expenses: new Map(),
    supplierPayables: new Map(),
    documents: new Map(),
    notifications: new Map(),
    securityAuditLogs: new Map(),
    workflows: new Map(),
    workflowExecutions: new Map(),
    workflowNodeExecutions: new Map(),
    workflowActionIdempotency: new Map(),
    ncConnections: new Map(),
    ncResources: new Map(),
    ncCredentials: new Map(),
    ncWebhookEndpoints: new Map(),
    ncEvents: new Map(),
    ncJobs: new Map(),
    ncDeliveryLogs: new Map(),
  };
}

export function initTestStore(): TestMockStore {
  currentTestStore = createEmptyStore();
  return currentTestStore;
}

export function resetTestStore(): void {
  currentTestStore = null;
}

export function getTestStore(): TestMockStore | null {
  if (process.env.NODE_ENV !== 'test') {
    return null; // Strict: Never accessible outside test runner
  }
  if (!currentTestStore) {
    currentTestStore = createEmptyStore();
  }
  return currentTestStore;
}
