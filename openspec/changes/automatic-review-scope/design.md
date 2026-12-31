## Context

The worker selects an OpenSpec root before fetching documents. Core resolves task scope only after the pinned documents are available. The scorecard already evaluates business logic and target conventions separately.

## Goals / Non-Goals

Handle ordinary PR descriptions and changes shipped with new OpenSpec artifacts. Preserve explicit scope, repository isolation and human authority. Do not fetch URLs from PR text, execute PR code or treat checked boxes as compliance.

## Decisions

1. A structured declaration wins. An incomplete declaration cannot be silently replaced. Otherwise prefer one active change path in the description, then one candidate from a newly added proposal or changed checklist. Reject ambiguity, traversal, archives, renames and incomplete inputs.
2. Check new checklist content against the head document and absence at the target. For existing files keep matching unchecked-to-checked transitions and unchanged wording. Exclude open work and earlier completions. A named or introduced proposal without task changes can supply the objective alone.
3. Keep inferred scope partial. Show its source in the report. When scope is unusable, omit proposal points from the denominator while retaining independently validated areas. No rated area means no score.
4. Test with synthetic fixtures and a read-only replay on the affected PR. Preserve the existing publication and retention boundaries.

## Risks / Trade-offs

A reference in prose can be incidental. Restrict recognition to active repository-relative paths and explicit proposal names. Do not infer completion of an entire proposal. Keep malformed declarations and conflicting inputs visible. Partial scores must disclose the assessed weight.
