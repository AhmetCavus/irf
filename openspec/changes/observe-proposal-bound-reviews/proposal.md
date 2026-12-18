# Observe proposal-bound reviews

## Why

The maintainer spends too much time reconstructing agent intent from large PRs. Test whether a local review can explain the actual change and expose consequential decisions while the maintainer keeps control of the merge.

## What Changes

- Accept a manual `/irf review` in a selected, ready GitHub PR with an explicit OpenSpec proposal and task declaration.
- Read the trusted baseline, candidate and existing CI evidence. Produce a short recap, behavioural focus groups, coverage limits and direct code references.
- Update a single GitHub report and retain sanitized structured history.
- Keep the entire pilot in Observe. Include diagnostics for work that would fail deterministic checks later.

## Capabilities

### New Capabilities

- `pr-review` — Review one proposal-bound PR revision under the Observe policy.

### Modified Capabilities

None.

## Impact

A self-hosted GitHub App needs selected-repository read access, a report publication channel, durable run state and a local inference endpoint. Repository owners keep their current merge rules. This change excludes enforced checks, automated code execution, inbox UI, dependency scanning, external model calls and agent dispatch.

## Acceptance

The scenarios in `specs/pr-review/spec.md` define the pilot. Demonstrate them with controlled fixtures and a disposable GitHub repository before selecting a real pilot repository. Report observations and gaps without changing branch protection.
