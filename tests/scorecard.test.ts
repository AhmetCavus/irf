import test from 'node:test'
import assert from 'node:assert/strict'
import { referencePaths, reviewPull } from '../core/scorecard.ts'
import { inventory } from '../core/inventory.ts'
import { compose, type Review } from '../core/report.ts'
import { resolve } from '../core/specification.ts'
import { body, documents, policy } from './payment.ts'
import { history, scoreBasis } from '../server/services/history.ts'

const target = new Map([
  ['docs/architecture.md', 'Payments use a single writer.'],
  ['src/pay.ts', 'processPayment()'],
])
const inv = inventory(
  [
    {
      path: 'src/pay.ts',
      status: 'modified',
      changes: 3,
      patch: '@@ -1 +1,2 @@\n-import old\n+import replacement\n+persistIdempotencyKey()',
    },
    { path: 'tests/pay.test.ts', status: 'added', changes: 1, patch: '@@ -0,0 +7 @@\n+assertPayment()' },
    { path: 'docs/readme.md', status: 'added', changes: 1, patch: '@@ -0,0 +9 @@\n+Documentation' },
  ],
  3,
  policy,
)
const proposal = {
  reference: '1.2',
  rating: 'strong',
  reason: 'The change fulfills the promised retry behavior.',
}
const primary = {
  rating: 'sound',
  recap: 'Customers can retry interrupted payments safely.',
  anchor: '0:head:2',
  why: 'Saving the original payment key prevents duplicate charges.',
}
const design = { rating: 'mixed', reason: 'The change keeps payment writes together.', reference: '1' }
const local = { host: 'agent' as const, model: 'test', contextBytes: 32000, timeoutMs: 1000 }
const intent = resolve(body, documents, documents, policy)

async function sample(
  change: object = {},
  refs = target,
  architecture: object = design,
  match: object = proposal,
) {
  const requests: string[] = []
  const stages: string[] = []
  const result = await reviewPull(
    local,
    intent,
    inv,
    async (_, input) => {
      requests.push(JSON.stringify(input))
      const { stage } = JSON.parse(input.prompt)
      if (stage === 'Business logic') return { ...primary, ...change }
      if (stage === 'Proposal match') return match
      if (stage === 'Architecture match') return architecture
      return { overview: { text: 'Retries now retain the payment key.', anchor: '1:head:7' }, groups: [] }
    },
    async (progress) => {
      stages.push(progress.stage)
      return true
    },
    refs,
  )
  assert.ok(result)
  const review: Review = {
    repository: policy.repository,
    pr: 42,
    head: 'a'.repeat(40),
    base: 'b'.repeat(40),
    target: 'c'.repeat(40),
    inventory: inv,
    intent,
    evidence: [],
    analysis: result,
    gaps: [],
  }
  return { review, requests, stages, report: compose(review) }
}

