# github-onboarding Specification

## Purpose

Let a self-hosted operator configure and verify a single GitHub App connection without assembling a policy from numeric identifiers.

## Requirements

### Requirement: Private administration
IRF SHALL limit managed configuration data and actions to authenticated Yappio administrators. It SHALL keep secrets out of responses, logs and repository files.

#### Scenario: An unauthorized client tries to connect
- **WHEN** a caller lacks an administrator access token
- **THEN** IRF refuses configuration requests before contacting GitHub or exposing configuration data

### Requirement: Guided connection
IRF SHALL support private App registration via a GitHub manifest and importing an existing dedicated App. The new registration SHALL request only the permissions and events needed for Observe.

#### Scenario: A registration returns
- **WHEN** an administrator exchanges a code with valid single-use state
- **THEN** IRF saves the verified App credentials privately and offers the installation link

#### Scenario: An invalid callback arrives
- **WHEN** state is missing, expired, mismatched or reused
- **THEN** IRF refuses the exchange and leaves stored configuration intact

#### Scenario: An operator brings an existing App
- **WHEN** the administrator submits its App ID and key
- **THEN** IRF verifies them before saving and discovers accessible repositories without manual installation or bot IDs

### Requirement: Verified selection
IRF SHALL build a policy for one selected repository using GitHub identities, verify effective permissions and subscriptions, and require a human operator with write or admin access. It SHALL show actionable errors and prevent activation on missing access or changed identity.

#### Scenario: The operator previews settings
- **WHEN** an administrator selects a discovered repository and supplies a login and review preferences
- **THEN** IRF shows the resolved identities and validated settings before any change to the webhook

#### Scenario: Verification fails
- **WHEN** a required permission is absent, the operator lacks access or a pinned identity changes
- **THEN** IRF reports the failed check and does not start reviews

### Requirement: Managed review lifecycle
IRF SHALL enable manual Observe reviews only after explicit confirmation and successful verification, configure a dedicated HTTPS webhook and persist the result. It SHALL support pause, revalidation after restart and recovery without a rebuild. Existing setup and file-based modes SHALL retain their behavior.

#### Scenario: An administrator confirms
- **WHEN** the preview still matches GitHub and webhook configuration succeeds
- **THEN** IRF saves the policy, enables the existing signed webhook and starts one worker

#### Scenario: Reviews are paused
- **WHEN** an administrator pauses the connection
- **THEN** new webhook work stops and the paused state survives restart

#### Scenario: Saved access is unavailable
- **WHEN** GitHub verification fails on restart
- **THEN** reviews stay off and the administrator can diagnose and retry
