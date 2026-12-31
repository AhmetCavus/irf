import test from 'node:test'
import assert from 'node:assert/strict'
import { referencePaths, reviewPull } from '../core/scorecard.ts'
import { inventory } from '../core/inventory.ts'
import { compose, type Review } from '../core/report.ts'
import { checklist, resolve } from '../core/specification.ts'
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
  anchor: '0:head:2',
  met: ['objective', 'tasks', 'requirements', 'scope'],
  deductions: [],
  reason: 'The change fulfills the promised retry behavior.',
}
const primary = {
  met: ['correctness', 'integrity', 'edgeCases', 'regressions'],
  deductions: [],
  recap: 'Customers can retry interrupted payments safely.',
  anchor: '0:head:2',
  why: 'Saving the original payment key prevents duplicate charges.',
  reason: 'After a timeout, retries send the same payment key.',
}
const design = {
  anchor: '0:head:2',
  met: ['boundaries', 'consistency', 'maintainability'],
  reason: 'Payments use one writer.',
  deductions: [
    {
      criterion: 'dependencies',
      anchor: '0:head:2',
      impact: 'Retries bypass its queue.',
      fix: 'Send retries through the writer.',
    },
  ],
  reference: '1',
}
const local = { host: 'agent' as const, model: 'test', contextBytes: 32000, timeoutMs: 1000 }
const intent = resolve(body, documents, documents, policy)

async function sample(
  change: object = {},
  refs = target,
  architecture: object = design,
  match: object = proposal,
  scope = intent,
) {
  const requests: string[] = []
  const stages: string[] = []
  const result = await reviewPull(
    local,
    scope,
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
    intent: scope,
    evidence: [],
    analysis: result,
    gaps: [],
  }
  return { review, requests, stages, report: compose(review) }
}

