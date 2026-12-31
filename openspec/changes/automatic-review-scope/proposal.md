## Why

A review examined 22 files and still produced no score. The description named the OpenSpec change in ordinary prose, and the same PR introduced its checklist with twelve completed tasks. IRF required a four-field declaration or an existing unchecked line for every task. A missing scope then suppressed the independent implementation assessments.

## What Changes

- Recognize one active proposal named in prose or introduced by the PR, and validate newly added checklists against the pinned head.
- Use only checked tasks supported by the diff. Keep inferred reviews partial and identify the source.
- Score supported business logic and architecture evidence even when proposal match is unavailable.
- Keep ambiguous and incomplete inputs visible without treating inferred intent as verification.

## Capabilities

### Modified Capabilities

- `pr-review` gains automatic partial scope and independent scoring.

## Impact

IRF Core, the review worker and GitHub reports change. No new permissions, services or persisted source are needed. This extends AD-002 for advisory Observe reviews. Explicit declarations remain authoritative and only the issuer can request final delivery.
