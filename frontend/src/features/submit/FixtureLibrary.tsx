import { useState } from 'react'
import { ChevronDown, ChevronRight, Download, FileText, Loader2, Play } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useFixtures, useProcessFixture, useRuns } from '@/lib/api/hooks'
import { FIXTURE_SCENARIOS, type Fixture, type FixtureScenario } from '@/lib/api/types'
import { Button, Skeleton, buttonClass } from '@/components/ui/primitives'
import { EmptyState, ErrorState } from '@/components/ui/feedback'
import { Badge } from '@/components/ui/status'

export const SCENARIO_META: Record<
  FixtureScenario,
  { label: string; title: string; tone: 'ok' | 'warn' | 'bad' | 'neutral'; hint: string }
> = {
  happy_path: { label: 'Happy path', title: 'Clean invoice', tone: 'ok', hint: 'A well-formed invoice against an open PO.' },
  duplicate: {
    label: 'E1',
    title: 'Duplicate invoice',
    tone: 'bad',
    hint: 'Submit the original, then the same invoice in a different layout.',
  },
  partial: {
    label: 'E2',
    title: 'Partial invoicing & overbilling',
    tone: 'warn',
    hint: 'Several deliveries consume one PO until the last exceeds the balance.',
  },
  ambiguous_po: {
    label: 'E3',
    title: 'Missing PO reference',
    tone: 'warn',
    hint: 'No PO number; more than one open PO fits.',
  },
  scanned_discrepancy: {
    label: 'E4',
    title: 'Scanned invoice, inconsistent totals',
    tone: 'warn',
    hint: 'Image-only PDF whose stated gross does not add up.',
  },
  additional: { label: 'More', title: 'Additional scenarios', tone: 'neutral', hint: 'Further controls you can exercise.' },
}

interface Group {
  scenario: FixtureScenario
  items: Fixture[]
}

function groupFixtures(fixtures: Fixture[]): Group[] {
  return FIXTURE_SCENARIOS.map((scenario) => ({
    scenario,
    items: fixtures.filter((f) => f.scenario === scenario).sort((a, b) => a.sequence - b.sequence),
  })).filter((g) => g.items.length > 0)
}

export function FixtureLibrary({
  compact,
  onSelectFile,
}: {
  compact?: boolean
  /** When provided, offers "Preview", which loads the real PDF into the upload panel. */
  onSelectFile?: (fixture: Fixture) => void
}) {
  const fixtures = useFixtures()
  const runs = useRuns()
  const process = useProcessFixture()
  const navigate = useNavigate()
  const [showMore, setShowMore] = useState(!compact)

  if (fixtures.isPending) {
    return (
      <div className="space-y-2 p-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-12" />
        ))}
      </div>
    )
  }
  if (fixtures.isError) {
    return (
      <div className="p-4">
        <ErrorState compact error={fixtures.error} onRetry={() => void fixtures.refetch()} />
      </div>
    )
  }
  const groups = groupFixtures(fixtures.data)
  if (groups.length === 0) {
    return <EmptyState icon={FileText} title="No demonstration invoices available" className="py-8" />
  }
  const processedCount = (f: Fixture) => runs.data?.filter((r) => r.filename === f.filename).length ?? 0
  const pendingId = process.isPending ? process.variables?.id : undefined
  const additional = groups.find((g) => g.scenario === 'additional')
  const primary = groups.filter((g) => g.scenario !== 'additional')

  const renderGroup = (g: Group) => {
    const meta = SCENARIO_META[g.scenario]
    const multi = g.items.length > 1
    return (
      <section key={g.scenario} aria-label={`${meta.label}: ${meta.title}`} className="px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={meta.tone}>{meta.label}</Badge>
          <h3 className="text-[13px] font-semibold text-ink">{meta.title}</h3>
        </div>
        <p className="mt-0.5 text-[12px] text-muted">
          {meta.hint}
          {multi && g.scenario !== 'additional' && ' Run in order; wait for each result.'}
        </p>
        <ol className="mt-2 space-y-1.5">
          {g.items.map((f) => {
            const count = processedCount(f)
            const isPending = pendingId === f.id
            return (
              <li key={f.id} className="flex items-start gap-2.5 rounded-md border border-line px-2.5 py-2">
                {multi && g.scenario !== 'additional' && (
                  <span
                    aria-label={`Step ${f.sequence}`}
                    className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-subtle text-[11px] font-semibold text-muted tnum"
                  >
                    {f.sequence}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-[13px] font-medium text-ink">{f.title}</span>
                    {count > 0 && <span className="text-[11px] text-faint">processed {count}×</span>}
                  </div>
                  {!compact && <p className="text-[12px] text-muted">{f.description}</p>}
                  <div className="font-mono text-[11px] text-faint">{f.filename}</div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                  {onSelectFile && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onSelectFile(f)}
                      disabled={process.isPending}
                      aria-label={`Preview ${f.title}`}
                      title="Load into the upload panel"
                    >
                      <FileText aria-hidden />
                    </Button>
                  )}
                  <a
                    href={f.download_url}
                    download={f.filename}
                    className={buttonClass('ghost', 'sm')}
                    aria-label={`Download ${f.filename}`}
                    title="Download PDF"
                  >
                    <Download aria-hidden />
                  </a>
                  <Button
                    size="sm"
                    variant={count === 0 ? 'primary' : 'secondary'}
                    disabled={process.isPending}
                    onClick={() => process.mutate(f, { onSuccess: (res) => navigate(`/runs/${res.id}`) })}
                    aria-label={`Process ${f.title}`}
                  >
                    {isPending ? <Loader2 aria-hidden className="animate-spin" /> : <Play aria-hidden />}
                    {isPending ? 'Submitting…' : 'Process'}
                  </Button>
                </div>
              </li>
            )
          })}
        </ol>
      </section>
    )
  }

  return (
    <div>
      {process.isError && (
        <div className="px-4 pt-3">
          <ErrorState compact error={process.error} />
          <p className="mt-1 text-[12px] text-muted">
            Nothing was resubmitted automatically. Check History before trying again.
          </p>
        </div>
      )}
      <div className="divide-y divide-line">
        {primary.map(renderGroup)}
        {additional && (
          <div>
            <button
              type="button"
              className="flex w-full items-center gap-1.5 px-4 py-2.5 text-left text-[12.5px] font-medium text-ink-2 hover:bg-subtle"
              aria-expanded={showMore}
              onClick={() => setShowMore((v) => !v)}
            >
              {showMore ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}
              {additional.items.length} additional scenarios
            </button>
            {showMore && renderGroup(additional)}
          </div>
        )}
      </div>
    </div>
  )
}
