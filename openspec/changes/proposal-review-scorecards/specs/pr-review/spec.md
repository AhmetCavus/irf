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
