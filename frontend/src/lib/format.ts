import { parseDecimal } from './decimal'

const LOCALE = 'en-IN'

/** Groups the integer part of a decimal string without converting it to a float. */
function groupDecimalString(value: string, minFraction: number, locale = 'en-US'): string {
  const p = parseDecimal(value)
  if (!p) return value
  const neg = value.trim().startsWith('-')
  const [intRaw = '0', fracRaw = ''] = value.trim().replace('-', '').split('.')
  const int = BigInt(intRaw)
  const frac = fracRaw.padEnd(minFraction, '0')
  const groupedInt = new Intl.NumberFormat(locale).format(int)
  return `${neg ? '-' : ''}${groupedInt}${frac ? `.${frac}` : ''}`
}

function currencySymbol(currency: string): string | null {
  try {
    const parts = new Intl.NumberFormat(LOCALE, { style: 'currency', currency }).formatToParts(0)
    return parts.find((p) => p.type === 'currency')?.value ?? null
  } catch {
    return null
  }
}

/**
 * Formats a decimal-string amount with its currency. Never combines currencies.
 * Unknown values render as an em dash so they are never mistaken for zero.
 */
export function formatMoney(amount: string | null | undefined, currency: string | null | undefined): string {
  if (amount == null || amount === '') return '—'
  const grouped = groupDecimalString(amount, 2, currency === 'INR' ? 'en-IN' : 'en-US')
  if (!currency) return grouped
  const sym = currencySymbol(currency)
  if (!sym) return `${currency} ${grouped}`
  // Prefer the ISO code for clarity in finance contexts when the symbol is just the code.
  return sym === currency ? `${currency} ${grouped}` : `${sym}${grouped}`
}

export function formatQuantity(q: string | null | undefined): string {
  if (q == null || q === '') return '—'
  const trimmed = q.includes('.') ? q.replace(/\.?0+$/, '') : q
  return groupDecimalString(trimmed, 0)
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return new Intl.DateTimeFormat(LOCALE, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d)
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const base = new Intl.DateTimeFormat(LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(d)
  return `${base}.${String(d.getMilliseconds()).padStart(3, '0')}`
}

/** Invoice dates are business dates (YYYY-MM-DD); render without timezone shifting. */
export function formatBusinessDate(value: string | null | undefined): string {
  if (!value) return '—'
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!m) return value
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return new Intl.DateTimeFormat(LOCALE, { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d)
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms == null) return '—'
  if (ms < 1000) return `${Math.round(ms)} ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`
  const m = Math.floor(ms / 60_000)
  const s = Math.round((ms % 60_000) / 1000)
  return `${m}m ${s}s`
}

export function formatRelative(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '—'
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return iso
  const diff = Math.round((now - t) / 1000)
  if (diff < 5) return 'just now'
  if (diff < 60) return `${diff}s ago`
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86_400) return `${Math.floor(diff / 3600)}h ago`
  return formatDateTime(iso)
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

export function humanizeKey(key: string): string {
  const s = key.replace(/[_-]+/g, ' ').trim()
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function shortId(id: string): string {
  return id.length > 8 ? id.slice(0, 8) : id
}
