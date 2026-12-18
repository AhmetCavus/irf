# IRF — Intelligent Review Focus

**Specification-driven review for human-controlled agentic software development.**

AI coding agents can generate changes faster than humans can meaningfully review them. IRF is designed to help engineers understand what changed, validate the intended scope, and focus their attention on consequential decisions without losing access to the full pull request.

> The Observe prototype runs locally. Fixture verification is available. The live pilot and operator review are pending.

## Why IRF?

Imagine an online checkout that retries a payment after a gateway timeout. The code builds and the happy-path tests pass, but the retry could charge a customer twice. IRF aims to explain the actual change, trace it to the proposal, highlight the relevant payment logic and identify missing verification evidence. The engineer retains the final decision.

## Core capabilities

- **Understand:** PR recap and impact analysis based on actual changes.
- **Validate:** explicit proposal references, specification evolution, acceptance criteria and CI evidence.
- **Focus:** behaviour-based review of consequential changes, with mandatory policy-critical items and full-diff access. Single-file PRs bypass focus selection.
- **Decide:** human checkpoints, critical acknowledgements and corrective prompts. AI findings alone never block merging.

IRF targets self-hosted, local-first operation with GitHub-native review and a private multi-repository inbox. Each repository is analyzed independently. OpenSpec is the first specification adapter. Progressive enforcement begins with Observe mode.

## Architecture and development

- [Architecture and delivery plan](docs/architecture.md)
- [Illustrated architecture overview](docs/architecture-overview-v1.1.pdf) (earlier technical assumptions superseded by the technical baseline)
- [Technical baseline](docs/technical-baseline.md)
- [Architecture decisions](decisions/)
- [C1–C3 diagrams](architecture/)
- [Synthetic payment-retry example](examples/payment-retries.md)
- [First OpenSpec proposal](openspec/changes/observe-proposal-bound-reviews/proposal.md)
- [Run the Observe pilot](docs/observe.md)
- [Acceptance matrix](verification/acceptance-matrix.csv) and [verification results](verification/observe-results.md)

IRF Core is designed to be framework-independent TypeScript. The application uses Yappio, MongoDB and React/MUI. Standalone Docker distribution is planned; Yoster is optional. Required Yappio runtime packages are private, with separate redistribution terms pending. Public source builds of the full application are not yet available.

## Engineering principles

Prioritize, never conceal. Make evidence and uncertainty explicit. Enforce deterministic process rules, not model opinions. Preserve human authority. Do not execute untrusted PR code or send source to unauthorized providers.

Maintained by [Ahmet Cavus](https://github.com/AhmetCavus).
