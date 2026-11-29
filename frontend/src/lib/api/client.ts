import { getWorkspaceId } from '../workspace'
import {
  ApiContractError,
  decodeApiErrorBody,
  decodeDashboard,
  decodeFixture,
  decodeHealth,
  decodeItems,
  decodePurchaseOrder,
  decodeRunDetail,
  decodeRunSummary,
  decodeSubmitRun,
  decodeVendor,
} from './decode'
import type {
  Dashboard,
  Fixture,
  Health,
  PurchaseOrder,
  RunDetail,
  RunSummary,
  SubmitRunResponse,
  Vendor,
} from './types'

export { ApiContractError }

/** An error returned by the backend in the documented `{ error: {...} }` envelope, or an HTTP failure. */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly retryable: boolean
  constructor(status: number, code: string, message: string, retryable: boolean) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.retryable = retryable
  }
}

/** The request never produced an HTTP response (backend down, network interruption). */
export class NetworkError extends Error {
  constructor(message = 'The Vouch service could not be reached.') {
    super(message)
    this.name = 'NetworkError'
  }
}

type Scope = 'global' | 'workspace'

interface RequestOptions {
  scope: Scope
  extraHeaders?: Record<string, string>
  method?: 'GET' | 'POST'
  body?: BodyInit
  signal?: AbortSignal
  accept?: string
}

function buildHeaders(scope: Scope, accept: string): Headers {
  const headers = new Headers({ Accept: accept })
  if (scope === 'workspace') headers.set('X-Workspace-ID', getWorkspaceId())
  return headers
}

async function toApiError(res: Response): Promise<ApiError> {
  let body: unknown = null
  try {
    body = await res.json()
  } catch {
    /* non-JSON error body */
  }
  if (body && typeof body === 'object' && 'error' in body) {
    try {
      const e = decodeApiErrorBody((body as { error: unknown }).error, 'error')
      return new ApiError(res.status, e.code, e.message, e.retryable)
    } catch {
      /* fall through to generic */
    }
  }
  // FastAPI validation errors use { detail }; surface them rather than hiding them.
  const detail =
    body && typeof body === 'object' && 'detail' in body ? JSON.stringify((body as { detail: unknown }).detail) : null
  return new ApiError(
    res.status,
    `HTTP_${res.status}`,
    detail ? `Request failed (${res.status}): ${detail}` : `Request failed with HTTP ${res.status}.`,
    res.status >= 500 || res.status === 429,
  )
}

async function send(path: string, opts: RequestOptions): Promise<Response> {
  let res: Response
  try {
    res = await fetch(path, {
      method: opts.method ?? 'GET',
      headers: (() => {
        const h = buildHeaders(opts.scope, opts.accept ?? 'application/json')
        for (const [k, v] of Object.entries(opts.extraHeaders ?? {})) h.set(k, v)
        return h
      })(),
      body: opts.body,
      signal: opts.signal,
      credentials: 'same-origin',
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new NetworkError()
  }
  if (!res.ok) throw await toApiError(res)
  return res
}

async function requestJson<T>(path: string, opts: RequestOptions, decode: (v: unknown, p: string) => T): Promise<T> {
  const res = await send(path, opts)
  let body: unknown
  try {
    body = await res.json()
  } catch {
    throw new ApiContractError(path, 'response body is not valid JSON')
  }
  return decode(body, path)
}

async function requestPdf(path: string, opts: RequestOptions): Promise<Blob> {
  const res = await send(path, { ...opts, accept: 'application/pdf' })
  const blob = await res.blob()
  const type = res.headers.get('content-type') ?? blob.type
  if (type && !type.includes('pdf') && !type.includes('octet-stream')) {
    throw new ApiContractError(path, `expected application/pdf, received ${type}`)
  }
  return blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' })
}

const enc = encodeURIComponent

export const api = {
  health: (signal?: AbortSignal): Promise<Health> =>
    requestJson('/api/health', { scope: 'global', signal }, decodeHealth),

  fixtures: (signal?: AbortSignal): Promise<Fixture[]> =>
    requestJson('/api/fixtures', { scope: 'global', signal }, decodeItems(decodeFixture)),

  /** Downloads actual fixture PDF bytes. The fixture's metadata is never used as a decision. */
  fixtureFile: async (fixture: Fixture, signal?: AbortSignal): Promise<File> => {
    const path = fixture.download_url.startsWith('/api/')
      ? fixture.download_url
      : `/api/fixtures/${enc(fixture.id)}/download`
    const blob = await requestPdf(path, { scope: 'global', signal })
    return new File([blob], fixture.filename, { type: 'application/pdf' })
  },

  dashboard: (signal?: AbortSignal): Promise<Dashboard> =>
    requestJson('/api/dashboard', { scope: 'workspace', signal }, decodeDashboard),

  vendors: (signal?: AbortSignal): Promise<Vendor[]> =>
    requestJson('/api/vendors', { scope: 'workspace', signal }, decodeItems(decodeVendor)),

  purchaseOrders: (signal?: AbortSignal): Promise<PurchaseOrder[]> =>
    requestJson('/api/purchase-orders', { scope: 'workspace', signal }, decodeItems(decodePurchaseOrder)),

  purchaseOrder: (id: string, signal?: AbortSignal): Promise<PurchaseOrder> =>
    requestJson(`/api/purchase-orders/${enc(id)}`, { scope: 'workspace', signal }, decodePurchaseOrder),

  runs: (signal?: AbortSignal): Promise<RunSummary[]> =>
    requestJson('/api/runs', { scope: 'workspace', signal }, decodeItems(decodeRunSummary)),

  run: (id: string, signal?: AbortSignal): Promise<RunDetail> =>
    requestJson(`/api/runs/${enc(id)}`, { scope: 'workspace', signal }, decodeRunDetail),

  runDocument: (id: string, signal?: AbortSignal): Promise<Blob> =>
    requestPdf(`/api/runs/${enc(id)}/document`, { scope: 'workspace', signal }),

  /**
   * Submits a PDF for processing. Never retried automatically. The idempotency key identifies one
   * user submission: re-sending the same bytes with the same key returns the original run instead of
   * creating a duplicate (used only when the user explicitly retries after a network interruption).
   */
  submitRun: (file: File, idempotencyKey: string): Promise<SubmitRunResponse> => {
    const form = new FormData()
    form.append('file', file, file.name)
    return requestJson(
      '/api/runs',
      { scope: 'workspace', method: 'POST', body: form, extraHeaders: { 'Idempotency-Key': idempotencyKey } },
      decodeSubmitRun,
    )
  },
}

export function describeError(err: unknown): { title: string; message: string; retryable: boolean } {
  if (err instanceof NetworkError) {
    return { title: 'Service unreachable', message: err.message, retryable: true }
  }
  if (err instanceof ApiContractError) {
    return { title: 'Unexpected response from the service', message: err.message, retryable: false }
  }
  if (err instanceof ApiError) {
    return {
      title: err.status === 404 ? 'Not found' : 'Request failed',
      message: `${err.message}${err.code && !err.code.startsWith('HTTP_') ? ` (${err.code})` : ''}`,
      retryable: err.retryable,
    }
  }
  return { title: 'Something went wrong', message: err instanceof Error ? err.message : String(err), retryable: true }
}
