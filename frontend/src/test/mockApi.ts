/**
 * Test-only fetch mock. Routes are matched by "METHOD /path". Every request is recorded so tests
 * can assert headers (e.g. X-Workspace-ID) and bodies. Not reachable from production code.
 */
import { vi } from 'vitest'
import { PDF_BYTES } from './factories'

export interface RecordedRequest {
  method: string
  path: string
  headers: Headers
  body: BodyInit | null | undefined
}

type HandlerFn = (req: RecordedRequest) => Response | Promise<Response> | unknown
/** A function, or a static JSON body. */
type Handler = HandlerFn | object

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

export function pdf(): Response {
  return new Response(PDF_BYTES, { status: 200, headers: { 'Content-Type': 'application/pdf' } })
}

export function apiError(status: number, code: string, message: string, retryable = false): Response {
  return json({ error: { code, message, retryable } }, status)
}

export class NetworkDown extends Error {}

export function mockApi(routes: Record<string, Handler | Handler[]>) {
  const requests: RecordedRequest[] = []
  const counters = new Map<string, number>()

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, 'http://localhost')
    const method = (init?.method ?? 'GET').toUpperCase()
    const req: RecordedRequest = {
      method,
      path: url.pathname,
      headers: new Headers(init?.headers),
      body: init?.body,
    }
    requests.push(req)
    const key = `${method} ${url.pathname}`
    const entry = routes[key]
    if (!entry) return apiError(404, 'NOT_FOUND', `No mock for ${key}`)
    let handler: Handler
    if (Array.isArray(entry)) {
      // Sequential responses; the last one repeats.
      const n = counters.get(key) ?? 0
      counters.set(key, n + 1)
      handler = entry[Math.min(n, entry.length - 1)]!
    } else {
      handler = entry
    }
    const result = typeof handler === 'function' ? await (handler as HandlerFn)(req) : handler
    if (result instanceof NetworkDown) throw new TypeError('Failed to fetch')
    if (result instanceof Response) return result
    return json(result)
  })

  vi.stubGlobal('fetch', fetchMock)
  return { requests, fetchMock, calls: (key: string) => requests.filter((r) => `${r.method} ${r.path}` === key) }
}

/** Default global endpoints used by the app shell. */
export const baseRoutes = {
  'GET /api/health': { status: 'ok', provider_configured: true },
  'GET /api/fixtures': { items: [] },
}
