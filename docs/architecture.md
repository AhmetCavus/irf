# IRF · Intelligent Review Focus

**Architecture and spec-driven delivery plan · v1.2 · 18 December 2026**

**Decision baseline** · AD-001 through AD-020. AD-005 is a working default. AD-015 is accepted: repository isolation. This document proposes a technical design and a delivery order for those decisions. Implementation and pilot measurements are pending.

## 1. Product vision

A solo maintainer reviewing a queue of agent-authored pull requests needs to see where a change could break a promise made in the proposal. IRF connects each change to its declared proposal, reports what the code actually does, and points the maintainer to the few decisions that need attention. The maintainer owns the review and the merge.

The first useful outcome is a GitHub report that lets the maintainer answer four questions in 30–60 seconds. That time is a target for understanding the recap. The review itself can take as long as needed.

| Step | Question for the maintainer | What IRF provides |
| --- | --- | --- |
| Understand | What will users or operators experience differently? | A short account of intent, observed implementation, impact and uncertainty. |
| Validate | Which promise was made and what evidence exists? | Proposal, declared tasks, baseline, specification edits and CI evidence per requirement. |
| Focus | Where should I look first, and why? | Behaviour groups, exact diff links, policy-critical items, unrequested changes, missing context and a link to the entire diff. |
| Decide | What do I need to do next? | Specific checks or questions, a way to acknowledge critical items and an optional corrective prompt for selected findings. |

The design targets a self-hosted tool with a public IRF codebase and separately distributed Yappio runtime for a single operator across selected repositories. The first adapter reads OpenSpec. Inference defaults to the operator’s local CPU server. The first workflow lives in GitHub. A private inbox later ranks PRs across repositories and links back to GitHub.

**Authority.** The issuer names the proposal, declares scope, implements and tests. CI produces independent evidence. IRF checks deterministic rules and offers interpretations. The human chooses what to investigate, accepts specification changes, requests fixes and decides whether to merge. IRF neither executes PR code nor approves, rewrites or merges changes.

### A worked review · synthetic online checkout PR #42

> **Prevent duplicate charges after payment timeouts**  
> `safe-payment-retries` · tasks 1.1 and 1.2 · partial · head `a17c9e2` · 6 files  
> **Recap.** Checkout now retries a timed-out payment. Each retry generates a new idempotency key. If the gateway processed the original request but its response was lost, a retry may charge the customer twice. The build and successful retry test passed; the response-loss test is missing.  
> **Start here.** Open `PaymentService.ts:41–52` beside `PaymentService.test.ts:66–83`. Check whether retries reuse the same operation key. Then inspect `CheckoutService.ts:88–101` for ambiguous payment status handling.  
> **Coverage.** Six paths inventoried. Three files in focus. Two supporting files and one documentation change are listed below the focus area. Gateway-specific guarantees remain unverified. The full diff remains available.

| Evidence in the example | Classification | Consequence |
| --- | --- | --- |
| `R1` successful retry, bound to `retry-success` on this revision | Verified by the specified test within its scope | Link to result and implementation. |
| `R2` no duplicate charge after response loss, required test absent | Deterministic evidence gap | Observe reports it. Validate and Enforce withhold contract success. |
| Regenerating the idempotency key may cause duplicate charges | Advisory finding, tied to `R2` | Surface the concern with its code reference. The model cannot fail a check on this basis. |
| A protected payment path changed | Deterministic policy match | Include it even when the focus budget is full. Enforce requires human acknowledgement. |
| `R3` reconcile unresolved payment status, task 1.3, outside this partial PR | Deferred work | Show it in proposal progress. Include it in final validation. |

If the missing test later passes on a new revision, IRF still shows remaining code concerns. In Enforce, a completed current review and applicable human acknowledgements are also required. A passing procedure can coexist with a serious advisory finding. This example is synthetic; it is not a measured result.

For a **one-file PR**, show the complete change and omit focus selection. Retain the recap, proposal validation, evidence, critical-item rules and human decision. Use a direct full-diff link when the whole file cannot fit in the report. State separately how much was analysed.

## 2. Capability map

Delivery slices are proposed. A repository’s enforcement level is a separate operator choice. Shipping a capability never promotes a repository.

| Capability | First useful behaviour | Expansion | Decisions |
| --- | --- | --- | --- |
| Connect repositories | Selected installations, authenticated events, manual review, freshness tracking | Opt-in automatic runs and reconciliation | 001, 004 |
| Understand intent | Resolve an explicit OpenSpec proposal, tasks, constraints, criteria and version | Additional adapters only on demand | 002, 003, 016 |
| Validate evidence | Check the engineering contract and current CI evidence | Require trusted checks after calibration | 006, 010, 020 |
| Plan attention | Inventory the entire diff, group related files and surface exclusions | Revisit impacted groups and unresolved findings | 005, 013, 017 |
| Assist decisions | Grounded recap, why each group matters, human review in GitHub | Acknowledgements and selected corrective prompts | 006, 014, 018, 019 |
| Track delivery | Partial task declarations and a whole-proposal check on completion | Cumulative evidence, later regressions and reverts | 008, 009 |
| Operate privately | Local routing, structured history and explicit gaps | Allowed cloud routes and private multi-repository inbox | 007, 011, 012 |
| Repository isolation | Analyze only the repository containing the PR | External effects may be noted as unverified, without reading consumers | 015 |

### Architectural characteristics and trade-offs

