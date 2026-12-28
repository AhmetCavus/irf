import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { chmodSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { githubSetup, SetupError } from '../server/repositories/github-app.ts'
import { setupStore } from '../server/repositories/setup-store.ts'
import { onboarding } from '../server/services/onboarding.ts'

const key = { appId: 10, privateKey: 'secret-canary' }
const url = 'https://reviews.example.org/webhook'
const origin = 'http://127.0.0.1:8101'
const connect = { action: 'import', key, url }
const request = {
  action: 'preview',
  repository: 'sample/app',
  repositoryId: 20,
  operator: 'human',
  retentionDays: 15,
  protectedPrefixes: ['core/'],
  scopePrefixes: [],
  model: '',
}
const ids = {
  appId: 10,
  repository: 'sample/app',
  repositoryId: 20,
  botId: 30,
  operatorId: 40,
  installationId: 50,
}

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'irf-connection-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = setupStore(dir)
  const calls: string[] = []
  const github = {
    async exchange() {
      calls.push('exchange')
      return { key, secret: 'hook-canary' }
    },
    async identify() {
      return { slug: 'example', owner: 'sample' }
    },
    async repositories() {
      return [{ name: ids.repository, id: ids.repositoryId }]
    },
    async resolve() {
      return ids
    },
    async webhook(_key: typeof key, _url: string, secret?: string) {
      calls.push(secret ? 'configure' : 'verify')
    },
  }
  let now = 0
  const runtime = {
    start() {
      calls.push('start')
    },
    async pause() {
      calls.push('pause')
    },
    lastDelivery: () => undefined,
  }
  const restart = () => onboarding(store, runtime, github, () => now)
  const service = restart()
  const run = (data: unknown, admin = 'one') => service.run(data, admin, origin)
  async function preview() {
    const result = await run(request)
    assert.ok('confirmation' in result && result.selection)
    assert.equal(result.selection.policy.local, null)
    assert.deepEqual(result.selection.policy.protectedPrefixes, ['core/'])
    return { action: 'enable', confirmation: result.confirmation }
  }
  return {
    dir,
    store,
    github,
    calls,
    run,
    preview,
    restart,
    expire() {
      now += 3600000
    },
  }
}

test('manifest state is bound to the admin, expires and cannot be replayed', async (t) => {
  const { run, expire, calls } = fixture(t)
  const register = async () => {
    const result = await run({ action: 'register', url })
    assert.ok('manifest' in result && result.manifest)
    assert.equal(result.manifest.redirect_url, origin + '/github-return.html')
    assert.equal(result.manifest.hook_attributes.url, url)
    assert.equal(result.manifest.public, false)
    assert.deepEqual(result.manifest.default_events, ['issue_comment', 'pull_request'])
    assert.deepEqual(result.manifest.default_permissions, {
      contents: 'read',
      pull_requests: 'read',
      checks: 'read',
      actions: 'read',
      issues: 'write',
    })
    return { action: 'exchange', state: result.state, code: 'code-canary' }
  }
  const old = await register()
  await assert.rejects(run(old, 'two'), /expired/)
  await assert.rejects(run({ ...old, state: 'wrong' }), /expired/)
  expire()
  await assert.rejects(run(old), /expired/)
  const fresh = await register()
  assert.doesNotMatch(JSON.stringify(await run(fresh)), /canary/)
  await assert.rejects(run(fresh), /expired/)
  assert.deepEqual(calls, ['exchange'])
})

test('import validates the URL and credentials before storing anything', async (t) => {
  const { run, store, github } = fixture(t)
  for (const invalid of [
    'invalid',
    'http://test/webhook',
    'https://.example.org/webhook',
    url + '?query',
    url + '/',
  ]) {
    await assert.rejects(run({ ...connect, url: invalid }), /HTTPS/)
  }
  github.identify = async () => {
    throw new Error('secret-canary')
  }
  await assert.rejects(
    run(connect),
    (error) => error instanceof SetupError && !error.message.includes('canary'),
  )
  assert.equal(store.load(), undefined)
})

test('confirmed policy survives a restart and pauses without publishing credentials', async (t) => {
  const { run, store, calls, dir, preview, restart } = fixture(t)
  assert.doesNotMatch(JSON.stringify(await run(connect)), /secret-canary/)
  assert.deepEqual(await run({ action: 'discover' }), { repositories: [{ name: ids.repository, id: 20 }] })
  const enable = await preview()
  assert.deepEqual(calls, [])
  const status = await run(enable)
  assert.doesNotMatch(JSON.stringify(status), /secret-canary|privateKey|secret/)
  assert.equal(store.load()?.enabled, true)
  assert.equal(statSync(join(dir, 'connection.json')).mode & 0o777, 0o600)
  await assert.rejects(run(enable), /Pause/)
  const restored = restart()
  await restored.restore()
  await restored.restore()
  await restored.run({ action: 'pause' }, 'one', origin)
  await restart().restore()
  assert.equal(store.load()?.enabled, false)
  assert.deepEqual(calls, ['configure', 'start', 'verify', 'start', 'pause'])
  chmodSync(join(dir, 'connection.json'), 0o644)
  assert.throws(() => store.load(), /Unsafe/)
})

