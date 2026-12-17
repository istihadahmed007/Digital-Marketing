# NexusERP — Product Specification & Implementation Roadmap

**Document status:** Proposed product and technical specification  
**Repository:** istihadahmed007/Digital-Marketing  
**Baseline reviewed:** 13 December 2026 (main branch commit a34a330c25afe245e10bc8f893a4d8464cf1fea7)  
**Product direction:** General-purpose, modular ERP for small and medium-sized businesses  
**Working product name:** NexusERP

---

## 1. Executive summary

NexusERP will evolve the existing NexusMark / Azraq Trips application into a multi-tenant, modular business management platform. It should let a company start with customer management, sales, and finance, then enable procurement, inventory, projects, HR, marketing, and industry-specific capabilities as needed.

**This is an evolution, not a rewrite.** The current repository already contains useful and non-trivial foundations:

- Next.js App Router, React, TypeScript, Tailwind CSS, and Supabase PostgreSQL/Auth.
- Multi-workspace authentication and workspace membership.
- CRM records, contacts, companies, deals, pipelines, activities, tasks, forms, lead scoring, and CSV import.
- Quotations, suppliers, invoices, payables, payments, receipts, refunds, expenses, chart of accounts, bank/cash accounts, and double-entry journals.
- Travel bookings, passengers, visa applications, customer portal, business documents, notifications, and automation.
- Central server-side authorization helpers, PostgreSQL Row Level Security (RLS), audit logging, idempotency protections, and Vitest security/business tests.

The strategic gap is not a lack of screens. The gap is that the product is still branded and organized around one travel business, while general ERP capabilities such as purchasing, stock, projects, HR, and configurable module activation are not yet present as complete general-purpose modules.

### Product promise

> NexusERP gives a business one connected place to manage customers, sales, money, people, products, suppliers, projects, and day-to-day work—with optional modules instead of a cluttered all-in-one interface.

### Initial target market

Small and medium-sized businesses, agencies, professional-service companies, and trading/distribution businesses. The first release should be general-purpose but deliberately avoid manufacturing, complex multi-country consolidation, and advanced enterprise planning until the core accounting and operational flows are proven.

---

## 2. Repository baseline and gap assessment

### 2.1 Current technology and application structure

The inspected package manifest uses:

- Next.js 16.4.x and React 19.3.
- TypeScript 5.
- Supabase SSR and Supabase JS for authentication and data access.
- Tailwind CSS 4.
- Vitest 5 and ESLint 9.

The app currently uses server actions under src/lib/actions, the Next.js App Router under src/app, shared components under src/components, TypeScript domain types under src/lib/types, and timestamped Supabase migrations under supabase/migrations. Keep this stack for the first ERP iterations. A modular monolith is simpler to develop, test, deploy, and operate than a microservice system at the current stage.

### 2.2 Existing functionality to preserve

| Existing area | Current implementation footprint | NexusERP decision |
|---|---|---|
| Tenant foundation | workspaces, workspace_members, workspace switcher, RLS | Preserve; strengthen and generalize |
| Customer/CRM | contacts, companies, leads, deals, pipelines, activities, tasks, forms | Preserve as the shared customer and relationship foundation |
| Sales | quotations and quotation_items | Preserve; add generic sales orders |
| Finance | chart_of_accounts, bank_cash_accounts, journal_entries/lines, invoices/items, supplier_payables, payments, receipts, refunds, expenses | Preserve; generalize currency and posting rules |
| Suppliers | suppliers | Preserve as vendor master; make category configurable |
| Documents | business_documents with internal/customer visibility | Preserve; generalize document links |
| Automation | automation workflows, execution logs/checkpoints, idempotency | Preserve as shared platform capability |
| Marketing | campaigns, SEO, social, content studio, forms | Keep as an optional Growth module |
| Travel operations | travel_bookings, passengers, visas, visa history | Keep as an optional Travel & Visa industry pack |
| Customer portal | portal identity, customer-facing enquiries/documents/invoices/receipts | Preserve as an optional customer self-service capability |
| AI | assistant and AI tooling | Keep optional; read-only by default for sensitive data |

The latest ERP migration is named for Azraq Trips and adds the travel, visa, supplier, document, finance, notification, audit, and workflow checkpoint tables. It also extends the existing contacts table rather than creating a duplicate customer master. Do not discard or replace these tables during the generalization.

### 2.3 Gaps to close

| Gap | Why it matters | Priority |
|---|---|---|
| Workspace-level module activation | A modular ERP must let each company enable only relevant modules | P0 |
| Generic branding and onboarding | Product defaults must not assume a single travel brand | P0 |
| Central role/permission model | Current roles are a fixed set of business-specific role strings | P0 |
| Generic sales order | Accepted quotations need a standard order lifecycle outside travel booking | P1 |
| Procurement workflow | Supplier records and supplier payables do not provide a complete purchase-order/receiving flow | P1 |
| Product/service catalogue | Sales, purchases, inventory, and reporting need common item definitions | P1 |
| Inventory and warehouses | Trading/distribution companies need stock receipts, transfers, issues, and adjustments | P1 |
| Projects and timesheets | Service businesses need delivery, resourcing, time, and project margin tracking | P2 |
| HR and payroll | Employee records, attendance, leave, and payroll are not yet complete modules | P2 |
| Currency-neutral ledger | Some base-currency fields and UI labels are BDT-specific | P1 |
| Approval engine | Important actions need configurable approval thresholds and separation of duties | P1 |
| Module-aware navigation and reporting | Disabled modules should not create confusing navigation or broken KPIs | P0 |

### 2.4 Product identity and generalization findings

The current repository still contains several single-business assumptions:

- The README and package name still describe NexusMark / digital-marketing CRM.
- The dashboard and sidebar contain Azraq Trips branding and travel-oriented labels.
- The workspace defaults are BDT and Asia/Dhaka. These are sensible defaults for an existing Bangladesh workspace, but should be setup choices for new general-purpose workspaces.
- Booking references use an AZR-BK prefix.
- Some UI formatting and accounting field names are BDT-specific, including base_debit_bdt and base_credit_bdt.
- The app uses the legacy workspace key nexusmark_active_workspace in cookie/local workspace selection.

Generalize these carefully. Preserve existing workspace settings, document references, and browser keys during the transition; introduce compatibility reads before changing identifiers.

