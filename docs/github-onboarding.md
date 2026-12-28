# Connect GitHub to IRF

Use this flow for one dedicated GitHub App, one repository and one operator. Start with a disposable repository. You can import the App you already registered. Keep the existing file-based workflow for trusted CI job mappings or custom inference settings.

## Start the private page

1. Set `IRF_MODE=managed` in the private root `.env`. Keep your existing MongoDB connection, JWT secret and Yappio admin settings. On a new deployment, start from `.env.example` and replace the empty host secrets. Managed mode needs no GitHub files or environment secrets.
2. Follow the [Yoster build instructions](observe.md#build-and-start) or [standalone Compose instructions](observe.md#standalone-docker-pilot). Recreate the container once when changing modes. Keep the public HTTPS route limited to `POST /webhook`.
3. Open [the private page](http://127.0.0.1:8101/setup) on the Docker host. From another machine, keep this SSH tunnel open and use that same browser address.

   ```sh
   ssh -N -L 8101:127.0.0.1:8101 user@your-docker-host
   ```

4. Sign in with an IRF Yappio administrator account. On a fresh database the default login is `admin` and the initial password comes from `INITIAL_ADMIN_PASS`. Changing the environment does not reset an existing password.

Docker publishes the API on host loopback for private access. Never forward the entire port to public ingress. An existing private HTTPS proxy can set `IRF_ADMIN_ORIGIN` to its exact origin, preserve Host, and forward the setup assets, authentication and callback routes. Exclude query strings from proxy logs. For direct Node startup, also set `IRF_CONFIGURATION_DIR` to an existing absolute directory outside the checkout with mode 0700 owned by the runtime user. Match the admin origin to your private port.

## Connect and verify

1. Enter your public webhook URL, for example `https://reviews.example.com/webhook`. Use a dedicated App. **Enabling reviews changes the URL and secret for the entire App.**
2. Choose one connection method.
   - **Create App on GitHub** starts [GitHub's manifest flow](https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest) for a personal account. Name the App, return in the same tab and sign in again within 15 minutes. IRF exchanges the code on the server. If interrupted after registration, import the existing App with a fresh private key.
   - **Use an existing App** accepts the App ID and a downloaded private key file. The SHA256 fingerprint cannot replace the PEM. The browser sends the file to the private IRF host. Ensure webhooks are active, select JSON, subscribe to issue comments and pull requests, grant Issues write and grant read access to metadata, contents, pull requests, checks and Actions.
3. Use **Install on GitHub** if needed. Grant access using **Only select repositories**. Approve any permission changes, then refresh repositories. Suspended installations, all-repository installations and archived or disabled repositories are excluded.
4. Choose the repository and enter the operator's GitHub login. The operator must have write or admin access. Defaults are 30 days of history, deterministic analysis and no CI bindings. Unmapped evidence stays unverified. Add path prefixes and a trusted local Ollama model if needed. Follow the [local inference safeguards](observe.md#trusted-configuration).
5. Select **Verify and preview**. Check the operator, repository, policy and destination. Confirm within five minutes. IRF rechecks GitHub, configures the webhook and enables manual Observe reviews without restarting. No comment is posted during setup.
6. Redeliver an installation event from GitHub's Recent deliveries. Use **Check status** to see the last accepted signed delivery in this session. A successful configuration check alone cannot confirm delivery. For a test review follow the [pilot procedure](observe.md#pilot-replay).

## Pause and recover

**Pause reviews** closes webhook intake and stops scheduling new work. A review already in flight can finish. Saved jobs remain in MongoDB. While paused you can change review settings or replace the key for the same App. Confirmed identities and the webhook destination stay pinned to this deployment. A new repository or operator requires a separate trusted configuration.

The Docker volume `irf-configuration` stores a plaintext, mode 0600 connection file in a mode 0700 directory. Protect the host and encrypt backups. Do not copy the volume into source control or delete it with `down -v`. The admin API never returns the stored key or secret. Run one instance per volume.

On restart, IRF rechecks enabled connections with GitHub. If verification fails, reviews remain off. Check the page, correct GitHub access, refresh repositories and preview again. Paused instances stay paused. To roll back, pause, restore any previous webhook URL and secret on GitHub, switch to `setup` or restore the original file settings for `observe`, and recreate the container.