| Priority | Design response | Verification |
| --- | --- | --- |
| Critical coverage | Build a mandatory set before ranking. Expand the report if risk exceeds the budget. | Compare every selected set with a human-labelled full diff. Count omissions before time savings. |
| Explainability | Distinguish rules, evidence and interpretation. Give each finding a source or mark the missing link. | A maintainer can recover the exact version, expectation and reason from any item. |
| Freshness | Invalidate reports when their inputs change. Reject old results and commands. | Replay out-of-order events, force pushes, base changes and metadata-only edits. |
| Privacy | Route locally by default. Keep transient source material out of history and logs. | Interrupt the local endpoint and inspect egress, storage and error logs. |
| Availability | Separate deterministic checks from inference and keep bounded background work. | Validate can finish during a model outage. Enforce reports incomplete review. |
| Responsiveness | Coalesce superseded jobs and expand context only when relevant. | Measure queue time, inference time and total time on the actual CPU server. |
| Evolvability | Keep a small domain model behind the OpenSpec adapter. | Change a fixture’s layout without changing the policy evaluator. |

**Boundaries for v1.** One installation owner, GitHub pull requests, selected repositories, a single declared proposal per pilot PR, CI supplied by the repository and an owner-controlled inference policy. Multiple repositories can share the service without sharing review context. A marketplace distribution, multi-tenant hosting, a custom editor, automatic agent dispatch and a persistent code index are outside the first delivery.

## 3. Architecture · proposed implementation

**Style.** Modular monolith using Node.js/TypeScript and Yappio for application hosting, React/MUI for the private inbox, and MongoDB for durable jobs and structured review records. IRF Core remains independently buildable and testable without Yappio. A single worker slot is the initial local inference default. Existing CI and configurable inference endpoints remain separate. Docker Compose is the standalone deployment mechanism; Yoster is optional hosting management. See [technical baseline](technical-baseline.md) for distribution and dependency constraints.

This keeps version checks, job leases and state transitions together. If inference becomes the bottleneck, move worker execution behind the same job boundary. Add a broker or a code index only when measured workloads justify it.

### C1 · System context

```mermaid
flowchart TD
    issuer["Issuer or coding agent"] -->|"PR, tasks and tests"| gh["GitHub PR and repository"]
    owner["Human maintainer"] -->|"Review, acknowledge, merge"| gh
    gh -->|"Events, diff and specification"| irf["IRF · self-hosted"]
    gh -->|"Build request"| ci["Repository CI"]
    ci -->|"Results for exact revision"| gh
    irf -->|"Report and checks"| gh
    irf -->|"Selected context"| llm["Allowed inference endpoint"]
    llm -->|"Advisory analysis"| irf
    irf -->|"Private inbox later"| owner
```

### C2 · Runtime containers

```mermaid
flowchart TD
    gh["GitHub App API and events"] -->|"Verified delivery"| app["IRF service · API and worker"]
    app -->|"Claims, results and audit"| db[("MongoDB")]
    app -->|"Short-lived context"| local["Local CPU model"]
    app -.->|"Explicitly allowed only"| cloud["Optional cloud endpoint"]
    app -->|"Checks and report"| gh
    browser["Operator browser"] -.->|"Private inbox later"| app
```

Only the application holds GitHub credentials. The model endpoint receives a bounded input, cannot use tools and cannot update GitHub. Repository CI runs outside the IRF service. The browser never receives an installation token.

### C3 · Logical components inside the IRF service

```mermaid
flowchart TD
    intake["Event and command handler"] -->|"Resolve live state"| run["Review coordinator"]
    run --> spec["OpenSpec adapter"]
    run --> diff["Diff inventory and context"]
    run --> ci["CI evidence reader"]
    spec --> rules["Contract and policy evaluator"]
    ci --> rules
    diff --> rules
    diff --> focus["Behaviour groups and focus"]
    rules -->|"Mandatory items"| focus
    spec --> focus
    focus --> model["Inference gateway"]
    model -->|"Grounded suggestions"| report["Report composer"]
    rules --> gate["Deterministic check evaluator"]
    run -->|"Freshness and human actions"| gate
    gate --> publish["GitHub publisher"]
    report --> publish
    publish --> history[("Review and proposal history")]
    history -.->|"Previous checkpoint"| run
```

The coordinator durably records state before publication. The history arrow from the publisher denotes the publication receipt. The check evaluator sees a completion flag derived from the review protocol, plus deterministic facts and authenticated actions. No severity or verdict from the model enters a gate.

| Component | Responsibility and output | Where it stops |
| --- | --- | --- |
| Event and command handler | Verify delivery, deduplicate, authenticate the actor, accept only supported commands. | Cannot run code or interpret a PR comment as configuration. |
| Review coordinator | Reconcile live state, assign a generation, lease a job, cancel obsolete work, record coverage and completion. | Cannot mark missing evidence as verified. |
| OpenSpec adapter | Read a proposal, linked tasks, requirements, baseline and proposed deltas into stable domain records. | Unknown structure returns an actionable parse error. |
| Diff inventory and context | Enumerate paths, renames, deletions and unavailable content. Fetch selected hunks and dependencies at pinned revisions. | Cannot silently discard large or inaccessible files. |
| CI evidence reader | Bind trusted producer, workflow, revision, run attempt and result to a declared criterion. | Does not run tests, install packages or trust author-supplied success text. |
| Contract and policy evaluator | Calculate rule outcomes, required evidence and critical item identities from trusted configuration. | Cannot adopt new policy from the candidate PR. |
| Focus planner and inference gateway | Build behaviour groups, request one structured analysis where possible, validate anchors and label uncertainty. | Cannot remove protected items, change permissions or issue commands. |
| Report composer and publisher | Render one updatable report per PR, targeted links and checks. Re-read freshness before writing. | Cannot approve a PR, push code or merge. |
| Review and proposal history | Store revision-scoped records, authorized actions, evidence and publication receipts. Derive progress and the private inbox. | Excludes raw source, full prompts and transcripts. |