---

## 3. Product principles and scope

### 3.1 Non-negotiable principles

1. **Modular by workspace:** A workspace can enable or disable optional modules. Module state must be checked on the server, not only by hiding a menu item.
2. **One source of truth:** A customer, supplier, product, employee, invoice, or payment should not be duplicated across modules.
3. **Enter once, reuse everywhere:** A confirmed quotation should flow into an order, invoice, project or fulfillment record, and accounting without retyping.
4. **Finance is authoritative:** Financial reports must be derived from posted ledger transactions, not disconnected UI totals.
5. **Secure by default:** Every tenant-owned row is scoped by workspace; customer portal users never inherit internal staff permissions.
6. **Transparent status:** Draft, pending approval, posted, paid, reconciled, failed, and connected states must represent actual database/provider state.
7. **Audit important actions:** Record who created, changed, approved, posted, reversed, exported, or accessed sensitive information.
8. **Progressive disclosure:** Show simple forms first; put advanced accounting, tax, and workflow options behind expandable sections.
9. **Responsive daily operations:** Core tasks must work on mobile and desktop.
10. **Industry-neutral core:** The base product must not require a travel booking or visa record to create a customer, sale, invoice, or expense.

### 3.2 Modular monolith architecture

Do not split this project into microservices yet. Keep one Next.js application and one Supabase PostgreSQL database, with explicit domain boundaries.

Recommended target structure:

- src/app — route composition and page-level UI.
- src/components — shared UI and domain components.
- src/modules/core — workspaces, users, module registry, permissions, document numbering.
- src/modules/crm — customers, contacts, companies, leads, deals, activities.
- src/modules/sales — quotations, sales orders, order fulfilment.
- src/modules/finance — invoices, payments, payables, journals, bank reconciliation, reports.
- src/modules/procurement — purchase requests, purchase orders, goods receipts, supplier bills.
- src/modules/inventory — catalogue, warehouses, stock movements, adjustments, transfers.
- src/modules/projects — projects, project tasks, timesheets, project costing.
- src/modules/hr — employees, departments, attendance, leave, payroll.
- src/modules/marketing — campaigns, SEO, social and content tools.
- src/modules/travel — travel bookings, passenger details, visa workflow.
- src/lib/security — central authorization, tenant context, audit helpers.
- src/lib/supabase — Supabase clients and database integration.
- supabase/migrations — append-only schema changes.
- tests — unit, integration, authorization, RLS, and end-to-end tests.

This is a target direction, not a reason to move every file immediately. Existing src/lib/actions modules can remain during the migration. New code should follow the domain structure; move old code incrementally when it is touched.

### 3.3 Module registry and dependencies

Add a server-owned module registry. Each module definition should include:

- stable key and display name;
- description and navigation group;
- whether it is core or optional;
- required dependencies;
- required permissions;
- routes and dashboard widgets;
- module configuration schema/version.

Suggested module keys:

| Module key | Type | Dependencies |
|---|---|---|
| core | Always enabled | None |
| crm | Core | core |
| sales | Core | core, crm |
| finance | Core | core |
| documents | Core | core |
| tasks | Core | core |
| procurement | Optional | core, finance |
| inventory | Optional | core, finance, procurement |
| projects | Optional | core, crm, finance, tasks |
| hr | Optional | core, finance |
| marketing | Optional | core, crm |
| automation | Optional | core |
| analytics | Core | core, finance |
| customer_portal | Optional | core, crm, documents |
| travel | Industry pack | crm, sales, finance, documents |
| visa | Industry pack | crm, finance, documents |

Disabling a module must never delete its data. It should stop new actions and hide its navigation unless the user has an authorized read-only migration/admin view. A module dependency cannot be disabled while a dependent module remains active.

---

## 4. Information architecture and navigation

Replace the current flat 14-item travel-first menu with a short set of grouped navigation sections. Keep familiar routes working during the migration and map them to their new groups.

### Proposed desktop sidebar

**Workspace**
- Overview
- My Work
- Notifications

**Customers & Sales**
- Customers
- Leads & CRM
- Quotations
- Sales Orders
- Activities
- Tasks

**Finance**
- Finance Overview
- Invoices & Receipts
- Payments
- Expenses
- Accounts & Journals
- Supplier Bills
- Bank Reconciliation
- Financial Reports

**Operations**
- Projects
- Procurement
- Suppliers
- Products & Services
- Inventory
- Warehouses

**People**
- Employees
- Attendance
- Leave
- Payroll

**Growth**
- Marketing
- Campaigns
- Content & Social
- SEO

**Automation & Insights**
- Automations
- Reports & Analytics

**Administration**
- Workspace Settings
- Modules
- Users & Roles
- Integrations
- Audit Log

**Industry Apps** (visible only when enabled)
- Travel Bookings
- Visa Management

The customer portal is a separate self-service entry point, not an internal ERP module. Keep it distinct from employee navigation.

### Usability requirements

- Use one global search for customers, contacts, companies, quotes, orders, invoices, suppliers, products, employees, and projects.
- Add a Quick Create action for customer, lead, quotation, order, invoice, expense, task, and project. Actions shown depend on permissions and enabled modules.
- Provide a workspace switcher and clearly display the active workspace.
- Add saved filters, bulk actions, pagination, CSV import/export, and clear empty states to list screens.
- Use consistent list/detail/form patterns across modules.
- Every detail page should have an activity timeline and related-record links.
- Forms should separate essential fields from optional/advanced fields and explain validation errors next to the field.
- Use a consistent status vocabulary and status badge.
- Provide a command to go back to the source record after creating a related record.
- Confirm destructive actions; use archive/void/reversal instead of deleting transactional history.
- Support keyboard navigation, accessible labels, loading states, and mobile table alternatives.

### Dashboard requirements

The Overview page must be configurable by role and enabled modules.

Core KPIs:
- Sales revenue (from posted invoices or recognized revenue, clearly labelled).
- Expenses.
- Gross profit / operating result, with calculation definition.
- Cash and bank balance from reconciled/posted ledger data.
- Accounts receivable and overdue receivables.
- Accounts payable and overdue payables.
- Quotes awaiting response.
- Tasks due/overdue.
- Recent activity and approvals awaiting the user's action.

Optional widgets:
- Inventory value and low-stock items.
- Project budget vs actual cost.
- Employee attendance.
- Campaign performance.
- Travel bookings and visa cases.

