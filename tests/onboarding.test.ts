import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { chmodSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { installation } from '../server/repositories/github.ts'
import { githubSetup, SetupError } from '../server/repositories/github-app.ts'
import { setupStore } from '../server/repositories/setup-store.ts'
import { onboarding } from '../server/services/onboarding.ts'

const key = { appId: 10, privateKey: 'secret-canary' }
const url = 'https://reviews.example.org/webhook'
const origin = 'http://127.0.0.1:8101'
const target = {
  accountId: 60,
  installationId: 50,
  login: 'sample',
  grant: 'selected' as const,
  suspended: false,
}
const connect = { action: 'import', key, url }
const request = {
  action: 'preview',
  repositoryId: 20,
  overrides: {
    retentionDays: 15,
    protectedPrefixes: ['core/'],
    scopePrefixes: [],
    model: '',
  },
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
    async accounts() {
      return [target]
    },
    async operator() {
      return { operator: 'human', operatorId: 40, botId: 30 }
    },
    async repositories() {
      return [
        { name: ids.repository, id: ids.repositoryId, archived: false, updated: null },
        { name: 'sample/api', id: 21, archived: false, updated: null },
      ]
    },
    async resolve() {
      return ids
    },
    async webhook(_key: typeof key, _url: string, secret?: string) {
      calls.push(secret ? 'configure' : 'verify')
    },
  }
  let now = 0
  const restart = () => onboarding(store, undefined, github, () => now, ['team-a', 'other'])
  const service = restart()
  const run = async (data: unknown, admin = 'one') => {
    const result = await service.run(data, admin, origin)
    if (data === connect)
      return service.run(
        { action: 'select', accountId: 60, installationId: 50, operator: 'human' },
        admin,
        origin,
      )
    return result
  }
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
    service,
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
      pull_requests: 'write',
      checks: 'read',
      actions: 'read',
      issues: 'read',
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
  await run({ action: 'discover' })
  const enable = await preview()
  assert.deepEqual(calls, [])
  const status = await run(enable)
  assert.doesNotMatch(JSON.stringify(status), /secret-canary|privateKey|secret/)
  assert.equal(store.load()?.enabled, true)
  assert.equal(statSync(join(dir, 'connection.json')).mode & 0o777, 0o600)
  await assert.rejects(run(enable), /Preview/)
  const restored = restart()
  await restored.restore()
  await restored.restore()
  await restored.run({ action: 'pause' }, 'one', origin)
  await restart().restore()
  assert.equal(store.load()?.enabled, false)
  assert.deepEqual(calls, ['configure', 'verify'])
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
  assert.equal(restored.configuration()?.account?.operatorId, 40)
  assert.deepEqual(calls, ['configure', 'verify'])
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
  await assert.rejects(
    githubSetup.resolve(credentials, 'sample/app', 'human', target),
    /Pull requests read and write/,
  )
  app.permissions.pull_requests = 'write'
  await assert.rejects(githubSetup.resolve(credentials, 'sample/app', 'human', target), /issue_comment/)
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
  assert.deepEqual(calls, ['configure'])
})

test('repository and model settings are verified before activation', async (t) => {
  const { run, calls } = fixture(t)
  await run(connect)
  await assert.rejects(run({ ...request, repositoryId: 99 }), /available/)
  await assert.rejects(run({ ...request, overrides: { retentionDays: 366 } }), /policy/)
  await assert.rejects(run({ ...request, overrides: { model: 'https://external.example' } }), /policy/)
  await assert.rejects(run({ ...request, overrides: { model: 'local-review' } }), /connected/)
  await assert.rejects(run({ ...request, overrides: { model: 'agent/missing' } }), /connected/)
  const preview = await run({ ...request, overrides: { model: 'agent/team-a' } })
  assert.ok('selection' in preview && preview.selection)
  assert.equal(preview.selection.policy.local?.host, 'agent')
  assert.equal(preview.selection.policy.local?.model, 'team-a')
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
      pull_requests: 'write',
      issues: 'read',
      actions: 'read',
      checks: 'read',
    },
  }
  const install = {
    ...app,
    account: { id: 60, login: 'sample' },
    id: 50,
    app_id: 10,
    repository_selection: 'selected',
  }
  const repo = { owner: { id: 60 }, id: 20, full_name: 'sample/app' }
  const access = { permission: 'write', user: { login: 'human', type: 'User', id: 40 } }
  const routes = new Map<string, unknown>([
    ['/app', app],
    [
      '/app/installations',
      [install, { ...install, id: 51, account: { login: 'other', id: 61 }, repository_selection: 'all' }],
    ],
    ['/app/installations/50/access_tokens', { token: 'test', expires_at: '2030-01-01T00:00:00Z' }],
    [
      '/installation/repositories',
      { total_count: 2, repositories: [repo, { ...repo, id: 21, full_name: 'sample/web', archived: true }] },
    ],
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
  const accounts = await githubSetup.accounts(credentials)
  assert.deepEqual(accounts, [
    target,
    { ...target, installationId: 51, login: 'other', accountId: 61, grant: 'all' },
  ])
  await assert.rejects(
    githubSetup.resolve(credentials, 'sample/app', 'human', accounts[1]),
    /Installation changed/,
  )
  assert.equal(grants.length, 0)
  assert.deepEqual(await githubSetup.repositories(credentials, target), [
    { id: 20, name: 'sample/app', archived: false, updated: null },
    { id: 21, name: 'sample/web', archived: true, updated: null },
  ])
  routes.set('/installation/repositories', { total_count: 2, repositories: [repo] })
  await assert.rejects(githubSetup.repositories(credentials, target), /Incomplete/)
  install.repository_selection = 'all'
  assert.deepEqual(await githubSetup.resolve(credentials, 'sample/app', 'human', target), ids)
  install.permissions = { ...app.permissions, pull_requests: 'read' }
  await assert.rejects(
    githubSetup.resolve(credentials, 'sample/app', 'human', target),
    /approve the installation update/,
  )
  install.permissions = app.permissions
  assert.deepEqual(grants[0], { permissions: { metadata: 'read' } })
  assert.deepEqual(grants.at(-1), {
    repository_ids: [20],
    permissions: { ...app.permissions, pull_requests: 'read' },
  })
  await installation(ids, credentials.privateKey, 'publish')
  assert.deepEqual(grants.at(-1), { repository_ids: [20], permissions: { pull_requests: 'write' } })
  access.permission = 'read'
  await assert.rejects(githubSetup.resolve(credentials, 'sample/app', 'human', target), /write or admin/)
})

