# Technical baseline

Status: product and deployment direction agreed; detailed implementation and licensing review pending.

## Decisions and constraints

| Record | Direction | Status |
| --- | --- | --- |
| ADR-021 | Yappio application framework, Node.js/TypeScript, React/MUI inbox; framework-independent IRF Core | Accepted |
| ADR-022 | Yoster optional; standalone Docker Compose supported | Accepted |
| ADR-023 | Public prebuilt IRF Docker image including required private Yappio runtime | Accepted in principle; licensing and redistribution review required |
| ADR-024 | Build from a reviewed revision in the existing trusted development environment; private npm access using BuildKit secrets | Proposed operational detail |
| ADR-025 | Versioned GHCR images | Proposed distribution mechanism |
| ADR-026 | Public core CI separated from trusted full release builds | Proposed operational detail |

MongoDB replaces the earlier relational-store candidate. The job processor uses durable leases and revision-scoped records in MongoDB. Start with one concurrent inference job. No Redis, new host implementation, separate release repository, dedicated build directory, or LangGraph service is needed initially.

```mermaid
flowchart TD
  GH[GitHub App API and webhooks] --> API[Yappio API and bounded worker]
  UI[React/MUI private inbox] --> API
  API --> CORE[Framework-independent IRF Core]
  API --> DB[(MongoDB)]
  CORE --> LLM[Configured inference endpoint]
  API --> GH
  HOST[Optional Yoster] -.-> API
```

## GitHub adoption

Each self-hosted operator registers a dedicated GitHub App. Managed mode pins one installation account. GitHub may grant selected or all repositories. IRF requires explicit repository enablement in both cases. The webhook points to that instance, not a centralized service. Verify raw-body signatures; persist and deduplicate jobs before acknowledging deliveries; use scoped installation tokens; recheck current PR state before publishing. Initial integration uses Octokit. Read contents and CI evidence, publish PR reports/checks; no source writes, approvals, merges or administration privileges. Verify exact permissions and events during implementation. The private React and MUI workspace supports manifest registration and existing App import. GitHub-native critical acknowledgements require separate agent and human credentials.

## Build and public distribution

Build the approved IRF revision using the existing trusted development environment and its private Verdaccio access. Mount registry credentials as BuildKit secrets; never include them in the image, repository, build arguments or logs. Use multi-stage builds; inspect layers, dependencies and final image for unintended private files or credentials. Publish only tested, versioned images to GHCR after redistribution rights are checked. The public image is not yet available. External users will configure their own MongoDB, GitHub App and inference endpoint without Yoster or Verdaccio access.

Bundled Yappio runtime is inspectable by recipients. The Yappio source repository and package registry remain private. Public IRF Core should build and test independently with public dependencies. The full application cannot be described as fully open source or independently source-buildable while required Yappio components remain unavailable. Specify separate runtime terms and audit dependency licenses before publishing code or images. Never place a persistent general-purpose runner for untrusted public PRs on the development host.

## Scope and implementation status

The first deliverable is a manual proposal-bound review in Observe mode. No code, infrastructure, app registration, images or pilot measurements exist in this baseline. The older PDF overview is retained for its product narrative; this document and the architecture Markdown supersede its earlier runtime/database assumptions.
