## ADDED Requirements

### Requirement: Evidence-based quality points

IRF SHALL calculate advisory points from fixed criteria for proposal match (40), business logic (35) and architecture match (25). Each deduction SHALL explain a material consequence, cite a validated changed implementation line and suggest an improvement. IRF SHALL disclose coverage separately and preserve older scorecard interpretation.

#### Scenario: An operation can be charged twice
- **WHEN** a supported finding explains how a retry creates another charge
- **THEN** IRF shows the points lost, links the affected code and explains how to preserve the operation key

#### Scenario: Analysis stops early
- **WHEN** a patch or criterion cannot be assessed
- **THEN** IRF discloses the gap, scores only supported criteria and omits the total if none are supported

### Requirement: Repeatable assessment

IRF SHALL reuse validated assessments within the worker lifetime and cache limits only for equivalent authorized inputs. IRF SHALL measure fresh review variation independently.

#### Scenario: The operator repeats a review
- **WHEN** identical scope, revisions, evidence, configuration and rubric have a valid cached assessment
- **THEN** the worker reuses it and still checks authorization and freshness before publishing

#### Scenario: Context changes or assessment fails
- **WHEN** inputs change or a previous assessment failed validation
- **THEN** the affected assessment runs again

#### Scenario: Independent consistency benchmark
- **WHEN** ten independent reviews run on the same fixture
- **THEN** the benchmark reports all outcomes and passes only if ten valid scores fall within five points of their median
