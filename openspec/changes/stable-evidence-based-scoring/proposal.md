## Why

Unchanged code received 50 and 68 on successive reviews. Coarse model ratings and penalties for reviewer failures make those numbers hard to trust. Maintainers need to know which behavior lost points and how much IRF could assess.

## What Changes

- Replace live five-level grades and coverage multipliers with weighted checks grounded in implementation evidence. Preserve old scorecards in history.
- Reuse validated results for identical review inputs. Retry incomplete assessments.
- Separate quality from coverage, link material deductions to code and suggest a fix.
- Measure variation across ten independent reviews of the same synthetic PR.

## Capabilities

### Modified Capabilities

- `pr-review` gains reproducible advisory scores and a repeatability check.

## Impact

IRF Core, the review worker, GitHub reports and private review history change. Observe authority and the local inference boundary remain unchanged. This supersedes coverage penalties and rating labels in the earlier proposal-review-scorecards change.
