import { describe, expect, it } from 'vitest'
import { dec } from './decimal'
import { formatDuration, formatMoney, formatQuantity } from './format'
import { buildStageViews } from './stages'
import { generateWorkspaceId, getWorkspaceId, isValidWorkspaceId, resetWorkspaceId } from './workspace'
import { ApiContractError, decodeRunDetail } from './api/decode'
import { activeRun, events, runDetail } from '@/test/factories'

describe('decimal helpers', () => {
  it('adds and subtracts without float error', () => {
    expect(dec.add('0.10', '0.20')).toBe('0.30')
    expect(dec.sub('40000.00', '50000.00')).toBe('-10000.00')
    expect(dec.sub('95000.005', '0.005')).toBe('95000.000')
  })
  it('compares and computes ratios', () => {
    expect(dec.cmp('10', '10.00')).toBe(0)
    expect(dec.cmp('10.01', '10')).toBe(1)
    expect(dec.ratio('25', '100')).toBe(0.25)
    expect(dec.ratio('1', '0')).toBeNull()
    expect(dec.add('abc', '1')).toBeNull()
  })
})

describe('formatting', () => {
  it('formats decimal strings with currency and never fabricates missing values', () => {
    expect(formatMoney('118000', 'INR')).toBe('₹1,18,000.00')
    expect(formatMoney('1234.5', 'USD')).toBe('$1,234.50')
    expect(formatMoney('99999999999999999.99', 'USD')).toBe('$99,999,999,999,999,999.99')
    expect(formatMoney(null, 'INR')).toBe('—')
    expect(formatMoney('10', null)).toBe('10.00')
    expect(formatMoney('10', 'XYZ')).toMatch(/10\.00/)
  })
  it('formats quantities and durations', () => {
    expect(formatQuantity('10.000')).toBe('10')
    expect(formatQuantity('2.50')).toBe('2.5')
    expect(formatDuration(350)).toBe('350 ms')
    expect(formatDuration(4200)).toBe('4.20 s')
    expect(formatDuration(null)).toBe('—')
  })
})

describe('stage views', () => {
  it('derives stage status only from persisted events', () => {
    const views = buildStageViews(activeRun('po_matching', 5))
    expect(views.map((v) => v.status)).toEqual([
      'completed',
      'completed',
      'completed',
      'completed',
      'completed',
      'running',
      'pending',
      'pending',
      'pending',
      'pending',
    ])
    expect(views[0]!.durationMs).toBe(350)
  })
  it('marks a running stage as failed when the run failed', () => {
    const run = runDetail({ status: 'failed', events: events(2, { running: 'ai_extraction' }) })
    expect(buildStageViews(run)[2]!.status).toBe('failed')
  })
})

describe('workspace id', () => {
  it('generates RFC 4122 v4 ids and persists them', () => {
    const id = generateWorkspaceId()
    expect(isValidWorkspaceId(id)).toBe(true)
    const a = getWorkspaceId()
    expect(getWorkspaceId()).toBe(a)
    const b = resetWorkspaceId()
    expect(b).not.toBe(a)
    expect(getWorkspaceId()).toBe(b)
  })
  it('replaces a tampered stored id', () => {
    localStorage.setItem('invoiceiq.workspace_id', 'not-a-uuid')
    expect(isValidWorkspaceId(getWorkspaceId())).toBe(true)
  })
})

describe('contract decoding', () => {
  it('accepts a valid run detail and tolerates additive fields', () => {
    const raw = { ...runDetail(), extra_field: 1 }
    expect(decodeRunDetail(raw, 'run').id).toBe('run-1')
  })
  it('rejects floats for money and unknown statuses loudly', () => {
    expect(() => decodeRunDetail({ ...runDetail(), grand_total: 20768.0 }, 'run')).toThrow(ApiContractError)
    expect(() => decodeRunDetail({ ...runDetail(), status: 'done' }, 'run')).toThrow(/unexpected value "done"/)
    expect(() => decodeRunDetail({ ...runDetail(), checks: null }, 'run')).toThrow(/run.checks/)
  })
})
