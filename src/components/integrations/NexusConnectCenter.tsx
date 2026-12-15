'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Code2,
  Copy,
  Database,
  Globe,
  KeyRound,
  Layers,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Webhook,
  X,
} from 'lucide-react';
import {
  createNexusConnectionAction,
  createNexusWebhookEndpointAction,
  getNexusConnectDashboardData,
  issueNexusApiKeyAction,
  NexusConnectDashboardData,
  processNexusJobsNowAction,
  registerNexusResourceAction,
  runNexusHealthCheckAction,
} from '@/lib/actions/nexusconnect';
import { IntegrationConnection, NexusResourceType } from '@/lib/types/nexusconnect';
import { buildWebsiteSdkInstallSnippets } from '@/lib/integrations/nexusconnect/website-sdk';

type ActiveTab = 'registry' | 'webhooks' | 'telemetry';

interface NexusConnectCenterProps {
  workspaceId: string;
  legacyBridgesContent: React.ReactNode;
  legacyActiveCount: number;
  onRefreshAll?: () => Promise<void> | void;
}

const CONNECTION_STATUS_BADGES: Record<string, string> = {
  connected: 'bg-[#EBF7D8] text-[#142E22] border-[#9AE635]',
  pending: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
  paused: 'bg-[#F2F5F3] text-[#526058] border-[#E5EAE7]',
  error: 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]',
  disconnected: 'bg-[#F2F5F3] text-[#526058] border-[#E5EAE7]',
};

const HEALTH_BADGES: Record<string, string> = {
  healthy: 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]',
  degraded: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
  unhealthy: 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]',
  unknown: 'bg-[#F2F5F3] text-[#526058] border-[#E5EAE7]',
};

