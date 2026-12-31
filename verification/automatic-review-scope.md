# Automatic review scope

[Proposal](../openspec/changes/automatic-review-scope/proposal.md) · [Tasks 1.1–1.3](../openspec/changes/automatic-review-scope/tasks.md)

## Read-only replay

A previously unscored review examined 22 files and selected zero tasks. Its description named one active OpenSpec change. The proposal and checklist were added together. The original implementation required a modified checklist and reported the complete patch as missing.

Two fresh local reviews used the original description and the same pinned revision. Both selected the twelve checked tasks, excluded one open task, examined all 22 files and produced a score. The proposal, business logic and architecture requests all fit within the existing request limit. No candidate code ran, no review was published, and the worker's persistent history was left unchanged.

| Run | Proposal | Business logic | Architecture | Assessed points | Normalized score | Comment length |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | Unrated | 12/12 | 22/22 | 34/100 | 100/100 | 1,782 |
| 2 | 12/12 | 30/30 | 25/25 | 67/100 | 100/100 | 1,928 |

Both reports were partial. The local reviewer produced an invalid combined assessment on both runs. The first run also lacked a valid proposal assessment. The second showed the detected scope, all three assessments and a link to the central implementation. Neither report was truncated. A score of 100 means no deductions among assessed criteria. It does not imply full coverage or proposal completion.

## Automated checks

All 141 tests passed. Core, host and admin TypeScript checks, the admin build, Yoster validation and strict OpenSpec validation passed. Synthetic tests cover declaration precedence, natural references, multiple proposals, new checklists, existing task transitions, incomplete documents, objective-only scoring and the worker's published report. The live replay used the original directory reference. Additional bare change-name syntax was verified with synthetic inputs.
