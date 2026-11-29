export const MAX_UPLOAD_MIB = 5
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MIB * 1024 * 1024

export type FileValidation = { ok: true } | { ok: false; reason: string }

async function readHeader(file: Blob): Promise<string> {
  const slice = file.slice(0, 1024)
  const buf =
    typeof slice.arrayBuffer === 'function'
      ? await slice.arrayBuffer()
      : await new Response(slice).arrayBuffer()
  return new TextDecoder('latin1').decode(new Uint8Array(buf))
}

/** Client-side pre-checks for a better experience. The backend validates again authoritatively. */
export async function validatePdfFile(file: File): Promise<FileValidation> {
  const looksPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
  if (!looksPdf) return { ok: false, reason: `"${file.name}" is not a PDF. Upload invoices as PDF documents.` }
  if (file.size === 0) return { ok: false, reason: `"${file.name}" is empty.` }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, reason: `"${file.name}" is larger than the ${MAX_UPLOAD_MIB} MiB upload limit.` }
  }
  const header = await readHeader(file)
  if (!header.startsWith('%PDF-')) {
    return { ok: false, reason: `"${file.name}" does not contain a valid PDF header. The file may be corrupted.` }
  }
  return { ok: true }
}
