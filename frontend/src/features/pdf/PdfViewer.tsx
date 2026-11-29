import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Download, ExternalLink, FileWarning, Loader2, Minus, Plus, ScanLine } from 'lucide-react'
import { cn } from '@/lib/cn'
import { buttonClass } from '@/components/ui/primitives'
import { ErrorState } from '@/components/ui/feedback'
import type { PdfDocument } from './pdfjs'

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3]

/** Creates an object URL for a Blob and releases it when the Blob changes or the component unmounts. */
export function useObjectUrl(blob: Blob | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!blob) {
      setUrl(null)
      return
    }
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return url
}

export interface PageRequest {
  page: number
  /** Changes on every request so the same page can be requested twice. */
  nonce: number
}

export function PdfViewer({
  blob,
  isLoading,
  error,
  onRetry,
  filename,
  pageRequest,
  toolbarExtra,
  className,
}: {
  blob: Blob | null | undefined
  isLoading?: boolean
  error?: unknown
  onRetry?: () => void
  filename: string
  pageRequest?: PageRequest | null
  toolbarExtra?: ReactNode
  className?: string
}) {
  const url = useObjectUrl(blob)
  const [doc, setDoc] = useState<PdfDocument | null>(null)
  const [renderError, setRenderError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [zoomIdx, setZoomIdx] = useState(2)
  const [width, setWidth] = useState(0)
  const [rendering, setRendering] = useState(false)
  const [pageReady, setPageReady] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  // Load document
  useEffect(() => {
    if (!blob) return
    let cancelled = false
    let release: (() => void) | null = null
    setRenderError(null)
    setPageReady(false)
    setDoc(null)
    setPage(1)
    ;(async () => {
      try {
        const [{ openPdf }, data] = await Promise.all([import('./pdfjs'), blob.arrayBuffer()])
        const opened = await openPdf(data)
        if (cancelled) {
          opened.destroy()
          return
        }
        release = opened.destroy
        setDoc(opened.doc)
      } catch (e) {
        if (!cancelled) setRenderError(e instanceof Error ? e.message : 'Unable to read PDF')
      }
    })()
    return () => {
      cancelled = true
      release?.()
    }
  }, [blob])

  // Jump to a requested page (e.g. from an evidence reference)
  useEffect(() => {
    if (!pageRequest || !doc) return
    setPage(Math.min(Math.max(1, pageRequest.page), doc.numPages))
  }, [pageRequest, doc])

  // Track available width for fit-to-width rendering
  useEffect(() => {
    const el = containerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0
      setWidth((prev) => (Math.abs(prev - w) > 4 ? w : prev))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Render current page
  useEffect(() => {
    if (!doc || !canvasRef.current || width === 0) return
    let cancelled = false
    let task: { cancel: () => void; promise: Promise<unknown> } | null = null
    setRendering(true)
    ;(async () => {
      try {
        const p = await doc.getPage(page)
        if (cancelled) return
        const base = p.getViewport({ scale: 1 })
        const fit = (width - 32) / base.width
        const scale = Math.max(0.2, fit * (ZOOMS[zoomIdx] ?? 1))
        const viewport = p.getViewport({ scale })
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        const canvas = canvasRef.current
        if (!canvas) return
        canvas.width = Math.floor(viewport.width * dpr)
        canvas.height = Math.floor(viewport.height * dpr)
        canvas.style.width = `${Math.floor(viewport.width)}px`
        canvas.style.height = `${Math.floor(viewport.height)}px`
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        task = p.render({ canvas, canvasContext: ctx, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined })
        await task.promise
        if (!cancelled) setPageReady(true)
      } catch (e) {
        if (!cancelled && !(e instanceof Error && e.name === 'RenderingCancelledException')) {
          setRenderError(e instanceof Error ? e.message : 'Unable to render page')
        }
      } finally {
        if (!cancelled) setRendering(false)
      }
    })()
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [doc, page, zoomIdx, width])

  const numPages = doc?.numPages ?? 0
  const zoom = ZOOMS[zoomIdx] ?? 1

  let body: ReactNode
  if (error) {
    body = (
      <div className="p-4">
        <ErrorState error={error} onRetry={onRetry} />
      </div>
    )
  } else if (isLoading || (!blob && !error)) {
    body = (
      <div className="grid h-full min-h-[320px] place-items-center text-[13px] text-muted">
        <span className="inline-flex items-center gap-2">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Loading original document…
        </span>
      </div>
    )
  } else if (renderError) {
    body = (
      <div className="flex h-full min-h-[320px] flex-col">
        <div className="flex items-center gap-2 border-b border-warn-line bg-warn-soft px-3 py-2 text-[12px] text-warn">
          <FileWarning className="size-4" aria-hidden /> In-app rendering unavailable ({renderError}). Showing the
          browser's PDF viewer.
        </div>
        {url && <iframe title={`Original document ${filename}`} src={url} className="min-h-[600px] w-full flex-1" />}
      </div>
    )
  } else {
    body = (
      <div className="relative flex min-h-[320px] justify-center p-4">
        {!pageReady && (
          <span role="status" className="absolute inset-0 flex items-center justify-center gap-2 text-[13px] text-muted">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Rendering document…
          </span>
        )}
        <canvas
          ref={canvasRef}
          role="img"
          aria-hidden={!pageReady}
          aria-label={`Page ${page} of ${numPages || '?'} of ${filename}`}
          className={cn('bg-white shadow-[0_1px_3px_rgba(15,23,42,.12),0_0_0_1px_rgba(15,23,42,.06)]', !pageReady ? 'invisible' : rendering && 'opacity-90')}
        />
      </div>
    )
  }

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <div className="flex flex-wrap items-center gap-1 border-b border-line bg-surface px-2 py-1.5">
        <div className="flex items-center gap-0.5" role="group" aria-label="Page navigation">
          <button
            type="button"
            className={buttonClass('ghost', 'sm', 'px-1.5')}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={!doc || page <= 1}
            aria-label="Previous page"
          >
            <ChevronLeft />
          </button>
          <span className="min-w-[64px] text-center text-[12px] text-muted tnum" aria-live="polite">
            {numPages ? `${page} / ${numPages}` : '– / –'}
          </span>
          <button
            type="button"
            className={buttonClass('ghost', 'sm', 'px-1.5')}
            onClick={() => setPage((p) => Math.min(numPages, p + 1))}
            disabled={!doc || page >= numPages}
            aria-label="Next page"
          >
            <ChevronRight />
          </button>
        </div>
        <span aria-hidden className="mx-1 h-4 w-px bg-line" />
        <div className="flex items-center gap-0.5" role="group" aria-label="Zoom">
          <button
            type="button"
            className={buttonClass('ghost', 'sm', 'px-1.5')}
            onClick={() => setZoomIdx((z) => Math.max(0, z - 1))}
            disabled={!doc || zoomIdx === 0}
            aria-label="Zoom out"
          >
            <Minus />
          </button>
          <button
            type="button"
            className="min-w-[48px] rounded px-1 text-center text-[12px] text-muted tnum hover:bg-subtle"
            onClick={() => setZoomIdx(2)}
            disabled={!doc}
            title="Fit to width"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            className={buttonClass('ghost', 'sm', 'px-1.5')}
            onClick={() => setZoomIdx((z) => Math.min(ZOOMS.length - 1, z + 1))}
            disabled={!doc || zoomIdx === ZOOMS.length - 1}
            aria-label="Zoom in"
          >
            <Plus />
          </button>
        </div>
        {toolbarExtra}
        <div className="ml-auto flex items-center gap-0.5">
          {url && (
            <>
              <a href={url} target="_blank" rel="noreferrer" className={buttonClass('ghost', 'sm')} title="Open in new tab">
                <ExternalLink aria-hidden />
                <span className="sr-only sm:not-sr-only">Open</span>
              </a>
              <a href={url} download={filename} className={buttonClass('ghost', 'sm')} title="Download original">
                <Download aria-hidden />
                <span className="sr-only sm:not-sr-only">Download</span>
              </a>
            </>
          )}
        </div>
      </div>
      <div ref={containerRef} className="relative min-h-0 flex-1 overflow-auto bg-[#e9ecf1]">
        {body}
      </div>
    </div>
  )
}

export function PdfPlaceholder({ children }: { children: ReactNode }) {
  return (
    <div className="grid h-full min-h-[320px] place-items-center bg-[#e9ecf1] p-6 text-center text-[13px] text-muted">
      <div>
        <ScanLine className="mx-auto mb-2 size-6 text-faint" aria-hidden />
        {children}
      </div>
    </div>
  )
}