export function NexusConnectCenter({
  workspaceId,
  legacyBridgesContent,
  legacyActiveCount,
  onRefreshAll,
}: NexusConnectCenterProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab | 'legacy'>('registry');
  const [data, setData] = useState<NexusConnectDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [revealedSecret, setRevealedSecret] = useState<{ label: string; value: string } | null>(
    null
  );

  // Create Connection Modal
  const [showCreateConn, setShowCreateConn] = useState(false);
  const [connProvider, setConnProvider] = useState('website_sdk');
  const [connName, setConnName] = useState('');
  const [connDomainOrId, setConnDomainOrId] = useState('');
  const [connOutboundUrl, setConnOutboundUrl] = useState('');
  const [submittingConn, setSubmittingConn] = useState(false);

  // Add Resource Modal
  const [resourceConnTarget, setResourceConnTarget] = useState<IntegrationConnection | null>(null);
  const [resourceType, setResourceType] = useState<NexusResourceType>('website');
  const [resourceName, setResourceName] = useState('');
  const [resourceExternalId, setResourceExternalId] = useState('');
  const [resourceIdentifier, setResourceIdentifier] = useState('');
  const [submittingResource, setSubmittingResource] = useState(false);

  // Create Webhook Modal
  const [showCreateWebhook, setShowCreateWebhook] = useState(false);
  const [webhookName, setWebhookName] = useState('');
  const [webhookSlug, setWebhookSlug] = useState('');
  const [webhookConnId, setWebhookConnId] = useState('');
  const [submittingWebhook, setSubmittingWebhook] = useState(false);

  const [checkingHealthId, setCheckingHealthId] = useState<string | null>(null);
  const [issuingKeyConnId, setIssuingKeyConnId] = useState<string | null>(null);
  const [processingQueue, setProcessingQueue] = useState(false);

  // Phase 1 Website SDK Install Modal
  const [sdkModalConn, setSdkModalConn] = useState<IntegrationConnection | null>(null);
  const [sdkTestApiKey, setSdkTestApiKey] = useState('');
  const [sendingTestSdk, setSendingTestSdk] = useState(false);
  const [sdkTestFeedback, setSdkTestFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorBanner(null);
    try {
      const res = await getNexusConnectDashboardData(workspaceId);
      if (res.success && res.data) {
        setData(res.data);
      } else {
        setErrorBanner(res.error || 'Unable to load NexusConnect registry.');
      }
    } catch (err: any) {
      setErrorBanner(err?.message || 'Error loading Integration Center.');
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(id);
  }, [loadData]);

  const handleRefresh = async () => {
    await Promise.all([loadData(), onRefreshAll?.()]);
  };

  const handleCopy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setStatusBanner(`${label} copied to clipboard.`);
      setTimeout(() => setStatusBanner(null), 3500);
    } catch {
      setErrorBanner('Clipboard copy failed.');
    }
  };

  const handleCreateConnection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!connName.trim()) return;

    setSubmittingConn(true);
    setErrorBanner(null);

    const config: Record<string, any> = {};
    if (connProvider === 'website_sdk') {
      config.domain = connDomainOrId.trim();
    } else if (connProvider === 'generic_webhook') {
      config.outboundUrl = connOutboundUrl.trim();
      config.autoSyncCrm = true;
    }

    const initialResource =
      connDomainOrId.trim() && (connProvider === 'website_sdk' || connProvider === 'meta_social')
        ? {
            resourceType: (connProvider === 'website_sdk'
              ? 'website'
              : 'facebook_page') as NexusResourceType,
            externalId: connDomainOrId.trim(),
            name: connName.trim(),
            identifier: connDomainOrId.trim(),
          }
        : undefined;

    try {
      const res = await createNexusConnectionAction({
        workspaceId,
        provider: connProvider,
        name: connName.trim(),
        status: 'connected',
        externalAccountId: connDomainOrId.trim() || undefined,
        config,
        initialResource,
      });

      if (res.success) {
        setShowCreateConn(false);
        setConnName('');
        setConnDomainOrId('');
        setConnOutboundUrl('');
        setStatusBanner(`Connection "${res.connection?.name}" registered.`);
        await loadData();
      } else {
        setErrorBanner(res.error || 'Failed to create connection.');
      }
    } finally {
      setSubmittingConn(false);
    }
  };

  const handleRegisterResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resourceConnTarget || !resourceName.trim() || !resourceExternalId.trim()) return;

    setSubmittingResource(true);
    setErrorBanner(null);
    try {
      const res = await registerNexusResourceAction({
        workspaceId,
        connectionId: resourceConnTarget.id,
        resourceType,
        externalId: resourceExternalId.trim(),
        name: resourceName.trim(),
        identifier: resourceIdentifier.trim() || resourceExternalId.trim(),
      });
      if (res.success) {
        setResourceConnTarget(null);
        setResourceName('');
        setResourceExternalId('');
        setResourceIdentifier('');
        setStatusBanner('Resource attached to connection.');
        await loadData();
      } else {
        setErrorBanner(res.error || 'Failed to register resource.');
      }
    } finally {
      setSubmittingResource(false);
    }
  };

  const handleIssueApiKey = async (connectionId: string) => {
    setIssuingKeyConnId(connectionId);
    setErrorBanner(null);
    try {
      const res = await issueNexusApiKeyAction({
        workspaceId,
        connectionId,
      });
      if (res.success && res.plaintextKey) {
        setRevealedSecret({
          label: 'Scoped Connection API Key (Shown Once)',
          value: res.plaintextKey,
        });
        await loadData();
      } else {
        setErrorBanner(res.error || 'Failed to issue API key.');
      }
    } finally {
      setIssuingKeyConnId(null);
    }
  };

  const handleHealthCheck = async (connectionId: string) => {
    setCheckingHealthId(connectionId);
    setErrorBanner(null);
    try {
      const res = await runNexusHealthCheckAction(workspaceId, connectionId);
      if (res.success && res.health) {
        setStatusBanner(`Health check: ${res.health.healthStatus} — ${res.health.message}`);
        await loadData();
      } else {
        setErrorBanner(res.error || 'Health check failed.');
      }
    } finally {
      setCheckingHealthId(null);
    }
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!webhookName.trim()) return;
    setSubmittingWebhook(true);
    setErrorBanner(null);
    try {
      const res = await createNexusWebhookEndpointAction({
        workspaceId,
        connectionId: webhookConnId || undefined,
        name: webhookName.trim(),
        slug: webhookSlug.trim() || undefined,
      });
      if (res.success && res.endpoint) {
        setShowCreateWebhook(false);
        setWebhookName('');
        setWebhookSlug('');
        setWebhookConnId('');
        if (res.plaintextSigningSecret) {
          setRevealedSecret({
            label: `HMAC Signing Secret for /api/integrations/webhooks/${res.endpoint.slug} (Shown Once)`,
            value: res.plaintextSigningSecret,
          });
        }
        setStatusBanner(`Webhook endpoint "${res.endpoint.slug}" created.`);
        await loadData();
      } else {
        setErrorBanner(res.error || 'Failed to create webhook endpoint.');
      }
    } finally {
      setSubmittingWebhook(false);
    }
  };

  const handleProcessJobs = async () => {
    setProcessingQueue(true);
    setErrorBanner(null);
    try {
      const res = await processNexusJobsNowAction(workspaceId);
      if (res.success && res.summary) {
        setStatusBanner(
          `Queue processed: ${res.summary.processed} job(s), ${res.summary.completed} completed, ${res.summary.retried} retried, ${res.summary.deadLettered} dead-lettered.`
        );
        await loadData();
      } else {
        setErrorBanner(res.error || 'Failed to process queue.');
      }
    } finally {
      setProcessingQueue(false);
    }
  };

  const connections = data?.connections || [];
  const resources = data?.resources || [];
  const credentials = data?.credentials || [];
  const webhookEndpoints = data?.webhookEndpoints || [];
  const events = data?.events || [];
  const jobs = data?.jobs || [];
  const deliveryLogs = data?.deliveryLogs || [];

  const connectedCount =
    connections.filter((c) => c.status === 'connected').length + legacyActiveCount;
  const queuedOrFailedJobs = jobs.filter(
    (j) => j.status === 'pending' || j.status === 'failed' || j.status === 'dead_letter'
  ).length;

  const tabs: Array<{ id: ActiveTab | 'legacy'; label: string; count?: number }> = [
    { id: 'registry', label: 'Connection Registry', count: connections.length },
    { id: 'webhooks', label: 'Webhooks & Keys', count: webhookEndpoints.length + credentials.length },
    { id: 'telemetry', label: 'Events, Queue & Logs', count: events.length + jobs.length },
    { id: 'legacy', label: 'Provider Bridges', count: legacyActiveCount },
  ];

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveTab(tabs[(idx + 1) % tabs.length].id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveTab(tabs[(idx - 1 + tabs.length) % tabs.length].id);
    }
  };

  return (
    <div className="space-y-6">
      {/* Forest-Green Operations Header */}
      <div className="rounded-2xl bg-[#142E22] px-6 py-5 text-white flex flex-col md:flex-row md:items-center justify-between gap-4 border border-[#1E4432]">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 text-[11px] font-semibold rounded-full bg-[#9AE635] text-[#111C16]">
              NexusConnect Engine
            </span>
            <span className="text-xs text-[#C7D7CE]">
              Phase 0 Universal Multi-Tenant Integration Core
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Integration Center</h1>
          <p className="text-sm text-[#C7D7CE] mt-0.5">
            Multi-tenant connection registry for websites, Facebook Pages, Instagram accounts, signed HMAC webhooks, encrypted credentials, and durable job queues.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold flex items-center gap-1.5 border border-white/15 transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowCreateConn(true)}
            className="px-4 py-2 rounded-xl bg-[#9AE635] hover:bg-[#8CD928] text-[#111C16] text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Connection
          </button>
        </div>
      </div>

      {/* Real-Data KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-[#E5EAE7] p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#526058]">Active Connections</p>
            <p className="text-2xl font-bold text-[#111C16] mt-1">{connectedCount}</p>
            <p className="text-[11px] text-[#526058] mt-1">
              {connections.length} registry + {legacyActiveCount} legacy bridges
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#EBF7D8] text-[#142E22] flex items-center justify-center">
            <Layers className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5EAE7] p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#526058]">Registered Resources</p>
            <p className="text-2xl font-bold text-[#111C16] mt-1">{resources.length}</p>
            <p className="text-[11px] text-[#526058] mt-1">
              Websites, FB Pages &amp; IG accounts
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#E6F4EA] text-[#137333] flex items-center justify-center">
            <Globe className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5EAE7] p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#526058]">Normalized Events</p>
            <p className="text-2xl font-bold text-[#111C16] mt-1">{events.length}</p>
            <p className="text-[11px] text-[#526058] mt-1">
              Deduplicated inbound payloads
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#FEF7E0] text-[#B06000] flex items-center justify-center">
            <Activity className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5EAE7] p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#526058]">Pending / Retry Jobs</p>
            <p className="text-2xl font-bold text-[#111C16] mt-1">{queuedOrFailedJobs}</p>
            <p className="text-[11px] text-[#526058] mt-1">
              {jobs.length} total queued jobs
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#F2F5F3] text-[#142E22] flex items-center justify-center">
            <Server className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Banners & One-Time Secret Reveal */}
      {statusBanner && (
        <div className="p-3.5 rounded-xl bg-[#EBF7D8] border border-[#9AE635] text-[#142E22] text-xs font-medium flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="p-1 hover:bg-black/5 rounded-lg cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {errorBanner && (
        <div className="p-3.5 rounded-xl bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B] text-xs font-medium flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="p-1 hover:bg-black/5 rounded-lg cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {revealedSecret && (
        <div className="p-4 rounded-xl bg-[#142E22] text-white border border-[#9AE635] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#9AE635]">{revealedSecret.label}</p>
            <p className="text-xs font-mono mt-1 break-all text-white/95">
              {revealedSecret.value}
            </p>
            <p className="text-[11px] text-[#C7D7CE] mt-1">
              Store this secret securely now. It is encrypted at rest and cannot be retrieved in plaintext again.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleCopy(revealedSecret.value, 'Secret')}
              className="px-3 py-1.5 rounded-lg bg-[#9AE635] text-[#111C16] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy
            </button>
            <button
              type="button"
              onClick={() => setRevealedSecret(null)}
              className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Accessible Single-Row Horizontal Tablist */}
      <div className="bg-white rounded-2xl border border-[#E5EAE7] overflow-hidden">
        <div
          role="tablist"
          aria-label="NexusConnect Integration Center Sections"
          className="flex flex-nowrap overflow-x-auto border-b border-[#E5EAE7] px-4 gap-2"
        >
          {tabs.map((tab, idx) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`nc-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`relative shrink-0 px-4 py-3.5 text-xs font-semibold transition-colors cursor-pointer flex items-center gap-2 border-b-2 ${
                  selected
                    ? 'border-[#142E22] text-[#142E22]'
                    : 'border-transparent text-[#526058] hover:text-[#111C16]'
                }`}
              >
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && (
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                      selected
                        ? 'bg-[#9AE635] text-[#111C16]'
                        : 'bg-[#F2F5F3] text-[#526058]'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Panel 1: Connection Registry */}
        <div
          role="tabpanel"
          aria-labelledby="nc-tab-registry"
          hidden={activeTab !== 'registry'}
        >
          <div className="p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#111C16]">
                  Multi-Tenant Connection Registry
                </h2>
                <p className="text-xs text-[#526058]">
                  Register multiple websites (Phase 1 ready), Facebook Pages &amp; Instagram accounts (Phase 2 ready), and HMAC webhook bridges.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateConn(true)}
                className="px-3.5 py-2 rounded-xl bg-[#142E22] hover:bg-[#0E2218] text-white text-xs font-semibold flex items-center gap-1.5 self-start cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Connection
              </button>
            </div>

            {connections.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#D3DCD6] bg-[#F7F9F8] p-8 text-center">
                <Database className="w-8 h-8 text-[#526058] mx-auto mb-2" />
                <p className="text-sm font-semibold text-[#111C16]">
                  No NexusConnect connections registered yet
                </p>
                <p className="text-xs text-[#526058] mt-1 max-w-md mx-auto">
                  Create a Website SDK connection, Meta Social container, or Universal Webhook connection to start registering resources and API keys.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {connections.map((conn) => {
                  const connResources = resources.filter((r) => r.connection_id === conn.id);
                  const connCreds = credentials.filter((c) => c.connection_id === conn.id);
                  return (
                    <div
                      key={conn.id}
                      className="rounded-xl border border-[#E5EAE7] bg-[#F7F9F8]/60 p-4 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="text-sm font-bold text-[#111C16]">{conn.name}</h3>
                              <span className="px-2 py-0.5 text-[10px] font-semibold rounded-md bg-white border border-[#E5EAE7] text-[#526058] font-mono">
                                {conn.provider}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#526058] mt-0.5">
                              Category: {conn.category}
                              {conn.external_account_id ? ` • ID: ${conn.external_account_id}` : ''}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 text-[11px] font-semibold rounded-full border ${
                                CONNECTION_STATUS_BADGES[conn.status] || CONNECTION_STATUS_BADGES.pending
                              }`}
                            >
                              {conn.status}
                            </span>
                            <span
                              className={`px-2 py-0.5 text-[11px] font-semibold rounded-full border ${
                                HEALTH_BADGES[conn.health_status] || HEALTH_BADGES.unknown
                              }`}
                            >
                              {conn.health_status}
                            </span>
                          </div>
                        </div>

                        {/* Resources attached to this connection */}
                        <div className="bg-white rounded-lg border border-[#E5EAE7] p-3">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-[11px] font-semibold text-[#111C16]">
                              Resources ({connResources.length})
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setResourceConnTarget(conn);
                                setResourceType(
                                  conn.provider === 'meta_social'
                                    ? 'facebook_page'
                                    : conn.provider === 'website_sdk'
                                    ? 'website'
                                    : 'webhook'
                                );
                              }}
                              className="text-[11px] font-semibold text-[#142E22] hover:underline cursor-pointer"
                            >
                              + Attach Resource
                            </button>
                          </div>
                          {connResources.length === 0 ? (
                            <p className="text-[11px] text-[#526058]">
                              No resources attached yet.
                            </p>
                          ) : (
                            <ul className="space-y-1.5">
                              {connResources.map((res) => (
                                <li
                                  key={res.id}
                                  className="text-xs flex items-center justify-between gap-2 text-[#111C16]"
                                >
                                  <span className="truncate font-medium">
                                    {res.name}{' '}
                                    <span className="text-[#526058] font-mono text-[11px]">
                                      ({res.identifier || res.external_id})
                                    </span>
                                  </span>
                                  <span className="px-1.5 py-0.5 text-[10px] rounded bg-[#F2F5F3] text-[#526058] shrink-0">
                                    {res.resource_type}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>

                        {conn.last_error && (
                          <p className="text-[11px] text-[#991B1B] bg-[#FEE2E2] px-2.5 py-1.5 rounded-lg">
                            {conn.last_error}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E5EAE7]">
                        <span className="text-[11px] text-[#526058]">
                          {connCreds.length} stored credential(s)
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          {conn.provider === 'website_sdk' && (
                            <button
                              type="button"
                              onClick={() => {
                                setSdkModalConn(conn);
                                setSdkTestFeedback(null);
                                if (revealedSecret?.value?.startsWith('nc_live_')) {
                                  setSdkTestApiKey(revealedSecret.value);
                                }
                              }}
                              className="px-3 py-1.5 rounded-lg bg-[#EBF7D8] hover:bg-[#DCF3BC] border border-[#9AE635] text-[#142E22] text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                            >
                              <Code2 className="w-3.5 h-3.5" />
                              SDK Snippet
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleIssueApiKey(conn.id)}
                            disabled={issuingKeyConnId === conn.id}
                            className="px-3 py-1.5 rounded-lg bg-white hover:bg-[#EBF7D8] border border-[#E5EAE7] text-[#142E22] text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
                          >
                            {issuingKeyConnId === conn.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <KeyRound className="w-3.5 h-3.5" />
                            )}
                            Issue API Key
                          </button>
                          <button
                            type="button"
                            onClick={() => handleHealthCheck(conn.id)}
                            disabled={checkingHealthId === conn.id}
                            className="px-3 py-1.5 rounded-lg bg-[#142E22] hover:bg-[#0E2218] text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
                          >
                            {checkingHealthId === conn.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <ShieldCheck className="w-3.5 h-3.5" />
                            )}
                            Check Health
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Phase 1 & Phase 2 Architecture Readiness Strip */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div className="rounded-xl border border-[#E5EAE7] bg-[#F7F9F8] p-4">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-[#142E22]">
                    Phase 1 Active: Universal Website SDK
                  </span>
                  <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-[#DCFCE7] text-[#166534]">
                    Live Capture Active
                  </span>
                </div>
                <p className="text-xs text-[#526058]">
                  Embed <code className="font-mono">/api/integrations/sdk/nexus.js</code> on external websites with scoped <code className="font-mono">nc_live_*</code> API keys to capture visa requests, enquiries, and leads directly into CRM &amp; notifications.
                </p>
              </div>
              <div className="rounded-xl border border-[#E5EAE7] bg-[#F7F9F8] p-4">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-[#142E22]">
                    Phase 2 Foundation: Meta Pages &amp; Instagram OAuth
                  </span>
                  <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-[#EBF7D8] text-[#142E22]">
                    OAuth State Ready
                  </span>
                </div>
                <p className="text-xs text-[#526058]">
                  HMAC-signed OAuth state verification, encrypted token vault, and multi-Page / IG account resource tables are ready for Phase 2 OAuth flows.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Panel 2: Webhooks & Encrypted Keys */}
        <div
          role="tabpanel"
          aria-labelledby="nc-tab-webhooks"
          hidden={activeTab !== 'webhooks'}
        >
          <div className="p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#111C16]">
                  Inbound HMAC Webhook Endpoints &amp; Credential Vault
                </h2>
                <p className="text-xs text-[#526058]">
                  All webhook secrets and API keys are encrypted at rest with AES-256-GCM and verified in constant time.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateWebhook(true)}
                className="px-3.5 py-2 rounded-xl bg-[#142E22] hover:bg-[#0E2218] text-white text-xs font-semibold flex items-center gap-1.5 self-start cursor-pointer"
              >
                <Webhook className="w-3.5 h-3.5" />
                Create Webhook Endpoint
              </button>
            </div>

            {/* Webhook Endpoints List */}
            <div className="overflow-x-auto border border-[#E5EAE7] rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#F7F9F8] text-[#526058] border-b border-[#E5EAE7]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Endpoint Name</th>
                    <th className="py-2.5 px-4 font-semibold">Ingest Path</th>
                    <th className="py-2.5 px-4 font-semibold">Signature Header</th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                    <th className="py-2.5 px-4 font-semibold">Last Received</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAE7]">
                  {webhookEndpoints.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 px-4 text-center text-[#526058]">
                        No inbound HMAC webhook endpoints created yet.
                      </td>
                    </tr>
                  ) : (
                    webhookEndpoints.map((ep) => (
                      <tr key={ep.id} className="hover:bg-[#F7F9F8]">
                        <td className="py-3 px-4 font-semibold text-[#111C16]">{ep.name}</td>
                        <td className="py-3 px-4 font-mono text-[11px] text-[#142E22]">
                          /api/integrations/webhooks/{ep.slug}
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-[#526058]">
                          {ep.signature_header}
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#EBF7D8] text-[#142E22]">
                            {ep.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-[#526058]">
                          {ep.last_received_at
                            ? new Date(ep.last_received_at).toLocaleString()
                            : 'Never'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Redacted Credentials Table */}
            <div>
              <h3 className="text-sm font-bold text-[#111C16] mb-2">
                Encrypted Credential Vault (Redacted Summaries)
              </h3>
              <div className="overflow-x-auto border border-[#E5EAE7] rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#F7F9F8] text-[#526058] border-b border-[#E5EAE7]">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Auth Type</th>
                      <th className="py-2.5 px-4 font-semibold">Masked Key Hint</th>
                      <th className="py-2.5 px-4 font-semibold">Scopes</th>
                      <th className="py-2.5 px-4 font-semibold">Rotated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5EAE7]">
                    {credentials.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 px-4 text-center text-[#526058]">
                          No encrypted credentials stored in NexusConnect yet.
                        </td>
                      </tr>
                    ) : (
                      credentials.map((cred) => (
                        <tr key={cred.id} className="hover:bg-[#F7F9F8]">
                          <td className="py-3 px-4 font-mono font-semibold text-[#111C16]">
                            {cred.auth_type}
                          </td>
                          <td className="py-3 px-4 font-mono text-[#526058]">
                            {cred.key_hint || 'Encrypted Secret'}
                          </td>
                          <td className="py-3 px-4 text-[#526058]">
                            {cred.scopes.length > 0 ? cred.scopes.join(', ') : 'default'}
                          </td>
                          <td className="py-3 px-4 text-[#526058]">
                            {cred.rotated_at
                              ? new Date(cred.rotated_at).toLocaleString()
                              : new Date(cred.created_at).toLocaleString()}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        {/* Panel 3: Events, Queue & Delivery Logs */}
        <div
          role="tabpanel"
          aria-labelledby="nc-tab-telemetry"
          hidden={activeTab !== 'telemetry'}
        >
          <div className="p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#111C16]">
                  Event Stream, Background Job Queue &amp; Delivery Logs
                </h2>
                <p className="text-xs text-[#526058]">
                  Idempotent event ledger, retryable outbound delivery queue, and SSRF-guarded HTTP delivery telemetry.
                </p>
              </div>
              <button
                type="button"
                onClick={handleProcessJobs}
                disabled={processingQueue}
                className="px-3.5 py-2 rounded-xl bg-[#142E22] hover:bg-[#0E2218] text-white text-xs font-semibold flex items-center gap-1.5 self-start cursor-pointer disabled:opacity-60"
              >
                {processingQueue ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                Process Queue Now
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Recent Events */}
              <div className="border border-[#E5EAE7] rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-[#F7F9F8] border-b border-[#E5EAE7] text-xs font-bold text-[#111C16]">
                  Recent Normalized Events ({events.length})
                </div>
                <div className="divide-y divide-[#E5EAE7] max-h-72 overflow-y-auto">
                  {events.length === 0 ? (
                    <p className="p-4 text-xs text-[#526058]">No integration events recorded.</p>
                  ) : (
                    events.map((evt) => (
                      <div key={evt.id} className="p-3 text-xs flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-[#111C16] truncate">
                            {evt.event_type}
                          </p>
                          <p className="text-[11px] font-mono text-[#526058] truncate">
                            {evt.provider} • {evt.idempotency_key}
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#EBF7D8] text-[#142E22] shrink-0">
                          {evt.status}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Background Jobs */}
              <div className="border border-[#E5EAE7] rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-[#F7F9F8] border-b border-[#E5EAE7] text-xs font-bold text-[#111C16]">
                  Background Job Queue ({jobs.length})
                </div>
                <div className="divide-y divide-[#E5EAE7] max-h-72 overflow-y-auto">
                  {jobs.length === 0 ? (
                    <p className="p-4 text-xs text-[#526058]">No background jobs queued.</p>
                  ) : (
                    jobs.map((job) => (
                      <div key={job.id} className="p-3 text-xs flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-[#111C16]">{job.job_type}</p>
                          <p className="text-[11px] text-[#526058]">
                            Attempts: {job.attempts}/{job.max_attempts}
                            {job.last_error ? ` • ${job.last_error}` : ''}
                          </p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                            job.status === 'completed'
                              ? 'bg-[#DCFCE7] text-[#166534]'
                              : job.status === 'dead_letter' || job.status === 'failed'
                              ? 'bg-[#FEE2E2] text-[#991B1B]'
                              : 'bg-[#FEF3C7] text-[#92400E]'
                          }`}
                        >
                          {job.status}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Delivery Logs */}
            <div className="overflow-x-auto border border-[#E5EAE7] rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#F7F9F8] text-[#526058] border-b border-[#E5EAE7]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Direction</th>
                    <th className="py-2.5 px-4 font-semibold">Target</th>
                    <th className="py-2.5 px-4 font-semibold">HTTP</th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                    <th className="py-2.5 px-4 font-semibold">Latency</th>
                    <th className="py-2.5 px-4 font-semibold">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAE7]">
                  {deliveryLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 px-4 text-center text-[#526058]">
                        No delivery logs recorded yet.
                      </td>
                    </tr>
                  ) : (
                    deliveryLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-[#F7F9F8]">
                        <td className="py-2.5 px-4 font-mono">{log.direction}</td>
                        <td className="py-2.5 px-4 font-mono text-[11px] max-w-xs truncate">
                          {log.target_url || '-'}
                        </td>
                        <td className="py-2.5 px-4 font-mono">{log.http_status ?? '-'}</td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              log.status === 'success'
                                ? 'bg-[#DCFCE7] text-[#166534]'
                                : 'bg-[#FEE2E2] text-[#991B1B]'
                            }`}
                          >
                            {log.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-4">
                          {log.latency_ms != null ? `${log.latency_ms}ms` : '-'}
                        </td>
                        <td className="py-2.5 px-4 text-[#526058]">
                          {new Date(log.created_at).toLocaleString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Panel 4: Existing Provider Bridges */}
        <div
          role="tabpanel"
          aria-labelledby="nc-tab-legacy"
          hidden={activeTab !== 'legacy'}
        >
          <div className="p-6">{legacyBridgesContent}</div>
        </div>
      </div>

      {/* Create Connection Modal */}
      {showCreateConn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="nc-new-conn-title"
            className="bg-white rounded-2xl border border-[#E5EAE7] w-full max-w-md shadow-xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[#E5EAE7] flex items-center justify-between">
              <h2 id="nc-new-conn-title" className="text-base font-bold text-[#111C16]">
                Register New Connection
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateConn(false)}
                className="p-1.5 rounded-lg text-[#526058] hover:bg-[#F2F5F3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateConnection} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#111C16] mb-1">
                  Provider Adapter
                </label>
                <select
                  value={connProvider}
                  onChange={(e) => setConnProvider(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#D3DCD6] bg-white text-[#111C16] focus:outline-hidden focus:ring-2 focus:ring-[#142E22]"
                >
                  <option value="website_sdk">Universal Website SDK (Phase 1 Ready)</option>
                  <option value="meta_social">Facebook Pages &amp; Instagram (Phase 2 Ready)</option>
                  <option value="generic_webhook">Universal HMAC Webhook</option>
                  <option value="mautic">Mautic Marketing Bridge</option>
                  <option value="resend">Resend Email Bridge</option>
                  <option value="n8n">n8n Workflow Engine</option>
                  <option value="slack">Slack Alerts</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111C16] mb-1">
                  Connection Name
                </label>
                <input
                  type="text"
                  required
                  value={connName}
                  onChange={(e) => setConnName(e.target.value)}
                  placeholder="e.g. Azraq Main Booking Site"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#D3DCD6] text-[#111C16] focus:outline-hidden focus:ring-2 focus:ring-[#142E22]"
                />
              </div>
              {(connProvider === 'website_sdk' || connProvider === 'meta_social') && (
                <div>
                  <label className="block text-xs font-semibold text-[#111C16] mb-1">
                    {connProvider === 'website_sdk'
                      ? 'Website Domain (e.g. https://example.com)'
                      : 'Business / Account External ID (Optional)'}
                  </label>
                  <input
                    type="text"
                    required={connProvider === 'website_sdk'}
                    value={connDomainOrId}
                    onChange={(e) => setConnDomainOrId(e.target.value)}
                    placeholder={
                      connProvider === 'website_sdk'
                        ? 'https://booking.azraqtrips.com'
                        : 'meta_business_01'
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#D3DCD6] text-[#111C16] font-mono focus:outline-hidden focus:ring-2 focus:ring-[#142E22]"
                  />
                </div>
              )}
              {connProvider === 'generic_webhook' && (
                <div>
                  <label className="block text-xs font-semibold text-[#111C16] mb-1">
                    Outbound Webhook Destination URL (Optional)
                  </label>
                  <input
                    type="url"
                    value={connOutboundUrl}
                    onChange={(e) => setConnOutboundUrl(e.target.value)}
                    placeholder="https://hooks.example.com/nexus"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#D3DCD6] text-[#111C16] font-mono focus:outline-hidden focus:ring-2 focus:ring-[#142E22]"
                  />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateConn(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#526058] rounded-xl hover:bg-[#F2F5F3] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingConn}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#142E22] hover:bg-[#0E2218] rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {submittingConn ? 'Creating...' : 'Create Connection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Attach Resource Modal */}
      {resourceConnTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="nc-attach-resource-title"
            className="bg-white rounded-2xl border border-[#E5EAE7] w-full max-w-md shadow-xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[#E5EAE7] flex items-center justify-between">
              <h2 id="nc-attach-resource-title" className="text-base font-bold text-[#111C16]">
                Attach Resource to {resourceConnTarget.name}
              </h2>
              <button
                type="button"
                onClick={() => setResourceConnTarget(null)}
                className="p-1.5 rounded-lg text-[#526058] hover:bg-[#F2F5F3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRegisterResource} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#111C16] mb-1">
                  Resource Type
                </label>
                <select
                  value={resourceType}
                  onChange={(e) => setResourceType(e.target.value as NexusResourceType)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#D3DCD6] bg-white text-[#111C16]"
                >
                  <option value="website">Website</option>
                  <option value="facebook_page">Facebook Page</option>
                  <option value="instagram_account">Instagram Account</option>
                  <option value="webhook">Webhook</option>
                  <option value="external_api">External API</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111C16] mb-1">
                  Resource Name
                </label>
                <input
                  type="text"
                  required
                  value={resourceName}
                  onChange={(e) => setResourceName(e.target.value)}
                  placeholder="e.g. Azraq Facebook Official"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#D3DCD6] text-[#111C16]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111C16] mb-1">
                  External ID / Domain
                </label>
                <input
                  type="text"
                  required
                  value={resourceExternalId}
                  onChange={(e) => setResourceExternalId(e.target.value)}
                  placeholder="e.g. page_123456 or shop.example.com"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#D3DCD6] text-[#111C16] font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111C16] mb-1">
                  Display Identifier / Handle (Optional)
                </label>
                <input
                  type="text"
                  value={resourceIdentifier}
                  onChange={(e) => setResourceIdentifier(e.target.value)}
                  placeholder="e.g. @azraq.official"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#D3DCD6] text-[#111C16] font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResourceConnTarget(null)}
                  className="px-4 py-2 text-xs font-semibold text-[#526058] rounded-xl hover:bg-[#F2F5F3] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingResource}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#142E22] hover:bg-[#0E2218] rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {submittingResource ? 'Attaching...' : 'Attach Resource'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Webhook Modal */}
      {showCreateWebhook && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="nc-create-webhook-title"
            className="bg-white rounded-2xl border border-[#E5EAE7] w-full max-w-md shadow-xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[#E5EAE7] flex items-center justify-between">
              <h2 id="nc-create-webhook-title" className="text-base font-bold text-[#111C16]">
                Create Inbound HMAC Webhook
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateWebhook(false)}
                className="p-1.5 rounded-lg text-[#526058] hover:bg-[#F2F5F3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateWebhook} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#111C16] mb-1">
                  Endpoint Name
                </label>
                <input
                  type="text"
                  required
                  value={webhookName}
                  onChange={(e) => setWebhookName(e.target.value)}
                  placeholder="e.g. Landing Page Lead Hook"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#D3DCD6] text-[#111C16]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111C16] mb-1">
                  Custom URL Slug (Optional)
                </label>
                <input
                  type="text"
                  value={webhookSlug}
                  onChange={(e) => setWebhookSlug(e.target.value)}
                  placeholder="landing-leads-v1"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#D3DCD6] text-[#111C16] font-mono"
                />
              </div>
              {connections.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-[#111C16] mb-1">
                    Link to Connection (Optional)
                  </label>
                  <select
                    value={webhookConnId}
                    onChange={(e) => setWebhookConnId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#D3DCD6] bg-white text-[#111C16]"
                  >
                    <option value="">Standalone workspace webhook</option>
                    {connections.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.provider})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateWebhook(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#526058] rounded-xl hover:bg-[#F2F5F3] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingWebhook}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#142E22] hover:bg-[#0E2218] rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {submittingWebhook ? 'Creating...' : 'Create Endpoint'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Phase 1 Website SDK Install & Test Modal */}
      {sdkModalConn && (() => {
        const originBase =
          typeof window !== 'undefined' ? window.location.origin : 'https://digi.virtualtutor.com';
        const connRes = resources.find(
          (r) => r.connection_id === sdkModalConn.id && r.resource_type === 'website'
        );
        const snippets = buildWebsiteSdkInstallSnippets({
          baseUrl: originBase,
          apiKeyPlaceholder: sdkTestApiKey.trim() || 'YOUR_NC_LIVE_API_KEY',
          resourceId: connRes?.id || null,
        });

        const handleSendTestVisaEvent = async () => {
          const trimmedKey = sdkTestApiKey.trim();
          if (!trimmedKey) {
            setSdkTestFeedback('Paste an nc_live_* API key for this connection to run a live test.');
            return;
          }
          setSendingTestSdk(true);
          setSdkTestFeedback(null);
          try {
            const resp = await fetch('/api/integrations/sdk/collect', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-api-key': trimmedKey,
              },
              body: JSON.stringify({
                event_type: 'visa.request',
                event_id: `sdk_test_${Date.now()}`,
                name: 'SDK Test Traveller',
                email: `sdk-test-${Date.now()}@example.com`,
                phone: '+8801711000000',
                country: 'Malaysia',
                visa_category: 'tourist',
                requirements: 'Verification test visa request from Integration Center',
                page_url: connRes?.identifier || sdkModalConn.config?.domain || originBase,
              }),
            });
            const json = await resp.json().catch(() => ({}));
            if (resp.ok && json.success) {
              setSdkTestFeedback(
                `Captured! Event ${json.eventId || ''} synced to CRM, Enquiries, and Dashboard Notifications.`
              );
              await loadData();
            } else {
              setSdkTestFeedback(json.error || `Request failed with HTTP ${resp.status}`);
            }
          } catch (err: any) {
            setSdkTestFeedback(err?.message || 'Failed to reach /api/integrations/sdk/collect.');
          } finally {
            setSendingTestSdk(false);
          }
        };

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="nc-sdk-modal-title"
              className="bg-white rounded-2xl border border-[#E5EAE7] w-full max-w-2xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
            >
              <div className="px-6 py-4 border-b border-[#E5EAE7] flex items-center justify-between">
                <div>
                  <h2 id="nc-sdk-modal-title" className="text-base font-bold text-[#111C16]">
                    Install Universal Website SDK — {sdkModalConn.name}
                  </h2>
                  <p className="text-xs text-[#526058]">
                    Allowlisted domain: {connRes?.identifier || sdkModalConn.config?.domain || 'Configured website'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSdkModalConn(null)}
                  className="p-1.5 rounded-lg text-[#526058] hover:bg-[#F2F5F3] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-5 overflow-y-auto text-xs">
                <div>
                  <label className="block font-semibold text-[#111C16] mb-1">
                    1. Paste your <code className="font-mono">nc_live_...</code> API Key (optional, populates snippet &amp; live test)
                  </label>
                  <input
                    type="text"
                    value={sdkTestApiKey}
                    onChange={(e) => setSdkTestApiKey(e.target.value)}
                    placeholder="nc_live_..."
                    className="w-full px-3 py-2 rounded-xl border border-[#D3DCD6] font-mono text-[#111C16] focus:outline-hidden focus:ring-2 focus:ring-[#142E22]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-semibold text-[#111C16]">
                      2. Paste this <code className="font-mono">&lt;script&gt;</code> into your website&apos;s <code className="font-mono">&lt;head&gt;</code> or before <code className="font-mono">&lt;/body&gt;</code>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(snippets.scriptTag, 'SDK <script> tag')}
                      className="px-2.5 py-1 rounded-lg bg-[#EBF7D8] hover:bg-[#DCF3BC] text-[#142E22] font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      Copy Snippet
                    </button>
                  </div>
                  <pre className="p-3.5 rounded-xl bg-[#111C16] text-[#EBF7D8] font-mono text-[11px] overflow-x-auto leading-relaxed">
                    {snippets.scriptTag}
                  </pre>
                  <p className="text-[11px] text-[#526058] mt-1.5">
                    Auto-captures HTML form submissions (detecting visa requests, enquiries, and leads) while skipping passwords &amp; card fields.
                  </p>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-semibold text-[#111C16]">
                      3. Or trigger directly from React / Next.js / Custom JS Visa Forms
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(snippets.visaJsExample, 'Visa JS call')}
                      className="px-2.5 py-1 rounded-lg bg-[#F2F5F3] hover:bg-[#E5EAE7] text-[#111C16] font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      Copy JS
                    </button>
                  </div>
                  <pre className="p-3.5 rounded-xl bg-[#F7F9F8] border border-[#E5EAE7] text-[#111C16] font-mono text-[11px] overflow-x-auto leading-relaxed">
                    {snippets.visaJsExample}
                  </pre>
                </div>

                <div className="pt-2 border-t border-[#E5EAE7] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-[11px] text-[#526058]">
                    Endpoint: <code className="font-mono text-[#142E22]">{snippets.collectUrl}</code>
                  </div>
                  <button
                    type="button"
                    onClick={handleSendTestVisaEvent}
                    disabled={sendingTestSdk}
                    className="px-3.5 py-2 rounded-xl bg-[#142E22] hover:bg-[#0E2218] text-white font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 self-start"
                  >
                    {sendingTestSdk ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    Send Test Visa Request
                  </button>
                </div>

                {sdkTestFeedback && (
                  <div className="p-3 rounded-xl bg-[#EBF7D8] border border-[#9AE635] text-[#142E22] text-xs">
                    {sdkTestFeedback}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
