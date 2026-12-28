## 1. Account configuration

- [ ] 1.1 Resolve one installation target and operator. Test multiple account choices, selected and all-repository grants, and rejection of other installations.
- [ ] 1.2 Version managed storage and migrate the prior single selection atomically. Test enabled, paused, imported-only, invalid and unavailable configurations and rollback.
- [ ] 1.3 Discover paginated repository metadata and reconcile access changes. Test explicit revocation, incomplete refresh, stale status and disabled-by-default discovery.
- [ ] 1.4 Validate inherited policies and overrides. Preview affected repositories, reject stale confirmations and preserve the shared webhook when enabling a second repository.

## 2. Isolated review processing

- [ ] 2.1 Verify signed deliveries before dispatch, route by installation and repository IDs, and handle installation events without creating review jobs.
- [ ] 2.2 Schedule eligible queues fairly through one worker. Scope credentials and recheck identity, access, pause state and effective policy before publication.
- [ ] 2.3 Exercise simultaneous requests with identical PR numbers, delivery replay, restart, pause, revoked access and policy changes during a review. Verify source and publication isolation.

## 3. Administration and visibility

- [ ] 3.1 Expose bounded, authenticated views of dashboard metrics, repository status, filtered history and sanitized activity through Yappio. Test retention and redaction.
- [ ] 3.2 Build the private React and MUI shell, Dashboard and Connection views. Preserve sign-in, manifest and import routes, session expiry and the existing setup address.
- [ ] 3.3 Build Repositories and Settings with eligibility, inheritance, preview, confirmation and independent pause controls.
- [ ] 3.4 Build Reviews and Activity with scoped filters, pagination, timestamps, coverage limits, safe errors and GitHub links.

## 4. Verification and rollout

- [ ] 4.1 Exercise desktop and mobile layouts, empty and stale states, denied access, reconnect and a two-repository workflow using synthetic GitHub responses.
- [ ] 4.2 Verify hosted and standalone builds across all three modes. Record migration and rollback checks, test results and outstanding live checks in the operator documentation.
