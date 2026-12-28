## Context

IRF runs one Yappio host, MongoDB review storage and one polling worker. Setup deliberately rejects hooks. File-based Observe reads operator-owned configuration. Public ingress only accepts POST /webhook. The administration boundary must remain private.

## Goals / Non-Goals

Support personal App registration, existing App import, repository selection, policy controls and visible verification in Docker and standalone deployments. Keep one dedicated App and one pinned repository per instance. Multi-tenant administration, managing GitHub organization approvals and editing CI trust bindings are outside this change. File policies remain available for advanced bindings.

## Decisions

- Add explicit managed mode. Bind the private UI to host loopback in Docker. Use Yappio login and current admin profiles, accept only a verified access token, and require same-origin browser requests. Use the private browser origin for the manifest return and an explicit HTTPS origin for delivery. State expires and is consumed once. Never expose a private key through a read endpoint.
- Keep an atomic, owner-only configuration file in a dedicated durable directory. A Docker volume initialized for the runtime UID avoids manual host key permissions. Do not expose credentials through database APIs. Protect volume backups as credentials.
- Use Octokit for App authentication and the existing scoped installation client. Enumerate installations and repository metadata, verify events, effective permissions, operator access and the bot. Recheck a short-lived preview on confirmation. Pin identities. Activation explicitly sets the dedicated webhook secret and URL. A restart verifies the saved selection and webhook configuration before enabling work.
- Serialize configuration mutations in the single instance. Pausing closes intake and stops scheduling. Allow in-flight work to finish before changing settings. Keep the existing review pipeline and signature checks shared across modes.

## Risks / Trade-offs

A compromised host can read volume secrets. The UI requires a trusted local connection or private HTTPS. Replacing webhook settings affects the whole App, so show the destination and require confirmation. GitHub outages can delay startup verification. The page must remain usable for retry. A successful configuration check cannot prove end-to-end delivery. Track successful signature verification independently.

## Migration and rollback

Select managed mode and recreate once. Leave the file-based credentials intact. Pause before rollback and restore the old webhook secret on GitHub if switching back to file mode.
