# Proposal review scorecards

Final delivery of [proposal-review-scorecards](../openspec/changes/proposal-review-scorecards/proposal.md), tasks 1.1, 2.1 and 2.2. The [operator guide](../docs/github-onboarding.md#read-a-review) explains scoring and shows synthetic desktop and mobile examples.

## Automated checks

- All 81 tests passed with `npm test`. Coverage includes tasks in scope, no declaration, unknown ratings, unavailable checks, high-impact risks, unsupported references, decimal amounts, sensitive source, a single actionable check per finding and comparison scope.
- `npm run check`, `npm run check:host`, `npm run check --prefix admin`, `npm run build --prefix admin`, `npm run check:yoster` and `openspec validate --all --strict` passed.
- `node server/agent.integration.ts` and `node verification/local.integration.ts` passed with local mock transports. The disposable MongoDB test in [Observe](../docs/observe.md) passed with distinct heads, same-head exclusion, unrelated PRs, unrelated repositories and installations, mismatched comparison keys and expired records.

## Presentation and deployment

- Rendered the React card with synthetic data at 960 and 375 pixels. Checked the gauge, progress badge, high-risk and unscored states, keyboard expansion, all four rating rows, horizontal overflow and reduced motion. Inspected the telescope in the browser and confirmed that the pinned public SVG matched the committed bytes. GitHub client animation playback was not tested.
- Built and deployed the managed image, verified health and checked that the workspace served the new bundle. Retained the previous image. Existing history needs no data conversion.
- Tested the configured agent on synthetic receipt conversion changes. The final trial identified a tenfold error, withheld a score on that revision, and assigned 75/100 to the corrected helper with test confidence unrated. The two revisions did not yield a live score delta. Automated fixtures separately exercised the change in score and progress badge.

## Limits

Local inference varied across runs, including an invalid citation and an inaccurate numeric example in earlier trials. The request now includes changed-line ranges and asks for a check based on the supplied scenario. A valid citation still cannot prove the interpretation. No reviewed PR code was executed. No new review was requested or posted on an existing project.
