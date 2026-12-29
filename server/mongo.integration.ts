import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import example from '../examples/observe.json' with { type: 'json' }
import { parsePolicy } from '../core/policy.ts'
import { compareFocus } from '../verification/compare-focus.ts'
import { claim, checkpoint, jobKey, type Job } from './services/jobs.ts'

const port = Number(process.argv[2])
assert.ok(Number.isInteger(port) && port > 1024 && port < 65536)
Object.assign(process.env, {
  DB_ENGINE: 'mongodb',
  DB_URI: `mongodb://127.0.0.1:${port}/irf_test_${randomUUID()}`,
  PORT: '0',
  JWT_SECRET: randomUUID(),
  INITIAL_ADMIN_PASS: randomUUID(),
  INITIAL_ADMIN_USER: 'test',
  MODELDIR: 'models',
})
const { Yappio } = await import('yappio')
const { jobRepository } = await import('./repositories/jobs.ts')
const app = new Yappio()
await app.start()
const { default: reviews } = await import('./models/review.model.ts')
const { default: records } = await import('./models/history.model.ts')
for (const collection of [reviews, records]) {
  const indexes = await collection.model.collection.indexes()
  assert.ok(
    indexes.some((i) => i.key.key === 1 && i.unique),
    collection.name,
  )
  assert.ok(
    indexes.some((i) => i.key.expires === 1 && i.expireAfterSeconds === 0),
    collection.name,
  )
}
const policy = parsePolicy(example)
const jobs = jobRepository(policy)
const key = jobKey(policy, 42)
const job: Job = {
  key,
  pr: 42,
  generation: 1,
  revision: 'test',
  state: 'queued',
  due: 0,
  attempt: 0,
  requestedAt: Date.now(),
  deliveries: [],
}
const inserted = await Promise.all([jobs.save(null, job), jobs.save(null, job)])
assert.equal(inserted.filter(Boolean).length, 1)
assert.equal(await jobs.next(1), key)
assert.equal(await jobRepository({ ...policy, repositoryId: policy.repositoryId + 1 }).next(1), undefined)
const stored = await reviews.findOne({ key })
assert.equal(stored?.expires.getTime(), job.requestedAt + policy.retentionDays * 86400000)
const claimed = await Promise.all([claim(jobs, key), claim(jobs, key)])
assert.equal(claimed.filter(Boolean).length, 1)
assert.equal(await jobs.next(Date.now()), undefined)
const worker = claimed.find((job) => job !== null)
assert.ok(worker)
const progress = { stage: 'Tests', current: 3, total: 5 } as const
await checkpoint(jobs, worker, progress)
const restarted = jobRepository(policy)
assert.deepEqual((await restarted.get(key))?.lease?.progress, progress)
assert.equal(await restarted.next(Date.now()), undefined)
const { onboarding } = await import('./services/onboarding.ts')
const { defaults } = await import('./services/account.ts')
const { view } = await import('./repositories/administration.ts')
const setup = onboarding({
  load: () => ({
    version: 2,
    enabled: true,
    webhookConfigured: true,
    url: 'https://example.org/webhook',
    slug: 'irf',
    owner: 'example',
    key: { appId: policy.appId, privateKey: 'synthetic' },
    secret: 'synthetic',
    account: {
      login: 'example',
      installationId: policy.installationId,
      accountId: 1,
      suspended: false,
      grant: 'selected',
      botId: policy.botId,
      operator: 'user',
      operatorId: policy.operatorId,
      defaults,
      synced: 1,
      repositories: [
        {
          id: policy.repositoryId,
          name: policy.repository,
          enabled: true,
          access: 'available',
          overrides: {},
          updated: null,
        },
      ],
    },
  }),
  save() {
    throw Error('Read-only test')
  },
})
const dashboard = () => view(setup, { action: 'view', page: 'Dashboard' })
const active = await dashboard()
assert.ok('active' in active)
assert.deepEqual(active.active?.progress, progress)
const pending = await view(setup, { action: 'view', page: 'Reviews', filter: 'pending' })
assert.ok('items' in pending && pending.items?.length && 'progress' in pending.items[0])
assert.deepEqual(pending.items[0].progress, progress)
assert.doesNotMatch(JSON.stringify([active, pending]), /synthetic|lease|token|deliveries/)
const afterExpiry = Date.now() + 310000
assert.equal(await restarted.next(afterExpiry), key)
assert.equal((await claim(restarted, key, afterExpiry))?.attempt, 2)
assert.equal((await restarted.get(key))?.lease?.progress, undefined)
assert.equal(await checkpoint(jobs, worker, progress), null)
const reclaimed = await dashboard()
assert.ok('active' in reclaimed && reclaimed.active === undefined)
const { history } = await import('./services/history.ts')
const { compose } = await import('../core/report.ts')
const { resolve } = await import('../core/specification.ts')
const { inventory } = await import('../core/inventory.ts')
const review = {
  pr: 42,
  head: 'a'.repeat(40),
  target: 'b'.repeat(40),
  base: 'c'.repeat(40),
  repository: policy.repository,
  intent: resolve('', new Map(), new Map(), policy),
  inventory: inventory(
    [{ path: 'private-path.ts', changes: 1, patch: '@@ -0,0 +1 @@\n+PRIVATE-CANARY-991', status: 'added' }],
    1,
    policy,
  ),
  analysis: { groups: [], examined: [], bytes: 0, elapsed: 0, gaps: ['Local endpoint unavailable'] },
  evidence: [],
  gaps: [],
}
const facts = history(job, review, compose(review), policy, 123, job.requestedAt)
await jobs.record(facts)
await jobs.record({ ...facts, created: facts.created + 1000, commentId: 456 })
const rows = await records.model.find().lean()
assert.equal(rows.length, 1)
assert.equal(rows[0].facts.commentId, facts.commentId)
assert.doesNotMatch(JSON.stringify(rows), /PRIVATE-CANARY|private-path/)
const assessment = {
  repository: policy.repositoryId,
  pr: review.pr,
  head: review.head,
  target: review.target,
  base: review.base,
  labels: [{ path: 'private-path.ts', side: 'head', start: 1, end: 1 }],
}
assert.deepEqual(compareFocus(assessment, rows[0].facts).bypassOnly, [1])
assert.equal(rows[0].expires.getTime(), facts.created + policy.retentionDays * 86400000)
const scored = {
  ...facts,
  key: 'trial',
  scoreBasis: 'compatible',
  score: {
    total: 85,
    values: { delivery: 100, engineering: 75, reliability: 75, tests: 75 },
    serious: false,
    limited: false,
    passed: 3,
    failed: 1,
  },
}
await jobs.record(scored)
assert.equal(await restarted.previous(42, 'later', 'compatible'), 85)
assert.equal(await restarted.previous(42, facts.head, 'compatible'), undefined)
assert.equal(await restarted.previous(42, 'later', 'other'), undefined)
assert.equal(await restarted.previous(43, 'later', 'compatible'), undefined)
for (const other of [
  { repositoryId: policy.repositoryId + 1 },
  { installationId: policy.installationId + 1 },
])
  assert.equal(await jobRepository({ ...policy, ...other }).previous(42, 'later', 'compatible'), undefined)
await jobs.record({ ...scored, key: 'expired', scoreBasis: 'expired', created: 1 })
assert.equal(await restarted.previous(42, 'later', 'expired'), undefined)
console.log('Yappio startup indexes, job isolation, leases, replay, history and retention passed')
process.exit(0)
