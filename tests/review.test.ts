import { assessmentCache } from '../server/services/assessments.ts'
import { compareFocus } from '../verification/compare-focus.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './fixture.ts'
import { work, type Services } from '../server/services/review.ts'
import { documents, body, policy, spec, root } from './payment.ts'
import { refresh } from '../core/report.ts'
import type { History } from '../server/services/history.ts'
import { digest } from '../core/policy.ts'
import type { Run } from '../core/evidence.ts'

function criterion(record: History, key: string) {
  return record.evidence.find((e) => e.criterion === digest(key))
}

function pilot() {
  const f = fixture(structuredClone(policy))
  f.live.body = body
  const publications: { id: number | undefined; text: string }[] = []
  const records: History[] = []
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
  const { run, publications, job, services, send, payload, records } = pilot()
  await run()
  await run()
  assert.equal(publications.length, 1)
  assert.equal(job().state, 'published')
  const text = publications[0].text
  assert.equal(records[0].focused, null)
  assert.match(text, /protected/)
  assert.match(text, /duplicate charges/)
  assert.match(text, /Writer.ts#L41/)
  assert.match(text, /pull\/42\/files/)
  assert.equal(records[0].evidence.length, 2)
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
    assert.match(text, /IRF does not block merging/)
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
  assert.equal(criterion(p.records[0], 'Preserve / Write failure')?.state, 'unverified')
  assert.match(text, /outside declared policy scope/)
  assert.doesNotMatch(text, /Deferred tasks/)
  assert.equal(criterion(p.records[0], 'R3'), undefined)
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
    assert.equal(criterion(p.records[0], 'R2')?.state, 'verified')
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
  const records = []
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
    records.push(p.records[0])
  }
  assert.deepEqual(records[0].evidence, records[1].evidence)
  assert.equal(criterion(records[1], 'R2')?.state, 'verified')
  assert.match(reports[1], /Charges may repeat/)
  assert.equal(criterion(records[2], 'R1')?.state, 'unverified')
  assert.equal(criterion(records[3], 'R1')?.state, 'pending')
  assert.equal(criterion(records[3], 'R1')?.producer, 4001)
  assert.match(reports[2], /pending or unverified/)
})

