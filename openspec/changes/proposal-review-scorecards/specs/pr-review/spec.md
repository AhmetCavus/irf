## ADDED Requirements

### Requirement: Review the promised behavior

IRF SHALL compare a declared proposal and in-scope tasks to changed behavior, give a concrete decision or check using a validated changed line and allow a grounded strength or challenge to the proposal. It SHALL omit routine style advice and keep findings advisory.

#### Scenario: An implementation falls short

- **WHEN** a changed behavior contradicts a declared task
- **THEN** the report shows the promise, consequence, a code link and a practical next step while preserving the full diff and review limits

#### Scenario: A proposal is unavailable

- **WHEN** the reviewer can evaluate the change but cannot evaluate the proposal
- **THEN** IRF may surface supported behavior and risks but withholds proposal scoring and makes no compliance claim

### Requirement: Explain score and progress

IRF SHALL show a weighted advisory score only with sufficient support, disclose category contributions and separate trusted checks from opinion. It SHALL compare only different revisions under equivalent scope in the same installation, repository and PR.

#### Scenario: A reviewer improves the implementation

- **WHEN** a later comparable assessment scores higher
- **THEN** the GitHub comment and private review card show the improvement without declaring findings resolved or changing merge conditions

#### Scenario: Evidence is missing

- **WHEN** a check is unavailable
- **THEN** it contributes no failed result and the report identifies the unavailable evidence

### Requirement: Accessible review cards

IRF SHALL use illustrated feedback with text equivalents on GitHub and an expandable private scorecard that respects reduced motion and retains no raw source, prompt or model prose.

#### Scenario: A reviewer prefers reduced motion

- **WHEN** the reviewer opens a scored revision in the private workspace
- **THEN** the score, breakdown, progress, evidence limits and report links are usable without animation

### Requirement: Concise GitHub publication

IRF SHALL limit a complete comment, including collapsed content, to 2,000 characters. It SHALL preserve a full-diff link, material warnings and incomplete status. IRF SHALL retain full inventory and evidence for deterministic evaluation while omitting exhaustive file, deferred task and unmapped criterion lists from GitHub.

#### Scenario: An oversized specification obscures the review

- **WHEN** a scoped PR changes scenarios in a large specification with hundreds of unmapped checks
- **THEN** IRF prioritizes the changed scenarios and reports the decisive outcome or limitation without listing the unrelated criteria

### Requirement: Multi-pass review

IRF SHALL review available text patches across sequential bounded local requests when a single request would omit changes. It SHALL reconcile their observations against scoped intent, preserve validated citations, publish one concise advisory report and expose current progress privately. Only aggregate progress may be persisted during the review. Existing deterministic authority and authorization guards remain in effect.

#### Scenario: Oversized review

- **WHEN** a scoped change contains implementation, interface and test patches exceeding one request
- **THEN** IRF includes each eligible patch within its work limits, considers interactions and counts each fully examined file once

#### Scenario: Partial coverage

- **WHEN** a patch is unavailable, a work limit is reached, a pass remains incomplete after recovery or synthesis is unsupported
- **THEN** IRF discloses incomplete analysis, reduces the advisory total in proportion to text coverage, identifies any additional reduction and never presents a failed review as clean

#### Scenario: A batch is rejected

- **WHEN** a grouped request repeatedly fails validation and work budget remains
- **THEN** IRF retries smaller groups, counts only validated results and attempts independent implementation assessments even if a group remains unavailable
- **AND** IRF computes a labeled partial score from supported ratings when the scope is valid, omitting a score if none are supported

#### Scenario: An assessment is interrupted

- **WHEN** a scoped assessment has supported ratings but a required dimension or the combined comparison cannot finish
- **THEN** IRF shows unrated dimensions, the adjusted total and its calculation, excluding the result from achievements and comparison history

#### Scenario: Work is superseded

- **WHEN** the worker loses ownership, authorization or the current revision between calls
- **THEN** it stops inference, discards stale evidence and never publishes that assessment

