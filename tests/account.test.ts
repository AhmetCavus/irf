import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { mkdtempSync, writeFileSync, rmSync, readFileSync, statSync, copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parsePolicy } from '../core/policy.ts'
import { setupStore } from '../server/repositories/setup-store.ts'
import { migrate } from '../server/services/migration.ts'
import { githubSetup } from '../server/repositories/github-app.ts'
import { policyFor, defaults, reconcile, type Account } from '../server/services/account.ts'

const target = { accountId: 7, login: 'acme', installationId: 5, grant: 'all' as const, suspended: false }
const ids = { appId: 1, operatorId: 2, botId: 3, repositoryId: 4, installationId: 5, repository: 'acme/demo' }
const policy = parsePolicy({
  ...ids,
  mode: 'observe',
  protectedPrefixes: ['auth/'],
  retentionDays: 12,
  local: { host: 'ollama', model: 'local', port: 11434 },
  bindings: [],
})
const old = {
  key: { appId: 1, privateKey: 'synthetic' },
  secret: 'example',
  owner: 'user',
  slug: 'test',
  url: 'https://test.example/webhook',
  enabled: true,
  selection: { operator: 'user', policy },
}
const github = {
  ...githubSetup,
  async accounts() {
    return [target]
  },
  async resolve() {
    return ids
  },
}

function files(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'irf-migration-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return {
    store: setupStore(dir),
    path: join(dir, 'connection.json'),
    backup: join(dir, 'connection.v1.json'),
  }
}
test('legacy migration preserves explicit settings, enabled and paused intent and allows rollback', async (t) => {
  const { store, path, backup } = files(t)
  for (const enabled of [true, false]) {
    const legacy = { ...old, enabled }
    writeFileSync(path, JSON.stringify(legacy), { mode: 0o600 })
    const converted = await migrate(legacy, github)
    assert.equal(converted.enabled, enabled)
    assert.ok(converted.account)
    assert.deepEqual(policyFor(1, converted.account, converted.account.repositories[0]), policy)
    if (enabled) {
      store.save(converted, true)
      assert.deepEqual(store.load(), converted)
      assert.equal(statSync(backup).mode & 0o777, 0o600)
      copyFileSync(backup, path)
      assert.deepEqual(store.load(), legacy)
    }
  }
  const pending = await migrate({ ...old, enabled: false, selection: undefined }, github)
  assert.equal(pending.account, undefined)
  assert.equal(pending.enabled, false)
})
test('unverified legacy access or invalid data never rewrites the original', async (t) => {
  const { path, store } = files(t)
  writeFileSync(path, JSON.stringify(old), { mode: 0o600 })
  await assert.rejects(
    migrate(old, {
      ...github,
      async accounts() {
        return []
      },
    }),
  )
  await assert.rejects(
    migrate(old, {
      ...github,
      async resolve() {
        return { ...ids, operatorId: 99 }
      },
    }),
  )
  assert.equal(readFileSync(path, 'utf8'), JSON.stringify(old))
  writeFileSync(path, '{}')
  assert.throws(() => store.load())
})
const account: Account = {
  ...target,
  operator: 'user',
  operatorId: 2,
  botId: 3,
  synced: null,
  defaults,
  repositories: [],
}
const repo = { id: 4, name: 'acme/demo', updated: null, archived: false }
test('reconciliation keeps overrides, disables additions and never silently re-enables revoked or renamed entries', () => {
  const initial = reconcile(account, [repo], 1)
  assert.equal(initial.repositories[0].enabled, false)
  initial.repositories[0].enabled = true
  initial.repositories[0].overrides.retentionDays = 60
  const more = reconcile(initial, [repo, { ...repo, id: 8, name: 'acme/two' }], 2)
  assert.deepEqual(
    more.repositories.map((r) => r.enabled),
    [true, false],
  )
  for (const snapshot of [[], [{ ...repo, archived: true }], [{ ...repo, name: 'acme/new' }]]) {
    const changed = reconcile(initial, snapshot, 3)
    assert.equal(changed.repositories[0].enabled, false)
    const back = reconcile(changed, [repo], 4).repositories[0]
    assert.equal(back.enabled, false)
    assert.equal(back.overrides.retentionDays, 60)
  }
})

test('activity strips private fields, rejects arbitrary outcomes and limits expiry and pagination', async () => {
  const { retained, viewRequest } = await import('../server/services/activity.ts')
  const event = {
    at: 3000,
    installation: 1,
    kind: 'delivery' as const,
    outcome: 'failed' as const,
    error: 'private-canary',
    source: 'private-canary',
  }
  const saved = retained(event, 7)
  assert.doesNotMatch(JSON.stringify(saved), /canary/)
  assert.equal(+saved.expires, 3000 + 7 * 86400000)
  assert.throws(() => retained({ ...event, stage: 'PRIVATE-CANARY' as never }, 1))
  assert.throws(() => retained({ ...event, issue: 'PRIVATE-CANARY' as never }, 1))
  assert.throws(() => retained({ ...event, httpStatus: 12345 }, 1))
  assert.throws(() => retained(event, 366))
  assert.throws(() => retained({ ...event, outcome: 'secret' as never }, 1))
  assert.throws(() => viewRequest.parse({ action: 'view', page: 'Reviews', offset: -1 }))
  assert.throws(() => viewRequest.parse({ action: 'view', page: 'Activity', installation: 45 }))
})

test('startup migration retries without rewriting an unverified hook and binds the prior selection only', async (t) => {
  const { onboarding } = await import('../server/services/onboarding.ts')
  const { store, path, backup } = files(t)
  writeFileSync(path, JSON.stringify(old), { mode: 0o600 })
  const adapter = {
    ...github,
    async operator() {
      return { operator: 'user', operatorId: 2, botId: 3 }
    },
    async repositories() {
      return [repo, { ...repo, id: 8, name: 'acme/other' }]
    },
    async webhook() {
      throw Error('private-canary')
    },
  }
  const service = onboarding(store, undefined, adapter)
  await service.restore()
  assert.equal(service.active(), undefined)
  assert.equal(service.status().migrationPending, true)
  assert.doesNotMatch(JSON.stringify(service.status()), /canary/)
  assert.deepEqual(store.load(), old)
  await service.run({ action: 'status' }, 'admin', '')
  await onboarding(store, undefined, { ...adapter, async webhook() {} }).restore()
  const saved = store.load()
  assert.ok(saved && 'version' in saved)
  assert.deepEqual(
    saved.account?.repositories.map((entry) => entry.enabled),
    [true, false],
  )
  assert.equal(readFileSync(backup, 'utf8'), JSON.stringify(old))
})
