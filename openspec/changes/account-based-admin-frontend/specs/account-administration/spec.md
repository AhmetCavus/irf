## Purpose

Give a single operator a private place to manage repository participation and see which GitHub events and reviews need attention.

## ADDED Requirements

### Requirement: Private account workspace

IRF SHALL restrict Dashboard, Connection, Repositories, Reviews, Activity and Settings data and actions to authenticated administrators. The workspace SHALL show the connected account, service status, enabled repository count, pending work and the time of the last successful refresh.

#### Scenario: An administrator opens a new instance
- **WHEN** no installation is connected
- **THEN** the dashboard explains how to connect an App and distinguishes missing configuration from a failed connection

#### Scenario: A session expires
- **WHEN** a signed-out user opens a private view or attempts a change
- **THEN** no private data is returned, the client clears prior account data and sign-in is required

### Requirement: Account inventory and freshness

IRF SHALL list every repository accessible to the confirmed installation under either GitHub repository access setting. It SHALL show each repository's access and review state, last update and last review. Discovery SHALL run on connection, on demand and after relevant installation changes. Discovery alone SHALL never enable a repository.

#### Scenario: GitHub grants another repository
- **WHEN** a refresh discovers a new repository, including one on a later results page
- **THEN** it appears disabled with an explicit enable action and existing settings stay intact

#### Scenario: Access changes
- **WHEN** a confirmed refresh shows a repository was removed, transferred or archived
- **THEN** IRF stops its review work, explains the change and requires revalidation and explicit enablement before resuming

#### Scenario: Refresh fails partway through
- **WHEN** GitHub fails or rate limits a paginated refresh
- **THEN** IRF keeps the last complete inventory, shows its timestamp and a retry action, and does not infer a grant or removal from incomplete results

### Requirement: Inherited review preferences

IRF SHALL let the administrator preview and confirm account defaults and repository overrides for protected paths, expected scope, retention and optional trusted local inference. It SHALL display effective settings, their source and the affected repositories before applying changes. Credentials, account identity and authorization SHALL remain outside the override set.

#### Scenario: A default changes
- **WHEN** an administrator confirms a new default retention period
- **THEN** inheriting repositories use it for new records and repositories with an explicit retention override keep their value

#### Scenario: An override is cleared
- **WHEN** an administrator resets a repository's model preference to inherit
- **THEN** the preview shows the account preference and makes explicit when local inference will be enabled

### Requirement: Review and activity visibility

IRF SHALL show a timestamped, filterable history of signed delivery outcomes, configuration changes, review progress and failures. Reviews SHALL identify the repository, PR, revision, review status and available report and full-diff links. IRF SHALL limit retained and displayed details to sanitized, correctly attributed data.

#### Scenario: The operator investigates a pending review
- **WHEN** the operator selects a repository and filters for pending reviews
- **THEN** only matching work appears with its latest update and a link to the corresponding GitHub PR

#### Scenario: Sensitive data occurs in a failed request
- **WHEN** an incoming payload, upstream error or model response contains a test secret or private source
- **THEN** the UI, logs and retained activity contain only allowlisted metadata and a safe reason

#### Scenario: An existing operator opens review history
- **WHEN** retained records contain the same PR number for different repositories
- **THEN** IRF matches each record by installation and repository IDs and links it to the correct PR without exposing another installation's records

### Requirement: Independent repository execution

IRF SHALL isolate work by installation and repository, process only explicitly enabled repositories, and prevent one repository's work from using another's credentials, policies, source context, evidence or publication target. Scheduling SHALL respect the existing single review slot.

#### Scenario: Two repositories share a PR number
- **WHEN** valid manual requests for PR 12 arrive in two enabled repositories
- **THEN** each request uses its own revision, policy and scoped token, produces its own report and never reads the other repository's source

#### Scenario: One repository loses access during processing
- **WHEN** review eligibility is revoked before a report is published
- **THEN** IRF suppresses publication for that repository and other eligible repositories continue to receive service