test('checkout PR 42 groups the high-impact writer and failure test while retaining all six paths', async () => {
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
  assert.equal(p.records[0].inventoried, paths.length)
  assert.equal(p.records[0].focused, 2)
  assert.doesNotMatch(text, /CheckoutLabels|PaymentData|checkout.md/)
  assert.match(text.split('<details>')[0], /Duplicate charges[\s\S]*PaymentService.ts#L41/)
  assert.doesNotMatch(text.split('<details>')[0], /Retries generate a fresh key/)
  assert.match(text.split('<details>')[1], /Retries generate a fresh key/)
  assert.match(text, /PaymentService.ts#L41[\s\S]*PaymentService.test.ts#L66/)
  assert.doesNotMatch(text, /Ambiguous status/)
  assert.equal(criterion(p.records[0], 'R1')?.state, 'verified')
  assert.equal(criterion(p.records[0], 'R2')?.state, 'unverified')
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
        severity: 'high',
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

test('the first screen gives a human overview without routine suggestions or a merge decision', async () => {
  const p = pilot()
  const anchor = { file: 0, side: 'head', line: 41 }
  const overview = { text: 'Checkout now retries interrupted payments.', anchor }
  p.services.generate = async () => ({
    overview,
    groups: ['low', 'medium'].map((severity) => ({
      severity,
      anchors: [anchor],
      observation: 'Spacing varies across the file.',
      impact: 'Style is inconsistent.',
      inspect: 'Reformat this block.',
    })),
  })
  await p.run()
  const text = p.publications[0].text
  const [visible, details] = text.split('<details>')
  assert.match(visible, /Checkout now retries interrupted payments/)
  assert.match(visible, /█.*1 of 1/)
  assert.match(visible, /no high-impact issues in the changes it reviewed/)
  assert.match(visible, /Full diff.*does not block merging/)
  assert.doesNotMatch(visible, /CI evidence|protected|Deferred tasks|unverified|#L41/)
  assert.match(details, /Writer.ts#L41/)
  assert.ok(text.endsWith('</details>'))
  assert.doesNotMatch(text, /Spacing varies|Reformat this block|Style is inconsistent/)
})

test('the reviewer may return an anchored overview with no risks', async () => {
  const p = pilot()
  p.services.generate = async () => ({
    overview: { text: 'Checkout retries interrupted payments.', anchor: { file: 0, side: 'head', line: 41 } },
    groups: [],
  })
  await p.run()
  const visible = p.publications[0].text.split('<details>')[0]
  assert.match(visible, /Checkout retries interrupted payments/)
  assert.doesNotMatch(visible, /could not verify/)
})

test('missing check mappings are grouped and an unavailable analysis cannot look like a clean bill of health', async () => {
  const p = pilot()
  p.live.body = ''
  const specs = Array.from(
    { length: 45 },
    (_, i) => '### Requirement: Rule ' + i + '\nValidate\n#### Scenario: Example\nTest it',
  ).join('\n')
  p.services.github.documents = async () => ({
    files: new Map([['openspec/specs/checkout/spec.md', '## Requirements\n' + specs]]),
    gaps: [],
  })
  p.services.policy().bindings = []
  p.services.generate = async () => ({})
  await p.run()
  const [visible, details] = p.publications[0].text.split('<details>')
  assert.match(visible, /could not verify/)
  assert.doesNotMatch(visible, /no high-impact issues|Rule |unverified|CI failed/)
  assert.ok(visible.length < 350)
  assert.match(details, /No linked CI checks/)
  assert.equal(p.records[0].evidence.length, 45)
  assert.doesNotMatch(details, /Rule /)
  assert.doesNotMatch(details, /No trusted mapping/)
})

test('large reports keep the diff, the most important risk and balanced collapsed details', async () => {
  const p = pilot()
  const final = p.services.generate
  p.services.generate = async (local, input) => {
    const { stage, patches } = JSON.parse(input.prompt)
    if (stage === 'Comparing results') return final(local, input)
    return {
      fact: 'Retries use a fresh key.',
      consequence: 'The bank may collect twice.',
      outcome: 'harm',
      anchor: patches[0].file + ':head:41',
    }
  }
  p.live.total = 600
  p.services.github.files = async () => ({
    base: 'b',
    gaps: [],
    files: Array.from({ length: 600 }, (_, i) => ({
      path: 'src/' + i + '-long-payment-handler-name.ts',
      status: 'modified',
      previous: undefined,
      changes: 1,
      patch: '@@ -0,0 +41 @@\n+value',
    })),
  })
  await p.run()
  const text = p.publications[0].text
  assert.ok(text.length <= 2000)
  assert.match(text.split('<details>')[0], /duplicate charges[\s\S]*Full diff/)
  assert.equal(p.records[0].examined, 600)
  assert.equal(p.records[0].inventoried, 600)
  assert.doesNotMatch(text, /599-long-payment/)
  assert.ok(text.endsWith('</details>'))
})

test('trusted CI failures stay visible without creating a merge requirement', async () => {
  const p = pilot()
  const run = successful()
  run.jobs[0].conclusion = 'failure'
  p.services.github.runs = async () => [run]
  await p.run()
  const [visible, detail] = p.publications[0].text.split('<details>')
  assert.match(visible, /CI failed/)
  assert.match(visible, /IRF does not block merging/)
  assert.match(detail, /R1 — \*\*failed\*\*/)
})

test('a valid overview cannot hide an unsupported risk behind a clean result', async () => {
  const p = pilot()
  p.services.generate = async () => ({
    overview: { text: 'Checkout retries interrupted payments.', anchor: { file: 0, side: 'head', line: 41 } },
    groups: [
      {
        severity: 'high',
        observation: 'A new key is used.',
        impact: 'Charges may repeat.',
        inspect: 'Check the retry path.',
        anchors: [{ file: 0, side: 'head', line: 999 }],
      },
    ],
  })
  await p.run()
  const [visible, detail] = p.publications[0].text.split('<details>')
  assert.match(visible, /Checkout retries interrupted payments/)
  assert.match(visible, /could not verify/)
  assert.doesNotMatch(visible, /no high-impact issues|Charges may repeat/)
  assert.match(detail, /Omitted 1 unsupported finding/)
})

test('progress counts request files independently of validated results', async () => {
  const p = pilot()
  p.live.total = 2
  const files = p.services.github.files
  p.services.github.files = async (...args) => {
    const diff = await files(...args)
    diff.files.push({ ...diff.files[0], path: 'image.png', patch: undefined })
    return diff
  }
  p.services.generate = async () => ({})
  await p.run()
  const [visible, detail] = p.publications[0].text.split('<details>')
  assert.match(visible, /█░.*1 of 2.*included in the review request/)
  assert.match(visible, /could not verify/)
  assert.equal(p.records[0].examined, 0)
  assert.match(detail, /Unavailable or partial patches excluded/)
})

test('a plain manual review loads only newly completed tasks from one active proposal', async () => {
  const p = pilot()
  p.live.total = 2
  p.live.body = 'Review the payment retry experience.'
  const source = documents.get(root + 'tasks.md')!.replace('[ ] 1.1', '[x] 1.1')
  const baseline = new Map(documents).set(root + 'tasks.md', source)
  const head = new Map(documents).set(root + 'tasks.md', source.replace('[ ] 1.2', '[x] 1.2'))
  const files = p.services.github.files
  p.services.github.files = async (...args) => {
    const diff = await files(...args)
    diff.files.push({
      path: root + 'tasks.md',
      previous: undefined,
      status: 'modified',
      changes: 2,
      patch: '@@ -2 +2 @@\n-- [ ] 1.2 Preserve keys\n+- [x] 1.2 Preserve keys',
    })
    return diff
  }
  let reads = 0
  p.services.github.documents = async (_, path) => {
    assert.equal(path, root)
    return { files: reads++ ? head : baseline, gaps: [] }
  }
  p.services.generate = async (_, request) => {
    assert.deepEqual(JSON.parse(request.prompt).inputs.tasks, [['1.2', 'Preserve keys']])
    return {
      comparison: {
        task: '1.2',
        promise: 'Avoid duplicate charges.',
        judgment: 'The retry reuses the payment key.',
        delivery: 'sound',
        engineering: 'sound',
        reliability: 'sound',
      },
      overview: { text: 'Payments can be retried.', anchor: { file: 0, side: 'head', line: 41 } },
      challenge: 'What if the gateway response is lost?',
      strength: [],
      groups: [],
    }
  }
  await p.run()
  const text = p.publications[0].text
  assert.match(text, /Detected from .*tasks.md.*1.2.*Partial review/)
  assert.match(text, /Avoid duplicate charges/)
  assert.doesNotMatch(text, /Supply exactly one|Expected evidence —|Final delivery requested/)
  assert.deepEqual((p.records[0] as { tasks: string[] }).tasks, ['1.2'])
})

test('a large specification yields one grounded behavior check and no catalog of unrelated rules', async () => {
  const unrelated = Array.from(
    { length: 633 },
    (_, i) => '#### Scenario: Existing rule ' + i + '\nKeep this behavior',
  ).join('\n')
  const path = 'openspec/specs/checkout/spec.md'
  const baseline = new Map(documents)
  baseline.set(path, '## Requirements\n### Requirement: Checkout\nSHALL retain keys\n' + unrelated)
  const candidate = new Map(baseline)
  const added = '#### Scenario: Lost receipt\nRetry without a second debit'
  candidate.set(path, baseline.get(path) + '\n#### Scenario: Happy path\nThe payment completes.\n' + added)
  const valid = {
    task: '1.2',
    scenario: 'Lost receipt',
    question: 'Can a retry charge the customer twice?',
    observation: 'The test retries only before the bank accepts payment.',
    check: 'Disconnect after payment and retry the same purchase.',
    anchor: '0:head:41',
    outcome: 'uncertain',
  }
  for (const override of [
    {},
    { task: '1.3' },
    { scenario: 'Existing rule 9' },
    { question: 'Does the test exercise the scenario?' },
    { question: 'Could I ask about the change?' },
    { observation: "The test clicks 'Submit another payment' twice." },
    { anchor: '0:head:77' },
    { observation: 'The retry test only checks the.' },
    { observation: 'The test covers one payment,e.' },
    { check: 'The tests check the payment screen.' },
    { check: 'Read PRIVATE-CANARY-991.' },
  ]) {
    const p = pilot()
    p.policy.local = { host: 'agent', model: 'test', contextBytes: 32000, timeoutMs: 1000 }
    let reads = 0
    p.services.github.documents = async () => ({ files: reads++ ? candidate : baseline, gaps: [] })
    let prompt = '',
      schema = ''
    p.services.generate = async (_, input) => {
      if (JSON.parse(input.prompt).stage) return {}
      prompt = input.prompt
      schema = JSON.stringify(input.jsonSchema)
      return { ...valid, ...override }
    }
    await p.run()
    const { inputs, patches } = JSON.parse(prompt)
    assert.deepEqual(inputs.scenarioChanges, [{ added: [added], removed: [] }])
    assert.deepEqual(inputs.criteria, [])
    assert.deepEqual(
      patches.map((p: { file: number }) => p.file),
      [0],
    )
    assert.deepEqual(JSON.parse(schema).properties.anchor.enum, ['0:head:41'])
    assert.ok(p.records[0].evidence.length >= 633)
    const text = p.publications[0].text
    assert.ok(text.length <= 2000)
    assert.match(text, /Full diff.*Incomplete analysis/)
    assert.doesNotMatch(text, /Existing rule|Deferred tasks|PRIVATE-CANARY|\/100|Existing guarantee changed/)
    if (Object.keys(override).length) {
      assert.doesNotMatch(text, /Can a retry|#L77|no high-impact issues/)
      assert.equal(p.records[0].examined, 0)
    } else {
      assert.ok(
        text.includes(valid.question) && text.includes(valid.observation) && text.includes(valid.check),
      )
      assert.match(text, /Writer.ts#L41/)
      assert.equal(p.records[0].examined, 1)
      assert.deepEqual(p.records[0].groups, [])
      assert.doesNotMatch(JSON.stringify(p.records), /Can a retry|The test retries/)
    }
  }
})

test('very long paths and many serious findings cannot crowd out the primary risk or full diff', async () => {
  const p = pilot()
  const files = p.services.github.files
  p.services.github.files = async (...args) => {
    const diff = await files(...args)
    diff.files[0].path = 'src/payments/' + 'deep/'.repeat(400) + 'Writer.ts'
    return diff
  }
  p.services.generate = async () => ({
    groups: Array.from({ length: 24 }, () => ({
      severity: 'high',
      observation: 'The operation key changes on retry.',
      impact: 'Customers can pay twice.',
      inspect: 'Drop the connection after payment.',
      anchors: ['0:head:41'],
    })),
  })
  await p.run()
  const text = p.publications[0].text
  assert.ok(text.length <= 2000)
  assert.match(text, /Customers can pay twice[\s\S]*Drop the connection[\s\S]*Full diff.*Incomplete analysis/)
  assert.equal(p.records[0].groups.length, 24)
  assert.equal(p.records[0].truncated, true)
  assert.ok(text.endsWith('</details>'))
})

function oversizedPilot() {
  const p = pilot()
  p.live.total = 4
  p.services.github.files = async () => ({
    base: 'b',
    gaps: [],
    files: ['src/payments/Writer.ts', 'checkout.css', 'tests/Writer.test.ts', 'docs/retry.md'].map(
      (path) => ({
        path,
        status: 'modified',
        previous: undefined,
        changes: 1,
        patch: '@@ -0,0 +41 @@\n+' + 'x'.repeat(9800),
      }),
    ),
  })
  return p
}

test('multiple passes renew the same lease and publish exactly one reconciled assessment', async () => {
  const p = oversizedPilot()
  const stages: (import('../core/passes.ts').Progress | undefined)[] = []
  const leases: (string | undefined)[] = []
  const final = p.services.generate
  p.services.generate = async (local, input) => {
    const { stage, patches } = JSON.parse(input.prompt)
    stages.push(p.job().lease?.progress)
    leases.push(p.job().lease?.token)
    if (stage === 'Comparing results') return final(local, input)
    if (stage === 'Business logic')
      return {
        recap: 'Customers can retry a payment.',
        why: 'A new key can create a second charge.',
        reason: 'When the bank responds, the payment succeeds.',
        met: ['correctness', 'edgeCases', 'regressions'],
        deductions: [
          {
            criterion: 'integrity',
            anchor: '0:head:41',
            impact: 'A lost response can cause duplicate charges.',
            fix: 'Keep the original payment key.',
          },
        ],
        anchor: '0:head:41',
      }
    if (stage === 'Proposal match')
      return {
        reference: '1.2',
        anchor: '0:head:41',
        met: ['objective', 'tasks', 'scope'],
        deductions: [],
        reason: 'Customers can retry a payment.',
      }
    return {
      fact: 'The test simulates a timeout.',
      consequence: 'The charge may be repeated.',
      outcome: 'uncertain',
      anchor: patches[0].file + ':head:41',
    }
  }
  await p.run()
  assert.deepEqual(
    stages,
    [
      'Implementation',
      'User experience',
      'Tests',
      'Supporting changes',
      'Comparing results',
      'Business logic',
      'Business logic',
      'Proposal match',
    ].map((stage, i) => ({ stage, current: i >= 6 ? i : i + 1, total: 7 })),
  )
  assert.equal(new Set(leases).size, 1)
  assert.equal(p.job().lease, undefined)
  assert.equal(p.publications.length, 1)
  assert.match(p.publications[0].text, /duplicate charges/)
  assert.equal(p.records.length, 1)
  assert.equal(p.records[0].examined, 4)
  assert.doesNotMatch(JSON.stringify([p.records, p.job()]), /simulates a timeout|Writer.ts|xxxxx/)
})

test('stale or unauthorized work stops between passes and retains no analysis', async () => {
  for (const changed of ['revision', 'permission', 'generation', 'expired']) {
    const p = oversizedPilot()
    let calls = 0
    p.services.generate = async () => {
      calls++
      if (changed === 'revision') p.live.head = 'new'
      if (changed === 'permission') p.services.github.authorized = async () => false
      if (changed === 'generation') p.job().generation++
      const lease = p.job().lease
      if (changed === 'expired' && lease) lease.until = 0
      return {
        fact: 'The bank accepts the request.',
        consequence: 'Retries may charge the customer twice.',
        outcome: 'harm',
        anchor: '0:head:41',
      }
    }
    await p.run()
    assert.equal(calls, 1, changed)
    assert.equal(p.records.length, 0)
    assert.ok(p.publications.every((r) => r.text === refresh))
  }
})

function repeatedReview() {
  const p = pilot()
  p.services.assessments = assessmentCache()
  const requests: string[] = []
  p.services.generate = async (_, input) => {
    const { stage } = JSON.parse(input.prompt)
    requests.push(stage ?? 'review')
    const anchor = '0:head:41'
    if (stage === 'Business logic')
      return {
        anchor,
        recap: 'Customers can now retry payments.',
        why: 'A stable key prevents duplicate charges.',
        reason: 'After a timeout, retries preserve the key.',
        met: ['correctness', 'integrity'],
        deductions: [],
      }
    if (stage === 'Proposal match')
      return {
        anchor,
        reference: '1.2',
        reason: 'The retry preserves the original payment key.',
        met: ['tasks'],
        deductions: [],
      }
    return { overview: { anchor, text: 'Customers can safely retry payments.' }, groups: [] }
  }
  let id = 0
  async function review() {
    await p.send({ ...p.payload, comment: { ...p.payload.comment, id: ++id } })
    await work(p.services, p.job().key)
  }
  return { ...p, review, requests }
}

test('ten identical authorized requests reuse only validated results and recheck publication access', async () => {
  const p = repeatedReview()
  let verified = 0
  p.services.beforePublish = async () => {
    verified++
  }
  for (let i = 0; i < 10; i++) await p.review()
  assert.equal(verified, 10)
  assert.equal(p.records.length, 10)
  assert.equal(p.records[0].score?.possible, 34)
  assert.deepEqual(p.requests, ['review', 'Business logic', 'Proposal match'])
  assert.equal(new Set(p.publications.map((x) => x.text)).size, 1)
  assert.equal(p.records[9].requestBytes, 0)
  assert.equal(p.records[9].route, 'cache')
  assert.doesNotMatch(JSON.stringify([p.records, p.job()]), /PRIVATE-CANARY|A stable key/)
  p.services.beforePublish = async () => {
    p.services.github.authorized = async () => false
  }
  await p.review()
  assert.equal(p.publications.at(-1)?.text, refresh)
  assert.equal(p.records.length, 10)
})

test('reuse is isolated by revision, policy, evidence, scope, documents and diff', async () => {
  const p = repeatedReview()
  await p.review()
  const changes = [
    () => {
      p.live.head = 'new'
    },
    () => {
      p.live.target = 'new'
    },
    () => {
      p.live.body = body.replace('1.1, 1.2', '1.2')
    },
    () => {
      if (p.policy.local) p.policy.local.model = 'another'
    },
    () => {
      p.services.github.runs = async () => {
        throw Error('offline')
      }
    },
    () => {
      p.services.github.documents = async () => ({
        files: new Map(documents).set(root + 'proposal.md', '## Why\nSafer retries.'),
        gaps: [],
      })
    },
    () => {
      const files = p.services.github.files
      p.services.github.files = async (...args) => ({ ...(await files(...args)), base: 'changed' })
    },
  ]
  for (const change of changes) {
    const count = p.requests.length
    change()
    await p.review()
    assert.ok(p.requests.length > count)
  }
})

test('a failed category runs again without invalidating the other assessments', async () => {
  const p = repeatedReview()
  const generate = p.services.generate
  p.services.generate = async (local, input) =>
    JSON.parse(input.prompt).stage === 'Business logic' ? {} : generate(local, input)
  await p.review()
  assert.equal(p.records[0].score?.values.reliability, null)
  p.requests.length = 0
  p.services.generate = generate
  await p.review()
  assert.deepEqual(p.requests, ['Business logic'])
  assert.equal(p.records[1].score?.values.reliability, 100)
})

test('assessments expire without renewal and are evicted in insertion order', () => {
  const cache = assessmentCache()
  const value = { observations: { groups: [], examined: [0], bytes: 1, elapsed: 1, gaps: [] } }
  cache.save('one', value, 0)
  const copy = cache.read('one', 10)
  copy.observations?.examined.push(8)
  assert.deepEqual(cache.read('one', 11), value)
  cache.save('one', value, 100)
  assert.deepEqual(cache.read('one', 3600000), {})
  for (let i = 0; i < 65; i++) cache.save(String(i), value, 4000000)
  assert.deepEqual(cache.read('0', 4000001), {})
  assert.deepEqual(cache.read('1', 4000001), value)
})

test('the worker loads one introduced change, scores only checked tasks and keeps the checklist private', async () => {
  for (const reference of [true, false]) {
    const p = repeatedReview()
    p.live.body = reference ? 'Implements the proposal `openspec/changes/safe-payment-retries`.' : ''
    const tasks = Array.from({ length: 12 }, (_, i) => '1.' + (i + 1))
    const text = tasks
      .map((id) => '- [x] ' + id + ' Private task canary')
      .concat('- [ ] 2.1 Archive after release')
      .join('\n')
    const head = new Map(documents).set(root + 'tasks.md', text)
    const files = p.services.github.files
    p.live.total = 3
    p.services.github.files = async (...args) => {
      const diff = await files(...args)
      for (const path of [root + 'tasks.md', root + 'proposal.md']) {
        const lines = head.get(path)!.split('\n')
        diff.files.push({
          path,
          previous: undefined,
          status: 'added',
          changes: lines.length,
          patch: '@@ -0,0 +1,' + lines.length + ' @@\n' + lines.map((l) => '+' + l).join('\n'),
        })
      }
      return diff
    }
    p.services.github.tree = async (sha) => ({ blobs: new Map([[root + 'tasks.md', sha]]), gaps: [] })
    p.services.github.documents = async (blobs, selected) => {
      assert.equal(selected, root)
      return { files: blobs.get(root + 'tasks.md') === p.live.head ? head : new Map(), gaps: [] }
    }
    const generate = p.services.generate
    let received: string[] = []
    p.services.generate = async (local, input) => {
      const request = JSON.parse(input.prompt)
      if (request.stage === 'Proposal match') received = request.brief.tasks.map(([id]: string[]) => id)
      return generate(local, input)
    }
    await p.review()
    assert.deepEqual(received, tasks)
    assert.deepEqual(p.records[0].tasks, tasks)
    assert.equal(p.records[0].score?.parts?.delivery.earned, 12)
    const report = p.publications[0].text
    assert.match(report, reference ? /PR description.*tasks.md/ : /New proposal.*tasks.md/)
    assert.match(report, /12 tasks.*Partial review/)
    assert.doesNotMatch(
      JSON.stringify([p.records, p.job(), report]),
      /Private task canary|Archive after release|Supply exactly one Proposal/,
    )
    assert.ok(report.length <= 2000)
  }
})

test('incomplete document reads never convert a mention into a verified task claim', async () => {
  const p = repeatedReview()
  p.live.body = 'Implements the proposal `openspec/changes/safe-payment-retries`.'
  p.services.github.documents = async () => ({ files: documents, gaps: ['Unavailable document'] })
  await p.review()
  assert.deepEqual(p.requests, ['review', 'Business logic'])
  assert.deepEqual(p.records[0].tasks, [])
  assert.equal(p.records[0].score?.possible, 22)
  assert.equal(p.records[0].score?.values.delivery, null)
  assert.match(p.publications[0].text, /Unrated.*Proposal match/)
})
