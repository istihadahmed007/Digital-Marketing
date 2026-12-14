export type ErpRole =
  | 'owner'
  | 'admin'
  | 'sales'
  | 'travel_consultant'
  | 'visa_officer'
  | 'accountant'
  | 'marketing'
  | 'customer'
  | 'member';

export type CurrencyCode = 'BDT' | 'USD' | 'EUR' | 'GBP' | 'SAR' | 'AED' | 'MYR' | 'SGD' | 'THB';

export type CustomerSegment = 'individual' | 'corporate' | 'vip' | 'family' | 'group' | 'agency';

export type EnquiryServiceType =
  | 'flight'
  | 'hotel'
  | 'tour_package'
  | 'visa'
  | 'umrah'
  | 'corporate'
  | 'custom';

export type EnquiryStatus = 'new' | 'assigned' | 'quoted' | 'converted' | 'closed';

export interface CustomerEnquiry {
  id: string;
  workspace_id: string;
  enquiry_number: string;
  contact_id: string | null;
  deal_id: string | null;
  service_type: EnquiryServiceType;
  destination: string;
  origin: string | null;
  travel_start_date: string | null;
  travel_end_date: string | null;
  adults: number;
  children: number;
  estimated_budget: number | null;
  currency: CurrencyCode | string;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  requirements: string | null;
  status: EnquiryStatus;
  source: string;
  assigned_to: string | null;
  internal_notes: string | null;
  created_at: string;
  updated_at: string;
}

// ============================================================================
// SALES & QUOTATIONS
// ============================================================================

export type QuotationStatus = 'draft' | 'sent' | 'accepted' | 'rejected' | 'expired' | 'converted';
export type QuotationItemType =
  | 'flight'
  | 'hotel'
  | 'tour_package'
  | 'visa'
  | 'transfer'
  | 'insurance'
  | 'service';

export interface QuotationItem {
  id: string;
  workspace_id: string;
  quotation_id: string;
  item_type: QuotationItemType;
  description: string;
  quantity: number;
  unit_price: number;
  supplier_unit_cost: number;
  tax_rate: number;
  line_total: number;
  sort_order: number;
  created_at?: string;
}

export interface Quotation {
  id: string;
  workspace_id: string;
  quote_number: string;
  contact_id: string;
  deal_id: string | null;
  enquiry_id: string | null;
  title: string;
  service_type: string;
  status: QuotationStatus;
  currency: string;
  exchange_rate: number;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  total_amount: number;
  valid_until: string | null;
  customer_notes: string | null;
  terms_and_conditions: string | null;
  internal_notes: string | null;
  sent_at: string | null;
  accepted_at: string | null;
  assigned_to: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  items?: QuotationItem[];
  contact?: {
    id: string;
    first_name: string;
    last_name: string;
    email: string;
    phone: string | null;
  } | null;
}

// ============================================================================
// SUPPLIERS
// ============================================================================

export type SupplierCategory =
  | 'airline'
  | 'hotel'
  | 'tour_operator'
  | 'visa_agent'
  | 'gds_consolidator'
  | 'transport'
  | 'insurance'
  | 'other';

