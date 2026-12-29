import { compareFocus } from '../verification/compare-focus.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './fixture.ts'
import { work, type Services } from '../server/services/review.ts'
import { documents, body, policy, spec, root } from './payment.ts'
import { refresh } from '../core/report.ts'
import type { Run } from '../core/evidence.ts'

function pilot() {
  const f = fixture(structuredClone(policy))
  f.live.body = body
  const publications: { id: number | undefined; text: string }[] = []
  const records: unknown[] = []
  const services: Services = {
    async record(facts) {
      records.push(facts)
    },
    jobs: f.jobs,
    policy: () => f.policy,
    github: {
      ...f.github,
      async documents() {
        return { files: documents, gaps: [] }
      },
      async tree() {
        return { blobs: new Map(), gaps: [] }
      },
      async runs() {
        return []
      },
      async files() {
        return {
          base: 'b',
          gaps: [],
          files: [
            {
              path: 'src/payments/Writer.ts',
              changes: 1,
              status: 'modified',
              previous: undefined,
              patch: '@@ -0,0 +41 @@\n+PRIVATE-CANARY-991',
            },
          ],
        }
      },
      async reportId(pr, stored) {
        return stored
      },
      async publish(pr, id, text) {
        publications.push({ id, text })
        return 100
      },
    },
    async generate() {
      return {
        groups: [
          {
            severity: 'high',
            observation: 'Each retry generates a new operation key.',
            impact: 'A lost response may cause duplicate charges.',
            inspect: 'Check failure handling.',
            anchors: [{ file: 0, side: 'head', line: 41 }],
          },
        ],
      }
    },
  }
  async function run() {
    await f.send()
    await work(services, f.job().key)
  }
  return { ...f, services, publications, run, records }
}

