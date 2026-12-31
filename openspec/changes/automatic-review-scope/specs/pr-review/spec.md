## MODIFIED Requirements

### Requirement: Explicit intent and scope

IRF SHALL prioritize a complete issuer declaration and surface invalid declarations. In Observe it MAY derive advisory partial scope from a unique active proposal in the PR description, a single newly introduced proposal or a single changed checklist. It SHALL validate the selected documents at pinned revisions, identify inferred scope, and never infer verification or final delivery from a checkbox.

#### Scenario: An explicit declaration is present

- **WHEN** a PR contains a scope declaration and edits another checklist
- **THEN** IRF uses the declaration and requests repair if incomplete instead of falling back

#### Scenario: The author names a proposal in prose

- **WHEN** the description identifies one active change directory or its proposal file
- **THEN** IRF selects that proposal and uses only its supported task changes, comparing just the objective when there is no task change

#### Scenario: A PR introduces a proposal and tasks

- **WHEN** one active proposal and a new checklist are added with a complete diff matching the pinned head
- **THEN** IRF can infer partial scope from its checked task IDs, excluding unchecked work

#### Scenario: A checklist identifies one change

- **WHEN** one active proposal has uniquely identified tasks changed from unchecked to checked
- **THEN** the reviewer receives those tasks and the report labels the detected partial scope

#### Scenario: A proposal is missing

- **WHEN** the PR has no usable reference or conflicting candidates
- **THEN** IRF explains how to supply the reference and makes no compliance claim

#### Scenario: Partial work has declared boundaries

- **WHEN** tasks 1.1 and 1.2 are declared and task 1.3 is deferred
- **THEN** IRF checks applicable criteria and standing constraints, preserves out-of-scope warnings and excludes task 1.3 from this review without listing deferred tasks

#### Scenario: Final validation is outside the pilot

- **WHEN** the issuer marks a PR as final
- **THEN** IRF labels proposal-wide verification pending and does not declare the proposal complete

## ADDED Requirements

### Requirement: Independent scoring without proposal scope

IRF SHALL preserve supported business logic and architecture points when proposal match cannot be assessed. It SHALL disclose the partial denominator, withhold progress comparisons and never award points for missing evidence.

#### Scenario: A review lacks a reliable task reference

- **WHEN** the reviewer validates implementation and target evidence but cannot resolve a proposal
- **THEN** IRF shows a partial score for those areas with proposal match unrated and keeps full-diff access

#### Scenario: No supported assessment

- **WHEN** all assessments are unavailable
- **THEN** the report remains unscored
