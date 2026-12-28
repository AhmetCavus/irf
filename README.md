# IRF — Intelligent Review Focus

**Specification-driven review for human-controlled agentic software development.**

AI coding agents can generate changes faster than humans can meaningfully review them. IRF is designed to help engineers understand what changed, validate the intended scope, and focus their attention on consequential decisions without losing access to the full pull request.

> The Observe prototype runs with [Yoster or standalone Docker Compose](docs/observe.md#docker-with-yoster). The live pilot and operator review are pending.

## Why IRF?

Imagine an online checkout that retries a payment after a gateway timeout. The code builds and the happy-path tests pass, but the retry could charge a customer twice. IRF aims to explain the actual change, trace it to the proposal, highlight the relevant payment logic and identify missing verification evidence. The engineer retains the final decision.

## Core capabilities

- **Understand:** PR recap and impact analysis based on actual changes.
- **Validate:** explicit proposal references, specification evolution, acceptance criteria and CI evidence.
- **Focus:** behaviour-based review of consequential changes, with mandatory policy-critical items and full-diff access. Single-file PRs bypass focus selection.
- **Decide:** human checkpoints, critical acknowledgements and corrective prompts. AI findings alone never block merging.

Managed IRF connects one GitHub account to a private administration workspace. Discover the repositories granted to the App, enable reviews independently and follow activity in one inbox. Each repository is analyzed independently. OpenSpec is the first specification adapter. Progressive enforcement begins with Observe mode.

## Architecture and development

- [Architecture and delivery plan](docs/architecture.md)
- [Illustrated architecture overview](docs/architecture-overview-v1.1.pdf) (earlier technical assumptions superseded by the technical baseline)
- [Technical baseline](docs/technical-baseline.md)
- [Architecture decisions](decisions/)
- [C1–C3 diagrams](architecture/)
- [Synthetic payment-retry example](examples/payment-retries.md)
- [Archived Observe proposal](openspec/changes/archive/2026-12-28-observe-proposal-bound-reviews/proposal.md)
- [Pull request review specification](openspec/specs/pr-review/spec.md)
- [Connect GitHub and manage repositories](docs/github-onboarding.md)
- [Run the Observe pilot](docs/observe.md)
- [Acceptance matrix](verification/acceptance-matrix.csv) and [verification results](verification/observe-results.md)

IRF Core is framework-independent TypeScript. The Observe API and worker use Yappio and MongoDB. Yoster is optional. Both Docker builds and direct Node.js startup require private Yappio package access. A public image is pending redistribution review.

## Engineering principles

Prioritize, never conceal. Make evidence and uncertainty explicit. Enforce deterministic process rules, not model opinions. Preserve human authority. Do not execute untrusted PR code or send source to unauthorized providers.

Maintained by [Ahmet Cavus](https://github.com/AhmetCavus).