### Processing a new revision

1. Verify the signed delivery over the unmodified request body, check event type, installation and repository, then persist its delivery ID and job intent before responding. Repeated deliveries are safe to replay. Retry a failed job from durable state.
2. Read the live PR. Resolve the actual target tip, head, comparison base and material metadata. Skip analysis while the PR is a draft. On close or merge cancel queued work and reconcile proposal progress. On reopen or return to review, create a fresh generation.
3. For enabled checks, refresh deterministic state on relevant changes independently of a manual model request. In manual mode show an explicit review command. In automatic mode coalesce pushes on ready PRs. Record a running lease, timeout and retry count.
4. Resolve the proposal and versions. Inventory the entire change, then evaluate the contract and trusted CI. If the reference is missing, publish the exact repair and suppress any claim of specification compliance. Still show the available diff, factual recap and critical-path warnings where possible.
5. Assemble context, call an allowed model and validate returned references against the current inventory. Create the human report. If context is incomplete, describe exactly what could not be reviewed. Required missing inputs prevent review completion.
6. Re-read live state before publishing, updating a check or applying a human action. Compare the generation in a transaction. Discard stale work. Serialize writes per affected check and reconcile missed events and API failures. Keep one current report plus immutable structured history.

**Review identity.** Use installation, stable repository ID, PR number, target ref and tip, comparison base, head SHA, normalized proposal and task metadata, baseline and candidate specification digests, effective policy version and review protocol version. Store the CI evidence digest and latest run attempt with each evaluation. The report generation also changes on material evidence changes. If only the evidence changes, reuse unaffected analysis while recalculating evidence-dependent findings and the gates. A delivery ID deduplicates transport events. It cannot identify a review.

**Check identity limitation.** GitHub check runs attach to a commit. Multiple PRs can share a head, and a PR description can change without altering that head. Serialize updates by repository, head and check name. For the pilot, flag ambiguous shared-head contexts and withhold required success until the contexts are separated or proven equivalent. Invalidate success promptly on material edits. Webhook delivery and check publication are asynchronous, so changes and merges can race. Restrict promotion to workflows tested end to end. Keep untested fork and merge-queue flows in Observe.

## 4. Engineering contract and specification evolution

Every PR, including a one-file fix or a specification-only change, identifies its proposal. The issuer supplies this reference. IRF never infers it from a branch name, issue title or semantic similarity.

### Proposed PR body for the pilot

```text
Proposal: openspec/changes/safe-payment-retries/proposal.md
Tasks: 1.1, 1.2
Delivery: partial
Evidence: retry-success, retry-response-lost
```

Require one unambiguous in-repository proposal. Resolve paths under the configured OpenSpec root at pinned revisions. Reject traversal, external URLs, symlinks outside the allowed tree and ambiguous task identifiers. Parse task identifiers as strings. The delivery marker selects partial or final validation. Evidence labels express what to look for. The issuer cannot self-certify passing CI. Keep objective, criteria, constraints and rationale in linked OpenSpec documents to avoid duplicating them in the PR.

### Engineering contract · proposed operational tests

| Rule | Deterministic check | Human or assisted review |
| --- | --- | --- |
| EC-001 · Reference | A single valid proposal and declared tasks resolve on the intended version. | Confirm that the chosen proposal is the right one. |
| EC-002 · Intent | Objective, scope and expected behaviour are present in the proposal or linked material. | Judge clarity and business impact. |
| EC-003 · Acceptance | Declared work maps to identifiable criteria or scenarios. | Judge whether the scenarios are sufficient. |
| EC-004 · Scope | Check task membership and any explicit allowlist or exclusion from trusted rules. | Highlight semantic scope drift and apparently unrelated edits. |
| EC-005 · Evolution | Detect specification edits, show the delta and require a recorded rationale. | Assess weakened guarantees and accept the exact proposed version. |
| EC-006 · Evidence | Match required checks to trusted producers and the current revision. | Assess whether the tests exercise the relevant risk. |
| EC-007 · Authority | Authenticate human actions. In Enforce require valid acknowledgements for deterministic critical items. | The operator owns acceptance and merge at every level. |

Each rule result contains a rule ID, state, source, applicable version, reason and next action. Use `pass`, `fail`, `pending` or `unknown`. An explicitly inapplicable rule needs a recorded reason from trusted policy. A missing required fact cannot become a pass. Review completion and the acknowledgement portion of EC-007 are evaluated separately from the contract check.

### Baseline, candidate and acceptance

| Situation | What IRF compares | What the maintainer sees |
| --- | --- | --- |
| Existing proposal, implementation only | Effective specification at the trusted target against the PR’s implementation and evidence. | Current scope, any drift and applicable criteria. |
| Existing proposal changes in the PR | Baseline and candidate versions, additions, modifications, deletions, renames and rationale. Assess both where applicable. | A prominent specification delta. Show removed protection even if the new tests pass. |
| First proposal introduced by the PR | Resolve the explicit candidate reference and mark it provisional. Compare against any existing project constraints. | New expectations awaiting human acceptance. Baseline compliance is unknown where no baseline exists. |
| Missing, deleted or ambiguous proposal | Record the resolution failure and retain whatever inventory can be verified. | A repair instruction. No invented intent or compliance score. |
| Policy, ADR or evidence workflow edited | Evaluate the PR with the previous trusted rules and producer definitions. | Highlight the proposed change. Activate only through the trusted owner process. |

