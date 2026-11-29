import { useCallback, useId, useRef, useState, type DragEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2, FileText, FileUp, Loader2, Play, UploadCloud, X } from 'lucide-react'
import { api, NetworkError } from '@/lib/api/client'
import { useHealth, useSubmitRun } from '@/lib/api/hooks'
import type { Fixture } from '@/lib/api/types'
import { formatBytes } from '@/lib/format'
import { cn } from '@/lib/cn'
import { Button, Card, CardHeader, PageHeader } from '@/components/ui/primitives'
import { Callout, ErrorState } from '@/components/ui/feedback'
import { PdfPlaceholder, PdfViewer } from '@/features/pdf/PdfViewer'
import { FixtureLibrary } from './FixtureLibrary'
import { MAX_UPLOAD_MIB, validatePdfFile } from './validateFile'
import { generateWorkspaceId } from '@/lib/workspace'

export function SubmitPage() {
  const navigate = useNavigate()
  const submit = useSubmitRun()
  const health = useHealth()
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [loadingFixture, setLoadingFixture] = useState<string | null>(null)
  const [fixtureError, setFixtureError] = useState<unknown>(null)
  const [dragOver, setDragOver] = useState(false)
  // One key per selected file: an explicit retry after a network failure cannot create a second run.
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateWorkspaceId())

  const accept = useCallback(
    async (f: File | undefined | null) => {
      if (!f) return
      submit.reset()
      const v = await validatePdfFile(f)
      if (!v.ok) {
        setValidationError(v.reason)
        setFile(null)
        return
      }
      setValidationError(null)
      setFile(f)
      setIdempotencyKey(generateWorkspaceId())
    },
    [submit],
  )

  const onDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault()
    setDragOver(false)
    const files = e.dataTransfer.files
    if (files.length > 1) {
      setValidationError('Drop one invoice at a time so each run has a single source document.')
      return
    }
    void accept(files[0])
  }

  const loadFixture = async (fx: Fixture) => {
    setFixtureError(null)
    setLoadingFixture(fx.id)
    try {
      await accept(await api.fixtureFile(fx))
    } catch (e) {
      setFixtureError(e)
    } finally {
      setLoadingFixture(null)
    }
  }

  const doSubmit = () => {
    if (!file || submit.isPending) return
    submit.mutate({ file, idempotencyKey }, { onSuccess: (res) => navigate(`/runs/${res.id}`) })
  }

  const submitError = submit.error
  const providerOff = health.data && !health.data.provider_configured

  return (
    <div className="mx-auto max-w-[1360px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <PageHeader
        title="Process invoice"
        description="Upload a vendor invoice PDF. Each submission creates an auditable processing run with its own execution timeline."
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader title="Invoice document" description={`One PDF per run · native-text or scanned · up to ${MAX_UPLOAD_MIB} MiB and 10 pages`} />
            <div className="p-5">
              <label
                htmlFor={inputId}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragOver(true)
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={onDrop}
                className={cn(
                  'flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-9 text-center transition-colors duration-150',
                  dragOver
                    ? 'border-ink bg-subtle'
                    : 'border-line-strong bg-subtle/40 hover:border-ink/40 hover:bg-subtle/70',
                )}
              >
                <div
                  className={cn(
                    'mb-3 grid size-11 place-items-center rounded-full border border-line bg-surface transition-transform',
                    dragOver && 'scale-105',
                  )}
                >
                  <UploadCloud className={cn('size-5', dragOver ? 'text-ink' : 'text-muted')} aria-hidden />
                </div>
                <span className="text-[13.5px] font-medium text-ink">
                  Drop an invoice PDF here, or <span className="underline underline-offset-4">browse files</span>
                </span>
                <span className="mt-1 text-[12px] text-muted">The original file is stored with the run for audit.</span>
                <input
                  ref={inputRef}
                  id={inputId}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="sr-only"
                  data-testid="file-input"
                  onChange={(e) => {
                    void accept(e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
              </label>

              {validationError && (
                <div role="alert" className="mt-3 rounded-lg border border-bad-line bg-bad-soft px-3.5 py-2.5 text-[13px] text-bad">
                  {validationError}
                </div>
              )}

              {file && (
                <div className="mt-4 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-subtle/30 px-4 py-3">
                    <div className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-surface text-ink">
                      <FileText className="size-4" aria-hidden />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[13.5px] font-medium text-ink" data-testid="selected-file">
                          {file.name}
                        </span>
                        <CheckCircle2 className="size-3.5 shrink-0 text-ok" aria-hidden />
                      </div>
                      <div className="text-[12px] text-muted">{formatBytes(file.size)} · Validated PDF</div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setFile(null)
                        submit.reset()
                      }}
                      disabled={submit.isPending}
                      aria-label="Remove selected file"
                    >
                      <X aria-hidden />
                    </Button>
                    <Button variant="primary" onClick={doSubmit} disabled={submit.isPending}>
                      {submit.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Play aria-hidden />}
                      {submit.isPending ? 'Submitting…' : 'Process invoice'}
                    </Button>
                  </div>
                  {submit.isPending && (
                    <div className="rounded-lg border border-line bg-subtle px-3.5 py-2.5 text-[12.5px] text-ink-2">
                      <div className="flex items-center gap-2 font-medium text-ink">
                        <Loader2 className="size-3.5 animate-spin" aria-hidden />
                        Uploading document and queuing extraction…
                      </div>
                    </div>
                  )}
                </div>
              )}

              {submitError && (
                <div className="mt-3 space-y-1">
                  <ErrorState error={submitError} compact />
                  {submitError instanceof NetworkError && (
                    <p className="text-[12px] text-muted">
                      The upload may or may not have reached the server. Pressing “Process invoice” again is safe:
                      it reuses this submission's idempotency key, so the server returns the original run if it was
                      received.
                    </p>
                  )}
                </div>
              )}
              {providerOff && (
                <Callout tone="warn" className="mt-3" title="AI provider not configured">
                  The run will be created, but interpretation will fail technically and no financial decision will be made.
                </Callout>
              )}
            </div>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader title="Document preview" description="Exactly the bytes that will be submitted." />
            <div className="h-[560px]">
              {file ? (
                <PdfViewer blob={file} filename={file.name} className="h-full" />
              ) : (
                <PdfPlaceholder>Select or drop a PDF to preview it before processing.</PdfPlaceholder>
              )}
            </div>
          </Card>
        </div>

        <Card className="min-w-0 self-start">
          <CardHeader
            title="Demonstration invoices"
            description="Download a sample, preview it here, or process it directly. All use the normal upload endpoint."
            actions={loadingFixture ? <Loader2 className="size-4 animate-spin text-muted" aria-label="Loading fixture" /> : <FileUp className="size-4 text-faint" aria-hidden />}
          />
          {fixtureError != null && (
            <div className="px-4 pt-3">
              <ErrorState error={fixtureError} compact />
            </div>
          )}
          <FixtureLibrary onSelectFile={(f) => void loadFixture(f)} />
        </Card>
      </div>
    </div>
  )
}
