# Account administration verification

This covers [account-based-admin-frontend](../openspec/changes/account-based-admin-frontend/proposal.md), tasks 1.1–1.4, 2.1–2.3, 3.1–3.4, 4.1–4.2, 5.1–5.3 and 6.1–6.3. The previous single-selection limit prevented an operator from managing a second project. The new boundary is one verified installation with explicit per-repository review controls. The App owner and human operator may be different people.

## Automated checks

- `npm run check`, `npm run check:host`, `npm run check --prefix admin` and `npm run build --prefix admin` passed. Install the root and admin dependencies first. The host and admin builds need the private registry for Yappio and its browser client.
- `npm test` passed 72 tests. `tests/account.test.ts` covers migration, rollback, access changes, activity redaction and retention. `tests/onboarding.test.ts` covers identity, pagination, a later page failing, shared hook reuse, overrides and stale confirmations. `tests/managed.test.ts` covers signed installation changes, concurrent requests, replays, queue rotation and the publication guard.
- `openspec validate --all --strict` passed the change and both existing specifications.

## Disposable deployment exercise

Hosted and standalone Compose configurations resolved for `setup`, `managed` and file-based `observe`. Both image builds succeeded. The mode is selected at runtime. Temporary containers used isolated MongoDB, synthetic credentials and a simulated GitHub transport. The host routing configuration and live service were unchanged.

- Yoster's manifest discovery service loaded the IRF manifest in an isolated fixture. The **Open** URL matched the private workspace at `http://127.0.0.1:8101/setup`. Health and management retained their internal Docker addresses. The hosted Compose configuration published port 8101 on loopback only in managed mode.
- The internal webhook integration check returned 503 in setup. File-based Observe rejected an invalid signature with 401 and returned 204 for a signed ping. Managed mode rejected an altered request and accepted a signed ping.
- A headless browser exercised the private page at 1180 × 830 and 375 × 844. It covered the initial empty dashboard, manifest creation and callback, App import, account selection, enabling two repositories, previewing a default change affecting both, all six views and session expiry. Unauthenticated and wrong-origin API requests returned 403. Simulating session expiry removed private content.
- After restart, a simulated GitHub outage kept both entries and the last sync time visible with a warning. Retry, pause, replacement of the test key and confirmed resume succeeded.
- Synthetic jobs and history included an unrelated installation, an unknown repository and the same PR number under both authorized repositories. Account counts, repository searches, pagination, incomplete analysis, report links and full-diff links were checked. Unexpected source fields were absent from the returned data.
- Two simultaneous signed requests for PR 42 with distinct head revisions and a shared delivery ID went through the Yappio host, MongoDB and the single worker. Replaying both requests produced exactly two mock publications in total. The mock checked the full-diff destination and repository separation. Each stored history record matched its own revision and comment ID.

## Yappio administrator sessions

Tasks 3.2, 4.1 and 4.2 cover this follow-up. In a disposable managed deployment, a browser verified that a loopback login issued a Secure, HttpOnly, SameSite=Strict cookie scoped to `/authenticate`. Reload rotated the cookie and opened the dashboard. No access token appeared in web storage. A second tab restored the session, signing out cleared both tabs, and a reload stayed signed out. Removing the cookie also required a new login.

A simulated GitHub registration returned to the workspace and completed the exchange without another login. A two-repository run kept the selected Yoster agent across a reload and removed private content on a simulated 403. A temporary loopback HTTPS proxy with a test certificate and a 45-second access token exercised automatic renewal. The browser accepted the test certificate for this check only.

On the managed host, loopback login, reload, cookie rotation and two-tab sign-out passed. LAN HTTP still served the dashboard after login. A synthetic LAN browser test confirmed that plain HTTP receives no session cookie and requires sign-in after reload. The public setup path returned 404 and the saved account remained paused.

## Yoster app connections and private LAN access