export interface Supplier {
  id: string;
  workspace_id: string;
  supplier_code: string | null;
  name: string;
  category: SupplierCategory;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  default_currency: string;
  payment_terms_days: number;
  bank_details: string | null;
  tax_id: string | null;
  rating: number | null;
  is_active: boolean;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// ============================================================================
// TRAVEL BOOKINGS & PASSENGERS
// ============================================================================

export type TravelBookingType =
  | 'flight'
  | 'hotel'
  | 'tour_package'
  | 'transfer'
  | 'umrah_package'
  | 'custom';

export type TravelBookingStatus =
  | 'pending'
  | 'confirmed'
  | 'ticketed'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export interface FlightDetails {
  airline?: string;
  flight_number?: string;
  departure_airport?: string;
  arrival_airport?: string;
  departure_time?: string;
  arrival_time?: string;
  cabin_class?: 'economy' | 'premium_economy' | 'business' | 'first';
  baggage_allowance?: string;
  return_flight_number?: string;
  return_time?: string;
}

export interface HotelDetails {
  hotel_name?: string;
  room_type?: string;
  rooms_count?: number;
  check_in_date?: string;
  check_out_date?: string;
  meal_plan?: 'room_only' | 'breakfast' | 'half_board' | 'full_board' | 'all_inclusive';
  hotel_address?: string;
}

export interface TourPackageDetails {
  package_name?: string;
  duration_days?: number;
  duration_nights?: number;
  inclusions?: string[];
  exclusions?: string[];
  hotel_category?: string;
}

export interface ItineraryDay {
  day: number;
  date?: string;
  title: string;
  activities: string;
  meals?: string;
  accommodation?: string;
}

export interface TravelBookingPassenger {
  id: string;
  workspace_id: string;
  booking_id: string;
  full_name: string;
  passenger_type: 'adult' | 'child' | 'infant';
  passport_number: string | null;
  passport_expiry: string | null;
  nationality: string | null;
  date_of_birth: string | null;
  ticket_number: string | null;
  seat_or_room_preference: string | null;
  special_requests: string | null;
  is_primary: boolean;
  created_at?: string;
}

export interface TravelBooking {
  id: string;
  workspace_id: string;
  booking_reference: string;
  contact_id: string;
  quotation_id: string | null;
  deal_id: string | null;
  supplier_id: string | null;
  booking_type: TravelBookingType;
  title: string;
  origin: string | null;
  destination: string;
  travel_start_date: string;
  travel_end_date: string | null;
  status: TravelBookingStatus;
  pnr_or_confirmation: string | null;
  supplier_reference: string | null;
  currency: string;
  exchange_rate: number;
  customer_price: number;
  supplier_cost: number;
  tax_amount: number;
  discount_amount: number;
  flight_details: FlightDetails;
  hotel_details: HotelDetails;
  package_details: TourPackageDetails;
  itinerary: ItineraryDay[];
  passenger_count: number;
  payment_status: 'unpaid' | 'partial' | 'paid' | 'refunded';
  customer_notes: string | null;
  internal_notes: string | null;
  assigned_to: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  passengers?: TravelBookingPassenger[];
  supplier?: { id: string; name: string; category: string } | null;
  contact?: {
    id: string;
    first_name: string;
    last_name: string;
    email: string;
    phone: string | null;
  } | null;
}

/**
 * Strictly sanitized booking DTO for Customer Self-Service Portal.
 * NEVER includes supplier_id, supplier_cost, supplier_reference, assigned_to, or internal_notes.
 */
export interface CustomerPortalBooking {
  id: string;
  booking_reference: string;
  booking_type: TravelBookingType;
  title: string;
  origin: string | null;
  destination: string;
  travel_start_date: string;
  travel_end_date: string | null;
  status: TravelBookingStatus;
  pnr_or_confirmation: string | null;
  currency: string;
  customer_price: number;
  tax_amount: number;
  discount_amount: number;
  flight_details: FlightDetails;
  hotel_details: HotelDetails;
  package_details: TourPackageDetails;
  itinerary: ItineraryDay[];
  passenger_count: number;
  payment_status: 'unpaid' | 'partial' | 'paid' | 'refunded';
  customer_notes: string | null;
  passengers: Array<{
    id: string;
    full_name: string;
    passenger_type: 'adult' | 'child' | 'infant';
    ticket_number: string | null;
    is_primary: boolean;
  }>;
  created_at: string;
}

// ============================================================================
// VISA MANAGEMENT
// ============================================================================

export type VisaCategory =
  | 'tourist'
  | 'business'
  | 'student'
  | 'work'
  | 'medical'
  | 'transit'
  | 'umrah_hajj'
  | 'family';

export type VisaApplicationStatus =
  | 'pending_documents'
  | 'in_review'
  | 'submitted'
  | 'processing'
  | 'approved'
  | 'delivered'
  | 'rejected'
  | 'cancelled';

export interface VisaWorkflowStageConfig {
  key: string;
  label: string;
  order: number;
}

export interface VisaChecklistItem {
  id: string;
  name: string;
  required: boolean;
  received: boolean;
  verified: boolean;
  document_id?: string | null;
  notes?: string;
}

export interface VisaStageHistoryEntry {
  id: string;
  workspace_id: string;
  visa_application_id: string;
  from_stage: string | null;
  to_stage: string;
  status: string;
  note: string | null;
  is_customer_visible: boolean;
  changed_by: string | null;
  created_at: string;
}

export interface VisaApplication {
  id: string;
  workspace_id: string;
  application_reference: string;
  contact_id: string;
  booking_id: string | null;
  supplier_id: string | null;
  country: string;
  visa_category: VisaCategory;
  applicant_name: string;
  passport_number: string;
  passport_expiry: string | null;
  nationality: string | null;
  date_of_birth: string | null;
  intended_travel_date: string | null;
  current_stage: string;
  status: VisaApplicationStatus;
  document_checklist: VisaChecklistItem[];
  currency: string;
  exchange_rate: number;
  embassy_fee: number;
  service_charge: number;
  supplier_cost: number;
  total_fee: number;
  payment_status: 'unpaid' | 'partial' | 'paid' | 'refunded';
  submission_date: string | null;
  expected_decision_date: string | null;
  approved_visa_number: string | null;
  visa_valid_until: string | null;
  assigned_to: string | null;
  customer_notes: string | null;
  internal_notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  history?: VisaStageHistoryEntry[];
  contact?: {
    id: string;
    first_name: string;
    last_name: string;
    email: string;
    phone: string | null;
  } | null;
}

export interface CustomerPortalVisaApplication {
  id: string;
  application_reference: string;
  country: string;
  visa_category: VisaCategory;
  applicant_name: string;
  intended_travel_date: string | null;
  current_stage: string;
  status: VisaApplicationStatus;
  document_checklist: Array<{
    id: string;
    name: string;
    required: boolean;
    received: boolean;
    verified: boolean;
  }>;
  currency: string;
  embassy_fee: number;
  service_charge: number;
  total_fee: number;
  payment_status: 'unpaid' | 'partial' | 'paid' | 'refunded';
  submission_date: string | null;
  expected_decision_date: string | null;
  approved_visa_number: string | null;
  visa_valid_until: string | null;
  customer_notes: string | null;
  timeline: Array<{
    id: string;
    to_stage: string;
    status: string;
    note: string | null;
    created_at: string;
  }>;
  created_at: string;
}

// ============================================================================
// ACCOUNTING & FINANCIAL MANAGEMENT
// ============================================================================

export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';

export interface ChartOfAccount {
  id: string;
  workspace_id: string;
  code: string;
  name: string;
  account_type: AccountType;
  subtype: string;
  currency: string;
  description: string | null;
  is_system: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  balance_bdt?: number;
}

export interface BankCashAccount {
  id: string;
  workspace_id: string;
  gl_account_id: string | null;
  name: string;
  account_type: 'cash' | 'bank' | 'mobile_banking';
  bank_name: string | null;
  account_number: string | null;
  branch_name: string | null;
  currency: string;
  opening_balance: number;
  current_balance: number;
  last_reconciled_at: string | null;
  reconciled_balance: number | null;
  is_default: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type JournalReferenceType =
  | 'manual'
  | 'invoice'
  | 'payment'
  | 'refund'
  | 'expense'
  | 'supplier_bill'
  | 'supplier_payment'
  | 'opening_balance'
  | 'reversal';

export interface JournalEntryLine {
  id: string;
  workspace_id: string;
  journal_entry_id: string;
  account_id: string;
  account_code?: string;
  account_name?: string;
  contact_id: string | null;
  supplier_id: string | null;
  description: string | null;
  debit: number;
  credit: number;
  base_debit_bdt: number;
  base_credit_bdt: number;
  is_reconciled: boolean;
  reconciled_at: string | null;
  created_at?: string;
}

export interface JournalEntry {
  id: string;
  workspace_id: string;
  entry_number: string;
  entry_date: string;
  description: string;
  reference_type: JournalReferenceType;
  reference_id: string | null;
  currency: string;
  exchange_rate: number;
  total_debit: number;
  total_credit: number;
  status: 'posted' | 'reversed';
  reversed_by_entry_id: string | null;
  idempotency_key: string | null;
  created_by: string | null;
  created_at: string;
  lines?: JournalEntryLine[];
}

export type InvoiceStatus =
  | 'draft'
  | 'issued'
  | 'partially_paid'
  | 'paid'
  | 'overdue'
  | 'void'
  | 'refunded';

export interface InvoiceItem {
  id: string;
  workspace_id: string;
  invoice_id: string;
  revenue_account_id: string | null;
  description: string;
  quantity: number;
  unit_price: number;
  tax_rate: number;
  line_total: number;
  sort_order: number;
  created_at?: string;
}

export interface Invoice {
  id: string;
  workspace_id: string;
  invoice_number: string;
  contact_id: string;
  booking_id: string | null;
  visa_application_id: string | null;
  quotation_id: string | null;
  deal_id: string | null;
  issue_date: string;
  due_date: string;
  status: InvoiceStatus;
  currency: string;
  exchange_rate: number;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  total_amount: number;
  amount_paid: number;
  refunded_amount: number;
  balance_due: number;
  journal_entry_id: string | null;
  customer_notes: string | null;
  internal_notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  items?: InvoiceItem[];
  contact?: {
    id: string;
    first_name: string;
    last_name: string;
    email: string;
    phone: string | null;
  } | null;
}

export type PaymentMethod =
  | 'cash'
  | 'bank_transfer'
  | 'bkash'
  | 'nagad'
  | 'rocket'
  | 'card'
  | 'cheque'
  | 'online_gateway';

export interface Payment {
  id: string;
  workspace_id: string;
  payment_number: string;
  direction: 'inbound' | 'outbound';
  contact_id: string | null;
  invoice_id: string | null;
  supplier_id: string | null;
  supplier_payable_id: string | null;
  bank_account_id: string | null;
  amount: number;
  currency: string;
  exchange_rate: number;
  payment_method: PaymentMethod;
  reference_number: string | null;
  payment_date: string;
  status: 'completed' | 'refunded' | 'partially_refunded' | 'void';
  idempotency_key: string;
  is_reconciled: boolean;
  reconciled_at: string | null;
  reconciled_by: string | null;
  journal_entry_id: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
}

export interface Receipt {
  id: string;
  workspace_id: string;
  receipt_number: string;
  payment_id: string;
  invoice_id: string | null;
  contact_id: string;
  amount: number;
  currency: string;
  payment_method: string;
  issued_at: string;
  notes: string | null;
}

export interface RefundRecord {
  id: string;
  workspace_id: string;
  refund_number: string;
  payment_id: string;
  invoice_id: string | null;
  contact_id: string;
  bank_account_id: string | null;
  amount: number;
  currency: string;
  exchange_rate: number;
  reason: string;
  status: 'pending' | 'approved' | 'processed' | 'rejected';
  idempotency_key: string;
  journal_entry_id: string | null;
  approved_by: string | null;
  created_by: string | null;
  refund_date: string;
  created_at: string;
}

export type ExpenseCategory =
  | 'operations'
  | 'rent_utilities'
  | 'salaries'
  | 'marketing'
  | 'software'
  | 'travel_meals'
  | 'office_supplies'
  | 'bank_charges'
  | 'taxes_licenses'
  | 'other';

export interface Expense {
  id: string;
  workspace_id: string;
  expense_number: string;
  category: ExpenseCategory;
  gl_account_id: string | null;
  bank_account_id: string | null;
  supplier_id: string | null;
  title: string;
  description: string | null;
  amount: number;
  currency: string;
  exchange_rate: number;
  expense_date: string;
  payment_method: string;
  payment_status: 'paid' | 'unpaid';
  reference_number: string | null;
  attachment_url: string | null;
  is_reconciled: boolean;
  reconciled_at: string | null;
  journal_entry_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupplierPayable {
  id: string;
  workspace_id: string;
  bill_number: string;
  supplier_id: string;
  booking_id: string | null;
  visa_application_id: string | null;
  issue_date: string;
  due_date: string;
  status: 'draft' | 'open' | 'partially_paid' | 'paid' | 'overdue' | 'void';
  currency: string;
  exchange_rate: number;
  total_amount: number;
  amount_paid: number;
  balance_due: number;
  expense_account_id: string | null;
  journal_entry_id: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  supplier?: { id: string; name: string; category: string } | null;
}

export interface BusinessDocument {
  id: string;
  workspace_id: string;
  contact_id: string | null;
  booking_id: string | null;
  visa_application_id: string | null;
  invoice_id: string | null;
  supplier_id: string | null;
  title: string;
  category:
    | 'passport'
    | 'photo'
    | 'bank_statement'
    | 'ticket'
    | 'hotel_voucher'
    | 'itinerary'
    | 'visa_copy'
    | 'invoice_pdf'
    | 'receipt_pdf'
    | 'contract'
    | 'general';
  file_name: string;
  file_url: string;
  mime_type: string | null;
  file_size_bytes: number | null;
  visibility: 'internal' | 'customer';
  uploaded_by_portal: boolean;
  uploaded_by: string | null;
  notes: string | null;
  created_at: string;
}

export interface ErpNotification {
  id: string;
  workspace_id: string;
  recipient_user_id: string | null;
  contact_id: string | null;
  audience: 'internal' | 'customer';
  category:
    | 'enquiry'
    | 'lead'
    | 'quotation'
    | 'booking'
    | 'visa'
    | 'invoice'
    | 'payment'
    | 'supplier'
    | 'automation'
    | 'system';
  title: string;
  message: string;
  action_url: string | null;
  is_read: boolean;
  created_at: string;
}

export interface SecurityAuditLog {
  id: string;
  workspace_id: string;
  actor_user_id: string | null;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  metadata: Record<string, any>;
  created_at: string;
}

export interface ProfitAndLossReport {
  periodStart: string;
  periodEnd: string;
  baseCurrency: 'BDT';
  revenueLines: Array<{ code: string; name: string; amountBdt: number }>;
  totalRevenueBdt: number;
  cogsLines: Array<{ code: string; name: string; amountBdt: number }>;
  totalCogsBdt: number;
  grossProfitBdt: number;
  operatingExpenseLines: Array<{ code: string; name: string; amountBdt: number }>;
  totalOperatingExpensesBdt: number;
  netProfitBdt: number;
}

export interface CashFlowReport {
  periodStart: string;
  periodEnd: string;
  baseCurrency: 'BDT';
  openingCashBdt: number;
  inboundCustomerPaymentsBdt: number;
  outboundRefundsBdt: number;
  outboundSupplierPaymentsBdt: number;
  outboundExpensesBdt: number;
  netCashMovementBdt: number;
  closingCashBdt: number;
}

export interface ErpOverviewSnapshot {
  dateRange: string;
  baseCurrency: string;
  totalCustomers: number;
  newEnquiries: number;
  activeLeads: number;
  confirmedBookings: number;
  pendingVisaApplications: number;
  upcomingTravelDates: Array<{
    bookingId: string;
    bookingReference: string;
    customerName: string;
    destination: string;
    travelStartDate: string;
    bookingType: string;
    status: string;
  }>;
  monthlyRevenueBdt: number;
  outstandingInvoicesCount: number;
  outstandingInvoicesAmountBdt: number;
  accountsPayableBdt: number;
  accountsPayableCount: number;
  monthlyExpensesBdt: number;
  cashBankBalanceBdt: number;
  cashBankAccountsCount: number;
  pendingTasksCount: number;
  activeStaffCount: number;
  automationFailuresCount: number;
  refreshedAt: string;
  recentActivities: Array<{
    id: string;
    type: string;
    title: string;
    description: string | null;
    created_at: string;
  }>;
}
