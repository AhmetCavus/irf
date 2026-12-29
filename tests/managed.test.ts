import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { fixture } from './fixture.ts'
import { policyFor, defaults, type Account } from '../server/services/account.ts'
import { guard, managedWebhook, scheduler } from '../server/services/managed.ts'
import { receive } from '../server/services/webhook.ts'
import { work } from '../server/services/review.ts'
import { githubSetup } from '../server/repositories/github-app.ts'

function instance() {
  const account: Account = {
    login: 'owner',
    installationId: 5,
    accountId: 7,
    suspended: false,
    grant: 'all',
    botId: 8,
    operator: 'user',
    operatorId: 9,
    defaults: { ...defaults },
    synced: 1,
    repositories: [10, 11].map((id) => ({
      id,
      name: 'owner/r' + id,
      enabled: true,
      access: 'available',
      overrides: {},
      updated: null,
    })),
  }
  const config = {
    version: 2 as const,
    account,
    enabled: true,
    url: '',
    key: { appId: 1, privateKey: 'private' },
    slug: 'irf',
    secret: 'test',
    owner: 'user',
    webhookConfigured: true,
  }
  const setup = {
    configuration: () => config,
    active: () => (config.enabled ? config : undefined),
    blocked: () => undefined,
    invalidate(removed: number[], suspended: boolean) {
      if (suspended) config.enabled = false
      for (const entry of account.repositories) if (removed.includes(entry.id)) entry.enabled = false
    },
  }
  const queues = account.repositories.map((entry) => fixture(policyFor(1, account, entry)))
  for (const q of queues) q.live.head = 'head' + q.policy.repositoryId
  const hook = managedWebhook(
    setup,
    (policy, body, event, delivery) => {
      const q = queues.find((r) => r.policy.repositoryId === policy.repositoryId)!
      return receive(policy, q.github, q.jobs, event, delivery, body)
    },
    async () => {},
  )
  const send = (payload: unknown, event = 'issue_comment', key = 'test', delivery = randomUUID()) => {
    const raw = Buffer.from(JSON.stringify(payload))
    return hook(raw, 'sha256=' + createHmac('sha256', key).update(raw).digest('hex'), event, delivery)
  }
  return { setup, config, account, queues, send }
}
test('only signed installation changes invalidate access and no review job is made', async () => {
  const {
    queues: [a, b],
    config,
    send,
    account,
  } = instance()
  const event = { installation: { id: 5 }, action: 'removed', repositories_removed: [{ id: 10 }] }
  assert.equal(await send(event, 'installation_repositories', 'invalid'), 401)
  assert.equal(await send({ ...event, installation: { id: 4 } }, 'installation_repositories'), 403)
  assert.equal(account.repositories[0].enabled, true)
  assert.equal(await send(event, 'installation_repositories'), 204)
  assert.equal(await send(a.payload), 204)
  assert.equal(await send({ ...b.payload, repository: a.payload.repository, installation: { id: 3 } }), 403)
  assert.equal(await send({ ...event, action: 'suspend' }, 'installation'), 204)
  assert.equal(config.enabled, false)
  assert.equal(await send(b.payload), 503)
  assert.equal(a.job(), undefined)
  assert.equal(b.job(), undefined)
})
test('same PR number and delivery stay isolated, queues rotate fairly and publications use the right source', async () => {
  const { setup, queues, send } = instance()
  const delivery = randomUUID()
  await Promise.all(
    queues.flatMap((q) => [0, 1].map(() => send(q.payload, 'issue_comment', 'test', delivery))),
  )
  const order: number[] = []
  const output: string[] = []
  const tick = scheduler(setup, async (policy) => {
    const id = policy.repositoryId
    const q = queues[id - 10]
    order.push(id)
    assert.equal(q.job().key, '5:' + id + ':42')
    assert.equal(q.job().deliveries.length, 1)
    const scope = guard(setup, policy, {
      ...githubSetup,
      async resolve() {
        return policy
      },
    })
    await work(
      {
        policy: scope.policy,
        beforePublish: scope.verify,
        jobs: q.jobs,
        async generate() {
          throw Error()
        },
        async record(facts) {
          assert.equal(facts.repository, id)
          assert.equal(facts.head, 'head' + id)
        },
        github: {
          ...q.github,
          async tree() {
            return { blobs: new Map(), gaps: [] }
          },
          async documents() {
            return { files: new Map(), gaps: [] }
          },
          async files() {
            return { files: [], base: 'b', gaps: [] }
          },
          async runs() {
            return []
          },
          async reportId() {
            return undefined
          },
          async publish(pr, _comment, text) {
            assert.equal(pr, 42)
            output.push(text)
            return id
          },
        },
      },
      q.job().key,
    )
    return true
  })
  await tick()
  await tick()
  await tick()
  assert.deepEqual(order, [10, 11, 10])
  assert.equal(output.length, 2)
  assert.match(output[0], /owner\/r10/)
  assert.doesNotMatch(output[0], /owner\/r11/)
  assert.match(output[1], /owner\/r11/)
  assert.deepEqual(
    queues.map((q) => q.job().state),
    ['published', 'published'],
  )
})
test('publication barrier refuses pause, changed policy and revoked access during verification', async () => {
  for (const change of ['pause', 'policy', 'removed', 'account', 'identity']) {
    const {
      setup,
      account,
      config,
      queues: [a, b],
    } = instance()
    const scope = guard(setup, a.policy, {
      ...githubSetup,
      async resolve() {
        if (change === 'pause') account.repositories[0].enabled = false
        if (change === 'policy') account.repositories[0].overrides.retentionDays = 6
        if (change === 'removed') setup.invalidate([10], false)
        if (change === 'account') config.enabled = false
        return { ...a.policy, operatorId: change === 'identity' ? 2 : 9 }
      },
    })
    await assert.rejects(scope.verify())
    if (change !== 'account') assert.deepEqual(guard(setup, b.policy).policy(), b.policy)
  }
})
