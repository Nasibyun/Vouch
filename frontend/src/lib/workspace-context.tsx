import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { getWorkspaceId, resetWorkspaceId } from './workspace'

interface WorkspaceContextValue {
  workspaceId: string
  startNewWorkspace: () => void
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [workspaceId, setWorkspaceId] = useState(() => getWorkspaceId())

  const startNewWorkspace = useCallback(() => {
    const next = resetWorkspaceId()
    // Drop cached workspace-scoped data; queries are keyed by workspace id anyway.
    qc.removeQueries({ queryKey: ['ws'] })
    setWorkspaceId(next)
  }, [qc])

  const value = useMemo(() => ({ workspaceId, startNewWorkspace }), [workspaceId, startNewWorkspace])
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext)
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider')
  return ctx
}
