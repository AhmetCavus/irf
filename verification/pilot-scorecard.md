# IRF pilot scorecard

Copy one row per reviewed PR. Use a separate blind human assessment of the whole diff as the baseline. Strip source content and private identifiers from any shared export. All fields below are unmeasured.

| Repository alias · PR · head | Mode | Files · changed lines | Critical labelled · surfaced · missed | Focused lines or bypass | Findings confirmed · rejected · unresolved | Actual violations · detected · false holds | Baseline · assisted minutes | Queue · inference · total seconds | Route · cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| — | — | — | — | — | — | — | — | — | — |

## Calibration

- Label critical behaviour before reading IRF’s selection. Record each miss and its impact.
- Count highlighted risks separately from access to a complete diff. Keep one-file bypasses outside the focus ratio.
- Record unknowns, elapsed timeouts and missing denominators explicitly. Never convert “unmeasured” to zero.
- For each potential hold, identify the exact rule and whether the operator agrees with its application.
- Record latency separately from active human time. Use comparable PR sizes when interpreting results.

## Operator decision

| Check | Evidence or open issue |
| --- | --- |
| All deterministic scenarios replayed | — |
| Critical omissions and false holds investigated | — |
| No stale or unauthorized action accepted | — |
| Local-only data path and storage inspected | — |
| Required check source, bypass rules and outage recovery tested | — |
| Rollback tested on disposable repository | — |
| Current mode, proposed mode, operator, date and reason | — |

There is no automatic promotion. Retain the last verified level if the evidence is insufficient.
