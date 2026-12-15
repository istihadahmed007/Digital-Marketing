'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Integration, IntegrationProvider } from '@/lib/types/crm';
import {
  getIntegrations,
  saveIntegration,
  syncMautic,
  testWebhook,
} from '@/lib/actions/integrations';
import { NexusConnectCenter } from '@/components/integrations/NexusConnectCenter';
import {
  Plug,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Loader2,
  Globe,
  Settings,
  Send,
  MessageSquare,
  Mail,
  Share2,
  CreditCard,
  X,
} from 'lucide-react';

export default function IntegrationsPage() {
  const [integrations, setIntegrations] = useState<Integration[]>([]);
  const [workspaceId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return (
        localStorage.getItem('nexusmark_active_workspace') || 'ws-default'
      );
    }
    return 'ws-default';
  });

  // Modal configuration
  const [selectedProvider, setSelectedProvider] = useState<IntegrationProvider | null>(null);
  const [configForm, setConfigForm] = useState<Record<string, any>>({});
  const [isEnabledForm, setIsEnabledForm] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  // Sync / Test feedback
  const [mauticSyncing, setMauticSyncing] = useState(false);
  const [webhookTesting, setWebhookTesting] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchIntegrationsData = useCallback(async (wsId: string) => {
    try {
      const data = await getIntegrations(wsId);
      setIntegrations(data);
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getIntegrations(workspaceId)
      .then((data) => {
        if (active) setIntegrations(data);
      })
      .catch((err) => console.error(err));
    return () => {
      active = false;
    };
  }, [workspaceId]);

  const providerCatalog: Array<{
    id: IntegrationProvider;
    name: string;
    description: string;
    category: string;
    icon: any;
    fields: Array<{ key: string; label: string; placeholder: string; type?: string }>;
  }> = [
    {
      id: 'mautic',
      name: 'Mautic Marketing Automation',
      description: 'Bi-directional contact & segment sync with self-hosted or cloud Mautic instances.',
      category: 'Marketing Automation',
      icon: Plug,
      fields: [
        { key: 'baseUrl', label: 'Mautic Instance URL', placeholder: 'https://mautic.yourcompany.com' },
        { key: 'publicKey', label: 'Public Key / Client ID', placeholder: 'mautic_client_id_here' },
        { key: 'secretKey', label: 'Secret Key / Token', placeholder: 'mautic_secret_token_here', type: 'password' },
      ],
    },
    {
      id: 'webhook',
      name: 'Custom Inbound & Outbound Webhooks',
      description: 'Stream CRM lead events to your custom endpoints or consume inbound payload hooks.',
      category: 'Developer Webhooks',
      icon: Globe,
      fields: [
        { key: 'endpointUrl', label: 'Destination Webhook URL', placeholder: 'https://api.yourcompany.com/nexusmark-webhook' },
        { key: 'signingSecret', label: 'Payload Signing Secret (HMAC)', placeholder: 'whsec_...' },
      ],
    },
    {
      id: 'resend',
      name: 'Resend Email API',
      description: 'High-deliverability transactional and marketing email delivery infrastructure.',
      category: 'Email Delivery',
      icon: Mail,
      fields: [
        { key: 'apiKey', label: 'Resend API Key', placeholder: 're_123456789...', type: 'password' },
        { key: 'fromEmail', label: 'Default From Email Address', placeholder: 'updates@yourcompany.com' },
      ],
    },
    {
      id: 'slack',
      name: 'Slack Deal Alerts',
      description: 'Get instant notifications in team Slack channels when deals close or high-value leads submit forms.',
      category: 'Team Collaboration',
      icon: MessageSquare,
      fields: [
        { key: 'webhookUrl', label: 'Incoming Slack Webhook URL', placeholder: 'https://hooks.slack.com/services/...' },
        { key: 'channelName', label: 'Channel Name', placeholder: '#growth-wins' },
      ],
    },
    {
      id: 'smmfollows',
      name: 'SMMFollows Social Marketing',
      description: 'Automated social media growth services, verified order fulfillment, and live tracking.',
      category: 'Social Marketing',
      icon: Share2,
      fields: [
        { key: 'apiKey', label: 'SMMFollows API Key', placeholder: 'Enter API key...', type: 'password' },
      ],
    },
    {
      id: 'n8n',
      name: 'n8n Community Edition (Self-Hosted)',
      description: 'Connect self-hosted n8n workflows with secure webhook endpoints and bi-directional event triggers for zero-fee marketing automation.',
      category: 'Workflow Automation',
      icon: Plug,
      fields: [
        { key: 'webhookUrl', label: 'n8n Inbound Webhook URL', placeholder: 'https://n8n.yourdomain.com/webhook/growthpilot' },
        { key: 'apiKey', label: 'n8n API Key / Header Secret', placeholder: 'n8n_api_key_here', type: 'password' },
        { key: 'instanceUrl', label: 'n8n Instance Host URL', placeholder: 'https://n8n.yourdomain.com' },
      ],
    },
    {
      id: 'google_analytics_4',
      name: 'Google Analytics 4',
      description: 'Stream verified website traffic, visitor sessions, and landing page conversions directly into your dashboard.',
      category: 'Website Analytics',
      icon: Globe,
      fields: [
        { key: 'propertyId', label: 'Numeric GA4 Property ID', placeholder: '348291024' },
        { key: 'accessToken', label: 'Google OAuth Access Token', placeholder: 'ya29.a0AfH...', type: 'password' },
      ],
    },
    {
      id: 'google_search_console',
      name: 'Google Search Console',
      description: 'Query verified organic search queries, keyword impression spikes, and average position trends directly from Google.',
      category: 'SEO & Search Intelligence',
      icon: Globe,
      fields: [
        { key: 'propertyId', label: 'GSC Property Identifier', placeholder: 'sc-domain:digi.vartualtutor.com' },
        { key: 'accessToken', label: 'Google OAuth Access Token', placeholder: 'ya29.a0AfH...', type: 'password' },
      ],
    },
    {
      id: 'meta',
      name: 'Meta for Developers (Facebook & Instagram)',
      description: 'Publish approved social captions and scheduled campaigns directly to Facebook Pages and Instagram Professional accounts.',
      category: 'Social Publishing',
      icon: Share2,
      fields: [
        { key: 'appId', label: 'Meta App ID', placeholder: '123456789012345' },
        { key: 'pageAccessToken', label: 'Page Access Token (Permanent)', placeholder: 'EAA...', type: 'password' },
      ],
    },
    {
      id: 'brevo',
      name: 'Brevo (formerly Sendinblue)',
      description: 'Deliver automated lead nurturing campaigns and transactional welcome sequences with generous free-tier email quotas.',
      category: 'Email Marketing',
      icon: Mail,
      fields: [
        { key: 'apiKey', label: 'Brevo v3 API Key', placeholder: 'xkeysib-...', type: 'password' },
        { key: 'senderEmail', label: 'Verified Sender Email Address', placeholder: 'hello@yourdomain.com' },
      ],
    },
    {
      id: 'paymently',
      name: 'Paymently Gateway (BDT)',
      description: 'Accept instant online wallet deposits and order payments in Bangladeshi Taka via bKash, Nagad, Rocket, and Cards.',
      category: 'Billing & Payments',
      icon: CreditCard,
      fields: [
        {
          key: 'paymentUrl',
          label: 'Paymently Checkout URL',
          placeholder: 'https://vartualtutor.paymently.io/paymentlink/default/BDT',
        },
      ],
    },
  ];

  const handleOpenConfig = (providerId: IntegrationProvider) => {
    const existing = integrations.find((i) => i.provider === providerId);
    setSelectedProvider(providerId);
    setConfigForm(existing?.config || {});
    setIsEnabledForm(existing?.is_enabled ?? false);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProvider) return;

    setSavingConfig(true);
    setErrorMessage(null);
    const providerMeta = providerCatalog.find((p) => p.id === selectedProvider);

    try {
      const res = await saveIntegration(
        workspaceId,
        selectedProvider,
        providerMeta?.name || selectedProvider,
        configForm,
        isEnabledForm
      );

      if (res.success) {
        await fetchIntegrationsData(workspaceId);
        setSelectedProvider(null);
        setFeedbackMessage(`Integration settings for ${providerMeta?.name} saved successfully.`);
      } else {
        setErrorMessage(res.error || 'Failed to save configuration.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error saving configuration.');
    } finally {
      setSavingConfig(false);
      setTimeout(() => setFeedbackMessage(null), 4000);
    }
  };

  const handleMauticSync = async () => {
    setMauticSyncing(true);
    setErrorMessage(null);
    try {
      const res = await syncMautic(workspaceId);
      if (res.success) {
        setFeedbackMessage(res.message || 'Mautic sync complete.');
        await fetchIntegrationsData(workspaceId);
      } else {
        setErrorMessage(res.error || 'Mautic sync failed. Make sure the integration is enabled.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error during sync');
    } finally {
      setMauticSyncing(false);
      setTimeout(() => setFeedbackMessage(null), 5000);
    }
  };

  const handleWebhookTest = async (endpointUrl: string) => {
    if (!endpointUrl) {
      setErrorMessage('Please configure a valid webhook endpoint URL first.');
      return;
    }
    setWebhookTesting(true);
    setErrorMessage(null);
    try {
      const res = await testWebhook(workspaceId, endpointUrl);
      if (res.success) {
        setFeedbackMessage(res.message || 'Webhook ping dispatched successfully.');
      } else {
        setErrorMessage(res.error || 'Failed to ping webhook.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error testing webhook');
    } finally {
      setWebhookTesting(false);
      setTimeout(() => setFeedbackMessage(null), 5000);
    }
  };

  const activeProvider = providerCatalog.find((p) => p.id === selectedProvider);
  const legacyActiveCount = integrations.filter((i) => i.is_enabled).length;

  const legacyBridgesContent = (
    <div className="space-y-5">
      <div>
        <h2 className="text-base font-bold text-[#111C16]">
          Workspace Provider Bridges
        </h2>
        <p className="text-xs text-[#526058]">
          Existing single-tenant provider connectors (Mautic, Resend, GA4, GSC, Paymently, n8n, Slack) preserved with encrypted credential masking.
        </p>
      </div>

      {feedbackMessage && (
        <div className="p-3.5 bg-[#EBF7D8] border border-[#9AE635] rounded-xl flex items-center gap-2 text-xs text-[#142E22]">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#142E22]" />
          <span>{feedbackMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-3.5 bg-[#FEE2E2] border border-[#FECACA] rounded-xl flex items-center gap-2 text-xs text-[#991B1B]">
          <AlertCircle className="w-4 h-4 shrink-0 text-[#991B1B]" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {providerCatalog.map((item) => {
          const configEntry = integrations.find((i) => i.provider === item.id);
          const isEnabled = configEntry?.is_enabled || false;
          const Icon = item.icon;

          return (
            <div
              key={item.id}
              className="rounded-xl border border-[#E5EAE7] bg-[#F7F9F8]/60 p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-[#EBF7D8] text-[#142E22]">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-[#111C16]">{item.name}</h3>
                      <span className="text-xs text-[#526058] font-medium">{item.category}</span>
                    </div>
                  </div>

                  <span
                    className={`px-2.5 py-0.5 text-xs font-semibold rounded-full border ${
                      isEnabled
                        ? 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]'
                        : 'bg-white text-[#526058] border-[#E5EAE7]'
                    }`}
                  >
                    {isEnabled ? 'Connected' : 'Not Configured'}
                  </span>
                </div>

                <p className="text-xs text-[#526058] leading-relaxed">{item.description}</p>

                {item.id === 'mautic' && configEntry?.last_synced_at && (
                  <div className="mt-3 text-[11px] text-[#526058]">
                    Last synced: {new Date(configEntry.last_synced_at).toLocaleString()}
                  </div>
                )}
              </div>

              <div className="mt-5 pt-3 border-t border-[#E5EAE7] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenConfig(item.id)}
                  className="px-3.5 py-2 bg-white hover:bg-[#EBF7D8] text-[#142E22] border border-[#D3DCD6] rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  Configure
                </button>

                {item.id === 'mautic' && (
                  <button
                    type="button"
                    onClick={handleMauticSync}
                    disabled={mauticSyncing}
                    className="px-3.5 py-2 bg-[#142E22] hover:bg-[#0E2218] text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-60 cursor-pointer"
                  >
                    {mauticSyncing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    Sync Contacts
                  </button>
                )}

                {item.id === 'webhook' && (
                  <button
                    type="button"
                    onClick={() => handleWebhookTest(configEntry?.config?.endpointUrl)}
                    disabled={webhookTesting}
                    className="px-3.5 py-2 bg-[#142E22] hover:bg-[#0E2218] text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-60 cursor-pointer"
                  >
                    {webhookTesting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    Ping Test
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <NexusConnectCenter
        workspaceId={workspaceId}
        legacyBridgesContent={legacyBridgesContent}
        legacyActiveCount={legacyActiveCount}
        onRefreshAll={() => fetchIntegrationsData(workspaceId)}
      />

      {/* Legacy Provider Configuration Modal */}
      {selectedProvider && activeProvider && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="legacy-config-title"
            className="bg-white rounded-2xl w-full max-w-lg shadow-xl flex flex-col overflow-hidden border border-[#E5EAE7]"
          >
            <div className="px-6 py-4 border-b border-[#E5EAE7] flex items-center justify-between">
              <div>
                <h2 id="legacy-config-title" className="text-base font-bold text-[#111C16]">
                  Configure {activeProvider.name}
                </h2>
                <p className="text-xs text-[#526058]">Enter API credentials and parameters</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProvider(null)}
                className="p-1.5 rounded-lg text-[#526058] hover:text-[#111C16] hover:bg-[#F2F5F3] transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveConfig} className="p-6 space-y-4">
              {activeProvider.fields.map((f) => (
                <div key={f.key}>
                  <label className="block text-xs font-semibold text-[#111C16] mb-1">
                    {f.label}
                  </label>
                  <input
                    type={f.type || 'text'}
                    value={configForm[f.key] || ''}
                    onChange={(e) =>
                      setConfigForm((prev) => ({ ...prev, [f.key]: e.target.value }))
                    }
                    placeholder={f.placeholder}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#D3DCD6] rounded-xl text-[#111C16] font-mono focus:outline-hidden focus:ring-2 focus:ring-[#142E22]"
                  />
                </div>
              ))}

              <div className="flex items-center justify-between p-3 bg-[#F7F9F8] rounded-xl border border-[#E5EAE7]">
                <div>
                  <span className="text-xs font-semibold text-[#111C16]">
                    Enable Integration
                  </span>
                  <p className="text-[11px] text-[#526058]">
                    Activate bi-directional synchronization or live webhooks
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={isEnabledForm}
                  onChange={(e) => setIsEnabledForm(e.target.checked)}
                  className="w-4 h-4 rounded text-[#142E22] focus:ring-[#142E22] cursor-pointer"
                />
              </div>

              <div className="pt-4 border-t border-[#E5EAE7] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedProvider(null)}
                  className="px-4 py-2 text-xs font-semibold text-[#526058] hover:bg-[#F2F5F3] rounded-xl transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#142E22] hover:bg-[#0E2218] rounded-xl transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {savingConfig && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save Configuration
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