- Yoster's app connection service recognized the optional IRF settings file on the Compose `api` service. `node server/agent.integration.ts` exercised `yappio-ai` against a synthetic agent. It checked the selected connection, structured streaming, credential handling, private destination checks, size limits, timeout, redirect rejection and incomplete output. `node verification/local.integration.ts` passed the compatibility checks.
- A disposable browser saved an arbitrarily named connection as the account default, signed back in and verified the selection persisted. No live agent was selected. A real review against an operator-approved agent remains to be verified.
- A separate managed deployment retained its saved GitHub account with reviews paused. Both loopback and the selected private LAN address served sign-in. A browser reached the dashboard and agent selector over the LAN address. Anonymous and wrong-origin API requests returned 403. The dedicated port rejected unrelated routes, the public setup path returned 404 and a separate Docker network namespace reached the login page. Access from the operator's dev machine remains unverified.

## Managed review recovery

- **5.1** A read-only check on a real review with 68,138 bytes of specification input produced a 31,598-byte agent request within the 32,000-byte limit. It retained 45 of 45 criteria and 9 of 10 usable patches across 14 changed files. Unchanged requirement bodies were omitted from the agent request. The check used a stub for generation. The selected live agent separately returned a validated group on a synthetic two-line change. The schema omits a JavaScript-specific Unicode pattern that failed on the local backend. IRF still applies it to incoming prose.
- **5.2** A live retry recorded HTTP 403 while posting a GitHub comment. The installation granted Issues write and Pull requests read. The new build checks for Pull requests write before reviewing, scopes read and publish tokens separately and retains the pending request while access is blocked. The browser displayed the installation warning, stage, status and pending PR. After the owner approved Pull requests write, the pending job published one comment in about 25 seconds. The dashboard recorded one incomplete report and no waiting jobs. The report contained no validated model findings.
- **5.3** A read-only replay found one invalid line among ten references. Regression tests verify that supported references survive, unsupported file sides are excluded and copied source still invalidates the response. A live read-only replay with the deployed build retained one finding with three valid references, excluded one invalid reference and covered nine patches within a 31,761-byte request. The published comment was left intact. Missing proposal metadata, unavailable patches and reduced context still require explicit coverage warnings.
- A disposable two-repository run used 70 KB of standing specification text, a synthetic structured agent, duplicate deliveries and a simulated HTTP 403 on each first publication. Each repository published one mock report on retry. Activity showed the failure stage and HTTP status without the canary error payload. Reviews showed the reduced context warning on both reports.

## Readable review reports

- **6.1** Automated cases cover zero findings, excluded low and medium severity suggestions, invalid references, source protection and a simulated trusted CI failure. An unsupported finding prevents an all-clear even with a valid overview. On the deployed service, two synthetic examples yielded short overviews. The rendered report omitted a medium concern about accepting zero and highlighted a high-impact currency conversion error. Neither trial posted to GitHub.
- **6.2** Updated one authorized report in place with a description and manual check drawn from the PR. Its comment ID and incomplete status were preserved. All 45 criteria without check mappings remained available in the details. No new review ran. Tests cover oversized reports and the full-diff link.
- **6.3** GitHub's rendered HTML confirmed the coverage bar, text count, collapsed details and full-diff link. Nine of fourteen files fit in the original request. The result could not be validated. The progress test verifies that these counts remain independent.

## Migration and remaining checks

Temporary directory tests exercised enabled, paused, imported-only, malformed and unverifiable configurations. A failed hook check left the old file untouched and reviews off. A successful migration preserved the previous effective policy, wrote a mode 0600 backup and left new repositories disabled. Restoring that backup recovered the original configuration. See the [operator rollback procedure](../docs/github-onboarding.md#pause-upgrade-and-recover).

The live check covered one repository. Before wider rollout, verify backup recovery on the target host and a manual request on each of two disposable repositories. Check report targets, coverage, full-diff access and pause behavior. Email OTP delivery and live local inference were outside the synthetic exercise.
