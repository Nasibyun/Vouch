import { useRef } from 'react'
import { useMutation, useQuery, useQueryClient, type Query } from '@tanstack/react-query'
import { api, ApiError, ApiContractError } from './client'
import type { Fixture, RunDetail, RunStatus } from './types'
import { useWorkspace } from '../workspace-context'
import { generateWorkspaceId as newUuid } from '../workspace'

export const POLL_INTERVAL_MS = 900
export const RECONNECT_INTERVAL_MS = 2000

export function isActiveStatus(status: RunStatus | null | undefined): boolean {
  return status === 'queued' || status === 'running'
}

/** Never retry contract violations or 4xx responses; retry transient failures a few times. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiContractError) return false
  if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 429) return false
  return failureCount < 3
}

export const queryKeys = {
  health: ['health'] as const,
  fixtures: ['fixtures'] as const,
  dashboard: (ws: string) => ['ws', ws, 'dashboard'] as const,
  vendors: (ws: string) => ['ws', ws, 'vendors'] as const,
  purchaseOrders: (ws: string) => ['ws', ws, 'purchase-orders'] as const,
  purchaseOrder: (ws: string, id: string) => ['ws', ws, 'purchase-orders', id] as const,
  runs: (ws: string) => ['ws', ws, 'runs'] as const,
  run: (ws: string, id: string) => ['ws', ws, 'run', id] as const,
  runDocument: (ws: string, id: string) => ['ws', ws, 'run-document', id] as const,
}

export function useHealth() {
  return useQuery({
    queryKey: queryKeys.health,
    queryFn: ({ signal }) => api.health(signal),
    refetchInterval: 30_000,
    retry: 1,
  })
}

export function useFixtures() {
  return useQuery({ queryKey: queryKeys.fixtures, queryFn: ({ signal }) => api.fixtures(signal), staleTime: 60_000 })
}

export function useDashboard() {
  const { workspaceId } = useWorkspace()
  return useQuery({
    queryKey: queryKeys.dashboard(workspaceId),
    queryFn: ({ signal }) => api.dashboard(signal),
    // While runs are active, keep counters fresh.
    refetchInterval: (q) => ((q.state.data?.active_count ?? 0) > 0 ? 2000 : 15_000),
  })
}

export function useVendors() {
  const { workspaceId } = useWorkspace()
  return useQuery({ queryKey: queryKeys.vendors(workspaceId), queryFn: ({ signal }) => api.vendors(signal) })
}

export function usePurchaseOrders() {
  const { workspaceId } = useWorkspace()
  return useQuery({
    queryKey: queryKeys.purchaseOrders(workspaceId),
    queryFn: ({ signal }) => api.purchaseOrders(signal),
  })
}

export function usePurchaseOrder(id: string) {
  const { workspaceId } = useWorkspace()
  return useQuery({
    queryKey: queryKeys.purchaseOrder(workspaceId, id),
    queryFn: ({ signal }) => api.purchaseOrder(id, signal),
  })
}

export function useRuns() {
  const { workspaceId } = useWorkspace()
  return useQuery({
    queryKey: queryKeys.runs(workspaceId),
    queryFn: ({ signal }) => api.runs(signal),
    refetchInterval: (q) => (q.state.data?.some((r) => isActiveStatus(r.status)) ? 2000 : false),
  })
}

/** Interval for run-detail polling: poll while active, slow down while reconnecting, stop when terminal. */
export function runPollInterval(query: Query<RunDetail, Error, RunDetail, readonly unknown[]>): number | false {
  const data = query.state.data
  if (data && !isActiveStatus(data.status)) return false
  if (query.state.status === 'error') {
    const err = query.state.error
    if (err instanceof ApiContractError) return false
    if (err instanceof ApiError && err.status === 404) return false
    return RECONNECT_INTERVAL_MS
  }
  return POLL_INTERVAL_MS
}

export function useRun(id: string) {
  const { workspaceId } = useWorkspace()
  const qc = useQueryClient()
  return useQuery({
    queryKey: queryKeys.run(workspaceId, id),
    queryFn: async ({ signal }) => {
      const prev = qc.getQueryData<RunDetail>(queryKeys.run(workspaceId, id))
      const next = await api.run(id, signal)
      if (prev && isActiveStatus(prev.status) && !isActiveStatus(next.status)) {
        // Run finished: derived workspace data has changed.
        void qc.invalidateQueries({
          queryKey: ['ws', workspaceId],
          predicate: (q) => q.queryKey[2] !== 'run' && q.queryKey[2] !== 'run-document',
        })
      }
      return next
    },
    refetchInterval: runPollInterval,
    refetchIntervalInBackground: true,
    retry: (count, err) => shouldRetry(count, err) && count < 2,
    retryDelay: 750,
  })
}

/** Fetches the uploaded PDF with the workspace header. */
export function useRunDocument(id: string, enabled = true) {
  const { workspaceId } = useWorkspace()
  return useQuery({
    queryKey: queryKeys.runDocument(workspaceId, id),
    queryFn: ({ signal }) => api.runDocument(id, signal),
    enabled,
    staleTime: Infinity,
    gcTime: 60_000,
  })
}

/**
 * Guards against accidental duplicate submissions (double clicks, clicks during navigation).
 * Repeat calls share the first promise. The lock is released only on failure, so an explicit
 * user retry is possible; after success the caller navigates away and the hook unmounts.
 */
function useSingleFlight<A, R>(fn: (arg: A) => Promise<R>): (arg: A) => Promise<R> {
  const inFlight = useRef<Promise<R> | null>(null)
  return (arg: A) => {
    if (inFlight.current) return inFlight.current
    const p = fn(arg).catch((e: unknown) => {
      inFlight.current = null
      throw e
    })
    inFlight.current = p
    return p
  }
}

export function useSubmitRun() {
  const { workspaceId } = useWorkspace()
  const qc = useQueryClient()
  const submit = useSingleFlight(({ file, idempotencyKey }: { file: File; idempotencyKey: string }) =>
    api.submitRun(file, idempotencyKey),
  )
  return useMutation({
    mutationFn: submit,
    retry: false,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.runs(workspaceId) })
      void qc.invalidateQueries({ queryKey: queryKeys.dashboard(workspaceId) })
    },
  })
}

/** Fetches the fixture's real PDF bytes and submits them through the normal upload endpoint. */
export function useProcessFixture() {
  const submit = useSubmitRun()
  const run = useSingleFlight(async (fixture: Fixture) => {
    const file = await api.fixtureFile(fixture)
    return submit.mutateAsync({ file, idempotencyKey: newUuid() })
  })
  const mutation = useMutation({
    mutationFn: run,
    retry: false,
  })
  return mutation
}