**Example.** A proposal originally guarantees that a timed-out payment cannot cause a second charge. A patch changes the requirement to “show an error”. IRF displays the lost guarantee, the reason supplied, affected code and removed test. A documented rationale satisfies a structural check only. The operator still decides whether the new behaviour is acceptable.

Keep four facts separate. **Documented** means the change and rationale exist. **Accepted** means the human has accepted this version through the repository’s normal review or merge process. **Implemented** identifies the code and revision. **Verified** identifies evidence for the specific criterion and tested state. Acknowledging the specification delta records that it was inspected. It cannot approve the spec. An edited specification needs renewed consideration. When the repository uses merge as acceptance, record acceptance only after the authorized merge is observed. No separate pre-merge acceptance service is needed.

### Partial delivery and final validation

1. Resolve the declared tasks and their criteria. Apply always-on constraints and inspect all changed paths, including undeclared effects. A partial declaration cannot exempt unrelated changes or an existing invariant.
2. Track each task as declared, present in a candidate, merged or reverted. Track evidence separately. A checked box in a tasks file cannot establish either merge or verification.
3. For `Delivery: final`, reconstruct the proposal on the current target plus the proposed change. Reconcile all tasks, prior PRs, changes in the specification and outstanding gaps. Check every applicable criterion, including those delivered earlier.
4. Bind evidence to the state actually tested. A previous head’s passing job is historical. Require fresh evidence for the integrated state where policy calls for it. If that state cannot be verified, report the gap. A passing head check alone cannot certify an untested combination.
5. Reconcile the merged state before declaring the proposal complete. Show individual work as merged even when proposal-level verification is pending. A later revert or requirement change reopens affected status.

The first version can reconstruct final scope from Git and CI when requested. A later persistent projection improves speed and shows cumulative progress in the inbox. The projection is rebuildable from authoritative sources and the recorded human actions.

## 5. The review experience

### How IRF selects the core of a PR

1. **Inventory first.** Enumerate every changed path, previous name, deletion, binary, generated file and unavailable patch. Compare retrieved coverage with the reported total. Do not equate inventory with semantic analysis.
2. **Preserve mandatory material.** Always surface policy-critical changes, specification edits, failed evidence, unresolved prior findings, substantial uncertainty and possible unrequested behaviour. Only deterministic policy matches can create a mandatory acknowledgement. A warning can be prominent without becoming a merge condition.
3. **Group by behaviour.** Associate relevant implementation hunks, callers, tests and documented intent. A group may span several files. One file may participate in several groups. Leave unlinked changes visibly unassigned.
4. **Expand selectively.** Start with the proposal, changed code and criteria. Follow relevant interfaces, callers, dependencies, tests and ADRs within an explicit budget. Mark which items lacked context. Send a bounded structured request to the model. Reuse its validated output for the recap, focus explanations and findings.
5. **Choose the view.** For one file, bypass selection entirely. For a small multi-file change where selection saves little, show the full diff. For larger changes, keep the mandatory set, rank remaining groups by consequence and uncertainty, then prefer groups that cover distinct criteria. Use paths and line anchors as stable tie-breakers. Expand the view when mandatory material exceeds the budget.
6. **Expose the remainder.** State what was inventoried, examined, included, deferred and unavailable. Link every omitted path and the complete GitHub diff. Preserve the difference between deliberately unselected and unanalysed material. If required coverage is missing, mark the review incomplete.

**Proposed report order.** Actual behaviour and impact → proposal and declared work → contract and evidence → human focus with reasons → unresolved questions and coverage → full diff and next action. Use one updated top-level report and reserve line annotations for grounded, actionable observations.

### Findings and follow-up

Every finding carries a stable identity within its report, the relevant proposal version, task and requirement where available, a file with base or head side and lines, evidence references, the observation, possible impact, uncertainty and a concrete next step. An absent mapping is marked unknown. Invalid model references must be rejected or presented as ungrounded questions. Never manufacture a line number.

A **human checkpoint** records which groups the operator explicitly inspected. A new push makes the prior automated report stale. Compare new and affected groups with the last human checkpoint. Retain unchanged progress only when the code, relevant dependencies, requirement and policy still match. Resurface unresolved concerns even if untouched. If matching is uncertain, show the group again. A model run cannot move the checkpoint.

An **acknowledgement** records inspection of a specific critical item. For example, `/irf acknowledge IRF-042` is valid only for the item assigned that unique ID in the current report for this PR. Never reuse the ID on a different revision. Retain the old audit event and ask for fresh acknowledgement when the bound revision or item changes. Carry forward visual progress separately. This conservative implementation is proposed for the pilot.

A **corrective prompt** is generated only for findings the human selected. Include the proposal, task IDs, expected behaviour, affected locations, constraints and regression tests. Show the prompt for copying. The operator decides where to send it. On the next revision, recheck the finding against the implementation and evidence. A copied prompt cannot close an issue.

> **Example corrective prompt · selected finding F-01**  
> For `safe-payment-retries` task 1.2, prevent duplicate charges when the gateway processes a payment but its response is lost. Inspect idempotency-key generation in `PaymentService.ts` and the related test. Add a response-loss regression test that verifies one logical payment cannot produce two charges. Preserve unrelated checkout behaviour. Report test evidence and remaining gateway assumptions.

### GitHub commands and the private inbox

| Proposed interaction | Effect | Authority |
| --- | --- | --- |
| `/irf review` | Queue or refresh the current review. Duplicate requests reuse active work. | Operator or trusted requester allowed by policy. |
| `/irf checkpoint G-17` | Record explicit inspection of a current, uniquely issued behaviour group. | Operator only. |
| `/irf acknowledge IRF-042` | Record a current policy item as inspected and recompute the review check. | Operator only. |
| `/irf prompt F-01` | Prepare a copyable prompt for the selected finding within the authorized review surface. | Operator only. |

