## MODIFIED Requirements

### Requirement: Verified selection

IRF SHALL pin one GitHub account and installation for managed reviews. It SHALL build a separate policy for every explicitly enabled repository using verified GitHub identities, permissions and subscriptions. It SHALL require the same human operator to have write or admin access to each enabled repository and block activation on missing access or changed identity.

#### Scenario: The operator previews settings
- **WHEN** an administrator selects a discovered repository and supplies a login and review preferences
- **THEN** IRF shows the resolved identities and validated settings before any change to the webhook

#### Scenario: Verification fails
- **WHEN** a required permission is absent, the operator lacks access or a pinned identity changes
- **THEN** IRF reports the failed check and does not start reviews for the affected repository

#### Scenario: An App is installed on several accounts
- **WHEN** the administrator confirms one account
- **THEN** IRF limits discovery, configuration and review traffic to that installation and rejects another account's events

#### Scenario: A second repository is enabled
- **WHEN** the operator confirms a second eligible repository on the same installation
- **THEN** IRF preserves the first repository's configuration and reuses the already verified App webhook without rotating its secret

### Requirement: Managed review lifecycle

IRF SHALL enable manual Observe reviews only after explicit confirmation and successful verification, configure one dedicated HTTPS webhook and persist account and repository states. It SHALL support account-wide and per-repository pause, revalidation after restart and recovery without a rebuild. Existing setup and file-based modes SHALL retain their behavior.

#### Scenario: An administrator confirms
- **WHEN** the preview still matches GitHub and webhook configuration succeeds
- **THEN** IRF saves the enabled policies, enables the signed webhook and runs one shared worker

#### Scenario: Reviews are paused
- **WHEN** an administrator pauses the connection
- **THEN** new webhook work stops for the account and the paused state survives restart

#### Scenario: A single repository is paused
- **WHEN** an administrator pauses one repository and later resumes the account
- **THEN** that repository stays paused while separately enabled repositories can process authorized requests

#### Scenario: Saved access is unavailable
- **WHEN** GitHub verification fails on restart
- **THEN** affected reviews stay off and the administrator can diagnose and retry without losing the saved configuration

#### Scenario: An existing managed instance upgrades
- **WHEN** IRF reads a prior single-repository configuration
- **THEN** it preserves the confirmed policy, identities, webhook credentials and pause state, revalidates access before running and leaves additional repositories disabled
