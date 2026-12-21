'use client';
import { useActiveWorkspaceId } from '@/components/dashboard/ActiveWorkspace';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AutomationWorkflow,
  WorkflowExecution,
} from '@/lib/types/crm';
import {
  getWorkflows,
  createWorkflow,
  publishWorkflow,
  pauseWorkflow,
  deleteWorkflow,
  testRunWorkflowGraph,
  getWorkflowExecutions,
  retryExecution,
  pauseExecutionRun,
  resumeExecutionRun,
  cancelExecutionRun,
  deployAzraqErpWorkflows,
} from '@/lib/actions/automations';
import { ExecutionDetailDrawer } from '@/components/automations/ExecutionDetailDrawer';
import { EmptyState } from '@/components/crm/EmptyState';
import {
  GitFork,
  Plus,
  Play,
  Trash2,
  Edit2,
  CheckCircle2,
  History,
  RefreshCw,
  Loader2,
  AlertTriangle,
  Clock,
  ArrowRight,
  Pause,
  Layers,
  ChevronRight,
  Filter,
  CheckCircle,
  XCircle,
  RotateCw,
  Zap,
  Sparkles,
  Ban,
} from 'lucide-react';

export default function AutomationsPage() {
  const router = useRouter();
  const [workflows, setWorkflows] = useState<AutomationWorkflow[]>([]);
  const [executions, setExecutions] = useState<WorkflowExecution[]>([]);
  const workspaceId = useActiveWorkspaceId();

  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'workflows' | 'executions' | 'failures'>('workflows');

  // Filters for executions
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [workflowFilter, setWorkflowFilter] = useState<string>('all');

  // Action feedback & modals
  const [creating, setCreating] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [actioningExecId, setActioningExecId] = useState<string | null>(null);
  const [runFeedback, setRunFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [selectedExecutionId, setSelectedExecutionId] = useState<string | null>(null);
  const [isDetailDrawerOpen, setIsDetailDrawerOpen] = useState(false);

  const fetchData = async (wsId: string) => {
    setLoading(true);
    try {
      const [wfData, execData] = await Promise.all([
        getWorkflows(wsId),
        getWorkflowExecutions(wsId, { limit: 100 }),
      ]);
      setWorkflows(wfData);
      setExecutions(execData);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData(workspaceId);
  }, [workspaceId]);

  const showFeedback = (type: 'success' | 'error', text: string) => {
    setRunFeedback({ type, text });
    setTimeout(() => setRunFeedback(null), 6000);
  };

  const handleCreateWorkflow = async () => {
    setCreating(true);
    try {
      const res = await createWorkflow(workspaceId, {
        name: 'New Azraq Automation Workflow',
        description: 'Automated travel, visa, CRM, or finance workflow',
        trigger_type: 'enquiry_received',
      });
      if (res.success && res.workflow) {
        router.push(`/automations/${res.workflow.id}`);
      } else {
        showFeedback('error', res.error || 'Failed to create workflow');
      }
    } catch (err: any) {
      showFeedback('error', err.message || 'Creation error');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (wf: AutomationWorkflow) => {
    try {
      if (wf.status === 'active' || wf.is_active) {
        const res = await pauseWorkflow(workspaceId, wf.id);
        if (res.success) {
          setWorkflows((prev) =>
            prev.map((item) =>
              item.id === wf.id ? { ...item, status: 'paused', is_active: false } : item
            )
          );
          showFeedback('success', `Paused "${wf.name}".`);
        } else {
          showFeedback('error', res.error || 'Failed to pause workflow');
        }
      } else {
        const res = await publishWorkflow(workspaceId, wf.id);
        if (res.success) {
          setWorkflows((prev) =>
            prev.map((item) =>
              item.id === wf.id ? { ...item, status: 'active', is_active: true } : item
            )
          );
          showFeedback('success', `Activated "${wf.name}".`);
        } else {
          showFeedback(
            'error',
            res.error || 'Validation failed. Open canvas to review node configuration.'
          );
        }
      }
    } catch (err: any) {
      showFeedback('error', err.message || 'Toggle error');
    }
  };

  const handleTestRun = async (wf: AutomationWorkflow) => {
    setRunningId(wf.id);
    setRunFeedback(null);
    try {
      const res = await testRunWorkflowGraph(workspaceId, wf.id);
      if (res.success && res.result) {
        showFeedback(
          'success',
          `[SAFE DRY-RUN] Workflow "${wf.name}" completed ${res.result.nodeExecutions.length} steps in ${res.result.durationMs}ms with no production mutations.`
        );
        await fetchData(workspaceId);
      } else {
        showFeedback('error', res.result?.error || 'Dry-run test encountered an issue');
      }
    } catch (err: any) {
      showFeedback('error', err.message || 'Execution error');
    } finally {
      setRunningId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this workflow and all its graph configuration?')) return;
    const res = await deleteWorkflow(workspaceId, id);
    if (res.success) {
      setWorkflows((prev) => prev.filter((w) => w.id !== id));
      showFeedback('success', 'Workflow deleted.');
    } else {
      showFeedback('error', res.error || 'Permission denied or delete error');
    }
  };

  const handleRetryExecution = async (execId: string) => {
    setActioningExecId(execId);
    try {
      const res = await retryExecution(workspaceId, execId);
      if (res.success) {
        showFeedback('success', `Checkpoint retry completed (status: ${res.status || 'succeeded'}).`);
      } else {
        showFeedback('error', res.error || 'Retry failed');
      }
      await fetchData(workspaceId);
    } finally {
      setActioningExecId(null);
    }
  };

  const handlePauseExecution = async (execId: string) => {
    setActioningExecId(execId);
    try {
      const res = await pauseExecutionRun(workspaceId, execId);
      if (res.success) showFeedback('success', 'Execution paused cleanly.');
      else showFeedback('error', res.error || 'Pause failed');
      await fetchData(workspaceId);
    } finally {
      setActioningExecId(null);
    }
  };

  const handleResumeExecution = async (execId: string) => {
    setActioningExecId(execId);
    try {
      const res = await resumeExecutionRun(workspaceId, execId);
      if (res.success) showFeedback('success', `Execution resumed (status: ${res.status}).`);
      else showFeedback('error', res.error || 'Resume failed');
      await fetchData(workspaceId);
    } finally {
      setActioningExecId(null);
    }
  };

  const handleCancelExecution = async (execId: string) => {
    setActioningExecId(execId);
    try {
      const res = await cancelExecutionRun(workspaceId, execId);
      if (res.success) showFeedback('success', 'Execution cancelled.');
      else showFeedback('error', res.error || 'Cancel failed');
      await fetchData(workspaceId);
    } finally {
      setActioningExecId(null);
    }
  };

  const handleInspectExecution = (execId: string) => {
    setSelectedExecutionId(execId);
    setIsDetailDrawerOpen(true);
  };

  const filteredExecutions = executions.filter((exec) => {
    if (statusFilter !== 'all' && exec.status !== statusFilter) return false;
    if (workflowFilter !== 'all' && exec.workflow_id !== workflowFilter) return false;
    return true;
  });

  const attentionExecutions = executions.filter((e) =>
    ['failed', 'waiting', 'paused'].includes(e.status)
  );
  const failedRunsCount = executions.filter((e) => e.status === 'failed').length;
  const activeWorkflowsCount = workflows.filter((w) => w.is_active || w.status === 'active').length;
  const totalRuns = executions.length;
  const succeededRuns = executions.filter((e) => e.status === 'succeeded').length;
  const successRate = totalRuns > 0 ? Math.round((succeededRuns / totalRuns) * 100) : 100;

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      <Link href="/automations/chat" className="flex items-center justify-between gap-4 rounded-2xl bg-[#123f36] p-5 text-white">
        <div><strong className="text-lg text-white">Azraq Chat</strong>
          <p className="text-sm text-emerald-100">Customer inbox, team handoff and automated replies</p></div>
        <span className="rounded-xl bg-[#d1f4af] px-4 py-2 text-sm font-semibold text-[#123f36]">Open inbox →</span>
      </Link>
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-[#EBF7D8] text-[#2E5A14] border border-[#E5EAE7] flex items-center gap-1">
              <Zap className="w-3 h-3" />
              Azraq Workflow Engine
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-[#111C16] dark:text-white">
              Workflow Automation &amp; Recovery
            </h1>
          </div>
          <p className="text-sm text-[#526058] dark:text-slate-400 mt-1">
            Durable event, delay/resume, and Asia/Dhaka scheduled pipelines with checkpoint retries and idempotent delivery.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => fetchData(workspaceId)}
            className="p-2 text-[#526058] hover:text-[#111C16] rounded-xl hover:bg-[#EBF7D8] border border-slate-200 transition cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4" />
          </button>

          <button
            onClick={async () => {
              setLoading(true);
              const res = await deployAzraqErpWorkflows(workspaceId);
              await fetchData(workspaceId);
              if (res.success) {
                showFeedback(
                  'success',
                  `Seeded ${res.seededCount} Azraq Trips ERP workflows (inactive drafts ready for review & publishing).`
                );
              } else {
                showFeedback('error', res.error || 'Unable to deploy ERP workflows');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-[#EBF7D8] border border-[#E5EAE7] text-[#2E5A14] text-xs font-semibold rounded-xl shadow-xs transition cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#2E5A14]" />
            <span>Deploy 12 Azraq ERP Workflows</span>
          </button>

          <button
            onClick={handleCreateWorkflow}
            disabled={creating}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#142E22] hover:bg-[#1C3D2D] disabled:opacity-50 text-white text-sm font-semibold rounded-xl shadow-sm transition cursor-pointer"
          >
            {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            Build Visual Workflow
          </button>
        </div>
      </div>

      {runFeedback && (
        <div
          className={`p-4 rounded-2xl border flex items-center gap-2 text-sm animate-in fade-in ${
            runFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          {runFeedback.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 shrink-0" />
          )}
          <span>{runFeedback.text}</span>
        </div>
      )}

      {/* Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="p-5 glass-panel rounded-2xl shadow-xs">
          <span className="text-xs font-bold uppercase tracking-wider text-[#526058]">
            Active Workflows
          </span>
          <p className="text-2xl font-black text-[#2E5A14] mt-2">
            {activeWorkflowsCount}{' '}
            <span className="text-sm font-normal text-[#526058]">/ {workflows.length}</span>
          </p>
          <span className="text-xs text-[#526058]">Live triggers enabled</span>
        </div>

        <div className="p-5 glass-panel rounded-2xl shadow-xs">
          <span className="text-xs font-bold uppercase tracking-wider text-[#526058]">
            Total Executions
          </span>
          <p className="text-2xl font-black text-[#111C16] dark:text-white mt-2">{totalRuns}</p>
          <span className="text-xs text-[#526058]">Idempotent durable runs</span>
        </div>

        <div className="p-5 glass-panel rounded-2xl shadow-xs">
          <span className="text-xs font-bold uppercase tracking-wider text-[#526058]">
            Success Rate
          </span>
          <p className="text-2xl font-black text-emerald-600 mt-2">{successRate}%</p>
          <span className="text-xs text-[#526058]">{succeededRuns} succeeded</span>
        </div>

        <div className="p-5 glass-panel rounded-2xl shadow-xs">
          <span className="text-xs font-bold uppercase tracking-wider text-[#526058]">
            Failures &amp; Queued
          </span>
          <p className={`text-2xl font-black mt-2 ${failedRunsCount > 0 ? 'text-rose-600' : 'text-slate-700'}`}>
            {failedRunsCount}
          </p>
          <span className="text-xs text-[#526058]">
            {attentionExecutions.length} waiting / paused / failed
          </span>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setActiveTab('workflows')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition cursor-pointer ${
            activeTab === 'workflows'
              ? 'bg-[#142E22] text-white shadow-sm'
              : 'text-[#526058] hover:text-[#111C16] hover:bg-[#EBF7D8]'
          }`}
        >
          <GitFork className="w-3.5 h-3.5" />
          Workflow Pipelines ({workflows.length})
        </button>
        <button
          onClick={() => setActiveTab('executions')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition cursor-pointer ${
            activeTab === 'executions'
              ? 'bg-[#142E22] text-white shadow-sm'
              : 'text-[#526058] hover:text-[#111C16] hover:bg-[#EBF7D8]'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          Execution History ({executions.length})
        </button>
        <button
          onClick={() => setActiveTab('failures')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition cursor-pointer ${
            activeTab === 'failures'
              ? 'bg-rose-600 text-white shadow-sm'
              : 'text-[#526058] hover:text-rose-700 hover:bg-rose-50'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          Failure &amp; Retry Center ({attentionExecutions.length})
        </button>
      </div>

      {/* Tab 1: Workflows Listing */}
      {activeTab === 'workflows' && (
        <>
          {loading ? (
            <div className="flex flex-col items-center justify-center p-12 glass-panel rounded-2xl">
              <Loader2 className="w-8 h-8 text-[#2E5A14] animate-spin mb-3" />
              <p className="text-sm text-[#526058]">Loading workflows...</p>
            </div>
          ) : workflows.length === 0 ? (
            <EmptyState
              icon={GitFork}
              title="No automation workflows configured"
              description="Deploy our 12 Azraq Trips business workflows or build a custom visual pipeline."
              actionLabel="Build Visual Workflow"
              onAction={handleCreateWorkflow}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {workflows.map((wf) => {
                const nodeCount = wf.nodes?.length || wf.steps?.length || 1;
                const edgeCount = wf.edges?.length || Math.max(0, nodeCount - 1);
                const isLive = wf.status === 'active' || wf.is_active;

                return (
                  <div
                    key={wf.id}
                    className="glass-panel rounded-2xl p-5 shadow-xs flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleToggleActive(wf)}
                            className={`px-2.5 py-0.5 text-xs font-semibold rounded-full border transition flex items-center gap-1.5 cursor-pointer ${
                              isLive
                                ? 'bg-[#EBF7D8] text-[#2E5A14] border-[#E5EAE7]'
                                : wf.status === 'draft'
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                            title={isLive ? 'Click to Pause' : 'Click to Publish'}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isLive
                                  ? 'bg-[#142E22]'
                                  : wf.status === 'draft'
                                  ? 'bg-amber-500'
                                  : 'bg-slate-400'
                              }`}
                            />
                            {isLive ? 'Active' : wf.status === 'draft' ? 'Draft' : 'Paused'}
                          </button>

                          <span className="text-[11px] font-mono text-[#526058] bg-slate-50 px-2 py-0.5 rounded-md border border-slate-200">
                            v{wf.version || 1}
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          <Link
                            href={`/automations/${wf.id}`}
                            className="p-1.5 text-[#526058] hover:text-[#142E22] hover:bg-[#EBF7D8] rounded-lg transition"
                            title="Open Visual Canvas"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </Link>
                          <button
                            onClick={() => handleDelete(wf.id)}
                            className="p-1.5 text-[#526058] hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <Link href={`/automations/${wf.id}`} className="group block">
                        <h3 className="text-base font-bold text-[#111C16] dark:text-white group-hover:text-[#142E22] transition flex items-center gap-1.5">
                          {wf.name}
                          <ArrowRight className="w-3.5 h-3.5 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition text-[#2E5A14]" />
                        </h3>
                      </Link>
                      {wf.description && (
                        <p className="text-xs text-[#526058] mt-1 line-clamp-2">{wf.description}</p>
                      )}

                      <div className="mt-4 p-3 bg-slate-50/80 border border-slate-200/80 rounded-xl space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-[#526058]">Trigger Type:</span>
                          <span className="font-semibold text-[#2E5A14] font-mono">
                            {wf.trigger_type || 'manual'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[#526058]">Canvas Graph:</span>
                          <span className="font-semibold text-[#111C16] flex items-center gap-1">
                            <Layers className="w-3 h-3 text-[#526058]" />
                            {nodeCount} {nodeCount === 1 ? 'node' : 'nodes'} • {edgeCount} connections
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-200/70 flex items-center justify-between">
                      <span className="text-xs text-[#526058]">
                        {wf.execution_count || 0} runs executed
                      </span>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleTestRun(wf)}
                          disabled={runningId === wf.id}
                          className="px-3 py-1.5 bg-[#EBF7D8] hover:bg-[#EBF7D8] text-[#2E5A14] border border-[#E5EAE7] rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                        >
                          {runningId === wf.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Play className="w-3.5 h-3.5" />
                          )}
                          Test Run
                        </button>

                        <Link
                          href={`/automations/${wf.id}`}
                          className="px-3 py-1.5 bg-[#142E22] hover:bg-[#1C3D2D] text-white rounded-xl text-xs font-semibold flex items-center gap-1 transition"
                        >
                          Open Canvas
                          <ChevronRight className="w-3 h-3" />
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Tab 2: Execution History */}
      {activeTab === 'executions' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 glass-panel rounded-2xl text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Filter className="w-3.5 h-3.5 text-[#526058] ml-1" />
              <span className="font-semibold text-[#111C16]">Status:</span>
              {['all', 'succeeded', 'failed', 'waiting', 'paused', 'running', 'cancelled'].map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-lg font-medium transition capitalize cursor-pointer ${
                    statusFilter === st
                      ? 'bg-[#142E22] text-white shadow-xs'
                      : 'text-[#526058] hover:bg-[#EBF7D8]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <span className="font-semibold text-[#111C16]">Workflow:</span>
              <select
                value={workflowFilter}
                onChange={(e) => setWorkflowFilter(e.target.value)}
                className="px-2.5 py-1 bg-white border border-slate-200 focus:border-[#142E22] rounded-lg text-[#111C16]"
              >
                <option value="all">All Workflows</option>
                {workflows.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="glass-panel-opaque rounded-2xl overflow-hidden shadow-xs">
            {filteredExecutions.length === 0 ? (
              <div className="p-12 text-center text-[#526058] text-sm">
                No execution runs found matching your filter criteria.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-[#111C16]">
                    <tr>
                      <th className="p-3.5">Execution Run</th>
                      <th className="p-3.5">Workflow</th>
                      <th className="p-3.5">Trigger</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5">Retries</th>
                      <th className="p-3.5">Duration</th>
                      <th className="p-3.5">Started</th>
                      <th className="p-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-[#111C16]">
                    {filteredExecutions.map((exec) => (
                      <tr
                        key={exec.id}
                        onClick={() => handleInspectExecution(exec.id)}
                        className="hover:bg-[#EBF7D8] cursor-pointer transition"
                      >
                        <td className="p-3.5 whitespace-nowrap font-mono text-[#2E5A14] font-semibold">
                          #{exec.id.slice(0, 8)}
                        </td>
                        <td className="p-3.5 font-semibold">
                          <span>{exec.workflow?.name || 'Workflow'}</span>
                          <span className="ml-1.5 text-[10px] text-[#526058] font-mono">
                            v{exec.workflow_version || 1}
                          </span>
                        </td>
                        <td className="p-3.5 font-mono text-[11px] text-[#526058]">
                          {exec.trigger_type}
                        </td>
                        <td className="p-3.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold flex items-center gap-1 w-fit ${
                              exec.status === 'succeeded'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : exec.status === 'failed'
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : exec.status === 'waiting' || exec.status === 'paused'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-[#EBF7D8] text-[#2E5A14] border border-[#E5EAE7]'
                            }`}
                          >
                            {exec.status === 'succeeded' && <CheckCircle className="w-3 h-3" />}
                            {exec.status === 'failed' && <XCircle className="w-3 h-3" />}
                            {(exec.status === 'waiting' || exec.status === 'paused') && (
                              <Clock className="w-3 h-3" />
                            )}
                            {exec.status === 'running' && <Loader2 className="w-3 h-3 animate-spin" />}
                            {exec.status}
                          </span>
                        </td>
                        <td className="p-3.5 font-mono text-[#526058]">
                          {exec.retry_count || 0} / {exec.max_retries ?? 3}
                        </td>
                        <td className="p-3.5 font-mono text-[#526058]">
                          {exec.duration_ms ? `${exec.duration_ms}ms` : '—'}
                        </td>
                        <td className="p-3.5 whitespace-nowrap text-[#526058] font-mono">
                          {new Date(exec.started_at).toLocaleString()}
                        </td>
                        <td className="p-3.5 text-right">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleInspectExecution(exec.id);
                            }}
                            className="px-2.5 py-1 bg-white hover:bg-[#EBF7D8] border border-slate-200 text-[#111C16] rounded-lg text-xs font-semibold transition cursor-pointer"
                          >
                            Inspect Trace
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Failure & Retry Dashboard */}
      {activeTab === 'failures' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-[#EBF7D8] border border-[#E5EAE7] text-xs text-[#111C16] flex items-center justify-between gap-4">
            <div>
              <p className="font-bold text-[#2E5A14]">Durable Checkpoint Recovery</p>
              <p className="text-[#526058] mt-0.5">
                Retries resume strictly from the failed checkpoint node. Previously completed emails, tasks, and receipts are skipped via action-level idempotency.
              </p>
            </div>
          </div>

          <div className="glass-panel-opaque rounded-2xl overflow-hidden shadow-xs">
            {attentionExecutions.length === 0 ? (
              <div className="p-12 text-center text-[#526058] text-sm">
                No failed, waiting, or paused workflow executions right now.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-[#111C16]">
                    <tr>
                      <th className="p-3.5">Run</th>
                      <th className="p-3.5">Workflow</th>
                      <th className="p-3.5">State</th>
                      <th className="p-3.5">Checkpoint / Error</th>
                      <th className="p-3.5">Next Resume / Retry</th>
                      <th className="p-3.5 text-right">Recovery Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {attentionExecutions.map((exec) => (
                      <tr key={exec.id} className="hover:bg-slate-50/60">
                        <td
                          onClick={() => handleInspectExecution(exec.id)}
                          className="p-3.5 font-mono font-bold text-[#2E5A14] cursor-pointer"
                        >
                          #{exec.id.slice(0, 8)}
                        </td>
                        <td className="p-3.5 font-semibold text-[#111C16]">
                          {exec.workflow?.name || 'Workflow'}
                          <div className="text-[11px] font-mono text-[#526058]">
                            {exec.trigger_type} • attempt {(exec.retry_count || 0) + 1}/{exec.max_retries ?? 3}
                          </div>
                        </td>
                        <td className="p-3.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                              exec.status === 'failed'
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}
                          >
                            {exec.status}
                          </span>
                        </td>
                        <td className="p-3.5 max-w-xs">
                          <div className="font-mono text-[11px] text-slate-600">
                            Node: {exec.checkpoint_node_id || 'start'}
                          </div>
                          {exec.error_message && (
                            <p className="text-[11px] text-rose-700 truncate" title={exec.error_message}>
                              {exec.error_message}
                            </p>
                          )}
                        </td>
                        <td className="p-3.5 font-mono text-[11px] text-[#526058]">
                          {exec.resume_at
                            ? new Date(exec.resume_at).toLocaleString()
                            : exec.next_retry_at
                            ? new Date(exec.next_retry_at).toLocaleString()
                            : 'Manual action'}
                        </td>
                        <td className="p-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {exec.status === 'failed' && (
                              <button
                                disabled={actioningExecId === exec.id}
                                onClick={() => handleRetryExecution(exec.id)}
                                className="px-2.5 py-1 bg-[#142E22] hover:bg-[#1C3D2D] text-white rounded-lg font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <RotateCw className="w-3 h-3" />
                                Retry Checkpoint
                              </button>
                            )}
                            {exec.status === 'waiting' && (
                              <>
                                <button
                                  disabled={actioningExecId === exec.id}
                                  onClick={() => handleResumeExecution(exec.id)}
                                  className="px-2.5 py-1 bg-[#142E22] hover:bg-[#1C3D2D] text-white rounded-lg font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Play className="w-3 h-3" />
                                  Resume Now
                                </button>
                                <button
                                  disabled={actioningExecId === exec.id}
                                  onClick={() => handlePauseExecution(exec.id)}
                                  className="px-2.5 py-1 bg-amber-50 text-amber-700 border border-amber-200 rounded-lg font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Pause className="w-3 h-3" />
                                  Pause
                                </button>
                              </>
                            )}
                            {exec.status === 'paused' && (
                              <button
                                disabled={actioningExecId === exec.id}
                                onClick={() => handleResumeExecution(exec.id)}
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Play className="w-3 h-3" />
                                Resume
                              </button>
                            )}
                            <button
                              disabled={actioningExecId === exec.id}
                              onClick={() => handleCancelExecution(exec.id)}
                              className="px-2 py-1 bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 rounded-lg font-semibold inline-flex items-center gap-1 cursor-pointer"
                              title="Cancel Execution"
                            >
                              <Ban className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Execution Detail Drawer */}
      <ExecutionDetailDrawer
        isOpen={isDetailDrawerOpen}
        onClose={() => setIsDetailDrawerOpen(false)}
        workspaceId={workspaceId}
        executionId={selectedExecutionId}
        onRetried={() => fetchData(workspaceId)}
      />
    </div>
  );
}