test('a clean review identifies the decisive implementation separately from the test, with a scoped score', async () => {
  const { review, requests, stages, report } = await sample()
  assert.deepEqual(stages, ['Reviewing changes', 'Business logic', 'Proposal match', 'Architecture match'])
  assert.ok(requests.every((input) => Buffer.byteLength(input) <= local.contextBytes))
  assert.deepEqual(JSON.parse(requests[1]).jsonSchema.properties.anchor.enum, ['0:head:2'])
  assert.match(requests[3], /single writer/)
  const visible = report.body.split('<details>')[0]
  assert.match(visible, /Customers can retry interrupted payments safely/)
  assert.match(visible, /Start here.*pay.ts:2.*blob\/a{40}\/src\/pay.ts#L2/)
  assert.match(visible, /original payment key prevents duplicate charges/)
  assert.match(visible, /Proposal match.*Business logic.*Architecture match/)
  assert.equal(report.score?.total, 79)
  assert.match(visible, /100 \| 75 \| 50/)
  assert.ok(report.body.length <= 2000)
  assert.doesNotMatch(visible, /pay.test.ts|persistIdempotencyKey/)
  const stored = history(
    {
      key: '42',
      generation: 1,
      pr: 42,
      revision: 'a',
      attempt: 1,
      state: 'queued',
      due: 0,
      deliveries: [],
      requestedAt: 1,
    },
    review,
    report,
    policy,
    1,
    1,
  )
  assert.equal(stored.score?.version, 2)
  assert.doesNotMatch(
    JSON.stringify(stored),
    /Customers can|Saving the|single writer|pay.ts|persistIdempotencyKey/,
  )
})

test('tests, imports, missing lines, metadata and copied identifiers cannot become a starting point', async () => {
  for (const bad of [
    { anchor: '0:head:1' },
    { anchor: '1:head:7' },
    { anchor: '0:head:99' },
    { anchor: '2:head:9' },
    { anchor: '0:base:2' },
    { why: 'Use persistIdempotencyKey for every retry.' },
  ]) {
    const { report } = await sample(bad)
    assert.doesNotMatch(report.body, /Start here|persistIdempotencyKey/)
    assert.equal(report.score, undefined)
    assert.match(report.body, /Full diff/)
  }
})

test('unavailable target evidence stays unrated and never shares deltas with a different rubric', async () => {
  const { review, report } = await sample({}, new Map())
  assert.equal(report.score?.values.engineering, null)
  assert.equal(report.score?.total, 88)
  assert.match(report.body, /Architecture match unrated/)
  const rated = await sample()
  assert.notEqual(scoreBasis(review, policy), scoreBasis(rated.review, policy))
  assert.notEqual(
    scoreBasis(review, policy),
    scoreBasis({ ...review, analysis: { ...review.analysis, card: undefined } }, policy),
  )
  assert.equal(
    (await sample({}, target, { ...design, reference: '99' })).report.score?.values.engineering,
    null,
  )
  review.analysis.examined = [0]
  assert.equal(compose(review).score, undefined)
})

test('architectural sources are selected from the pinned tree and stay relevant to changed code', () => {
  const paths = referencePaths(
    new Map(
      [
        'src/pay.ts',
        'src/AGENTS.md',
        'AGENTS.md',
        'other/AGENTS.md',
        'docs/architecture.md',
        'docs/architecture/adr/a.md',
        'secrets.txt',
      ].map((p) => [p, 'hash']),
    ),
    inv,
  )
  assert.deepEqual([...paths].sort(), [
    'AGENTS.md',
    'docs/architecture.md',
    'docs/architecture/adr/a.md',
    'src/AGENTS.md',
    'src/pay.ts',
  ])
})

test('architecture evidence links to the target, rejects copied text and keeps unavailable guidance unrated', async () => {
  const { report } = await sample()
  assert.match(report.body, /blob\/c{40}\/docs\/architecture.md/)
  for (const reason of ['Payments use a single writer.', 'The processPayment method saves changes.']) {
    const { report } = await sample({}, target, { ...design, reason })
    assert.equal(report.score?.values.engineering, null)
    assert.doesNotMatch(report.body, /Payments use a single writer|processPayment/)
  }
})

test('removed logic links to the prior path on the merge base and a changed revision cancels further assessment', async () => {
  const removed = inventory(
    [
      {
        path: 'src/renamed.ts',
        previous: 'src/pay.ts',
        status: 'renamed',
        changes: 1,
        patch: '@@ -12 +12,0 @@\n-allowDuplicatePayment()',
      },
    ],
    1,
    policy,
  )
  assert.ok(referencePaths(target, removed).has('src/pay.ts'))
  const generate = async (_: unknown, input: { prompt: string }) => {
    const anchor = '0:base:12'
    if (JSON.parse(input.prompt).stage === 'Business logic') return { ...primary, anchor }
    return { overview: { text: 'Retries now retain the payment key.', anchor }, groups: [] }
  }
  const analysis = await reviewPull(local, intent, removed, generate, async () => true, new Map())
  assert.ok(analysis?.card)
  const { review } = await sample()
  const report = compose({ ...review, inventory: removed, analysis })
  assert.match(report.body, /Start here.*blob\/b{40}\/src\/pay.ts#L12/)
  assert.equal(
    await reviewPull(
      local,
      intent,
      removed,
      generate,
      async ({ stage }) => stage !== 'Business logic',
      new Map(),
    ),
    null,
  )
})

test('missing images limit a scoped score, missing text or failed comparison withholds it', async () => {
  const { review } = await sample()
  const withFile = (path: string) =>
    inventory([...inv.files, { path, status: 'added', changes: 0 }], 4, policy)
  const result = compose({ ...review, inventory: withFile('sample.png') })
  assert.equal(result.score?.limited, true)
  assert.match(result.body, /3 of 3 available text patches across 4 files/)
  assert.equal(compose({ ...review, inventory: withFile('sample.ts') }).score, undefined)
  review.analysis.issue = 'Cross-file assessment unavailable'
  assert.equal(compose(review).score, undefined)
})

test('the recap favors a selection handler over markup, independent of the combined assessment', async () => {
  const ui = inventory(
    [
      {
        path: 'src/selection.tsx',
        status: 'added',
        changes: 3,
        patch: '@@ -0,0 +12,3 @@\n+<button\n+aria-controls="details"\n+onClick={() => pickItem(item)} />',
      },
    ],
    1,
    policy,
  )
  const analysis = await reviewPull(
    local,
    intent,
    ui,
    async (_, input) => {
      if (JSON.parse(input.prompt).stage === 'Business logic') {
        assert.deepEqual(JSON.parse(JSON.stringify(input.jsonSchema)).properties.anchor.enum, ['0:head:14'])
        return {
          ...primary,
          anchor: '0:head:14',
          recap: 'Users can now select an item.',
          why: 'The button opens the selected item.',
        }
      }
      return { overview: { text: 'The selection opens the item.', anchor: '0:head:13' }, groups: [] }
    },
    async () => true,
    new Map(),
  )
  assert.ok(analysis?.card)
  const { review } = await sample()
  analysis.issue = 'Cross-file assessment unavailable'
  const result = compose({ ...review, analysis, inventory: ui })
  assert.match(result.body, /Start here.*selection.tsx:14/)
  assert.match(result.body, /could not verify the combined result/)
  assert.equal(result.score, undefined)
})

test('missing proposal support withholds the total but preserves independent ratings and critical evidence', async () => {
  const { review } = await sample()
  const { analysis } = review
  assert.ok(analysis.card)
  analysis.card.proposal = undefined
  const report = compose(review)
  assert.equal(report.score, undefined)
  assert.match(report.body, /Unscored/)
  assert.match(report.body, /Unrated \| 75 \| 50/)
  analysis.groups = [
    {
      severity: 'high',
      observation: 'A second payment starts.',
      impact: 'A retry can charge the customer twice.',
      inspect: 'Retry the same order after a timeout.',
      anchors: [{ file: 1, side: 'head', line: 7 }],
    },
  ]
  const risk = compose(review)
  assert.match(risk.body, /Unrated \| 50 \| 50/)
  assert.match(risk.body, /Start here.*pay.ts:2/)
  assert.match(risk.body, /retry can charge the customer twice/i)
  assert.match(risk.body, /pay.test.ts:7/)
})

test('process descriptions and unsupported tasks cannot justify a proposal grade', async () => {
  for (const match of [
    { ...proposal, reference: '1.3' },
    { ...proposal, reason: 'The user provided a patch set for review.' },
  ]) {
    const { report } = await sample({}, target, design, match)
    assert.equal(report.score, undefined)
    assert.doesNotMatch(report.body, /patch set|Task 1.3/)
    assert.match(report.body, /Proposal match unrated/)
  }
})

test('process-only suggestions stay out of the recap without suppressing a real risk', async () => {
  const { review } = await sample()
  const scenario = {
    question: 'Can I safely retry?',
    observation: 'Customers may pay twice.',
    scenario: 'Lost receipt',
    task: '1.2',
    outcome: 'uncertain' as const,
    anchor: { file: 0, side: 'head' as const, line: 2 },
    check: 'Compare the assertions and the patch.',
  }
  review.analysis.scenario = scenario
  assert.doesNotMatch(compose(review).body, /Compare the assertions|Worth checking/)
  review.analysis.scenario = { ...scenario, check: 'Retry the same payment after a timeout.' }
  assert.match(compose(review).body, /Worth checking.*Retry the same payment/)
  review.analysis.scenario = { ...scenario, outcome: 'harm' }
  assert.match(compose(review).body, /Customers may pay twice/)
})
