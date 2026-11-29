const STORAGE_KEY = 'invoiceiq.workspace_id'
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/** Cryptographically random UUID v4 using the browser's secure generator. */
export function generateWorkspaceId(): string {
  const c = globalThis.crypto
  if (typeof c?.randomUUID === 'function') return c.randomUUID()
  if (typeof c?.getRandomValues !== 'function') {
    throw new Error('Secure random number generation is unavailable in this browser.')
  }
  const b = c.getRandomValues(new Uint8Array(16))
  b[6] = (b[6]! & 0x0f) | 0x40
  b[8] = (b[8]! & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

let memoryFallback: string | null = null

function readStored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return memoryFallback
  }
}

function writeStored(id: string): void {
  memoryFallback = id
  try {
    localStorage.setItem(STORAGE_KEY, id)
  } catch {
    /* storage unavailable (private mode) — keep the in-memory id for this session */
  }
}

export function getWorkspaceId(): string {
  const existing = readStored()
  if (existing && UUID_V4.test(existing)) return existing
  const id = generateWorkspaceId()
  writeStored(id)
  return id
}

/** Starts a new isolated demo workspace. Previous workspace data is not deleted on the server. */
export function resetWorkspaceId(): string {
  const id = generateWorkspaceId()
  writeStored(id)
  return id
}

export function isValidWorkspaceId(id: string): boolean {
  return UUID_V4.test(id)
}
