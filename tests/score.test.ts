import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze } from '../core/analysis.ts'
import { inventory } from '../core/inventory.ts'
import { resolve } from '../core/specification.ts'
import { evaluate, achievement } from '../core/score.ts'
import type { Review } from '../core/report.ts'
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
