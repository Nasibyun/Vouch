import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { cn } from '@/lib/cn'

export type ToastTone = 'ok' | 'warn' | 'bad' | 'info'

export interface ToastItem {
  id: number
  title: string
  description?: string
  tone: ToastTone
}

interface ToastContextValue {
  notify: (toast: Omit<ToastItem, 'id'>) => void
}

const ToastContext = createContext<ToastContextValue>({ notify: () => {} })

let nextId = 1

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const notify = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = nextId++
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }])
      setTimeout(() => dismiss(id), 5000)
    },
    [dismiss],
  )

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2"
      >
        {toasts.map((t) => (
          <ToastCard key={t.id} toast={t} onDismiss={() => dismiss(t.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  )
}

const toneStyles: Record<ToastTone, { box: string; icon: ReactNode }> = {
  ok: {
    box: 'border-ok-line bg-surface',
    icon: <CheckCircle2 className="size-4 shrink-0 text-ok" aria-hidden />,
  },
  warn: {
    box: 'border-warn-line bg-surface',
    icon: <AlertTriangle className="size-4 shrink-0 text-warn" aria-hidden />,
  },
  bad: {
    box: 'border-bad-line bg-surface',
    icon: <XCircle className="size-4 shrink-0 text-bad" aria-hidden />,
  },
  info: {
    box: 'border-line-strong bg-surface',
    icon: <Info className="size-4 shrink-0 text-accent" aria-hidden />,
  },
}

function ToastCard({ toast, onDismiss }: { toast: ToastItem; onDismiss: () => void }) {
  const s = toneStyles[toast.tone]
  return (
    <div
      role="status"
      className={cn(
        'pointer-events-auto flex items-start gap-2.5 rounded-xl border px-4 py-3 shadow-lg animate-fade-in',
        s.box,
      )}
    >
      <div className="mt-0.5">{s.icon}</div>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold text-ink">{toast.title}</div>
        {toast.description && <div className="mt-0.5 text-[12px] text-muted">{toast.description}</div>}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="rounded p-0.5 text-faint hover:bg-subtle hover:text-ink"
      >
        <X className="size-3.5" />
      </button>
    </div>
  )
}

export function useToast() {
  return useContext(ToastContext)
}
