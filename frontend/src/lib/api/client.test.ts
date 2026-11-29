import { describe, expect, it } from 'vitest'
import { api, ApiError, NetworkError } from './client'
import { getWorkspaceId } from '../workspace'
import { apiError, json, mockApi, NetworkDown, pdf } from '@/test/mockApi'
import { dashboard, fixture } from '@/test/factories'

describe('api client', () => {
  it('sends X-Workspace-ID on workspace endpoints only', async () => {
    const m = mockApi({
      'GET /api/dashboard': dashboard(),
      'GET /api/health': { status: 'ok', provider_configured: false },
      'GET /api/runs': { items: [] },
      'GET /api/purchase-orders': { items: [] },
      'GET /api/vendors': { items: [] },
    })
    await api.dashboard()
    await api.runs()
    await api.purchaseOrders()
    await api.vendors()
    await api.health()
    const ws = getWorkspaceId()
    for (const r of m.requests.slice(0, 4)) expect(r.headers.get('X-Workspace-ID')).toBe(ws)
    expect(m.requests[4]!.headers.get('X-Workspace-ID')).toBeNull()
  })

  it('posts multipart with file field and an idempotency key', async () => {
    const m = mockApi({ 'POST /api/runs': () => json({ id: 'run-9', status: 'queued' }, 202) })
    const file = new File(['%PDF-1.4'], 'a.pdf', { type: 'application/pdf' })
    const res = await api.submitRun(file, 'key-1')
    expect(res).toEqual({ id: 'run-9', status: 'queued' })
    const req = m.requests[0]!
    expect(req.headers.get('Idempotency-Key')).toBe('key-1')
    expect(req.headers.get('X-Workspace-ID')).toBe(getWorkspaceId())
    expect((req.body as FormData).get('file')).toBeInstanceOf(File)
  })

  it('parses the documented error envelope', async () => {
    mockApi({ 'POST /api/runs': () => apiError(415, 'UNSUPPORTED_FILE', 'Only PDF files are accepted.') })
    const err = await api.submitRun(new File(['x'], 'x.pdf'), 'k').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).code).toBe('UNSUPPORTED_FILE')
    expect((err as ApiError).message).toBe('Only PDF files are accepted.')
  })

  it('maps connection failures to NetworkError', async () => {
    mockApi({ 'GET /api/dashboard': () => new NetworkDown() })
    await expect(api.dashboard()).rejects.toBeInstanceOf(NetworkError)
  })

  it('downloads actual fixture bytes as a PDF File', async () => {
    mockApi({ 'GET /api/fixtures/fx-happy/download': () => pdf() })
    const f = await api.fixtureFile(fixture())
    expect(f.name).toBe('branch-network.pdf')
    expect(f.type).toBe('application/pdf')
    expect(f.size).toBeGreaterThan(10)
  })
})