Every KPI must link to its underlying filtered list. Do not show travel or inventory KPIs if the relevant module is disabled. Show a clear setup state if there is no posted financial data.

---

## 5. Module specifications

### 5.1 Core platform and workspace setup — P0

**Purpose:** Make each workspace a separate business with independent users, settings, modules, documents, and data.

Features:
- Workspace creation and switching.
- Business profile: legal name, display name, logo, address, email, phone, country, tax identifiers.
- Base currency, timezone, locale, date format, fiscal year start, and default tax settings.
- Workspace module activation.
- User invitation, deactivation, role assignment, and permission review.
- Document number sequences and financial period setup.
- Default templates for quotations, invoices, receipts, purchase orders, and reports.
- Workspace-level retention and data export controls.

Acceptance:
- A user can belong to multiple workspaces with different roles.
- Every query/action is scoped to the authorized workspace.
- New workspaces must complete a setup wizard before financial transactions can be posted.
- Existing workspaces keep their present configuration unless an owner changes it.

### 5.2 CRM and customer management — preserve and refine

**Purpose:** Provide a single relationship history for people and organizations.

Features:
- Individual contacts and company accounts.
- Customer profile, billing/shipping addresses, tax number, currency, payment terms, credit limit, status, and assigned owner.
- Lead capture, lead qualification, source attribution, scoring, and follow-up.
- Deal pipeline with configurable stages and history.
- Notes, calls, meetings, email activity, attachments, and tasks.
- Duplicate detection by email/phone/tax ID and optional company registration ID.
- Consent/preferences for marketing communications.
- Customer statement and linked quotations, orders, invoices, receipts, projects, and documents.

Important schema note: the current contacts table is the existing CRM/customer identity and should remain the canonical contact record. Do not create a second contacts table or migrate all contacts into a duplicate customers table. For general billing/customer account attributes, add a customer_accounts table that points to either a contact or a company, with a check constraint ensuring exactly one party target is supplied. Add it only after the related UI/actions are ready.

### 5.3 Sales and order management — P1

**Purpose:** Convert opportunities into commercial commitments and invoices.

Features:
- Configurable sales pipeline.
- Quotations with versioning, line items, validity date, discounts, taxes, currency, terms, and internal margin.
- Customer-facing quotation PDF/link.
- Approval before discount or margin thresholds are exceeded.
- Accept/reject response tracking.
- Sales orders generated from accepted quotations.
- Order status: draft, awaiting approval, confirmed, partially fulfilled, fulfilled, cancelled.
- Delivery/service completion evidence.
- Invoice generation from a sales order with partial and milestone billing.
- Salesperson/customer/product profitability reports.

New tables:
- sales_orders
- sales_order_items
- sales_order_status_history

A sales order should reference the source quotation when applicable, but must also support direct orders. Existing travel bookings can continue as a specialized fulfilment record linked to the relevant order/quotation.

### 5.4 Finance and accounting — preserve, harden, generalize

**Purpose:** Make the ledger the financial source of truth.

Existing tables to preserve:
- chart_of_accounts
- bank_cash_accounts
- journal_entries
- journal_entry_lines
- invoices and invoice_items
- supplier_payables
- payments
- receipts
- refunds
- expenses

Features:
- Chart of Accounts by workspace, with account categories and posting controls.
- Multiple cash, bank, and mobile-money accounts.
- Customer invoices, credit notes, receipts, payments, and refunds.
- Supplier bills, payments, and balances.
- Expense capture with category, supplier, attachment, payment account, and approval.
- Manual journal vouchers with mandatory narration and balanced lines.
- Bank statement import and reconciliation.
- Fiscal periods and period close/reopen controls.
- Trial Balance, Profit & Loss, Balance Sheet, Cash Flow, General Ledger, AR/AP ageing, customer/vendor statements.
- Tax configuration per jurisdiction, with explicit tax-inclusive/exclusive treatment.
- Foreign-currency transactions with a workspace base-currency equivalent and exchange-rate source/date.

Accounting rules:
- Every posted journal entry has at least two lines and total debits equal total credits.
- Draft entries may be edited; posted entries are immutable.
- Corrections to posted entries use linked reversing/replacement entries.
- Posting a source document and generating its journal must be one database transaction or one atomic database RPC.
- Use an idempotency key for all retryable payment, refund, and posting operations.
- Do not calculate official Profit & Loss or Balance Sheet directly from invoice/expense tables; calculate from posted ledger lines.
- Reconcile bank transactions against posted payments/receipts; do not equate a payment record with a reconciled bank statement line.
- Use NUMERIC/DECIMAL types, never floating-point database columns for money.
- Persist transaction currency, transaction amount, exchange rate, base currency snapshot, and base amount. Replace BDT-specific ledger column names in a compatibility-safe migration; do not simply rename columns while old code still reads them.
- Store tax/account mappings and reporting definitions at workspace level.

Reference posting patterns (actual account mapping is configurable):
- Customer invoice: debit Accounts Receivable; credit revenue and applicable tax payable.
- Customer payment: debit cash/bank; credit Accounts Receivable.
- Supplier bill: debit expense or inventory and applicable recoverable tax; credit Accounts Payable.
- Supplier payment: debit Accounts Payable; credit cash/bank.
- Paid expense: debit expense; credit cash/bank.
- Payroll: debit wage/benefit expense; credit salary payable and statutory deduction liabilities.

The current migration already contains a balanced journal constraint/trigger and an accounting action layer. Extend those; do not build another ledger.

### 5.5 Procurement and supplier management — P1

**Purpose:** Control purchases from request to supplier payment.

Features:
- Supplier master and vendor contacts.
- Purchase request with business justification and cost centre.
- Approval routing by amount/category.
- Purchase order with line items, expected delivery, terms, and currency.
- Partial/full goods receipt or service confirmation.
- Supplier bill created from a purchase order/receipt.
- Three-way matching (PO, receipt, bill) where applicable.
- Supplier returns and debit adjustments.
- Supplier statement, payment terms, due dates, and ageing.
- Vendor performance and spend analysis.

New tables:
- purchase_requests and purchase_request_items
- purchase_orders and purchase_order_items
- goods_receipts and goods_receipt_items
- supplier_bill_allocations (only if one bill must be matched to multiple receipts/orders)
- supplier_returns and supplier_return_items (later)

