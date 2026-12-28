# Observe verification · 18 December 2026

## Partial delivery

```text
Proposal: openspec/changes/archive/2026-12-28-observe-proposal-bound-reviews/proposal.md
Tasks: 1.1, 1.2, 1.3, 2.1, 2.2, 2.3, 2.4, 3.1, 3.2, 3.3, 3.4, 4.1
Delivery: partial
Evidence: public typecheck, host typecheck, fixture tests, loopback integration, MongoDB integration, strict OpenSpec validation
```

No requirement changes. The implementation uses one trusted policy, a loopback Ollama-compatible endpoint and pinned GitHub Actions push jobs. This deliberately leaves evidence for synthetic merge revisions unverified.

## Executed locally

| Evidence | Result |
| --- | --- |
| `npm run check` and `npm run check:host` | Both passed with Node 24 and TypeScript 5.9 |
| `npm test` | 25 tests passed across all 16 proposal scenarios and Observe fixtures V-01 through V-15 |
| `node verification/local.integration.ts` | A loopback stub exercised timeout, redirect rejection, response limits and recovery |
| `node server/mongo.integration.ts` with the disposable MongoDB port | Yappio and MongoDB 7 passed concurrent insert, exclusive lease, expiry recovery, idempotent history, canary and TTL index checks |
| `openspec validate observe-proposal-bound-reviews --strict` | Passed |

The checkout test supplied six synthetic paths and controlled model output. The report focused on the payment writer, its test and the checkout caller. It listed the three supporting paths, showed R1 as verified and R2 as unverified, and deferred task 1.3. The known expected set matched. The test proves the handling of structured input. It cannot establish model accuracy or independent human recall.

Fixture logs were captured during a provider exception and a simulated publication failure. The controlled canary was absent from job data, report text, retained records and captured error arguments. The persistence test also checked the stored history and expiry index. Actual TTL deletion time, backup deletion, deployed logging and provider retention remain unmeasured.

## Open evidence

- **4.2** Independent full-diff labels are unavailable. Critical recall, missed issues, false findings and time savings remain unmeasured.
- **4.3** No disposable GitHub App installation was configured for this run. GitHub transport and conflicting revisions were simulated. Live permissions, redelivery, report ownership, outage recovery, required checks and rollback remain unverified. The loopback stub used no production model.
- **4.4** The operator has not recorded a next-slice decision. The pilot remains Observe-only. No branch protection or repository settings changed.

See the [pilot procedure](../docs/observe.md) and [operator scorecard](pilot-scorecard.md). Later-slice matrix entries remain unrun.

## 19 December follow-up · partial delivery for 4.2 and 4.4

The [local comparison](pilot-scorecard.md#compare-a-blind-assessment-with-one-published-review) checks labelled ranges against a published review of the same PR, comparison base, target and head. New history records retain hashed focus paths and a truncation flag. Existing records remain unchanged.

Both TypeScript checks and 27 fixture tests passed. A controlled three-label test identified one line highlight, one selected file without a matching anchor and one file outside focus. A one-file test separated visibility from highlighting. The isolated MongoDB 7 test recovered the comparison data without the original path or source canary.

These are synthetic observations. Independent human misses remain unmeasured. Live GitHub replay, conflicting revisions and outage recovery on a disposable installation remain open under 4.3. No operator decision has been recorded.

## 23 December follow-up · Docker hosting

Partial delivery for tasks 1.1, 1.2, 3.1 and 3.4 of `observe-proposal-bound-reviews`. The operator can select the internal Ollama service for Docker deployments. Loopback remains the default. The local-only requirement is unchanged.

Yoster's manifest discovery recognized IRF, its internal health URL and the shared MongoDB reference. Both Compose configurations resolved. An isolated Docker build and startup with MongoDB 7 and synthetic configuration returned healthy status for IRF. The webhook returned 401 for a bad signature and 204 for a signed ping. The local adapter reached a stub using the private Docker alias `ollama`. Both TypeScript checks, 28 tests and the loopback integration passed.

The test did not use live GitHub, shared MongoDB, the real model or public ingress. Tasks 4.2 through 4.4 remain open.

## 28 December follow-up · Yappio 2.4.0

Partial delivery for tasks 1.2, 1.3, 3.4 and 4.1 of `observe-proposal-bound-reviews`. Yappio now creates the unique key and expiration indexes declared on the review and history collections during startup. The retention policy and stored record format are unchanged.

Both TypeScript checks, all 28 fixture tests, strict OpenSpec validation and the loopback integration passed. On disposable MongoDB 7, both collections had their indexes before the job repository was constructed. Concurrent inserts and claims each had one winner. The worker skipped an active lease, recovered it after expiry and ignored another repository's jobs. Replaying a history entry preserved the original facts and expiration.

A separate upgrade check seeded the previous indexes and synthetic records. Startup reused the indexes, the worker claimed the existing job and the history remained readable. These checks verified the expiration timestamps and TTL configuration. They did not measure deletion timing or access a live pilot database.

## 28 December follow-up · Yoster startup

Partial delivery for tasks 1.1, 1.2 and 4.1 of `observe-proposal-bound-reviews`. Docker rejected missing GitHub bind sources after a successful build. Explicit setup mode allows the operator to verify the host and database before connecting GitHub. Observe remains the default and its review requirements are unchanged.

The Yoster server's Compose client built and started IRF in setup mode. Its internal health request returned 200 with a healthy database and the setup label. The webhook returned 503. Docker reported no mounts or published ports. In a separate disposable stack with synthetic GitHub configuration and the mode omitted, health returned 200, an invalid signature returned 401 and a signed ping returned 204. Both TypeScript checks and all 31 tests passed. No live GitHub installation or external webhook delivery was exercised.

## 28 December follow-up · Webhook path

Partial delivery for tasks 1.1, 1.2 and 4.1 of `observe-proposal-bound-reviews`. The app and ingress now use `POST /webhook` so a dedicated hostname needs no path rewrite. Existing deployments must update the GitHub App URL and ingress together with the server.

Both TypeScript checks, all 31 tests and strict OpenSpec validation passed. In setup mode, internal health returned 200. GitHub redelivered an installation event to the public endpoint and received the expected 503. Public GET, the previous webhook path and public health returned 404. In a separate disposable Observe stack, `verification/webhook.integration.ts` confirmed 401 for an invalid signature and 204 for a locally signed ping.

Rechecking the signature with a reserialized payload from GitHub's delivery history returned 401. This does not establish whether the configured secrets match because signature verification requires the original request bytes. A live signed delivery in Observe mode remains unverified. No review was requested.
