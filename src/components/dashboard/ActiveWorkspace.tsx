'use client';

import { createContext, useContext, type ReactNode } from 'react';

const Workspace = createContext<string | null>(null);

export function ActiveWorkspace({ id, children }: { id: string; children: ReactNode }) {
  return <Workspace.Provider key={id} value={id}>{children}</Workspace.Provider>;
}

export function useActiveWorkspaceId() {
  const id = useContext(Workspace);
  if (!id) throw new Error('Select a workspace to continue.');
  return id;
}
