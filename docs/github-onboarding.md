# Connect GitHub to IRF

Use this flow for one dedicated GitHub App, one installation account and one human operator. One instance can review multiple repositories granted to that installation. Start with a disposable repository. You can import the App you already registered. Keep the existing file-based workflow for trusted CI job mappings or custom inference settings.

## Start the private page

1. Set `IRF_MODE=managed` in the private root `.env`. Keep your existing MongoDB connection, JWT secret and Yappio admin settings. On a new deployment, start from `.env.example` and replace the empty host secrets. Managed mode needs no GitHub files or environment secrets.
2. Follow the [Yoster build instructions](observe.md#build-and-start) or [standalone Compose instructions](observe.md#standalone-docker-pilot). Recreate the container once when changing modes. Keep the public HTTPS route limited to `POST /webhook`.
3. In Yoster, choose **Open** on the **Intelligent Review Focus** card, or visit [the private workspace](http://127.0.0.1:8101/setup). The shortcut uses the browser's loopback address. For remote access, use the optional private LAN binding below or keep this SSH tunnel open.

   ```sh
   ssh -N -L 8101:127.0.0.1:8101 user@your-docker-host
   ```

4. Sign in with an IRF Yappio administrator account. On a fresh database the default login is `admin` and the initial password comes from `INITIAL_ADMIN_PASS`. Changing the environment does not reset an existing password.

On loopback or private HTTPS, Yappio restores your session after a reload or a GitHub redirect. The browser keeps the access token in memory and sends a secure, HTTP-only cookie to renew it. **Sign out** ends the session across tabs on that origin. If your session expires or your administrator role is removed, IRF asks you to sign in again.

By default, Docker publishes the managed workspace on host loopback. To allow other devices on a trusted LAN, set `IRF_ADMIN_LAN_IP` in the host's private `.env` to its wired private IPv4 address. Recreate the API container and open `http://<host-lan-ip>:8101/setup` from the other device. The Yoster shortcut remains local to the browser. The workspace requires sign-in. Traffic on this HTTP port is unencrypted, including credentials, tokens and uploaded keys. Use the SSH tunnel or private HTTPS for sensitive operations. Clear the variable and recreate the container to return to loopback only. Never forward port 8101 to public ingress.

An existing private HTTPS proxy can set `IRF_ADMIN_ORIGIN` to its exact origin, preserve Host, and forward the setup assets, authentication and callback routes, including `POST /authenticate/refresh` and `POST /authenticate/logout`. Exclude query strings from proxy logs. For direct Node startup, configure the private npm registry for `yappio-client` and build the local UI with `npm ci --prefix admin` and `npm run build --prefix admin`. Docker does this during the build. For direct startup, set `IRF_CONFIGURATION_DIR` to an existing absolute directory outside the checkout with mode 0700 owned by the runtime user. Match the admin origin to your private port.

## Upgrading an existing GitHub App

If Activity shows HTTP 403 while posting a GitHub comment, check **Permissions and events → Repository permissions** on the GitHub App. Set **Pull requests** to **Read and write**. **Issues** needs only **Read**. Save and have the installation owner approve the new permissions. Then use **Refresh access** in IRF. A queued review retries automatically. GitHub grants a broader permission for writing PR comments. IRF requests it on a separate token for the selected repository only when publishing the report. The application never approves or merges.

## Connect and verify

1. Enter your public webhook URL, for example `https://reviews.example.com/webhook`. Use a dedicated App. **Enabling the first repository sets the URL and signing secret for the entire App.**
2. Choose one connection method.
   - **Register on GitHub** starts [GitHub's manifest flow](https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest) for a personal account. Name the App, return in the same tab within 15 minutes and sign in if prompted. IRF exchanges the code on the server. If interrupted after registration, import the existing App with a fresh private key.
   - **Import an existing GitHub App** accepts the App ID and a downloaded private key file. The SHA256 fingerprint cannot replace the PEM. The browser sends the file to the private IRF host. Ensure webhooks are active, select JSON, subscribe to issue comments and pull requests, grant Pull requests read and write and grant read access to metadata, contents, issues, checks and Actions.
3. Open **Install on GitHub**. Grant **Only select repositories** to minimize access, or **All repositories** to include future projects. Approve permissions and choose **Refresh installations**.
4. Confirm the GitHub account and the human operator’s login. The App owner, installation target and operator may differ. Only the chosen installation supplies the inventory. IRF resolves the numeric identities automatically.
5. In **Repositories**, select **Enable** on one available project. Review the inherited settings, verify any overrides and choose **Preview and enable**. Confirm after checking the identities, destination and local inference setting. The operator must have write or admin access. No review is requested during setup.
6. Redeliver an installation event from GitHub’s Recent deliveries. Check **Connection** for the last signed delivery and **Activity** for its outcome. Test a pull request using the [pilot procedure](observe.md#pilot-replay). Repeat step 5 for additional repositories. They share the original webhook and signing secret.

## Run the workspace

| View | What to check |
| --- | --- |
| Dashboard | Review status, enabled repositories, pending jobs, retained reports, failures over the last day and recent activity. Counts reflect retained records. |
| Connection | Installation scope, operator, destination, required permissions, delivery time, account pause and credential replacement. |
| Repositories | Search the inventory, check access, compare the GitHub update time with the last review and control each repository. |
| Reviews | Search by repository and switch between pending work and report history. Open the PR, report comment or full diff. Check revision and coverage before relying on a report. A report link opens the current GitHub comment, which may have changed since that revision. |
| Activity | Filter delivery, review, configuration and connection outcomes by category and repository. |
| Settings | Preview which repositories will change when updating defaults. Confirm within five minutes. |

Set protected paths and expected scope as one prefix per line. Retention is 1–365 days, initially 30. Clear **Inherit** to override a setting, including an empty path list or disabled inference. Selecting **Inherit** again removes the override. Retained history expires on its original schedule.

While visible, Dashboard and Reviews → Pending check progress every five seconds. Other views refresh every 30 seconds. Use **Refresh access** for a fresh GitHub check. Signed installation changes also trigger discovery. A failed refresh leaves the previous complete list and timestamp visible. Retry after resolving the warning. New repositories start disabled. Removal, transfer, rename or archival stops the affected repository. Restore access, refresh and explicitly enable again. A suspended installation pauses the entire account.

## Connect an agent

1. In Yoster, open **Intelligent Review Focus → Agents → Connect to agent**. Choose a trusted local agent and any connection name. Ensure it supports stateless structured streaming and uses only approved local models and fallbacks with prompt logging off.
2. Yoster writes the connection settings to its private app configuration and recreates the API. Sign back in to IRF and choose the connection under **Settings → Yoster agent**. Preview the affected repositories and confirm. You can also choose a different connection or **Disabled** per repository.
3. Check a manual review on a disposable PR. A selected connection receives the proposal context and bounded changed lines. IRF uses a stateless stream without tools or shared conversation history. A disconnected or unavailable agent leaves analysis incomplete. IRF keeps deterministic checks and full-diff links available.

The connection name is the only setting the administrator needs in IRF. Keys and endpoint addresses stay on the server. Existing direct-model policies remain usable until you switch. Without Yoster, leave inference disabled or supply the same `APP_AGENTS` configuration privately.

## Follow a multi-pass review

Use **Dashboard** or **Reviews → Pending** to see the current step, such as **Tests · Pass 3 of 5**. The bar counts finished passes. One initial request handles changes that fit together. If patches would be left out, IRF reviews related changes in sequence, then compares the observations across implementation, user experience, tests and supporting changes. Only the combined report goes to GitHub. No new command or agent configuration is needed.

A review can take several minutes. Each request uses the configured local limits. IRF splits large patches and allows up to 32 analysis passes, one comparison and up to three assessments for the recap and ratings. IRF retries a failed request once. If a batch still fails, IRF splits it into smaller groups within the same pass budget. The pass count can grow during recovery. IRF rechecks authorization between requests and keeps intermediate observations in memory. A file counts toward coverage when all its parts were included in passes with validated results. This measures coverage, not correctness. Screenshots without text patches, missing context, failed requests and work beyond the limits can leave a review incomplete.

## Read a review

Read the recap first. **Start here** takes you to the changed implementation line that the reviewer thinks best explains the PR. The next sentence explains its role. The link opens the exact reviewed revision, or the merge base for a deletion. IRF checks the location against submitted lines and can show it even when the reviewer found no defect. The selection is a judgment call. Check the surrounding code, especially when behavior spans several files.

A separate check can help you reproduce a consequential risk or verify a key assumption. If the combined assessment fails, IRF can still show a supported recap and a reduced score.

The whole comment fits within 2,000 characters, including **Review details**. Open those details for scope, material warnings and coverage limits. IRF keeps the complete inventory and CI evaluation internally. Use **Full diff** for every file. IRF never requests changes or decides whether you can merge.

Comment `/irf review` on a ready PR. IRF reads the PR description first. If it contains no declaration fields, IRF looks for tasks that changed from unchecked to checked in a single active OpenSpec change. It verifies the transition against the diff and both revisions. Earlier completions are excluded. The report names the detected checklist and tasks and treats the review as partial. Checking a task supplies scope only and proves nothing about the implementation.

For a final review, an ambiguous checklist, newly written tasks, changed task wording or a different scope, supply all four lines in the PR description. A partial declaration requires correction. The task IDs must occur in the linked change's tasks file. For example,

```text
Proposal: openspec/changes/safe-payment-retries/proposal.md
Tasks: 1.1, 1.2
Delivery: partial
Evidence: retry-success, response-loss
```

Ask for a fresh review with `/irf review` after updating the PR. When neither source identifies the scope, IRF can review behavior only. Reviewers can question a risky choice in the proposal. Their interpretation can be wrong, so check the linked implementation.

### How scoring works

Read **Why this score?** beside each rating. The first sentence describes the result IRF found. For business logic it states a condition and the resulting behavior. **Bold text** identifies a specific shortfall for mixed, weak or broken ratings. A capped business rating points to a separate high-impact risk. The reviewer can misinterpret a change, so check the cited implementation. The reason for the code link explains what that line does.

IRF retries an unsupported explanation once. If it still cannot support the rating, that area stays unrated and the partial score calculation shows the missing weight. Other supported ratings remain visible. Review details hold the target reference and coverage limits.

![Synthetic payment review showing the reasons for three mixed ratings](artwork/review-reasons.png)

[Mobile report preview](artwork/review-reasons-mobile.png)

| Category | Weight | Question |
| --- | ---: | --- |
| Proposal match | 40% | Does the implementation deliver the objective and selected tasks? |
| Business logic | 35% | Do the rules hold on the main path, at boundaries and when things go wrong? |
| Architecture match | 25% | Does the change respect existing responsibilities and dependency direction? |

The local reviewer assigns each rating. IRF converts broken, weak, mixed, sound and strong to 0, 25, 50, 75 and 100. A supported high-impact risk caps business logic at 50. CI results appear separately. Formatting, missing tests and unchecked boxes carry no automatic penalty.

For architecture, IRF reads bounded excerpts from the pinned target branch. It selects up to twelve relevant guidance files (including AGENTS.md, architecture documentation and decision records) and up to two prior implementations. **Review details** links to the selected source. An unsupported architecture rating appears as **Unrated**.

A **Scoped** score can cover a partial delivery, missing screenshot patches or reduced specification context. A **Partial** score means the review could not finish one or more checks. IRF evaluates available implementation patches independently of rejected observations. Successful retries restore full credit.

- A failed rating stays **Unrated** and earns no points. Missing architecture guidance is neutral. IRF rounds the points earned across applicable categories to the nearest integer.
- IRF multiplies those points by completed text coverage. For example, 75 points with 8 of 10 text patches reviewed gives **60/100**. Missing text patches count against coverage. Unavailable images and missing CI checks do not.
- If the comparison across files failed, required context was missing or the implementation assessment only fit excerpts, IRF also applies a single 10% reduction and rounds the final result. An isolated failed batch incurs only the coverage reduction if synthesis otherwise succeeded.
- IRF shows the calculation in GitHub and the private score breakdown. Partial scores are excluded from badges and revision comparisons. Without a verified scope or any supported rating, IRF cannot assign a score. A stale revision or lost authorization still cancels publication.

**Dashboard** shows the latest retained review. In **Reviews**, expand a card to inspect the breakdown. A delta requires a different scored revision of the same PR with a matching rubric, scope, target, policy, specification and comparable evidence. Older scored reviews keep their original categories. A higher score can earn a badge. Check the fix yourself before approving. IRF keeps no developer ranking.

![Synthetic desktop review showing a score increasing from 74 to 95](artwork/review-card.png)

[Mobile example](artwork/review-card-mobile.png)

## Pause, upgrade and recover

**Pause** on a repository affects that queue only. **Pause account** stops new review work while preserving repository choices. Processing checks access and current policy before publication. An outbound GitHub write already sent cannot be recalled. While paused, use **Update credentials** to replace the key for the same App. **Resume account** requires confirmation and rechecks the enabled repositories. The account, operator and webhook destination remain pinned.

Run one instance per `irf-configuration` volume. The directory uses mode 0700 and the plaintext connection file uses mode 0600. Protect the host and encrypt backups. Never copy the volume into source control or delete it with `down -v`.

1. Before upgrading, back up the private volume and note the previous image. Pause first if the old instance should remain paused after upgrade or rollback.
2. Start the new image with the same volume. IRF verifies a previous selection before saving version 2. Existing settings become explicit overrides. Additional repositories stay disabled. An imported App without a selection still needs account confirmation.
3. If verification fails, the original file stays in place. Correct GitHub access and retry. Malformed files or unsafe file permissions prevent startup. Recover from the private backup before retrying.
4. To roll back, pause the account and stop IRF. Preserve the current file separately. Restore the original `connection.v1.json` as `connection.json` with the original runtime owner and mode 0600. Start the previous image and verify access. The backup carries its original enabled state and key. Check any intervening credential changes before starting. Keep jobs and history intact.

See [verification evidence and remaining live checks](../verification/account-based-admin-frontend.md).
