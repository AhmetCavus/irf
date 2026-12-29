## Context

The previous schema had no judgment of whether a change fulfilled its purpose. A file count and an empty risk list could convey success without answering the key question.

## Goals / Non-Goals

Prioritize a real consequence or decision, reward strengths and show progress on one PR. Never grade people, count formatting issues, infer undeclared intent, execute candidate code or give the model approval authority.

## Decisions

- Request a short comparison and a practical challenge anchored to submitted changes. Use declared tasks only. Keep partial scope distinct from deferred work. Without declared intent ask for a behavior review only.
- Use bounded rubric levels for delivery (40), engineering (20) and reliability (25). Trusted current CI outcomes contribute test confidence (15). Exclude unavailable checks and normalize the remaining weights. Withhold scores when essential evidence is missing. Keep ratings separate from mandatory policy.
- Retain only typed score facts alongside existing history. Compare the same PR across distinct heads with matching policy, target, proposal, task scope, rubric and test basis. A point improvement never proves a defect was fixed.
- Use fixed original animated artwork on GitHub without repository data in asset URLs. Render private graphics locally with text equivalents. Retain the single-comment and publication guards.

## Risks / Trade-offs

Ratings reflect judgment. Disclose context gaps, make the rubric inspectable and avoid celebratory treatment of unresolved serious concerns. Legacy records without score facts stay readable. A rollback can ignore the added optional fields.

## Large proposals

A large proposal was discarded even though its objective and the declared tasks fit alongside the implementation. Prefer a complete objective or acceptance section and all declared tasks over unrelated standing criteria. Tell the reviewer and reader about the reduction. A scoped comparison is useful even when a whole-PR score would be misleading. Do not infer a proposal from a filename or give a score for omitted context.

## Scope precedence

The operator requested automatic discovery after a PR with three explicit checkbox transitions produced a review with zero tasks. In Observe, an unambiguous change to the task checklist can supply advisory scope without modifying the PR. A declaration in the description always wins. Partial or invalid declarations require repair. Only accept one active proposal, a complete task diff and unique, newly checked tasks that match the head snapshot. Treat this as a partial review. Do not infer completion, acceptance evidence or new trust from a checked box.

## Focused reviews

One report spent over 54,000 characters on unlinked CI criteria and lost its comparison to an unsupported citation. The operator requested concise output even when expanded. Keep the complete inventory, policy evaluation and evidence in the review pipeline. Replace exhaustive GitHub lists with a bounded summary and direct links. Prioritize specific changed scenarios over arbitrary standing criteria in reduced context. Validate every selected anchor and leave unsupported assessments unscored.

The private reviewer sometimes combined the question from one example with a check from another. For an oversized requirement with new examples, send one intact scenario that fits, preferring failure, recovery and privacy language. Keep prior and replacement scenarios together for revisions. This English-language heuristic only orders context. It cannot change evidence or determine that a defect exists. The reviewer must select a supplied scenario, task and changed line. For ordinary reviews ask for the consequence of a finding, such as a wrong result or a broken workflow, instead of asking the model to assign an abstract severity.

## Multi-pass review

Reuse a single assessment when all available patches fit. When some would be dropped, plan sequential local requests for implementation, user experience, tests and supporting changes. Include scoped intent throughout. Split large patches with original line coordinates. Use a final request to compare validated observations across groups and reconcile them with the proposal. Treat all generated text as untrusted. Never publish per-pass results. Keep evidence and excerpt data in memory only. Disclose unavailable content, invalid or failed passes, skipped parts and incomplete synthesis. Count each file only after all its parts return usable results.

Use the existing job lease for stage and count updates. Recheck authorization, ownership and revision between calls. Show live progress on the dashboard and pending reviews. Limit each attempt to 32 analysis passes plus comparison. Retry rejected structured output once per pass with renewed authorization. Keep related implementation and test patches together in the comparison when they fit. No background agent dispatch. A larger review takes longer. Rollback uses the previous worker and ignores transient progress fields.

## Recap, central implementation and rubric version 2

The initial comment could lead with a narrow question and link only a test. Give the maintainer a short recap and a separate starting point in the changed implementation. Explain the mechanism behind the change even on a clean review. Validate a real submitted changed line on the correct revision, excluding tests, metadata and incidental edits. Keep findings and their references separate.

The new advisory rubric replaces the original four categories for new assessments. Evaluate scoped proposal match (40%), business logic (35%) and architecture match (25%) with separate bounded local requests. Use pinned target guidance, decision records and existing code as architectural evidence. Treat repository contents as untrusted. Omit unsupported dimensions and label limited evidence. An unadjusted aggregate needs proposal and logic support and complete eligible text coverage. Non-text omissions and reduced context must stay visible. Missing tests or formalities do not subtract points. Preserve historic cards and isolate incompatible score deltas. Only structured ratings may enter history.

## Recovery and coverage

Retry invalid results and transient errors once with a fresh ownership check. For a repeatedly rejected group, split the group while the 32-pass budget allows. Never re-use rejected output. Reconcile only successful observations. Count a file only after all its parts succeed. Keep coverage and comparison status independent of the scoring prompts. The operator requested a reduced total when checks stop. This supersedes the earlier requirement to withhold the aggregate on partial analysis. Use validated ratings only. Missing expected ratings earn no points. Keep genuinely unavailable architecture guidance neutral. Scale earned points by completed text coverage. Apply one further 10% reduction for an unsupported combined comparison or reduced implementation context. This is an advisory convention to distinguish an incomplete cross-file check from full synthesis. Show the calculation. Exclude adjusted scores from achievements and deltas. No score is possible without a valid scope and at least one supported rating.

## Visible score explanations

Explain the business rating with a condition and the resulting behavior, separately from the description of the selected implementation line. A mixed rating must identify both supported behavior and a specific limitation. Weak and broken ratings need an observed failure or gap. Reject generic process descriptions and copied material. A failed explanation gets one bounded retry with the usual access checks. Omit unsupported claims, keep separately validated evidence and apply the existing partial scoring rules.

Use a short visual score header and a narrow table with text equivalents. Put the reason and weight beside each grade. Show a high-impact cap and coverage adjustment explicitly. Keep source links pinned, details collapsible and the report within 2,000 characters. Do not retain free-form review text in the private history.
