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
    { impact: 'PRIVATE-CANARY-991.' },
    { extra: 'secret' },
    { impact: 'Markup <is rejected>' },
  ]) {
    const invalid = await analyze(policy.local, intent, files, async () => ({
      groups: [{ ...concern, ...change }],
    }))
    assert.equal(invalid.groups.length, 0)
    assert.ok(invalid.gaps.length)
  }
  const valid = await analyze(policy.local, intent, files, async (_, request) => {
    assert.doesNotMatch(JSON.stringify(request.jsonSchema), /"pattern"/)
    return { groups: [concern] }
  })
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

test('oversized standing requirements leave room for changed requirements and usable patches', async () => {
  const shared = 'openspec/specs/large/spec.md'
  const baseline = new Map(documents)
  baseline.set(
    shared,
    '## Requirements\n### Requirement: Large\n' + '保護'.repeat(12000) + '\n#### Scenario: Common\nStable',
  )
  const candidate = new Map(baseline)
  const changed = 'openspec/specs/small/spec.md'
  baseline.set(changed, '## Requirements\n### Requirement: Small\nOld text\n#### Scenario: Test\nCheck it')
  candidate.set(changed, baseline.get(changed)!.replace('Old text', 'New text'))
  const large = resolve(body, baseline, candidate, policy)
  const before = structuredClone(large)
  const local = { host: 'agent' as const, model: 'test', contextBytes: 32000, timeoutMs: 1000 }
  const review = await analyze(local, large, files, async (_, request) => {
    const { inputs, patches } = JSON.parse(request.prompt)
    const fields = JSON.parse(JSON.stringify(request.jsonSchema)).properties.groups.items.properties
    for (const name of ['observation', 'impact', 'inspect']) {
      const pattern = new RegExp(fields[name].pattern)
      assert.match('Inspect the retry path.', pattern)
      assert.match('Try 1.25 and 2.50 dollars.', pattern)
      assert.doesNotMatch('The first example, i.2.', pattern)
      assert.doesNotMatch('First sentence. Second sentence.', pattern)
      assert.doesNotMatch('The response was cut off in the', pattern)
      assert.doesNotMatch('source/path.ts', pattern)
      assert.doesNotMatch('return { data };', pattern)
    }
    const wire = JSON.stringify({
      messages: [{ role: 'user', content: request.prompt }],
      instructions: request.instructions,
      jsonSchema: request.jsonSchema,
    })
    assert.ok(Buffer.byteLength(wire) <= local.contextBytes)
    assert.equal(inputs.proposal, large.candidate.proposal)
    assert.ok(inputs.tasks.length)
    assert.match(inputs.baseline[0].text, /Old text/)
    assert.match(inputs.candidate[0].text, /New text/)
    assert.equal(patches[0].file, 0)
    return { groups: [concern] }
  })
  assert.deepEqual(review.examined, [0])
  assert.equal(review.issue, 'Specification context reduced')
  assert.match(review.gaps.join(' '), /baseline and .* candidate requirements/)
  assert.deepEqual(large, before)
})

test('an oversized proposal, escaped text and a huge patch cannot crowd out a smaller patch', async () => {
  const large = structuredClone(intent)
  large.candidate.proposal = '大"'.repeat(20000)
  large.criteria = ['\\'.repeat(40000)]
  const changes = inventory(
    [
      { ...files.files[0], patch: '@@ -0,0 +2 @@\n+' + 'x'.repeat(40000) },
      { ...files.files[0], path: 'other.ts' },
    ],
    2,
    policy,
  )
  const review = await analyze(
    { ...policy.local!, contextBytes: 6000 },
    large,
    changes,
    async (_, request) => {
      assert.ok(Buffer.byteLength(JSON.stringify(request)) <= 6000)
      assert.deepEqual(
        JSON.parse(request.prompt).patches.map((p: { file: number }) => p.file),
        [1],
      )
      return { groups: [{ ...concern, anchors: [{ file: 1, side: 'head', line: 2 }] }] }
    },
  )
  assert.deepEqual(review.examined, [1])
  assert.match(review.gaps.join(' '), /Proposal omitted/)
  assert.match(review.gaps.join(' '), /Outside local budget writer.ts/)
})

test('mixed references retain only supported file sides and disclose incomplete coverage', async () => {
  const valid = concern.anchors[0]
  const wrongLine = { ...valid, line: 999 }
  const wrongSide = { ...valid, side: 'base' }
  const unknownFile = { ...valid, file: 999 }
  const result = await analyze(policy.local, intent, files, async () => ({
    groups: [
      { ...concern, anchors: [wrongLine, valid] },
      { ...concern, anchors: [valid, wrongSide] },
      { ...concern, anchors: [valid, unknownFile] },
      { ...concern, anchors: [wrongLine] },
    ],
  }))
  assert.deepEqual(result.groups, [concern])
  assert.deepEqual(result.examined, [0])
  assert.equal(result.issue, 'Excluded invalid changed-line anchors')
  assert.match(result.gaps.join(' '), /4 invalid changed-line anchor.*3 unsupported finding/)
  assert.doesNotMatch(JSON.stringify(result), /999/)
})

