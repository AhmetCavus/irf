## Context

A rating step could move the score by ten points. Retries could also change the number of reviewed files. Neither observation tells the maintainer which behavior changed.

## Goals / Non-Goals

Make every lost point traceable. Keep analysis local and advisory. Preserve prior reports and keep the GitHub comment within 2,000 characters. No new database or merge checks.

## Decisions

- IRF assigns fixed weights within proposal match (40), business logic (35) and architecture match (25). The model identifies supported, failed or unknown criteria. Each assessed area needs a reason and a changed implementation anchor. Each failure also needs an impact, a fix and a validated line. Reject unsupported answers, retry once and disclose gaps.
- Divide earned points by assessable points, round once and disclose the denominator. No assessment means no score. CI, material risks and review coverage stay visible independently. Only comparable revisions under this rubric qualify for progress.
- Use bounded, expiring worker memory for validated assessments. Bind reuse to repository and PR, revision, effective policy and route, rubric, context and evidence. Keep authorization, lease, freshness and publication checks. Do not retain prompts, patches or model prose in storage.
- Independently review one fixed synthetic change ten times through local inference without reuse. Measure each result against the median with no trimming or clamping. Report failures and range.

## Risks / Trade-offs

Worker restart, eviction and expired entries require fresh inference. Provider changes invisible to IRF can only be picked up on fresh runs. Partial scores may look optimistic. Display their scope and withhold misleading deltas. One fixture measures consistency on that case only.
