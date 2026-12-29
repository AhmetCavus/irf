import { history, scoreBasis } from '../server/services/history.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze } from '../core/analysis.ts'
import { inventory } from '../core/inventory.ts'
import { resolve } from '../core/specification.ts'
import { evaluate, achievement } from '../core/score.ts'
import { compose, type Review } from '../core/report.ts'
import { body, documents, policy } from './payment.ts'

const anchor = { file: 0, side: 'head', line: 9 }
const output = {
  overview: { text: 'Checkout now retries interrupted payments.', anchor },
  comparison: {
    task: '1.2',
    promise: 'Customers pay once even if the gateway times out.',
    judgment: 'Reusing the same payment key keeps retries safe.',
    delivery: 'strong',
    engineering: 'sound',
    reliability: 'strong',
  },
  strength: [{ text: 'Retries keep their original identity.', anchor }],
  challenge: 'What happens if the payment succeeds but the connection drops?',
  groups: [],
}

async function sample(answer: unknown = output, declaration = body): Promise<Review> {
  const intent = resolve(declaration, documents, documents, policy)
  const changes = inventory(
    [{ path: 'payment.ts', status: 'added', changes: 1, patch: '@@ -0,0 +9 @@\n+PRIVATE-CANARY-991' }],
    1,
    policy,
  )
  const analysis = await analyze(policy.local, intent, changes, async (_, request) => {
    const payload = JSON.parse(request.prompt)
    if (declaration) {
      assert.deepEqual(
        payload.inputs.tasks.map(([id]: string[]) => id),
        ['1.1', '1.2'],
      )
      assert.match(payload.inputs.proposal, /Prevent duplicates/)
    }
    return answer
  })
  return {
    repository: 'example/shop',
    pr: 42,
    head: 'h',
    base: 'b',
    target: 't',
    inventory: changes,
    analysis,
    intent,
    gaps: [],
    evidence: [],
  }
}

test('the score uses scoped tasks and normalizes missing test evidence without awarding points', async () => {
  const review = await sample()
  assert.equal(review.analysis.challenge, output.challenge)
  const score = evaluate(review)
  assert.equal(score?.total, 94)
  assert.equal(score?.values.tests, null)
  review.evidence.push({ criterion: 'R1', state: 'unverified', reason: 'No trusted mapping' })
  assert.deepEqual(evaluate(review), score)
  review.evidence[0].state = 'verified'
  assert.equal(evaluate(review)?.total, 95)
  assert.equal(achievement(evaluate(review)!), 'Promise backed by tests')
  review.evidence[0].state = 'failed'
  assert.equal(evaluate(review)?.total, 80)
  assert.equal(achievement(evaluate(review)!), undefined)
})

test('incomplete comparisons cannot receive a score or expose private text', async () => {
  for (const [result, declaration] of [
    [output, ''],
    [{ ...output, comparison: { ...output.comparison, task: '1.3' } }, body],
    [{ ...output, challenge: 'PRIVATE-CANARY-991.' }, body],
    [{ ...output, comparison: { ...output.comparison, reliability: 'unknown' } }, body],
    [{ ...output, strength: [{ text: 'A useful fallback.', anchor: { ...anchor, line: 77 } }] }, body],
  ] as const) {
    const review = await sample(result, declaration)
    assert.equal(evaluate(review), undefined)
    assert.doesNotMatch(JSON.stringify(review.analysis), /CANARY|fallback/)
  }
  const review = await sample()
  review.analysis.gaps.push('Partial context')
  assert.equal(evaluate(review), undefined)
})

test('a serious defect caps reliability and prevents a celebration', async () => {
  const review = await sample({
    ...output,
    groups: [
      {
        severity: 'high',
        observation: 'Each retry starts over.',
        inspect: 'Check a lost response.',
        impact: 'Customers could pay twice.',
        anchors: [anchor],
      },
    ],
  })
  const score = evaluate(review)!
  assert.equal(score.values.reliability, 50)
  assert.equal(achievement({ ...score, previous: 1 }), undefined)
})

test('the report leads with the promise, consequence, challenge and progress without saving prose', async () => {
  const review = await sample()
  const report = compose(review, 78)
  const [visible, details] = report.body.split('<details>')
  assert.match(visible, /78 → 94 \(\+16\)/)
  assert.match(visible, /review.svg/)
  assert.match(visible, /The promise.*Customers pay once/)
  assert.match(visible, /What ships.*Reusing/)
  assert.match(visible, /Try this.*connection drops/)
  assert.match(visible, /Level up.*original identity/)
  assert.match(visible, /payment.ts#L9/)
  assert.match(visible, /Full diff.*does not block merging/)
  assert.match(details, /Proposal fulfillment \| 100 \| 40/)
  assert.match(details, /Test confidence \| Unrated/)
  const facts = history(
    {
      key: '42',
      generation: 1,
      attempt: 1,
      state: 'queued',
      revision: 'x',
      due: 0,
      deliveries: [],
      pr: 42,
      requestedAt: 1,
    },
    review,
    report,
    policy,
    1,
    1,
  )
  assert.equal(facts.score?.previous, 78)
  assert.doesNotMatch(
    JSON.stringify(facts),
    /CANARY|Customers pay|original identity|payment\.ts|connection drops/,
  )
})

test('incomparable revisions cannot share score progress', async () => {
  const review = await sample()
  const key = scoreBasis(review, policy)
  assert.equal(scoreBasis({ ...review, head: 'another' }, policy), key)
  for (const override of [
    { target: 'other' },
    { pr: 19 },
    { evidence: [{ criterion: 'R1', state: 'verified', reason: 'OK' }] },
  ])
    assert.notEqual(scoreBasis({ ...review, ...override }, policy), key)
  assert.notEqual(scoreBasis(review, { ...policy, repositoryId: 9 }), key)
  review.intent.scope!.tasks.pop()
  assert.notEqual(scoreBasis(review, policy), key)
})

test('without a declaration IRF still asks about the changed behavior and cannot award a grade', async () => {
  const { comparison, ...behavior } = output
  const report = compose(await sample(behavior, ''), 88)
  assert.equal(report.score, undefined)
  assert.match(report.body, /Behavior review only/)
  assert.match(report.body, /Try this.*connection drops/)
  assert.doesNotMatch(report.body, /88 →|The promise|Level up/)
})

test('a concrete amount in the challenge stays intact and prose cannot supply the score', async () => {
  const challenge = 'Does the receipt show 1.25 for an item priced at 125 cents?'
  const review = await sample({ ...output, challenge })
  assert.ok(compose(review).body.includes(challenge))
  const fake = await sample({ ...output, total: 100 })
  assert.equal(compose(fake).score, undefined)
})

test('one crucial risk gets one practical check without repeating the challenge', async () => {
  const review = await sample({
    ...output,
    groups: [
      {
        severity: 'high',
        observation: 'Each retry starts over.',
        inspect: 'Simulate a lost response.',
        impact: 'Customers could pay twice.',
        anchors: [anchor],
      },
    ],
  })
  const visible = compose(review).body.split('<details>')[0]
  assert.match(visible, /Customers could pay twice/)
  assert.match(visible, /Simulate a lost response/)
  assert.doesNotMatch(visible, /connection drops|Reusing the same payment key/)
  assert.equal(visible.match(/payment.ts#L9/g)?.length, 1)
})