Use an exact new standalone comment on a PR. Verify the numeric actor ID, installation, repository, PR, comment creation event, live authorization and current report binding. Ignore quotes, edits, bots and replays. Store the source event and time. Keep agent credentials separate from the human account. If an agent can act as the operator, IRF cannot establish who acted. Keep the repository below Enforce until that separation exists.

The later private inbox answers “Which PR needs my attention next?” Show a short reason, repository, proposal, age, status, unresolved critical items and link. Put actionable human decisions before waiting CI. Separate issuer repairs from human review and distinguish incomplete analysis from ready work. Keep final review actions on GitHub. Any provisional dependency warning stays in the private inbox and discloses no private repository names in another PR.

## 6. AD-020 · Progressive enforcement

Each repository starts in **Observe**. Promotion and rollback require an operator decision. A policy level expresses desired behaviour. Actual merge enforcement depends on compatible GitHub rules and the expected source of the required checks.

| Level | Required GitHub checks proposed for IRF | What can hold up a merge | What remains advisory |
| --- | --- | --- | --- |
| 1 · Observe | None | Nothing from IRF, including invalid references or outages. Existing repository protections still apply. | All IRF diagnostics, findings and requested actions. |
| 2 · Validate | `IRF / contract` | Missing or invalid proposal, deterministic contract violations, missing or failing required evidence. | Model output, incomplete assisted review and missing critical acknowledgements. |
| 3 · Enforce | `IRF / contract` and `IRF / review` | All Validate conditions plus an incomplete or stale current review or missing required human acknowledgements. | All semantic conclusions, severity estimates and recommendations from the model. |

### Decision table

“Open” means IRF imposes no hold. Other repository rules and the human decision still apply. Assume all unrelated conditions pass. “Wait” means required work has yet to finish. “Hold” means a repair, retry or human action is needed.

| Condition | Observe | Validate | Enforce | Next action |
| --- | --- | --- | --- | --- |
| Missing, ambiguous or invalid proposal | Open | Hold | Hold | Issuer fixes the PR body. |
| Required CI still running | Open | Wait | Wait | Re-read the current run on completion. |
| Required test absent, failed or on an old revision | Open | Hold | Hold | Supply a trusted current result. |
| No authorized model available or required context unavailable | Open | Open | Hold | Restore the endpoint or retrieve the missing material. |
| Manual review has yet to be requested | Open | Open | Wait | Show `/irf review` and the current revision. |
| Automated analysis became stale, refreshed contract passes | Open | Open | Wait | Refresh the current review. |
| Critical item lacks current human acknowledgement | Open | Open | Hold | Operator inspects and acknowledges it. |
| Advisory model concern only, all required steps complete | Open | Open | Open | Human evaluates the concern. |
| All required checks pass | Open | Open | Open | Human decides what to do. |

### Technical policy

```text
contract_ok = valid_reference AND structural_rules_pass AND required_evidence_current_and_passed
review_ok   = review_complete AND review_current AND all_required_items_acknowledged

Observe    requires no IRF checks
Validate   requires contract_ok
Enforce    requires contract_ok AND review_ok
```

An empty set of required items is satisfied. An unknown set caused by missing inventory is incomplete. An explicitly optional check may be absent. Required results in an unknown state never count as success. A structurally valid report with a severe advisory finding is complete when the protocol and coverage requirements are met. Missing required inputs, model failure or an unusable response are operational failures. The model cannot declare that the protocol failed because it dislikes the code.

**Publication.** Recalculate the contract independently of inference. Publish a pending required check while valid work is outstanding and an actionable failure on confirmed gaps or timeout. Return success only for a positive rule result. Never use `neutral` or `skipped` for unresolved mandatory work. In manual Enforce mode, establish a pending review check as soon as the PR is ready, before any review command. Recompute after acknowledgement and reconcile on PR, base, policy and CI changes.

**Promotion.** Test both check names, expected GitHub App source, branch coverage, up-to-date branch requirements, administrator exemptions and bypass permissions in a disposable repository. Prove missing runs, old successes and outages cannot be mistaken for current passes in every supported flow. Compare configured and effective protection. If they differ, show configuration drift and keep the repository at the last verified level. IRF never silently lowers its policy.

**Rollback.** Pause further promotions. The operator records the reason, repository, old and new level and time, aligns GitHub’s required checks with the lower level, and verifies the resulting merge behaviour. Preserve reports, incidents and evidence for replay. A temporary outage alone does not authorize a downgrade.

## 7. Data, privacy and operations

### Minimal internal model

| Record | Keys and facts | Lifetime |
| --- | --- | --- |
| Repository policy | Installation, repository, operator identity, mode, triggers, critical matchers, evidence producers, inference allowlist and limits. | Versioned outside candidate control. |
| Specification revision | Proposal identity, target and candidate digests, task, requirement, criterion, constraint and rationale links. | Keep version references with review history. |
| Review generation | Review identity, generation, state, coverage counts, limitations, timings, model and parameter identifiers. | Durable, scoped to repository and PR. |
| Group and finding | Behaviour, anchors, requirement links, reason, uncertainty, origin, impact, resolution and earlier item link. | Sanitized structured history. |
| Evidence | Trusted producer, check identity, tested revision, run attempt, result, criterion link, timestamp and URL. | Immutable observations with a derived current view. |
| Human action | Actor ID, action kind, report, item, revision, comment or review ID and time. | Append-only within retention policy. |
| Proposal progress | Declared, merged and reverted task links, current verification, unresolved gaps. | Rebuildable from PR, Git, evidence and action records. |
| Delivery and job | Delivery ID, desired generation, state, lease expiry, retry count and publication receipt. | Retain only as long as needed for recovery and audit. |

