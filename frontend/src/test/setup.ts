import '@testing-library/jest-dom/vitest'
import { afterEach, vi } from 'vitest'
import { cleanup } from '@testing-library/react'

// jsdom lacks object URLs; record them so tests can assert they are released.
let urlCounter = 0
export const objectUrls = { created: new Set<string>(), revoked: new Set<string>() }
Object.defineProperty(URL, 'createObjectURL', {
  configurable: true,
  value: vi.fn(() => {
    const u = `blob:test/${++urlCounter}`
    objectUrls.created.add(u)
    return u
  }),
})
Object.defineProperty(URL, 'revokeObjectURL', {
  configurable: true,
  value: vi.fn((u: string) => objectUrls.revoked.add(u)),
})

// Unit tests never load the real pdf.js worker.
vi.mock('@/features/pdf/pdfjs', () => ({
  openPdf: vi.fn(async () => ({
    doc: {
      numPages: 2,
      getPage: vi.fn(async () => ({
        getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
        render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
      })),
    },
    destroy: vi.fn(),
  })),
}))

afterEach(() => {
  cleanup()
  try {
    localStorage.clear()
  } catch {
    /* ignore */
  }
})
