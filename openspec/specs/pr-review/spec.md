# pr-review Specification

## Purpose

Help maintainers review a pull request against its declared proposal and tasks, understand the evidence and coverage gaps, and retain control of the merge.

## Requirements

### Requirement: Observe-only execution

IRF SHALL limit the pilot to explicitly selected repositories and authorized manual requests on ready pull requests. IRF SHALL leave merge requirements unchanged and SHALL NOT approve, merge, dispatch an agent or execute candidate code.

#### Scenario: An authorized review is requested

- **WHEN** an authorized requester posts an exact `/irf review` command on a ready PR
- **THEN** IRF queues a review for the current inputs and imposes no merge condition

#### Scenario: A draft or unauthorized request arrives

- **WHEN** the PR is a draft or the requester lacks permission
- **THEN** IRF performs no model request and records the reason for ignoring the request

### Requirement: Explicit intent and scope

IRF SHALL resolve an issuer-supplied proposal and declared tasks at pinned revisions. IRF SHALL report missing or ambiguous references without inferring compliance.

#### Scenario: A proposal is missing

- **WHEN** a single-file PR has no explicit proposal
- **THEN** the report explains how to supply the reference and makes no compliance claim

#### Scenario: Partial work has declared boundaries

- **WHEN** tasks 1.1 and 1.2 are declared and task 1.3 is deferred
- **THEN** IRF checks applicable criteria and standing constraints, preserves out-of-scope warnings and displays task 1.3 as deferred

#### Scenario: Final validation is outside the pilot

- **WHEN** the issuer marks a PR as final
- **THEN** IRF labels proposal-wide verification pending and does not declare the proposal complete

### Requirement: Specification evolution

IRF SHALL compare candidate expectations with the trusted baseline and disclose changed or removed guarantees and the presence or absence of rationale.

#### Scenario: A requirement is weakened

- **WHEN** the candidate removes a failure-preservation requirement and its regression test
- **THEN** the report shows the prior guarantee, the removal and the rationale status even if candidate CI passes

#### Scenario: A new proposal is introduced

- **WHEN** the explicit path resolves only in the candidate
- **THEN** IRF labels it provisional and distinguishes existing project constraints from new expectations

### Requirement: Grounded review focus

IRF SHALL provide a short account of observed behaviour and impact, an inventory, coverage limits and full-diff access. IRF SHALL preserve mandatory items and bypass focus selection when one file changes.

#### Scenario: A single critical file changes

- **WHEN** only one protected persistence file changes
- **THEN** the entire change remains accessible without selection and the report retains the critical flag, recap and evidence

#### Scenario: A failure path spans files

- **WHEN** a writer changes alongside its failure test and independent supporting edits
- **THEN** IRF groups the writer and test, explains the failure risk and lists all remaining paths

#### Scenario: Context is insufficient

- **WHEN** a required changed patch is unavailable or model anchors are invalid
- **THEN** IRF identifies the gap, excludes invented references and marks required analysis incomplete

### Requirement: Evidence independent of inference

IRF SHALL map each required criterion to a trusted result for the tested revision or an explicit evidence gap. Model severity SHALL NOT determine the evidence result.

#### Scenario: A successful check is stale

- **WHEN** the only passing result for a required criterion belongs to a previous head
- **THEN** IRF reports the criterion as unverified on the current revision and keeps Observe non-blocking

#### Scenario: A model flags a serious risk

- **WHEN** all required evidence is current and the model reports a high-impact concern
- **THEN** the report presents that concern separately and leaves the deterministic evidence unchanged

### Requirement: Safe local inference and history

IRF SHALL use only the authorized local endpoint for this change and SHALL persist only sanitized structured review history.

#### Scenario: The local endpoint fails

- **WHEN** the local endpoint times out
- **THEN** IRF shows available deterministic facts and an incomplete review, sends no cloud request and offers a retry

#### Scenario: Source includes a unique canary

- **WHEN** a controlled patch contains a private canary string
- **THEN** neither retained job data, report text, logs nor structured history reproduce the raw canary

### Requirement: Current and idempotent publication

IRF SHALL keep one current report for each PR and recheck all material inputs before publishing.

#### Scenario: A later change wins

- **WHEN** the head, target, proposal reference or policy changes while analysis is running
- **THEN** the old result cannot be published as current and the PR shows a refresh is needed

#### Scenario: A delivery is replayed

- **WHEN** the same webhook delivery is processed again
- **THEN** the App preserves one effective job and at most one current report
