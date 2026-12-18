'use client';

import React, { useState } from 'react';
import { Workspace } from '@/lib/types/crm';
import { Building2, ChevronDown, Plus, Check } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

interface WorkspaceSwitcherProps {
  workspaces: Workspace[];
  currentWorkspaceId?: string;
  compact?: boolean;
}

function persistWorkspace(id: string) {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('nexusmark_active_workspace', id);
      document.cookie = `nexusmark_active_workspace=${id}; path=/; max-age=31536000`;
    } catch {
      // storage unavailable
    }
  }
}

export function WorkspaceSwitcher({
  workspaces,
  currentWorkspaceId,
  compact = false,
}: WorkspaceSwitcherProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  // The server has already checked membership for this workspace.
  const selectedId = currentWorkspaceId;
  React.useEffect(() => {
    if (selectedId && selectedId !== 'ws-default') persistWorkspace(selectedId);
  }, [selectedId]);

  const activeWorkspace =
    workspaces.find((w) => w.id === selectedId) || workspaces[0];

  const handleSelect = (ws: Workspace) => {

    setIsOpen(false);
    persistWorkspace(ws.id);
    router.refresh();
  };

  return (
    <div className="relative w-full">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        title={activeWorkspace ? activeWorkspace.name : 'Select workspace'}
        className={`w-full flex items-center ${
          compact ? 'justify-center p-2' : 'justify-between px-2.5 py-2'
        } rounded-xl border border-white/12 bg-white/[0.06] hover:bg-white/[0.1] transition-colors text-left group cursor-pointer`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#374A81] border border-white/15 flex items-center justify-center text-[#C2CAFF] shrink-0 font-semibold text-xs uppercase">
            {activeWorkspace ? activeWorkspace.name.substring(0, 2) : <Building2 className="w-3.5 h-3.5" />}
          </div>
          {!compact && (
            <div className="min-w-0">
              <p className="text-sm font-medium text-white truncate">
                {activeWorkspace ? activeWorkspace.name : 'Select workspace'}
              </p>
              <p className="text-xs text-[#B5C3E7] truncate">
                {activeWorkspace ? activeWorkspace.slug : 'No workspace'}
              </p>
            </div>
          )}
        </div>
        {!compact && (
          <ChevronDown className="w-4 h-4 text-[#B5C3E7] group-hover:text-white shrink-0 transition-transform duration-150" />
        )}
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setIsOpen(false)} />
          <div className="absolute top-full left-0 min-w-56 right-0 mt-1.5 p-1.5 bg-[#17254A] border border-white/15 rounded-xl shadow-xl z-40">
            <div className="px-2.5 py-1.5 text-xs font-medium text-[#B5C3E7]">
              Workspaces ({workspaces.length})
            </div>

            <div className="max-h-48 overflow-y-auto space-y-0.5">
              {workspaces.map((ws) => (
                <button
                  key={ws.id}
                  type="button"
                  onClick={() => handleSelect(ws)}
                  className={`w-full flex items-center justify-between px-2.5 py-2 text-xs rounded-lg transition-colors cursor-pointer ${
                    ws.id === activeWorkspace?.id
                      ? 'bg-[#C2CAFF] text-[#172044] font-medium'
                      : 'text-[#E1E8FC] hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  <span className="truncate">{ws.name}</span>
                  {ws.id === activeWorkspace?.id && <Check className="w-3.5 h-3.5 shrink-0 text-[#172044]" />}
                </button>
              ))}
            </div>

            <div className="mt-1 pt-1 border-t border-white/10">
              <Link
                href="/workspaces/new"
                onClick={() => setIsOpen(false)}
                className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-[#C2CAFF] font-medium hover:bg-white/[0.08] rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create workspace</span>
              </Link>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