test('V-01 V-07 one effective report per ready PR and direct changed-line links', async () => {
  const { run, publications, job, services, send, payload } = pilot()
  await run()
  await run()
  assert.equal(publications.length, 1)
  assert.equal(job().state, 'published')
  const text = publications[0].text
  assert.match(text, /selection bypassed/)
  assert.match(text, /protected/)
  assert.match(text, /duplicate charges/)
  assert.match(text, /Writer.ts#L41/)
  assert.match(text, /pull\/42\/files/)
  assert.match(text, /Deterministic evidence/)
  await send({ ...payload, comment: { ...payload.comment, id: 2 } })
  await work(services, job().key)
  assert.equal(publications[1].id, 100)
})

test('V-06 change of head, target, metadata, CI or policy during inference discards old result', async () => {
  for (const field of ['head', 'target', 'body', 'ref', 'ci', 'policy']) {
    const { services, run, live, policy, publications } = pilot()
    const original = services.generate
    services.generate = async (...args) => {
      if (field === 'policy') policy.protectedPrefixes.push('new/')
      else if (field === 'ci')
        services.github.runs = async () => {
          throw new Error()
        }
      else Object.assign(live, { [field]: 'different' })
      return original(...args)
    }
    await run()
    assert.deepEqual(publications, [{ id: undefined, text: refresh }])
  }
})

test('a change during GitHub write replaces the stale report in place', async () => {
  const { services, run, live, publications } = pilot()
  const publish = services.github.publish
  services.github.publish = async (...args) => {
    live.head = 'new'
    return publish(...args)
  }
  await run()
  assert.deepEqual(publications[1], { id: 100, text: refresh })
})

test('V-15 failure logs, jobs, report and retained history exclude the raw patch', async (t) => {
  const log = t.mock.method(console, 'error', () => {})
  const { services, run, records, publications, job, send, payload } = pilot()
  services.generate = async () => {
    throw new Error('PRIVATE-CANARY-991')
  }
  await run()
  assert.equal(records.length, 1)
  assert.match(JSON.stringify(records), /queueMs/)
  assert.match(publications[0].text, /Incomplete analysis/)
  assert.match(publications[0].text, /Retry/)
  services.github.publish = async () => {
    throw new Error('PRIVATE-CANARY-991')
  }
  await send({ ...payload, comment: { ...payload.comment, id: 2 } })
  await work(services, job().key)
  assert.equal(log.mock.callCount(), 1)
  assert.doesNotMatch(
    JSON.stringify([job(), records, publications, log.mock.calls.map((c) => c.arguments)]),
    /PRIVATE-CANARY/,
  )
})

function successful(): Run {
  return {
    id: 34,
    attempt: 1,
    head: 'a',
    path: policy.bindings[0].workflowPath,
    blob: policy.bindings[0].workflowBlob,
    workflowId: policy.bindings[0].workflowId,
    status: 'completed',
    jobs: policy.bindings.map((b, i) => ({
      id: 45 + i,
      producerId: b.producerId,
      attempt: 1,
      name: b.job,
      status: 'completed',
      head: 'a',
      conclusion: 'success',
    })),
  }
}

test('V-02 V-03 missing and ambiguous single-file declarations explain the repair', async () => {
  for (const input of ['', body + '\nProposal: ' + root + 'proposal.md', body.replace('1.2', '1.9')]) {
    const p = pilot()
    p.live.body = input
    await p.run()
    const text = p.publications[0].text
    assert.match(text, /Supply exactly one Proposal/)
    assert.doesNotMatch(text, /proposal complete|compliant/i)
    assert.match(text, /No IRF merge condition/)
  }
})

test('V-11 partial boundaries preserve standing constraints and out-of-scope warnings', async () => {
  const p = pilot()
  p.policy.scopePrefixes = ['other/']
  const standing = [
    'openspec/specs/ledger/spec.md',
    '## Requirements\n### Requirement: Preserve\nSHALL preserve\n#### Scenario: Write failure\nRetry',
  ] as const
  let calls = 0
  p.services.github.documents = async () => ({
    files: ++calls === 1 ? new Map([standing]) : new Map([...documents, standing]),
    gaps: [],
  })
  await p.run()
  const text = p.publications[0].text
  assert.match(text, /Provisional proposal/)
  assert.match(text, /Preserve \/ Write failure/)
  assert.match(text, /outside declared policy scope/)
  assert.match(text, /Deferred tasks — 1.3/)
  assert.doesNotMatch(text, /R3 —/)
})

test('final delivery remains pending', async () => {
  const p = pilot()
  p.live.body = body.replace('partial', 'final')
  await p.run()
  assert.match(p.publications[0].text, /whole-proposal verification pending/)
  assert.doesNotMatch(p.publications[0].text, /proposal complete/)
})

test('V-04 V-05 original guarantee and removed regression remain visible with green CI', async () => {
  for (const explained of [false, true]) {
    const p = pilot()
    const candidate = new Map(documents)
    const source = documents.get(spec) ?? ''
    if (explained) {
      candidate.set(root + 'proposal.md', '## Rationale\nGateway handles deduplication.')
      candidate.set(spec, source.replace('prevent duplicate charges', 'show an error'))
    } else candidate.set(spec, source.replace(/### Requirement: R2[^]+?(?=### Requirement: R3)/, ''))
    let reads = 0
    p.services.github.documents = async () => ({ files: reads++ ? candidate : documents, gaps: [] })
    p.live.total = 2
    p.services.github.files = async () => ({
      base: 'b',
      gaps: [],
      files: [
        {
          path: spec,
          changes: 1,
          previous: undefined,
          status: 'modified',
          patch: '@@ -0,0 +41 @@\n+changed',
        },
        {
          path: 'tests/Failure.test.ts',
          previous: undefined,
          changes: 1,
          status: 'removed',
          patch: '@@ -12 +0,0 @@\n-assert()',
        },
      ],
    })
    p.services.github.runs = async () => [successful()]
    await p.run()
    const text = p.publications[0].text
    assert.match(text, /prevent duplicate charges/)
    assert.match(text, /R2 — \*\*verified/)
    assert.match(text, /Failure.test.ts.*removed/)
    assert.match(text, /human inspection outstanding/)
    assert.match(text, explained ? /show an error/ : /Missing rationale/)
    assert.match(text, explained ? /Rationale documented/ : /\*\*removed\*\*/)
  }
})

test('V-09 unavailable context and invented lines cannot yield a complete review', async () => {
  for (const missing of [false, true]) {
    const p = pilot()
    const files = p.services.github.files
    p.services.github.files = async (...args) => {
      const result = await files(...args)
      result.files[0].patch = missing ? undefined : '@@ -0,0 +99 @@\n+change'
      return result
    }
    await p.run()
    const text = p.publications[0].text
    assert.match(text, /Incomplete analysis/)
    assert.match(text, missing ? /Unavailable or partial patch/ : /invalid changed-line anchor/)
    assert.doesNotMatch(text, /#L41|duplicate charges/)
  }
})

test('V-10 V-12 V-13 advisory severity cannot change current evidence', async () => {
  const reports = []
  for (const severity of ['low', 'high', 'stale', 'pending']) {
    const p = pilot()
    const run = successful()
    if (severity === 'stale') run.head = 'old'
    if (severity === 'pending') run.jobs[0].status = 'in_progress'
    p.services.github.runs = async () => [run]
    p.services.generate = async () => ({
      groups: [
        {
          severity: severity === 'low' ? 'low' : 'high',
          observation: 'Retries change the key.',
          impact: 'Charges may repeat.',
          inspect: 'Inspect retries.',
          anchors: [{ file: 0, side: 'head', line: 41 }],
        },
      ],
    })
    await p.run()
    reports.push(p.publications[0].text)
  }
  assert.equal(reports[0].split('### Advisory')[0], reports[1].split('### Advisory')[0])
  assert.match(reports[1], /R2 — \*\*verified/)
  assert.match(reports[1], /\*\*high\*\*/)
  assert.match(reports[2], /R1 — \*\*unverified/)
  assert.match(reports[3], /R1 — \*\*pending.*App 4001/)
})

test('checkout PR 42 groups the writer, failure test and caller and lists all six paths', async () => {
  const p = pilot()
  const paths = [
    'src/payments/PaymentService.ts',
    'tests/PaymentService.test.ts',
    'src/application/CheckoutService.ts',
    'src/ui/CheckoutLabels.ts',
    'tests/fixtures/PaymentData.ts',
    'docs/checkout.md',
  ]
  const lines = [41, 66, 88, 9, 12, 15]
  p.live.total = 6
  p.services.github.files = async () => ({
    base: 'b',
    gaps: [],
    files: paths.map((path, i) => ({
      path,
      changes: 1,
      previous: undefined,
      status: 'modified',
      patch:
        '@@ -0,0 +' +
        lines[i] +
        ' @@\n+' +
        ['retry(newKey())', 'expect(success)', 'return unknownStatus', 'label', 'fixture', 'help'][i],
    })),
  })
  const run = successful()
  run.jobs = run.jobs.slice(0, 1)
  p.services.github.runs = async () => [run]
  const anchor = (file: number) => ({ file, side: 'head', line: lines[file] })
  p.services.generate = async () => ({
    groups: [
      {
        severity: 'high',
        observation: 'Retries generate a fresh key.',
        impact: 'Duplicate charges after a lost response.',
        inspect: 'Verify key reuse.',
        anchors: [anchor(0), anchor(1)],
      },
      {
        severity: 'medium',
        observation: 'Checkout propagates unknown payment status.',
        impact: 'Ambiguous status.',
        inspect: 'Check reconciliation.',
        anchors: [anchor(2)],
      },
    ],
  })
  await p.run()
  const text = p.publications[0].text
  for (const path of paths) assert.ok(text.includes(path))
  assert.match(text, /PaymentService.ts#L41.*PaymentService.test.ts#L66.*Duplicate charges/)
  assert.match(text, /6\/6 paths inventoried.*3 in focus/)
  assert.match(text, /R1 — \*\*verified/)
  assert.match(text, /R2 — \*\*unverified/)
})

test('authorization revoked after queueing prevents inference', async () => {
  const p = pilot()
  await p.send()
  let calls = 0
  p.services.github.authorized = async () => false
  p.services.generate = async () => {
    calls++
    return {}
  }
  await work(p.services, p.job().key)
  assert.equal(calls, 0)
  assert.equal(p.job().state, 'idle')
})

test('focus comparison identifies unselected labels and matches the base name of a rename', async () => {
  const p = pilot()
  p.live.head = 'a'.repeat(40)
  p.live.target = 'b'.repeat(40)
  const base = 'c'.repeat(40)
  p.live.total = 4
  p.services.github.files = async () => ({
    base,
    gaps: [],
    files: ['new.ts', 'other.ts', 'support.ts', 'extra.ts'].map((path, i) => ({
      path,
      previous: i === 0 ? 'prior.ts' : undefined,
      status: i === 0 ? 'renamed' : 'modified',
      changes: 2,
      patch: '@@ -10 +41 @@\n-previous()\n+updated()',
    })),
  })
  p.services.generate = async () => ({
    groups: [
      {
        severity: 'high',
        observation: 'A prior condition was removed.',
        impact: 'Failures may be hidden.',
        inspect: 'Check the regression test.',
        anchors: [{ file: 0, side: 'base', line: 10 }],
      },
    ],
  })
  await p.run()
  const labels = {
    repository: p.policy.repositoryId,
    pr: 42,
    head: p.live.head,
    target: p.live.target,
    base,
    labels: [
      { path: 'prior.ts', side: 'base', start: 9, end: 10 },
      { path: 'new.ts', side: 'head', start: 41, end: 41 },
      { path: 'other.ts', side: 'head', start: 41, end: 41 },
    ],
  }
  const facts = p.records[0]
  assert.deepEqual(compareFocus(labels, facts), {
    labelled: 3,
    highlighted: [1],
    focusOnly: [2],
    missedFocus: [3],
    bypassOnly: [],
    inconclusive: [],
  })
  assert.doesNotMatch(JSON.stringify(facts), /prior\.ts|new\.ts|other\.ts/)
  assert.throws(() => compareFocus({ ...labels, head: base }, facts), /revision/)
  assert.throws(() => compareFocus({ ...labels, repository: 123 }, facts), /revision/)
})

test('one-file visibility is distinct from a highlight and truncated reports are inconclusive', async () => {
  const p = pilot()
  p.live.head = 'a'.repeat(40)
  p.live.target = 'b'.repeat(40)
  const files = p.services.github.files
  p.services.github.files = async (...args) => {
    const diff = await files(...args)
    diff.files[0].changes = 3
    diff.files[0].patch = '@@ -0,0 +41,3 @@\n+retry()\n+persist()\n+finish()'
    return { ...diff, base: p.live.target }
  }
  await p.run()
  const input = {
    repository: p.policy.repositoryId,
    pr: 42,
    head: p.live.head,
    base: p.live.target,
    target: p.live.target,
    labels: [
      { path: 'src/payments/Writer.ts', side: 'head', start: 41, end: 41 },
      { path: 'src/payments/Writer.ts', side: 'head', start: 42, end: 43 },
    ],
  }
  const facts = p.records[0]
  assert.ok(facts && typeof facts === 'object')
  assert.deepEqual(compareFocus(input, facts), {
    labelled: 2,
    highlighted: [1],
    focusOnly: [],
    missedFocus: [],
    bypassOnly: [2],
    inconclusive: [],
  })
  for (const change of [{ truncated: true }, { inventoried: 0 }]) {
    assert.deepEqual(compareFocus(input, { ...facts, ...change }).inconclusive, [1, 2])
  }
  assert.throws(() => compareFocus(input, { ...facts, focusPaths: undefined }))
})

test('publication retries report a bounded stage and status without GitHub error text', async () => {
  const { services, job, send } = pilot()
  await send()
  services.github.publish = async () => {
    throw Object.assign(new Error('PRIVATE-CANARY'), { status: 403, request: { body: 'secret' } })
  }
  const failure = await work(services, job().key)
  assert.deepEqual(failure, { stage: 'Posting GitHub comment', httpStatus: 403 })
  assert.equal(job().state, 'queued')
  assert.equal(job().lease, undefined)
  const other = pilot()
  await other.send()
  const failed = await work(
    {
      jobs: other.jobs,
      async prepare() {
        throw { status: 'PRIVATE-CANARY' }
      },
    },
    other.job().key,
  )
  assert.deepEqual(failed, { stage: 'Verifying repository access', httpStatus: undefined })
})

test('publication retains a valid link, discloses a bad citation and excludes it from history', async () => {
  const p = pilot()
  p.services.generate = async () => ({
    groups: [
      {
        severity: 'medium',
        observation: 'Retries use a new key.',
        impact: 'Charges may repeat.',
        inspect: 'Check the retry path.',
        anchors: [
          { file: 0, side: 'head', line: 41 },
          { file: 0, side: 'head', line: 999 },
        ],
      },
    ],
  })
  await p.run()
  const text = p.publications[0].text
  assert.match(text, /Incomplete analysis/)
  assert.match(text, /Retries use a new key/)
  assert.match(text, /#L41/)
  assert.match(text, /1 invalid changed-line anchor/)
  assert.doesNotMatch(text, /#L999/)
  assert.doesNotMatch(JSON.stringify(p.records), /"line":999/)
})
