/**
 * Decimal-safe arithmetic for *presentation only* (e.g. showing an excess amount or bar widths).
 * The backend remains the financial source of truth; nothing here changes a decision.
 */

interface Scaled {
  value: bigint
  scale: number
}

const RE = /^(-)?(\d+)(?:\.(\d+))?$/

export function parseDecimal(input: string | null | undefined): Scaled | null {
  if (input == null) return null
  const m = RE.exec(input.trim())
  if (!m) return null
  const [, neg, int, frac = ''] = m
  const value = BigInt(`${int}${frac}` || '0')
  return { value: neg ? -value : value, scale: frac.length }
}

function align(a: Scaled, b: Scaled): [bigint, bigint, number] {
  const scale = Math.max(a.scale, b.scale)
  return [a.value * 10n ** BigInt(scale - a.scale), b.value * 10n ** BigInt(scale - b.scale), scale]
}

function format(value: bigint, scale: number): string {
  const neg = value < 0n
  const abs = (neg ? -value : value).toString().padStart(scale + 1, '0')
  const out = scale === 0 ? abs : `${abs.slice(0, -scale)}.${abs.slice(-scale)}`
  return neg ? `-${out}` : out
}

function binary(a: string | null | undefined, b: string | null | undefined, op: (x: bigint, y: bigint) => bigint) {
  const pa = parseDecimal(a)
  const pb = parseDecimal(b)
  if (!pa || !pb) return null
  const [x, y, scale] = align(pa, pb)
  return format(op(x, y), scale)
}

export const dec = {
  add: (a: string | null | undefined, b: string | null | undefined) => binary(a, b, (x, y) => x + y),
  sub: (a: string | null | undefined, b: string | null | undefined) => binary(a, b, (x, y) => x - y),
  /** Returns -1, 0, 1, or null when either value is not a decimal. */
  cmp(a: string | null | undefined, b: string | null | undefined): -1 | 0 | 1 | null {
    const pa = parseDecimal(a)
    const pb = parseDecimal(b)
    if (!pa || !pb) return null
    const [x, y] = align(pa, pb)
    return x === y ? 0 : x < y ? -1 : 1
  },
  isZero(a: string | null | undefined): boolean {
    const p = parseDecimal(a)
    return !!p && p.value === 0n
  },
  isPositive(a: string | null | undefined): boolean {
    const p = parseDecimal(a)
    return !!p && p.value > 0n
  },
  /** Ratio a/b as a number in [0, +inf) with 4-digit precision. For visual widths only. */
  ratio(a: string | null | undefined, b: string | null | undefined): number | null {
    const pa = parseDecimal(a)
    const pb = parseDecimal(b)
    if (!pa || !pb || pb.value === 0n) return null
    const [x, y] = align(pa, pb)
    return Number((x * 10_000n) / y) / 10_000
  },
  max(a: string, b: string): string {
    return (dec.cmp(a, b) ?? 0) >= 0 ? a : b
  },
}
