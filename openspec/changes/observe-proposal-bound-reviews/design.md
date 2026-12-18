## Context

IRF v1 begins with a single maintainer, a selected repository and a CPU inference server. The first useful result is a trustworthy report on a real review surface. The product decisions are recorded in the architecture document in `docs/architecture.md`.

## Goals

- Make user-visible impact and the reason for each focus item easy to check against the diff.
- Keep deterministic evidence and semantic concerns distinguishable, including during failure.
- Preserve the human decision and avoid additional merge conditions.

## Decisions

1. Use a single application with a durable job and generation record. Verify deliveries, reconcile live state and serialize current publication per PR. Read the source at pinned revisions.
2. Parse one repo-relative proposal path and string task IDs. For partial work, assess the selected tasks and standing constraints. If final validation is requested, display “whole-proposal verification pending” until slice 2 implements it.
3. Build the complete inventory before any model request. Inspect protected paths, specification changes, unknown context and tests. Group related implementation and test anchors. A one-file PR bypasses selection.
4. Read trusted evidence independently of inference. Feed the local endpoint a bounded request with the relevant specification and code. Reject unresolvable output anchors. Derive completion from actual processing.
5. Update a single report identified by the App identity and a stored comment ID. Recheck current generation before publication. Retain sanitized links and facts only.

## Risks and mitigations

- A temporary local outage leaves an incomplete assisted review. Show available facts with a retry action and send no cloud request.
- A specification edit can hide drift. Compare with the trusted target and show both versions.
- A stale model result can overwrite a newer report. Use generation validation and reconcile after external writes.
- A model can select a tiny subset that omits an important change. Independently collect mandatory material, disclose coverage, and measure against a full-diff human assessment.

## Rollout

Exercise fixtures first. Install on a disposable repository with no IRF required checks. Confirm report updates, redelivery and outage recovery. Select one pilot repository only after operator review. To stop the pilot, disable its trigger, cancel outstanding jobs and remove the installation if desired. Keep existing repository protections unchanged.

## Technical foundation

Use the TypeScript/Yappio host, MongoDB-backed durable job state, and framework-independent core specified in `docs/technical-baseline.md`. The first slice does not require the inbox UI or public image publication.
