# Account administration design

## Context

PR #5 introduced a private Yappio setup page, an owner-only volume, a signed webhook and one managed selection. The GitHub adapter currently skips installations with all-repository access. Jobs already use installation and repository prefixes. Published history already carries both IDs and a comment ID. AD-001, AD-007, AD-012 and AD-015 support a private inbox over isolated repositories.

## Goals / Non-Goals

One maintainer connects one GitHub account, sees the last successful updates and manages independently enabled repositories. The account is the target of an installation, which may differ from the App owner and the human operator. No additional tenants, separate identity provider, cross-repository code analysis, automatic merges or unbounded worker pool.

## Decisions

### One connection, many independent repository policies

Use the verified App identity to enumerate installation targets. When several exist, show only the account choices until one is confirmed. Bind the installation ID, account ID, App ID, bot ID and human operator ID. Fetch paginated repository metadata for that installation only. Accept both selected and all-repository grants. Issue repository-scoped review tokens only for enabled repositories. Keep the existing manual command, authorization checks and full-diff links.

Version the managed configuration. Store one account configuration, explicit defaults and repository entries keyed by stable numeric ID. Separate inherited fields from explicit empty lists and disabled local inference. Account credentials, identity, Observe mode and inference host cannot be overridden. Merge allowed fields and validate each effective policy using the existing parser. Show changed repositories and require a fresh confirmation bound to the configuration version. Update the webhook once per connection.

Managed inference uses the host's optional Yoster app connection file and `yappio-ai`. Only the administrator sees the available connection names. A policy pins a selected name, with no fixed alias. The adapter checks the private destination and requests stateless structured output. An unavailable agent leaves analysis incomplete. Previously confirmed direct-model settings stay readable. Replacing them requires a preview and confirmation.

### Reconciliation and review safety

Use complete inventory snapshots. Refresh on connection, on demand and following authenticated installation changes. Coalesce invalidations and retry transient failures with bounded backoff. Preserve last known results with a stale indicator. Explicit revocation immediately suspends affected work. Require live authorization before processing and publishing. Treat account suspension as account-wide. Never reassign settings by name after a transfer or deletion.

Validate the raw signature once before dispatch. Resolve the installation and repository IDs to an enabled policy and verify the full name. Route into the existing review services. Use one fair scheduler over eligible repository queues and keep credentials scoped to each repository. Recheck the policy version, active flags, access and revision before publishing. Pausing one repository must not drain another. Account pause overrides local enabled flags without erasing them.

### Private UI and data

Build the React and MUI frontend as static assets served by the Yappio host. Reuse its administrator access checks, origin protection, existing manifest callback, sign-in and import flow. Keep the setup URL as a compatible entry point. Bundle assets locally and preserve Docker and standalone startup. Only POST /webhook is public. The managed admin port serves the sign-in flow, callback, workspace and authenticated operations. Bind it to loopback and optionally an operator-selected private IPv4 address. Match each request to its configured host and require same-origin writes.

- Dashboard shows connection health, counts, pending work, recent failures and timestamps. Display unavailable and stale states separately.
- Connection shows the installation target, permissions, webhook destination, last accepted signed delivery and sync status. Provide refresh, revalidation and account pause.
- Repositories shows searchable and filterable inventory, eligibility, overrides, and verified enable or pause actions.
- Reviews links to the GitHub PR, report and full diff from scoped review facts. Show incomplete analysis explicitly.
- Activity shows time, repository, event category, outcome and safe reasons with filtering and pagination.
- Settings previews inherited defaults and overrides with affected repositories before confirmation.

Query existing Yappio job and history records using installation and repository scope. Aggregate only sanitized operational facts. Persist bounded activity metadata through Yappio with expiry and scoped indexes. Do not retain source, raw deliveries, exception text, prompts, keys or tokens. Keep secrets in the existing private volume. Use paginated reads and modest polling while visible.

## Risks / Trade-offs

An all-repository grant increases the accessible metadata surface. The explicit local enable list remains authoritative. Fair scheduling may increase latency during bursts but preserves the one-slot CPU budget. Expired history cannot establish lifetime totals, so label count windows. Do not promise repository freshness during a GitHub outage.

## Migration and rollback

Read the previous format and verify the installation target against GitHub before committing the new version. Preserve the existing repository's effective policy as explicit overrides and its enabled or paused intent. Leave unconfigured and imported-only connections pending. If verification fails, keep the old configuration intact and reviews off. Save an owner-only backup and replace the file atomically. For rollback, pause the account, stop the instance, restore the previous configuration with the previous image and verify access before resuming. No deletion of jobs or history is required.

### Managed review recovery

A live review exposed two gaps in tasks 2.2, 3.1 and 3.4. Repeated requirements could consume the entire model budget, and retries hid the failing operation. Preserve the configured limit and full inventory, prioritize changed lines and relevant intent in the bounded request, and mark omitted context as incomplete. Persist only allowlisted diagnostic categories and validated HTTP status codes. Keep manual authorization, revision checks and the single report per PR unchanged.

GitHub refused publication on a pull request with HTTP 403 under the previous Issues write grant. Use Pull requests write for report comments and reduce Issues to read. Require installation owner approval, keep all reads on a read-only token, and issue a separate single-repository publication token only at the comment write. This grants no new IRF action or merge authority.

A live replay produced one invalid line among ten references. Reject each reference outside the submitted changed lines. Retain the finding only if every cited file and side still has valid support. Never guess a nearby line. Count discarded references, record incomplete coverage and keep rejecting malformed responses and copied source.

The agent schema constrains generated prose to plain ASCII letters, digits and a small set of punctuation. This avoids JavaScript Unicode property escapes unsupported by the local structured output engine. IRF continues to validate the response independently, including rejection of source fragments and links.

### Readable, advisory reports

A live review showed 45 repetitions of the same missing check mapping before a reader could see the result. The operator requested a human overview with only crucial concerns. Separate the description of the change from findings so a review can return zero risks. Ask for concrete high-impact failures, omit routine style and minor suggestions, and keep unverified criteria distinct from failed checks. Keep incomplete coverage and the full diff visible. A collapsed section preserves file links, proposal details and deterministic evidence. A labeled bar counts files included in the request, even when output validation fails. A live agent trial cut an overview off mid-sentence. Limit each field to one complete sentence of up to 156 characters and require a changed-line reference for the overview. IRF continues to post one advisory comment and never files a change request or changes merge rules.
