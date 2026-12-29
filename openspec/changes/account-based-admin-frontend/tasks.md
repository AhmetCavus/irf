## 1. Account configuration

- [x] 1.1 Resolve one installation target and operator. Test multiple account choices, selected and all-repository grants, and rejection of other installations.
- [x] 1.2 Version managed storage and migrate the prior single selection atomically. Test enabled, paused, imported-only, invalid and unavailable configurations and rollback.
- [x] 1.3 Discover paginated repository metadata and reconcile access changes. Test explicit revocation, incomplete refresh, stale status and disabled-by-default discovery.
- [x] 1.4 Validate inherited policies and overrides. Preview affected repositories, reject stale confirmations and preserve the shared webhook when enabling a second repository.

## 2. Isolated review processing

- [x] 2.1 Verify signed deliveries before dispatch, route by installation and repository IDs, and handle installation events without creating review jobs.
- [x] 2.2 Schedule eligible queues fairly through one worker. Scope credentials and recheck identity, access, pause state and effective policy before publication.
- [x] 2.3 Exercise simultaneous requests with identical PR numbers, delivery replay, restart, pause, revoked access and policy changes during a review. Verify source and publication isolation.

## 3. Administration and visibility

- [x] 3.1 Expose bounded, authenticated views of dashboard metrics, repository status, filtered history and sanitized activity through Yappio. Test retention and redaction.
- [x] 3.2 Build the private React and MUI shell, Dashboard and Connection views. Preserve sign-in, manifest and import routes, session expiry and the existing setup address.
- [x] 3.3 Build Repositories and Settings with eligibility, inheritance, preview, confirmation and independent pause controls.
- [x] 3.4 Build Reviews and Activity with scoped filters, pagination, timestamps, coverage limits, safe errors and GitHub links.

## 4. Verification and rollout

- [x] 4.1 Exercise desktop and mobile layouts, empty and stale states, denied access, reconnect and a two-repository workflow using synthetic GitHub responses.
- [x] 4.2 Verify hosted and standalone builds across all three modes. Record migration and rollback checks, test results and outstanding live checks in the operator documentation.

## 5. Managed review recovery

- [x] 5.1 Preserve usable changed lines when specification context exceeds the configured request budget. Disclose every reduction and keep full deterministic coverage independent of the model.
- [x] 5.2 Show safe review failure stages and HTTP status in Activity. Verify publication and retry behavior on the pending manual review without weakening the publication guard.
- [x] 5.3 Exclude invalid line references without losing independently grounded findings. Disclose discarded references and keep the result incomplete.

## 6. Readable, advisory GitHub reports

- [x] 6.1 Lead with a grounded overview and only high-impact risks. Allow no findings. Keep minor feedback out, retain full-diff access and disclose incomplete review.
- [x] 6.2 Collapse evidence and file details, preserve current report identity and verify in-place formatting on the authorized PR. Leave GitHub merge rules unchanged.
- [x] 6.3 Show a compact, accessible file coverage indicator independent of review validation and merge eligibility.
