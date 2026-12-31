# Running Observe

This is a manual pilot for one operator, one selected repository and one worker. Start with a disposable repository. Keep existing protections unchanged. IRF creates no checks and has no approval, merge, dispatch or code execution path.

## Choose a setup method

- **Managed** uses the [private GitHub connection page](github-onboarding.md). IRF discovers IDs, stores the settings and starts reviews after confirmation.
- **Setup** checks hosting with GitHub disabled.
- **Observe** reads the trusted policy and key files described below. This remains the default if no mode is set.

## Development

Use Node.js 24 with native TypeScript support. From the repository root, `npm ci --ignore-scripts`, `npm run check` and `npm test` exercise the public core and the public parts of the adapters. Run `node verification/local.integration.ts` for the CPU endpoint protocol test against a temporary loopback stub.

The host additionally needs the private Yappio runtime. In a trusted development environment with the private npm registry configured for the host, run `npm install --prefix server --ignore-scripts --package-lock=false` and `npm run check:host`. Keep registry configuration and credentials outside the checkout. The root lockfile contains public dependencies only.

For a disposable persistence test run the following from the project root. The test uses synthetic credentials and a random database. The last command removes only this test stack and its volumes.

```sh
docker compose -p irf-observe-test -f verification/compose.yaml up -d --wait
address=$(docker compose -p irf-observe-test -f verification/compose.yaml port mongo 27017)
node server/mongo.integration.ts "${address##*:}"
docker compose -p irf-observe-test -f verification/compose.yaml down -v
```

## Trusted configuration

