import { STAGES, type EventStatus, type RunDetail, type RunEvent, type Stage } from './api/types'

export const STAGE_SHORT: Record<Stage, string> = {
  ingestion: 'Ingest',
  document_extraction: 'Read PDF',
  ai_extraction: 'AI interpret',
  field_validation: 'Validate',
  vendor_matching: 'Vendor',
  po_matching: 'PO match',
  duplicate_check: 'Duplicates',
  financial_reconciliation: 'Reconcile',
  decision: 'Decide',
  persistence: 'Persist',
}

export const STAGE_META: Record<Stage, { label: string; description: string }> = {
  ingestion: { label: 'Document ingestion', description: 'Receive the PDF, fingerprint it and store the original.' },
  document_extraction: {
    label: 'Document extraction',
    description: 'Read the native text layer, or render pages for scanned documents.',
  },
  ai_extraction: { label: 'AI interpretation', description: 'Interpret the invoice into structured fields.' },
  field_validation: { label: 'Field validation', description: 'Check required fields and independent arithmetic.' },
  vendor_matching: { label: 'Vendor matching', description: 'Match the supplier against approved vendor records.' },
  po_matching: { label: 'Purchase order matching', description: 'Find the purchase order this invoice bills against.' },
  duplicate_check: { label: 'Duplicate detection', description: 'Detect invoices already processed in this workspace.' },
  financial_reconciliation: {
    label: 'Financial reconciliation',
    description: 'Two-way match amounts, quantities and remaining PO balance.',
  },
  decision: { label: 'Decision generation', description: 'Apply decision rules and explain the outcome.' },
  persistence: { label: 'Persistence', description: 'Commit the decision and any PO consumption to the audit log.' },
}

export function isKnownStage(stage: string): stage is Stage {
  return (STAGES as readonly string[]).includes(stage)
}

export function stageLabel(stage: string | null | undefined): string {
  if (!stage) return '—'
  return isKnownStage(stage) ? STAGE_META[stage].label : stage.replace(/_/g, ' ')
}

export interface StageView {
  stage: string
  label: string
  description: string
  status: EventStatus
  /** Events for this stage in chronological order. */
  events: RunEvent[]
  startedAt: string | null
  endedAt: string | null
  durationMs: number | null
  latestMessage: string | null
  /** The run ended (failed) before this stage produced any event. */
  notReached: boolean
}

const TERMINAL: EventStatus[] = ['completed', 'failed', 'skipped']

/**
 * Folds persisted events into one row per stage. Status comes from the latest event for the
 * stage — nothing is inferred from timers. Stages with no events are "pending".
 */
export function buildStageViews(run: Pick<RunDetail, 'events' | 'status' | 'current_stage'>): StageView[] {
  const byStage = new Map<string, RunEvent[]>()
  const sorted = [...run.events].sort((a, b) => a.timestamp.localeCompare(b.timestamp))
  for (const e of sorted) {
    const list = byStage.get(e.stage) ?? []
    list.push(e)
    byStage.set(e.stage, list)
  }
  const order: string[] = [...STAGES]
  for (const s of byStage.keys()) if (!order.includes(s)) order.push(s)

  return order.map((stage) => {
    const events = byStage.get(stage) ?? []
    const last = events[events.length - 1]
    let status: EventStatus = last?.status ?? 'pending'
    // A run that failed while a stage was "running" has no terminal event for it; mark it failed.
    if (status === 'running' && run.status === 'failed') status = 'failed'
    const terminal = [...events].reverse().find((e) => TERMINAL.includes(e.status))
    const first = events[0]
    let durationMs = terminal?.duration_ms ?? null
    if (durationMs == null && first && terminal && first !== terminal) {
      durationMs = new Date(terminal.timestamp).getTime() - new Date(first.timestamp).getTime()
    }
    return {
      stage,
      label: stageLabel(stage),
      description: isKnownStage(stage) ? STAGE_META[stage].description : '',
      status,
      events,
      startedAt: first?.timestamp ?? null,
      endedAt: terminal?.timestamp ?? null,
      durationMs,
      latestMessage: last?.message ?? null,
      notReached: events.length === 0 && run.status === 'failed',
    }
  })
}