Reuse the existing suppliers and supplier_payables tables. Add links from supplier bills/payables to purchase orders and goods receipts rather than creating duplicate vendor or payable ledgers.

### 5.6 Products, services, and inventory — P1/P2

**Purpose:** Support businesses that sell physical products or track consumable stock, while allowing service-only companies to skip inventory.

Features:
- Product/service catalogue with SKU, name, description, category, unit of measure, sales price, purchase cost, tax code, revenue account, and expense/COGS account.
- Item type: service, non-stock product, stock product.
- Warehouses and storage locations.
- Goods receipt, issue, transfer, adjustment, return, and stock count.
- Minimum/reorder levels and low-stock notifications.
- Inventory valuation method selected per workspace (start with weighted average; add FIFO only after requirements and tests).
- Stock on hand, reserved stock, available stock, stock movement history, and valuation report.
- Barcode support as a later enhancement.

New tables:
- items
- item_categories
- units_of_measure
- warehouses
- warehouse_locations
- stock_movements (append-only movement ledger)
- stock_reservations
- stock_counts and stock_count_lines (later)

Do not let users edit current stock as a free-standing number. Stock balance should be derived from movements, with a transactionally maintained snapshot/cache if performance requires it. Every stock movement must have a source document and audit reference. Inventory posting must integrate with the General Ledger if perpetual inventory is enabled.

### 5.7 Projects and service operations — P2

**Purpose:** Connect sold work to delivery effort and actual margin.

Features:
- Project created from a sales order or manually.
- Customer, owner, status, start/end dates, budget, billing method, and cost centre.
- Project phases/milestones and deliverables.
- Project members and permissions.
- Tasks with assignee, priority, due date, dependencies, and status.
- Timesheets with approval and billable/non-billable classification.
- Direct project expenses and resource costs.
- Budget vs actual, billable hours, utilization, project margin, and overdue deliverables.
- Project completion and customer acceptance.

New tables:
- projects
- project_members
- project_milestones
- timesheets
- timesheet_lines
- project_cost_allocations

Reuse the existing tasks table initially by adding nullable project_id and project-specific metadata. Avoid creating a separate task system unless the current task lifecycle cannot support project work.

### 5.8 HR and payroll — P2

**Purpose:** Maintain employee records and run controlled payroll.

Features:
- Employee profile, employee code, department, job title, manager, work status, start/end dates, contact details, emergency contact, and employment documents.
- Departments and designations.
- Attendance and shift records.
- Leave types, balances, applications, and approvals.
- Payroll periods, salary components, earnings, deductions, reimbursements, tax/statutory deductions, payslips, and payroll approvals.
- Payroll journal posting into Finance.
- Employee self-service for profile, leave, attendance, and payslip access.

New tables:
- departments
- job_positions
- employees
- employee_documents (or generalized business_documents links)
- attendance_records
- leave_types
- leave_balances
- leave_requests
- payroll_runs
- payroll_lines
- salary_components

Keep sensitive payroll and employee personal data behind dedicated HR permissions and stricter RLS. Do not use generic member access for salary details.

### 5.9 Marketing and growth — optional

Preserve the current campaigns, social marketing, SEO, content studio, lead forms, and analytics work. Make it a module that can be disabled for a business that does not need it.

Required connections:
- Campaign spend should be linkable to finance expenses/cost centres.
- Leads generated by campaigns should retain UTM/source attribution.
- Qualified leads should flow into CRM and sales.
- Marketing performance should report cost per lead and attributable sales only where attribution evidence exists.
- Marketing consent and unsubscribe controls must remain enforced.

### 5.10 Travel and visa — optional industry pack

Preserve the existing travel_bookings, travel_booking_passengers, visa_applications, and visa_stage_history features. Move them under an Industry Apps grouping and keep them enabled for existing Azraq Trips workspaces.

General-purpose customers must not be forced to configure destinations, passenger passports, flight details, or visa stages. Travel records should link to generic customers, quotations, sales orders, suppliers, invoices, payments, and documents.

### 5.11 Automation, documents, notifications, reporting, and AI

These are cross-module capabilities, not standalone business silos.

- Automation: trigger from real domain events such as customer_created, quotation_accepted, invoice_overdue, purchase_order_approved, stock_below_reorder, leave_requested, or project_task_overdue. Use durable execution state and action-level idempotency.
- Documents: support scoped links to customers, suppliers, quotations, orders, invoices, purchase orders, employees, projects, and industry records. Store visibility and access metadata; never expose storage paths directly without authorization.
- Notifications: target a user or customer portal identity and link to an authorized record.
- Reporting: shared filters, saved reports, CSV/XLSX/PDF export, and report permission checks.
- AI: start as a read-only assistant using authorized, workspace-scoped queries. It must cite/identify which records informed an answer. Sensitive actions (posting journals, issuing refunds, approving purchases, changing payroll) require separate permission and explicit human confirmation.

---

## 6. Data model and relationships

### 6.1 Existing tables: keep and extend

| Domain | Existing tables | Action |
|---|---|---|
| Tenant | workspaces, workspace_members | Keep; add module/config and role-assignment support |
| CRM | contacts, companies, deals, pipelines, pipeline_stages, deal_stage_history, activities, tasks, contact_views | Keep; add account/billing profile and optional project links |
| Marketing | forms, form_submissions, email_campaigns, automation workflows, SEO/social/content tables | Keep as optional module |
| Sales | customer_enquiries, quotations, quotation_items | Keep; add sales_orders |
| Suppliers | suppliers | Keep; generalize categories and validation |
| Finance | chart_of_accounts, bank_cash_accounts, journal_entries, journal_entry_lines, invoices, invoice_items, supplier_payables, payments, receipts, refunds, expenses | Keep as the single finance source |
| Travel | travel_bookings, travel_booking_passengers, visa_applications, visa_stage_history | Keep as optional industry pack |
| Shared | business_documents, workflow_action_idempotency, notifications, security_audit_logs | Keep and broaden entity references safely |

### 6.2 New tables by priority