test('expired, stale and changed selections cannot start a worker', async (t) => {
  const { run, preview, expire, github, calls, restart, store } = fixture(t)
  await run(connect)
  const old = await preview()
  expire()
  await assert.rejects(run(old), /Preview/)
  await assert.rejects(run(await preview(), 'another'), /Preview/)
  const stale = await preview()
  github.resolve = async () => ({ ...ids, installationId: 99 })
  await assert.rejects(run(stale), /changed/)
  assert.deepEqual(calls, [])
  github.resolve = async () => ids
  await run(await preview())
  github.resolve = async () => ({ ...ids, operatorId: 41 })
  const restored = restart()
  await restored.restore()
  const status = await restored.run({ action: 'status' }, 'one', origin)
  assert.ok('running' in status && !status.running && status.problem.includes('changed'))
  await restored.run({ action: 'pause' }, 'one', origin)
  await assert.rejects(restored.run(request, 'one', origin), /changed/)
  assert.equal(store.load()?.selection?.policy.operatorId, 40)
  assert.deepEqual(calls, ['configure', 'start', 'pause'])
})

test('failed webhook configuration keeps reviews off and consumes the preview', async (t) => {
  const { run, preview, github, calls, store } = fixture(t)
  await run(connect)
  github.webhook = async () => {
    throw new Error('secret-canary')
  }
  const command = await preview()
  await assert.rejects(run(command), /connectivity/)
  await assert.rejects(run(command), /Preview/)
  assert.deepEqual(calls, [])
  assert.equal(store.load()?.enabled, false)
})

function syntheticKey() {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  return { appId: 10, privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString() }
}

test('Octokit sends the hook secret only to the fixed GitHub API endpoint', async (t) => {
  const destinations: string[] = []
  const bodies: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    destinations.push(init.method + ' ' + input)
    if (init.body) bodies.push(JSON.parse(String(init.body)))
    return Response.json({ url, content_type: 'json', insecure_ssl: '0', secret: '***' })
  })
  await githubSetup.webhook(syntheticKey(), url, 'test-hook')
  assert.deepEqual(destinations, [
    'PATCH https://api.github.com/app/hook/config',
    'GET https://api.github.com/app/hook/config',
  ])
  assert.deepEqual(bodies, [{ url, secret: 'test-hook', content_type: 'json', insecure_ssl: '0' }])
})

test('missing permission or subscription blocks GitHub verification', async (t) => {
  const credentials = syntheticKey()
  const app = {
    id: 10,
    slug: 'sample',
    events: ['pull_request'],
    permissions: { contents: 'read', pull_requests: 'read', issues: 'read', actions: 'read', checks: 'read' },
  }
  t.mock.method(globalThis, 'fetch', async () => Response.json(app))
  await assert.rejects(githubSetup.resolve(credentials, 'sample/app', 'human'), /issues write/)
  app.permissions.issues = 'write'
  await assert.rejects(githubSetup.resolve(credentials, 'sample/app', 'human'), /issue_comment/)
})

test('concurrent confirmation is rejected while GitHub is being rechecked', async (t) => {
  const { run, preview, github, calls } = fixture(t)
  await run(connect)
  const enable = await preview()
  const gate = Promise.withResolvers<typeof ids>()
  github.resolve = () => gate.promise
  const first = run(enable)
  await assert.rejects(run(enable), /in progress/)
  gate.resolve(ids)
  await first
  assert.deepEqual(calls, ['configure', 'start'])
})

test('repository and model settings are verified before activation', async (t) => {
  const { run, calls } = fixture(t)
  await run(connect)
  await assert.rejects(run({ ...request, repositoryId: 99 }), /changed/)
  await assert.rejects(run({ ...request, retentionDays: 366 }), /policy/)
  await assert.rejects(run({ ...request, model: 'https://external.example' }), /policy/)
  const preview = await run({ ...request, model: 'local-review' })
  assert.ok('selection' in preview && preview.selection)
  assert.equal(preview.selection.policy.local?.host, 'ollama')
  assert.deepEqual(calls, [])
})

test('GitHub discovery uses metadata and narrows review access to the selected repository', async (t) => {
  const credentials = syntheticKey()
  const grants: unknown[] = []
  const app = {
    id: 10,
    slug: 'example',
    events: ['pull_request', 'issue_comment'],
    permissions: {
      contents: 'read',
      pull_requests: 'read',
      issues: 'write',
      actions: 'read',
      checks: 'read',
    },
  }
  const install = { ...app, id: 50, app_id: 10, repository_selection: 'selected' }
  const repo = { id: 20, full_name: 'sample/app' }
  const access = { permission: 'write', user: { login: 'human', type: 'User', id: 40 } }
  const routes = new Map<string, unknown>([
    ['/app', app],
    ['/app/installations', [install, { ...install, id: 51, suspended_at: 'yesterday' }]],
    ['/app/installations/50/access_tokens', { token: 'test', expires_at: '2030-01-01T00:00:00Z' }],
    ['/installation/repositories', { total_count: 2, repositories: [repo, { ...repo, archived: true }] }],
    ['/repos/sample/app/installation', install],
    ['/repos/sample/app', repo],
    ['/users/example[bot]', { type: 'Bot', id: 30 }],
    ['/repos/sample/app/collaborators/human/permission', access],
  ])
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    const path = decodeURIComponent(new URL(input).pathname)
    if (path.endsWith('/access_tokens')) grants.push(JSON.parse(String(init.body)))
    assert.ok(routes.has(path))
    return Object.defineProperty(Response.json(routes.get(path)), 'url', { value: input })
  })
  assert.deepEqual(await githubSetup.repositories(credentials), [{ id: 20, name: 'sample/app' }])
  assert.deepEqual(await githubSetup.resolve(credentials, 'sample/app', 'human'), ids)
  assert.deepEqual(grants[0], { permissions: { metadata: 'read' } })
  assert.deepEqual(grants.at(-1), { repository_ids: [20], permissions: app.permissions })
  access.permission = 'read'
  await assert.rejects(githubSetup.resolve(credentials, 'sample/app', 'human'), /write or admin/)
})
