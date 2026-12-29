# GitHub onboarding verification

```text
Proposal: openspec/changes/archive/2026-12-28-github-onboarding-and-configuration/proposal.md
Tasks: 1.1, 1.2, 2.1, 2.2, 3.1
Delivery: final
Evidence: onboarding tests, public and host type checks, strict OpenSpec validation, Docker and browser exercises
```

## Automated checks

- `npm run check`, `npm run check:host`, `npm test` (43 tests), `npm run check:yoster` in setup mode and `openspec validate --all --strict` passed. The public check and tests also passed in a temporary project with only the public dependencies.
- The onboarding tests exercise the manifest, state expiry and replay, import validation, identity changes, scoped discovery, missing permissions, preview expiry, concurrent confirmation, webhook configuration failure, private storage, pause and restart. A regression test checks that the webhook secret goes to GitHub's fixed API URL with the operator's destination in the request body.
- Hosted and standalone Compose configurations resolved for setup, managed and file-based Observe. The Docker image built. In disposable stacks, setup returned 503 and file-based Observe rejected invalid signatures with 401 and accepted a signed ping with 204.

## Managed integration

A local headless browser exercised the Docker image with Yappio, disposable MongoDB and synthetic credentials. The GitHub registration page and API were simulated. The exercise covered administrator login, registration and callback, invalid key rejection, existing App import, repository selection, policy preview, enablement, restart and pause. A valid signed ping returned 204, a changed body returned 401 and the private dashboard reported the accepted delivery. Invalid authorization and a mismatched origin returned 403. The configuration directory and file were owned by the runtime user with modes 0700 and 0600. The API logs contained no synthetic credential or callback-code markers outside the test transport's own trace.

Separately, a read-only check against an existing installation verified App authentication, repository discovery, scoped access, operator and bot identity, and webhook settings. No live App was registered or reconfigured, no live review was initiated, and real registration callbacks and signed deliveries to managed mode remain unverified. These checks do not complete the earlier Observe pilot.
