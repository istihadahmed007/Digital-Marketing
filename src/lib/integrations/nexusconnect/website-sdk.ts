import { IntegrationConnection, IntegrationResource } from '@/lib/types/nexusconnect';

function parseDomainToUrl(raw: string): URL | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  try {
    return new URL(
      trimmed.startsWith('http://') || trimmed.startsWith('https://')
        ? trimmed
        : `https://${trimmed}`
    );
  } catch {
    return null;
  }
}

function normalizeHost(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/^www\./, '');
}

/**
 * Collects all normalized allowed origins & hostnames from a website_sdk connection
 * and its attached `website` resources.
 */
export function extractAllowedSdkOrigins(
  connection: IntegrationConnection | null | undefined,
  resources: IntegrationResource[] = []
): { origins: string[]; hosts: string[] } {
  const originSet = new Set<string>();
  const hostSet = new Set<string>();

  const addCandidate = (value: unknown) => {
    if (typeof value !== 'string') return;
    const url = parseDomainToUrl(value);
    if (!url || !url.hostname) return;
    originSet.add(url.origin.toLowerCase());
    hostSet.add(normalizeHost(url.hostname));
  };

  if (connection?.config?.domain) {
    addCandidate(connection.config.domain);
  }

  const rawAllowed = connection?.config?.allowedOrigins;
  if (Array.isArray(rawAllowed)) {
    for (const item of rawAllowed) addCandidate(item);
  } else if (typeof rawAllowed === 'string' && rawAllowed.trim()) {
    for (const part of rawAllowed.split(',')) addCandidate(part);
  }

  for (const res of resources) {
    if (res.resource_type !== 'website' || res.status === 'disconnected') continue;
    addCandidate(res.identifier);
    addCandidate(res.external_id);
  }

  return {
    origins: Array.from(originSet),
    hosts: Array.from(hostSet),
  };
}

/**
 * Verifies a browser `Origin` (or fallback `Referer`) against the connection's
 * registered website domains and allowedOrigins.
 * - Server-to-server calls without Origin/Referer are permitted (API-key authenticated).
 * - Browser calls with an Origin that does not match any registered site are rejected.
 */
export function isAllowedSdkOrigin(
  originHeader: string | null | undefined,
  refererHeader: string | null | undefined,
  connection: IntegrationConnection | null | undefined,
  resources: IntegrationResource[] = []
): { allowed: boolean; matchedOrigin: string | null; reason?: string } {
  const { origins, hosts } = extractAllowedSdkOrigins(connection, resources);
  const candidateHeader = (originHeader || '').trim() || (refererHeader || '').trim();

  if (!candidateHeader) {
    return { allowed: true, matchedOrigin: null };
  }

  const parsed = parseDomainToUrl(candidateHeader);
  if (!parsed || !parsed.hostname) {
    return {
      allowed: false,
      matchedOrigin: null,
      reason: 'Malformed Origin header.',
    };
  }

  if (origins.length === 0 && hosts.length === 0) {
    return {
      allowed: false,
      matchedOrigin: null,
      reason: 'No website domain or allowed origin is configured for this connection.',
    };
  }

  const reqOrigin = parsed.origin.toLowerCase();
  const reqHost = normalizeHost(parsed.hostname);

  // Exact origin match takes precedence; otherwise match normalized domain over HTTPS (or localhost in dev)
  const exactMatch = origins.includes(reqOrigin);
  const hostMatch =
    hosts.includes(reqHost) &&
    (parsed.protocol === 'https:' ||
      reqHost === 'localhost' ||
      reqHost === '127.0.0.1');

  if (!exactMatch && !hostMatch) {
    return {
      allowed: false,
      matchedOrigin: null,
      reason: `Origin ${reqOrigin} is not allowlisted for this Website SDK connection.`,
    };
  }

  return {
    allowed: true,
    matchedOrigin: parsed.origin,
  };
}

export function buildWebsiteSdkInstallSnippets(params: {
  baseUrl: string;
  apiKeyPlaceholder?: string;
  resourceId?: string | null;
}) {
  const cleanBase = params.baseUrl.replace(/\/+$/, '');
  const key = params.apiKeyPlaceholder || 'YOUR_NC_LIVE_API_KEY';
  const resourceAttr = params.resourceId
    ? `\n  data-resource-id="${params.resourceId}"`
    : '';

  const scriptTag = `<script\n  src="${cleanBase}/api/integrations/sdk/nexus.js"\n  data-api-key="${key}"${resourceAttr}\n  data-auto-capture="true"\n  async\n></script>`;

  const visaJsExample = `window.NexusConnect?.submitVisaRequest({\n  name: "Tariq Hasan",\n  email: "tariq@example.com",\n  phone: "+8801711000000",\n  country: "Malaysia",\n  visa_category: "tourist",\n  intended_travel_date: "2026-08-15",\n  requirements: "Single entry tourist visa request"\n});`;

  return {
    scriptTag,
    visaJsExample,
    collectUrl: `${cleanBase}/api/integrations/sdk/collect`,
  };
}

/**
 * Returns the lightweight, zero-dependency browser SDK script served at
 * `GET /api/integrations/sdk/nexus.js`.
 */