**P0 — platform configuration**
- workspace_modules: workspace_id, module_key, is_enabled, config JSONB, enabled_at, enabled_by, created_at, updated_at.
- workspace_settings (if not kept directly on workspaces): base_currency, timezone, locale, fiscal_year_start_month, date_format, tax_defaults, number_format.
- document_sequences: workspace_id, document_type, prefix, next_number, padding, reset_policy, updated_at.
- roles, permissions, role_permissions, member_role_assignments: add DB-driven role/permission mapping without abruptly removing the current workspace_members.role column.

**P1 — general sales and procurement**
- customer_accounts: workspace_id, customer_code, party_type, contact_id/company_id, billing details, default currency, terms, credit limit, active status.
- sales_orders and sales_order_items.
- purchase_requests and purchase_request_items.
- purchase_orders and purchase_order_items.
- goods_receipts and goods_receipt_items.

**P1/P2 — item catalogue and stock**
- items, item_categories, units_of_measure.
- warehouses, warehouse_locations.
- stock_movements, stock_reservations.
- stock_counts and stock_count_lines (later).

**P2 — projects and people**
- projects, project_members, project_milestones, timesheets, timesheet_lines, project_cost_allocations.
- departments, job_positions, employees, attendance_records, leave_types, leave_balances, leave_requests, payroll_runs, payroll_lines, salary_components.

**P1 — controls**
- approval_policies, approval_requests, approval_steps, approval_decisions.
- fiscal_periods.
- bank_statement_imports and bank_statement_lines.
- cost_centres and dimensions (optional at first, useful for departmental/project reporting).

### 6.3 Relationship rules

- Every business table must include workspace_id and an index that begins with workspace_id for common list/filter queries.
- Add unique composite keys such as UNIQUE(workspace_id, id) to tenant-owned parent tables where needed.
- Use composite foreign keys (workspace_id, parent_id) to prevent a row in one workspace referencing a parent row in another workspace. Application filtering alone is not enough.
- Use on delete restrict for posted financial and fulfilment records. Prefer archived/voided states over destructive deletes.
- Use UUID primary keys; human-readable document numbers are separate, workspace-scoped identifiers.
- Use created_at, updated_at, created_by, and updated_by consistently. Add posted_at, posted_by, approved_at, approved_by where relevant.
- Use JSONB only for genuinely variable configuration/details; keep reportable business facts in typed columns.
- Store money in NUMERIC/DECIMAL columns and quantities in suitable NUMERIC columns with unit-of-measure metadata.
- Make currency and timezone workspace-level configuration, not application constants.
- Avoid polymorphic foreign keys without validation. Where a document can link to different types, use a validated document-link table or explicit nullable foreign keys with constraints.
- Never store passwords, access tokens, or plaintext provider secrets in application tables.

### 6.4 Cross-workspace integrity

RLS must be enabled on every tenant-owned table. In addition to RLS, important parent-child references should be constrained to the same workspace. For example, a quotation_item must reference a quotation with the same workspace_id; an invoice item must reference an invoice in the same workspace; a stock movement must reference an item and warehouse in the same workspace.

Keep the existing distinction between internal staff membership and customer portal identity. The customer role must not satisfy the internal staff helper. Portal data must continue to be returned through narrowly scoped queries/RPCs that redact supplier costs, internal notes, payroll, and other confidential fields.

### 6.5 Module activation schema behavior

At login, load enabled modules for the active workspace. The client may use this to render navigation, but every server action must also call a common guard such as requireModuleEnabled(workspaceId, moduleKey) and a permission check. Never treat the browser's local storage, query string, or hidden navigation as authorization.

---

## 7. Roles and permissions

Keep the current owner/admin/member/sales/travel_consultant/visa_officer/accountant/marketing/customer values during the compatibility period. The current server-side permission helper is a useful centralized start, but the long-term model should be database-driven so workspace administrators can assign permissions without another source-code release.

### 7.1 Proposed default roles

| Role | Main responsibility | Typical access |
|---|---|---|
| Owner | Business owner | All modules, financial settings, users, and module configuration |
| Workspace Admin | Day-to-day system administration | All operational modules; sensitive finance actions configurable |
| Finance Manager | Finance ownership and review | Ledger, invoices, payments, expenses, payables, reconciliation, reports |
| Accountant | Record and reconcile transactions | Finance operations; approval limits configurable |
| Sales Manager | Manage pipeline and sales team | CRM, quotations, orders, customer invoices, sales reports |
| Sales Representative | Manage assigned customers and deals | Assigned CRM records, quotations, order status, permitted invoice creation |
| Operations Manager | Manage delivery and procurement | Projects, tasks, purchase requests, supplier records, operational dashboards |
| Inventory Manager | Manage catalogue and stock | Items, warehouses, receipts, transfers, counts, stock reports |
| HR Manager | Manage employee operations | Employee records, attendance, leave, payroll preparation; restricted payroll approval |
| Marketing Manager | Manage growth activity | Marketing, campaigns, consent-aware CRM views, campaign reports |
| Employee | Complete assigned work | Own tasks, own timesheets, permitted self-service, limited customer context |
| Auditor / Read-only | Review without mutation | Explicit read-only access to approved reports and records |
| Customer | Self-service portal | Own profile, own customer-visible documents, own quotations/invoices/receipts and allowed status updates |

### 7.2 Permission naming convention

Use action-level permissions such as:

- crm.customers.read / create / update / archive / export
- sales.quotations.read / create / send / approve / accept / convert
- sales.orders.read / create / update / approve / fulfil / cancel
- finance.invoices.read / create / approve / post / void
- finance.payments.read / create / approve / refund
- finance.journals.read / create / post / reverse
- finance.bank_accounts.read / manage / reconcile
- procurement.purchase_orders.read / create / approve / receive
- inventory.items.read / manage; inventory.stock.read / move / adjust
- projects.projects.read / create / manage; projects.timesheets.approve
- hr.employees.read / manage; hr.payroll.prepare / approve / post
- admin.users.manage; admin.modules.manage; admin.audit.read
- automation.workflow.read / edit / publish
- ai.query; ai.sensitive_action

A role should be a set of permissions, not an implicit grant based only on its display name.

### 7.3 Separation of duties

At minimum:
- The creator of a payment/refund cannot approve their own action when approval is required.
- The creator of a purchase order cannot approve it above their configured limit.
- Only authorized finance roles can post/reverse journals.
- Only designated roles can change account mappings, tax configuration, payroll settings, or fiscal periods.
- Employees can see their own payslips, not other employees' salaries.
- Customer portal accounts have no internal ERP permissions.
- Audit log records are append-only to application users and readable only to authorized roles.