test('two repositories share a hook, inherit defaults and preserve separate pause states', async (t) => {
  const { service, run, github, calls, preview } = fixture(t)
  await run(connect)
  await run(await preview())
  github.resolve = async () => ({ ...ids, repository: 'sample/api', repositoryId: 21 })
  async function confirm(body: unknown) {
    const result = await run(body)
    assert.ok('confirmation' in result)
    await run({ action: 'enable', confirmation: result.confirmation })
    return result
  }
  await confirm({ action: 'preview', repositoryId: 21, overrides: {} })
  assert.deepEqual(calls, ['configure', 'verify'])
  const settings = { ...service.configuration()!.account!.defaults, retentionDays: 90 }
  assert.deepEqual((await confirm({ action: 'defaults', settings })).affected, ['sample/api'])
  await run({ action: 'pause', repositoryId: 20 })
  await run({ action: 'pause' })
  assert.equal(service.active(), undefined)
  await confirm({ action: 'resume' })
  assert.deepEqual(
    service.active()?.account?.repositories.map((r) => r.enabled),
    [false, true],
  )
  const stale = await run({ action: 'preview', repositoryId: 21, overrides: {} })
  assert.ok('confirmation' in stale && stale.selection?.policy.retentionDays === 90)
  await run({ action: 'discover' })
  await assert.rejects(run({ action: 'enable', confirmation: stale.confirmation }), /Preview/)
})
test('failed refresh preserves the last snapshot, explicit revocation disables immediately', async (t) => {
  const { service, run, github, preview, expire } = fixture(t)
  await run(connect)
  await run(await preview())
  const before = structuredClone(service.configuration())
  expire()
  github.repositories = async () => {
    throw Error('private-canary')
  }
  await assert.rejects(run({ action: 'discover' }), /connectivity/)
  assert.deepEqual(service.configuration(), before)
  assert.doesNotMatch(JSON.stringify(service.status()), /canary/)
  assert.ok(service.status().problem)
  service.invalidate([20], false)
  assert.equal(service.configuration()?.account?.repositories[0].enabled, false)
  service.invalidate([], true)
  assert.equal(service.active(), undefined)
})

test('repository pagination reads the final page and fails closed on a later outage', async (t) => {
  const credentials = syntheticKey()
  let fail = false
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    const uri = new URL(input)
    if (uri.pathname.endsWith('access_tokens'))
      return Response.json({ token: 'test', expires_at: '2030-01-01T00:00:00Z' })
    const page = Number(uri.searchParams.get('page') ?? 1)
    if (fail && page === 2) return Response.json({ message: 'private-canary' }, { status: 503 })
    const headers = new Headers()
    if (page === 1)
      headers.set('link', '<https://api.github.com/installation/repositories?page=2>; rel="next"')
    return Object.defineProperty(
      Response.json(
        {
          total_count: 2,
          repositories: [{ id: 20 + page, full_name: 'sample/r' + page, owner: { id: 60 } }],
        },
        { headers },
      ),
      'url',
      { value: input },
    )
  })
  assert.deepEqual(
    (await githubSetup.repositories(credentials, target)).map((r) => r.id),
    [21, 22],
  )
  fail = true
  await assert.rejects(githubSetup.repositories(credentials, target))
})

test('preview distinguishes an explicit empty model from inherited inference and rejects identity overrides', async (t) => {
  const { run, service } = fixture(t)
  await run(connect)
  const next = await run({
    action: 'defaults',
    settings: { ...service.configuration()!.account!.defaults, model: 'agent/other' },
  })
  assert.ok('confirmation' in next)
  await run({ action: 'enable', confirmation: next.confirmation })
  for (const overrides of [{ model: '' }, {}]) {
    const result = await run({ ...request, overrides })
    assert.ok('selection' in result && result.selection)
    assert.equal(result.settings?.model, overrides.model ?? 'agent/other')
    assert.equal(result.selection.policy.local?.model ?? '', result.settings.model.replace('agent/', ''))
  }
  await assert.rejects(run({ ...request, overrides: { operatorId: 1 } }), /policy/)
})