export function getNexusWebsiteSdkScriptSource(): string {
  return `(function (window, document) {
  'use strict';

  var currentScript = document.currentScript;
  var globalCfg = window.NexusConnectConfig || {};
  var scriptSrc = currentScript && currentScript.src ? currentScript.src : '';
  var defaultBase = '';
  try {
    if (scriptSrc) {
      defaultBase = new URL(scriptSrc, window.location.href).origin;
    }
  } catch (e) {}

  var apiKey =
    (currentScript && currentScript.getAttribute('data-api-key')) ||
    globalCfg.apiKey ||
    '';
  var resourceId =
    (currentScript && currentScript.getAttribute('data-resource-id')) ||
    globalCfg.resourceId ||
    '';
  var autoCaptureAttr = currentScript && currentScript.getAttribute('data-auto-capture');
  var autoCapture =
    autoCaptureAttr !== null
      ? autoCaptureAttr !== 'false'
      : globalCfg.autoCapture !== false;
  var endpoint =
    (currentScript && currentScript.getAttribute('data-endpoint')) ||
    globalCfg.endpoint ||
    (defaultBase ? defaultBase + '/api/integrations/sdk/collect' : '/api/integrations/sdk/collect');

  var SENSITIVE_FIELD_RE = /password|passcode|pin|cvv|cvc|card|credit|debit|token|secret|otp/i;

  function randomId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return 'sdk_' + window.crypto.randomUUID();
    }
    return 'sdk_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
  }

  function readUtmParams() {
    var out = {};
    try {
      var params = new URLSearchParams(window.location.search || '');
      ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'].forEach(function (k) {
        var v = params.get(k);
        if (v) out[k] = v;
      });
    } catch (e) {}
    return out;
  }

  function sendEvent(eventType, payload) {
    if (!apiKey) {
      return Promise.resolve({ success: false, error: 'Missing NexusConnect data-api-key.' });
    }

    var body = Object.assign(
      {
        event_type: eventType || 'lead.captured',
        event_id: (payload && (payload.event_id || payload.submission_id)) || randomId(),
        occurred_at: new Date().toISOString(),
        page_url: window.location.href,
        referrer: document.referrer || undefined,
        resource_id: resourceId || undefined,
      },
      readUtmParams(),
      payload || {}
    );

    return window
      .fetch(endpoint, {
        method: 'POST',
        mode: 'cors',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
        },
        body: JSON.stringify(body),
      })
      .then(function (res) {
        return res.json().catch(function () {
          return { success: res.ok };
        });
      })
      .catch(function (err) {
        return { success: false, error: err && err.message ? err.message : 'Network error' };
      });
  }

  function extractFormPayload(form) {
    var data = {};
    var elements = form.elements || [];
    for (var i = 0; i < elements.length; i++) {
      var el = elements[i];
      if (!el || el.disabled) continue;
      var key = (el.name || el.id || '').trim();
      if (!key) continue;
      var type = (el.type || '').toLowerCase();
      if (type === 'password' || type === 'file' || type === 'hidden' && SENSITIVE_FIELD_RE.test(key)) {
        continue;
      }
      if (SENSITIVE_FIELD_RE.test(key)) continue;
      if ((type === 'checkbox' || type === 'radio') && !el.checked) continue;

      var val = typeof el.value === 'string' ? el.value.trim() : '';
      if (!val) continue;
      data[key] = val;
    }

    var formName =
      form.getAttribute('data-nexus-form') ||
      form.getAttribute('name') ||
      form.getAttribute('id') ||
      undefined;
    if (formName) data.form_name = formName;
    return data;
  }

  function inferFormEventType(form, data) {
    var explicit = form.getAttribute('data-nexus-event');
    if (explicit) return explicit;
    var hintText = [
      data.service_type || '',
      data.form_name || '',
      form.getAttribute('action') || '',
      form.className || '',
      window.location.pathname || '',
    ].join(' ');
    if (/visa/i.test(hintText) || data.visa_country || data.visa_category || data.passport_number) {
      return 'visa.request';
    }
    if (data.destination || data.country || /tour|umrah|flight|hotel|enquiry|booking/i.test(hintText)) {
      return 'enquiry.submitted';
    }
    return 'lead.captured';
  }

  if (autoCapture && typeof document.addEventListener === 'function') {
    document.addEventListener(
      'submit',
      function (ev) {
        var form = ev.target;
        if (!form || form.tagName !== 'FORM') return;
        if (form.getAttribute('data-nexus-ignore') === 'true') return;
        var payload = extractFormPayload(form);
        if (!payload.email && !payload.customer_email && !payload.phone && !payload.customer_phone) {
          return;
        }
        var eventType = inferFormEventType(form, payload);
        void sendEvent(eventType, payload);
      },
      true
    );
  }

  window.NexusConnect = {
    version: '1.0.0',
    configure: function (opts) {
      if (!opts) return;
      if (opts.apiKey) apiKey = String(opts.apiKey);
      if (opts.endpoint) endpoint = String(opts.endpoint);
      if (opts.resourceId) resourceId = String(opts.resourceId);
    },
    track: function (eventType, payload) {
      return sendEvent(eventType, payload);
    },
    captureLead: function (payload) {
      return sendEvent('lead.captured', payload);
    },
    submitEnquiry: function (payload) {
      return sendEvent('enquiry.submitted', payload);
    },
    submitVisaRequest: function (payload) {
      return sendEvent('visa.request', Object.assign({ service_type: 'visa' }, payload || {}));
    },
  };
})(window, document);
`;
}
