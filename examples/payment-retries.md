# Synthetic fixture · Online checkout PR #42

All paths, revisions, checks and outcomes are illustrative, not live findings.

## PR body

```text
Proposal: openspec/changes/safe-payment-retries/proposal.md
Tasks: 1.1, 1.2
Delivery: partial
Evidence: retry-success, retry-response-lost
```

Target `b00f101` · head `a17c9e2` · baseline and candidate identical · approved workflow `payment-tests` · Observe.

| Task | Criterion | Input evidence |
| --- | --- | --- |
| 1.1 | R1: retry a transient payment failure | `retry-success` passed on this head |
| 1.2 | R2: a lost response must not cause duplicate charges | `retry-response-lost` missing |
| 1.3 | R3: reconcile unresolved payment status | Deferred |

| File and head lines | Observed change | Expected presentation |
| --- | --- | --- |
| `src/payments/PaymentService.ts:41–52` | New idempotency key on retry | In focus, protected path, IRF-042 |
| `tests/PaymentService.test.ts:66–83` | Tests retry success only | Same behaviour group |
| `src/application/CheckoutService.ts:88–101` | Propagates ambiguous payment status | Second focus group |
| `src/ui/CheckoutLabels.ts:9–11` | Error wording | Supporting |
| `tests/fixtures/PaymentData.ts:12–16` | Input samples | Supporting |
| `docs/checkout.md:15–21` | Retry documentation | Supporting |

## Expected report

The gateway may have processed the initial request before the response was lost. A fresh idempotency key on retry may cause a second charge. Inspect the key lifecycle and ambiguous status handling. R1 is supported by current test evidence; R2 lacks required evidence; R3 is deferred. Six paths inventoried, three in focus. Gateway-specific guarantees remain unverified. A live report links to all paths, proposal, CI and full diff. Observe does not block merging.

## Replay variations

- One-file PR: full change, no focus selection; retain policy flags.
- Current passing R2 test: contract may pass, but advisory concern remains; Enforce still requires critical acknowledgement.
- Remove R2 without rationale: show original guarantee and missing rationale.
- New head after acknowledgement: old acknowledgement does not authorize the new revision.
- Final delivery before R3 is complete: show pending final verification in pilot; require R3 evidence once final validation is implemented.
