import { IntegrationProviderAdapter, AdapterNormalizeContext } from './base';
import { IntegrationConnection, IntegrationResource } from '@/lib/types/nexusconnect';

function pickString(obj: Record<string, any>, keys: string[]): string | undefined {
  for (const key of keys) {
    const val = obj?.[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return undefined;
}

function splitFullName(fullName?: string): { firstName: string; lastName: string } {
  const cleaned = (fullName || '').trim();
  if (!cleaned) return { firstName: 'Website', lastName: '' };
  const parts = cleaned.split(/\s+/);
  return {
    firstName: parts[0] || 'Website',
    lastName: parts.slice(1).join(' '),
  };
}

/**
 * Phase 1 Adapter for the Universal Website SDK.
 * Captures form submissions, visa requests, travel enquiries, and lead events from
 * external websites authenticated via scoped `nc_live_*` API keys and domain allowlists.
 */
export const WebsiteSdkAdapter: IntegrationProviderAdapter = {
  catalog: {
    provider: 'website_sdk',
    name: 'Universal Website SDK',
    category: 'website',
    description:
      'Capture leads, visa requests, and travel enquiries directly from external websites via `<script>` embed or JS API.',
    supportsMultipleConnections: true,
    supportedResourceTypes: ['website'],
    phaseReadiness: 'phase1_active',
    configFields: [
      {
        key: 'domain',
        label: 'Primary Website Domain',
        placeholder: 'https://www.example.com',
        type: 'url',
        required: true,
      },
      {
        key: 'allowedOrigins',
        label: 'Allowed CORS Origins (comma-separated)',
        placeholder: 'https://www.example.com, https://app.example.com',
      },
    ],
  },

  validateConfig(config: Record<string, any>) {
    const domain = String(config.domain || '').trim();
    if (!domain) {
      return { valid: false, error: 'Website domain is required.' };
    }
    try {
      const parsed = new URL(domain.startsWith('http') ? domain : `https://${domain}`);
      if (!parsed.hostname || !parsed.hostname.includes('.')) {
        return { valid: false, error: 'Please provide a valid public website domain.' };
      }
    } catch {
      return { valid: false, error: 'Invalid website domain format.' };
    }
    return { valid: true };
  },

  normalizeInboundEvent(ctx: AdapterNormalizeContext) {
    const raw = ctx.rawPayload || {};
    const nested =
      raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data)
        ? raw.data
        : {};
    const contactObj =
      raw.contact && typeof raw.contact === 'object' && !Array.isArray(raw.contact)
        ? raw.contact
        : {};
    const merged: Record<string, any> = { ...raw, ...nested, ...contactObj };

    const rawEventType = pickString(raw, ['event_type', 'eventType', 'type']);
    const formName = pickString(merged, ['form_name', 'formName', 'form_id', 'formId']);
    const pageUrl = pickString(merged, ['page_url', 'pageUrl', 'url', 'source_url']);
    const serviceTypeRaw = pickString(merged, ['service_type', 'serviceType', 'service'])?.toLowerCase();
    const country = pickString(merged, ['visa_country', 'visaCountry', 'country', 'destination_country']);
    const destination =
      pickString(merged, ['destination', 'travel_destination']) || country;
    const visaCategory = pickString(merged, ['visa_category', 'visaCategory', 'visa_type', 'visaType']);
    const passportNumber = pickString(merged, ['passport_number', 'passportNumber', 'passport']);
    const intendedTravelDate = pickString(merged, [
      'intended_travel_date',
      'intendedTravelDate',
      'travel_date',
      'travelDate',
      'departure_date',
    ]);
    const requirements = pickString(merged, [
      'requirements',
      'message',
      'notes',
      'details',
      'comments',
      'inquiry',
    ]);

    const visaSignal =
      rawEventType === 'visa.request' ||
      rawEventType === 'visa_request' ||
      serviceTypeRaw === 'visa' ||
      Boolean(visaCategory || passportNumber || pickString(merged, ['visa_country', 'visaCountry'])) ||
      Boolean(formName && /visa/i.test(formName)) ||
      Boolean(pageUrl && /visa/i.test(pageUrl));

    const enquirySignal =
      visaSignal ||
      rawEventType === 'enquiry.submitted' ||
      Boolean(destination || serviceTypeRaw);

    const eventType =
      rawEventType ||
      (visaSignal ? 'visa.request' : enquirySignal ? 'enquiry.submitted' : 'lead.captured');

    const externalEventId =
      raw.event_id ||
      raw.eventId ||
      raw.submission_id ||
      raw.submissionId ||
      nested.submission_id ||
      null;

    const email = pickString(merged, ['email', 'customer_email', 'customerEmail', 'user_email'])?.toLowerCase();
    const phone = pickString(merged, ['phone', 'customer_phone', 'customerPhone', 'mobile', 'whatsapp']);
    const explicitFirst = pickString(merged, ['first_name', 'firstName']);
    const explicitLast = pickString(merged, ['last_name', 'lastName']);
    const fullName = pickString(merged, ['full_name', 'fullName', 'customer_name', 'customerName', 'name']);
    const split = splitFullName(fullName);

    const firstName = explicitFirst || split.firstName;
    const lastName = explicitLast ?? split.lastName;
    const hasContact = Boolean(email || phone || fullName || explicitFirst);

    const tags = new Set<string>(['website-sdk']);
    if (visaSignal) tags.add('visa-request');
    if (enquirySignal) tags.add('website-enquiry');
    if (country) tags.add(country.toLowerCase());

    return {
      provider: 'website_sdk',
      eventType,
      externalEventId: externalEventId ? String(externalEventId) : null,
      occurredAt: String(raw.occurred_at || raw.timestamp || new Date().toISOString()),
      contact: hasContact
        ? {
            email,
            firstName,
            lastName,
            phone,
            source: 'website',
            tags: Array.from(tags),
          }
        : undefined,
      enquiry: enquirySignal
        ? {
            serviceType: visaSignal ? 'visa' : serviceTypeRaw || 'custom',
            destination: destination || 'General Inquiry',
            country,
            visaCategory: visaCategory || (visaSignal ? 'tourist' : undefined),
            passportNumber,
            intendedTravelDate,
            requirements,
            pageUrl,
            formName,
            isVisaRequest: visaSignal,
          }
        : undefined,
      data: raw,
    };
  },

  async checkHealth(connection: IntegrationConnection, resources: IntegrationResource[]) {
    const now = new Date().toISOString();
    const websiteResources = resources.filter((r) => r.resource_type === 'website');
    if (websiteResources.length === 0) {
      return {
        healthStatus: 'degraded',
        message: 'No website resource registered yet. Add a website domain to enable origin allowlisting.',
        checkedAt: now,
      };
    }
    return {
      healthStatus: connection.status === 'connected' ? 'healthy' : 'unknown',
      message: `Phase 1 Website SDK active (${websiteResources.length} website resource(s) allowlisted).`,
      checkedAt: now,
    };
  },
};