test('a clean review identifies the decisive implementation separately from the test, with a scoped score', async () => {
  const { review, requests, stages, report } = await sample()
  assert.deepEqual(stages, [
    'Reviewing changes',
    'Business logic',
    'Proposal match',
    'Architecture match',
    'Architecture match',
  ])
  assert.ok(requests.every((input) => Buffer.byteLength(input) <= local.contextBytes))
  assert.deepEqual(JSON.parse(requests[1]).jsonSchema.properties.anchor.enum, ['0:head:2'])
  assert.match(requests[3], /single writer/)
  const visible = report.body.split('<details>')[0]
  assert.match(visible, /Customers can retry interrupted payments safely/)
  assert.match(visible, /Start here.*pay.ts:2.*blob\/a{40}\/src\/pay.ts#L2/)
  assert.match(visible, /original payment key prevents duplicate charges/)
  assert.match(visible, /Why this score\?/)
  assert.match(visible, /Proposal match.*Task 1.2.*promised retry behavior/)
  assert.match(visible, /Business logic.*After a timeout, retries send the same payment key/)
  assert.match(visible, /Architecture match.*Retries bypass its queue/)
  assert.equal(report.score?.total, 93)
  assert.match(visible, /40\/40.*Proposal match/)
  assert.match(visible, /35\/35.*Business logic/)
  assert.match(visible, /18\/25.*Architecture match/)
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
  assert.equal(stored.score?.version, 3)
  assert.doesNotMatch(
    JSON.stringify(stored),
    /Customers can|Saving the|same payment key|Retries bypass|single writer|pay.ts|persistIdempotencyKey/,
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
    assert.equal(report.score?.values.reliability, null)
    assert.equal(report.score?.possible, 65)
    assert.equal(report.score?.total, 89)
    assert.match(report.body, /Full diff/)
  }
})

test('unavailable target evidence stays unrated and never shares deltas with a different rubric', async () => {
  const { review, report } = await sample({}, new Map())
  assert.equal(report.score?.values.engineering, null)
  assert.equal(report.score?.total, 100)
  assert.match(report.body, /Unrated.*Architecture match.*No applicable target evidence/)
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
  assert.equal(compose(review).score?.total, 100)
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

test('images are neutral, missing text and failed synthesis affect coverage independently', async () => {
  const { review } = await sample()
  const withFile = (path: string) =>
    inventory([...inv.files, { path, status: 'added', changes: 0 }], 4, policy)
  const result = compose({ ...review, inventory: withFile('sample.png') })
  assert.equal(result.score?.limited, true)
  assert.match(result.body, /3 of 3 available text patches across 4 files/)
  assert.equal(compose({ ...review, inventory: withFile('sample.ts') }).score?.total, 93)
  review.analysis.issue = 'Cross-file assessment unavailable'
  assert.equal(compose(review).score?.total, 93)
  assert.match(compose(review).body, /93 of 100 assessed points earned/)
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
  assert.equal(result.score?.total, 100)
  assert.doesNotMatch(result.body, /Score withheld/)
})

test('missing proposal support preserves independent ratings and critical evidence', async () => {
  const { review } = await sample()
  const { analysis } = review
  assert.ok(analysis.card)
  analysis.card.proposal = undefined
  const report = compose(review)
  assert.equal(report.score?.total, 88)
  assert.match(report.body, /88\/100 · Partial/)
  assert.match(
    report.body,
    /Unrated.*Proposal match[\s\S]*35\/35.*Business logic[\s\S]*18\/25.*Architecture match/,
  )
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
  assert.match(risk.body, /Unrated.*Proposal match[\s\S]*35\/35.*Business logic/)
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
    assert.equal(report.score?.values.delivery, null)
    assert.equal(report.score?.total, 88)
    assert.doesNotMatch(report.body, /patch set|Task 1.3/)
    assert.match(report.body, /Unrated.*Proposal match.*No supported task/)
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
  review.analysis.scenario = { ...scenario, check: 'Try in the product.' }
  assert.doesNotMatch(compose(review).body, /Try in the product|Worth checking/)
  review.analysis.scenario = { ...scenario, check: 'Retry the same payment after a timeout.' }
  assert.match(compose(review).body, /Worth checking.*Retry the same payment/)
  review.analysis.scenario = { ...scenario, outcome: 'harm' }
  assert.match(compose(review).body, /Customers may pay twice/)
})

test('a transient outage recovers without penalty and a persistent outage in one dimension leaves the others intact', async () => {
  for (const persistent of [false, true]) {
    let calls = 0
    const stages: string[] = []
    const analysis = await reviewPull(
      local,
      intent,
      inv,
      async (_, input) => {
        const { stage } = JSON.parse(input.prompt)
        if (stage === 'Business logic') {
          if (++calls === 1 || persistent) throw Error('private error')
          return primary
        }
        if (stage === 'Proposal match') return proposal
        if (stage === 'Architecture match') return design
        return { overview: { text: 'Retries now retain the payment key.', anchor: '0:head:2' }, groups: [] }
      },
      async (step) => {
        stages.push(step.stage)
        return true
      },
      target,
    )
    assert.ok(analysis)
    assert.deepEqual(stages, [
      'Reviewing changes',
      'Business logic',
      'Business logic',
      'Proposal match',
      'Architecture match',
      'Architecture match',
    ])
    const { review } = await sample()
    const result = compose({ ...review, analysis, gaps: ['CI observations unavailable'] })
    assert.equal(result.score?.total, persistent ? 89 : 93)
    assert.equal(result.score?.possible, persistent ? 65 : 100)
    assert.equal(result.score?.values.reliability, persistent ? null : 100)
    assert.doesNotMatch(result.body, /private error/)
  }
})

test('no validated ratings means no invented score and a failed review cannot present an all-clear', async () => {
  const { review } = await sample()
  const analysis = await reviewPull(
    local,
    intent,
    inv,
    async () => {
      throw Error('offline')
    },
    async () => true,
    target,
  )
  assert.ok(analysis)
  const result = compose({ ...review, analysis })
  assert.equal(result.score, undefined)
  assert.match(result.body, /Incomplete analysis/)
  assert.doesNotMatch(result.body, /no high-impact|offline|\/100/)
})

test('failed implementation fallback omits process-only feedback and cannot earn a comparable history record', async () => {
  const { review } = await sample()
  review.analysis.scenario = {
    question: 'Does my review have a renderer implementation?',
    observation: 'The test contains assertions.',
    scenario: 'Lost receipt',
    task: '1.2',
    outcome: 'uncertain',
    anchor: { file: 1, side: 'head', line: 7 },
    check: 'Compare the spec change and the test assertions against the supplied evidence.',
  }
  review.analysis.examined = [1, 2]
  review.analysis.issue = 'Incomplete review passes'
  review.analysis.gaps = ['Implementation unavailable']
  const result = compose(review, 9)
  assert.equal(result.score?.total, 93)
  assert.doesNotMatch(result.body, /Does my review|Compare the spec|Level up/)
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
    result,
    policy,
    1,
    1,
  )
  assert.equal(stored.scoreBasis, undefined)
  assert.equal(stored.examined, 2)
  review.analysis.card = null
  assert.doesNotMatch(compose(review).body, /Does my review|Compare the spec|no high-impact/)
})

test('an oversized implementation keeps only real changed lines in its limited scorecard', async () => {
  const lines = Array.from({ length: 220 }, (_, i) => '+savePayment(' + i + ') // ' + 'x'.repeat(175))
  const big = inventory(
    [
      {
        status: 'added',
        path: 'large.ts',
        changes: lines.length,
        patch: '@@ -0,0 +1,220 @@\n' + lines.join('\n'),
      },
    ],
    1,
    policy,
  )
  let checked = false
  const analysis = await reviewPull(
    local,
    intent,
    big,
    async (_, input) => {
      const { stage, patches, observations } = JSON.parse(input.prompt)
      if (stage === 'Comparing results')
        return { overview: { text: 'Retries retain the key.', anchor: observations[0].anchor }, groups: [] }
      if (stage === 'Implementation')
        return {
          fact: 'Orders keep their payment keys.',
          consequence: 'The bank can recognize duplicates.',
          anchor: patches[0].cite[0],
          outcome: 'observed',
        }
      if (stage === 'Business logic') {
        checked = true
        assert.ok(Buffer.byteLength(JSON.stringify(input)) <= local.contextBytes)
        assert.match(patches[0].patch, /Selected changes only/)
        for (const ref of patches[0].cite) assert.ok(patches[0].patch.includes(ref + ' +savePayment('))
        return { ...primary, anchor: patches[0].cite[0] }
      }
      return proposal
    },
    async () => true,
    new Map(),
  )
  assert.ok(checked && analysis?.card?.foundation)
  assert.ok(analysis.card.limited)
  const { review } = await sample()
  const result = compose({ ...review, analysis, inventory: big })
  assert.equal(result.score?.total, 100)
  assert.match(result.body, /Partial[\s\S]*assessed points earned/)
})

const defect = {
  criterion: 'integrity',
  anchor: '0:head:2',
  impact: 'Reloading the page creates a new key.',
  fix: 'Keep the key with the order.',
}
const lostKey = primary.met.filter((k) => k !== 'integrity')
async function mixedReview() {
  return sample(
    {
      met: lostKey,
      deductions: [defect],
      recap: 'Customers can retry a payment after a timeout.',
      why: 'The payment key connects each retry to its original order.',
      reason: 'When the page stays open, retries reuse the payment key.',
    },
    target,
    design,
    {
      ...proposal,
      met: proposal.met.filter((k) => k !== 'requirements'),
      reason: 'A timeout now offers a retry.',
      deductions: [
        {
          ...defect,
          criterion: 'requirements',
          impact: 'The promised status lookup is still missing.',
          fix: 'Retrieve the original payment status.',
        },
      ],
    },
  )
}

test('three independent failures show points, consequences, fixes and links without coverage penalties', async () => {
  const { report, review } = await mixedReview()
  const visible = report.body.split('<details>')[0]
  assert.equal(report.score?.total, 75)
  assert.equal(report.score?.possible, 100)
  assert.match(visible, /75\/100 · Scoped/)
  assert.match(
    visible,
    /Proposal match.*Task 1.2.*−8 requirements.*status lookup.*Retrieve the original payment status.*pay.ts:2/,
  )
  assert.match(visible, /−10 integrity.*Keep the key with the order.*pay.ts:2/)
  assert.match(visible, /−7 dependencies.*Send retries through the writer.*pay.ts:2/)
  assert.match(visible, /Business logic.*Reloading the page creates a new key/)
  assert.match(visible, /Architecture match.*Retries bypass its queue/)
  assert.match(visible, /Start here.*pay.ts:2/)
  assert.doesNotMatch(visible, /Score calculation/)
  review.analysis.examined = [0, 1]
  const partial = compose(review)
  assert.match(partial.body, /75 of 100 assessed points earned · 2\/3 files reviewed/)
  assert.match(partial.body, /Reloading the page creates a new key/)
})

test('an unsupported low rating gets one retry, preserves the code link and stays unrated', async () => {
  for (const bad of [
    { rating: 'mixed', shortfall: '' },
    { met: ['scope'] },
    { deductions: [defect] },
    { met: lostKey, deductions: [defect, defect] },
    { met: lostKey, deductions: [{ ...defect, anchor: '0:head:99' }] },
    { met: lostKey, deductions: [{ ...defect, fix: 'Change the naming style.' }] },
    ...[
      'More testing is needed.',
      'The change misses the.',
      'The persistIdempotencyKey helper is missing.',
      primary.reason,
      'There are no known issues.',
    ].map((impact) => ({ met: lostKey, deductions: [{ ...defect, impact }] })),
    { reason: primary.why },
    { reason: 'The excerpt shows the original file.' },
    { reason: 'The boundary case is a missing heading.' },
  ]) {
    const { stages, report } = await sample(bad)
    assert.equal(stages.filter((s) => s === 'Business logic').length, 2)
    assert.match(report.body, /Start here.*pay.ts:2/)
    assert.equal(report.score?.values.reliability, null)
    assert.match(report.body, /Unrated.*Business logic/)
    assert.doesNotMatch(report.body, /persistIdempotencyKey|disappears on reload|More testing/)
  }
})

test('unexplained marks are isolated per area and copied limitations never reach a report', async () => {
  const { report, stages } = await sample(
    {},
    target,
    { ...design, deductions: [{ ...design.deductions[0], impact: 'Payments use a single writer.' }] },
    { ...proposal, met: ['tasks', 'unrelated'] },
  )
  assert.equal(stages.filter((s) => s === 'Architecture match').length, 2)
  assert.equal(stages.filter((s) => s === 'Proposal match').length, 2)
  assert.equal(report.score?.values.delivery, null)
  assert.equal(report.score?.values.engineering, null)
  assert.equal(report.score?.values.reliability, 100)
  assert.match(report.body, /Business logic.*After a timeout/)
  assert.doesNotMatch(report.body, /single writer|promised retry behavior/)
})

test('long links cannot crowd the score reasons and first serious risk out of the report', async () => {
  const { review } = await mixedReview()
  const path = 'deep/'.repeat(40)
  review.inventory = inventory(
    inv.files.map((f) => ({ ...f, path: path + f.path })),
    3,
    policy,
  )
  review.analysis.groups = [
    {
      severity: 'high',
      observation: 'The new key replaces the old key.',
      impact: 'The customer may pay twice.',
      inspect: 'Retry the order after reloading the page.',
      anchors: [{ file: 1, side: 'head', line: 7 }],
    },
  ]
  review.analysis.challenge = undefined
  review.analysis.strength = {
    text: 'The payment key survives a network timeout.',
    anchor: { file: 0, side: 'head', line: 2 },
  }
  for (let i = 0; i < 5; i++) review.analysis.groups.push(review.analysis.groups[0])
  const report = compose(review)
  const visible = report.body.split('<details>')[0]
  assert.equal(report.truncated, true)
  assert.ok(report.body.length <= 2000)
  assert.match(visible, /The customer may pay twice/)
  assert.match(visible, /Reloading the page creates a new key/)
  assert.match(visible, /Architecture match.*Retries bypass its queue/)
  assert.match(visible, /Full diff.*Incomplete analysis/)
})

test('unrated checks leave the denominator and cannot earn a progress badge', async () => {
  const { review } = await sample({ met: primary.met.filter((k) => k !== 'regressions') })
  const { body, score } = compose(review, 10)
  assert.equal(score?.possible, 95)
  assert.equal(score?.earned, 88)
  assert.equal(score?.total, 93)
  assert.equal(score?.previous, undefined)
  assert.match(body, /88 of 95 assessed points earned/)
  assert.match(body, /30\/30.*Business logic.*5 unrated/)
  assert.doesNotMatch(body, /Level up/)
})

test('an unconfirmed deduction stays visible without charging points or marking the check met', async () => {
  let reads = 0
  const analysis = await reviewPull(
    local,
    intent,
    inv,
    async (_, input) => {
      const { stage } = JSON.parse(input.prompt)
      if (stage === 'Business logic')
        return ++reads === 1 ? { ...primary, met: lostKey, deductions: [defect] } : primary
      if (stage === 'Proposal match') return proposal
      return { overview: { text: 'Retries now retain the payment key.', anchor: '0:head:2' }, groups: [] }
    },
    async () => true,
    new Map(),
  )
  assert.ok(analysis)
  const { review } = await sample()
  const result = compose({ ...review, analysis })
  assert.equal(reads, 2)
  assert.equal(result.score?.possible, 65)
  assert.equal(result.score?.earned, 65)
  assert.match(result.body, /Unconfirmed · no deduction.*Reloading.*pay.ts:2/)
  assert.doesNotMatch(result.body, /−10 integrity/)
})

test('no supported criteria or pasted model grades can manufacture a score', async () => {
  const unsupported = {
    met: [],
  }
  const { report } = await sample(unsupported, new Map(), {}, { rating: 'strong', reference: '1.2' })
  assert.equal(report.score, undefined)
  assert.match(report.body, /Unscored/)
})

test('a reviewer may explicitly return no deductions for a supported dimension', async () => {
  const { report, requests } = await sample({ deductions: 'none' })
  assert.equal(report.score?.parts?.reliability.earned, 35)
  assert.deepEqual(JSON.parse(requests[1]).jsonSchema.properties.deductions.anyOf[0].enum, ['none'])
})

test('the comment limit cannot leave a headline number without supporting deductions', async () => {
  const { review } = await mixedReview()
  const card = review.analysis.card
  assert.ok(card?.foundation && 'met' in card.foundation && card.proposal && card.architecture)
  for (const grade of [card.foundation, card.proposal, card.architecture]) {
    for (const criterion of grade.met) {
      grade.deductions.push({
        ...grade.deductions[0],
        criterion,
        impact: 'Customers could be charged twice when the original response is lost.',
        fix: 'Preserve the original charge result across attempts.',
      })
    }
    grade.met = []
  }
  const result = compose(review)
  assert.ok(result.body.length <= 2000)
  assert.match(result.body, /Findings exceed the comment limit/)
  assert.match(result.body, /Reloading the page creates a new key.*Keep the key with the order.*pay.ts:2/)
  assert.match(result.body, /Full diff.*Incomplete analysis/)
  assert.doesNotMatch(result.body, /\/100/)
})

test('repeating the same satisfied check supplies no extra weight or coverage', async () => {
  const { report } = await sample({}, target, design, { ...proposal, met: ['tasks', 'tasks'] })
  assert.deepEqual(report.score?.parts?.delivery, { earned: 12, possible: 12 })
  assert.equal(report.score?.possible, 72)
})

test('a different task on the same line cannot confirm a proposal deduction', async () => {
  let reads = 0
  const analysis = await reviewPull(
    local,
    intent,
    inv,
    async (_, input) => {
      const { stage } = JSON.parse(input.prompt)
      if (stage === 'Business logic') return primary
      if (stage === 'Proposal match')
        return {
          ...proposal,
          reference: ++reads === 1 ? '1.1' : '1.2',
          met: ['scope'],
          deductions: [{ ...defect, criterion: 'tasks' }],
        }
      return { overview: { text: 'Retries now retain the payment key.', anchor: '0:head:2' }, groups: [] }
    },
    async () => true,
    new Map(),
  )
  assert.ok(analysis)
  assert.equal(reads, 2)
  assert.deepEqual(analysis.card?.proposal?.deductions, [])
  assert.equal(analysis.card?.uncertain?.impact, defect.impact)
})

test('missing, malformed and ambiguous scope leave business and architecture evidence intact', async () => {
  for (const description of [
    '',
    body.replace('1.2', '1.9'),
    'See openspec/changes/one and openspec/changes/two.',
  ]) {
    const scope = resolve(description, documents, documents, policy, checklist(description, inv))
    const { stages, report, review } = await sample({}, target, design, proposal, scope)
    assert.ok(!stages.includes('Proposal match'))
    assert.equal(report.score?.values.delivery, null)
    assert.equal(report.score?.earned, 53)
    assert.equal(report.score?.possible, 60)
    assert.equal(report.score?.total, 88)
    assert.equal(report.score?.incomplete, true)
    assert.equal(compose(review, 30).score?.previous, undefined)
    assert.match(report.body, /88\/100 · Partial/)
    assert.match(report.body, /Unrated.*Proposal match.*No confirmed proposal scope/)
    assert.match(report.body, /35\/35.*Business logic/)
    assert.match(report.body, /18\/25.*Architecture match/)
    assert.match(report.body, /Full diff.*Incomplete analysis/)
    assert.doesNotMatch(report.body, /Strong match|Level up/)
  }
})

test('assessment without a proposal can stand on one area and filters empty reviewer suggestions', async () => {
  const scope = resolve('', new Map(), new Map(), policy)
  const { review, report } = await sample({}, new Map(), {}, proposal, scope)
  assert.equal(report.score?.possible, 35)
  assert.equal(report.score?.total, 100)
  review.analysis.challenge = 'No challenge content provided.'
  assert.doesNotMatch(compose(review).body, /No challenge content provided/)
  const architectureOnly = await sample({ anchor: '0:head:99' }, target, design, proposal, scope)
  assert.equal(architectureOnly.report.score?.possible, 25)
  assert.equal(architectureOnly.report.score?.total, 72)
  const unsupported = await sample({ anchor: '0:head:99' }, new Map(), {}, proposal, scope)
  assert.equal(unsupported.report.score, undefined)
})

test('a referenced objective without changed tasks cannot earn task or acceptance points', async () => {
  const description = 'Implements the proposal `openspec/changes/safe-payment-retries`.'
  const selected = resolve(description, documents, documents, policy, checklist(description, inv))
  const objective = { ...proposal, reference: 'objective', met: ['objective'] }
  const { requests, report } = await sample({}, target, design, objective, selected)
  const inputs = requests.map((input) => JSON.parse(input))
  const assessment = inputs.find((r) => JSON.parse(r.prompt).stage === 'Proposal match')
  assert.deepEqual(JSON.parse(assessment.prompt).brief.tasks, [])
  assert.deepEqual(assessment.jsonSchema.properties.reference.enum, ['objective'])
  assert.deepEqual(assessment.jsonSchema.properties.met.items.enum, ['objective'])
  assert.deepEqual(report.score?.parts?.delivery, { earned: 16, possible: 16 })
  assert.match(report.body, /16\/16.*Proposal match.*Objective only/)
  assert.match(report.body, /PR description.*proposal.md.*Partial review/)
  assert.doesNotMatch(report.body, /Task objective|Task 1\.2|Final delivery/)
  const unsupported = await sample({}, target, design, { ...objective, met: ['tasks'] }, selected)
  assert.equal(unsupported.report.score?.values.delivery, null)
})
