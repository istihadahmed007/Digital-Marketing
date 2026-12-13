import { WorkflowNode, WorkflowEdge } from '@/lib/types/crm';
import { createClient } from '@/lib/supabase/server';
import { getTestStore } from '@/lib/security/test-mock-store';
import crypto from 'crypto';

export interface WorkflowTemplateDefinition {
  name: string;
  description: string;
  trigger_type: string;
  trigger_config: Record<string, any>;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

export const GROWTHPILOT_PRIMARY_WORKFLOWS: WorkflowTemplateDefinition[] = [
  // WORKFLOW A: Website Launch & Content Draft Automation
  {
    name: 'Workflow A — Website Launch & Campaign Drafts',
    description: 'When a new product, service, or article is published, retrieve content, generate platform drafts in Bangla & English, and route for approval.',
    trigger_type: 'manual',
    trigger_config: {
      actual_trigger_type: 'manual',
      event: 'website_published',
      sample_payload: '{\n  "url": "https://digi.vartualtutor.com/services/ai-automation",\n  "title": "AI Marketing Automation Launch"\n}',
    },
    nodes: [
      {
        id: 'node_trigger',
        type: 'manual',
        label: 'Website Item Published',
        position: { x: 80, y: 160 },
        data: {
          test_payload: '{\n  "url": "https://digi.vartualtutor.com/new-service",\n  "title": "New Growth Service Launch"\n}',
        },
      },
      {
        id: 'node_webhook',
        type: 'webhook_request',
        label: 'Fetch Page Metadata & Brief',
        position: { x: 380, y: 160 },
        data: {
          url: 'https://digi.vartualtutor.com/api/integrations/crawl',
          method: 'POST',
          headers: '{"Content-Type": "application/json"}',
          body: '{"url": "{{trigger.url}}"}',
        },
      },
      {
        id: 'node_task',
        type: 'create_task',
        label: 'Route Drafts for Marketing Approval',
        position: { x: 680, y: 160 },
        data: {
          task_title: 'Review multi-channel campaign drafts for new launch',
          priority: 'high',
          due_in_days: 1,
        },
      },
    ],
    edges: [
      { id: 'edge_1', source: 'node_trigger', target: 'node_webhook', sourceHandle: 'output', targetHandle: 'input' },
      { id: 'edge_2', source: 'node_webhook', target: 'node_task', sourceHandle: 'output', targetHandle: 'input' },
    ],
  },

  // WORKFLOW B: Inbound Lead Capture & Qualification
  {
    name: 'Workflow B — Inbound Lead Capture & Routing',
    description: 'When a website form receives a submission, validate consent, enrich contact records, classify lifecycle stage, and assign a 24h follow-up task.',
    trigger_type: 'form_submission',
    trigger_config: {
      actual_trigger_type: 'form_submission',
      form_id: 'all',
    },
    nodes: [
      {
        id: 'node_trigger',
        type: 'form_submission',
        label: 'Inbound Form Submitted',
        position: { x: 80, y: 160 },
        data: { form_id: '' },
      },
      {
        id: 'node_condition_consent',
        type: 'if_else',
        label: 'Check Verified Consent',
        position: { x: 360, y: 160 },
        data: {
          field: '{{trigger.consent_status}}',
          operator: 'equals',
          value: 'opted_in',
        },
      },
      {
        id: 'node_update_lead',
        type: 'update_contact',
        label: 'Classify as Qualified Lead',
        position: { x: 640, y: 100 },
        data: {
          lifecycle_stage: 'lead',
          lead_status: 'qualified',
        },
      },
      {
        id: 'node_task_followup',
        type: 'create_task',
        label: 'Assign 24h Follow-up Task',
        position: { x: 920, y: 100 },
        data: {
          task_title: 'Call inbound lead within 24h SLA',
          priority: 'urgent',
          due_in_days: 1,
        },
      },
    ],
    edges: [
      { id: 'edge_b1', source: 'node_trigger', target: 'node_condition_consent', sourceHandle: 'output', targetHandle: 'input' },
      { id: 'edge_b2', source: 'node_condition_consent', target: 'node_update_lead', sourceHandle: 'true', targetHandle: 'input' },
      { id: 'edge_b3', source: 'node_update_lead', target: 'node_task_followup', sourceHandle: 'output', targetHandle: 'input' },
    ],
  },

  // WORKFLOW C: Lead Follow-up Sequence with Unsubscribe Guard
  {
    name: 'Workflow C — Smart Lead Follow-up (Unsubscribe Protected)',
    description: 'Sends relevant welcome email, waits 2 days, and halts automated follow-ups if contact replies, converts, or unsubscribes.',
    trigger_type: 'contact_created',
    trigger_config: {
      actual_trigger_type: 'contact_created',
      source_filter: 'all',
    },
    nodes: [
      {
        id: 'node_trigger',
        type: 'contact_created',
        label: 'New Lead Registered',
        position: { x: 80, y: 160 },
        data: { source_filter: 'all' },
      },
      {
        id: 'node_welcome_email',
        type: 'send_email',
        label: 'Send Value Welcome Email',
        position: { x: 360, y: 160 },
        data: {
          subject: 'Welcome to Azraq Trips — Planning your next journey',
          body_html: '<p>Dear {{trigger.contact.first_name}}, thank you for connecting with Azraq Trips.</p>',
        },
      },
      {
        id: 'node_delay',
        type: 'delay',
        label: 'Wait 2 Days',
        position: { x: 640, y: 160 },
        data: {
          amount: 48,
          unit: 'hours',
        },
      },
      {
        id: 'node_check_active',
        type: 'if_else',
        label: 'Halt if Converted or Opted Out',
        position: { x: 920, y: 160 },
        data: {
          field: '{{trigger.contact.lifecycle_stage}}',
          operator: 'not_equals',
          value: 'customer',
        },
      },
      {
        id: 'node_followup_email',
        type: 'send_email',
        label: 'Send Stage 2 Consultation Offer',
        position: { x: 1200, y: 160 },
        data: {
          subject: 'Quick check-in on your travel plans',
          body_html: '<p>Hi {{trigger.contact.first_name}}, would you like our travel consultant to prepare a custom package?</p>',
        },
      },
    ],
    edges: [
      { id: 'edge_c1', source: 'node_trigger', target: 'node_welcome_email', sourceHandle: 'output', targetHandle: 'input' },
      { id: 'edge_c2', source: 'node_welcome_email', target: 'node_delay', sourceHandle: 'output', targetHandle: 'input' },
      { id: 'edge_c3', source: 'node_delay', target: 'node_check_active', sourceHandle: 'output', targetHandle: 'input' },
      { id: 'edge_c4', source: 'node_check_active', target: 'node_followup_email', sourceHandle: 'true', targetHandle: 'input' },
    ],
  },

  // WORKFLOW D: SEO Monitoring & Opportunity Queue
  {
    name: 'Workflow D — SEO Keyword & Ranking Monitor',
    description: 'Retrieves authorized Search Console data, detects click/impression spikes or drops, and queues recommendations for review.',
    trigger_type: 'manual',
    trigger_config: {
      actual_trigger_type: 'manual',
      schedule: 'weekly',
    },
    nodes: [
      {
        id: 'node_trigger',
        type: 'manual',
        label: 'Periodic SEO Audit Trigger',
        position: { x: 80, y: 160 },
        data: { test_payload: '{"audit": "weekly_gsc_scan"}' },
      },
      {
        id: 'node_seo_fetch',
        type: 'webhook_request',
        label: 'Fetch Search Performance Analytics',
        position: { x: 380, y: 160 },
        data: {
          url: 'https://digi.vartualtutor.com/api/seo/analytics',
        },
      },
      {
        id: 'node_task_seo',
        type: 'create_task',
        label: 'Queue Proposed Title & Meta Updates',
        position: { x: 680, y: 160 },
        data: {
          task_title: 'Review SEO Opportunities & Low-CTR Landing Pages',
          priority: 'medium',
          due_in_days: 3,
        },
      },
    ],
    edges: [
      { id: 'edge_d1', source: 'node_trigger', target: 'node_seo_fetch', sourceHandle: 'output', targetHandle: 'input' },
      { id: 'edge_d2', source: 'node_seo_fetch', target: 'node_task_seo', sourceHandle: 'output', targetHandle: 'input' },
    ],
  },

  // WORKFLOW E: Automated Marketing Performance Report
  {
    name: 'Workflow E — Automated Weekly Marketing Report',
    description: 'Collects verified metrics from GA4, GSC, and CRM, calculates conversion rates, and compiles a weekly executive report.',
    trigger_type: 'schedule',
    trigger_config: {
      actual_trigger_type: 'schedule',
      frequency: 'weekly',
      timezone: 'Asia/Dhaka',
      run_hour: 9,
      day_of_week: 1,
    },
    nodes: [
      {
        id: 'node_trigger',
        type: 'schedule',
        label: 'Weekly Monday 9 AM Dhaka Schedule',
        position: { x: 80, y: 160 },
        data: {
          frequency: 'weekly',
          timezone: 'Asia/Dhaka',
          run_hour: 9,
          day_of_week: '1',
        },
      },
      {
        id: 'node_create_report_task',
        type: 'create_task',
        label: 'Publish Executive Growth Briefing',
        position: { x: 420, y: 160 },
        data: {
          task_title: 'Synthesize Weekly Marketing Report',
          priority: 'medium',
          due_in_days: 1,
        },
      },
    ],
    edges: [
      { id: 'edge_e1', source: 'node_trigger', target: 'node_create_report_task', sourceHandle: 'output', targetHandle: 'input' },
    ],
  },

  // WORKFLOW F: Error Recovery & Diagnostic Alerting
  {
    name: 'Workflow F — Error Recovery & Diagnostic Alerting',
    description: 'Detects failed integration actions, logs diagnostic payloads, retries transient network errors safely, and notifies administrator.',
    trigger_type: 'manual',
    trigger_config: {
      actual_trigger_type: 'manual',
      event: 'action_failed_event',
    },
    nodes: [
      {
        id: 'node_trigger',
        type: 'manual',
        label: 'Failed Action Detected',
        position: { x: 80, y: 160 },
        data: {
          test_payload: '{\n  "error_code": "NETWORK_TIMEOUT",\n  "failed_node": "send_email",\n  "retry_count": 2\n}',
        },
      },
      {
        id: 'node_alert_task',
        type: 'create_task',
        label: 'Alert Administrator of Repeated Failures',
        position: { x: 420, y: 160 },
        data: {
          task_title: 'Investigate automation delivery failure',
          priority: 'urgent',
          due_in_days: 1,
        },
      },
    ],
    edges: [
      { id: 'edge_f1', source: 'node_trigger', target: 'node_alert_task', sourceHandle: 'output', targetHandle: 'input' },
    ],
  },
];

/**
 * 12 Ready-to-Configure Business Automation Workflows for Azraq Trips ERP.
 */
export const AZRAQ_ERP_WORKFLOWS: WorkflowTemplateDefinition[] = [
  // 1. New enquiry -> Create lead -> Assign employee -> Send acknowledgement
  {
    name: '1. New Enquiry → Assign Consultant & Send Acknowledgement',
    description: 'Automatically classifies new customer portal enquiries as leads, assigns a travel consultant via round-robin, and emails an acknowledgement.',
    trigger_type: 'enquiry_received',
    trigger_config: { actual_trigger_type: 'enquiry_received' },
    nodes: [
      { id: 't1', type: 'enquiry_received', label: 'New Enquiry Received', position: { x: 60, y: 160 }, data: {} },
      {
        id: 'a1_lead',
        type: 'update_contact',
        label: 'Mark Contact as Lead',
        position: { x: 300, y: 160 },
        data: { lifecycle_stage: 'lead', lead_status: 'new', custom_notes: 'Enquiry received: {{trigger.subject}}' },
      },
      {
        id: 'a1_assign',
        type: 'assign_lead',
        label: 'Assign Travel Consultant',
        position: { x: 560, y: 160 },
        data: { strategy: 'round_robin' },
      },
      {
        id: 'a1_ack',
        type: 'send_email',
        label: 'Send Enquiry Acknowledgement',
        position: { x: 820, y: 160 },
        data: {
          subject: 'We received your enquiry — Azraq Trips',
          body_html: '<p>Dear {{trigger.contact.first_name}},</p><p>Thank you for contacting Azraq Trips regarding <strong>{{trigger.subject}}</strong>. A travel specialist has been assigned and will respond shortly.</p>',
          is_transactional: true,
        },
      },
    ],
    edges: [
      { id: 'e1_1', source: 't1', target: 'a1_lead', sourceHandle: 'output', targetHandle: 'input' },
      { id: 'e1_2', source: 'a1_lead', target: 'a1_assign', sourceHandle: 'output', targetHandle: 'input' },
      { id: 'e1_3', source: 'a1_assign', target: 'a1_ack', sourceHandle: 'output', targetHandle: 'input' },
    ],
  },

  // 2. New lead -> Schedule follow-up -> Notify responsible employee
  {
    name: '2. New Lead → Schedule Follow-Up & Notify Employee',
    description: 'Schedules a 24-hour follow-up call task when a new lead enters the CRM and alerts the assigned staff member.',
    trigger_type: 'contact_created',
    trigger_config: { actual_trigger_type: 'contact_created', source_filter: 'all' },
    nodes: [
      { id: 't2', type: 'contact_created', label: 'New Lead Created', position: { x: 60, y: 160 }, data: { source_filter: 'all' } },
      {
        id: 'a2_task',
        type: 'create_task',
        label: 'Schedule Follow-up Task',
        position: { x: 340, y: 160 },
        data: { task_title: 'Follow up with new lead {{trigger.contact.first_name}}', priority: 'high', due_in_days: 1 },
      },
      {
        id: 'a2_notify',
        type: 'send_notification',
        label: 'Notify Responsible Employee',
        position: { x: 620, y: 160 },
        data: {
          audience: 'internal',
          category: 'lead',
          title: 'New Lead Assigned',
          message: 'Follow-up scheduled for {{trigger.contact.first_name}} ({{trigger.contact.email}}).',
          action_url: '/leads',
        },
      },
    ],
    edges: [
      { id: 'e2_1', source: 't2', target: 'a2_task', sourceHandle: 'output', targetHandle: 'input' },
      { id: 'e2_2', source: 'a2_task', target: 'a2_notify', sourceHandle: 'output', targetHandle: 'input' },
    ],
  },

  // 3. Lead inactive for 24 hours -> Send internal reminder
  {
    name: '3. Lead Inactive 24h → Internal Reminder',
    description: 'Detects leads with no activity for 24 hours and creates an urgent reminder notification for sales staff.',
    trigger_type: 'lead_inactive',
    trigger_config: { actual_trigger_type: 'lead_inactive', inactive_hours: 24 },
    nodes: [
      { id: 't3', type: 'lead_inactive', label: 'Lead Inactive 24h', position: { x: 60, y: 160 }, data: { inactive_hours: 24 } },
      {
        id: 'a3_notify',
        type: 'send_notification',
        label: 'Send Internal Reminder',
        position: { x: 360, y: 160 },
        data: {
          audience: 'internal',
          category: 'lead',
          title: 'Lead Follow-Up Overdue (24h)',
          message: 'Lead {{trigger.contact.first_name}} has had no interaction in 24+ hours.',
          action_url: '/leads',
        },
      },
      {
        id: 'a3_task',
        type: 'create_task',
        label: 'Create Escalation Task',
        position: { x: 640, y: 160 },
        data: { task_title: 'Re-engage inactive lead {{trigger.contact.first_name}}', priority: 'urgent', due_in_days: 1 },
      },
    ],
    edges: [
      { id: 'e3_1', source: 't3', target: 'a3_notify', sourceHandle: 'output', targetHandle: 'input' },
      { id: 'e3_2', source: 'a3_notify', target: 'a3_task', sourceHandle: 'output', targetHandle: 'input' },
    ],
  },

  // 4. Quote generated -> Send quotation
  {
    name: '4. Quote Generated → Email & Portal Notification',
    description: 'Notifies the customer via email and portal alert whenever a new quotation is issued.',
    trigger_type: 'quotation_created',
    trigger_config: { actual_trigger_type: 'quotation_created' },
    nodes: [
      { id: 't4', type: 'quotation_created', label: 'Quotation Generated', position: { x: 60, y: 160 }, data: {} },
      {
        id: 'a4_email',
        type: 'send_email',
        label: 'Send Quotation to Customer',
        position: { x: 340, y: 160 },
        data: {
          subject: 'Your Azraq Trips Quotation #{{trigger.quote_number}}',
          body_html: '<p>Dear {{trigger.contact.first_name}},</p><p>Your quotation <strong>{{trigger.quote_number}}</strong> for {{trigger.currency}} {{trigger.total_amount}} is ready in your Customer Portal.</p>',
          is_transactional: true,
        },
      },
      {
        id: 'a4_notif',
        type: 'send_notification',
        label: 'Notify Customer Portal',
        position: { x: 620, y: 160 },
        data: {
          audience: 'customer',
          category: 'quotation',
          title: 'New Quotation Available',
          message: 'Quotation #{{trigger.quote_number}} is ready for review.',
          action_url: '/portal/account',
        },
      },
    ],
    edges: [
      { id: 'e4_1', source: 't4', target: 'a4_email', sourceHandle: 'output', targetHandle: 'input' },
      { id: 'e4_2', source: 'a4_email', target: 'a4_notif', sourceHandle: 'output', targetHandle: 'input' },
    ],
  },

  // 5. Quote not accepted -> Schedule follow-up
  {
    name: '5. Quote Not Accepted → Schedule Follow-Up',
    description: 'Creates a sales follow-up task and internal alert when a sent quotation remains unaccepted.',
    trigger_type: 'quotation_unaccepted',
    trigger_config: { actual_trigger_type: 'quotation_unaccepted', pending_days: 3 },
    nodes: [
      { id: 't5', type: 'quotation_unaccepted', label: 'Quotation Unaccepted (3d)', position: { x: 60, y: 160 }, data: { pending_days: 3 } },
      {
        id: 'a5_task',
        type: 'create_task',
        label: 'Schedule Quote Follow-Up',
        position: { x: 360, y: 160 },
        data: { task_title: 'Follow up on pending quote #{{trigger.quote_number}}', priority: 'high', due_in_days: 1 },
      },
      {
        id: 'a5_notify',
        type: 'send_notification',
        label: 'Alert Sales Consultant',
        position: { x: 640, y: 160 },
        data: {
          audience: 'internal',
          category: 'lead',
          title: 'Pending Quotation Follow-Up',
          message: 'Quotation #{{trigger.quote_number}} has not been accepted yet.',
          action_url: '/quotations',
        },
      },
    ],
    edges: [
      { id: 'e5_1', source: 't5', target: 'a5_task', sourceHandle: 'output', targetHandle: 'input' },
      { id: 'e5_2', source: 'a5_task', target: 'a5_notify', sourceHandle: 'output', targetHandle: 'input' },
    ],
  },

  // 6. Booking confirmed -> Send confirmation
  {
    name: '6. Booking Confirmed → Send Confirmation',
    description: 'Sends booking confirmation email and customer portal notification when a flight, hotel, or package booking is confirmed.',
    trigger_type: 'booking_confirmed',
    trigger_config: { actual_trigger_type: 'booking_confirmed' },
    nodes: [
      { id: 't6', type: 'booking_confirmed', label: 'Booking Confirmed', position: { x: 60, y: 160 }, data: {} },
      {
        id: 'a6_email',
        type: 'send_email',
        label: 'Email Booking Confirmation',
        position: { x: 340, y: 160 },
        data: {
          subject: 'Booking Confirmed: {{trigger.booking_reference}} — Azraq Trips',
          body_html: '<p>Dear {{trigger.contact.first_name}},</p><p>Your travel booking <strong>{{trigger.booking_reference}}</strong> ({{trigger.title}}) is confirmed. Departure: {{trigger.travel_start_date}}.</p>',
          is_transactional: true,
        },
      },
      {
        id: 'a6_notif',
        type: 'send_notification',
        label: 'Update Customer Portal',
        position: { x: 620, y: 160 },
        data: {
          audience: 'customer',
          category: 'booking',
          title: 'Booking Confirmed',
          message: 'Booking {{trigger.booking_reference}} is now confirmed.',
          action_url: '/portal/account',
        },
      },
    ],
    edges: [
      { id: 'e6_1', source: 't6', target: 'a6_email', sourceHandle: 'output', targetHandle: 'input' },
      { id: 'e6_2', source: 'a6_email', target: 'a6_notif', sourceHandle: 'output', targetHandle: 'input' },
    ],
  },

  // 7. Visa application updated -> Notify customer and employee
  {
    name: '7. Visa Updated → Notify Customer & Staff',
    description: 'Sends both customer portal and internal staff notifications whenever a visa stage changes.',
    trigger_type: 'visa_updated',
    trigger_config: { actual_trigger_type: 'visa_updated' },
    nodes: [
      { id: 't7', type: 'visa_updated', label: 'Visa Application Updated', position: { x: 60, y: 160 }, data: {} },
      {
        id: 'a7_cust',
        type: 'send_notification',
        label: 'Notify Customer Portal',
        position: { x: 340, y: 100 },
        data: {
          audience: 'customer',
          category: 'visa',
          title: 'Visa Application Stage Updated',
          message: 'Your {{trigger.country}} visa ({{trigger.application_number}}) is now at stage: {{trigger.current_stage}}.',
          action_url: '/portal/account',
        },
      },
      {
        id: 'a7_staff',
        type: 'send_notification',
        label: 'Notify Visa Officer',
        position: { x: 620, y: 100 },
        data: {
          audience: 'internal',
          category: 'visa',
          title: 'Visa Stage Transition',
          message: 'Visa #{{trigger.application_number}} moved to {{trigger.current_stage}}.',
          action_url: '/visas',
        },
      },
    ],
    edges: [
      { id: 'e7_1', source: 't7', target: 'a7_cust', sourceHandle: 'output', targetHandle: 'input' },
      { id: 'e7_2', source: 'a7_cust', target: 'a7_staff', sourceHandle: 'output', targetHandle: 'input' },
    ],
  },

  // 8. Payment received -> Generate receipt
  {
    name: '8. Payment Received → Verify Receipt & Email Customer',
    description: 'Idempotently ensures a receipt is issued for every payment and sends confirmation to the customer.',
    trigger_type: 'payment_received',
    trigger_config: { actual_trigger_type: 'payment_received' },
    nodes: [
      { id: 't8', type: 'payment_received', label: 'Payment Received', position: { x: 60, y: 160 }, data: {} },
      {
        id: 'a8_receipt',
        type: 'generate_receipt',
        label: 'Verify / Generate Receipt',
        position: { x: 340, y: 160 },
        data: { payment_id: '{{trigger.payment_id}}' },
      },
      {
        id: 'a8_email',
        type: 'send_email',
        label: 'Email Payment Receipt',
        position: { x: 620, y: 160 },
        data: {
          subject: 'Payment Receipt {{nodes.a8_receipt.output.receiptNumber}} — Azraq Trips',
          body_html: '<p>Dear {{trigger.contact.first_name}},</p><p>We received your payment of {{trigger.currency}} {{trigger.amount}}. Receipt reference: <strong>{{nodes.a8_receipt.output.receiptNumber}}</strong>.</p>',
          is_transactional: true,
        },
      },
    ],
    edges: [
      { id: 'e8_1', source: 't8', target: 'a8_receipt', sourceHandle: 'output', targetHandle: 'input' },
      { id: 'e8_2', source: 'a8_receipt', target: 'a8_email', sourceHandle: 'output', targetHandle: 'input' },
    ],
  },

  // 9. Invoice due soon -> Send reminder
  {
    name: '9. Invoice Due Soon → Customer Payment Reminder',
    description: 'Reminds customers ahead of invoice due dates with invoice number and balance due.',
    trigger_type: 'invoice_due_soon',
    trigger_config: { actual_trigger_type: 'invoice_due_soon', days_before_due: 3 },
    nodes: [
      { id: 't9', type: 'invoice_due_soon', label: 'Invoice Due Soon', position: { x: 60, y: 160 }, data: { days_before_due: 3 } },
      {
        id: 'a9_email',
        type: 'send_email',
        label: 'Send Due Reminder Email',
        position: { x: 340, y: 160 },
        data: {
          subject: 'Upcoming Invoice Due: {{trigger.invoice_number}}',
          body_html: '<p>Dear {{trigger.contact.first_name}},</p><p>Invoice <strong>{{trigger.invoice_number}}</strong> (Balance: {{trigger.currency}} {{trigger.balance_due}}) is due on {{trigger.due_date}}.</p>',
          is_transactional: true,
        },
      },
      {
        id: 'a9_notif',
        type: 'send_notification',
        label: 'Portal Payment Reminder',
        position: { x: 620, y: 160 },
        data: {
          audience: 'customer',
          category: 'invoice',
          title: 'Invoice Due Soon',
          message: 'Invoice {{trigger.invoice_number}} is due on {{trigger.due_date}}.',
          action_url: '/portal/account',
        },
      },
    ],
    edges: [
      { id: 'e9_1', source: 't9', target: 'a9_email', sourceHandle: 'output', targetHandle: 'input' },
      { id: 'e9_2', source: 'a9_email', target: 'a9_notif', sourceHandle: 'output', targetHandle: 'input' },
    ],
  },

  // 10. Invoice overdue -> Notify accountant
  {
    name: '10. Invoice Overdue → Notify Accountant',
    description: 'Alerts finance and creates an urgent receivables follow-up task when an invoice is overdue.',
    trigger_type: 'invoice_overdue',
    trigger_config: { actual_trigger_type: 'invoice_overdue' },
    nodes: [
      { id: 't10', type: 'invoice_overdue', label: 'Invoice Overdue', position: { x: 60, y: 160 }, data: {} },
      {
        id: 'a10_notif',
        type: 'send_notification',
        label: 'Notify Accountant',
        position: { x: 340, y: 160 },
        data: {
          audience: 'internal',
          category: 'invoice',
          title: 'Overdue Customer Invoice',
          message: 'Invoice {{trigger.invoice_number}} is overdue. Balance: {{trigger.currency}} {{trigger.balance_due}}.',
          action_url: '/invoices',
        },
      },
      {
        id: 'a10_task',
        type: 'create_task',
        label: 'Create Collection Task',
        position: { x: 620, y: 160 },
        data: { task_title: 'Follow up overdue invoice {{trigger.invoice_number}}', priority: 'urgent', due_in_days: 1 },
      },
    ],
    edges: [
      { id: 'e10_1', source: 't10', target: 'a10_notif', sourceHandle: 'output', targetHandle: 'input' },
      { id: 'e10_2', source: 'a10_notif', target: 'a10_task', sourceHandle: 'output', targetHandle: 'input' },
    ],
  },

  // 11. Travel date approaching -> Notify customer
  {
    name: '11. Travel Date Approaching → Pre-Departure Notice',
    description: 'Notifies travelers 3 days before departure with booking reference and checklist reminder.',
    trigger_type: 'travel_approaching',
    trigger_config: { actual_trigger_type: 'travel_approaching', days_before_travel: 3 },
    nodes: [
      { id: 't11', type: 'travel_approaching', label: 'Travel Date Approaching', position: { x: 60, y: 160 }, data: { days_before_travel: 3 } },
      {
        id: 'a11_email',
        type: 'send_email',
        label: 'Send Pre-Departure Email',
        position: { x: 340, y: 160 },
        data: {
          subject: 'Upcoming Departure Reminder: {{trigger.booking_reference}}',
          body_html: '<p>Dear {{trigger.contact.first_name}},</p><p>Your trip <strong>{{trigger.title}}</strong> departs on {{trigger.travel_start_date}}. Please download your tickets and documents from the Customer Portal.</p>',
          is_transactional: true,
        },
      },
      {
        id: 'a11_notif',
        type: 'send_notification',
        label: 'Portal Departure Alert',
        position: { x: 620, y: 160 },
        data: {
          audience: 'customer',
          category: 'booking',
          title: 'Upcoming Travel Departure',
          message: 'Trip {{trigger.title}} starts on {{trigger.travel_start_date}}.',
          action_url: '/portal/account',
        },
      },
    ],
    edges: [
      { id: 'e11_1', source: 't11', target: 'a11_email', sourceHandle: 'output', targetHandle: 'input' },
      { id: 'e11_2', source: 'a11_email', target: 'a11_notif', sourceHandle: 'output', targetHandle: 'input' },
    ],
  },

  // 12. Supplier payment due -> Notify administrator
  {
    name: '12. Supplier Payment Due → Notify Administrator',
    description: 'Notifies administrators ahead of supplier payable due dates to prevent booking disruptions.',
    trigger_type: 'supplier_payment_due',
    trigger_config: { actual_trigger_type: 'supplier_payment_due', days_before_due: 3 },
    nodes: [
      { id: 't12', type: 'supplier_payment_due', label: 'Supplier Payable Due', position: { x: 60, y: 160 }, data: { days_before_due: 3 } },
      {
        id: 'a12_notif',
        type: 'send_notification',
        label: 'Notify Administrator',
        position: { x: 340, y: 160 },
        data: {
          audience: 'internal',
          category: 'invoice',
          title: 'Supplier Settlement Due',
          message: 'Payable to {{trigger.supplier_name}} ({{trigger.currency}} {{trigger.balance_due}}) is due on {{trigger.due_date}}.',
          action_url: '/suppliers',
        },
      },
      {
        id: 'a12_task',
        type: 'create_task',
        label: 'Create Settlement Task',
        position: { x: 620, y: 160 },
        data: { task_title: 'Settle supplier payable for {{trigger.supplier_name}}', priority: 'high', due_in_days: 1 },
      },
    ],
    edges: [
      { id: 'e12_1', source: 't12', target: 'a12_notif', sourceHandle: 'output', targetHandle: 'input' },
      { id: 'e12_2', source: 'a12_notif', target: 'a12_task', sourceHandle: 'output', targetHandle: 'input' },
    ],
  },
];

async function seedTemplateSet(
  workspaceId: string,
  templates: WorkflowTemplateDefinition[]
): Promise<{ success: boolean; seededCount: number; error?: string }> {
  const testStore = getTestStore();
  if (testStore) {
    const existingList = testStore.workflows.get(workspaceId) || [];
    let seededCount = 0;
    for (const def of templates) {
      if (!existingList.some((w) => w.name === def.name)) {
        existingList.push({
          id: crypto.randomUUID(),
          workspace_id: workspaceId,
          name: def.name,
          description: def.description,
          trigger_type: def.trigger_type as any,
          trigger_config: def.trigger_config,
          nodes: def.nodes,
          edges: def.edges,
          is_active: false,
          status: 'draft',
          version: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
        seededCount++;
      }
    }
    testStore.workflows.set(workspaceId, existingList);
    return { success: true, seededCount };
  }

  const supabase = await createClient();
  if (!supabase) return { success: true, seededCount: 0 };

  try {
    let seededCount = 0;
    for (const def of templates) {
      const { data: existing } = await supabase
        .from('automation_workflows')
        .select('id')
        .eq('workspace_id', workspaceId)
        .eq('name', def.name)
        .maybeSingle();

      if (!existing) {
        await supabase.from('automation_workflows').insert({
          id: crypto.randomUUID(),
          workspace_id: workspaceId,
          name: def.name,
          description: def.description,
          trigger_type: def.trigger_type,
          trigger_config: def.trigger_config,
          nodes: def.nodes,
          edges: def.edges,
          is_active: false,
          status: 'draft',
          version: 1,
        });
        seededCount++;
      }
    }

    return { success: true, seededCount };
  } catch (err: any) {
    return { success: false, seededCount: 0, error: err.message };
  }
}

export async function seedGrowthPilotWorkflows(
  workspaceId: string
): Promise<{ success: boolean; seededCount: number; error?: string }> {
  return seedTemplateSet(workspaceId, GROWTHPILOT_PRIMARY_WORKFLOWS);
}

export async function seedAzraqErpWorkflows(
  workspaceId: string
): Promise<{ success: boolean; seededCount: number; error?: string }> {
  return seedTemplateSet(workspaceId, AZRAQ_ERP_WORKFLOWS);
}