1. Register an operator-owned GitHub App on the disposable repository only. Subscribe to [issue comments and pull requests](https://docs.github.com/en/webhooks/webhook-events-and-payloads). Configure JSON delivery with a webhook secret. Expose only `POST /webhook` over HTTPS. Preserve the original body and GitHub headers. Keep Yappio administration and MongoDB private.
2. Grant read access for metadata, contents, issues, [Actions](https://docs.github.com/en/rest/actions/workflow-jobs) and [checks](https://docs.github.com/en/rest/checks/runs). Grant Pull requests read and write for the [PR report comment](https://docs.github.com/en/rest/issues/comments#create-an-issue-comment). IRF uses a separate repository-scoped token with only Pull requests write for publication. Verify these permissions on the disposable installation before any pilot.
3. Copy [the synthetic policy](../examples/observe.json) outside the checkout. Replace all identifiers. Use the bot account ID for `botId`, the App ID for `appId` and a distinct human user ID for `operatorId`. The human must have live write or admin access. A trusted operator controls the policy file. No PR contents configure the service.
4. From the project root, run `cp -n .env.example .env` and `chmod 600 .env`. In [the root environment file](../.env.example), set independent values for `JWT_SECRET`, `INITIAL_ADMIN_PASS` and `IRF_WEBHOOK_SECRET`. Match the last value to the GitHub App webhook secret. Set `IRF_PRIVATE_KEY_FILE` and `IRF_POLICY_FILE` to existing absolute paths on the host. Docker mounts both files read-only. Allow the container user (UID 1000) to read them.
5. For deterministic reports only, set `"local": null` in the policy. For a [connected Yoster agent](github-onboarding.md#connect-an-agent), use `"local": {"host":"agent","model":"your-connection-name"}`. For an existing direct Ollama configuration on the shared Docker network, use `"local": {"host":"ollama","port":11434,"model":"local-review"}` with the installed model name. IRF accepts only private IPv4 addresses for this service. Omitting `host` targets `127.0.0.1`, which points back to IRF inside Docker. Disable cloud features, tools and prompt logging on the model server. Deny provider egress. Each local request defaults to 32,000 bytes and 60 seconds. [Multi-pass reviews](github-onboarding.md#follow-a-multi-pass-review) renew the worker lease between requests and check the revision and authorization again. Responses are limited to 65,536 bytes. The adapter rejects redirects.

## Docker with Yoster

### Start before connecting GitHub

To check hosting before registering the GitHub App, copy `.env.example` to a private `.env` and set `IRF_MODE=setup`. Set `DB_URI_DOCKER` for the shared database, `JWT_SECRET` and `INITIAL_ADMIN_PASS`. Use independent random secrets. Leave the GitHub files and ingress unconfigured until the App is ready.

Setup mode starts Yappio and initializes MongoDB. The internal health response identifies the app as **Intelligent Review Focus (setup)**. Docker skips both GitHub mounts, the review worker stays off and `POST /webhook` returns 503.

When ready, [switch to managed mode](github-onboarding.md) or complete [trusted configuration](#trusted-configuration), set `IRF_MODE=observe`, rerun the local check and recreate the container. Observe is the default when the mode is omitted. Missing GitHub files never trigger an automatic switch to setup.

### Build and start

Run `npm run check:yoster` on the Docker host from the project root after installing the public dependencies. It checks the local settings and files for the selected mode without printing secrets. A successful check does not verify database access, container permissions or the GitHub installation.

1. Make the project directory and its root `.env` available to Yoster. The [manifest](../yappai.host.yaml) declares one service, `irf`, on the existing `dev-proxy` network. Set `DB_URI_DOCKER` to the shared MongoDB URI with credentials scoped to `irf_observe`. The sample URI without credentials is for the isolated pilot below.
2. Build from a trusted checkout. All Docker modes use BuildKit to mount an npm configuration during dependency installation. The [default registry file](../docker/registry.npmrc.example) points to Verdaccio on the Docker host. If authentication is required, set `IRF_NPMRC_FILE` to a private npmrc readable by the Compose client, including Yoster for managed builds. Relative paths start in `docker/`. Keep the resulting image private while Yappio redistribution terms are pending.
3. In Yoster, select **Intelligent Review Focus** and start it with a build. Yoster checks `http://irf:4000/yappio/health` internally. The **Open** shortcut is static. It reaches the [private workspace](github-onboarding.md#start-the-private-page) only in managed mode, which binds host loopback port 8101 and optionally a private LAN address using `IRF_ADMIN_LAN_IP`. The other hosted modes publish no host port. To run the same stack from the project root, use

   ```sh
   docker compose --env-file .env -f docker/docker-compose.yml up -d --build --wait
   ```

4. Set the hostname in a copy of the [Traefik template](../docker/traefik.yml) and install it in the shared dynamic configuration directory behind the HTTPS ingress. Forward only `POST /webhook` with the path unchanged. Use the same path on the GitHub App, for example `https://irf.example.com/webhook`. Keep health and management routes internal.

Run the internal webhook check from the project root after startup. Setup returns 503. Observe rejects an invalid signature with 401 and accepts a locally signed ping with 204. This checks the server route. Confirm the shared secret separately with a real GitHub delivery in Observe mode.

```sh
docker exec -i irf node --input-type=module-typescript < verification/webhook.integration.ts
```

Run one instance. Recreate the container after environment changes or replacement of a mounted file. From the CLI, add `--force-recreate` to the startup command.

Yoster reports the same error for a build failure and a failed container creation. If the image already built, run `docker compose --env-file .env -f docker/docker-compose.yml up -d --no-build --wait` locally to retry startup and see the Docker error. A missing bind source means the file must exist on the Docker host. Keep private keys, policy files and credentials out of Git.

## Standalone Docker pilot

Use the same build prerequisites. For managed mode, follow [GitHub onboarding](github-onboarding.md) and skip the file policy and key. For file-based Observe, keep the sample `DB_URI_DOCKER`, set `"local": null` for a first run and start the [standalone override](../docker/docker-compose.standalone.yml) on a separate host or after stopping the hosted stack.

```sh
docker compose --env-file .env -f docker/docker-compose.yml \
  -f docker/docker-compose.standalone.yml up -d --build --wait
curl -fsS http://127.0.0.1:8100/yappio/health
```

The API binds to loopback on `IRF_BIND_PORT` (default 8100). This isolated pilot runs MongoDB without authentication on an internal network with no published database port. Data persists in a named volume. To stop, use the same Compose files with `down`. Forward only the webhook path through your HTTPS ingress.

For direct Node.js development, install the dependencies above, configure `DB_URI` and `PORT` in the root `.env` and run `npm start`.

## Issuer contract

The PR body takes precedence. Without declaration fields, IRF can [identify a proposal and completed tasks](github-onboarding.md#read-a-review) from a natural reference, a new change or a checklist diff. Inferred scope stays partial. For explicit scope use one proposal and unique string task IDs in the PR body. For example, the synthetic checkout PR declares

```text
Proposal: openspec/changes/safe-payment-retries/proposal.md
Tasks: 1.1, 1.2
Delivery: partial
Evidence: retry-success, retry-response-lost
```

The adapter reads regular Git blobs for the proposal, sibling `tasks.md`, nested change specs and project specs on both target and head. Use OpenSpec requirement and scenario headings. Start a requirement title with its stable criterion ID, for example `R1 Retry a transient failure`. Bind IDs to tasks in trusted policy. Use task `*` for standing checks. Unmapped scenarios remain unverified. For changed guarantees, explain the change in a new or updated `## Rationale` section in the proposal. Structural detection does not grant human acceptance. Final delivery leaves whole-proposal verification pending.

Each trusted binding identifies a job name, producer App ID, workflow ID, workflow path and approved Git blob SHA of the workflow file. Only a same-repository push workflow testing the exact head is eligible. A synthetic merge result cannot establish that fact. Verify the approved workflow actually tests the intended revision and behaviour. The PR's evidence list is informational. Use literal repository-relative prefixes for `protectedPrefixes` and optional `scopePrefixes` to flag work outside the expected area. Both names of a rename are checked.

## Pilot replay

- Before reading an IRF report, have a human label the full diff and record critical behaviour, file, side and lines. Use the [scorecard](../verification/pilot-scorecard.md) to record misses before making any time comparison.
- On a ready same-repository PR post exactly `/irf review` as a new standalone comment. Redeliver that event and confirm one effective job and one App report. Verify a separate review command updates the same comment. Try a draft and an unauthorized actor and inspect the ignored reasons.
- Change the head, target or proposal during a slow request. Expect a refresh notice. Re-request manually. Stop the local endpoint and confirm deterministic facts, incomplete status, retry instructions and zero cloud requests. Restore it and retry. Record report IDs, revisions and outcomes without raw code.
- Confirm zero IRF required checks before and after the exercise. Disable webhook delivery and stop the worker to pause. Remove the installation to revoke access. Clear outstanding work in the isolated pilot database before resuming on a different installation.

The worker checks published reviews every five minutes while records remain active. A concurrent GitHub update can briefly race publication. The worker rechecks after writing and reconciles the same comment. Delivery and history records expire by MongoDB TTL, by default 30 days after activity or observation respectively. GitHub comments and database backups have separate lifetimes. History contains hashed paths and criterion references, evidence facts, anchors and timings. Treat reports as private to the repository. Model output filtering is heuristic. Keep sensitive projects outside the pilot until an operator has verified the data path.