### Requirement: Explain the implementation and score its fit

IRF SHALL summarize the change and identify the central implementation with an explanation and a validated line link independent of findings. IRF SHALL distinguish proposal match, business logic and architecture match, evaluate architecture against the pinned target and disclose unavailable evidence. It SHALL retain the full-diff link and advisory status.

#### Scenario: A sound change has no findings

- **WHEN** a scoped implementation changes behavior and no defect is established
- **THEN** the report shows the recap and why the chosen changed implementation line matters without inventing a problem

#### Scenario: Supporting files provide the only citation

- **WHEN** only a test, metadata or an unsupported location is proposed as the foundation
- **THEN** IRF omits the unsupported implementation claim and withholds its grade

#### Scenario: Evidence is limited

- **WHEN** all usable text is reviewed but non-text assets or architecture guidance are unavailable
- **THEN** IRF labels limited coverage, identifies any unrated category and keeps non-text assets and absent architecture guidance neutral

### Requirement: Explain ratings where they appear

IRF SHALL show a concise reason for each awarded rating in the visible GitHub scorecard and distinguish limitations in the change from adjustments for incomplete review. Text SHALL convey the score independently of graphics or color.

#### Scenario: An area is mixed

- **WHEN** a scoped assessment rates an area mixed
- **THEN** the report shows what works and what falls short beside the rating and weight, without requiring the reader to expand details

#### Scenario: An explanation does not support the rating

- **WHEN** a low rating only describes the edit and remains unsupported after retry
- **THEN** IRF marks the affected area unrated and preserves other supported reasons, validated code references and coverage information

## MODIFIED Requirements

### Requirement: Explicit intent and scope

IRF SHALL prioritize the issuer's explicit PR declaration. If no declaration fields are present, IRF MAY use newly checked tasks from the complete diff of a single active OpenSpec change as advisory partial scope. It SHALL identify the source, require a matching proposal and tasks at the head revision, and never treat checkbox changes as verification, final delivery or merge authority. It SHALL report missing or ambiguous references without inferring compliance.

#### Scenario: An explicit declaration is present

- **WHEN** a PR contains a scope declaration and edits another checklist
- **THEN** IRF uses the declaration and requests repair if incomplete instead of falling back

#### Scenario: A proposal is missing

- **WHEN** the PR has neither a declaration nor an unambiguous task transition
- **THEN** the report explains how to supply the reference and makes no compliance claim

#### Scenario: A checklist identifies one change

- **WHEN** one active proposal has uniquely identified tasks changed from unchecked to checked
- **THEN** the reviewer receives those tasks and the report labels the detected partial scope

#### Scenario: Partial work has declared boundaries

- **WHEN** tasks 1.1 and 1.2 are declared and task 1.3 is deferred
- **THEN** IRF checks applicable criteria and standing constraints, preserves out-of-scope warnings and excludes task 1.3 from this review without listing deferred tasks

#### Scenario: Final validation is outside the pilot

- **WHEN** the issuer marks a PR as final
- **THEN** IRF labels proposal-wide verification pending and does not declare the proposal complete

### Requirement: Grounded review focus

IRF SHALL provide a short account of observed behaviour and impact, coverage limits and full-diff access while keeping a complete inventory internally. IRF SHALL preserve mandatory items and bypass focus selection when one file changes.

#### Scenario: A single critical file changes

- **WHEN** only one protected persistence file changes
- **THEN** the entire change remains accessible without selection and the report retains the critical flag, recap and evidence

#### Scenario: A failure path spans files

- **WHEN** a writer changes alongside its failure test and independent supporting edits
- **THEN** IRF groups the writer and test, explains the failure risk and keeps all remaining paths accessible through the full diff

#### Scenario: Context is insufficient

- **WHEN** a required changed patch is unavailable or model anchors are invalid
- **THEN** IRF identifies the gap, excludes invented references and marks required analysis incomplete
