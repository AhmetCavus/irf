import test from 'node:test'
import assert from 'node:assert/strict'
import { reviewChanges, progress } from '../core/passes.ts'
import { reviewPull } from '../core/scorecard.ts'
import { compose } from '../core/report.ts'
import { inventory } from '../core/inventory.ts'
import { resolve } from '../core/specification.ts'
import { policy, body, documents } from './payment.ts'
import { checkpoint, claim } from '../server/services/jobs.ts'
import { fixture } from './fixture.ts'

const scope = resolve(body, documents, documents, policy)
const local = { host: 'agent' as const, model: 'test', contextBytes: 32000, timeoutMs: 1000 }
const proceed = async () => true
const note = {
  fact: 'Retries reuse the same payment key.',
  consequence: 'The bank can recognize a duplicate.',
  outcome: 'observed',
  anchor: '0:head:1',
}
const summary = {
  overview: { text: 'Retries now retain the original payment key.', anchor: note.anchor },
  groups: [],
}

function large() {
  const paths = [
    'writer.ts',
    'state.ts',
    'cart.css',
    'localization/en.json',
    'cart.spec.ts',
    'tests/fixture.json',
    'README.md',
    'openspec/tasks.md',
    'docs/help.md',
    'AGENTS.md',
  ]
  const files = paths.map((path) => ({
    path,
    status: 'added',
    changes: 1,
    patch: '@@ -0,0 +1 @@\n+' + 'x'.repeat(4000),
  }))
  return inventory(
    [...files, ...[0, 1, 2, 3].map((n) => ({ path: n + '.png', status: 'added', changes: 0 }))],
    14,
    policy,
  )
}

