# Test report

This report records the standalone frontend handoff. The [final integration report](../INTEGRATION_REPORT.md) has the newer suite and same-origin results.

Run on 2026-11-29 (Windows 11, Node 24.21, Microsoft Edge via Playwright).

| Check | Command | Result |
| --- | --- | --- |
| Type check | `npx tsc -b` | Pass (strict, `noUncheckedIndexedAccess`) |
| Production build | `npm run build` | Pass. The main chunk is 126 kB gzip; the run workspace and pdf.js are lazy-loaded |
| Unit and component | `npm test` | **37 / 37 passed** (4 files) |
| E2E, real backend | `npx playwright test e2e/real-backend.spec.ts` | **5 / 5 passed** |
| E2E, decision screens | `npx playwright test e2e/decision-states.spec.ts` | **3 / 3 passed** |
| Mocks absent from bundle | search `dist/` for test modules | None found |

## Coverage of required scenarios

| Requirement | Where |
| --- | --- |
| Dashboard populated from API, empty dashboard | `pages.test.tsx` › Dashboard; E2E dashboard |
| Upload validation (type, empty, corrupted header) | `pages.test.tsx` › rejects non-PDF and corrupted files; E2E upload page |
| Successful upload navigation, no duplicate POST on double click | `pages.test.tsx` › uploads a PDF once |
| Live polling, completion, polling stops | `run.test.tsx` › polls while running… |
| Browser refresh during execution | `run.test.tsx` › resumes the live view…; E2E reopens the run URL |
| Temporary API failures and reconnect | `run.test.tsx` › keeps data visible and reconnects |
| Approved / Review / Rejected / Technical failure | `run.test.tsx` › Decisions; E2E real failure path |
| Missing invoice fields | `run.test.tsx` › E4 |
| PO candidate display | `run.test.tsx` › E3; E2E E3 |
| Partial invoice visualisation | `run.test.tsx` › E2; `pages.test.tsx` › Purchase orders; E2E E2 |
| PDF preview | Submit and run tests (pdf.js mocked in jsdom); real pdf.js render asserted in E2E |
| Workspace header propagation | `client.test.ts`; header asserted on every poll and on the document fetch |
| Fixture download and upload | `client.test.ts`; `pages.test.tsx` › processes a fixture; E2E process fixture |
| Search and filters | `pages.test.tsx` › History |
| Contract violations surfaced | `lib.test.ts` › contract decoding; `run.test.tsx` › surfaces API contract violations |
| Narrow viewport | E2E: no horizontal overflow at 390 px on all pages and on a run page |

## Defects found and fixed during verification

1. **Double click sent two POSTs.** Fixed with a synchronous single-flight guard plus a per-submission idempotency key.
2. **The PO consumption bar rendered empty.** The inner flex container had no width. Fixed.
3. **802 px document width on phones.** `sr-only` labels escaped the scrolling stage strip. Scroll containers are now `relative`.
4. **Fixture ordering.** The real API numbers `sequence` per scenario, so fixtures are now grouped by scenario.
5. **Failed runs showed later stages as "Pending".** They now read "Not reached".
6. **Non-approved amounts could read as consumed.** They are now labelled "not consumed" and "Headroom if approved".

## Not covered

- Real Approved, Review and Rejected decisions from the live backend. They require a Gemini key, which is not configured in this environment. Those screens were verified with contract-shaped, test-only mocks in Vitest and Playwright.