test('partial anchor handling still rejects a response that echoes private source', async () => {
  const review = await analyze(policy.local, intent, files, async () => ({
    groups: [
      concern,
      { ...concern, observation: 'PRIVATE-CANARY-991.', anchors: [{ file: 0, side: 'head', line: 9 }] },
    ],
  }))
  assert.deepEqual(review.groups, [])
  assert.deepEqual(review.examined, [])
  assert.equal(review.issue, 'Rejected model output')
  assert.doesNotMatch(JSON.stringify(review), /CANARY/)
})

test('an overview must be anchored in the submitted patch and cannot disclose source', async () => {
  for (const overview of [
    { text: 'Checkout retries interrupted payments.', anchor: { file: 0, side: 'head', line: 9 } },
    { text: 'PRIVATE-CANARY-991.', anchor: concern.anchors[0] },
    { text: 'One change. A second unrelated sentence.', anchor: concern.anchors[0] },
    { text: 'Extra words '.repeat(15) + 'end.', anchor: concern.anchors[0] },
  ]) {
    const review = await analyze(policy.local, intent, files, async () => ({ overview, groups: [] }))
    assert.equal(review.overview, undefined)
    assert.equal(review.examined.length, 0)
    assert.ok(review.gaps.length)
    assert.doesNotMatch(JSON.stringify(review), /CANARY/)
  }
})

test('the prompt identifies allowed changed lines across separate hunks', async () => {
  const changes = inventory(
    [
      {
        path: 'sample.ts',
        status: 'modified',
        changes: 4,
        patch: '@@ -1,2 +1,3 @@\n keep\n-old\n+one\n+two\n@@ -8,0 +10,1 @@\n+last',
      },
    ],
    1,
    policy,
  )
  let cited
  await analyze(policy.local, intent, changes, async (_, request) => {
    cited = JSON.parse(request.prompt).patches[0].cite
    return {}
  })
  assert.deepEqual(cited, ['base:2', 'head:2-3', 'head:10'])
})

test('a large proposal retains the objective, scoped tasks and decisive implementation before unrelated criteria', async () => {
  const large = structuredClone(intent)
  large.candidate.proposal =
    '# Proposal\n## Why\nPrevent duplicate payment attempts.\n## What Changes\n' + 'Other work. '.repeat(3200)
  large.criteria = Array.from({ length: 630 }, (_, i) => 'Another workflow ' + i)
  const changes = inventory(
    ['styles.css', 'retry.ts', 'retry.test.ts'].map((path, i) => ({
      path,
      status: 'added',
      changes: 1,
      patch: '@@ -0,0 +6 @@\n+' + 'x'.repeat([8000, 9600, 4800][i]),
    })),
    3,
    policy,
  )
  const review = await analyze({ ...policy.local!, host: 'agent' }, large, changes, async (_, request) => {
    const { inputs, patches } = JSON.parse(request.prompt)
    assert.match(inputs.proposal, /Proposal excerpt.*\n## Why\nPrevent duplicate/)
    assert.equal(inputs.tasks.length, 2)
    assert.ok(
      request.jsonSchema &&
        'properties' in request.jsonSchema &&
        (request.jsonSchema.properties as Record<string, unknown>).comparison,
    )
    assert.deepEqual(
      patches.slice(0, 2).map((p: { file: number }) => p.file),
      [1, 2],
    )
    assert.ok(Buffer.byteLength(JSON.stringify(request)) <= 32000)
    return { overview: { text: 'Retries now retain their payment key.', anchor: '1:head:6' }, groups: [] }
  })
  assert.equal(review.overview?.anchor.line, 6)
  assert.match(review.gaps.join(' '), /excerpt of the proposal/)
})

test('the reviewer classifies concrete harm before elevating a finding', async () => {
  let schema = ''
  const review = await analyze(policy.local, intent, files, async (_, request) => {
    schema = JSON.stringify(request.jsonSchema)
    return {
      groups: [
        { ...concern, severity: 'wrong result' },
        { ...concern, severity: 'no material harm', impact: 'The label is wider.' },
      ],
    }
  })
  const choices = JSON.parse(schema).properties.groups.items.properties.severity.enum
  assert.ok(choices.includes('wrong result') && !choices.includes('high'))
  assert.deepEqual(
    review.groups.map((g) => g.severity),
    ['high', 'low'],
  )
})