Keep raw patches, source context, model input and unfiltered output in memory for the active run. Store source anchors and sanitized summaries. Avoid logging webhook bodies, tokens, raw errors or prompt contents. Apply configurable retention to history, jobs, diagnostics and backups. Test deletion. Published GitHub comments and any permitted provider retention are separate copies with separate lifecycles.

### Trust boundaries

- Validate GitHub delivery signatures and replay keys. Prefer selected-repository grants. Managed mode also accepts an all-repository grant for discovery, with independent opt-in and repository-scoped review tokens for each project. Scope runtime permissions to reading required PR, source and CI data, writing checks and posting the report. Verify the concrete permission set during the pilot. Keep branch administration with the owner.
- Treat PR titles, comments, patches, specification text, CI logs and model content as untrusted data. Parse commands only through the dedicated event handler. Escape output, validate links and prevent model text from triggering tools, mentions or commands.
- Read CI evidence from an expected producer and approved workflow definition. A similarly named job, a changed workflow or a PR-supplied result URL cannot satisfy a protected requirement by itself. Ignore IRF’s own checks as evidence.
- Route by trusted repository policy before sending material. Start local-only, with bounded context, response size, timeout and concurrency. Allow a cloud route only after explicit configuration for the data involved. Record route and usage. If no eligible route remains, publish incomplete status. Never silently send source elsewhere.
- Use isolated repository keys and queries. Do not retrieve source or specifications from other repositories. Never run the candidate’s build, scripts or tests inside IRF. Restrict network access and keep credentials outside the model context.

### Recovery expectations

| Failure | Visible state | Recovery |
| --- | --- | --- |
| Duplicate, delayed or missed delivery | One effective generation, possibly awaiting reconciliation. | Deduplicate, poll live state periodically and compare before publishing. |
| Worker restart during inference | Lease expires with no success recorded. | Reclaim only the current job. Rebuild input from pinned sources. |
| Provider timeout or malformed response | Contract still available. Assisted review incomplete. | Bounded retry, then show the failure and manual retry. |
| GitHub write or rate-limit failure | Publication pending, with last successful report identified. | Retry with backoff, recheck freshness and update the same report. |
| Changed evidence or stale authorization | Old action retained as history, relevant current status invalidated. | Fetch current state and request any necessary new action. |
| Required inputs exceed available context | Coverage gap with exact paths or criteria. | Split the analysis or expand authorized context. Never claim complete coverage. |

## 8. Spec-driven implementation roadmap

The slices below are a proposed build order. Start with one selected repository and a manual `/irf review` in Observe. Keep the GitHub App, CPU endpoint and a single service as the smallest useful deployment. The package includes a draft OpenSpec change for slice 1. Its tasks remain unchecked.

| Slice | Deliverable | Exit evidence |
| --- | --- | --- |
| 1 · Observe a PR | Resolve the explicit proposal, task scope and specification delta. Inventory changes, read CI, produce a local recap, focus groups and a GitHub report. Save sanitized run history. | Replay the one-file, partial, missing-proposal, specification-edit, missing-evidence, CPU-outage and stale-response cases. No IRF merge requirement or autonomous action. |
| 2 · Finish a proposal | Add final validation across PRs, recovery from missing events, durable cumulative links, CI producer verification, automatic trigger option and check publication. | Reconstruct an incomplete final proposal, handle a revert, and exercise both success and failure for the contract check in a disposable repository. |
| 3 · Preserve human progress | Add explicit checkpoints, critical items, authenticated acknowledgement, fix prompts for selected findings and the second check. | Prove stale, wrong-actor and replayed actions cannot satisfy a gate. Confirm unresolved concerns reappear after changes. |
| 4 · Operate across repositories | Add the private inbox, per-repository rollout controls, metrics and policy drift detection. | Verify isolation, ranking reasons, operator-controlled rollback, and outage recovery on selected repositories. |
| Later · Evaluate separately | Optional provider routing refinements and additional specification adapters. | Require a demonstrated need; repository isolation remains in force. |

### First pilot and promotion criteria

Start with a human-labelled set of historical or synthetic PRs containing ordinary edits, a subtle failure path, a one-file risk, a specification downgrade and a partial delivery. Use a disposable repository for live check tests. Label the critical changes from the full diff before seeing IRF’s selection. Record individual counts and denominators, including inconclusive cases. Keep time spent waiting for the local server separate from active human review time.

| Measure | How to compute it | How to use it |
| --- | --- | --- |
| Critical-change recall | Human-labelled critical changes surfaced ÷ labelled critical changes. For one file count actual highlighted items separately from full visibility. | Inspect every miss. A shorter report cannot compensate for a hidden critical change. |
| Missed issues and false findings | Count confirmed issues absent from the report. Divide rejected findings by adjudicated findings. | Refine scope and explanations. Track unknowns separately. |
| Contract detection and false holds | Known violations correctly flagged ÷ known violations. Count compliant PRs that would have been blocked. | Replay false holds before promotion. Separate required-evidence gaps from model opinions. |
| Human time | Compare active review minutes for similar PRs with a baseline, grouped by change size. | Check whether the operator reaches a defensible decision faster. |
| Focus ratio | Focused changed lines ÷ total changed lines for eligible multi-file PRs. | Secondary measure. Exclude one-file bypasses and disclose unavailable lines. |
| Latency and resource cost | Queue, inference and end-to-end durations, route, token usage where available, CPU time and actual provider charges. | Inform model size and concurrency. Keep unknown measurements blank. |
| Freshness and authority | Count stale results displayed as current, invalid commands accepted and unintended outbound calls. | Investigate each occurrence before advancing. |

