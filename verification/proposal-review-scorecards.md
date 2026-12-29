# Proposal review scorecards

Final delivery of [proposal-review-scorecards](../openspec/changes/proposal-review-scorecards/proposal.md), tasks 1.1, 2.1, 2.2, 3.1 and 3.2. The [operator guide](../docs/github-onboarding.md#read-a-review) explains scoring and shows synthetic desktop and mobile examples.

## Automated checks

- All 85 tests passed with `npm test`. Coverage includes tasks in scope, no declaration, unknown ratings, unavailable checks, high-impact risks, unsupported references, decimal amounts, sensitive source, a single actionable check per finding and comparison scope.
- `npm run check`, `npm run check:host`, `npm run check --prefix admin`, `npm run build --prefix admin`, `npm run check:yoster` and `openspec validate --all --strict` passed.
- `node server/agent.integration.ts` and `node verification/local.integration.ts` passed with local mock transports. The disposable MongoDB test in [Observe](../docs/observe.md) passed with distinct heads, same-head exclusion, unrelated PRs, unrelated repositories and installations, mismatched comparison keys and expired records.

## Presentation and deployment

- Rendered the React card with synthetic data at 960 and 375 pixels. Checked the gauge, progress badge, high-risk and unscored states, keyboard expansion, all four rating rows, horizontal overflow and reduced motion. Inspected the telescope in the browser and confirmed that the pinned public SVG matched the committed bytes. GitHub client animation playback was not tested.
- Built and deployed the managed image, verified health and checked that the workspace served the new bundle. Retained the previous image. Existing history needs no data conversion.
- Tested the configured agent on synthetic receipt conversion changes. The final trial identified a tenfold error, withheld a score on that revision, and assigned 75/100 to the corrected helper with test confidence unrated. The two revisions did not yield a live score delta. Automated fixtures separately exercised the change in score and progress badge.

## Limits

Local inference varied across runs, including an invalid citation and an inaccurate numeric example in earlier trials. The request now includes changed-line ranges and asks for a check based on the supplied scenario. A valid citation still cannot prove the interpretation. No reviewed PR code was executed. No new review was requested or posted on an existing project.

## Checklist fallback and large proposals

- **3.1** A replay with a large proposal initially omitted both the proposal and the central implementation. The revised 31,009-byte request preserved the objective excerpt, all three selected tasks, the main implementation and the end-to-end test. Other files and requirements did not fit. The full diff remains linked and an overall score is withheld.
- **3.2** A read-only replay on a PR with an empty description picked one proposal and exactly three newly checked tasks. The private reviewer returned a validated comparison and practical check. Earlier attempts also produced rejected output, so inference remains variable. Independently verified the deployed selection, request size and visible task IDs with a stub response. The large details section reached the comment size limit, which the report disclosed. No GitHub writes were made to the reviewed PR.
- Automated cases cover an explicit override, malformed declarations, ambiguous changes, missing or incomplete patches, unchanged task states, invalid references, oversized context and a manual review through the worker.

## Focused reviews

- **4.1** A large review previously allocated context to unrelated criteria. On the same pinned revision the private reviewer now received the three detected tasks, an intact changed acceptance scenario, implementation and end-to-end test patches. The replay highlighted a difference between the test input and the promised file-switch behavior. This is a question for the maintainer. The replay did not establish a defect.
- **4.2** Automated coverage includes 633 unrelated checks, missing patches, oversize paths, 24 serious findings, failed CI, unsupported tasks, wrong scenarios, malformed sentences and invalid citations. The full comment stays within 2,000 characters, with full-diff access. History retains evidence states and counts without model prose.
- 88 tests passed. Core, host and admin type checks, admin build, strict OpenSpec validation, Yoster configuration checks and whitespace checks passed. The IRF container was rebuilt and reached healthy status.
- Limits remain. Some development trials failed at the agent or produced incomplete or inconsistent prose. Checks on structure, selected tasks, scenarios and changed lines cannot establish semantic correctness. The focused request omits context and receives no overall score. No code from the reviewed PR was run.
- A read-only preview on the rebuilt service used 24,688 request bytes and three of fourteen file patches. The 1,180-character report identified a check involving overlapping record numbers, disclosed incomplete analysis and linked the full diff. The heading was still general. This replay used no live CI runs. The existing GitHub report retained its original update timestamp and length. No comment was added or edited.

## Multi-pass review

- **5.1** Coverage tests exercise ten text patches and four unavailable images, multibyte patches larger than a request, a failed fragment, the work bound, forged references, comparison failure and one report from several calls. Request sizes are measured after JSON serialization. A pass returns a group observation. Coverage cannot prove the model reasoned correctly about every line.
- **5.2** Tests interrupt a job after one pass by changing the revision, authorization, generation or lease expiry. Disposable MongoDB verified renewal, progress persistence, expiry, reclaim and stale-owner rejection. A headless browser using synthetic view responses checked automatic progress updates and the pending list at 1,180 and 375 pixels. No review source or intermediate prose is stored in the lease.
- **5.3** 98 tests passed, along with Core, host and admin type checks, admin build, local inference protocol checks, strict OpenSpec validation and Yoster checks. During development two previews could not validate the final comparison. IRF withheld the assessment. A later five-pass replay covered all ten available patches and produced a 1,322-character preview. The model's judgment and phrasing still vary.
- A subsequent trial rejected one group and the model overlooked a caller that resets the display. The comparison now includes related implementation and test patches when space permits, with one retry for invalid structured output. Regression cases cover caller and callee inclusion, retry authorization, and preferring substantive changed lines over imports. The model can still misinterpret a valid citation.
- The disposable database test also exercised Dashboard and Reviews → Pending against a real lease with synthetic account data. Only the progress fields reached the views. A reclaimed lease cleared the old display.
- Final read-only replay on the rebuilt healthy service completed four analysis passes and one comparison in 22.3 seconds of review time including the replay checkpoints. All ten available text patches were submitted to successful passes. Four images lacked text patches. The largest request was 31,529 bytes under the 32,000-byte limit. The combined preview used 1,360 characters, disclosed reduced scope and withheld a score. The suggested check involved switching files with overlapping record numbers. The heading was wordy and the chosen test citation was less specific than the suggested check. The replay used no live CI runs and did not publish or edit a GitHub comment.