---

## 8. Business workflows

### 8.1 Lead-to-cash

1. Lead arrives from manual entry, website form, campaign, import, or portal enquiry.
2. CRM deduplicates and stores source/consent information.
3. Sales qualifies the lead and creates/updates a deal.
4. Sales prepares a quotation with line items, discounts, terms, and validity.
5. The system requests approval when thresholds are exceeded.
6. Customer accepts the quotation.
7. Accepted quotation converts to a sales order; a travel booking or project may be created as a specialized fulfilment record.
8. Finance issues a full or partial invoice from the order.
9. Customer payment creates a receipt and a balanced ledger posting.
10. Dashboard and customer statement update from the persisted records.

### 8.2 Procure-to-pay

1. Employee creates a purchase request with items, quantity, purpose, cost centre, and expected date.
2. Manager approves or rejects it.
3. Procurement creates a purchase order from the approved request.
4. Supplier delivery is recorded through goods receipt; partial receipts are supported.
5. Supplier bill is matched to purchase order/receipt and sent for approval.
6. Finance posts the supplier bill to Accounts Payable and expense/inventory accounts.
7. Payment settles the bill and reduces the bank/cash balance through a journal entry.
8. Bank statement line is reconciled against the payment.

### 8.3 Record and pay an expense

1. Authorized user records an expense, supplier, category, cost centre, date, currency, and attachment.
2. Approval policy is evaluated.
3. On approval, the expense is posted to the configured expense account.
4. If paid, cash/bank is credited; if unpaid, a payable is created or linked.
5. Finance reconciles the cash/bank movement.
6. Expense appears in P&L and relevant department/project reporting.

### 8.4 Order-to-stock

1. A sales order reserves available stock if the inventory module is active.
2. Procurement replenishes stock using purchase orders.
3. Goods receipt creates stock movements and increases on-hand stock.
4. Fulfilment issues stock and reduces available quantity.
5. The inventory valuation and COGS postings follow the workspace's selected accounting policy.
6. Returns and adjustments create compensating movements; old movements are not edited.

### 8.5 Project-to-cash

1. Accepted order or manual approval creates a project.
2. Project manager sets milestones, tasks, budget, team, and billing method.
3. Team records time, expenses, and deliverable status.
4. Manager approves timesheets and reimbursable costs.
5. Finance invoices milestones or approved time/materials.
6. Project margin compares recognized revenue with actual allocated cost.

### 8.6 Hire-to-payroll

1. HR creates employee record and employment terms.
2. Manager/HR assigns department, role, reporting line, and work schedule.
3. Attendance and approved leave feed payroll inputs.
4. HR prepares payroll run and reviews exceptions.
5. Authorized approver approves payroll.
6. Payroll posting creates salary expense, salary payable, and statutory liabilities in Finance.
7. Employees access only their own payslips through the employee self-service area.

### 8.7 Industry workflow: travel booking

Keep the existing travel flow as a specialized order fulfilment path:
- enquiry → quotation → accepted quotation/sales order → booking/passengers → invoice/payment → ticket/confirmation documents → completion.
The industry pack should use generic customers, suppliers, finance, and documents. Do not fork the customer or accounting model for travel.

---

## 9. Integrations and technical patterns

### 9.1 Server-side access pattern

- Pages load data through authorized server actions or server components.
- Server actions validate input with a shared schema library, authorize workspace membership, check permissions, check module activation, and then call domain services.
- Domain services enforce business invariants and use Supabase transactions/RPCs for multi-row financial or stock operations.
- Client components manage presentation state only; they do not decide access.
- Keep privileged service-role access on the server, never in the browser.
- Use typed database contracts/generated types after migrations become stable.

### 9.2 Transaction and event pattern

For multi-step operations, use database functions/RPCs or explicit transactions. Examples include posting an invoice and its journal, paying an invoice and updating balances, receiving goods and creating stock movements, or approving payroll and posting a journal.

After a transaction commits, emit a domain event through an outbox table (recommended) or a durable queue. The automation worker handles retries. Do not send email or call external providers inside a database transaction.

### 9.3 Idempotency and retry behavior

Use a unique workspace-scoped idempotency key for payment, refund, invoice posting, journal posting, stock receipt, stock adjustment, and workflow actions. Retrying the same request must return the original result and never duplicate money or quantity.

### 9.4 External integrations

Keep Resend, Google, Mautic, social APIs, SEO providers, and AI providers optional. Store provider credentials encrypted at rest and expose only masked metadata to the client. Display integration status only after a real authentication/probe. Record sync cursors, provider IDs, last success, last error, and retry state.

---

## 10. Migration strategy from the current CRM

The migration must be additive and reversible where practical. Do not rename or drop working CRM tables in the first phases.

### Phase 0 — Baseline, safety, and inventory

Tasks:
- Create a backup and verify restore procedure for the Supabase database.
- Record current main commit, environment variables, enabled integrations, migration history, table counts, and RLS state.
- Run the current automated suite and record the result.
- Verify the deployment build and identify environment-specific failures.
- Compare supabase/COMPLETE_SCHEMA.sql with the ordered migration history. Treat timestamped migrations as the canonical production change history; the README's consolidated-schema path is a bootstrap path, not something to apply on top of already-applied migrations.
- Document demo/test data and make sure it is not mixed into live workspaces.
- Create an isolated staging workspace/database before financial or security migrations.

Exit criteria:
- A tested backup/restore exists.
- Existing migrations are reconciled with the actual database.
- Current CRM, finance, portal, and automation smoke tests pass or have documented known failures.

### Phase 1 — Generalize product foundation (P0)

Tasks:
- Update product identity in README, package metadata, metadata/title, logo/brand text, dashboard copy, and email/document templates to NexusERP.
- Replace Azraq-specific copy in shared shell with workspace-configured business name.
- Keep travel labels and AZR-specific document references inside the Travel industry pack.
- Add workspace setup for legal/display name, country, base currency, timezone, locale, fiscal year, and tax profile.
- Preserve existing Azraq workspace defaults (BDT, Asia/Dhaka, existing prefixes).
- Add workspace_modules and a module registry in code.
- Add module activation checks to all server actions for optional modules.
- Introduce grouped, module-aware navigation while maintaining old route aliases.
- Keep compatibility for nexusmark_active_workspace when introducing a new workspace key; read old key, then write both during transition.