**Suggested readiness criteria, subject to owner approval.** Observe → Validate after every deterministic acceptance case behaves as specified, all observed false holds have been resolved and the operator has verified the GitHub rules and rollback path. Validate → Enforce after replay shows no known critical omissions in the labelled set, identity and freshness cases pass, and the maintainer accepts the measured workload and outage behaviour. These criteria apply to the observed sample only. Promotion always requires an operator decision.

### Decisions reserved for implementation

Choose the model and context limits, critical matchers, CI producer bindings, retention period and the first pilot repository during implementation. The example policy and command syntax illustrate the contract. They do not configure any account. Multi-proposal PR syntax and support for forked PRs or merge queues require separate validation. AD-015 prohibits cross-repository inspection.

## 9. Architecture decision records

The decision IDs preserve discovery order. The action and verification examples translate product choices into reviewable design proposals. AD-002 incorporates the later requirement that every PR identify the affected proposal. AD-005 is a working architectural default. AD-015 is accepted as repository isolation.

### AD-001 · Self-hosted, single-operator product

**Accepted · Option B**

**Context** · One maintainer reviews agent work in several repositories and needs control of source access.

**Decision** · Deliver an open-source, self-hosted GitHub App for selected repositories with one operator per installation.

**Consequence** · Keep repository policies isolated. Defer hosted tenancy and marketplace packaging.

**Verification** · A second selected repository uses its own policy without exposing the first repository’s context.

### AD-002 · Explicit proposal reference

**Accepted · Option A**

**Context** · A diff alone cannot establish the issuer’s intent. The issuer owns that declaration.

**Decision** · Prefer an explicit proposal and task declaration, including for one-file changes. Resolve linked tasks and criteria. For advisory Observe reviews, a single active proposal referenced in prose, a newly introduced change or a verified checklist diff may supply partial scope. This accommodates PRs that introduce their own proposal and completed checklist. Only an explicit declaration can request final delivery.

**Consequence** · Flag absent or ambiguous references and explain the repair. Keep supported implementation assessments independent. Inferred scope cannot establish compliance or change the level chosen in AD-020.

**Verification** · A plausible branch name and matching filename cannot rescue a missing proposal reference.

### AD-003 · SDD-aware specification evolution

**Accepted**

**Context** · An implementation can legitimately change a requirement, including within the same PR.

**Decision** · Compare the trusted target and candidate. Show added, changed and removed expectations, require rationale and track version-specific human acceptance.

**Consequence** · Record documented, accepted, implemented and verified as separate facts. Keep the prior guarantee visible.

**Verification** · A PR removing a preservation guarantee shows the original condition and the changed test even when the new suite passes.

### AD-004 · Configurable review triggers

**Accepted · Option C**

**Context** · Local CPU inference is finite. Different repositories have different review volumes.

**Decision** · Support manual and opt-in event-driven analysis per repository. Start the pilot manually and skip drafts.

**Consequence** · Invalidate on new input, combine queued work and cancel obsolete work. Deterministic required checks operate independently.

**Verification** · A burst of pushes leaves only the latest revision eligible for a current report.

### AD-005 · Adaptive context analysis

**Working default · Option B**

**Context** · Large repositories exceed a useful local context window.

**Decision** · Start from the explicit proposal and complete change inventory. Add relevant dependencies, callers, tests and ADRs within a budget.

**Consequence** · Identify omitted or unavailable context. Avoid persistent whole-repository indexing in the first version.

**Verification** · An unavailable caller appears as a named gap. Missing required material prevents a complete review.

### AD-006 · Deterministic enforcement and intelligent assistance

**Accepted · Option C**

**Context** · Semantic model output is uncertain. Merge rules must be reproducible.

**Decision** · Only deterministic rules, authenticated human actions and objective process state affect required checks.

**Consequence** · Model findings can raise attention. Severity has no direct route to a check decision.

**Verification** · Changing only model severity from low to critical leaves both check decisions unchanged.

### AD-007 · GitHub review and a central inbox

**Accepted · Option C**

**Context** · The operator needs cross-repository prioritization and a familiar place to act.

**Decision** · Perform review in GitHub and add a lightweight private inbox incrementally.

**Consequence** · Use the inbox for routing, reasons and progress. Link to the exact PR for human actions.

**Verification** · The maintainer can identify the next actionable PR and complete the review without a second editor.

### AD-008 · Cumulative proposal tracking

**Accepted · Option C**

**Context** · A proposal often ships through several partial PRs.

**Decision** · Declare each PR’s task subset. Track cumulative merged work and version-bound evidence incrementally.

**Consequence** · Keep deferred tasks visible without failing a valid partial delivery. Continue to inspect out-of-scope changes.

**Verification** · A merged first task and an open second PR cannot count as a fully verified proposal.

### AD-009 · Incremental and final validation

**Accepted · Option C**

**Context** · Individually plausible partial changes may leave a gap in the integrated behaviour.

**Decision** · Validate the declared increment and always-on constraints. Recheck the whole proposal when completion is declared.

**Consequence** · Reconstruct integrated state and inspect prior work, gaps and regressions before claiming completion.

**Verification** · A final PR with an earlier required criterion still unverified exposes the gap.

### AD-010 · CI-integrated verification

**Accepted · Option B**

**Context** · A green build alone cannot demonstrate every intended behaviour.

**Decision** · Use trusted CI results for the tested revision, mapped to required criteria. Issuers supply tests and CI runs them.

