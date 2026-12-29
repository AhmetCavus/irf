## Why

Connecting a self-hosted IRF instance currently requires copying GitHub identifiers, setting file permissions, coordinating a webhook secret and restarting the server. An operator should be able to connect a dedicated App and confirm one repository from a private page.

## What Changes

- Offer managed onboarding alongside explicit setup and file-based Observe. Reuse Yappio administrator authentication.
- Register a new private GitHub App from a manifest or import an existing dedicated App. Discover installations, repositories and the bot. Resolve a named operator and verify permissions.
- Preview a policy, configure local analysis and review settings, then enable manual reviews without rebuilding. Show connection checks, allow pausing and preserve confirmed identities across restarts.
- Keep secrets out of the checkout, client responses and logs. Preserve the existing public webhook and all review constraints.

## Capabilities

### New Capabilities

- `github-onboarding` — Connect an operator-owned GitHub App and manage a single verified Observe configuration.

### Modified Capabilities

None.

## Impact

Affects the Yappio host, Docker packaging, private administration, GitHub App APIs and operator documentation. Uses local persistent storage for credentials and policy. MongoDB remains the review store. No new public administration endpoint, required check, automatic review trigger or merge authority.
