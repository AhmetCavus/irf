# Stable evidence-based scoring

[OpenSpec proposal](../openspec/changes/stable-evidence-based-scoring/proposal.md) · [Tasks 1.1–1.3](../openspec/changes/stable-evidence-based-scoring/tasks.md)

## Repeat requests

The worker test submits ten requests for the same synthetic PR. All ten produce identical reports. The first request runs three inference calls. The remaining requests use validated results. Publication authorization still runs ten times. The test then revokes access and checks that the worker publishes only the stale notice.

Input changes, invalid assessments, expiration and eviction have separate tests. Storage retains numeric score contributions. The cache and its validated text stay in worker memory. Restarting the process, changing the review inputs or missing an assessment can cause a new inference call.

## Independent benchmark

Run `node server/stability.integration.ts reviewer` from the repository root with the host dependencies installed and a configured local agent connection. The argument selects the connection. The benchmark calls the same review passes directly, bypasses the worker cache, uses synthetic data and has no GitHub client. The implementation under review is text only.

Each run reviews the same checkout change. The retry preserves the original payment key. Target guidance says the payment service deduplicates charges using that key. The benchmark requires ten numeric scores, one reviewed patch and a supported result in each of the three areas on every run. Each score must be within five points of the median. Incomplete categories fail the benchmark even when every displayed total is identical.

## Results on 29 December 2026

The final independent batch on implementation commit `e4a8ad4` passed. All ten reviews assessed the single patch and supported at least one check per area. Each assessed point was earned. Median score was 100 and maximum absolute deviation was 0. Every review was partial.

| Run | Proposal assessed / 40 | Logic assessed / 35 | Architecture assessed / 25 | Total assessed / 100 | Score / 100 |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 12 | 30 | 25 | 67 | 100 |
| 2 | 12 | 25 | 25 | 62 | 100 |
| 3 | 12 | 17 | 25 | 54 | 100 |
| 4 | 12 | 17 | 25 | 54 | 100 |
| 5 | 12 | 27 | 25 | 64 | 100 |
| 6 | 12 | 17 | 10 | 39 | 100 |
| 7 | 12 | 25 | 25 | 62 | 100 |
| 8 | 12 | 35 | 18 | 65 | 100 |
| 9 | 12 | 17 | 18 | 47 | 100 |
| 10 | 12 | 20 | 22 | 54 | 100 |

## Interpretation

This is a repeatability check on one positive fixture. It does not measure recall on defective changes. A normalized 100 means no confirmed deductions among the assessed criteria. Different amounts of coverage can yield that same score. The GitHub report and the admin card show coverage separately.

Earlier experiments showed why the additional checks matter. The first batch ranged from 72 to 100 and missed whole categories. A later batch returned ten scores of 100 but only seven had all three categories. A schema experiment also exposed a local provider incompatibility with unique array items. The implementation validates duplicates in Core.

## Engineering checks

- All 131 tests passed. Deterministic fixtures exercise confirmed deductions, disagreement across tasks, unavailable assessments, progress suppression and the 2,000-character comment limit.
- Core, host and admin TypeScript checks, the admin build, Yoster validation and strict OpenSpec validation passed.
- Local agent transport and loopback integration checks passed. The disposable MongoDB integration check passed for review history, leases, replay, isolation and retention.
- Browser checks with synthetic records passed at 375 and 1180 pixels for the current and both earlier scorecards. The private dashboard shows the assessable point count before expanding the breakdown.
- The local reviewer evaluated synthetic inputs in memory. No reviewed PR code was executed and no existing GitHub report was changed.
