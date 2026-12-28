# Account-based administration for IRF

## Why

One operator needs to follow the status and recent activity of every repository available through one GitHub account. Managed onboarding currently saves a single selection, so connecting another project would require a separate deployment and another round of setup.

## What Changes

- Keep one operator, GitHub App and account installation per instance. Discover all repositories granted to that installation, including installations with all-repository access. Keep newly discovered repositories disabled for review.
- Extend the private Yappio admin experience with a React and MUI frontend. Provide Dashboard, Connection, Repositories, Reviews, Activity and Settings views.
- Show the last successful sync, webhook deliveries, independent review status, failures and links to the relevant GitHub PRs. Distinguish stale information from a successful empty result.
- Add account defaults, repository overrides, individual enable and pause controls, and an account-wide pause. Keep one bounded review worker and isolate each repository's policy, data, tokens and analysis.
- Preserve the existing managed selection through a verified migration. Keep setup and file-based Observe compatible.

## Capabilities

### New Capabilities

- `account-administration` — Monitor and configure a single GitHub account, its repository policies and its operational activity from a private workspace.

### Modified Capabilities

- `github-onboarding` — Replace the one-repository activation limit with explicit enablement of multiple repositories under one verified installation. Preserve manual review requests and administrator confirmation.

## Impact

Changes the private admin interface, managed configuration format, GitHub discovery, webhook routing, worker scheduling and Yappio persistence for sanitized activity and review history. The restriction on combining source contexts remains in force. No multi-tenancy, cross-repository analysis, autonomous review requests, new public management routes, cloud inference or merge authority.

## Rationale

Operators already manage app connections through Yoster. Tasks 1.4 and 3.3 use those named connections for optional inference so individual model URLs and keys stay outside IRF settings. Tasks 3.2 and 4.2 include optional access from a trusted development LAN because a loopback shortcut resolves on the browser's own machine. Administration stays private, requires authentication and defaults to loopback. Only the webhook has public ingress.
