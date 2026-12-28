import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, type Group } from '../core/analysis.ts'
import { resolve } from '../core/specification.ts'
import { inventory } from '../core/inventory.ts'
import { policy, body, documents } from './payment.ts'
import { focus } from '../core/focus.ts'

const intent = resolve(body, documents, documents, policy)
const files = inventory(
  [{ path: 'writer.ts', status: 'added', changes: 1, patch: '@@ -0,0 +2 @@\n+PRIVATE-CANARY-991' }],
  1,
  policy,
)
const concern: Group = {
  severity: 'high',
  observation: 'Retries regenerate the key.',
  impact: 'Duplicate charges are possible.',
  inspect: 'Check key reuse.',
  anchors: [{ file: 0, side: 'head', line: 2 }],
}

test('V-14 V-15 outage, bounds, invalid anchors and copied source return no model prose', async () => {
  let calls = 0
  const offline = async () => {
    calls++
    throw new Error('PRIVATE-CANARY-991')
  }
  for (const route of [null, { port: 1, model: 'x', contextBytes: 10, timeoutMs: 1 }, policy.local]) {
    const result = await analyze(route, intent, files, offline)
    assert.ok(result.gaps.length)
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE-CANARY/)
  }
  assert.equal(calls, 1)
  for (const change of [
    { anchors: [{ file: 0, side: 'head', line: 4 }] },
    { impact: 'PRIVATE-CANARY-991' },
    { extra: 'secret' },
  ]) {
    const invalid = await analyze(policy.local, intent, files, async () => ({
      groups: [{ ...concern, ...change }],
    }))
    assert.equal(invalid.groups.length, 0)
    assert.ok(invalid.gaps.length)
  }
  const valid = await analyze(policy.local, intent, files, async () => ({ groups: [concern] }))
  assert.deepEqual(valid.examined, [0])
})

test('V-07 V-08 one-file bypass and mandatory groups expand beyond budget', () => {
  const analysis = { groups: [concern], gaps: [], bytes: 0, elapsed: 0, examined: [0] }
  assert.equal(focus(files, analysis, 0).bypass, true)
  const paths = ['src/payments/Writer.ts', 'tests/Writer.test.ts', 'docs/guide.md', 'migrations/change.sql']
  const changes = inventory(
    paths.map((path) => ({ ...files.files[0], path })),
    4,
    policy,
  )
  const result = focus(changes, analysis, 1)
  assert.deepEqual(result.related, [[0, 1]])
  assert.deepEqual(result.selected, new Set([0, 1, 3]))
})