Exit criteria:
- A newly created non-travel workspace can finish setup without entering travel/visa data.
- Existing Azraq workspace still opens all current pages and records.
- Disabling an optional module hides its routes and blocks its server actions without deleting data.

### Phase 2 — Shared CRM, sales, and finance hardening (P1)

Tasks:
- Keep contacts and companies as the existing identity records.
- Add customer_accounts for billing terms/credit limits where required; backfill links without changing contact IDs.
- Add sales_orders and sales_order_items, plus conversion from accepted quotation.
- Generalize invoice creation to accept a sales order or direct service sale.
- Add workspace-scoped document sequences instead of generating references in UI code.
- Generalize BDT-specific ledger base fields through new base-currency fields and a controlled backfill.
- Add fiscal periods, posting locks, and financial audit views.
- Move all financial posting into transaction-safe database operations.
- Add approval policies and approval requests for discounts, payments, refunds, expenses, and journals.

Exit criteria:
- A customer can go from lead to quotation to order to invoice to receipt with no duplicate data entry.
- A supplier bill can be recorded and paid.
- All posted financial transactions create balanced journals.
- Duplicate retries do not double-post payments or refunds.
- Base-currency reports work with a workspace base currency other than BDT in automated tests.

### Phase 3 — Procurement and inventory (P1/P2)

Tasks:
- Build item/service catalogue and units of measure.
- Add purchase request, approval, purchase order, and goods receipt.
- Link goods receipt and supplier bills to existing supplier/payable records.
- Add warehouses and append-only stock movements.
- Add stock reservation, issue, transfer, count, adjustment, and return.
- Add inventory valuation and stock-to-ledger posting only after a reconciliation test suite exists.

Exit criteria:
- A purchase request can be approved, ordered, received partially, billed, and paid.
- Stock on hand equals the sum of valid movements.
- A stock adjustment requires reason, permission, and audit record.
- Inventory valuation reconciles to the configured General Ledger control account.

### Phase 4 — Projects and HR (P2)

Tasks:
- Add projects, milestones, members, and project-linked tasks.
- Add approved timesheets and project-cost allocations.
- Add employee, department, position, attendance, leave, and self-service profiles.
- Add payroll preparation and approval.
- Integrate approved payroll with the Finance ledger.

Exit criteria:
- A sold project can be budgeted, staffed, tracked, and reported with margin.
- Employee access is restricted to their own self-service records.
- Payroll cannot be posted without approval and creates balanced journals.

### Phase 5 — Growth and industry packs

Tasks:
- Repackage current marketing, SEO, social, and content tools under Growth.
- Preserve campaign consent enforcement and truthful provider status.
- Keep Travel & Visa as an optional industry pack, enabled by default for the existing Azraq workspace.
- Add industry module configuration and tailored document templates.
- Build additional industry packs only after the core modules are stable.

Exit criteria:
- A general service company can operate without seeing travel/visa screens.
- An Azraq workspace retains its travel workflow and customer portal.
- Marketing leads and expense attribution flow to common CRM/Finance records.

### Phase 6 — Reporting, automation, and AI maturity

Tasks:
- Build role-aware dashboards and drill-through reports from authoritative records.
- Add custom/saved reports and export permissions.
- Expand the automation event catalogue and durable outbox/worker handling.
- Add AI summaries/queries using only current user's authorized workspace data.
- Require explicit confirmation and elevated permission for every AI-proposed sensitive action.

Exit criteria:
- Every KPI has a documented calculation and source.
- Scheduled reports are delivered only to authorized recipients.
- AI cannot bypass authorization or post financial/HR changes without explicit approval.

### Migration safeguards

- Never run a new migration directly against production before staging validation.
- Prefer additive changes, backfills, compatibility views/columns, and gradual cutovers.
- Do not change primary IDs for contacts, companies, deals, quotations, invoices, or suppliers.
- Do not delete or rewrite posted journal entries.
- Run row-count, orphan-reference, duplicate-number, and debit-credit reconciliation checks before and after each cutover.
- Use a feature flag per workspace for new flows.
- Support rollback by disabling the feature flag; database rollback should not delete transactions or customer records.
- Keep a migration log with start time, end time, operator, counts, and validation result.
- Make all backfills resumable and idempotent.

---

## 11. Proposed delivery backlog

The backlog below is ordered by dependency and business value. It is not a calendar estimate; sequence it based on available development capacity.

| ID | Work item | Priority | Dependencies | Definition of done |
|---|---|---:|---|---|
| NX-001 | Baseline audit, backup/restore, migration review | P0 | None | Reproducible baseline and passing/known-failure test report |
| NX-002 | NexusERP branding and workspace-configured business identity | P0 | NX-001 | No global Azraq/NexusMark identity in shared UI |
| NX-003 | Workspace setup wizard and general settings | P0 | NX-001 | Currency, timezone, locale, fiscal year, country stored per workspace |
| NX-004 | Module registry and workspace module flags | P0 | NX-003 | Enabled modules loaded server-side and enforced by actions |
| NX-005 | Role/permission database model | P0 | NX-001 | Legacy roles mapped; role matrix tested; customer remains isolated |
| NX-006 | Grouped dynamic navigation and Quick Create | P0 | NX-004, NX-005 | Menu reflects module and role access |
| NX-007 | Generic sales order and quotation conversion | P1 | CRM, quotations | Quote-to-order works without travel-specific fields |
| NX-008 | Document sequence service | P1 | NX-003 | Workspace-scoped unique references generated atomically |
| NX-009 | Currency-neutral finance migration | P1 | NX-001, NX-003 | Non-BDT workspace tests pass; historical balances reconcile |
| NX-010 | Finance posting RPCs and approval workflow | P1 | NX-005, NX-009 | Atomic, balanced, idempotent posting and approval trail |
| NX-011 | Customer account billing profile | P1 | CRM | Contacts/companies can be billed without duplicating identities |
| NX-012 | Purchase requests, POs, receipts | P1 | Suppliers, approvals | Procure-to-pay flow works with partial receipt |
| NX-013 | Product/service catalogue | P1 | Sales, procurement | Shared item master supports service and stock items |
| NX-014 | Warehouse and stock movement engine | P2 | NX-012, NX-013 | Stock balance derived from movements and reconciled |
| NX-015 | Projects, milestones, task linkage | P2 | Sales, tasks | Projects can be created from orders and tracked |
| NX-016 | Timesheets and project costing | P2 | NX-015 | Approved hours/cost feed project profitability |
| NX-017 | Employee and HR foundation | P2 | RBAC, documents | Employee profiles and access isolation |
| NX-018 | Leave, attendance, payroll | P2 | NX-017, Finance | Approved payroll produces balanced journal |
| NX-019 | Module-aware reports and dashboard | P1/P2 | Module registry, Finance | Role-aware KPIs drill into source records |
| NX-020 | Marketing and Travel industry-pack separation | P2 | Module registry | Optional modules preserve existing data/flows |
| NX-021 | Automation event outbox and retries | P2 | Domain event model | Retry-safe automation on business events |
| NX-022 | Read-only AI business assistant | P3 | Permissions, reports | All answers use authorized workspace data |
| NX-023 | Release hardening, accessibility, performance | P0 per release | All touched modules | Regression, RLS, load, and usability criteria pass |

