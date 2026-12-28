import { readFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { Yappio } from 'yappio'
import { parsePolicy, type Policy } from '../core/policy.ts'
import { adminOrigin, setupController } from './admin/routes.ts'
import { setupStore } from './repositories/setup-store.ts'
import { onboarding } from './services/onboarding.ts'
import { webhookController } from './controllers/webhook.ts'
import { githubRepository, installation } from './repositories/github.ts'
import { jobRepository } from './repositories/jobs.ts'
import { generate } from './services/local.ts'
import { work } from './services/review.ts'
import { webhook } from './services/webhook.ts'

function required(name: string) {
  const value = process.env[name]
  if (!value?.trim()) {
    console.error(`Missing configuration: ${name}`)
    throw new Error('Missing configuration')
  }
  return value
}

function reviewConfiguration() {
  const loadPolicy = () => parsePolicy(JSON.parse(readFileSync(required('IRF_POLICY_FILE'), 'utf8')))
  const initial = loadPolicy()
  function policy() {
    const current = loadPolicy()
    if (
      initial.repository !== current.repository ||
      initial.repositoryId !== current.repositoryId ||
      initial.installationId !== current.installationId ||
      initial.appId !== current.appId ||
      initial.botId !== current.botId ||
      initial.retentionDays !== current.retentionDays
    )
      throw new Error('Restart required')
    return current
  }
  const secret = required('IRF_WEBHOOK_SECRET')
  const privateKey = readFileSync(required('IRF_PRIVATE_KEY_FILE'), 'utf8')
  return { initial, policy, secret, privateKey }
}

function reviewSession(initial: Policy, privateKey: string, secret: string, policy = () => initial) {
  const jobs = jobRepository(initial)
  let cached: Awaited<ReturnType<typeof installation>> | undefined
  let expires = 0
  async function github() {
    if (!cached || Date.now() > expires) {
      cached = await installation(initial, privateKey)
      expires = Date.now() + 45 * 60000
    }
    return githubRepository(policy(), cached)
  }
  const live = {
    async pull(pr: number) {
      return (await github()).pull(pr)
    },
    async authorized(pr: number, comment: number) {
      return (await github()).authorized(pr, comment)
    },
  }
  let open = true
  let lastDelivery: string | undefined
  const pending = new Set<Promise<number>>()
  const controller = webhookController(async (...args) => {
    const request = webhook(policy(), secret, live, jobs)(...args)
    pending.add(request)
    try {
      const status = await request
      if (status === 202 || status === 204) lastDelivery = new Date().toISOString()
      return status
    } finally {
      pending.delete(request)
    }
  })
  async function poll() {
    while (open) {
      try {
        const key = await jobs.next(Date.now())
        if (open && key)
          await work({ policy, record: jobs.record, github: await github(), generate, jobs }, key)
      } catch {
        console.error('IRF worker unavailable')
      }
      if (open) await sleep(1000)
    }
  }
  const worker = poll()
  return {
    controller,
    lastDelivery: () => lastDelivery,
    async stop() {
      open = false
      await Promise.allSettled([worker, ...pending])
    },
  }
}

async function start() {
  for (const name of ['DB_URI', 'JWT_SECRET', 'INITIAL_ADMIN_PASS']) required(name)
  const mode = process.env.IRF_MODE ?? 'observe'
  if (mode !== 'setup' && mode !== 'observe' && mode !== 'managed') throw new Error('Invalid IRF_MODE')
  const review = mode === 'observe' ? reviewConfiguration() : null
  const app = new Yappio({
    platform: {
      enabled: true,
      appId: 'irf',
      appName: review ? 'Intelligent Review Focus' : `Intelligent Review Focus (${mode})`,
      authAdmin: { enabled: false, rootAccessSupported: false, rootResetSupported: false },
    },
  })
  let session: ReturnType<typeof reviewSession> | undefined
  const setup =
    mode === 'managed'
      ? onboarding(setupStore(required('IRF_CONFIGURATION_DIR')), {
          start(policy, key, secret) {
            session = reviewSession(policy, key, secret)
          },
          async pause() {
            const current = session
            session = undefined
            await current?.stop()
          },
          lastDelivery: () => session?.lastDelivery(),
        })
      : undefined
  app.use((server) => {
    server.use(
      (_error: unknown, _request: unknown, response: import('node:http').ServerResponse, _next: unknown) => {
        response.writeHead(400).end()
      },
    )
    if (setup)
      setupController(server, setup, adminOrigin(process.env.IRF_ADMIN_ORIGIN || 'http://127.0.0.1:8101'))
    server.post('/webhook', (...args: Parameters<ReturnType<typeof webhookController>>) => {
      if (!session) {
        args[1].writeHead(503).end()
        return
      }
      return session.controller(...args)
    })
  })
  await app.start()
  if (review) session = reviewSession(review.initial, review.privateKey, review.secret, review.policy)
  else if (setup) await setup.restore()
  else console.warn('IRF setup mode. Reviews are disabled and webhooks return 503.')
}

start().catch(() => {
  console.error('IRF startup failed')
  process.exit(1)
})
