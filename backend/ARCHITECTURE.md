# Architecture

PDF upload → bounded admission → durable document and queued run → worker → native text or PDF → Gemini JSON → field validation → vendor and PO matching → duplicate and reconciliation checks → decision and audit commit → API polling.

If input or provider processing fails, persist a technical failure with no financial decision. If interpretation is incomplete or a procurement control fails, explain the reason and route to AP review. A confirmed block takes precedence. Only the approval transaction records PO consumption.

SQLite stores the actual PDF alongside its hash. Each workspace owns an isolated copy of the seed master data. One application process owns an executor with a bounded queue. The provider runs outside the approval transaction. A fresh write transaction holds the lock from reading balances through writing approval, consumption and decision history. Startup marks interrupted runs failed and retryable.