**Consequence** · Missing evidence is unverified. Only policy-required evidence affects the contract gate.

**Verification** · A successful run for a different commit or untrusted producer cannot satisfy a required test.

### AD-011 · Policy-based inference routing

**Accepted · Option C**

**Context** · Sensitive code and limited CPU capacity require explicit choices about compute.

**Decision** · Default to the local endpoint. Allow only routes, models and budgets authorized by trusted repository policy.

**Consequence** · A local outage can leave a review incomplete. Future adaptive routing must stay within the same allowlist.

**Verification** · A local-only policy produces zero cloud requests during an outage.

### AD-012 · Structured review history

**Accepted · Option B**

**Context** · Reviewers need continuity without a second repository of source snapshots.

**Decision** · Keep sanitized recaps, findings, anchors, versions, evidence, human actions and model metadata. Handle raw code and prompts transiently.

**Consequence** · Apply retention and redaction. Source links may become unavailable after history changes.

**Verification** · A controlled test string from a raw diff is absent from logs, job data and retained model material.

### AD-013 · Incremental review since human inspection

**Accepted · Option C**

**Context** · Agent iterations can change only a fraction of a PR while leaving earlier issues unresolved.

**Decision** · Use the last explicit human checkpoint. Surface new, affected, unresolved and uncertain groups.

**Consequence** · Preserve unchanged progress when dependencies match. A new revision still needs a fresh automated review.

**Verification** · Two unattended model reruns do not advance the operator’s checkpoint.

### AD-014 · Selected corrective prompts

**Accepted · Option B**

**Context** · The maintainer wants to delegate specific repairs without surrendering control.

**Decision** · Generate copyable, agent-independent prompts only for human-selected findings.

**Consequence** · Include expected behaviour, affected code, scope constraints and regression tests. The operator dispatches and IRF rechecks.

**Verification** · Choosing one of three findings produces one scoped prompt and sends nothing to an agent.

### AD-015 · Repository isolation

**Accepted · Option A**

**Context** · Shared API changes can affect consumers outside the repository.

**Decision** · Analyze only the repository containing the PR. Report potential external consequences when identifiable from local evidence, without retrieving other repositories or tracking dependency relationships.

**Consequence** · A central inbox may aggregate independent repository reviews but cannot join their source contexts. Downstream compatibility remains unverified unless independently evidenced.

**Verification** · An API change triggers no downstream repository reads or disclosure of private names.

### AD-016 · Framework-independent review model

**Accepted · Option B**

**Context** · Review logic should remain stable when the specification format changes.

**Decision** · Normalize OpenSpec into a small internal model of objectives, tasks, requirements, criteria, constraints, revisions and evidence.

**Consequence** · Ship one adapter first. Avoid duplicate issuer documents and speculative framework abstractions.

**Verification** · Two equivalent OpenSpec fixtures yield equivalent domain facts and rule outcomes.

### AD-017 · Focus by functional behaviour

**Accepted · Option C**

**Context** · Reviewing files in isolation can hide an interaction between a failure path and its tests.

**Decision** · Group related hunks, callers and tests by behaviour and track inspection per group. Bypass selection for one file.

**Consequence** · Keep ungrouped risks visible, preserve full-diff access and explain every focus choice.

**Verification** · A writer and its failure test appear together. A one-file PR exposes the complete change.

### AD-018 · Mandatory critical-item acknowledgement

**Accepted · Option B**

**Context** · Some changes warrant explicit human inspection even when all tests pass.

**Decision** · Trusted policy identifies critical changes that require acknowledgement in Enforce. Other items remain optional.

**Consequence** · Critical changes stay visible at every level. Model suspicion alone cannot create a mandatory item.

**Verification** · An unacknowledged protected migration holds Enforce only. A model-only suspicion introduces no gate.

### AD-019 · GitHub-native acknowledgement

**Accepted · Option A**

**Context** · Human accountability needs a verifiable actor and revision close to the code.

**Decision** · Use an authenticated GitHub action such as a scoped PR command bound to the operator, PR, revision, item and time.

**Consequence** · Reject unrelated text, bots, stale items and replays. Use distinct human and agent identities.

**Verification** · An agent comment and an old acknowledgement token both fail. The authorized current action succeeds once.

### AD-020 · Progressive enforcement

**Accepted · Option C**

**Context** · An uncalibrated reviewer could interrupt development before it earns trust.

**Decision** · Choose Observe, Validate or Enforce per repository. Only the operator promotes or rolls back.

**Consequence** · Observe measures. Validate enforces deterministic contract and required evidence. Enforce adds current completed review and required human acknowledgements.

**Verification** · The same missing-evidence fixture is informational in Observe and blocks at both higher levels. Model opinion alone never blocks.

## 10. Technical references

The engineering contract, rollout levels and command syntax are IRF design choices. The following references describe the underlying integration mechanics. Validate the installed GitHub configuration and OpenSpec version before adopting the pilot.

- [GitHub · Validating webhook deliveries](https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries) covers verifying the delivery signature from the raw body.
- [GitHub · Webhook best practices](https://docs.github.com/en/webhooks/using-webhooks/best-practices-for-using-webhooks) describes event handling and delivery identifiers, including redelivery.
- [GitHub · REST API endpoints for check runs](https://docs.github.com/en/rest/checks/runs) documents commit identity, check states and conclusions.
- [GitHub · About protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) explains required check outcomes, expected App sources, up-to-date branches and bypass permissions.
- [OpenSpec · Concepts](https://github.com/Fission-AI/OpenSpec/blob/main/docs/concepts.md) describes changes, artifacts, requirements, scenarios and delta specifications.