---

## 12. Quality, security, and acceptance checklist

### Security and tenant isolation
- Every tenant-owned table has RLS enabled and tested.
- Policies check active membership and the requested permission/role.
- Customer portal users never pass internal staff checks.
- Parent-child relationships cannot cross workspace boundaries.
- Sensitive data (supplier costs, internal notes, bank account details, payroll) is redacted from customer-facing responses.
- Service-role keys and provider secrets remain server-only and encrypted.
- Uploads validate file type, size, storage path, and ownership.
- Exports and reports use the same authorization checks as screens.
- Audit logs are not editable/deletable by ordinary application roles.

### Financial integrity
- All currency amounts use exact decimal types.
- Journal entry total debit equals total credit at database level.
- Posted records are immutable; reversals are explicit.
- All posting operations are atomic and idempotent.
- Invoice paid/balance/refunded amounts reconcile to payments and refunds.
- Supplier payable balance reconciles to bills and settlements.
- Financial statements are based on posted ledger lines.
- Period close prevents backdated unauthorized postings.

### Functional quality
- Each module has list, detail, create/edit, filters, empty/error/loading states, and permission tests.
- Related records are navigable in both directions.
- CSV import previews records and reports duplicates/errors before committing.
- Document numbers are unique under concurrent creation.
- Retry, timeout, and provider failure behavior is visible and truthful.
- Existing CRM, portal, marketing, travel, accounting, and automation paths have regression tests.

### UX and product quality
- A new user can create a workspace and complete core setup without assistance.
- A salesperson can create a customer, quotation, and order with minimal navigation.
- An accountant can see receivables, payables, expenses, and cash/bank status from one finance area.
- A manager can find overdue tasks and approvals immediately.
- Disabled modules do not clutter the navigation or dashboard.
- Forms work on a mobile viewport and have accessible labels.
- No sample/demo identity or fake transaction is shown as production data.

### Test strategy
- Unit tests: calculations, status transitions, permissions, number generation, tax/FX math.
- Integration tests: server actions, Supabase RPCs, transaction rollback, idempotency.
- RLS tests: allowed and denied users across two workspaces plus portal/customer sessions.
- Accounting tests: every source transaction creates expected balanced journal lines.
- Inventory tests: movement balance, reservations, partial receipts, returns, and adjustments.
- HR tests: own-record visibility, payroll approval, and journal posting.
- End-to-end tests: lead-to-cash, procure-to-pay, project-to-cash, and hire-to-payroll.
- Regression tests: all current CRM, travel, visa, marketing, automation, and customer portal flows.

---

## 13. Release definition

A release is ready only when:
1. Migrations apply cleanly to a fresh database and the current staging database.
2. Build, lint, and tests pass.
3. RLS and role-based denial tests pass.
4. No existing CRM or finance records are lost or duplicated.
5. Main user workflows pass end-to-end.
6. New feature flags can disable the feature without breaking existing workspaces.
7. User-facing feature status accurately reflects what is configured and working.
8. Backup and rollback/disable instructions are documented.

---

## 14. Immediate next implementation sequence

The recommended first development sequence is:

1. Complete the baseline audit and database restore check.
2. Create the NexusERP brand/workspace settings layer while preserving existing workspace defaults.
3. Add workspace module registry and server-side module guards.
4. Replace flat travel-first navigation with grouped, role-aware, module-aware navigation.
5. Expand roles/permissions without breaking the existing role strings.
6. Add generic sales orders and conversion from accepted quotations.
7. Generalize document numbering and currency handling.
8. Harden finance posting and approval workflows.
9. Only then begin procurement/inventory, projects, and HR.

**Do not start by building every missing module screen.** First make the existing platform configurable, secure, and domain-consistent. Then each new module can reuse the same workspace, permission, document, audit, notification, and finance infrastructure.

---

## Appendix A — Current repository paths used for this specification

The baseline review used these current repository areas:

- src/app/(dashboard)/layout.tsx and src/components/layout/Sidebar.tsx
- src/components/dashboard/ErpOverviewClient.tsx
- src/lib/actions/accounting.ts, customers.ts, quotations.ts, suppliers.ts, bookings.ts, and erp-overview.ts
- src/lib/security/auth-context.ts
- src/lib/types/erp.ts
- supabase/migrations/20261213000001_azraq_erp_platform_and_security.sql
- supabase/COMPLETE_SCHEMA.sql
- tests/erp-accounting-and-crm.test.ts and tests/erp-security-and-isolation.test.ts
- README.md and package.json

This specification is a product/architecture plan. It does not claim that the proposed new HR, project, procurement, inventory, or sales-order modules already exist. Their schemas and workflows are planned work.

## Appendix B — Key technical decisions to confirm during implementation

1. Whether a billable customer account should support an individual, a company, or both through one customer_accounts record.
2. Which countries/tax regimes are in the first launch scope.
3. Whether inventory valuation starts with weighted average only.
4. Whether bank reconciliation is CSV-based first or uses a bank feed provider.
5. Whether payroll is calculated in-app or imported from an external payroll provider initially.
6. Which report exports are required in the first release.
7. Whether module availability is only workspace-configurable initially or later tied to subscription plans.

Until these decisions are implemented, keep the relevant settings explicit and avoid hidden assumptions.