test('all ten text changes reach bounded local requests and four binary assets remain gaps', async () => {
  const inv = large()
  const submitted: number[] = []
  const requests: number[] = []
  const result = await reviewChanges(
    local,
    scope,
    inv,
    async (_, input) => {
      requests.push(Buffer.byteLength(JSON.stringify(input)))
      const { stage, inputs, patches, observations } = JSON.parse(input.prompt)
      assert.equal(inputs.tasks.length, 2)
      if (stage === 'Comparing results') {
        assert.equal(observations.length, 4)
        assert.equal(new Set(observations.map((n: { stage: string }) => n.stage)).size, 4)
        return summary
      }
      for (const p of patches) submitted.push(p.file)
      return { ...note, anchor: patches[0].file + ':head:1' }
    },
    proceed,
  )
  assert.deepEqual(submitted.toSorted(), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  assert.equal(requests.length, 5)
  assert.ok(requests.every((n) => n < local.contextBytes))
  assert.equal(
    result?.bytes,
    requests.reduce((a, b) => a + b),
  )
  assert.deepEqual(result?.examined, submitted)
  assert.equal(result?.overview?.text, summary.overview.text)
  assert.equal(inv.gaps.length, 4)
})

test('split patches preserve all changed text and count a file only after every piece succeeds', async () => {
  const lines = Array.from({ length: 40 }, (_, i) => '+' + i + '保'.repeat(500))
  const inv = inventory(
    [{ path: 'cart.ts', status: 'added', changes: 40, patch: '@@ -0,0 +1,40 @@\n' + lines.join('\n') }],
    1,
    policy,
  )
  for (const fail of [true, false]) {
    const seen: string[] = []
    let calls = 0
    const result = await reviewChanges(
      local,
      scope,
      inv,
      async (_, input) => {
        const { stage, patches } = JSON.parse(input.prompt)
        if (stage === 'Comparing results') return summary
        assert.ok(Buffer.byteLength(JSON.stringify(input)) <= local.contextBytes)
        calls++
        if (!(fail && calls === 3)) {
          for (const part of patches)
            seen.push(...part.patch.split('\n').filter((s: string) => s.startsWith('+')))
        }
        if (fail && (calls === 2 || calls === 3)) throw Error('private data')
        return { ...note, anchor: '0:' + patches[0].firstChange }
      },
      proceed,
    )
    assert.ok(calls > 1)
    assert.deepEqual(seen, lines)
    assert.deepEqual(result?.examined, fail ? [] : [0])
    assert.equal(result?.included, 1)
    assert.equal(result?.issue, fail ? 'Incomplete review passes' : undefined)
    assert.doesNotMatch(JSON.stringify(result), /private data|保/)
  }
})

test('a citation rejected in one pass cannot be reused in synthesis or look like a clean result', async () => {
  const inv = large()
  const result = await reviewChanges(
    local,
    scope,
    inv,
    async (_, input) => {
      const { stage, observations, patches } = JSON.parse(input.prompt)
      if (stage === 'Implementation') return { ...note, anchor: '2:head:1' }
      if (stage === 'Comparing results') {
        assert.equal(observations.length, 3)
        return summary
      }
      return { ...note, anchor: patches[0].file + ':head:1' }
    },
    proceed,
  )
  assert.ok(result)
  assert.equal(result.examined.length, 8)
  assert.equal(result.issue, 'Cross-file assessment unavailable')
  const report = compose({
    repository: policy.repository,
    pr: 1,
    head: 'h',
    base: 'b',
    target: 't',
    inventory: inv,
    intent: scope,
    analysis: result,
    evidence: [],
    gaps: [],
  })
  assert.equal(report.score, undefined)
  assert.doesNotMatch(report.body, /no high-impact|#L1|original payment key/)
  assert.match(report.body, /could not verify the combined result/)
})

test('only the current lease can renew and progress excludes arbitrary text', async () => {
  const f = fixture()
  await f.send()
  f.job().due = 0
  const active = await claim(f.jobs, f.job().key, Date.now() - 280000)
  assert.ok(active?.lease)
  const value = progress.parse({ current: 1, total: 3, stage: 'Tests' })
  assert.equal(progress.safeParse({ ...value, raw: 'private' }).success, false)
  assert.equal(progress.safeParse({ ...value, current: 4 }).success, false)
  const renewed = await checkpoint(f.jobs, active, value)
  assert.ok(renewed?.lease && renewed.lease.until > active.lease.until)
  assert.equal(await checkpoint(f.jobs, { ...active, generation: 99 }, value), null)
})

test('the work bound leaves excess files visibly incomplete without discarding earlier observations', async () => {
  const inv = inventory(
    Array.from({ length: 34 }, (_, i) => ({
      path: i + '.ts',
      status: 'added',
      changes: 1,
      patch: '@@ -0,0 +1 @@\n+' + 'x'.repeat(17500),
    })),
    34,
    policy,
  )
  const calls: number[] = []
  const result = await reviewChanges(
    local,
    scope,
    inv,
    async (_, input) => {
      const { stage, patches } = JSON.parse(input.prompt)
      calls.push(Buffer.byteLength(JSON.stringify(input)))
      if (stage === 'Comparing results') return summary
      return { ...note, anchor: patches[0].file + ':head:1' }
    },
    proceed,
  )
  assert.equal(calls.length, 33)
  assert.ok(calls.every((n) => n < local.contextBytes))
  assert.equal(result?.examined.length, 32)
  assert.equal(result?.included, 32)
  assert.equal(result?.issue, 'Incomplete review passes')
  assert.equal(result?.overview?.text, summary.overview.text)
})

test('a failed synthesis keeps honest coverage and cannot present an all-clear', async () => {
  const inv = large()
  const result = await reviewChanges(
    local,
    scope,
    inv,
    async (_, input) => {
      const { stage, patches } = JSON.parse(input.prompt)
      if (stage === 'Comparing results') throw Error('private response')
      return { ...note, anchor: patches[0].file + ':head:1' }
    },
    proceed,
  )
  assert.ok(result)
  const report = compose({
    repository: policy.repository,
    pr: 1,
    head: 'h',
    base: 'b',
    target: 't',
    inventory: inv,
    intent: scope,
    analysis: result,
    evidence: [],
    gaps: [],
  })
  assert.equal(report.score, undefined)
  assert.doesNotMatch(report.body, /no high-impact|private response/)
  assert.match(report.body, /10 of 10 available text patches across 14 files/)
  assert.match(report.body, /could not verify the combined result/)
})

test('pass citations favor behavior but still support deletion-only and import-only changes', async () => {
  const inv = inventory(
    [
      {
        path: 'cart.ts',
        status: 'modified',
        changes: 5,
        patch: '@@ -1,2 +1,3 @@\n-import old\n+import replacement\n-old()\n+save()\n+}',
      },
      { path: 'imports.ts', status: 'added', changes: 1, patch: '@@ -0,0 +1 @@\n+import something' },
      { path: 'old.ts', status: 'removed', changes: 1, patch: '@@ -41 +0,0 @@\n-removed()' },
      { path: 'cart.css', status: 'added', changes: 1, patch: '@@ -0,0 +1 @@\n+' + 'x'.repeat(31000) },
    ],
    4,
    policy,
  )
  let choices: string[] = []
  await reviewChanges(
    local,
    scope,
    inv,
    async (_, input) => {
      const { stage, patches } = JSON.parse(input.prompt)
      if (stage === 'Implementation') choices = patches.flatMap((p: { cite: string[] }) => p.cite)
      if (stage === 'Comparing results')
        return { ...summary, overview: { ...summary.overview, anchor: '0:head:2' } }
      return { ...note, anchor: patches[0].cite[0] }
    },
    proceed,
  )
  assert.deepEqual(choices, ['0:head:2', '1:head:1', '2:base:41'])
})

test('comparison sees caller, callee and tests together and retries invalid responses with fresh checkpoints', async () => {
  const inv = large()
  const checkpoints: number[] = []
  const calls: string[] = []
  const comparisonFiles: number[][] = []
  let sent = 0
  const result = await reviewChanges(
    local,
    scope,
    inv,
    async (_, input) => {
      const { stage, patches } = JSON.parse(input.prompt)
      const first = !calls.includes(stage)
      calls.push(stage)
      sent += Buffer.byteLength(JSON.stringify(input))
      if (stage === 'Comparing results') {
        comparisonFiles.push(patches.map((p: { file: number }) => p.file))
        if (first) return { private: 'PRIVATE-RESPONSE' }
        return summary
      }
      if (stage === 'Implementation' && first) return { private: 'PRIVATE-RESPONSE' }
      return { ...note, anchor: patches[0].file + ':head:1' }
    },
    async (step) => {
      checkpoints.push(step.current)
      return true
    },
  )
  assert.deepEqual(checkpoints, [1, 1, 2, 3, 4, 5, 5])
  assert.equal(calls.length, 7)
  assert.deepEqual(
    comparisonFiles.map((files) => files.slice(0, 4)),
    [
      [0, 1, 4, 5],
      [0, 1, 4, 5],
    ],
  )
  assert.equal(result?.bytes, sent)
  assert.equal(result?.examined.length, 10)
  assert.equal(result?.overview?.text, summary.overview.text)
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE-RESPONSE/)
})

test('two failed implementation files recover separately or yield a transparent eight of ten score', async () => {
  for (const recover of [true, false]) {
    const inv = large()
    const progressLog: number[] = []
    const calls: number[][] = []
    const analysis = await reviewPull(
      local,
      scope,
      inv,
      async (_, input) => {
        assert.ok(Buffer.byteLength(JSON.stringify(input)) <= local.contextBytes)
        const { stage, patches, observations } = JSON.parse(input.prompt)
        const ids = patches.map((p: { file: number }) => p.file)
        if (stage === 'Implementation') {
          calls.push(ids)
          if (ids.length === 2 || !recover) return { ...note, anchor: '9:head:71' }
        }
        if (stage === 'Comparing results') {
          assert.equal(observations.length, recover ? 5 : 3)
          return { ...summary, overview: { ...summary.overview, anchor: '4:head:1' } }
        }
        if (stage === 'Business logic') {
          assert.deepEqual(ids, [0, 1])
          return {
            recap: 'Customers can now retry payments.',
            why: 'A stable key prevents duplicate charges.',
            reason: 'After a timeout, retries send the same payment key.',
            anchor: '0:head:1',
            met: ['correctness', 'integrity', 'edgeCases', 'regressions'],
            deductions: [],
          }
        }
        if (stage === 'Proposal match')
          return {
            reference: '1.2',
            reason: 'The change retains the original payment key.',
            anchor: '0:head:1',
            met: ['objective', 'tasks', 'requirements', 'scope'],
            deductions: [],
          }
        if (stage === 'Architecture match')
          return {
            reference: '1',
            reason: 'The change keeps the writer separate from the view.',
            anchor: '0:head:1',
            met: ['boundaries', 'dependencies', 'consistency', 'maintainability'],
            deductions: [],
          }
        return { ...note, anchor: patches[0].cite[0] }
      },
      async (step) => {
        assert.ok(progress.safeParse(step).success)
        progressLog.push(step.current)
        return true
      },
      new Map([['docs/architecture.md', 'Payments use a single writer.']]),
    )
    assert.ok(analysis)
    assert.deepEqual(calls, recover ? [[0, 1], [0, 1], [0], [1]] : [[0, 1], [0, 1], [0], [0], [1], [1]])
    assert.equal(progressLog.at(-1), 10)
    assert.equal(analysis.examined.length, recover ? 10 : 8)
    const result = compose(
      {
        analysis,
        inventory: inv,
        intent: scope,
        evidence: [],
        gaps: [],
        repository: policy.repository,
        pr: 5,
        head: 'h',
        base: 'b',
        target: 't',
      },
      12,
    )
    assert.equal(result.score?.total, 100)
    assert.match(result.body, /Start here.*writer.ts:1/)
    if (!recover) {
      assert.match(result.body, /100 of 100 assessed points earned · 8\/14 files reviewed/)
      assert.match(result.body, /8 of 10 available text patches across 14 files/)
      assert.doesNotMatch(result.body, /Level up|→|9:head:71|Score withheld/)
      assert.equal(result.score?.previous, undefined)
    } else {
      assert.equal(result.score?.adjustment, undefined)
      assert.equal(analysis.gaps.length, 0)
    }
  }
})

test('recovery cannot start another request after authorization changes', async () => {
  let requests = 0
  const result = await reviewChanges(
    local,
    scope,
    large(),
    async () => {
      requests++
      throw Error('No output')
    },
    async (step) => step.current === 1,
  )
  assert.equal(requests, 2)
  assert.equal(result, null)
})
