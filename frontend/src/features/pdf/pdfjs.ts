/** Thin wrapper around pdf.js so the renderer is loaded lazily (and can be replaced in unit tests). */
import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

export type PdfDocument = PDFDocumentProxy

export interface OpenedPdf {
  doc: PdfDocument
  /** Releases the document and its worker resources. */
  destroy: () => void
}

export async function openPdf(data: ArrayBuffer): Promise<OpenedPdf> {
  // pdf.js takes ownership of the buffer; pass a copy so the source Blob stays usable.
  const task = getDocument({ data: new Uint8Array(data.slice(0)) })
  const doc = await task.promise
  return { doc, destroy: () => void task.destroy() }
}
